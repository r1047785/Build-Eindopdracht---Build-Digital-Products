import * as THREE from 'three/webgpu'
import { color } from 'three/tsl'
import { reactive } from 'vue'
import { getLanding, latLngToMap, mapToLatLng, saveLanding } from '../data/landing.js'
import { createMap, MAP_H, MAP_W } from './map.js'

const RED = '#d3161f' // iets feller dan de huisstijl: de kaart wordt nog donkerder door het vignet
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

export const FALL_SECONDS = 15
export const MAP_Y = -80 // net boven de boomtoppen van SC 04; SC 06 zakt naar deze hoogte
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
  const chart = createMap()
  const { reveal } = chart
  const map = new THREE.Mesh(chart.geometry, chart.material)
  map.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)),
  )
  group.add(map)
  rig.chart = chart // SC 07 gebruikt dezelfde kaart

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
      chart.dispose()
      cancel()
      reset()
      scene.remove(group)
      for (const item of [markMat, ringGeo, dotGeo]) item.dispose()
    },
  }
}
