import * as THREE from 'three/webgpu'
import {
  abs,
  clamp,
  color,
  cos,
  dot,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  mx_noise_float,
  positionWorld,
  sin,
  smoothstep,
  step,
  time,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'

export const ROW = 0.85 // stoelafstand
export const SEAT_X = [-1, -0.5, 0, 1.1, 1.6, 2.1] // A B C | gangpad | D E F; jij zit op C (x = 0)
export const AISLE_X = 0.55

/**
 * De cabine van Flight 305, gedeeld door SC 02 en SC 03.
 * dusk (0–1) maakt de lucht in de raampjes donker; cityTurn (radialen) draait de stadslichtjes eronder.
 * landing (0–1) vervangt de stad door de landingsbaan; runwayPos/runwaySpeed laten de baanlichten voorbijschuiven; rain zet regen op het raam.
 * apron (0–1) vervangt de baan door het platform met de tankwagen; walkers (0–1) laat de passagiers daar weglopen (3C).
 * tilt/drop kantelen de baan en laten ze wegzakken bij het opstijgen; cruise (0–1) toont het donkere land, flow schuift het voorbij (3D).
 * reset() zet alles terug wat SC 03 verandert, zodat terugscrollen naar SC 02 altijd klopt.
 */
export function createCabin(group, track) {
  const std = (hex, roughness = 0.85) => track(new THREE.MeshStandardNodeMaterial({ color: hex, roughness }))
  const basic = (hex) => track(new THREE.MeshBasicNodeMaterial({ color: hex }))
  const box = (w, h, d, mat, x, y, z) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat)
    mesh.position.set(x, y, z)
    group.add(mesh)
    return mesh
  }
  const band = (v, center, half) => step(abs(v.sub(center)), half)
  const wx = positionWorld.x
  const wy = positionWorld.y
  const wz = positionWorld.z

  // --- Vloer met tapijt in het gangpad, plafond, bagagevakken ---
  const floorMat = std(0x18181a, 0.95)
  const weave = mx_noise_float(vec3(wx.mul(40), wz.mul(40), 0)).mul(0.08).add(0.92)
  floorMat.colorNode = mix(color(0x18181a), color(0x3a1416), band(wx, AISLE_X, 0.3)).mul(weave)
  box(3.8, 0.1, 13, floorMat, AISLE_X, -0.05, -3.8)
  box(3.8, 0.1, 13, std(0x2a2a2d), AISLE_X, 2.2, -3.8)

  const binMat = std(0x34353a, 0.6)
  binMat.colorNode = mix(color(0x34353a), color(0x141416), step(fract(wz.div(ROW * 2)), 0.008)) // naden tussen de kleppen
  box(0.62, 0.42, 13, binMat, -1.0, 1.92, -3.8)
  box(0.62, 0.42, 13, binMat, 2.1, 1.92, -3.8)

  // Zijwanden met raampjes in TSL: afgeronde rechthoek per rij, wolken die voorbijtrekken
  const winQ = vec2(fract(wz.add(0.25).div(ROW).add(0.5)).sub(0.5).mul(ROW), wy.sub(1.22))
  const winHalf = vec2(0.11, 0.16)
  const winD = length(max(abs(winQ).sub(winHalf.sub(0.08)), 0)).sub(0.08)
  const winMask = float(1).sub(smoothstep(-0.004, 0.004, winD))
  const winRim = smoothstep(-0.004, 0.004, winD).mul(float(1).sub(smoothstep(0.025, 0.035, winD)))
  const clouds = mx_noise_float(vec3(wz.mul(0.9).add(time.mul(0.8)), wy.mul(3), time.mul(0.05))).mul(0.5).add(0.5)
  const sky = mix(color(0x2d3238), color(0x7f868e), clouds).mul(0.55)

  // SC 03: de nacht valt en onder het toestel draaien de lichtjes van Seattle rond (het toestel cirkelt)
  const dusk = uniform(0)
  const cityTurn = uniform(0)
  const landing = uniform(0)
  const rel = vec2(wz.add(0.25), wy.add(1.8).sub(landing.mul(0.15))) // draaipunt ver onder het raam; schuift omhoog bij het dalen
  const turned = vec2(rel.x.mul(cos(cityTurn)).sub(rel.y.mul(sin(cityTurn))), rel.x.mul(sin(cityTurn)).add(rel.y.mul(cos(cityTurn))))
  const grid = turned.mul(75)
  const cell = floor(grid)
  const rnd = fract(sin(cell.x.mul(127.1).add(cell.y.mul(311.7))).mul(43758.5453))
  const rnd2 = fract(rnd.mul(91.7))
  const spot = length(fract(grid).sub(0.5).sub(vec2(rnd, rnd2).sub(0.5).mul(0.6)))
  const below = float(1).sub(smoothstep(1.16, 1.24, wy)) // enkel onder de horizon
  const glow = mx_noise_float(vec3(turned.mul(6), 0)).mul(0.5).add(0.5).mul(color(0x3a2614)).mul(0.5) // oranje schijnsel van de stad
  const city = color(0xffd9a0).mul(float(1).sub(smoothstep(0.03, 0.12, spot))).mul(step(rnd2, dusk.mul(0.55))).mul(rnd.mul(1.4).add(0.4))
    .add(glow).mul(below).mul(dusk.mul(1.6))
  // SC 03 · 3B: landingsbaan met randlichten in twee rijen (de dichte rij schuift sneller: parallax), natte tarmac en regen
  const runwayPos = uniform(0)
  const runwaySpeed = uniform(0)
  const rain = uniform(0)
  // SC 03 · 3D: bij het opstijgen kantelt de baan (tilt, radialen) en zakt ze weg uit het raam (drop). Op 0 verandert er niets.
  const tilt = uniform(0)
  const drop = uniform(0)
  const aRel = vec2(wz.add(0.25), wy.sub(1.22)) // rond het midden van raampje 18A
  const az = aRel.x.mul(cos(tilt)).sub(aRel.y.mul(sin(tilt))).sub(0.25)
  const ay = aRel.x.mul(sin(tilt)).add(aRel.y.mul(cos(tilt))).add(1.22).add(drop)
  const aBelow = float(1).sub(smoothstep(1.16, 1.24, ay))
  const runwayRow = (rowY, spacing, parallax, radius) => {
    const u = az.add(runwayPos.mul(parallax)).div(spacing)
    const dz = fract(u).sub(0.5).mul(spacing).div(runwaySpeed.mul(parallax).mul(3).add(1)) // uitgerekt bij snelheid
    const lamp = float(1).sub(smoothstep(radius * 0.4, radius, length(vec2(dz, ay.sub(rowY)))))
    const glint = float(1).sub(smoothstep(radius * 0.4, radius, length(vec2(dz, ay.sub(rowY - radius * 2.5).div(5))))).mul(rain).mul(0.35) // weerkaatsing op het natte asfalt
    const isRed = step(0.86, fract(sin(floor(u).mul(78.233)).mul(43758.5453))) // af en toe een rood eindlicht
    return mix(color(0xf2eee4), color(0xb3141b), isRed).mul(lamp.add(glint))
  }
  const terminal = color(0xffd9a0).mul(float(1).sub(smoothstep(0.0015, 0.003, abs(ay.sub(1.197)))))
    .mul(step(0.65, fract(sin(floor(az.add(runwayPos.mul(0.15)).mul(90)).mul(12.9898)).mul(43758.5453)))).mul(0.6) // terminal, ver weg
  const tarmac = color(0x0b0c0e).mul(aBelow).add(mx_noise_float(vec3(az.mul(30), ay.mul(200), 0)).mul(0.5).add(0.5).mul(rain).mul(0.025).mul(aBelow))
  const airport = tarmac.add(runwayRow(1.17, 0.05, 1, 0.006)).add(runwayRow(1.1, 0.12, 2.2, 0.008)).add(terminal)
  const col = floor(wz.mul(120))
  const colRnd = fract(sin(col.mul(12.9898)).mul(43758.5453))
  const fall = fract(wy.mul(2.5).add(time.mul(colRnd.mul(0.8).add(0.4))).add(colRnd.mul(7)))
  const drops = step(0.55, colRnd).mul(float(1).sub(smoothstep(0.1, 0.4, abs(fract(wz.mul(120)).sub(0.5))))).mul(smoothstep(0.75, 0.9, fall)).mul(step(fall, 0.92)) // korte druppelsporen
  // SC 03 · 3C: het platform in de regen. apron (0–1) vervangt de baan; walkers (0–1) laat de passagiers weglopen
  const apron = uniform(0)
  const walkers = uniform(0)
  const apronView = createApronView(wz, wy, rain, walkers)
  // SC 03 · 3D: laag en langzaam boven donker land. cruise (0–1) vervangt de baan; flow schuift het land voorbij
  const cruise = uniform(0)
  const flow = uniform(0)
  const nightView = createNightView(wz, wy, flow)
  const view = sky.mul(mix(float(1), float(0.06), dusk)).add(city.mul(float(1).sub(landing)))
    .add(airport.mul(landing.mul(float(1).sub(apron)).mul(float(1).sub(cruise)))).add(apronView.mul(apron)).add(nightView.mul(cruise))
    .add(color(0x9aa0a8).mul(drops).mul(rain).mul(0.22))

  const wallMat = std(0x3a3a3f, 0.7)
  wallMat.colorNode = mix(mix(color(0x3a3a3f), color(0x55565c), winRim), color(0x050505), winMask)
  wallMat.emissiveNode = view.mul(winMask)
  box(0.1, 1.74, 13, wallMat, -1.35, 0.87, -3.8)
  box(0.1, 1.74, 13, wallMat, 2.45, 0.87, -3.8)

  // Voorwand met gordijn naar de keuken en een verlicht bordje
  box(3.8, 2.2, 0.1, std(0x2e2f33), AISLE_X, 1.1, -10.15)
  const curtain = box(0.7, 1.9, 0.04, std(0x4a1a1c, 0.95), AISLE_X, 0.95, -10.08)
  box(0.42, 0.12, 0.03, basic(0xd8d4ca), AISLE_X, 2.02, -10.08)
  // Achterwand met deuropening naar de achtertrap van de 727 (in SC 02 en 3A niet in beeld)
  const rearMat = std(0x2e2f33)
  box(1.55, 2.2, 0.1, rearMat, -0.575, 1.1, 2.6)
  box(1.55, 2.2, 0.1, rearMat, 1.675, 1.1, 2.6)
  box(0.7, 0.3, 0.1, rearMat, AISLE_X, 2.05, 2.6)
  const stairwell = box(0.9, 2.2, 1.2, basic(0x050505), AISLE_X, 1.1, 3.25) // donkere trapopgang; SC 04 verbergt hem als de deur opengaat

  // Lichtstrook in het plafond en leeslampjes onder de vakken
  const strip = box(0.24, 0.02, 12.6, basic(0xe6dccb), AISLE_X, 2.14, -3.8)
  const cabinLights = [0.6, -2.2, -5, -7.8].map((z) => {
    const light = new THREE.PointLight(0xffe2bf, 0, 0, 2)
    light.position.set(AISLE_X, 2.0, z)
    group.add(light)
    return light
  })
  const ambient = new THREE.AmbientLight(0x3a3a44, 0)
  group.add(ambient)

  // --- Stoelen: elk onderdeel is één InstancedMesh voor alle stoelen ---
  const fabric = std(0x2b2c33, 0.95)
  const parts = [
    [[0.44, 0.12, 0.46], fabric, [0, 0.44, 0], 0], // zitting
    [[0.44, 0.64, 0.1], fabric, [0, 0.8, 0.25], 0.12], // rugleuning, licht achterover
    [[0.3, 0.16, 0.012], std(0xd8d4ca, 0.9), [0, 1.0, 0.216], 0.12], // witte hoofdsteunhoes
    [[0.4, 0.38, 0.05], std(0x1a1a1c, 0.5), [0, 0.19, 0.05], 0], // poot
    [[0.05, 0.06, 0.42], fabric, [-0.245, 0.62, 0.03], 0], // armleuningen
    [[0.05, 0.06, 0.42], fabric, [0.245, 0.62, 0.03], 0],
  ]
  const seats = []
  for (let i = -2; i <= 11; i++) for (const x of SEAT_X) seats.push([x, -i * ROW, i])
  const m = new THREE.Matrix4()
  const local = new THREE.Matrix4()
  for (const [size, mat, [px, py, pz], tilt] of parts) {
    const mesh = track(new THREE.InstancedMesh(track(new THREE.BoxGeometry(...size)), mat, seats.length))
    local.makeRotationX(tilt).setPosition(px, py, pz)
    seats.forEach(([x, z], n) => mesh.setMatrixAt(n, m.makeTranslation(x, 0, z).multiply(local)))
    group.add(mesh)
  }

  // Medepassagiers: alleen achterhoofden boven de rugleuningen
  const heads = seats.filter(([, , i], n) => i >= 1 && (n * 7 + i * 3) % 5 < 2)
  const headMesh = track(new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.1, 14, 10)), std(0xffffff, 0.9), heads.length))
  const hairs = [0x17150f, 0x3a2a20, 0x5a5752, 0x0c0c0c].map((h) => new THREE.Color(h))
  heads.forEach(([x, z], n) => {
    headMesh.setMatrixAt(n, m.makeScale(1, 1.15, 1).setPosition(x + ((n % 3) - 1) * 0.03, 1.16, z + 0.15))
    headMesh.setColorAt(n, hairs[n % hairs.length])
  })
  group.add(headMesh)
  // Waar elk hoofd zit, zodat 3C de passagiers op exact die plek kan laten opstaan
  const passengers = heads.map(([x, z], n) => ({ seatX: x, seatZ: z, headX: x + ((n % 3) - 1) * 0.03, headZ: z + 0.15, hair: hairs[n % hairs.length] }))

  function reset() {
    curtain.rotation.z = 0
    dusk.value = cityTurn.value = landing.value = runwayPos.value = runwaySpeed.value = rain.value = 0
    apron.value = walkers.value = 0
    tilt.value = drop.value = cruise.value = flow.value = 0
    curtain.position.x = AISLE_X
    headMesh.visible = true
    strip.material.color.setHex(0xe6dccb)
  }

  return {
    cabinLights, ambient, curtain, strip, headMesh, passengers, stairwell,
    dusk, cityTurn, landing, runwayPos, runwaySpeed, rain, apron, walkers, tilt, drop, cruise, flow, reset,
  }
}

/**
 * 3D · laag en langzaam boven het donkere zuidwesten van Washington, door raampje 18A.
 * Het land is een vlak in perspectief: diepte = h / (afstand onder de horizon). Daarop schaarse lichtjes van boerderijen,
 * die met flow voorbijschuiven; daarboven lage wolkenflarden.
 */
function createNightView(wz, wy, flow) {
  const HORIZON = 1.2
  const gap = max(float(HORIZON).sub(wy), 0.006)
  const depth = float(0.03).div(gap) // hoe ver weg dit stukje land ligt
  const along = wz.add(0.25).mul(depth).mul(30) // langs de vliegrichting, verder weg = breder
  const ground = float(1).sub(smoothstep(HORIZON - 0.006, HORIZON + 0.002, wy))
  const haze = float(1).sub(smoothstep(1.5, 4, depth)) // in de verte verdwijnt alles in de mist

  const grid = vec2(along.add(flow), depth.mul(6))
  const cell = floor(grid)
  const rnd = fract(sin(cell.x.mul(127.1).add(cell.y.mul(311.7))).mul(43758.5453))
  const rnd2 = fract(rnd.mul(91.7))
  const spot = length(fract(grid).sub(0.5).sub(vec2(rnd, rnd2).sub(0.5).mul(0.6)))
  const farm = float(1).sub(smoothstep(0.06, 0.14, spot)).mul(step(0.92, rnd2)).mul(haze)
  const land = color(0x040506).mul(mx_noise_float(vec3(along.mul(0.15).add(flow.mul(0.15)), depth.mul(2), 1)).mul(0.3).add(0.7))
    .add(color(0xefe6c8).mul(farm).mul(rnd.mul(1.2).add(0.8)))

  const sky = mix(color(0x07090e), color(0x121620), smoothstep(1.4, HORIZON, wy))
  const wisps = smoothstep(0.15, 0.6, mx_noise_float(vec3(wz.mul(5).add(flow.mul(0.4)), wy.mul(14), time.mul(0.04))))
    .mul(smoothstep(1.13, 1.2, wy)).mul(float(1).sub(smoothstep(1.3, 1.38, wy))) // lage flarden rond de horizon
  return mix(mix(sky, land, ground), color(0x1e232c), wisps.mul(0.6))
}

/**
 * 3C · het platform door raampje 18A, in TSL op de wand getekend (zoals de stad en de baan).
 * sx loopt naar rechts in beeld (= naar voren in het toestel), sy omhoog; (0, 0) is het midden van raampje 18A.
 * Natte tarmac met schijnwerpers, de terminal in de verte, een tankwagen bij de vleugel
 * en passagiers die in de regen weglopen naar de terminal.
 */
function createApronView(wz, wy, rain, walkers) {
  const sx = wz.add(0.25).negate()
  const sy = wy.sub(1.22)
  const P = vec2(sx, sy)
  const AA = 0.0007
  const fill = (d, aa = float(AA)) => float(1).sub(smoothstep(aa.negate(), aa, d))
  const sdBox = (q, half) => {
    const d = abs(q).sub(half)
    return length(max(d, 0)).add(min(max(d.x, d.y), 0))
  }
  const sdSeg = (q, a, b) => {
    const pa = q.sub(a)
    const ba = b.sub(a)
    return length(pa.sub(ba.mul(clamp(dot(pa, ba).div(dot(ba, ba)), 0, 1))))
  }
  const ground = float(1).sub(smoothstep(-0.024, -0.016, sy)) // horizon net onder het midden, zoals de baan in 3B

  // Lucht: bijna zwart, met de halo's van twee schijnwerpers op masten
  const lamps = [-0.085, 0.055]
  let sky = color(0x07080a)
  let reflections = float(0)
  for (const fx of lamps) {
    const d = length(P.sub(vec2(fx, 0.04)))
    sky = sky.add(color(0xdfe6ee).mul(float(1).sub(smoothstep(0.0015, 0.004, d)).add(float(1).sub(smoothstep(0, 0.07, d)).pow(2).mul(0.18))))
    // Weerkaatsing op de natte tarmac: een lange verticale streep onder elke lamp
    reflections = reflections.add(float(1).sub(smoothstep(0.001, 0.007, abs(sx.sub(fx)))).mul(smoothstep(-0.17, -0.02, sy)))
  }

  // Tarmac: verder weg feller (schijnwerpers), plassen die glimmen in de regen
  const puddles = smoothstep(0.1, 0.5, mx_noise_float(vec3(sx.mul(45), sy.mul(160), 2)))
  let bg = mix(color(0x111316), color(0x2a2e34), smoothstep(-0.18, -0.02, sy))
    .add(color(0xdfe6ee).mul(reflections).mul(puddles.mul(0.6).add(0.15)).mul(rain.mul(0.3)))
  bg = mix(sky, bg, ground)
  // Terminal in de verte op de horizon, met een rij verlichte ramen
  const terminal = step(sy, -0.002).mul(step(-0.022, sy)).mul(step(sx, -0.06))
  const winRow = step(-0.014, sy).mul(step(sy, -0.008)).mul(step(0.45, fract(sx.mul(160))))
    .mul(step(0.35, fract(sin(floor(sx.mul(160)).mul(12.9898)).mul(43758.5453))))
  bg = mix(bg, color(0x0d0e10), terminal).add(color(0xd8d4ca).mul(winRow).mul(terminal).mul(0.55))

  // Tankwagen naast de vleugeltip: cabine, tank, wielen en een rood zwaailicht
  const tank = fill(sdBox(P.sub(vec2(-0.024, -0.032)), vec2(0.024, 0.007)).sub(0.003))
  const cab = fill(sdBox(P.sub(vec2(-0.056, -0.031)), vec2(0.007, 0.008)))
  const windshield = fill(sdBox(P.sub(vec2(-0.059, -0.027)), vec2(0.0035, 0.0025)))
  let wheels = float(0)
  for (const wx of [-0.058, -0.035, -0.012]) wheels = max(wheels, fill(length(P.sub(vec2(wx, -0.04))).sub(0.0032)))
  bg = mix(bg, color(0x6f7378), tank) // witte tank, grijs in het donker
  bg = mix(bg, color(0x3a3c40), cab)
  bg = mix(bg, color(0x9a9c88), windshield.mul(cab))
  bg = mix(bg, color(0x050506), wheels)
  const blink = step(0.55, sin(time.mul(7)).mul(0.5).add(0.5))
  const beacon = length(P.sub(vec2(-0.056, -0.0215)))
  bg = bg.add(color(0xb3141b).mul(float(1).sub(smoothstep(0.001, 0.0025, beacon)).add(float(1).sub(smoothstep(0, 0.018, beacon)).pow(2).mul(0.6))).mul(blink))

  // Passagiers: silhouetten die van onder de vleugel naar de terminal lopen, kleiner in de verte. Elke derde heeft een paraplu.
  const N = 9
  const GAP = 0.12
  let people = float(0)
  for (let i = 0; i < N; i++) {
    const s = clamp(walkers.mul(1 + (N - 1) * GAP).sub(i * GAP), 0, 1)
    const off = vec2((((i * 37) % 7) - 3) * 0.004, (((i * 53) % 5) - 2) * 0.003)
    const pos = mix(vec2(0.075, -0.155), vec2(-0.13, -0.028), s).add(off.mul(float(1).sub(s.mul(0.7))))
    const h = mix(float(0.036), float(0.011), s) // lengte van het figuurtje
    const q = P.sub(pos).div(h)
    const swing = sin(s.mul(90).add(i)).mul(0.11)
    let d = min(sdSeg(q, vec2(-0.03, 0.45), vec2(swing, 0)), sdSeg(q, vec2(0.03, 0.45), vec2(swing.negate(), 0))).sub(0.05)
    d = min(d, sdBox(q.sub(vec2(0, 0.64)), vec2(0.09, 0.15)).sub(0.05)) // jas
    d = min(d, length(q.sub(vec2(0, 0.9))).sub(0.09)) // hoofd
    if (i % 3 === 0) {
      const dome = max(length(q.sub(vec2(0.05, 1.02))).sub(0.32), q.y.sub(1.02).negate())
      d = min(d, min(dome, sdSeg(q, vec2(0.05, 0.7), vec2(0.05, 1.02)).sub(0.02)))
    }
    const shown = smoothstep(0, 0.04, s).mul(float(1).sub(smoothstep(0.82, 1, s))) // komt onder de vleugel vandaan, verdwijnt in de regen
    people = max(people, fill(d, float(AA).div(h)).mul(shown))
  }
  bg = mix(bg, color(0x040405), people)

  // Linkervleugel: van de romp (rechtsonder, dichtbij) naar de tip bij de horizon, met het rode navigatielicht
  const k = sx.div(0.25)
  const top = mix(float(-0.034), float(-0.1), k)
  const bottom = mix(float(-0.042), float(-0.2), k)
  const wing = smoothstep(-AA, AA, sx).mul(smoothstep(-AA, AA, top.sub(sy))).mul(smoothstep(-AA, AA, sy.sub(bottom)))
  const sheen = smoothstep(bottom, top, sy).mul(0.5).add(0.5).mul(mx_noise_float(vec3(sx.mul(80), sy.mul(80), time.mul(0.3))).mul(0.15).add(0.85))
  bg = mix(bg, color(0x2c2f34).mul(sheen), wing)
  const navLight = length(P.sub(vec2(0.001, -0.037)))
  bg = bg.add(color(0xb3141b).mul(float(1).sub(smoothstep(0.0012, 0.003, navLight)).mul(1.5).add(float(1).sub(smoothstep(0, 0.02, navLight)).pow(2).mul(0.35))))

  return bg
}
