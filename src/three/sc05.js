import * as THREE from 'three/webgpu'
import { color, float, fract, fwidth, min, mix, mx_fractal_noise_float, mx_noise_float, positionLocal, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl'
import { reactive } from 'vue'
import { getLanding, latLngToMap, MAP_BOUNDS, mapToLatLng, saveLanding } from '../data/landing.js'

const RED = '#d3161f' // iets feller dan de huisstijl: de kaart wordt nog donkerder door het vignet
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

export const FALL_SECONDS = 15
export const MAP_Y = -80 // net boven de boomtoppen van SC 04; SC 06 zakt naar deze hoogte
const MAP_H = 30 // zuid → noord, in wereldeenheden
const MAP_W = (MAP_H * (MAP_BOUNDS.lngMax - MAP_BOUNDS.lngMin) * Math.cos((45.825 * Math.PI) / 180)) / (MAP_BOUNDS.latMax - MAP_BOUNDS.latMin)
const PITCH_START = Math.atan(0.7) // = kijkhoek van het eindbeeld van SC 04
const PITCH_DOWN = (86 * Math.PI) / 180
const CLOSE = 9 // hoogte boven de kaart als je landt
const EDGE = 0.75 // zo dicht bij de rand kun je sturen: net binnen het kader

/** Gedeeld met SC05.vue. phase: idle → falling → landed */
export const sc05State = reactive({ phase: 'idle', seconds: FALL_SECONDS })

/**
 * SC 05 — Kies je landingsplek. Loopt verder op het eindbeeld van SC 04:
 * scene.js zet eerst SC 02 tot en met SC 04 op p = 1, daarna neemt SC 05 de camera over.
 * Scroll kantelt de camera; op p = 1 begint een val van 15 seconden waarin de bezoeker zelf stuurt.
 * Na de landing loopt alles weer op scroll: terug lost de kaart op, vooruit staat dezelfde plek er weer.
 */
export function createSc05(scene, rig) {
  const { chute, toggles, rain, bag } = rig
  const rainCount = rain.count
  const group = new THREE.Group()
  scene.add(group)

  // --- De kaart: een vlak met lokaal x = oost en y = noord. De camera kijkt naar +z, dus oost = -x ---
  const { canvas, draw } = createMapCanvas()
  const mapTexture = new THREE.CanvasTexture(canvas) // R = inkt, G = water
  mapTexture.colorSpace = THREE.NoColorSpace
  mapTexture.anisotropy = 8
  let disposed = false
  document.fonts.load('64px "Special Elite"').then(() => {
    if (disposed) return
    draw()
    mapTexture.needsUpdate = true
  }).catch(() => {})

  const reveal = uniform(0)
  const local = positionLocal.xy
  const m = local.div(vec2(MAP_W, MAP_H)).add(0.5)
  const tex = texture(mapTexture, m.clamp(0, 1))
  // Hoogtelijnen: vlak aan de Columbia, steeds steiler naar het oosten
  const hills = mx_fractal_noise_float(vec3(m.mul(vec2(6, 7)), 3.7), 3).mul(0.5).add(0.5)
  const height = hills.mul(smoothstep(0.2, 1, m.x).mul(17).add(3))
  const slope = fwidth(height)
  const cell = fract(height)
  const contour = smoothstep(0.5, 1.5, min(cell, float(1).sub(cell)).div(slope.max(1e-4))).oneMinus()
    .mul(smoothstep(0.25, 0.7, slope).oneMinus()) // te dicht op elkaar: laat ze uitfaden
  const ink = tex.r.max(contour.mul(0.16).mul(tex.g.oneMinus()))
  const stain = mx_fractal_noise_float(vec3(m.mul(5), 9), 3).mul(0.006)
  const ground = tex.g.mul(0.024).add(0.005).add(stain).max(0)
  const ragged = min(min(m.x, m.x.oneMinus()), min(m.y, m.y.oneMinus())).add(mx_noise_float(vec3(m.mul(40), 1)).mul(0.008))
  const sheet = mix(vec3(ground), vec3(0.8, 0.77, 0.69), ink.mul(0.85)).mul(smoothstep(0.002, 0.014, ragged))
  // De overgang: ruis bepaalt waar de kaart eerst door mist en bos heen komt
  const cloud = mx_fractal_noise_float(vec3(local.mul(0.14), 0), 4).mul(0.5).add(0.5).clamp(0, 1)
  const mask = smoothstep(0, 0.14, reveal.mul(1.2).sub(cloud))
  const rim = mask.mul(mask.oneMinus()).mul(0.5)

  const mapMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })
  mapMat.colorNode = sheet.add(vec3(0.3, 0.31, 0.33).mul(rim))
  mapMat.opacityNode = mask
  const mapGeo = new THREE.PlaneGeometry(400, 400)
  const map = new THREE.Mesh(mapGeo, mapMat)
  map.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)),
  )
  group.add(map)

  // --- De rode markering ---
  const markMat = new THREE.MeshBasicNodeMaterial({ fog: false })
  markMat.colorNode = color(RED).mul(1.4)
  const ringGeo = new THREE.RingGeometry(0.8, 1, 48)
  const dotGeo = new THREE.CircleGeometry(0.16, 24)
  const marker = new THREE.Group()
  marker.add(new THREE.Mesh(ringGeo, markMat), new THREE.Mesh(dotGeo, markMat))
  marker.quaternion.copy(map.quaternion)
  group.add(marker)

  // --- Sturen: elke invoer geeft een richting (x = oost, y = noord), nooit meteen een plek ---
  const keys = new Set()
  const mouse = new THREE.Vector2()
  const touch = new THREE.Vector2()
  let touchFrom = null
  const dir = new THREE.Vector2()
  const KEY_DIR = {
    ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
    ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1],
  }
  const listeners = [
    ['keydown', (e) => {
      if (!KEY_DIR[e.code] || e.ctrlKey || e.metaKey || e.altKey) return
      keys.add(e.code)
      mouse.set(0, 0) // anders trekt een stilstaande muis je terug na het loslaten
    }],
    ['keyup', (e) => keys.delete(e.code)],
    ['pointermove', (e) => {
      if (e.pointerType === 'mouse') mouse.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2)
    }],
    ['mouseout', (e) => !e.relatedTarget && mouse.set(0, 0)], // muis buiten het venster
    ['touchstart', (e) => {
      touchFrom = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      touch.set(0, 0)
    }],
    ['touchmove', (e) => {
      const { clientX: x, clientY: y } = e.touches[0]
      touchFrom ??= { x, y } // de vinger stond al op het scherm toen de val begon
      touch.set(x - touchFrom.x, touchFrom.y - y).divideScalar(90)
    }],
    ['touchend', stopTouch],
    ['touchcancel', stopTouch],
    ['blur', clearInput],
  ]
  function stopTouch() {
    touchFrom = null
    touch.set(0, 0)
  }
  function clearInput() {
    keys.clear()
    mouse.set(0, 0)
    stopTouch()
  }
  function listen(on) {
    clearInput()
    for (const [type, fn] of listeners) {
      if (on) window.addEventListener(type, fn, { passive: true })
      else window.removeEventListener(type, fn)
    }
  }

  function readInput() {
    dir.set(0, 0)
    for (const code of keys) dir.add(touchTmp.fromArray(KEY_DIR[code]))
    if (keys.size) return dir.clampLength(0, 1)
    dir.copy(touchFrom ? touch : mouse)
    if (dir.length() < 0.08) dir.set(0, 0) // rustzone in het midden
    return dir.clampLength(0, 1)
  }
  const touchTmp = new THREE.Vector2()

  // --- De val ---
  const pos = new THREE.Vector2() // plek op de kaart, t.o.v. het midden
  const vel = new THREE.Vector2()
  let elapsed = 0
  let lastT = 0
  let falling = false

  const saved = getLanding()
  if (saved) {
    const { u, v } = latLngToMap(saved.lat, saved.lng)
    pos.set((clamp01(u) - 0.5) * MAP_W, (clamp01(v) - 0.5) * MAP_H)
    elapsed = FALL_SECONDS
  }
  sc05State.phase = saved ? 'landed' : 'idle'

  function start() {
    falling = true
    elapsed = 0
    pos.set(0, 0)
    vel.set(0, 0)
    listen(true)
    sc05State.seconds = FALL_SECONDS
    sc05State.phase = 'falling'
  }

  function land() {
    falling = false
    elapsed = FALL_SECONDS
    vel.set(0, 0)
    listen(false)
    sc05State.seconds = 0
    saveLanding(mapToLatLng(pos.x / MAP_W + 0.5, pos.y / MAP_H + 0.5))
    sc05State.phase = 'landed'
  }

  // De val afgebroken (component weg): de volgende keer begint hij opnieuw
  function cancel() {
    if (!falling) return
    falling = false
    elapsed = 0
    listen(false)
    if (sc05State.phase === 'falling') sc05State.phase = 'idle'
  }

  function step(dt) {
    elapsed += dt
    if (elapsed >= FALL_SECONDS) return land()
    const f = elapsed / FALL_SECONDS
    const settle = clamp01((FALL_SECONDS - elapsed) / 0.8) // de laatste meters kom je vanzelf tot stilstand
    readInput().multiplyScalar(lerp(3, 1.5, f)) // dichter bij de grond: trager over de kaart
    vel.lerp(dir, 1 - Math.exp(-dt * 1.3))
    pos.addScaledVector(vel, dt * settle)
    const maxX = MAP_W / 2 - EDGE
    const maxY = MAP_H / 2 - EDGE
    if (Math.abs(pos.x) > maxX) { pos.x = Math.sign(pos.x) * maxX; vel.x = 0 }
    if (Math.abs(pos.y) > maxY) { pos.y = Math.sign(pos.y) * maxY; vel.y = 0 }
    sc05State.seconds = Math.ceil(FALL_SECONDS - elapsed)
  }

  const oldView = new THREE.Matrix4()
  const delta = new THREE.Matrix4()
  const hands = new THREE.Matrix4()
  const look = new THREE.Vector3()

  /** Zet terug wat SC 05 aan objecten van SC 04 verandert; scene.js roept het elke frame op, voor de updates. */
  function reset() {
    toggles.matrixAutoUpdate = true
    rain.count = rainCount
  }

  function update(p, t, camera) {
    // Een verborgen tabblad tekent niet: de kloktijd van die pauze telt niet mee
    const dt = document.hidden ? 0 : Math.min(Math.max(t - lastT, 0), 0.5)
    lastT = t
    if (falling && sc05State.phase !== 'falling') cancel() // SC05.vue is verdwenen
    if (falling) step(dt)
    else if (sc05State.phase === 'idle' && p >= 0.999) start()
    if (falling) p = 1

    const f = elapsed / FALL_SECONDS
    const back = phase(p, 0.5, 1) // na de landing: terugscrollen draait de kaart weer weg
    const tilt = phase(p, 0.1, 0.8)
    const shown = clamp01((elapsed - 0.5) / 4.5) * back
    const descent = ease(f) * back
    const settle = falling ? clamp01((FALL_SECONDS - elapsed) / 0.8) * clamp01(elapsed) : 0

    oldView.copy(camera.matrixWorld)
    const { x: cx, y: cy, z: cz } = camera.position // = eindbeeld van SC 04
    const startHeight = cy - MAP_Y
    const lean = 1 / Math.tan(PITCH_DOWN) // je kijkt nét niet loodrecht: het midden ligt iets voor je
    const mapZ = cz + startHeight * lean
    map.position.set(cx, MAP_Y, mapZ)

    // Camera: kantelt naar beneden, zakt naar de kaart en schuift mee naar waar je stuurt
    const h = lerp(startHeight, CLOSE, descent)
    camera.position.set(
      cx - pos.x * descent + Math.sin(t * 0.9) * 0.12 * settle,
      MAP_Y + h,
      lerp(cz, mapZ + pos.y - h * lean, descent) + Math.sin(t * 0.7 + 1) * 0.12 * settle,
    )
    const pitch = lerp(PITCH_START, PITCH_DOWN, tilt)
    camera.lookAt(look.set(0, -Math.sin(pitch), Math.cos(pitch)).add(camera.position))
    camera.rotateZ(-vel.x * 0.05 * settle + Math.sin(t * 0.6) * 0.012 * settle)
    camera.rotateX(vel.y * 0.02 * settle)
    camera.updateMatrixWorld()

    // Wat SC 04 in je handen legde, beweegt met je blik mee
    delta.copy(oldView).invert().premultiply(camera.matrixWorld)
    toggles.matrixAutoUpdate = false
    // De stuurlijnen schuiven links en rechts in beeld; aan de kant waar je heen stuurt, trek je de lijn omlaag
    hands.makeRotationZ(-vel.x * 0.03 * settle)
    hands.scale(look.set(lerp(1, Math.min(1, camera.aspect / 1.6), tilt), 1, 1))
    hands.setPosition(0, 0, -0.4 * tilt)
    toggles.matrix.copy(oldView).invert().premultiply(hands).premultiply(camera.matrixWorld)
    bag.position.applyMatrix4(delta)
    chute.position.copy(camera.position)
    chute.position.y += lerp(-0.3, 0.6, tilt) // boven je hoofd, anders lopen de lijnen door het midden van de kaart

    // Mist, regen en bos lossen op; de kaart komt door
    reveal.value = shown
    if (scene.fog) scene.fog.density *= 1 - shown
    rain.position.copy(camera.position)
    rain.count = Math.round(rainCount * (1 - shown))

    // De markering blijft op het scherm ongeveer even groot
    const size = h * 0.028 * phase(shown, 0.5, 1) * (1 + Math.sin(t * 4) * 0.06 * settle)
    marker.visible = size > 0.001
    marker.scale.setScalar(Math.max(size, 0.001))
    marker.position.set(cx - pos.x, MAP_Y + 0.1, mapZ + pos.y)
    return 0
  }

  return {
    group,
    update,
    reset,
    dispose() {
      disposed = true
      cancel()
      reset()
      scene.remove(group)
      for (const item of [mapTexture, mapMat, mapGeo, markMat, ringGeo, dotGeo]) item.dispose()
    },
  }
}

// ---------------------------------------------------------------------------
// De stafkaart, zelf getekend. Rood kanaal = inkt, groen kanaal = water.

const RIVERS = [
  { // Columbia River
    width: 70,
    path: [[45.54, -122.15], [45.557, -122.28], [45.575, -122.38], [45.588, -122.46], [45.596, -122.56], [45.618, -122.67], [45.632, -122.72], [45.655, -122.768], [45.69, -122.774], [45.72, -122.77], [45.76, -122.77], [45.8, -122.788], [45.86, -122.798], [45.9, -122.812], [45.95, -122.825], [46.0, -122.856], [46.05, -122.885], [46.085, -122.92], [46.12, -123.0]],
  },
  { width: 26, path: [[45.5, -122.665], [45.55, -122.69], [45.58, -122.75], [45.62, -122.79], [45.65, -122.768]] }, // Willamette
  { // Lewis River, met Lake Merwin en Yale Lake
    width: 20,
    path: [[45.852, -122.79], [45.862, -122.755], [45.89, -122.735], [45.908, -122.715], [45.925, -122.68], [45.94, -122.63], [45.943, -122.59], [45.956, -122.555]],
  },
  { width: 44, path: [[45.956, -122.555], [45.966, -122.5], [45.985, -122.45], [45.978, -122.4], [45.964, -122.335]] },
  { width: 50, path: [[45.97, -122.33], [46.0, -122.32], [46.04, -122.29], [46.07, -122.2]] },
  { width: 11, path: [[45.876, -122.745], [45.862, -122.69], [45.832, -122.62], [45.815, -122.57], [45.832, -122.5], [45.815, -122.38], [45.82, -122.2]] }, // East Fork
  { width: 11, path: [[46.035, -122.875], [46.045, -122.8], [46.03, -122.73], [46.06, -122.6], [46.07, -122.4], [46.09, -122.2]] }, // Kalama
]
const PLACES = [
  { name: 'Ariel', lat: 45.972, lng: -122.57 },
  { name: 'Woodland', lat: 45.9046, lng: -122.744 },
  { name: 'Battle Ground', lat: 45.7809, lng: -122.5334 },
  { name: 'Tena Bar', lat: 45.718, lng: -122.7594 },
]
const RIVER_NAMES = [
  { name: 'Columbia River', lat: 45.8, lng: -122.82, angle: 1.45 },
  { name: 'Lewis River', lat: 45.912, lng: -122.61, angle: -0.3 },
]

function createMapCanvas() {
  const H = Math.min(window.screen.width, window.screen.height) < 700 ? 2048 : 4096
  const W = Math.round((H * MAP_W) / MAP_H)
  const s = H / 4096
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const xy = (lat, lng) => {
    const { u, v } = latLngToMap(lat, lng)
    return [u * W, (1 - v) * H]
  }
  const inkColor = (level) => `rgb(${level}, 0, 0)`

  function line(x1, y1, x2, y2) {
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }

  function river(path) {
    const pts = path.map(([lat, lng]) => xy(lat, lng))
    ctx.beginPath()
    ctx.moveTo(...pts[0])
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2)
    }
    ctx.lineTo(...pts[pts.length - 1])
    ctx.stroke()
  }

  function label(text, x, y, size, level) {
    ctx.font = `${size * s}px "Special Elite", "Courier New", monospace`
    ctx.lineJoin = 'round'
    ctx.lineWidth = 16 * s
    ctx.strokeStyle = '#000'
    ctx.strokeText(text, x, y) // zwarte rand: leesbaar over lijnen heen
    ctx.fillStyle = inkColor(level)
    ctx.fillText(text, x, y)
  }

  function draw() {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, W, H)

    // Raster: elke 0,05°, met om de 0,1° een duidelijkere lijn
    for (let i = 0; i <= 14; i++) {
      const [x] = xy(46, MAP_BOUNDS.lngMin + i * 0.05)
      ctx.lineWidth = (i % 2 ? 2 : 3) * s
      ctx.strokeStyle = inkColor(i % 2 ? 22 : 44)
      line(x, 0, x, H)
    }
    for (let i = 0; i <= 11; i++) {
      const [, y] = xy(MAP_BOUNDS.latMin + i * 0.05, -122)
      ctx.lineWidth = (i % 2 ? 2 : 3) * s
      ctx.strokeStyle = inkColor(i % 2 ? 22 : 44)
      line(0, y, W, y)
    }

    // Rivieren: eerst alle oevers, dan al het water, zodat ze in elkaar overlopen
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const r of RIVERS) {
      ctx.strokeStyle = inkColor(150)
      ctx.lineWidth = (r.width + 8) * s
      river(r.path)
    }
    for (const r of RIVERS) {
      ctx.strokeStyle = 'rgb(0, 255, 0)'
      ctx.lineWidth = r.width * s
      river(r.path)
    }

    // Vouwen in het papier
    ctx.strokeStyle = inkColor(7)
    ctx.lineWidth = 7 * s
    for (const k of [1 / 3, 2 / 3]) {
      line(W * k, 0, W * k, H)
      line(0, H * k, W, H * k)
    }

    // Kader en graden
    ctx.strokeStyle = inkColor(120)
    ctx.lineWidth = 5 * s
    ctx.strokeRect(74 * s, 74 * s, W - 148 * s, H - 148 * s)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    for (let i = 1; i <= 5; i++) {
      const lat = MAP_BOUNDS.latMin + i * 0.1 - 0.05
      label(`${lat.toFixed(1)}°N`, 100 * s, xy(lat, -122)[1] - 34 * s, 40, 90)
    }
    for (let i = 1; i <= 6; i++) {
      const lng = MAP_BOUNDS.lngMin + i * 0.1 + 0.05
      label(`${Math.abs(lng).toFixed(1)}°W`, xy(46, lng)[0] + 14 * s, H - 112 * s, 40, 90)
    }

    // Namen
    for (const r of RIVER_NAMES) {
      ctx.save()
      ctx.translate(...xy(r.lat, r.lng))
      ctx.rotate(r.angle)
      ctx.textAlign = 'center'
      label(r.name, 0, 0, 62, 150)
      ctx.restore()
    }
    for (const place of PLACES) {
      const [x, y] = xy(place.lat, place.lng)
      ctx.fillStyle = inkColor(255)
      ctx.strokeStyle = '#000'
      ctx.lineWidth = 8 * s
      ctx.beginPath()
      ctx.arc(x, y, 13 * s, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fill()
      label(place.name, x + 32 * s, y, 72, 235)
    }
  }

  draw()
  return { canvas, draw }
}
