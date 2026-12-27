import * as THREE from 'three/webgpu'
import { color, distance, mix, mx_fractal_noise_float, mx_noise_float, positionWorld, positionLocal, smoothstep, step, texture, uniform, vec3 } from 'three/tsl'
import { reactive } from 'vue'
import { drawAvatar } from '../data/avatars.js'
import { getBurial, latLngToMeters, metersToLatLng, saveBurial } from '../data/burial.js'
import { getCase } from '../data/case.js'
import { getLanding } from '../data/landing.js'
import { MAP_Y } from './sc05.js'

const RED = '#b3141b'
const FONT = '"Special Elite", monospace'
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

/** Scrollpunten in SC06.vue: tot FOREST zak je naar de markering, vanaf READY kun je wandelen. */
export const SC06_FOREST = 0.22
export const SC06_READY = 0.75
export const DIG_SECONDS = 8

const ORIGIN = new THREE.Vector3(0, -400, 0) // het bos ligt ver onder de kaart van SC 05; 1 eenheid = 1 meter
const RADIUS = 60 // zo ver kun je van je landingsplek wandelen
const EYE = 1.7
const AHEAD = 2.2 // de kuil ligt zo ver voor je voeten: net in beeld
const KNEEL = 1 // om te graven stap je tot zo ver van de kuil
const WALK = 2.2 // m/s
const TURN = 1.7 // rad/s
const BODY = 0.35 // je eigen straal, tegen de stammen
const PIT_R = 0.42
const PIT_DEPTH = 0.6
const PITCH = -0.36 // vooruit, met de plek van de kuil onderaan in beeld
const PITCH_BURIED = -0.62 // kijkt naar het graf

/**
 * Gedeeld met SC06.vue.
 * phase: 'missing' (geen dossier of landing) → 'choosing' → 'digging' (SC06.vue zet dit met de knop) → 'buried'.
 * missing: 'case' of 'landing'. lat/lng: de plek van de kuil (bij 'buried': het graf). blocked: te dicht bij een boom.
 */
export const sc06State = reactive({ phase: 'choosing', missing: null, lat: 0, lng: 0, blocked: false })

/**
 * SC 06 — Begraaf je geheim. Eerst zakt de camera door de kaart van SC 05 naar de rode markering (descend),
 * dan sta je in een eigen klein bos rond je landingsplek (update). Assen in het bos: x = oost, -z = noord.
 */
export function createSc06(scene) {
  const group = new THREE.Group()
  group.position.copy(ORIGIN)
  group.visible = false
  scene.add(group)
  const disposables = []
  const track = (item) => (disposables.push(item), item)

  // Mist en hemel in dezelfde kleur: verre bomen worden donkere silhouetten
  const fog = new THREE.FogExp2(0x161b23, 0.04)
  const sky = scene.background // die van scene.js; reset() zet ze elke frame terug
  const forestSky = fog.color

  // --- Licht: bijna niets, behalve je zaklamp ---
  const hemi = new THREE.HemisphereLight(0x3a4658, 0x0a0806, 1.3)
  const moon = new THREE.DirectionalLight(0x9aaccc, 0.9)
  moon.position.set(-30, 60, 20)
  const lamp = new THREE.SpotLight(0xffecd0, 70, 45, 0.4, 0.55, 2)
  group.add(hemi, moon, lamp, lamp.target)

  // --- De grond, met een gat waar je graaft ---
  const holeAt = uniform(new THREE.Vector2())
  const holeR = uniform(0)
  const gp = positionWorld.xz
  const patches = mx_fractal_noise_float(vec3(gp.mul(0.35), 0), 3).mul(0.5).add(0.5)
  const grit = mx_noise_float(vec3(gp.mul(4), 2)).mul(0.25).add(0.85)
  const groundMat = track(new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }))
  groundMat.colorNode = mix(color(0x2b231b), color(0x232b1d), smoothstep(0.35, 0.7, patches)).mul(grit)
  groundMat.opacityNode = step(holeR, distance(gp, holeAt))
  groundMat.alphaTest = 0.5
  const groundGeo = track(new THREE.PlaneGeometry(400, 400))
  const ground = new THREE.Mesh(groundGeo, groundMat)
  ground.rotation.x = -Math.PI / 2
  group.add(ground)

  // --- Bomen: donkere kegels op een verschoven raster, altijd dezelfde ---
  const rand = mulberry32(305)
  const trees = [] // x, z, stamstraal
  for (let x = -120; x <= 120; x += 5) {
    for (let z = -120; z <= 120; z += 5) {
      const tx = x + (rand() - 0.5) * 4
      const tz = z + (rand() - 0.5) * 4
      const r = Math.hypot(tx, tz)
      if (rand() < 0.22 || r < 4 || r > 125) continue // een open plek waar je landde
      trees.push(tx, tz, 0.12 + rand() * 0.18)
    }
  }
  const count = trees.length / 3
  const treeMat = track(new THREE.MeshStandardNodeMaterial({ flatShading: true, roughness: 0.95, metalness: 0 }))
  const coneGeo = track(new THREE.ConeGeometry(1, 1, 7))
  coneGeo.translate(0, 0.5, 0)
  const trunkGeo = track(new THREE.CylinderGeometry(0.75, 1, 1, 6))
  trunkGeo.translate(0, 0.5, 0)
  const crowns = new THREE.InstancedMesh(coneGeo, treeMat, count * 2)
  const trunks = new THREE.InstancedMesh(trunkGeo, treeMat, count)
  const dummy = new THREE.Object3D()
  const tint = new THREE.Color()
  for (let i = 0; i < count; i++) {
    const [x, z, r] = [trees[i * 3], trees[i * 3 + 1], trees[i * 3 + 2]]
    const h = 7 + rand() * 8
    dummy.rotation.set(0, rand() * 6.3, 0)
    dummy.position.set(x, 0, z)
    dummy.scale.set(r, h * 0.8, r)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)
    trunks.setColorAt(i, tint.setHSL(0.07, 0.2, 0.055 + rand() * 0.02))
    const shade = 0.09 + rand() * 0.04
    dummy.position.set(x, h * 0.22, z)
    dummy.scale.set(h * 0.2, h * 0.55, h * 0.2)
    dummy.updateMatrix()
    crowns.setMatrixAt(i * 2, dummy.matrix)
    crowns.setColorAt(i * 2, tint.setHSL(0.36, 0.2, shade))
    dummy.position.set(x, h * 0.55, z)
    dummy.scale.set(h * 0.13, h * 0.45, h * 0.13)
    dummy.updateMatrix()
    crowns.setMatrixAt(i * 2 + 1, dummy.matrix)
    crowns.setColorAt(i * 2 + 1, tint.setHSL(0.36, 0.2, shade * 0.85))
  }
  group.add(crowns, trunks)

  // Stenen, om de grond wat houvast te geven
  const stoneGeo = track(new THREE.IcosahedronGeometry(1, 0))
  const stoneMat = track(new THREE.MeshStandardNodeMaterial({ flatShading: true, roughness: 0.9, metalness: 0, color: 0x1c1c1e }))
  const stones = new THREE.InstancedMesh(stoneGeo, stoneMat, 160)
  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2
    const d = 3 + rand() * 70
    dummy.position.set(Math.cos(a) * d, 0, Math.sin(a) * d)
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3)
    const s = 0.08 + rand() * rand() * 0.4
    dummy.scale.set(s * (1 + rand()), s * 0.6, s)
    dummy.updateMatrix()
    stones.setMatrixAt(i, dummy.matrix)
  }
  group.add(stones)

  // --- Markeringen op de grond: rood waar je graaft, wit waar je heen loopt ---
  const ringGeo = track(new THREE.RingGeometry(0.34, 0.4, 32))
  ringGeo.rotateX(-Math.PI / 2)
  const spotOpacity = uniform(0)
  const spotMat = track(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }))
  spotMat.colorNode = color(RED).mul(1.3)
  spotMat.opacityNode = spotOpacity
  const spotRing = new THREE.Mesh(ringGeo, spotMat)
  const goalOpacity = uniform(0)
  const goalMat = track(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }))
  goalMat.colorNode = color(0xe8e4da)
  goalMat.opacityNode = goalOpacity
  const goalRing = new THREE.Mesh(ringGeo, goalMat)
  goalRing.scale.setScalar(0.6)
  group.add(spotRing, goalRing)

  // --- Het graf: kuil, aardhoop, blikken doos, het dossier ---
  const dirtMat = track(new THREE.MeshStandardNodeMaterial({ flatShading: true, roughness: 1, metalness: 0 }))
  dirtMat.colorNode = color(0x3a2b20).mul(mx_noise_float(vec3(positionWorld.mul(9))).mul(0.3).add(0.85))
  const grave = new THREE.Group()
  group.add(grave)
  const pitGeo = track(new THREE.CylinderGeometry(PIT_R, PIT_R * 0.85, PIT_DEPTH, 12, 1, true))
  const pitMat = track(new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0, side: THREE.BackSide }))
  pitMat.colorNode = color(0x2a1f17).mul(smoothstep(-PIT_DEPTH / 2, PIT_DEPTH / 2, positionLocal.y).mul(0.8).add(0.2)) // dieper = donkerder
  const pit = new THREE.Mesh(pitGeo, pitMat)
  pit.position.y = -PIT_DEPTH / 2
  const discGeo = track(new THREE.CircleGeometry(PIT_R, 12))
  discGeo.rotateX(-Math.PI / 2)
  const floorMat = track(new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0, color: 0x0b0806 }))
  const pitFloor = new THREE.Mesh(discGeo, floorMat)
  pitFloor.position.y = -PIT_DEPTH + 0.001
  const fill = new THREE.Mesh(discGeo, dirtMat) // de aarde die terug in de kuil gaat
  const moundGeo = track(new THREE.IcosahedronGeometry(1, 1))
  const spoil = new THREE.Mesh(moundGeo, dirtMat) // de hoop naast de kuil
  spoil.position.set(0.85, 0, 0.1)
  const mound = new THREE.Mesh(moundGeo, dirtMat) // het dichte graf
  mound.scale.set(0.62, 0.13, 0.5)
  mound.rotation.y = 0.4
  grave.add(pit, pitFloor, fill, spoil, mound)

  const tinMat = track(new THREE.MeshStandardNodeMaterial({ roughness: 0.45, metalness: 0.8, color: 0x7d7f82 }))
  const bandMat = track(new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0.1 }))
  bandMat.colorNode = color(RED)
  const box = new THREE.Group()
  const baseGeo = track(new THREE.BoxGeometry(0.34, 0.1, 0.24))
  const base = new THREE.Mesh(baseGeo, tinMat)
  base.position.y = 0.05
  const lid = new THREE.Group() // scharniert aan de achterkant
  lid.position.set(0, 0.1, -0.12)
  const lidGeo = track(new THREE.BoxGeometry(0.35, 0.02, 0.25))
  const lidMesh = new THREE.Mesh(lidGeo, tinMat)
  lidMesh.position.set(0, 0.01, 0.125)
  const bandGeo = track(new THREE.BoxGeometry(0.05, 0.022, 0.255))
  const band = new THREE.Mesh(bandGeo, bandMat)
  band.position.copy(lidMesh.position)
  lid.add(lidMesh, band)
  box.add(base, lid)
  grave.add(box)

  const paperCanvas = document.createElement('canvas')
  paperCanvas.width = 600
  paperCanvas.height = 848
  const paperTex = track(new THREE.CanvasTexture(paperCanvas))
  paperTex.colorSpace = THREE.SRGBColorSpace
  paperTex.anisotropy = 8
  // Niet belicht: de zaklamp zou het papier van zo dichtbij uitbranden. paperLight dimt het als het in de doos zakt.
  const paperLight = uniform(0.85)
  const paperMat = track(new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }))
  paperMat.colorNode = texture(paperTex).rgb.mul(paperLight)
  const paperGeo = track(new THREE.PlaneGeometry(0.21, 0.297))
  const paper = new THREE.Mesh(paperGeo, paperMat)
  group.add(paper)

  let disposed = false
  let drawnFor = ''
  function drawDossier(dossier) {
    const key = JSON.stringify(dossier)
    if (key === drawnFor) return
    drawnFor = key
    const c = paperCanvas.getContext('2d')
    const paint = (photo) => {
      if (disposed || drawnFor !== key) return
      c.fillStyle = '#e8e4da'
      c.fillRect(0, 0, 600, 848)
      c.fillStyle = '#141414'
      c.textBaseline = 'alphabetic'
      c.font = `40px ${FONT}`
      c.fillText('CASE FILE', 48, 84)
      c.fillStyle = RED
      c.font = `24px ${FONT}`
      c.fillText('FLIGHT 305', 420, 84)
      c.fillRect(48, 104, 504, 3)
      if (photo) c.drawImage(photo, 48, 136, 210, 210)
      else {
        c.save()
        c.beginPath()
        c.rect(48, 136, 210, 210) // de schouders lopen anders onder het vak uit
        c.clip()
        c.translate(48, 136)
        drawAvatar(c, dossier.avatar ?? 0, 210)
        c.restore()
      }
      c.fillStyle = '#141414'
      c.font = `22px ${FONT}`
      c.fillText('NAAM', 290, 170)
      c.fillText('LEEFTIJD', 290, 270)
      c.font = `34px ${FONT}`
      c.fillText(dossier.name, 290, 212, 262)
      c.fillText(String(dossier.age), 290, 312)
      c.font = `22px ${FONT}`
      c.fillText('GEHEIM', 48, 400)
      let size = 32
      let lines
      do {
        c.font = `${size}px ${FONT}`
        lines = wrap(c, dossier.secret, 504)
        size -= 2
      } while (lines.length * (size + 2) * 1.35 > 380 && size > 12)
      lines.forEach((line, i) => c.fillText(line, 48, 448 + i * (size + 2) * 1.35))
      paperTex.needsUpdate = true
    }
    if (!dossier.photo) return paint(null)
    const image = new Image()
    image.onload = () => paint(image)
    image.onerror = () => paint(null)
    image.src = dossier.photo
  }
  document.fonts?.load(`40px ${FONT}`).then(() => {
    if (disposed || !drawnFor) return
    const dossier = JSON.parse(drawnFor)
    drawnFor = ''
    drawDossier(dossier)
  }).catch(() => {})

  // --- Invoer: klik of tik om te lopen, pijltjes/WASD, de zaklamp volgt je muis of vinger ---
  const keys = new Set()
  const pointer = new THREE.Vector2(0, -0.35) // waar de zaklamp heen schijnt, in schermcoördinaten
  let press = null
  const KEYS = {
    ArrowUp: 'forward', KeyW: 'forward', ArrowDown: 'back', KeyS: 'back',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  }
  const isUi = (el) => !!el?.closest?.('button, a, input, textarea, select, label')
  const aim = (e) => pointer.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2)
  const listeners = [
    ['keydown', (e) => {
      if (!KEYS[e.code] || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
      keys.add(e.code)
      goal = null
      e.preventDefault() // de pijltjes lopen hier, ze scrollen niet
    }],
    ['keyup', (e) => keys.delete(e.code)],
    ['pointermove', aim],
    ['pointerdown', (e) => {
      if (e.button !== 0 || isUi(e.target)) return
      aim(e)
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() }
    }],
    ['pointerup', (e) => {
      const tap = press && press.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 12 && performance.now() - press.at < 600
      press = null
      if (tap) walkTo(pointer)
    }],
    ['pointercancel', () => (press = null)], // de browser nam het over om te scrollen
    ['blur', clearInput],
  ]
  function clearInput() {
    keys.clear()
    press = null
  }
  let listening = false
  function listen(on) {
    if (on === listening) return
    listening = on
    clearInput()
    for (const [type, fn] of listeners) {
      if (on) window.addEventListener(type, fn, { passive: type !== 'keydown' })
      else window.removeEventListener(type, fn)
    }
  }

  // --- Jij in het bos ---
  const pos = new THREE.Vector3() // je voeten, in het bos (y = 0)
  let yaw = 0 // 0 = naar het noorden
  let goal = null // waar je heen loopt na een klik
  let stuck = 0
  let stride = 0
  let walking = 0
  const forward = new THREE.Vector3()
  const spot = new THREE.Vector3() // waar de kuil komt
  const tmp = new THREE.Vector3()
  const ray = new THREE.Vector3()
  const lampAim = new THREE.Vector3(0, 0, -6)

  function heading(out, a = yaw) {
    return out.set(-Math.sin(a), 0, -Math.cos(a))
  }

  /** Waar een straal vanuit de camera de grond raakt (in het bos), of een punt ver weg als hij de grond mist. */
  function groundHit(camera, ndc, out) {
    camera.getWorldPosition(tmp)
    ray.set(ndc.x, ndc.y, 0.5).unproject(camera).sub(tmp).normalize()
    group.worldToLocal(tmp)
    if (ray.y > -0.02) return { point: out.copy(tmp).addScaledVector(ray, 25), onGround: false }
    return { point: out.copy(tmp).addScaledVector(ray, -tmp.y / ray.y), onGround: true }
  }

  let lastCamera = null
  function walkTo(ndc) {
    if (!lastCamera) return
    const { point, onGround } = groundHit(lastCamera, ndc, new THREE.Vector3())
    if (!onGround) return
    point.y = 0
    if (point.length() > RADIUS) point.setLength(RADIUS)
    goal = point
    stuck = 0
    goalOpacity.value = 0.55
    goalRing.position.set(point.x, 0.02, point.z)
  }

  /** Duwt je weg van de stammen en houdt je binnen RADIUS van je landing. */
  function collide(p) {
    for (let i = 0; i < trees.length; i += 3) {
      const dx = p.x - trees[i]
      const dz = p.z - trees[i + 1]
      const min = trees[i + 2] + BODY
      const d2 = dx * dx + dz * dz
      if (d2 >= min * min) continue
      const d = Math.sqrt(d2) || 1e-4
      p.x = trees[i] + (dx / d) * min
      p.z = trees[i + 1] + (dz / d) * min
    }
    const r = Math.hypot(p.x, p.z)
    if (r > RADIUS) p.multiplyScalar(RADIUS / r)
  }

  function nearTree(p, gap) {
    for (let i = 0; i < trees.length; i += 3) {
      if (Math.hypot(p.x - trees[i], p.z - trees[i + 1]) < trees[i + 2] + gap) return true
    }
    return false
  }

  function walk(dt) {
    let turn = 0
    let move = 0
    for (const code of keys) {
      const k = KEYS[code]
      if (k === 'left') turn += 1
      if (k === 'right') turn -= 1
      if (k === 'forward') move += 1
      if (k === 'back') move -= 1
    }
    yaw += clampUnit(turn) * TURN * dt
    let speed = 0
    const before = tmp.copy(pos)
    if (move) {
      speed = WALK * clampUnit(move) * (move < 0 ? 0.6 : 1)
      pos.addScaledVector(heading(forward), speed * dt)
    } else if (goal) {
      const dx = goal.x - pos.x
      const dz = goal.z - pos.z
      const dist = Math.hypot(dx, dz)
      if (dist < 0.12) goal = null
      else {
        const want = Math.atan2(-dx, -dz)
        yaw += angleDiff(want, yaw) * (1 - Math.exp(-dt * 5))
        speed = WALK * Math.min(1, dist / 0.6)
        pos.x += (dx / dist) * speed * dt
        pos.z += (dz / dist) * speed * dt
      }
    }
    collide(pos)
    const moved = before.distanceTo(pos)
    // Vast tegen een stam: stop met lopen in plaats van eeuwig te duwen
    if (goal && moved < Math.abs(speed) * dt * 0.25) stuck += dt
    else stuck = 0
    if (stuck > 0.5) goal = null
    walking = lerp(walking, dt > 0 ? clamp01(moved / dt / WALK) : 0, 1 - Math.exp(-dt * 8))
    stride += moved * 3.4
  }

  // --- Graven ---
  let dig = null // { t } tijdens het graven
  let buried = false
  const graveSpot = new THREE.Vector3()
  const paperFrom = new THREE.Vector3()
  const paperQ = new THREE.Quaternion()
  const flatQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI / 2))

  function showGrave(t) {
    // t: seconden in de animatie; Infinity = het dichte graf
    const done = t >= DIG_SECONDS - 0.6
    const open = phase(t, 0.4, 2.2)
    const filled = phase(t, 6, 7.4)
    grave.visible = t > 0
    grave.position.copy(graveSpot)
    grave.rotation.y = yaw
    holeR.value = done ? 0 : PIT_R * open
    holeAt.value.set(graveSpot.x + ORIGIN.x, graveSpot.z + ORIGIN.z)
    pit.visible = pitFloor.visible = !done && open > 0
    pit.scale.set(Math.max(open, 0.01), 1, Math.max(open, 0.01))
    pitFloor.scale.copy(pit.scale)
    fill.visible = !done && filled > 0
    fill.position.y = lerp(-PIT_DEPTH, 0.01, filled)
    spoil.visible = !done
    const heap = open * (1 - filled * 0.85)
    spoil.scale.set(0.38 * heap + 0.001, 0.2 * heap + 0.001, 0.32 * heap + 0.001)
    mound.visible = done || filled > 0.9
    // De doos: in de kuil, deksel open; dicht, en dan zakt hij weg
    box.visible = t > 2 && !done
    box.position.set(0, lerp(-0.12, -PIT_DEPTH + 0.02, phase(t, 5.1, 6)), 0)
    lid.rotation.x = -1.9 * (1 - phase(t, 4.6, 5.1))
  }

  function placePaper(t, camera) {
    const shown = phase(t, 1.2, 1.6)
    const drop = phase(t, 3.6, 4.6)
    paper.visible = t > 1.2 && t < 5.1
    if (!paper.visible) return
    // In je handen, net onder het midden van je blik; op een smal scherm iets verder weg, zodat het hele blad past
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.85
    const away = Math.max(0.5, 0.105 / (half * camera.aspect))
    camera.localToWorld(paperFrom.set(0, -0.06 * away * 2, -away))
    group.worldToLocal(paperFrom)
    camera.getWorldQuaternion(paperQ) // de groep zelf draait niet
    box.updateWorldMatrix(true, false)
    const into = box.localToWorld(tmp.set(0, 0.05, 0))
    group.worldToLocal(into)
    paper.position.lerpVectors(paperFrom, into, drop)
    paper.quaternion.slerpQuaternions(paperQ, tmpQ.setFromAxisAngle(UP, yaw).multiply(flatQ), drop)
    paper.scale.setScalar(Math.max(shown * lerp(1, 0.95, drop), 0.001))
    paperLight.value = lerp(0.85, 0.3, drop)
  }
  const tmpQ = new THREE.Quaternion()

  function startDig() {
    if (sc06State.blocked || !landing) {
      sc06State.phase = 'choosing'
      return
    }
    listen(false)
    goal = null
    goalOpacity.value = 0
    graveSpot.copy(spot)
    dig = { t: 0 }
  }

  function finishDig() {
    dig = null
    buried = true
    saveBurial(metersToLatLng(landing, graveSpot.x, -graveSpot.z))
    sc06State.phase = 'buried'
    showGrave(Infinity)
  }

  // Het graven afgebroken (SC06.vue is weg): alles terug zoals voor de klik
  function cancelDig() {
    dig = null
    showGrave(0)
    paper.visible = false
  }

  // --- Wat is er bewaard? ---
  let landing = null
  function refresh() {
    if (dig) return
    const dossier = getCase()
    landing = getLanding()
    sc06State.missing = !dossier ? 'case' : !landing ? 'landing' : null
    if (sc06State.missing) {
      sc06State.phase = 'missing'
      return
    }
    drawDossier(dossier)
    const burial = getBurial()
    if (burial && !buried) {
      const { east, north } = latLngToMeters(landing, burial)
      graveSpot.set(east, 0, -north)
      // Ga op AHEAD van het graf staan, met je gezicht ernaartoe: liefst ten zuiden, anders de eerste plek zonder stam
      for (let i = 0; i < 16; i++) {
        yaw = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 8)
        pos.copy(graveSpot).addScaledVector(heading(forward), -AHEAD)
        if (!nearTree(pos, BODY + 0.05) && pos.length() <= RADIUS) break
      }
      buried = true
    }
    sc06State.phase = buried ? 'buried' : 'choosing'
    if (buried) showGrave(Infinity)
  }

  const UP = new THREE.Vector3(0, 1, 0)
  let lastT = 0
  let seen = -1

  /** Zet terug wat SC 06 buiten zijn eigen groep doet; scene.js roept het elke frame op, voor de updates. */
  let used = false
  function reset() {
    if (!used) listen(false) // het bos is niet meer in beeld
    used = false
    scene.background = sky
  }

  /** De overgang: de camera van SC 05 zakt langs zijn blik naar de rode markering. Geeft de fade terug. */
  function descend(p, camera) {
    const k = clamp01(p / SC06_FOREST)
    ray.set(0, 0, -1).applyQuaternion(camera.quaternion)
    if (ray.y < -0.1) {
      const dist = (MAP_Y - camera.position.y) / ray.y
      camera.position.addScaledVector(ray, (dist - 0.35) * k * k)
      camera.updateMatrixWorld()
    }
    return phase(p, 0.1, SC06_FOREST)
  }

  /** Het bos. p: scrollvoortgang van #sc06 (≥ SC06_FOREST). Geeft de fade terug. */
  function update(p, t, camera) {
    used = true
    lastCamera = camera
    const dt = document.hidden ? 0 : Math.min(Math.max(t - lastT, 0), 0.1)
    lastT = t
    if (t - seen > 0.25) refresh() // net in het bos (of terug): lees opnieuw wat er bewaard is
    seen = t
    scene.fog = fog
    scene.background = forestSky

    if (dig && sc06State.phase !== 'digging') cancelDig()
    if (!dig && sc06State.phase === 'digging') startDig()
    const ready = p >= SC06_READY && sc06State.phase === 'choosing'
    listen(ready)
    if (ready) walk(dt)
    else walking = lerp(walking, 0, 1 - Math.exp(-dt * 8))
    if (dig) {
      dig.t += dt
      if (dig.t >= DIG_SECONDS) finishDig()
    }

    // De kuil komt voor je voeten
    heading(forward)
    spot.copy(pos).addScaledVector(forward, AHEAD)
    const blocked = nearTree(spot, PIT_R + 0.25)
    if (sc06State.blocked !== blocked) sc06State.blocked = blocked
    const here = buried ? graveSpot : dig ? graveSpot : spot
    if (landing) {
      const { lat, lng } = metersToLatLng(landing, here.x, -here.z)
      const rl = Math.round(lat * 1e5) / 1e5
      const rg = Math.round(lng * 1e5) / 1e5
      if (sc06State.lat !== rl) sc06State.lat = rl
      if (sc06State.lng !== rg) sc06State.lng = rg
    }

    // --- Camera ---
    const intro = phase(p, 0.3, 0.7) // net geland: je kijkt eerst naar je voeten
    const d = dig ? dig.t : 0
    const kneel = dig ? phase(d, 0, 1) * (1 - phase(d, 7.4, DIG_SECONDS)) : 0
    const stepBack = dig ? phase(d, 7.4, DIG_SECONDS) : 0
    const look = ready ? 1 : 0
    pointerLook.lerp(tmp2.set(pointer.x * look, pointer.y * look), 1 - Math.exp(-dt * 3))
    let pitch = lerp(-1.25, buried && !dig ? PITCH_BURIED : PITCH, intro) + pointerLook.y * 0.08
    pitch = lerp(pitch, -0.95, kneel)
    if (dig) pitch = lerp(pitch, PITCH_BURIED, stepBack)
    const eye = EYE - kneel * 0.55 + Math.sin(stride) * 0.035 * walking + Math.sin(t * 1.3) * 0.006
    const feet = tmp.copy(pos).addScaledVector(forward, (AHEAD - KNEEL) * kneel) // naar de rand van de kuil en weer terug
    const shake = dig ? (phase(d, 0.4, 0.6) - phase(d, 2, 2.2) + phase(d, 6, 6.2) - phase(d, 7.2, 7.4)) * 0.004 : 0
    camera.position.set(feet.x + Math.sin(t * 31) * shake, eye + Math.sin(t * 27) * shake, feet.z)
    camera.position.add(group.position)
    // Via een eigen Euler: de rotatievolgorde van de gedeelde camera blijft ongemoeid
    camera.quaternion.setFromEuler(view.set(pitch, yaw - pointerLook.x * 0.14, Math.sin(stride * 0.5) * 0.006 * walking))
    camera.updateMatrixWorld()

    // --- Zaklamp: iets rechts onder je ogen, volgt muis of vinger ---
    camera.localToWorld(lamp.position.set(0.22, -0.3, -0.1))
    group.worldToLocal(lamp.position)
    const target = dig || buried ? tmp3.copy(here) : groundHit(camera, pointer, tmp3).point
    lampAim.lerp(target, 1 - Math.exp(-dt * 9))
    lamp.target.position.copy(lampAim)
    lamp.intensity = lerp(70, 14, kneel) * (1 + Math.sin(t * 13) * 0.015 + (Math.sin(t * 2.3) > 0.995 ? -0.25 : 0))

    // --- Markeringen en het graf ---
    spotRing.visible = ready
    spotRing.position.set(spot.x, 0.015, spot.z)
    spotOpacity.value = (blocked ? 0.25 : 0.55) * (0.8 + Math.sin(t * 3) * 0.2)
    if (!goal) goalOpacity.value = Math.max(goalOpacity.value - dt, 0)
    goalRing.visible = ready && goalOpacity.value > 0
    if (dig) showGrave(dig.t)
    else if (!buried) showGrave(0)
    if (dig) placePaper(dig.t, camera)
    else paper.visible = false

    return 1 - phase(p, SC06_FOREST + 0.03, 0.42)
  }
  const pointerLook = new THREE.Vector2()
  const view = new THREE.Euler(0, 0, 0, 'YXZ')
  const tmp2 = new THREE.Vector2()
  const tmp3 = new THREE.Vector3()

  return {
    group,
    descend,
    update,
    reset,
    dispose() {
      disposed = true
      listen(false)
      if (scene.fog === fog) scene.fog = null
      scene.background = sky
      scene.remove(group)
      crowns.dispose()
      trunks.dispose()
      stones.dispose()
      for (const item of disposables) item.dispose()
    },
  }
}

// ---------------------------------------------------------------------------

const clampUnit = (v) => Math.min(Math.max(v, -1), 1)
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
const isTyping = (el) => !!el?.closest?.('input, textarea, select, [contenteditable]')

/** Een kleine, vaste toevalsgenerator: het bos staat er elke keer hetzelfde bij. */
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function wrap(c, text, width) {
  const lines = []
  let line = ''
  for (const word of String(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && c.measureText(next).width > width) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}
