import * as THREE from 'three/webgpu'
import { color, sin, time, uniform } from 'three/tsl'
import { AISLE_X } from './cabin.js'
import { stride } from './sc02.js'

const RED = '#b3141b'
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

const WINDOW_18A = new THREE.Vector3(-1.3, 1.22, -0.25) // = eindblik van 3C
const COCKPIT = new THREE.Vector3(AISLE_X, 1.15, -9.5) // door het gangpad naar de verlichte deur vooraan
const ASIDE = new THREE.Vector3(2.6, 1.3, 0.1) // tussenblik over de rechterschouder bij het omdraaien
const REAR_DOOR = new THREE.Vector3(AISLE_X, 1.3, 2.6) // de achterdeur met het rode lampje
const FRONT_Z = -10.05 // achter het gordijn: de cockpit in
const CURTAIN_OPEN = 0.62 // hoe ver het gordijn opzij schuift

/**
 * SC 03 · shot 3D — Opnieuw de lucht in. Loopt naadloos verder op het eindbeeld van 3C:
 * scene.js zet eerst SC 02, 3A, 3B en 3C op p = 1, daarna past update() enkel aan wat in 3D verandert.
 * Opstijgen door het raampje, laag en langzaam boven donker land, Mucklow naar de cockpit,
 * en dan draai jij je om naar de achterdeur met één rood lampje.
 */
export function createSc03d(scene, rig) {
  const { cabin, mucklow, rearDoorLight } = rig
  const group = new THREE.Group()
  scene.add(group)
  const disposables = []
  const track = (item) => (disposables.push(item), item)
  const box = (w, h, d, mat, x, y, z) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat)
    mesh.position.set(x, y, z)
    group.add(mesh)
    return mesh
  }

  // Vooraan: warm licht uit de cockpit, zichtbaar zodra het gordijn opzij gaat
  const warm = uniform(0)
  const glowMat = track(new THREE.MeshBasicNodeMaterial())
  glowMat.colorNode = color(0xe9d8ad).mul(warm)
  const cockpitGlow = box(0.66, 1.86, 0.004, glowMat, AISLE_X, 0.95, -10.098)
  const cockpitLight = new THREE.PointLight(0xf3dfb0, 0, 0, 2)
  cockpitLight.position.set(AISLE_X, 1.6, -9.6)
  group.add(cockpitLight)

  // Achteraan: de deur naar de trap is dicht, met één rood lampje erboven
  // De deur hangt aan een scharnier links, zodat SC 04 hem kan openzwaaien (rearDoor.rotation.y); in 3D blijft hij dicht
  const doorMat = track(new THREE.MeshStandardNodeMaterial({ color: 0x2a2828, roughness: 0.6 }))
  const rearDoor = new THREE.Group()
  rearDoor.position.set(AISLE_X - 0.35, 0, 2.57)
  group.add(rearDoor)
  const hinge = (mesh) => (rearDoor.attach(mesh), mesh)
  hinge(box(0.7, 1.9, 0.04, doorMat, AISLE_X, 0.95, 2.57))
  hinge(box(0.012, 1.86, 0.045, track(new THREE.MeshStandardNodeMaterial({ color: 0x0f0e0e, roughness: 0.8 })), AISLE_X, 0.95, 2.57)) // naad
  hinge(box(0.12, 0.03, 0.03, track(new THREE.MeshStandardNodeMaterial({ color: 0x6a6666, roughness: 0.35, metalness: 0.6 })), AISLE_X + 0.2, 1.0, 2.54)) // klink
  const lamp = uniform(0)
  const lampMat = track(new THREE.MeshBasicNodeMaterial())
  lampMat.colorNode = color(RED).mul(lamp.mul(sin(time.mul(2.2)).mul(0.12).add(1.6)))
  const lampBulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.035, 16, 10)), lampMat)
  lampBulb.position.set(AISLE_X, 2.0, 2.53)
  group.add(lampBulb)
  const redLight = new THREE.PointLight(0xff2a1e, 0, 0, 2)
  redLight.position.set(AISLE_X, 1.85, 2.3)
  group.add(redLight)

  Object.assign(rig, { rearDoor, rearLamp: lamp }) // SC 04 opent de deur en laat het lampje flikkeren in de wind

  const headPos = new THREE.Vector3()
  const lookTarget = new THREE.Vector3()

  function update(p, t, camera) {
    // 1 · Opstijgen: het platform verdwijnt, de baanlichten versnellen, het toestel komt los en helt over
    cabin.apron.value = 1 - phase(p, 0, 0.06)
    rearDoorLight.intensity *= 1 - phase(p, 0, 0.06) // de achterdeur gaat dicht
    const roll = clamp01((p - 0.06) / 0.18)
    cabin.runwayPos.value = -6 - 22 * roll * roll // versnelt
    cabin.runwaySpeed.value = roll
    const climb = phase(p, 0.2, 0.32)
    const level = phase(p, 0.34, 0.46)
    cabin.tilt.value = -0.24 * climb * (1 - level)
    cabin.drop.value = 0.09 * climb
    // 2 · Laag en langzaam: donker land met een paar lichtjes, regen tegen het raam
    cabin.cruise.value = phase(p, 0.3, 0.42)
    cabin.flow.value = p * 12 + t * 0.25 // laag en langzaam: het land schuift rustig voorbij
    cabin.rain.value = lerp(1.5, 0.8, phase(p, 0.26, 0.42))

    // Trillen tijdens de startrol, een schokje bij het loskomen, daarna lichte turbulentie
    const shake = roll * (1 - climb) * 0.004 + 0.0015
    const lift = Math.sin(phase(p, 0.2, 0.26) * Math.PI) * 0.012
    camera.position.x += Math.sin(t * 37) * shake
    camera.position.y += Math.sin(t * 29 + 1) * shake - lift

    // 3 · Mucklow richt zich op, loopt langs je naar voren en verdwijnt in de cockpit; het gordijn gaat weer dicht
    const { stew, head, arm, otherArm } = mucklow
    const rise = phase(p, 0.47, 0.52)
    const walk = clamp01((p - 0.53) / 0.2)
    const step = stride(walk, 46)
    stew.position.set(AISLE_X, Math.abs(step) * 0.012, lerp(0.5, -10.3, walk))
    stew.rotation.y = lerp(Math.PI + 0.86, Math.PI, rise)
    stew.visible = stew.position.z > FRONT_Z
    head.rotation.x = lerp(0.45, 0, rise)
    arm.rotation.x = lerp(-0.9, 0, rise) + step * 0.3
    otherArm.rotation.x = -step * 0.3
    const open = phase(p, 0.52, 0.58) * (1 - phase(p, 0.75, 0.81))
    cabin.curtain.position.x = AISLE_X + CURTAIN_OPEN * open
    warm.value = open
    cockpitGlow.visible = open > 0.001
    cockpitLight.intensity = 5 * open

    // 4 · De cabine is leeg. Achterin brandt een rood lampje.
    lamp.value = phase(p, 0.8, 0.9)
    redLight.intensity = 0.7 * lamp.value // een gloed rond de deur, geen rode cabine

    // Camera in 18C: raampje (opstijgen) → uitzoomen (laag en langzaam) → het gangpad af → omdraaien naar achteren.
    // Je leunt het gangpad in om langs de rugleuningen te kijken.
    const toAisle = phase(p, 0.5, 0.57)
    const turn1 = phase(p, 0.81, 0.87)
    const turn2 = phase(p, 0.86, 0.93)
    const lean = Math.max(toAisle, turn1)
    camera.position.x += 0.25 * lean
    camera.position.y += 0.06 * turn1
    head.getWorldPosition(headPos)
    lookTarget.copy(WINDOW_18A)
      .lerp(COCKPIT, toAisle)
      .lerp(headPos.lerp(COCKPIT, 0.6), phase(p, 0.56, 0.62) * (1 - phase(p, 0.72, 0.76)) * 0.5) // volgt haar even
      .lerp(ASIDE, turn1)
      .lerp(REAR_DOOR, turn2)
    camera.lookAt(lookTarget)
    camera.fov = lerp(22, 45, phase(p, 0.36, 0.48))
    camera.updateProjectionMatrix()

    return 0
  }

  return {
    group,
    update,
    dispose() {
      scene.remove(group)
      for (const item of disposables) item.dispose()
    },
  }
}
