import * as THREE from 'three/webgpu'
import { AISLE_X } from './cabin.js'
import { stride } from './sc02.js'

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

const WINDOW_18A = new THREE.Vector3(-1.3, 1.22, -0.25) // raampje van rij 18, naast stoel A
const LAP = new THREE.Vector3(0.02, 0.66, -0.3)
const START_LOOK = new THREE.Vector3(0.42, 1.22, -1.05) // = eindblik van SC 02

/**
 * SC 03 · shot 3A — Een technisch probleem. Loopt naadloos verder op het eindbeeld van SC 02:
 * scene.js zet eerst SC 02 op p = 1, daarna past update() enkel aan wat in 3A verandert.
 * update(p, t, camera) geeft de rode alarmsterkte (0–1) terug.
 */
export function createSc03(scene, rig) {
  const { cabin, setAlarm, stew, stewHead, stewArm, otherArm, lid, note, readLocal } = rig
  const group = new THREE.Group() // leeg in 3A; 3B–3D krijgen hier hun eigen objecten
  scene.add(group)

  const headPos = new THREE.Vector3()
  const lookTarget = new THREE.Vector3()

  function update(p, t, camera) {
    const startle = phase(p, 0, 0.04)
    const turn = phase(p, 0.06, 0.12)
    const walk = clamp01((p - 0.1) / 0.16) // gehaast: gelijkmatig tempo, geen vertraging
    const calm = phase(p, 0.2, 0.3)
    const close = phase(p, 0.22, 0.3)
    const glance = phase(p, 0.2, 0.27)
    const toWindow = phase(p, 0.3, 0.45)
    const zoom = phase(p, 0.38, 0.55)

    // Stewardess: schrikt, draait zich om, steekt het briefje weg en haast zich naar de cockpit
    const step = stride(walk, 46)
    stew.position.set(lerp(AISLE_X + 0.07, AISLE_X, walk), Math.abs(step) * 0.015, lerp(-1.05, -10, walk))
    stew.rotation.y = lerp(-1.2, -Math.PI, turn)
    stew.visible = walk < 1 // weg achter het gordijn
    stewHead.rotation.x = lerp(0.6, 0.05, startle) // kijkt geschrokken op van de koffer
    stewArm.rotation.x = lerp(-1.3, 0, turn) + step * 0.35
    stewArm.rotation.z = lerp(-0.45, 0, turn)
    otherArm.rotation.x = -step * 0.35
    const sway = phase(p, 0.25, 0.32)
    cabin.curtain.rotation.z = Math.sin(sway * Math.PI * 3) * 0.05 * (1 - sway)

    stew.updateMatrixWorld()
    stew.localToWorld(note.position.copy(readLocal))
    note.scale.setScalar(1 - turn)
    note.visible = turn < 0.99

    // Rood licht zakt weg, de koffer gaat dicht
    const alarm = 1 - calm
    setAlarm(alarm, t)
    lid.rotation.x = -1.9 * (1 - close)

    // Buiten: de nacht valt, Seattle draait onder het cirkelende toestel
    cabin.dusk.value = phase(p, 0.45, 1)
    cabin.cityTurn.value = (p - 0.45) * 0.9 + t * 0.015

    // Camera blijft in 18C: volgt haar, kijkt naar de koffer, dan naar het raampje en zoomt in
    stewHead.getWorldPosition(headPos)
    lookTarget.copy(START_LOOK).lerp(headPos, phase(p, 0.03, 0.12)).lerp(LAP, glance).lerp(WINDOW_18A, toWindow)
    camera.lookAt(lookTarget)
    camera.fov = lerp(45, 20, zoom)
    camera.updateProjectionMatrix()

    return alarm
  }

  return {
    group,
    update,
    dispose() {
      scene.remove(group)
    },
  }
}
