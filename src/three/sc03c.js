import * as THREE from 'three/webgpu'
import { AISLE_X } from './cabin.js'

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

const WINDOW_18A = new THREE.Vector3(-1.3, 1.22, -0.25)
const AISLE_FWD = new THREE.Vector3(0.45, 1.3, -6) // door het gangpad naar de voordeur
const EXIT_Z = -10.05 // achter het gordijn: de voordeur uit
const STAND_Y = 1.58 // hoofdhoogte rechtop, net onder de bagagevakken
const SEAT_Y = 1.16 // hoofdhoogte zittend, zoals de hoofden in cabin.js
const COATS = [0x2a2a2e, 0x3b3530, 0x1c1c20, 0x4a4640, 0x2e2a26, 0x33363b].map((h) => new THREE.Color(h))

// Uitstappen: voorste rijen eerst. Elke passagier staat op, stapt het gangpad in en loopt naar voren.
const DEPART = 0.6 // over welk deel van de uitstap de vertrekmomenten verspreid zijn
const RISE = 0.05
const SIDE = 0.05
const WALK_FROM = 0.08
const SPEED = 30 // meter per eenheid uitstapvoortgang: houdt ~0,6 m tussen twee mensen in het gangpad

/**
 * SC 03 · shot 3C — Passagiers eruit, jij blijft. Loopt naadloos verder op het eindbeeld van 3B:
 * scene.js zet eerst SC 02, 3A en 3B op p = 1, daarna past update() enkel aan wat in 3C verandert.
 */
export function createSc03c(scene, rig) {
  const { cabin } = rig
  const group = new THREE.Group()
  scene.add(group)
  const disposables = []
  const track = (item) => (disposables.push(item), item)

  // Passagiers: dezelfde plaatsen en haarkleuren als de zittende hoofden van de cabine, nu met jas en benen
  const people = [...cabin.passengers].sort((a, b) => a.seatZ - b.seatZ || Math.abs(a.seatX - AISLE_X) - Math.abs(b.seatX - AISLE_X))
  const count = people.length
  const instanced = (geo, roughness) => {
    const mesh = track(new THREE.InstancedMesh(track(geo), track(new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness })), count))
    mesh.frustumCulled = false // de instanties lopen door de hele cabine
    group.add(mesh)
    return mesh
  }
  const heads = instanced(new THREE.SphereGeometry(0.1, 14, 10), 0.9)
  const coats = instanced(new THREE.BoxGeometry(0.38, 0.55, 0.22), 0.9)
  const legs = instanced(new THREE.BoxGeometry(0.28, 0.875, 0.18), 0.85)
  people.forEach((person, n) => {
    heads.setColorAt(n, person.hair)
    coats.setColorAt(n, COATS[n % COATS.length])
    legs.setColorAt(n, COATS[(n + 2) % COATS.length].clone().multiplyScalar(0.6))
  })

  // Door de open voordeur valt het licht van de schijnwerpers binnen: de passagiers worden silhouetten
  const frontLight = new THREE.PointLight(0xaab4c4, 0, 0, 2)
  frontLight.position.set(AISLE_X, 1.7, -9.4)
  group.add(frontLight)

  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const s = new THREE.Vector3()
  const v = new THREE.Vector3()
  const qStart = new THREE.Quaternion()
  const qLook = new THREE.Quaternion()
  const lookTarget = new THREE.Vector3()
  const place = (mesh, n, x, y, z, sy = 1) => mesh.setMatrixAt(n, m.compose(v.set(x, y, z), q, s.set(1, sy, 1)))

  function update(p, t, camera) {
    // Het eindbeeld van 3B staat al in de camera: daar vertrekken we vanuit
    qStart.copy(camera.quaternion)
    cabin.headMesh.visible = false // vanaf hier zijn het onze passagiers

    // 1 · Uitstappen: rij na rij staat op en loopt naar voren, de voordeur uit
    const k = clamp01((p - 0.06) / 0.49)
    let walking = 0
    people.forEach((person, n) => {
      const tau = k - (n / count) * DEPART
      const rise = ease(clamp01(tau / RISE))
      const side = ease(clamp01((tau - 0.03) / SIDE))
      const dist = Math.max(0, tau - WALK_FROM) * SPEED
      const bob = dist > 0 ? Math.abs(Math.sin(dist * 5)) * 0.02 : 0
      const x = lerp(lerp(person.headX, person.seatX, rise), AISLE_X, side) + (dist > 0 ? Math.sin(dist * 2.5) * 0.02 : 0)
      const z = lerp(lerp(person.headZ, person.seatZ - 0.05, rise), person.seatZ - 0.3, side) - dist
      const gone = z < EXIT_Z
      if (dist > 0 && !gone) walking++
      const y = lerp(SEAT_Y, STAND_Y, rise) + bob
      if (gone) {
        for (const mesh of [heads, coats, legs]) place(mesh, n, 0, -10, 0, 0.001)
        return
      }
      place(heads, n, x, y, z, 1.15)
      place(coats, n, x, y - 0.43, z)
      place(legs, n, x, 0.4375 * rise + bob, z, Math.max(rise, 0.001)) // zittend weggevouwen achter de stoel
    })
    for (const mesh of [heads, coats, legs]) mesh.instanceMatrix.needsUpdate = true
    frontLight.intensity = 7 * phase(p, 0.04, 0.12) * (1 - phase(p, 0.56, 0.64))
    cabin.curtain.rotation.z = Math.sin(t * 3.1) * 0.03 * Math.min(walking, 1) // het gordijn wiegt als er iemand doorloopt

    // 2 · Buiten: het platform in de regen, de tankwagen bij de vleugel, de passagiers lopen weg
    cabin.apron.value = phase(p, 0.3, 0.5)
    cabin.walkers.value = clamp01((p - 0.6) / 0.32)
    cabin.rain.value = lerp(1, 1.5, phase(p, 0.5, 0.7))

    // Camera blijft in 18C: van de vloer omhoog naar het gangpad, dan naar het raampje en inzoomen
    lookTarget.copy(AISLE_FWD).lerp(WINDOW_18A, phase(p, 0.5, 0.62))
    camera.lookAt(lookTarget)
    qLook.copy(camera.quaternion)
    camera.quaternion.slerpQuaternions(qStart, qLook, phase(p, 0.01, 0.12))
    camera.fov = lerp(45, 22, phase(p, 0.54, 0.7))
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
