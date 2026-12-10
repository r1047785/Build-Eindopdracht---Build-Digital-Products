import * as THREE from 'three/webgpu'
import { AISLE_X } from './cabin.js'
import { stride } from './sc02.js'

const RED = '#b3141b'
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

const WINDOW_18A = new THREE.Vector3(-1.3, 1.22, -0.25) // = eindblik van 3A
const REAR_DOOR = new THREE.Vector3(AISLE_X, 1.25, 2.6)
const BAG_FLOOR = new THREE.Vector3(AISLE_X - 0.02, 0.12, -0.02) // in het gangpad, recht naast 18C
const CHUTES_FLOOR = new THREE.Vector3(AISLE_X + 0.05, 0, 0.2)
const DROP_LOOK = new THREE.Vector3(AISLE_X, 0.15, 0.08) // eindblik: opzij naar beneden, naar wat ze neerlegde
const STOP_Z = 0.5 // ze stopt naast je, net achter je schouder
const BAG_HAND = new THREE.Vector3(0, -0.12, 0) // hangt onder haar hand
const CHUTES_ARM = new THREE.Vector3(-0.12, 1.0, 0.2) // tegen haar borst, onder de andere arm

/**
 * SC 03 · shot 3B — Landing en overdracht. Loopt naadloos verder op het eindbeeld van 3A:
 * scene.js zet eerst SC 02 en 3A op p = 1, daarna past update() enkel aan wat in 3B verandert.
 */
export function createSc03b(scene, rig) {
  const { cabin, makeStewardess } = rig
  const group = new THREE.Group()
  scene.add(group)
  const disposables = []
  const track = (item) => (disposables.push(item), item)

  // Tina Mucklow: hetzelfde model als Schaffner, lichter haar
  const mucklow = makeStewardess(0x7a6448, group)

  // Rode geldzak: bolle zak met een dichtgeknoopte hals
  const bagMat = track(new THREE.MeshStandardNodeMaterial({ color: RED, roughness: 0.8 }))
  const bag = new THREE.Group()
  const sack = new THREE.Mesh(track(new THREE.SphereGeometry(0.13, 16, 12)), bagMat)
  sack.scale.set(1, 0.9, 0.8)
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.05, 0.08, 10)), bagMat)
  neck.position.y = 0.13
  bag.add(sack, neck)
  group.add(bag)

  // Vier parachutes: canvas pakken met riemen, op elkaar gestapeld
  const packMat = track(new THREE.MeshStandardNodeMaterial({ color: 0x8a877a, roughness: 0.95 }))
  const strapMat = track(new THREE.MeshStandardNodeMaterial({ color: 0x1a1a1a, roughness: 0.7 }))
  const packGeo = track(new THREE.BoxGeometry(0.3, 0.09, 0.22))
  const strapGeo = track(new THREE.BoxGeometry(0.02, 0.095, 0.225))
  const chutes = new THREE.Group()
  for (let i = 0; i < 4; i++) {
    const pack = new THREE.Mesh(packGeo, packMat)
    pack.position.set((i % 2) * 0.015, 0.045 + i * 0.092, 0)
    pack.rotation.y = (i % 2 ? 1 : -1) * 0.06
    for (const x of [-0.08, 0.08]) {
      const strap = new THREE.Mesh(strapGeo, strapMat)
      strap.position.x = x
      pack.add(strap)
    }
    chutes.add(pack)
  }
  group.add(chutes)

  // Koel licht van het platform valt binnen door de open achtertrap
  const doorLight = new THREE.PointLight(0xaab4c4, 0, 0, 2)
  doorLight.position.set(AISLE_X, 1.6, 2.1)
  group.add(doorLight)

  // 3D stuurt Mucklow naar de cockpit en doet de achterdeur dicht: dezelfde objecten, via de rig
  Object.assign(rig, { mucklow, rearDoorLight: doorLight, bag, chutes }) // SC 04 neemt het geld en een parachute mee

  const handPos = new THREE.Vector3()
  const carryPos = new THREE.Vector3()
  const headPos = new THREE.Vector3()
  const lookTarget = new THREE.Vector3()

  function update(p, t, camera) {
    // 1 · De landing: stad weg, baanlichten schuiven voorbij en remmen af, korte schok, zoom terug
    const roll = clamp01((p - 0.08) / 0.22)
    cabin.landing.value = phase(p, 0.02, 0.18)
    cabin.runwayPos.value = -6 * (1 - (1 - roll) ** 2) // remt af tot stilstand
    cabin.runwaySpeed.value = (1 - roll) * cabin.landing.value
    const bump = Math.sin(phase(p, 0.17, 0.22) * Math.PI)
    camera.position.y -= bump * 0.025
    camera.position.x += bump * Math.sin(t * 60) * 0.004
    camera.fov = lerp(20, 45, phase(p, 0.1, 0.3))
    camera.updateProjectionMatrix()

    // 2 · Wachten in het donker: regen, cabinelichten bijna uit
    cabin.rain.value = phase(p, 0.22, 0.35)
    const dim = phase(p, 0.3, 0.42)
    for (const light of cabin.cabinLights) light.intensity *= lerp(1, 0.06, dim)
    cabin.ambient.intensity = lerp(0.45, 0.14, dim)
    cabin.strip.material.color.multiplyScalar(lerp(1, 0.1, dim))

    // 3 · De overdracht: Mucklow komt door de achterdeur met geld en parachutes en legt ze naast je neer
    doorLight.intensity = 6 * phase(p, 0.44, 0.54)
    const walk = clamp01((p - 0.52) / 0.2)
    const step = stride(walk, 30)
    const face = phase(p, 0.72, 0.78)
    const put = phase(p, 0.8, 0.9)
    const { stew, head, arm, otherArm, anchor } = mucklow
    stew.position.set(AISLE_X, Math.abs(step) * 0.012, lerp(3, STOP_Z, walk))
    stew.rotation.y = lerp(Math.PI, Math.PI + 0.86, face) // loopt naar voren, draait zich dan naar jou
    arm.rotation.x = step * 0.25 - 0.9 * put // bukt de zak naar de vloer
    otherArm.rotation.x = -0.9 + 0.9 * put // houdt de parachutes vast tot ze ze neerlegt
    head.rotation.x = lerp(0, 0.45, put)

    group.updateMatrixWorld()
    anchor.getWorldPosition(handPos)
    bag.position.copy(handPos).add(BAG_HAND).lerp(BAG_FLOOR, put)
    bag.rotation.y = lerp(0, 0.4, put)
    stew.localToWorld(carryPos.copy(CHUTES_ARM))
    chutes.position.copy(carryPos).lerp(CHUTES_FLOOR, put)
    chutes.quaternion.copy(stew.quaternion)

    // Camera blijft in 18C: raampje → over de schouder naar de achterdeur → volgt haar → kijkt naar wat ze neerlegt
    head.getWorldPosition(headPos)
    lookTarget.copy(WINDOW_18A)
      .lerp(REAR_DOOR, phase(p, 0.45, 0.55))
      .lerp(headPos, phase(p, 0.55, 0.62))
      .lerp(DROP_LOOK, phase(p, 0.8, 0.92) * 0.85)
    camera.lookAt(lookTarget)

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
