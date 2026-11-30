import * as THREE from 'three/webgpu'
import {
  abs,
  clamp,
  color,
  float,
  floor,
  fract,
  hash,
  instanceIndex,
  max,
  mix,
  mx_noise_float,
  positionLocal,
  positionWorld,
  smoothstep,
  step,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl'

const RED = '#b3141b'
const PLANES = [[-7, -20, 0.5], [13, -27, -0.35]] // x, z, rotatie: gedeeld door vliegtuigen en geleidelijnen
const PAPER = '#e8e4da'
const FONT = '"Special Elite", monospace'
const TICKET_ROWS = 8

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const ease = (v) => v * v * (3 - 2 * v)
const lerp = (a, b, t) => a + (b - a) * t
const phase = (p, from, to) => ease(clamp01((p - from) / (to - from)))

/**
 * SC 01 — Portland, ticketbalie. Alles in eerste persoon, gestuurd door scrollvoortgang.
 * update(p, t, camera) zet de scène op voortgang p en geeft de bliksemsterkte (0–1) terug.
 */
export function createSc01(scene) {
  const group = new THREE.Group()
  scene.add(group)

  const disposables = []
  const track = (item) => (disposables.push(item), item)
  const std = (hex, roughness = 0.85) => track(new THREE.MeshStandardNodeMaterial({ color: hex, roughness }))
  const basic = (hex) => track(new THREE.MeshBasicNodeMaterial({ color: hex }))
  const box = (w, h, d, mat, x, y, z, parent = group) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }

  // --- Terminal: vloer, plafond, muren met groot raam naar het vliegveld ---
  const dark = std(0x18181a)
  const wall = std(0x26272a)
  box(8, 0.1, 6, std(0x1c1c1e, 0.45), 0, -0.05, 1.4) // vloer, licht glanzend; stopt aan het raam
  box(8, 0.1, 8, wall, 0, 4.05, 0.4) // plafond
  box(8, 0.3, 0.1, wall, 0, 0.15, -1.6) // lage borstwering: je kijkt van de verdieping neer op het platform
  box(8, 0.8, 0.1, wall, 0, 3.6, -1.6) // boven het raam
  for (const x of [-3.35, 3.35]) box(1.3, 4, 0.1, wall, x, 2, -1.6)
  for (const x of [-4, 4]) box(0.1, 4, 8, wall, x, 2, 0.4)
  for (const x of [-1.35, 0, 1.35]) box(0.08, 2.9, 0.12, dark, x, 1.75, -1.6) // raamstijlen
  const glass = new THREE.Mesh(
    track(new THREE.PlaneGeometry(5.4, 2.9)),
    track(new THREE.MeshBasicNodeMaterial({ color: 0x9aa4b0, transparent: true, opacity: 0.03, depthWrite: false })),
  )
  glass.position.set(0, 1.75, -1.6)
  group.add(glass)

  // Tl-lampen in het plafond: wat meer licht, maar koel en gedempt
  const tubeMat = basic(0xdfe3e6)
  const ceilingLights = [-0.6, 1.8].map((z) => {
    for (const x of [-1.5, 1.5]) box(1.2, 0.03, 0.14, tubeMat, x, 3.98, z)
    const light = new THREE.PointLight(0xd8dde2, 0, 0, 2)
    light.position.set(0, 3.7, z)
    group.add(light)
    return light
  })

  // --- Buiten: platform, vliegtuigen, baanlichten, onweerslucht ---
  const firstOutside = group.children.length
  const flashU = uniform(0)
  const skyY = uv().y
  const clouds = mx_noise_float(vec3(uv().mul(vec2(6, 3)), time.mul(0.02))).mul(0.5).add(0.5)
  const skyLevel = uniform(0) // lucht blijft zwart tot de eerste flits
  const sky = new THREE.Mesh(track(new THREE.PlaneGeometry(260, 70)), track(new THREE.MeshBasicNodeMaterial()))
  sky.material.colorNode = mix(color(0x0b0d11), color(0x2a2f37), clouds.mul(skyY)).mul(skyLevel)
    .add(color(0x9aa3b4).mul(flashU).mul(clouds.add(0.3)))
  sky.position.set(0, 20, -95)
  const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(260, 100)), std(0x1a1b1d, 0.6))
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, -0.01, -50)
  group.add(sky, ground)

  // Boeing 727 in eenvoudige vormen: T-staart, drie motoren achteraan, pijlvleugels. Neus wijst naar +x.
  const planeMat = std(0x8a8d92, 0.45)
  const tailMat = std(RED, 0.6) // Northwest Orient-staarten waren rood
  const engineMat = std(0x4a4c50, 0.4)
  const windowMat = basic(0x0a0a0c)
  const tube = (rTop, rBottom, len, mat, x, y, z, parent) => {
    const mesh = new THREE.Mesh(track(new THREE.CylinderGeometry(rTop, rBottom, len, 18)), mat)
    mesh.rotation.z = Math.PI / 2 // as langs x; rTop wijst naar -x
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  const finShape = new THREE.Shape([[1.6, 0], [-1.4, 0], [-3.2, 3.2], [-1.9, 3.2]].map(([x, y]) => new THREE.Vector2(x, y))) // schuin naar achteren
  const finGeo = track(new THREE.ExtrudeGeometry(finShape, { depth: 0.2, bevelEnabled: false }))
  const beacons = []
  function makePlane(x, z, rotY) {
    const plane = new THREE.Group()
    tube(0.9, 0.9, 13, planeMat, 0, 0, 0, plane) // romp
    tube(0.3, 0.9, 3.5, planeMat, -8.25, 0.25, 0, plane) // taps toelopende staart
    const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.9, 18, 10)), planeMat)
    nose.scale.set(2, 1, 1)
    nose.position.x = 6.5
    plane.add(nose)
    box(11, 0.14, 1.82, windowMat, -0.5, 0.25, 0, plane) // raamstrook
    box(0.5, 0.22, 1.5, windowMat, 7.4, 0.35, 0, plane) // cockpitramen
    for (const side of [-1, 1]) {
      box(2.8, 0.16, 7.5, planeMat, -0.6, -0.4, side * 4.3, plane).rotation.y = -side * 0.5 // pijlvleugel
      tube(0.4, 0.4, 2.4, engineMat, -7.4, 0.45, side * 1.35, plane) // zijmotor
      box(1, 0.12, 0.5, planeMat, -7.4, 0.45, side * 0.95, plane) // pylon
      box(0.18, 0.9, 0.18, engineMat, 1, -1.05, side * 1.8, plane) // hoofdlandingsgestel
    }
    box(0.15, 0.9, 0.15, engineMat, 5.5, -1.1, 0, plane) // neuswiel
    tube(0.42, 0.45, 1.2, engineMat, -6.6, 1.05, 0, plane) // middenmotor-inlaat aan de voet van de vin
    const fin = new THREE.Mesh(finGeo, tailMat) // hoge, schuine staartvin
    fin.position.set(-7.6, 0.6, -0.1)
    plane.add(fin)
    box(1.5, 0.12, 5.5, planeMat, -10.1, 3.86, 0, plane) // hoogteroer bovenop: T-staart
    const beacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.12, 8, 6)), basic(RED))
    beacon.position.set(-10.1, 4.15, 0)
    plane.add(beacon)
    beacons.push(beacon)
    plane.position.set(x, 1.55, z)
    plane.rotation.y = rotY
    group.add(plane)
  }
  for (const [x, z, r] of PLANES) makePlane(x, z, r)

  // Grondmarkeringen in TSL: piste (z -58 → -42) met witte lijnen, betonnen platform met geleidelijnen
  const gx = positionWorld.x
  const gz = positionWorld.z
  const band = (v, center, half) => step(abs(v.sub(center)), half) // 1 binnen |v - center| <= half
  const leadIn = ([cx, cz, r]) => // lijn door het vliegtuig in de richting van zijn neus
    step(abs(gx.sub(cx).mul(-Math.sin(r)).sub(gz.sub(cz).mul(Math.cos(r)))), 0.35)
  const runway = step(-58, gz).mul(step(gz, -42))
  const apronArea = step(-39.5, gz)
  const runwayPaint = max(
    max(band(gz, -50, 0.8).mul(step(fract(gx.div(12)), 0.5)), max(band(gz, -42.8, 0.4), band(gz, -57.2, 0.4))), // middenlijn + randen
    max(band(gx, -40, 3.5).mul(band(gz, -50, 6)).mul(step(fract(gz.div(1.6)), 0.55)), // drempelstrepen
      band(gx, -18, 4).mul(max(band(gz, -47, 0.9), band(gz, -53, 0.9)))), // mikpunten
  ).mul(runway)
  const apronPaint = max(band(gz, -37, 0.4), max(leadIn(PLANES[0]), leadIn(PLANES[1]))).mul(apronArea).mul(step(gz, -3.5))
  const joints = max(step(fract(gx.div(7)), 0.012), step(fract(gz.div(7)), 0.012)).mul(apronArea)
  const wet = mx_noise_float(vec3(gx.mul(0.12), gz.mul(0.12), 0)).mul(0.5).add(0.5)
  const surface = mix(mix(color(0x0d0f0d), color(0x232427), apronArea), color(0x141517), runway) // gras / beton / asfalt
  ground.material.colorNode = mix(surface.mul(float(1).sub(joints.mul(0.4))).mul(wet.mul(0.3).add(0.8)), color(0xd6d6d2), max(runwayPaint, apronPaint))
  ground.material.roughnessNode = mix(float(0.25), float(0.8), wet) // natte plassen glanzen
  ground.material.emissiveNode = color(0x6a6a66).mul(max(runwayPaint, apronPaint)) // verf kaatst wat licht terug

  // Lichtpunten: pisterandlichten en de stad aan de horizon
  const dots = new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.08, 6, 4)), basic(0xe8e4da), 92 + 160)
  const m = new THREE.Matrix4()
  for (let i = 0; i < 92; i++) {
    m.makeScale(1, 1, 1).setPosition(-90 + (i % 46) * 4, 0.1, i < 46 ? -42.2 : -57.8)
    dots.setMatrixAt(i, m)
  }
  for (let i = 0; i < 160; i++) {
    const s = 1.5 + Math.random() * 2
    m.makeScale(s, s, s).setPosition(-120 + Math.random() * 240, 0.4 + Math.random() ** 3 * 4, -88 - Math.random() * 4)
    dots.setMatrixAt(92 + i, m)
  }
  group.add(dots)

  // Hoge, zachte platformlampen op masten
  const metalMat = std(0x2c2e31, 0.6)
  const lampHeadMat = basic(0xd8dde2)
  const aprons = [[-12, 14, -12], [-2, 14, -16], [8, 14, -14], [-8, 16, -30], [14, 16, -30], [2, 18, -36]].map(([x, y, z]) => {
    const light = new THREE.PointLight(0xcfd3d8, 0, 0, 2)
    light.position.set(x, y, z)
    box(0.25, y, 0.25, metalMat, x, y / 2, z)
    box(1.4, 0.25, 0.6, lampHeadMat, x, y + 0.2, z)
    group.add(light)
    return light
  })

  // Verkeerstoren met verlichte kanzel
  const tower = new THREE.Group()
  tower.add(new THREE.Mesh(track(new THREE.CylinderGeometry(1.6, 2.2, 22, 12)), std(0x2a2b2e, 0.8)))
  const cab = new THREE.Mesh(track(new THREE.CylinderGeometry(3.4, 2.8, 2.6, 12)), basic(0x8e9398))
  cab.position.y = 12.3
  const roof = new THREE.Mesh(track(new THREE.CylinderGeometry(3.8, 3.6, 0.5, 12)), std(0x1a1b1d))
  roof.position.y = 13.85
  tower.add(cab, roof)
  tower.position.set(-34, 11, -82)
  group.add(tower)
  const towerBeacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.3, 8, 6)), basic(RED))
  towerBeacon.position.set(-34, 25.4, -82)
  group.add(towerBeacon)
  beacons.push(towerBeacon)

  // Hangar met gewelfd dak en verlichte deurspleet
  const hangarRoof = new THREE.Mesh(track(new THREE.CylinderGeometry(14, 14, 24, 20, 1, false, -Math.PI / 2, Math.PI)), std(0x26282b, 0.7))
  hangarRoof.rotation.x = Math.PI / 2
  hangarRoof.scale.set(1, 1, 0.5)
  hangarRoof.position.set(40, 8, -78)
  group.add(hangarRoof)
  box(28, 8, 24, std(0x222427, 0.8), 40, 4, -78)
  box(18, 0.4, 0.2, lampHeadMat, 40, 0.2, -65.9)

  // Grondmaterieel bij de vliegtuigen: bagagetrekker met karretjes en een tankwagen
  const vehicleMat = std(0x9a9c9e, 0.6)
  box(1.6, 1, 1.2, vehicleMat, -1, 0.5, -13)
  for (let i = 0; i < 3; i++) box(2, 0.8, 1.3, metalMat, -3.4 - i * 2.4, 0.6, -13.4)
  box(5, 2.2, 2.2, vehicleMat, 5, 1.3, -20) // tank
  box(1.8, 2, 2.2, std(0x1b1e25, 0.6), 8.4, 1.2, -20) // cabine

  // Windzak: rood-wit, aan de rand van de piste
  box(0.12, 6, 0.12, metalMat, -22, 3, -40)
  const sock = new THREE.Mesh(track(new THREE.ConeGeometry(0.5, 2.6, 10, 1, true)), std(RED, 0.7))
  sock.material.side = THREE.DoubleSide
  sock.rotation.z = Math.PI / 2 + 0.25
  sock.position.set(-20.7, 5.6, -40)
  group.add(sock)

  // De terminal staat een verdieping hoger dan het platform
  const outside = new THREE.Group()
  outside.add(...group.children.slice(firstOutside))
  outside.position.y = -3
  group.add(outside)

  // --- Medewerker van de airline achter de balie ---
  const uniformMat = std(0x1b1e25, 0.8)
  const agent = new THREE.Group()
  box(0.5, 0.7, 0.26, uniformMat, 0, 1.38, 0, agent) // romp
  box(0.06, 0.22, 0.02, std(RED, 0.6), 0, 1.6, 0.135, agent) // rode das
  box(0.14, 0.08, 0.02, std(0xe8e4da, 0.7), 0, 1.69, 0.13, agent) // hemdkraag
  box(0.08, 0.1, 0.08, std(0x8f857d, 0.75), 0, 1.76, 0, agent) // nek
  for (const side of [-1, 1]) {
    const arm = box(0.11, 0.55, 0.12, uniformMat, side * 0.3, 1.3, 0.12, agent)
    arm.rotation.x = -0.55
  }
  const head = new THREE.Group()
  head.position.set(0, 1.9, 0)
  const face = new THREE.Mesh(track(new THREE.SphereGeometry(0.115, 20, 14)), std(0x8f857d, 0.75))
  face.scale.set(1, 1.15, 1)
  head.add(face)
  const cap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.125, 0.12, 0.07, 20)), uniformMat)
  cap.position.y = 0.1
  head.add(cap)
  box(0.18, 0.012, 0.09, std(0x0a0a0a, 0.3), 0, 0.075, 0.12, head) // klep van de pet
  agent.add(head)
  agent.position.set(-0.25, 0, -0.75)
  group.add(agent)

  // --- Balie en printer ---
  box(3, 1.05, 0.7, std(0x222222), 0, 0.525, 0)
  box(3.02, 0.08, 0.02, std(RED, 0.6), 0, 0.85, 0.351) // rode streep op de voorkant
  box(3.1, 0.04, 0.8, std(0x3a3a3a, 0.6), 0, 1.07, 0) // bladrand, bovenkant op y = 1.09
  box(0.42, 0.2, 0.32, std(0x3a3a3d, 0.5), 0.42, 1.19, -0.05)
  box(0.3, 0.006, 0.02, basic(0x050505), 0.42, 1.293, -0.05) // sleuf
  const led = box(0.02, 0.02, 0.006, basic(RED), 0.58, 1.24, 0.112)

  // Bord "Northwest Orient" op de muur
  const signCanvas = document.createElement('canvas')
  signCanvas.width = 1024
  signCanvas.height = 192
  const signTex = track(new THREE.CanvasTexture(signCanvas))
  signTex.colorSpace = THREE.SRGBColorSpace
  const sign = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.6, 0.3)),
    track(new THREE.MeshStandardNodeMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.7 })),
  )
  sign.position.set(-0.25, 2.3, -1.1) // lichtbak, hangt aan het plafond boven de medewerker
  group.add(sign)
  for (const x of [-0.95, 0.45]) box(0.008, 1.6, 0.008, dark, x, 3.25, -1.1)

  // --- Lamp boven de balie ---
  const lampPos = new THREE.Vector3(0.6, 2.0, 0.1)
  const lamp = new THREE.PointLight(0xffdcb4, 0, 0, 2)
  lamp.position.copy(lampPos)
  const shadeMat = std(0x101010)
  shadeMat.side = THREE.DoubleSide
  const shade = new THREE.Mesh(track(new THREE.ConeGeometry(0.18, 0.15, 24, 1, true)), shadeMat)
  shade.position.set(lampPos.x, lampPos.y + 0.06, lampPos.z)
  const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.035, 12, 8)), basic(0xffd9a0))
  bulb.position.copy(lampPos)
  box(0.01, 2, 0.01, dark, lampPos.x, lampPos.y + 1.1, lampPos.z)
  const ambient = new THREE.AmbientLight(0x50505a, 0)
  const lightning = new THREE.DirectionalLight(0xdde4ff, 0)
  lightning.position.set(-3, 6, -10) // van buiten, door het raam: silhouetten tegen de lucht
  group.add(lamp, shade, bulb, ambient, lightning)

  // --- Ticket: papierruis + CanvasTexture, inkt per regel via drempel op ruis ---
  const ticketCanvas = document.createElement('canvas')
  ticketCanvas.width = 512
  ticketCanvas.height = 768
  const ticketTex = track(new THREE.CanvasTexture(ticketCanvas))
  ticketTex.colorSpace = THREE.SRGBColorSpace
  ticketTex.anisotropy = 8

  const ink = uniform(0)
  const tUv = uv()
  const row = floor(float(1).sub(tUv.y).mul(TICKET_ROWS))
  const rowReveal = clamp(ink.mul(TICKET_ROWS).sub(row), 0, 1)
  const inkNoise = mx_noise_float(vec3(tUv.mul(vec2(70, 105)), 0)).mul(0.5).add(0.5)
  const inkMask = smoothstep(inkNoise.sub(0.08), inkNoise.add(0.08), rowReveal.mul(1.3).sub(0.15))
  const fibers = mx_noise_float(vec3(tUv.mul(vec2(6, 160)), 1)).mul(0.035)
  const stains = mx_noise_float(vec3(tUv.mul(4), 2)).mul(0.06)
  const paper = color(PAPER).mul(float(0.9).add(fibers).add(stains))
  const ink4 = texture(ticketTex, tUv)
  const ticketMat = track(new THREE.MeshStandardNodeMaterial({ roughness: 0.8, side: THREE.DoubleSide }))
  ticketMat.colorNode = mix(paper, ink4.rgb, ink4.a.mul(inkMask))

  const TICKET_H = 0.39
  const ticket = new THREE.Mesh(track(new THREE.PlaneGeometry(0.26, TICKET_H)), ticketMat)
  const ticketPivot = new THREE.Group() // in de sleuf; wat eronder zit verbergt de printer
  ticketPivot.position.set(0.42, 1.29, -0.05)
  ticketPivot.rotation.set(-0.12, 0, 0.07) // hangt licht scheef
  ticketPivot.add(ticket)
  group.add(ticketPivot)

  function drawTexts() {
    const s = signCanvas.getContext('2d')
    s.fillStyle = '#0c0c0c'
    s.fillRect(0, 0, 1024, 192)
    s.textAlign = 'center'
    s.textBaseline = 'middle'
    s.fillStyle = RED
    s.font = `104px ${FONT}`
    s.fillText('NORTHWEST ORIENT', 512, 82)
    s.fillStyle = PAPER
    s.font = `34px ${FONT}`
    s.fillText('A I R L I N E S', 512, 158)
    signTex.needsUpdate = true

    const c = ticketCanvas.getContext('2d')
    const rowH = 768 / TICKET_ROWS
    const y = (i) => rowH * i + rowH / 2
    c.clearRect(0, 0, 512, 768)
    c.textBaseline = 'middle'
    c.fillStyle = RED
    c.fillRect(0, 0, 512, rowH)
    c.fillStyle = PAPER
    c.font = `36px ${FONT}`
    c.fillText('NORTHWEST ORIENT · 305', 26, y(0))
    c.fillStyle = '#5a5a5a'
    c.font = `26px ${FONT}`
    c.fillText('PASSENGER:', 30, y(1) + 14)
    c.fillStyle = '#141414'
    c.font = `58px ${FONT}`
    c.fillText('DAN COOPER', 30, y(2))
    c.font = `36px ${FONT}`
    c.fillText('SEAT 18C', 30, y(3))
    c.fillText('FROM PDX → SEA', 30, y(4))
    c.fillText('DATE 24 NOV 1971', 30, y(5))
    c.font = `28px ${FONT}`
    c.fillText('ONE WAY · CASH $18.52', 30, y(6))
    for (let x = 30, i = 0; x < 300; i++) {
      const w = 2 + ((i * 7) % 5) * 2
      c.fillRect(x, y(7) - 26, w, 52)
      x += w + 4 + ((i * 3) % 4) * 2
    }
    ticketTex.needsUpdate = true
  }
  drawTexts()
  let disposed = false
  document.fonts?.load(`40px ${FONT}`).then(() => !disposed && drawTexts())

  // --- Handen in donkere mouwen, met het geld ---
  const sleeveMat = std(0x0f0f12, 0.9)
  const cuffMat = std(0xe8e4da, 0.7)
  const skinMat = std(0x8f857d, 0.75)
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Group()
    box(0.12, 0.11, 0.8, sleeveMat, 0, 0, 0.47, arm)
    box(0.108, 0.095, 0.03, cuffMat, 0, -0.005, 0.06, arm)
    box(0.09, 0.035, 0.15, skinMat, 0, -0.02, -0.02, arm)
    arm.rotation.set(0.15, side * 0.15, 0)
    group.add(arm)
    return { arm, side }
  })
  const moneyMat = std(0x7b8072, 0.9)
  const money = new THREE.Group()
  box(0.16, 0.004, 0.07, moneyMat, 0, 0, 0, money).rotation.y = 0.08
  box(0.16, 0.004, 0.07, moneyMat, 0.01, 0.004, 0.005, money).rotation.y = -0.05
  group.add(money)

  // --- Regen: instanced dunne strepen, val berekend in TSL ---
  const RAIN = 1600
  const rainOpacity = uniform(0.3)
  const rainMat = track(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }))
  const seed = (n) => hash(instanceIndex.add(n))
  const fallSpeed = seed(3000).mul(0.4).add(1)
  const rainX = seed(0).sub(0.5).mul(24)
  const rainZ = seed(1000).mul(-26).sub(5) // buiten, niet vlak tegen het raam
  const rainY = fract(seed(2000).sub(time.mul(fallSpeed))).mul(11).sub(3.3) // tot op het platform
  rainMat.positionNode = positionLocal.add(vec3(rainX.add(positionLocal.y.mul(-0.12)), rainY, rainZ))
  rainMat.colorNode = color(0xcfcfcf)
  rainMat.opacityNode = rainOpacity.mul(seed(4000).mul(0.6).add(0.4))
  const rain = new THREE.InstancedMesh(track(new THREE.PlaneGeometry(0.02, 0.6)), rainMat, RAIN)
  rain.frustumCulled = false
  group.add(rain)

  // --- Bliksem: eerste flits op scroll (rond 0.2), daarna willekeurig om de 6–15 s ---
  let nextStrike = Infinity
  let strikeAt = -10
  const lookTarget = new THREE.Vector3()

  function update(p, t, camera) {
    if (p < 0.2) nextStrike = Infinity
    else if (nextStrike === Infinity) nextStrike = t + 6 + Math.random() * 9
    else if (t > nextStrike) {
      strikeAt = t
      nextStrike = t + 6 + Math.random() * 9
    }
    const dt = t - strikeAt
    const timed = Math.exp(-dt * 9) + (dt > 0.14 ? 0.6 * Math.exp(-(dt - 0.14) * 7) : 0)
    const flash = Math.min(1, Math.max(1 - Math.abs(p - 0.2) / 0.025, dt < 2 ? timed : 0))

    // Lampje gaat aan na de eerste flits; daarvoor is alles zwart, enkel regen
    const lampOn = phase(p, 0.2, 0.215)
    lamp.intensity = 3.5 * lampOn
    ambient.intensity = 0.25 * lampOn
    for (const light of ceilingLights) light.intensity = 5 * lampOn
    for (const light of aprons) light.intensity = 180 * lampOn
    sign.material.emissiveIntensity = 0.7 * lampOn
    glass.visible = lampOn > 0
    skyLevel.value = lampOn
    flashU.value = flash
    bulb.visible = led.visible = dots.visible = lampOn > 0
    for (const beacon of beacons) beacon.visible = lampOn > 0 && t % 1.4 < 0.15
    lightning.intensity = 5 * flash
    rainOpacity.value = 0.35 + flash * 0.5

    // De medewerker kijkt jou aan en daarna naar de printer
    head.rotation.y = lerp(0.15, -0.6, phase(p, 0.45, 0.55)) + Math.sin(t * 0.7) * 0.03

    // Camera schuift op ooghoogte naar de balie, kijkt daarna naar de printer
    const walk = phase(p, 0.2, 0.45)
    const focus = phase(p, 0.43, 0.55)
    camera.position.set(0, 1.62, lerp(2.4, 1.05, walk))
    lookTarget.set(lerp(0, 0.15, walk), lerp(1.4, 1.2, walk), lerp(-1, -0.05, walk))
    lookTarget.lerp(new THREE.Vector3(0.32, 1.36, -0.05), focus)
    camera.lookAt(lookTarget)

    // Handen komen in beeld en schuiven het geld over de balie
    const enter = phase(p, 0.24, 0.32)
    const push = phase(p, 0.33, 0.43)
    const armY = lerp(0.75, 1.125, enter)
    const armZ = lerp(1.2, 0.5, enter) - 0.22 * push
    for (const { arm, side } of arms) {
      arm.visible = enter > 0
      arm.position.set(side * 0.16, armY, armZ)
    }
    money.visible = enter > 0
    money.position.set(0, armY - 0.032, armZ - 0.17)

    // Ticket schuift met kleine schokken uit de printer, inkt verschijnt regel per regel
    const printT = clamp01((p - 0.45) / 0.35) * 14
    const jerk = (Math.floor(printT) + ease(clamp01(((printT % 1) - 0.6) / 0.4))) / 14
    ticket.position.y = -TICKET_H / 2 + TICKET_H * 0.92 * jerk
    ticket.visible = jerk > 0
    ink.value = clamp01((p - 0.47) / 0.36)

    return flash
  }

  return {
    group,
    update,
    dispose() {
      disposed = true
      scene.remove(group)
      for (const item of disposables) item.dispose()
    },
  }
}
