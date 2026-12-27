import * as THREE from 'three/webgpu'
import { color, dot, float, mix, mx_noise_float, smoothstep, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl'
import { reactive, watch } from 'vue'
import { drawAvatar } from '../data/avatars.js'
import { getCase } from '../data/case.js'

const RED = '#b3141b'
const PAPER = '#e8e4da'
const FONT = '"Special Elite", monospace'
const W = 0.26 // halve map: breedte
const H = 0.35 // en hoogte
const FOV = 45
const PITCH = 1.2 // kijkhoek naar beneden, in radialen
const CLOSE_SECONDS = 2.5
const ARRIVE_SECONDS = 1.2 // zo lang komt SC 01 op uit het zwart

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

/**
 * Gedeeld met SC00.vue. draft: wat er nu in het formulier staat; het papier in 3D tekent dat live.
 * phase: 'open' (invullen) → 'closing' (map dicht, stempel, lamp uit) → 'boarded' (zwart; SC00.vue springt naar SC 01) → 'open'.
 */
export const sc00State = reactive({
  phase: 'open',
  draft: { name: '', age: '', photo: null, avatar: 0, secret: '', ...getCase() },
})

/** Breekt tekst af op de breedte van het papier; te lange woorden worden gesplitst. */
function wrap(c, text, width) {
  const lines = []
  for (const part of text.split('\n')) {
    let line = ''
    for (const word of part.split(' ')) {
      let rest = word
      if (line && c.measureText(`${line} ${rest}`).width <= width) {
        line += ` ${rest}`
        continue
      }
      if (line) lines.push(line)
      while (rest.length > 1 && c.measureText(rest).width > width) {
        let n = rest.length - 1
        while (n > 1 && c.measureText(rest.slice(0, n)).width > width) n--
        lines.push(rest.slice(0, n))
        rest = rest.slice(n)
      }
      line = rest
    }
    lines.push(line)
  }
  return lines
}

/**
 * SC 00 — Jouw dossier. Een bureau in het donker met een open dossiermap; wat je typt, verschijnt op het papier.
 * update(t, camera) zet het beeld; blackout(t) loopt elke frame door en geeft terug hoe zwart het beeld moet zijn (0–1).
 */
export function createSc00(scene) {
  const group = new THREE.Group()
  scene.add(group)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const disposables = []
  const track = (item) => (disposables.push(item), item)
  const std = (hex, roughness = 0.85) => track(new THREE.MeshStandardNodeMaterial({ color: hex, roughness }))
  const box = (w, h, d, mat, x, y, z, parent = group) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  // Plat vel dat naar boven kijkt
  const sheet = (w, h, mat, x, y, z, parent = group) => {
    const mesh = new THREE.Mesh(track(new THREE.PlaneGeometry(w, h)), mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  const canvasTexture = (w, h) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const tex = track(new THREE.CanvasTexture(canvas))
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    return { c: canvas.getContext('2d'), tex }
  }

  // --- Bureau: hout met nerf in TSL ---
  const woodMat = std(0x3a2616, 0.6)
  const grain = mx_noise_float(vec3(uv().mul(vec2(5, 90)), 0)).mul(0.5).add(0.5)
  woodMat.colorNode = mix(color(0x2a1a0e), color(0x4a3120), grain)
  sheet(3.2, 2.2, woodMat, 0, -0.002, 0)

  // --- Lamp, potlood en koffie rond de map ---
  const brass = std(0x6a5a38, 0.35)
  const shadeMat = std(0x1d2a20, 0.4)
  shadeMat.side = THREE.DoubleSide
  box(0.012, 0.42, 0.012, brass, -0.42, 0.21, -0.3)
  const foot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.07, 0.08, 0.02, 28)), brass)
  foot.position.set(-0.42, 0.01, -0.3)
  const shade = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.09, 28, 1, true)), shadeMat)
  shade.position.set(-0.37, 0.42, -0.26)
  shade.rotation.set(0.25, 0, 0.35)
  const mug = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.036, 0.09, 28)), std(0x55534d, 0.5))
  mug.position.set(0.36, 0.045, -0.25)
  const coffee = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.035, 0.002, 28)), std(0x120a05, 0.2))
  coffee.position.set(0.36, 0.0905, -0.25)
  group.add(foot, shade, mug, coffee)
  box(0.008, 0.008, 0.19, std(RED, 0.5), 0.31, 0.004, 0.06).rotation.y = 0.35

  const lamp = new THREE.SpotLight(0xffd2a0, 0, 0, 0.85, 0.9, 2)
  lamp.position.set(-0.3, 0.95, -0.3)
  lamp.target.position.set(0, 0, 0.02)
  const ambient = new THREE.AmbientLight(0x50505a, 0)
  group.add(lamp, lamp.target, ambient)

  // --- De map: rechts het papier, links de flap met de polaroid. De flap scharniert in het midden dicht. ---
  const boardMat = std(0xa8946f, 0.9)
  boardMat.colorNode = color(0xa8946f).mul(mx_noise_float(vec3(uv().mul(60), 4)).mul(0.08).add(0.95))
  box(W, 0.003, H, boardMat, W / 2, 0.0015, 0)
  box(0.09, 0.003, 0.02, boardMat, 0.2, 0.0015, -H / 2 - 0.009) // tabje
  const flap = new THREE.Group()
  flap.position.y = 0.014
  box(W, 0.003, H, boardMat, -W / 2, -0.0125, 0, flap)
  group.add(flap)

  const inkOn = (hex, tex, seed) => {
    const mat = std(hex, 0.85)
    const fibers = mx_noise_float(vec3(uv().mul(vec2(6, 160)), seed)).mul(0.035)
    const stains = mx_noise_float(vec3(uv().mul(4), seed + 1)).mul(0.06)
    const ink = texture(tex, uv())
    mat.colorNode = mix(color(hex).mul(float(0.92).add(fibers).add(stains)), ink.rgb, ink.a)
    return mat
  }

  const page = canvasTexture(768, 1066)
  sheet(0.232, 0.322, inkOn(PAPER, page.tex, 1), W / 2, 0.005, 0).rotation.z = -0.012

  // Polaroid: foto of avatar wordt zwart-wit met contrast en korrel in TSL
  const polaroid = new THREE.Group()
  polaroid.position.set(-W / 2, -0.008, -0.045)
  polaroid.rotation.y = 0.07
  flap.add(polaroid)
  box(0.17, 0.002, 0.2, std(0xdedacf, 0.6), 0, 0, 0, polaroid)
  const photo = canvasTexture(512, 512)
  const photoMat = std(0xffffff, 0.45)
  const luma = dot(texture(photo.tex, uv()).rgb, vec3(0.299, 0.587, 0.114))
  const noise = mx_noise_float(vec3(uv().mul(260), 7)).mul(0.07)
  photoMat.colorNode = vec3(smoothstep(-0.05, 0.85, luma).add(noise)).mul(vec3(0.86, 0.84, 0.8))
  sheet(0.146, 0.146, photoMat, 0, 0.0016, -0.014, polaroid)
  box(0.012, 0.003, 0.05, std(0x9a9c9e, 0.3), -0.04, 0.002, -0.095, polaroid) // paperclip

  // Buitenkant van de flap: omgekeerd aan het scharnier, zodat alles recht ligt als de map dicht is
  const outside = new THREE.Group()
  outside.rotation.z = Math.PI
  flap.add(outside)
  const label = canvasTexture(512, 256)
  sheet(0.17, 0.085, inkOn(PAPER, label.tex, 3), W / 2, 0.0145, -0.07, outside)

  const stampTex = canvasTexture(768, 224)
  const stampMat = track(new THREE.MeshStandardNodeMaterial({ transparent: true, roughness: 0.8 }))
  const cover = mx_noise_float(vec3(uv().mul(vec2(34, 10)), 5)).mul(0.5).add(0.5) // inkt die niet overal pakt
  const stampAlpha = uniform(0)
  stampMat.colorNode = color(RED)
  stampMat.opacityNode = texture(stampTex.tex, uv()).a.mul(smoothstep(0.2, 0.42, cover).mul(0.75).add(0.2)).mul(stampAlpha)
  const stamp = sheet(0.235, 0.0685, stampMat, W / 2, 0.016, 0.06, outside)
  stamp.rotation.z = 0.2

  // --- Tekenen: enkel als er iets verandert ---
  let disposed = false

  function drawPage() {
    const { name, age, secret } = sc00State.draft
    const { c, tex } = page
    c.clearRect(0, 0, 768, 1066)
    c.textBaseline = 'alphabetic'
    c.fillStyle = RED
    c.font = `58px ${FONT}`
    c.fillText('CASE FILE', 56, 104)
    c.fillRect(56, 126, 656, 5)
    const field = (title, y) => {
      c.fillStyle = '#6a665e'
      c.font = `27px ${FONT}`
      c.fillText(title, 56, y)
    }
    field('NAAM', 200)
    field('LEEFTIJD', 336)
    field('MIJN GEHEIM', 472)
    c.fillStyle = '#b9b4a8'
    for (const y of [266, 402]) c.fillRect(56, y, 656, 2)
    c.fillStyle = '#141414'
    c.font = `44px ${FONT}`
    c.fillText(name, 56, 254, 656)
    c.fillText(age, 56, 390, 656)
    // Kleiner lettertype tot het hele geheim op het vel past
    let size = 40
    let lines
    do {
      c.font = `${size}px ${FONT}`
      lines = wrap(c, secret, 656)
      size -= 2
    } while (lines.length * (size + 2) * 1.35 > 510 && size > 12)
    lines.forEach((line, i) => c.fillText(line, 56, 530 + i * (size + 2) * 1.35))
    tex.needsUpdate = true

    const l = label.c
    l.clearRect(0, 0, 512, 256)
    l.textAlign = 'center'
    l.fillStyle = '#141414'
    l.font = `40px ${FONT}`
    l.fillText('CASE FILE', 256, 96)
    l.font = `46px ${FONT}`
    l.fillText(name, 256, 180, 450)
    label.tex.needsUpdate = true
  }

  function drawStamp() {
    const { c, tex } = stampTex
    c.clearRect(0, 0, 768, 224)
    c.strokeStyle = c.fillStyle = '#ffffff'
    c.lineWidth = 12
    c.strokeRect(14, 14, 740, 196)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = `92px ${FONT}`
    c.fillText('VERTROUWELIJK', 384, 120, 690)
    tex.needsUpdate = true
  }

  function drawPhoto() {
    const { photo: src, avatar } = sc00State.draft
    if (!src) {
      drawAvatar(photo.c, avatar, 512)
      photo.tex.needsUpdate = true
      return
    }
    const image = new Image()
    image.onload = () => {
      if (disposed || sc00State.draft.photo !== src) return // intussen al iets anders gekozen
      photo.c.drawImage(image, 0, 0, 512, 512)
      photo.tex.needsUpdate = true
    }
    image.src = src
  }

  const d = sc00State.draft
  const stops = [
    watch(() => [d.name, d.age, d.secret], drawPage, { immediate: true }),
    watch(() => [d.photo, d.avatar], drawPhoto, { immediate: true }),
  ]
  drawStamp()
  document.fonts?.load(`40px ${FONT}`).then(() => {
    if (disposed) return
    drawPage()
    drawStamp()
  })

  // --- Tijd: de lamp floept aan; na "Instappen" sluit de map en wordt alles zwart ---
  let litFor = 0 // hoe lang het bureau al in beeld is
  let closing = 0
  let arriving = ARRIVE_SECONDS // seconden sinds de aankomst in SC 01
  let lastT = 0
  const speed = reduced ? 5 : 1

  function blackout(t) {
    const dt = Math.min(Math.max(t - lastT, 0), 0.1)
    lastT = t
    if (group.visible) litFor += dt
    if (sc00State.phase === 'closing') {
      closing += dt * speed
      if (closing >= CLOSE_SECONDS) {
        arriving = 0
        sc00State.phase = 'boarded'
      }
      return phase(closing, CLOSE_SECONDS - 0.45, CLOSE_SECONDS - 0.05)
    }
    if (sc00State.phase === 'boarded') {
      arriving += dt
      if (arriving >= ARRIVE_SECONDS) {
        closing = 0 // wie terugscrolt, vindt de map weer open
        sc00State.phase = 'open'
      }
      return 1 - phase(arriving, 0.15, ARRIVE_SECONDS)
    }
    return 0
  }

  const target = new THREE.Vector3()

  function update(t, camera) {
    // Lamp: even flikkeren bij het aangaan, uit met een klik op het einde
    const flicker = litFor < 0.5 ? 0 : litFor < 0.58 ? 0.7 : litFor < 0.72 ? 0.1 : clamp01((litFor - 0.72) / 0.25)
    const on = closing > CLOSE_SECONDS - 0.6 ? 0 : reduced ? 1 : flicker
    lamp.intensity = 4 * on
    ambient.intensity = 0.35 * on

    // Map dicht, dan valt de stempel
    const shut = reduced ? 0 : phase(closing, 0, 0.9)
    flap.rotation.z = -Math.PI * shut
    const hit = clamp01((closing - 1.15) / 0.12)
    stampAlpha.value = reduced ? 0 : hit
    stamp.scale.setScalar(lerp(1.9, 1, hit))
    const knock = closing > 1.27 ? Math.exp(-(closing - 1.27) * 14) * 0.006 : 0

    // Camera: schuin van boven. De map staat links naast het formulier, of erboven op een smal scherm.
    const narrow = camera.aspect < 1.1
    const tan = Math.tan((FOV * Math.PI) / 360)
    const roomX = narrow ? 0.94 : 0.54 // deel van het beeld dat voor de map vrij is
    const roomY = narrow ? 0.4 : 0.8
    const dist = Math.max((W * 2 + 0.03) / (2 * tan * camera.aspect * roomX), (H + 0.05) / (2 * tan * roomY))
    const right = narrow ? 0 : 0.43 * dist * tan * camera.aspect
    const down = narrow ? 0.54 * dist * tan : 0
    target.set(right, 0, down / Math.sin(PITCH))
    camera.position.set(
      target.x + Math.sin(t * 0.35) * 0.004,
      dist * Math.sin(PITCH) - knock,
      target.z + dist * Math.cos(PITCH),
    )
    camera.lookAt(target)
  }

  return {
    group,
    update,
    blackout,
    dispose() {
      disposed = true
      for (const stop of stops) stop()
      scene.remove(group)
      for (const item of disposables) item.dispose()
    },
  }
}
