import * as THREE from 'three/webgpu'
import {
  abs,
  color,
  float,
  frontFacing,
  mix,
  mx_noise_float,
  sin,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import { AISLE_X, createCabin } from './cabin.js'

const RED = '#b3141b'
const PAPER = '#e8e4da'
const FONT = '"Special Elite", monospace'

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

/** Stapbeweging van de stewardess (-1–1) bij loopvoortgang k; meer stappen = sneller lopen. */
export const stride = (k, steps) => (k > 0 && k < 1 ? Math.sin(k * steps) : 0)

/**
 * SC 02 — Het briefje. Eerste persoon vanaf stoel 18C, gestuurd door scrollvoortgang.
 * update(p, t, camera) zet de scène op voortgang p en geeft de rode alarmsterkte (0–1) terug.
 */
export function createSc02(scene) {
  const group = new THREE.Group()
  scene.add(group)

  const disposables = []
  const track = (item) => (disposables.push(item), item)
  const std = (hex, roughness = 0.85) => track(new THREE.MeshStandardNodeMaterial({ color: hex, roughness }))
  const box = (w, h, d, mat, x, y, z, parent = group) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  // --- Cabine (gedeeld met SC 03) ---
  const cabin = createCabin(group, track)
  const { cabinLights, ambient } = cabin

  // --- Jouw schoot: benen in donkere broek, de koffer erop ---
  const trouserMat = std(0x0f0f12, 0.9)
  for (const x of [-0.1, 0.1]) box(0.15, 0.13, 0.46, trouserMat, x, 0.565, -0.18)

  const caseMat = std(0x3b2a1d, 0.55) // bruin leer
  const metalMat = std(0x9a9c9e, 0.3)
  const liningMat = std(0x121212, 0.95)
  const CASE_Y = 0.63 // onderkant koffer
  box(0.42, 0.01, 0.3, liningMat, 0, CASE_Y + 0.005, -0.25)
  for (const z of [-0.394, -0.106]) box(0.42, 0.1, 0.012, caseMat, 0, CASE_Y + 0.05, z)
  for (const x of [-0.204, 0.204]) box(0.012, 0.1, 0.3, caseMat, x, CASE_Y + 0.05, -0.25)
  box(0.12, 0.018, 0.018, caseMat, 0, CASE_Y + 0.07, -0.088) // handvat
  for (const x of [-0.13, 0.13]) box(0.03, 0.025, 0.006, metalMat, x, CASE_Y + 0.085, -0.098) // sloten
  const lid = new THREE.Group() // scharnier aan de verre kant
  lid.position.set(0, CASE_Y + 0.1, -0.4)
  box(0.42, 0.025, 0.3, caseMat, 0, 0.0125, 0.15, lid)
  box(0.39, 0.004, 0.27, liningMat, 0, -0.002, 0.15, lid)
  group.add(lid)

  // Inhoud: rode staven, batterij en draden; de staven gloeien in TSL zodra het alarm stijgt
  const alarmU = uniform(0)
  const stickMat = track(new THREE.MeshStandardNodeMaterial({ color: RED, roughness: 0.6 }))
  stickMat.emissiveNode = color(RED).mul(alarmU).mul(sin(time.mul(4)).mul(0.25).add(0.75)).mul(1.6)
  const stickGeo = track(new THREE.CylinderGeometry(0.019, 0.019, 0.2, 14))
  for (let k = 0; k < 4; k++) {
    const stick = new THREE.Mesh(stickGeo, stickMat)
    stick.rotation.z = Math.PI / 2
    stick.position.set(-0.07, CASE_Y + 0.03, -0.35 + k * 0.042)
    group.add(stick)
  }
  box(0.2, 0.042, 0.02, std(0x0a0a0a, 0.4), -0.07, CASE_Y + 0.034, -0.28) // tape rond de staven
  box(0.09, 0.05, 0.12, std(0x2a2b2e, 0.5), 0.12, CASE_Y + 0.035, -0.27) // batterij
  const wires = [
    [[-0.02, 0.05, -0.34], [0.03, 0.09, -0.3], [0.06, 0.07, -0.24], [0.1, 0.06, -0.22]],
    [[-0.04, 0.05, -0.22], [0.0, 0.08, -0.17], [0.06, 0.075, -0.2], [0.13, 0.06, -0.3]],
    [[-0.15, 0.05, -0.21], [-0.08, 0.09, -0.15], [0.04, 0.08, -0.14], [0.15, 0.06, -0.24]],
  ]
  wires.forEach((pts, k) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, CASE_Y + y, z)))
    group.add(new THREE.Mesh(track(new THREE.TubeGeometry(curve, 24, 0.003, 6)), k === 1 ? std(PAPER, 0.6) : std(RED, 0.5)))
  })
  const redLight = new THREE.PointLight(0xff2a1e, 0, 0, 2)
  redLight.position.set(0, CASE_Y + 0.25, -0.22)
  group.add(redLight)

  // --- Stewardess: rok, jasje, rode sjaal, haar in een knot. Hetzelfde model dient later voor Mucklow (3B) ---
  const suitMat = std(0x25303f, 0.8)
  const skinMat = std(0x8f857d, 0.75)
  function makeStewardess(hairHex, parent) {
    const hairMat = std(hairHex, 0.9)
    const stew = new THREE.Group()
    for (const x of [-0.07, 0.07]) box(0.075, 0.5, 0.08, std(0x6b625c, 0.6), x, 0.25, 0, stew) // benen in nylon
    const skirt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.15, 0.19, 0.42, 16)), suitMat)
    skirt.position.y = 0.7
    stew.add(skirt)
    box(0.34, 0.5, 0.2, suitMat, 0, 1.15, 0, stew) // jasje
    box(0.16, 0.06, 0.04, std(RED, 0.6), 0, 1.38, 0.09, stew) // sjaaltje
    box(0.07, 0.08, 0.07, skinMat, 0, 1.44, 0, stew) // nek
    const head = new THREE.Group()
    head.position.set(0, 1.56, 0)
    const face = new THREE.Mesh(track(new THREE.SphereGeometry(0.1, 20, 14)), skinMat)
    face.scale.set(1, 1.15, 1)
    const hair = new THREE.Mesh(track(new THREE.SphereGeometry(0.108, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55)), hairMat)
    hair.position.set(0, 0.015, -0.01)
    hair.rotation.x = -0.55 // gezicht vrij, haar naar achteren
    const bun = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 12, 8)), hairMat)
    bun.position.set(0, 0.06, -0.1)
    head.add(face, hair, bun)
    stew.add(head)

    const arm = new THREE.Group() // arm aan jouw kant, draait in de schouder
    arm.position.set(0.2, 1.36, 0)
    box(0.075, 0.5, 0.08, suitMat, 0, -0.25, 0, arm)
    box(0.06, 0.09, 0.03, skinMat, 0, -0.54, 0, arm)
    const anchor = new THREE.Object3D() // tussen de vingers
    anchor.position.set(0, -0.6, 0.02)
    arm.add(anchor)
    stew.add(arm)
    const otherArm = box(0.075, 0.5, 0.08, suitMat, -0.2, 1.11, 0, stew)
    otherArm.rotation.z = -0.06
    parent.add(stew)
    return { stew, head, arm, otherArm, anchor }
  }
  const { stew, head: stewHead, arm: stewArm, otherArm, anchor: herAnchor } = makeStewardess(0x2a1d14, group)

  // --- Jouw arm in donkere mouw, zoals in SC 01 ---
  const arm = new THREE.Group()
  arm.rotation.order = 'YXZ'
  box(0.12, 0.11, 0.8, std(0x0f0f12, 0.9), 0, 0, 0.47, arm)
  box(0.108, 0.095, 0.03, std(0xe8e4da, 0.7), 0, -0.005, 0.06, arm)
  box(0.09, 0.035, 0.15, skinMat, 0, -0.02, -0.02, arm)
  const ourAnchor = new THREE.Object3D()
  ourAnchor.position.set(-0.02, 0.0, -0.13)
  arm.add(ourAnchor)
  group.add(arm)

  // --- Het briefje: papier met vouw in TSL, tekst alleen op de voorkant ---
  const noteCanvas = document.createElement('canvas')
  noteCanvas.width = 512
  noteCanvas.height = 320
  const noteTex = track(new THREE.CanvasTexture(noteCanvas))
  noteTex.colorSpace = THREE.SRGBColorSpace
  noteTex.anisotropy = 8
  const nUv = uv()
  const fibers = mx_noise_float(vec3(nUv.mul(vec2(140, 8)), 3)).mul(0.03)
  const crease = float(1).sub(smoothstep(0.004, 0.02, abs(nUv.y.sub(0.5)))).mul(0.07)
  const notePaper = color(PAPER).mul(float(0.92).add(fibers).sub(crease))
  const noteInk = texture(noteTex, nUv)
  const noteMat = track(new THREE.MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide }))
  noteMat.colorNode = mix(notePaper, noteInk.rgb, noteInk.a.mul(frontFacing)) // achterkant blijft blanco
  const note = new THREE.Mesh(track(new THREE.PlaneGeometry(0.2, 0.125)), noteMat)
  group.add(note)

  function drawNote() {
    const c = noteCanvas.getContext('2d')
    c.clearRect(0, 0, 512, 320)
    c.fillStyle = '#141414'
    c.font = `52px ${FONT}`
    c.textBaseline = 'middle'
    c.save()
    c.translate(40, 0)
    c.rotate(-0.035)
    c.fillText('I HAVE A BOMB IN', 0, 110)
    c.fillText('MY BRIEFCASE.', 0, 182)
    c.fillStyle = RED
    c.fillRect(0, 222, 370, 7)
    c.restore()
    noteTex.needsUpdate = true
  }
  drawNote()
  let disposed = false
  document.fonts?.load(`40px ${FONT}`).then(() => !disposed && drawNote())

  // --- Animatie ---
  const dummy = new THREE.Object3D()
  const pOur = new THREE.Vector3()
  const pHer = new THREE.Vector3()
  const pHead = new THREE.Vector3()
  const qCam = new THREE.Quaternion()
  const qHer = new THREE.Quaternion()
  const lookTarget = new THREE.Vector3()
  const readPos = new THREE.Vector3()
  const READ_LOCAL = new THREE.Vector3(0.02, 1.46, 0.26) // voor haar gezicht, in haar eigen ruimte
  const LOOK = {
    aisle: new THREE.Vector3(0.5, 1.1, -4),
    note: new THREE.Vector3(0.32, 1.2, -1),
    face: new THREE.Vector3(0.5, 1.4, -1.05),
    lap: new THREE.Vector3(0.02, 0.66, -0.3),
    wide: new THREE.Vector3(0.42, 1.22, -1.05),
  }
  const faceTo = (from, to, out) => {
    dummy.position.copy(from)
    dummy.lookAt(to)
    return out.copy(dummy.quaternion)
  }

  // Licht: warme cabine die wegzakt terwijl de koffer rood opgloeit (ook gebruikt door SC 03)
  function setAlarm(alarm, t) {
    const pulse = 0.85 + 0.15 * Math.sin(t * 4)
    for (const light of cabinLights) light.intensity = 2.6 * (1 - 0.65 * alarm)
    ambient.intensity = 0.45
    ambient.color.setRGB(lerp(0.23, 0.45, alarm), lerp(0.23, 0.05, alarm), lerp(0.27, 0.05, alarm))
    redLight.intensity = 2.2 * alarm * pulse
    alarmU.value = alarm
  }

  function update(p, t, camera) {
    const walk = phase(p, 0.08, 0.24)
    const turn = phase(p, 0.22, 0.28)
    const raise = phase(p, 0.2, 0.3)
    const give = phase(p, 0.3, 0.4)
    const reach = phase(p, 0.34, 0.4)
    const take = phase(p, 0.4, 0.44)
    const retract = phase(p, 0.42, 0.5)
    const tuck = phase(p, 0.44, 0.5)
    const read = phase(p, 0.56, 0.62)
    const lookDown = phase(p, 0.62, 0.68)
    const open = phase(p, 0.64, 0.74)
    const alarm = phase(p, 0.66, 0.78)
    const wide = phase(p, 0.82, 0.95)

    setAlarm(alarm, t)
    // Wat SC 03 verandert, hier terugzetten zodat terugscrollen altijd klopt
    stew.visible = true
    cabin.reset()

    // Stewardess komt door het gangpad naar je toe en draait zich naar jou
    const step = stride(walk, 38)
    stew.position.set(AISLE_X + 0.07, Math.abs(step) * 0.012, lerp(-9.2, -1.05, walk))
    stew.rotation.y = lerp(0, -1.2, turn)
    stewArm.rotation.x = lerp(lerp(lerp(step * 0.25, -1.05, reach), 0.05, tuck), -1.3, read)
    stewArm.rotation.z = lerp(0, -0.45, read) // naar haar gezicht om te lezen
    otherArm.rotation.x = -step * 0.25
    stewHead.rotation.x = lerp(lerp(0, 0.4, read), 0.6, open)
    stewHead.rotation.y = lerp(0.1, 0, read) + Math.sin(t * 0.6) * 0.03

    // Jouw hand toont het briefje en schuift het naar haar toe
    arm.visible = raise > 0 && retract < 1
    arm.position.set(
      lerp(lerp(0.3, 0.11, raise), 0.3, give),
      lerp(lerp(0.65, 1.04, raise), 1.08, give) - 0.45 * retract,
      lerp(lerp(0.05, -0.3, raise), -0.6, give) + 0.4 * retract,
    )
    arm.rotation.set(0.28, lerp(0.35, 0.75, give), lerp(-0.2, 0, give))

    // Briefje: van jouw vingers naar haar hand, weg in haar zak, en terug om te lezen
    group.updateMatrixWorld()
    ourAnchor.getWorldPosition(pOur)
    herAnchor.getWorldPosition(pHer)
    stewHead.getWorldPosition(pHead)
    stew.localToWorld(readPos.copy(READ_LOCAL))
    note.position.copy(pOur).lerp(pHer, take).lerp(readPos, read)
    faceTo(note.position, camera.position, qCam)
    faceTo(note.position, pHead, qHer)
    note.quaternion.slerpQuaternions(qCam, qHer, give)
    note.rotateZ(lerp(0.12, 0, give))
    const size = Math.max(1 - tuck, read)
    note.scale.setScalar(size)
    note.visible = raise > 0 && size > 0.01

    // Koffer gaat open op je schoot
    lid.rotation.x = -1.9 * open

    // Camera op ooghoogte in 18C, met wat turbulentie
    camera.position.set(Math.sin(t * 1.7) * 0.003, 1.2 + Math.sin(t * 2.3) * 0.004, 0.08 - 0.05 * lookDown)
    lookTarget.copy(LOOK.aisle)
      .lerp(LOOK.note, phase(p, 0.2, 0.3))
      .lerp(LOOK.face, phase(p, 0.48, 0.56))
      .lerp(LOOK.lap, lookDown)
      .lerp(LOOK.wide, wide)
    camera.lookAt(lookTarget)

    return alarm
  }

  return {
    group,
    update,
    // Wat SC 03 verder aanstuurt: dezelfde objecten, geen kopie
    rig: { cabin, setAlarm, makeStewardess, stew, stewHead, stewArm, otherArm, lid, note, readLocal: READ_LOCAL },
    dispose() {
      disposed = true
      scene.remove(group)
      for (const item of disposables) item.dispose()
    },
  }
}
