import * as THREE from 'three/webgpu'
import {
  abs,
  color,
  cos,
  float,
  floor,
  fract,
  length,
  max,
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
  const runwayRow = (rowY, spacing, parallax, radius) => {
    const u = wz.add(runwayPos.mul(parallax)).div(spacing)
    const dz = fract(u).sub(0.5).mul(spacing).div(runwaySpeed.mul(parallax).mul(3).add(1)) // uitgerekt bij snelheid
    const lamp = float(1).sub(smoothstep(radius * 0.4, radius, length(vec2(dz, wy.sub(rowY)))))
    const glint = float(1).sub(smoothstep(radius * 0.4, radius, length(vec2(dz, wy.sub(rowY - radius * 2.5).div(5))))).mul(rain).mul(0.35) // weerkaatsing op het natte asfalt
    const isRed = step(0.86, fract(sin(floor(u).mul(78.233)).mul(43758.5453))) // af en toe een rood eindlicht
    return mix(color(0xf2eee4), color(0xb3141b), isRed).mul(lamp.add(glint))
  }
  const terminal = color(0xffd9a0).mul(float(1).sub(smoothstep(0.0015, 0.003, abs(wy.sub(1.197)))))
    .mul(step(0.65, fract(sin(floor(wz.add(runwayPos.mul(0.15)).mul(90)).mul(12.9898)).mul(43758.5453)))).mul(0.6) // terminal, ver weg
  const tarmac = color(0x0b0c0e).mul(below).add(mx_noise_float(vec3(wz.mul(30), wy.mul(200), 0)).mul(0.5).add(0.5).mul(rain).mul(0.025).mul(below))
  const airport = tarmac.add(runwayRow(1.17, 0.05, 1, 0.006)).add(runwayRow(1.1, 0.12, 2.2, 0.008)).add(terminal)
  const col = floor(wz.mul(120))
  const colRnd = fract(sin(col.mul(12.9898)).mul(43758.5453))
  const fall = fract(wy.mul(2.5).add(time.mul(colRnd.mul(0.8).add(0.4))).add(colRnd.mul(7)))
  const drops = step(0.55, colRnd).mul(float(1).sub(smoothstep(0.1, 0.4, abs(fract(wz.mul(120)).sub(0.5))))).mul(smoothstep(0.75, 0.9, fall)).mul(step(fall, 0.92)) // korte druppelsporen
  const view = sky.mul(mix(float(1), float(0.06), dusk)).add(city.mul(float(1).sub(landing))).add(airport.mul(landing))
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
  box(0.9, 2.2, 1.2, basic(0x050505), AISLE_X, 1.1, 3.25) // donkere trapopgang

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

  function reset() {
    curtain.rotation.z = 0
    dusk.value = cityTurn.value = landing.value = runwayPos.value = runwaySpeed.value = rain.value = 0
    strip.material.color.setHex(0xe6dccb)
  }

  return { cabinLights, ambient, curtain, strip, dusk, cityTurn, landing, runwayPos, runwaySpeed, rain, reset }
}
