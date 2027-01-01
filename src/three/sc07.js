import * as THREE from 'three/webgpu'
import { color, float, mix, positionLocal, smoothstep, texture, time, uniform } from 'three/tsl'
import { reactive } from 'vue'
import { getBurial } from '../data/burial.js'
import { getCase } from '../data/case.js'
import { getLanding, latLngToMap, mapToLatLng } from '../data/landing.js'
import { dig, DIG_METERS, getFinds, getHints, metersBetween, saveFind } from '../data/secrets.js'
import { createDossierPaper } from './dossier.js'
import { MAP_H, MAP_W } from './map.js'

const RED = '#d3161f'
const PAPER = '#e8e4da'
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

/** Scrollpunten in SC07.vue: tot MAP stijg je op uit het bos, vanaf READY kun je zoeken. */
export const SC07_MAP = 0.22
export const SC07_READY = 0.5

const ORIGIN = new THREE.Vector3(0, -800, 0) // ver van alle andere scènes
const HALF_FOV = Math.tan((45 / 2) * (Math.PI / 180))
const PAN = 6 // snelheid met het toetsenbord, in kaarteenheden per seconde
const WARMTH = [20000, 10000, 4000, DIG_METERS] // meter: grenzen van KOUD, LAUW, WARM en HEET

/**
 * Gedeeld met SC07.vue.
 * phase: 'missing' (nog niets begraven) → 'loading' → 'searching' ⇄ 'digging' → 'found' → ('next' →) 'searching' … → 'done'.
 * SC07.vue zet 'loading' (opnieuw proberen), 'digging' en 'next' met de knoppen; de rest gebeurt hier.
 * 'failed': de zaken konden niet geladen worden.
 * level: 0 (IJSKOUD) tot 4 (HEET). error: '', 'load' of 'dig'. missed: hier ligt niets.
 */
export const sc07State = reactive({ phase: 'loading', number: 1, total: 0, last: false, hints: [], level: 0, missed: false, error: '', dossier: null })

/**
 * SC 07 — Op zoek naar de anderen. Eerst stijgt de camera op van je graf (rise, op het beeld van SC 06),
 * dan hangt hij recht boven de kaart van SC 05 (update). Hier staat de kaart rechtop: x = oost, y = noord, de camera kijkt naar -z.
 */
export function createSc07(scene, rig) {
  const { chart } = rig
  const group = new THREE.Group()
  group.position.copy(ORIGIN)
  group.visible = false
  scene.add(group)
  const disposables = []
  const track = (item) => (disposables.push(item), item)

  group.add(new THREE.Mesh(chart.geometry, chart.material))

  // --- Stippen: een kern met een zachte gloed. Wit = je eigen graf, rood = gevonden ---
  const shown = uniform(0)
  const quad = track(new THREE.PlaneGeometry(2, 2))
  const radius = positionLocal.xy.length()
  function dotMaterial(hex) {
    const mat = track(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }))
    mat.colorNode = color(hex).mul(1.4)
    const halo = smoothstep(0.2, 1, radius).oneMinus().pow(2).mul(0.45)
    mat.opacityNode = smoothstep(0.24, 0.3, radius).oneMinus().max(halo).mul(shown)
    return mat
  }
  const redMat = dotMaterial(RED)
  const own = new THREE.Mesh(quad, dotMaterial(PAPER))
  const dots = new THREE.Group()
  group.add(own, dots)

  // --- Het vizier: de ring is precies de graafstraal. Hoe dichter bij, hoe roder de gloed ---
  const heat = uniform(0)
  const aim = uniform(0) // zichtbaarheid
  const RING = 0.4 // straal van de ring binnen het vlak
  const ringLine = smoothstep(0.018, 0.034, radius.sub(RING).abs()).oneMinus()
  const point = smoothstep(0.02, 0.035, radius).oneMinus()
  const pulse = time.mul(5).sin().mul(0.15).add(0.85)
  const glow = smoothstep(0, 1, radius).oneMinus().pow(2).mul(heat).mul(pulse).mul(0.75)
  const aimMat = track(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }))
  aimMat.colorNode = mix(color(PAPER), color(RED).mul(1.5), heat.mul(1.6).min(1))
  aimMat.opacityNode = ringLine.max(point).max(glow).min(float(1)).mul(aim)
  const vizier = new THREE.Mesh(quad, aimMat)
  const kmHigh = metersBetween(mapToLatLng(0.5, 0), mapToLatLng(0.5, 1)) / 1000
  const AIM_SIZE = ((DIG_METERS / 1000) * MAP_H) / kmHigh / RING
  group.add(vizier)

  // --- Het papier dat uit de kaart omhoogkomt ---
  const dossierPaper = track(createDossierPaper())
  const paperMat = track(new THREE.MeshBasicNodeMaterial({ fog: false }))
  paperMat.colorNode = texture(dossierPaper.texture).rgb.mul(0.85)
  const paper = new THREE.Mesh(track(new THREE.PlaneGeometry(0.21, 0.297)), paperMat)
  paper.visible = false
  group.add(paper)

  // --- Invoer: slepen (muis of vinger) en pijltjes/WASD ---
  const pos = new THREE.Vector2() // het midden van het scherm, op de kaart
  const vel = new THREE.Vector2()
  const want = new THREE.Vector2()
  const keys = new Set()
  let drag = null
  let height = 12
  const KEY_DIR = {
    ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
    ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1],
  }
  const endDrag = (e) => {
    if (drag?.id === e.pointerId) drag = null
  }
  const listeners = [
    ['keydown', (e) => {
      if (!KEY_DIR[e.code] || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.target?.closest?.('button, a, input, textarea, select, [contenteditable]')) return
      keys.add(e.code)
      e.preventDefault() // de pijltjes verschuiven hier de kaart, ze scrollen niet
    }],
    ['keyup', (e) => keys.delete(e.code)],
    ['pointerdown', (e) => {
      if (e.button === 0 && !drag && e.target?.closest?.('[data-pan]')) drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }],
    ['pointermove', (e) => {
      if (drag?.id !== e.pointerId) return
      const perPixel = (2 * height * HALF_FOV) / window.innerHeight
      pos.x -= (e.clientX - drag.x) * perPixel
      pos.y += (e.clientY - drag.y) * perPixel
      drag.x = e.clientX
      drag.y = e.clientY
    }],
    ['pointerup', endDrag],
    ['pointercancel', endDrag],
    ['blur', clearInput],
  ]
  function clearInput() {
    keys.clear()
    drag = null
    vel.set(0, 0)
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

  function move(dt) {
    want.set(0, 0)
    for (const code of keys) {
      want.x += KEY_DIR[code][0]
      want.y += KEY_DIR[code][1]
    }
    vel.lerp(want.clampLength(0, 1).multiplyScalar(PAN), 1 - Math.exp(-dt * 8))
    pos.addScaledVector(vel, dt)
    pos.x = THREE.MathUtils.clamp(pos.x, -MAP_W / 2, MAP_W / 2)
    pos.y = THREE.MathUtils.clamp(pos.y, -MAP_H / 2, MAP_H / 2)
  }

  // --- De zaken ---
  const grave = new THREE.Vector2()
  const missedAt = new THREE.Vector2()
  let cases = []
  let current = null
  let busy = false
  let disposed = false
  let foundFor = 0 // seconden sinds het papier omhoogkomt
  const toMap = ({ lat, lng }, out) => {
    const { u, v } = latLngToMap(lat, lng)
    return out.set((u - 0.5) * MAP_W, (v - 0.5) * MAP_H)
  }
  const here = () => mapToLatLng(pos.x / MAP_W + 0.5, pos.y / MAP_H + 0.5)

  function addDot(c) {
    const dot = new THREE.Mesh(quad, redMat)
    const at = toMap(c, new THREE.Vector2())
    dot.position.set(at.x, at.y, 0.02)
    dots.add(dot)
  }

  function nextCase() {
    const finds = getFinds()
    const left = cases.filter((c) => !finds.includes(c.id))
    current = left[0] ?? null
    sc07State.dossier = null
    sc07State.missed = false
    if (!current) {
      sc07State.phase = 'done'
      return
    }
    sc07State.number = cases.indexOf(current) + 1
    sc07State.last = left.length === 1
    sc07State.hints = current.hints
    sc07State.phase = 'searching'
  }

  async function load() {
    busy = true
    sc07State.error = ''
    try {
      const list = await getHints()
      if (disposed) return
      cases = list
      sc07State.total = cases.length
      const finds = getFinds()
      dots.clear()
      for (const c of cases) if (finds.includes(c.id)) addDot(c)
      nextCase()
    } catch {
      if (disposed) return
      sc07State.error = 'load'
      sc07State.phase = 'failed'
    } finally {
      busy = false
    }
  }

  async function tryDig() {
    busy = true
    sc07State.error = ''
    sc07State.missed = false
    try {
      const [dossier] = await Promise.all([dig(current.id, here()), new Promise((done) => setTimeout(done, 600))])
      if (disposed) return
      if (dossier) {
        saveFind(current.id)
        addDot(current)
        dossierPaper.draw(dossier)
        foundFor = 0
        sc07State.dossier = dossier
        sc07State.phase = 'found'
      } else {
        missedAt.copy(pos)
        sc07State.missed = true
        sc07State.phase = 'searching'
      }
    } catch {
      if (disposed) return
      sc07State.error = 'dig'
      sc07State.phase = 'searching'
    } finally {
      busy = false
    }
  }

  let placed = false
  function refresh() {
    const burial = getCase() && getLanding() && getBurial()
    if (!burial) {
      sc07State.phase = 'missing'
      return
    }
    toMap(burial, grave)
    if (!placed) pos.copy(grave)
    placed = true
    if (sc07State.phase === 'missing') sc07State.phase = 'loading'
  }

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  const down = new THREE.Quaternion()
  const DOWN = new THREE.Euler(-Math.PI / 2, 0, 0, 'YXZ')
  const heading = new THREE.Euler(0, 0, 0, 'YXZ')
  let used = false
  let seen = -1
  let lastT = 0
  let wide = 0 // 1 = de hele kaart in beeld, op het einde

  /** scene.js roept dit elke frame op, voor de updates. */
  function reset() {
    if (!used) listen(false) // de kaart is niet meer in beeld
    used = false
  }

  /** Leest wat er bewaard is als je de sectie binnenkomt. Geeft terug of de kaart in beeld is (anders nog het bos). */
  function enter(p, t) {
    if (t - seen > 0.25) refresh()
    seen = t
    return sc07State.phase !== 'missing' && p >= SC07_MAP
  }

  /** Het begin: de camera van SC 06 stijgt op van je graf. Geeft de fade terug. */
  function rise(p, camera) {
    if (!calm.matches) {
      const k = clamp01(p / SC07_MAP)
      heading.setFromQuaternion(camera.quaternion)
      DOWN.y = heading.y
      camera.quaternion.slerp(down.setFromEuler(DOWN), ease(k))
      camera.position.y += 24 * k * k
      camera.updateMatrixWorld()
    }
    return phase(p, 0.08, SC07_MAP - 0.01)
  }

  /** De kaart. p: scrollvoortgang van #sc07 (≥ SC07_MAP). Geeft de fade terug. */
  function update(p, t, camera) {
    used = true
    const dt = document.hidden ? 0 : Math.min(Math.max(t - lastT, 0), 0.1)
    lastT = t
    if (!busy) {
      if (sc07State.phase === 'loading') load()
      else if (sc07State.phase === 'digging') tryDig()
      else if (sc07State.phase === 'next') nextCase()
    }

    const searching = sc07State.phase === 'searching'
    listen(p >= SC07_READY && searching)
    if (listening) move(dt)
    if (sc07State.missed && pos.distanceTo(missedAt) > 0.15) sc07State.missed = false

    // --- Camera: recht boven de kaart ---
    const up = calm.matches ? 1 : phase(p, SC07_MAP, SC07_READY)
    const done = sc07State.phase === 'done' ? 1 : 0
    wide = calm.matches ? done : lerp(wide, done, 1 - Math.exp(-dt * 1.5))
    height = camera.aspect < 1 ? 17 : 12 // op een smal scherm hoger, anders zie je te weinig kaart
    const whole = (Math.max(MAP_H, MAP_W / camera.aspect) / 2 / HALF_FOV) * 1.08
    const h = lerp(lerp(4, height, up), whole, wide)
    const x = lerp(lerp(grave.x, pos.x, up), 0, wide)
    const y = lerp(lerp(grave.y, pos.y, up), 0, wide)
    camera.position.set(x, y, h).add(group.position)
    camera.quaternion.identity()
    camera.updateMatrixWorld()

    chart.reveal.value = phase(p, SC07_MAP, SC07_READY - 0.02)
    shown.value = chart.reveal.value
    const size = h * 0.026 // stippen blijven op het scherm even groot
    own.position.set(grave.x, grave.y, 0.02)
    own.scale.setScalar(size)
    for (const dot of dots.children) dot.scale.setScalar(size)

    // --- Vizier en meter ---
    const meters = current ? metersBetween(here(), current) : Infinity
    const level = WARMTH.filter((limit) => meters <= limit).length
    if (sc07State.level !== level) sc07State.level = level
    const active = searching || sc07State.phase === 'digging'
    aim.value = lerp(aim.value, active && p >= SC07_READY ? 1 : 0, 1 - Math.exp(-dt * 8))
    heat.value = lerp(heat.value, clamp01(1 - meters / 15000) ** 2, 1 - Math.exp(-dt * 6))
    vizier.position.set(pos.x, pos.y, 0.04)
    vizier.scale.setScalar(AIM_SIZE * (sc07State.phase === 'digging' && !calm.matches ? 0.92 + Math.sin(t * 22) * 0.08 : 1))

    // --- Het papier: van de kaart naar je handen ---
    paper.visible = sc07State.phase === 'found'
    if (paper.visible) {
      foundFor += dt
      const k = calm.matches ? 1 : phase(foundFor, 0, 1.4)
      const away = Math.max(0.52, 0.105 / (HALF_FOV * 0.85 * camera.aspect))
      paper.position.set(x, lerp(y, y + 0.05 * away, k), lerp(0.1, h - away, k))
      paper.scale.setScalar(lerp(2, 1, k))
      paper.rotation.z = (1 - k) * 0.5
    }

    return 1 - phase(p, SC07_MAP, SC07_MAP + 0.08)
  }

  return {
    group,
    enter,
    rise,
    update,
    reset,
    dispose() {
      disposed = true
      listen(false)
      // Een volgende scène laadt opnieuw en begint bij de eerste zaak die nog niet gevonden is
      Object.assign(sc07State, { phase: 'loading', dossier: null, missed: false, error: '' })
      scene.remove(group)
      for (const item of disposables) item.dispose()
    },
  }
}
