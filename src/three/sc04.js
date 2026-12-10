import * as THREE from 'three/webgpu'
import { color, float, fract, hash, instanceIndex, mix, positionLocal, step, time, uniform, uv, vec3 } from 'three/tsl'
import { AISLE_X } from './cabin.js'

const RED = '#b3141b'
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

const REAR_DOOR = new THREE.Vector3(AISLE_X, 1.3, 2.6) // = eindblik van 3D
const SEAT_18C = new THREE.Vector3(0, 0.5, 0.02) // waar de das blijft liggen
const STAND = new THREE.Vector3(0.45, 1.62, 0.15)
const DOOR_STOP = new THREE.Vector3(AISLE_X, 1.62, 1.75)
const STAIR_TOP = new THREE.Vector3(AISLE_X, 1.55, 2.95)
const STAIR_BOTTOM = new THREE.Vector3(AISLE_X, -1.4, 6.6)
const FALL_END = new THREE.Vector3(AISLE_X, -36, 24)
const HANG = new THREE.Vector3(AISLE_X, -44, 28)
const STEPS = 9
const GROUND_Y = -95

const BAG_HELD = new THREE.Vector3(0.28, -0.62, -0.35) // in je rechterhand, onderaan in beeld
const PACK_CHEST = new THREE.Vector3(0, -0.44, -0.24) // op je borst

/**
 * SC 04 — De sprong. Loopt naadloos verder op het eindbeeld van 3D:
 * scene.js zet eerst SC 02 en 3A–3D op p = 1, daarna past update() enkel aan wat in SC 04 verandert.
 * Opstaan, das achterlaten, geld en parachute nemen, naar de achterdeur, de trap af, springen, de parachute gaat open.
 * reset() zet terug wat SC 04 aan gedeelde objecten verandert; scene.js roept het elke frame op, voor de updates.
 */
export function createSc04(scene, rig) {
  const { cabin, rearDoor, rearLamp, bag, chutes } = rig
  const group = new THREE.Group()
  scene.add(group)
  const disposables = []
  const track = (item) => (disposables.push(item), item)
  const basic = (hex) => track(new THREE.MeshBasicNodeMaterial({ color: hex }))
  const mesh = (geo, mat, x, y, z, parent = group) => {
    const m = new THREE.Mesh(track(geo), mat)
    m.position.set(x, y, z)
    parent.add(m)
    return m
  }

  // De das die op stoel 18C blijft liggen
  const tie = mesh(new THREE.BoxGeometry(0.07, 0.008, 0.42), basic(0x0b0b0c), SEAT_18C.x, SEAT_18C.y, SEAT_18C.z)
  tie.rotation.y = 0.4

  // Jouw eigen parachutepak, zoals die in de stapel van 3B
  const topPack = chutes.children[chutes.children.length - 1]
  const pack = new THREE.Mesh(topPack.geometry, topPack.material) // gedeelde geometrie en materiaal: 3B ruimt ze op
  group.add(pack)

  // --- De achtertrap: treden en leuningen, schuin naar beneden onder de staart ---
  const stepMat = basic(0x2c2c2e)
  for (let i = 0; i < STEPS; i++) mesh(new THREE.BoxGeometry(0.8, 0.05, 0.4), stepMat, AISLE_X, -0.32 * i, 2.95 + 0.41 * i)
  const railLen = Math.hypot(0.32 * (STEPS - 1), 0.41 * (STEPS - 1)) + 0.6
  for (const dx of [-0.42, 0.42]) {
    const rail = mesh(new THREE.BoxGeometry(0.03, 0.03, railLen), basic(0x4a4a4e), AISLE_X + dx, -1.28 + 0.9, 2.95 + 1.64)
    rail.rotation.x = Math.atan2(0.32, 0.41)
  }

  // --- De 727 van buiten: romp, staartkegel, kielvlak met rood lampje, drie motoren achteraan ---
  const hullMat = basic(0x121418)
  const hull = mesh(new THREE.CylinderGeometry(2.2, 2.2, 16, 24), hullMat, AISLE_X, 1, -3) // van binnen onzichtbaar (alleen buitenkant)
  hull.rotation.x = Math.PI / 2
  const tailCone = mesh(new THREE.ConeGeometry(2.2, 6, 24, 1, true), hullMat, AISLE_X, 1, 8) // open: geen schijf die het zicht van de trap blokkeert
  tailCone.rotation.x = Math.PI / 2
  mesh(new THREE.BoxGeometry(0.25, 4, 3), hullMat, AISLE_X, 4.4, 8.4)
  for (const [x, y, z] of [[AISLE_X - 2.8, 1.8, 6.2], [AISLE_X + 2.8, 1.8, 6.2], [AISLE_X, 3.2, 7.6]]) {
    const engine = mesh(new THREE.CylinderGeometry(0.6, 0.6, 3.2, 16), basic(0x1a1c20), x, y, z)
    engine.rotation.x = Math.PI / 2
  }
  const beacon = mesh(new THREE.SphereGeometry(0.12, 12, 8), basic(RED), AISLE_X, 6.5, 9.4)

  // --- Het bos onder je: kegels in de mist, de rivier in de verte ---
  mesh(new THREE.PlaneGeometry(700, 700), basic(0x050706), AISLE_X, GROUND_Y, 80).rotation.x = -Math.PI / 2
  const river = mesh(new THREE.PlaneGeometry(700, 16), basic(0x1b2127), AISLE_X, GROUND_Y + 0.1, 175)
  river.rotation.set(-Math.PI / 2, 0, 0.25)
  const TREES = 3000
  const trees = track(new THREE.InstancedMesh(track(new THREE.ConeGeometry(1.8, 9, 6)), basic(0x0b100c), TREES))
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const s = new THREE.Vector3()
  const pos = new THREE.Vector3()
  for (let i = 0; i < TREES; i++) {
    const h = 0.7 + Math.random() * 0.8
    pos.set(AISLE_X + (Math.random() - 0.5) * 320, GROUND_Y + 4.5 * h, -60 + Math.random() * 320)
    trees.setMatrixAt(i, m.compose(pos, q, s.set(h, h, h)))
  }
  group.add(trees)

  // --- Regen en wind in TSL: strepen die rond de camera vallen; als je zelf valt, schieten ze omhoog ---
  const rainAmount = uniform(0)
  const fallDist = uniform(0)
  const DROPS = 700
  const rainMat = track(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }))
  const seed = hash(instanceIndex)
  const drop = fract(time.mul(seed.mul(0.6).add(0.9)).add(seed.mul(13)).sub(fallDist.div(20)))
  rainMat.positionNode = positionLocal.add(vec3(drop.mul(-2.5), float(10).sub(drop.mul(20)), 0)) // schuin door de wind
  rainMat.colorNode = color(0x9aa0a8)
  rainMat.opacityNode = rainAmount.mul(0.35)
  const rain = track(new THREE.InstancedMesh(track(new THREE.PlaneGeometry(0.012, 0.6)), rainMat, DROPS))
  for (let i = 0; i < DROPS; i++) {
    rain.setMatrixAt(i, m.makeRotationZ(0.24).setPosition((Math.random() - 0.5) * 20, 0, (Math.random() - 0.5) * 20))
  }
  rain.frustumCulled = false
  group.add(rain)

  // --- De parachute: koepel met banen (TSL) en lijnen naar het harnas ---
  const chute = new THREE.Group()
  group.add(chute)
  const canopyMat = track(new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }))
  canopyMat.colorNode = mix(color(0x4e4a42), color(0x6b665b), step(0.5, fract(uv().x.mul(12)))) // afwisselende banen
  const canopy = mesh(new THREE.SphereGeometry(3.2, 28, 10, 0, Math.PI * 2, 0, 1.1), canopyMat, 0, 5.8, 0.4, chute)
  const linePts = []
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    linePts.push(0, 0, 0, Math.cos(a) * 3.2 * Math.sin(1.1), 5.8 + 3.2 * Math.cos(1.1), 0.4 + Math.sin(a) * 3.2 * Math.sin(1.1))
  }
  const lineGeo = track(new THREE.BufferGeometry())
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3))
  chute.add(new THREE.LineSegments(lineGeo, track(new THREE.LineBasicNodeMaterial({ color: 0x8a867c }))))

  // Twee stuurlijnen in je handen, onderaan links en rechts in beeld: hier begint SC 05
  const toggleGeo = track(new THREE.BufferGeometry())
  toggleGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3))
  const toggles = new THREE.LineSegments(toggleGeo, track(new THREE.LineBasicNodeMaterial({ color: 0xa8a396 })))
  toggles.frustumCulled = false
  group.add(toggles)
  const TOGGLE_LOCAL = [[-0.3, -0.3, -0.5], [-0.75, 0.9, -0.6], [0.3, -0.3, -0.5], [0.75, 0.9, -0.6]].map((v) => new THREE.Vector3(...v))

  Object.assign(rig, { chute, toggles, rain }) // SC 05 neemt ze over

  const fog = new THREE.FogExp2(0x040506, 0)
  const base = new THREE.Vector3()
  const cam = new THREE.Vector3()
  const look = new THREE.Vector3()
  const tmp = new THREE.Vector3()

  function reset() {
    rearDoor.rotation.y = 0
    cabin.stairwell.visible = true
    topPack.visible = true
    scene.fog = null
  }

  function update(p, t, camera) {
    base.copy(camera.position) // = eindbeeld van 3D, met de lichte schommeling van de cabine

    // 1 · Klaarmaken: opstaan, de das op 18C, geld en parachute naar je toe
    const stand = phase(p, 0.02, 0.1)
    const gear = phase(p, 0.08, 0.16)
    tie.visible = p > 0.09
    // 2 · Naar achteren en de deur open
    const walk = phase(p, 0.18, 0.32)
    const open = phase(p, 0.31, 0.38)
    const through = phase(p, 0.38, 0.44)
    // 3 · De trap af, trede per trede
    const k = clamp01((p - 0.44) / 0.16) * STEPS
    const stairs = (Math.floor(Math.min(k, STEPS - 1e-6)) + ease(k % 1 || (k >= STEPS ? 1 : 0))) / STEPS
    // 4 · De sprong: steeds sneller naar beneden, het toestel verdwijnt boven je
    const fall = clamp01((p - 0.6) / 0.2) ** 2
    // 5 · De parachute: een ruk, dan zweven
    const pop = phase(p, 0.8, 0.86)
    const hang = phase(p, 0.82, 1)

    cam.copy(base).lerp(STAND, stand).lerp(DOOR_STOP, walk).lerp(STAIR_TOP, through)
      .lerp(STAIR_BOTTOM, stairs).lerp(FALL_END, fall).lerp(HANG, hang)
    // Wind aan de deur en op de trap, de ruk van de parachute
    const wind = open * (1 - pop) * 0.012 + fall * (1 - pop) * 0.02
    cam.x += Math.sin(t * 41) * wind
    cam.y += Math.sin(t * 33 + 1) * wind + Math.sin(pop * Math.PI) * 0.8
    camera.position.copy(cam)

    look.copy(REAR_DOOR)
      .lerp(SEAT_18C, phase(p, 0.04, 0.09) * (1 - phase(p, 0.12, 0.17)))
      .lerp(tmp.copy(cam).add(new THREE.Vector3(0, -0.8, 1)), through)
      .lerp(tmp.copy(cam).add(new THREE.Vector3(0, 1, 0.25)), phase(p, 0.8, 0.85) * (1 - phase(p, 0.88, 0.94)))
      .lerp(tmp.copy(cam).add(new THREE.Vector3(0, -0.7, 1)), phase(p, 0.88, 0.94))
    camera.lookAt(look)
    camera.updateMatrixWorld()

    // Geld in je hand, parachute op je borst
    topPack.visible = gear < 0.01
    bag.position.lerp(camera.localToWorld(tmp.copy(BAG_HELD)), gear)
    pack.visible = gear > 0.01 && pop < 1
    pack.position.copy(topPack.getWorldPosition(new THREE.Vector3())).lerp(camera.localToWorld(tmp.copy(PACK_CHEST)), gear)
    pack.quaternion.copy(camera.quaternion)

    // De deur zwaait naar binnen, de trapopgang gaat open, het lampje flikkert, de cabine trilt
    rearDoor.rotation.y = 1.3 * open
    cabin.stairwell.visible = open < 0.05
    rearLamp.value *= 1 - open * 0.5 * (Math.sin(t * 23) > 0.3 ? 1 : 0)
    for (const light of cabin.cabinLights) light.intensity *= 1 - 0.3 * open * Math.abs(Math.sin(t * 9))

    // Buiten: mist, regen rond je, het rode lampje op de staart
    fog.density = 0.012 * phase(p, 0.36, 0.46)
    scene.fog = fog
    rainAmount.value = open
    fallDist.value = (FALL_END.y - STAIR_BOTTOM.y) * -fall
    rain.position.copy(cam)
    beacon.material.color.set(RED).multiplyScalar(Math.sin(t * 5) > 0 ? 1.6 : 0.6)

    // Parachute boven je hoofd
    chute.visible = pop > 0
    chute.position.copy(cam).add(tmp.set(0, -0.3, 0))
    const spread = pop < 1 ? 0.15 + 0.85 * (1 + 2.2 * (pop - 1) ** 3 + 1.2 * (pop - 1) ** 2) : 1 // klapt open met een kleine overshoot
    chute.scale.set(spread, 1, spread)
    canopy.rotation.y = Math.sin(t * 0.4) * 0.05

    // Stuurlijnen in je handen
    toggles.visible = hang > 0.5
    const arr = toggleGeo.attributes.position.array
    TOGGLE_LOCAL.forEach((v, i) => camera.localToWorld(tmp.copy(v)).toArray(arr, i * 3))
    toggleGeo.attributes.position.needsUpdate = true

    return 0
  }

  return {
    group,
    update,
    reset,
    dispose() {
      reset()
      scene.remove(group)
      for (const item of disposables) item.dispose()
    },
  }
}
