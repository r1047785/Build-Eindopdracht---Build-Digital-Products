import * as THREE from 'three/webgpu'
import { float, fract, fwidth, min, mix, mx_fractal_noise_float, mx_noise_float, positionLocal, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl'
import { latLngToMap, MAP_BOUNDS } from '../data/landing.js'
import { PLACES } from '../data/places.js'

export const MAP_H = 30 // zuid → noord, in wereldeenheden
export const MAP_W = (MAP_H * (MAP_BOUNDS.lngMax - MAP_BOUNDS.lngMin) * Math.cos((45.825 * Math.PI) / 180)) / (MAP_BOUNDS.latMax - MAP_BOUNDS.latMin)

/**
 * De stafkaart, gedeeld door SC 05 en SC 07: een vlak met lokaal x = oost en y = noord.
 * reveal (0–1) laat ze door de mist heen komen. Beide scènes maken er zelf een mesh van.
 */
export function createMap() {
  const { canvas, draw } = createMapCanvas()
  const mapTexture = new THREE.CanvasTexture(canvas) // R = inkt, G = water
  mapTexture.colorSpace = THREE.NoColorSpace
  mapTexture.anisotropy = 8
  let disposed = false
  document.fonts.load('64px "Special Elite"').then(() => {
    if (disposed) return
    draw()
    mapTexture.needsUpdate = true
  }).catch(() => {})

  const reveal = uniform(0)
  const local = positionLocal.xy
  const m = local.div(vec2(MAP_W, MAP_H)).add(0.5)
  const tex = texture(mapTexture, m.clamp(0, 1))
  // Hoogtelijnen: vlak aan de Columbia, steeds steiler naar het oosten
  const hills = mx_fractal_noise_float(vec3(m.mul(vec2(6, 7)), 3.7), 3).mul(0.5).add(0.5)
  const height = hills.mul(smoothstep(0.2, 1, m.x).mul(17).add(3))
  const slope = fwidth(height)
  const cell = fract(height)
  const contour = smoothstep(0.5, 1.5, min(cell, float(1).sub(cell)).div(slope.max(1e-4))).oneMinus()
    .mul(smoothstep(0.25, 0.7, slope).oneMinus()) // te dicht op elkaar: laat ze uitfaden
  const ink = tex.r.max(contour.mul(0.16).mul(tex.g.oneMinus()))
  const stain = mx_fractal_noise_float(vec3(m.mul(5), 9), 3).mul(0.006)
  const ground = tex.g.mul(0.024).add(0.005).add(stain).max(0)
  const ragged = min(min(m.x, m.x.oneMinus()), min(m.y, m.y.oneMinus())).add(mx_noise_float(vec3(m.mul(40), 1)).mul(0.008))
  const sheet = mix(vec3(ground), vec3(0.8, 0.77, 0.69), ink.mul(0.85)).mul(smoothstep(0.002, 0.014, ragged))
  // De overgang: ruis bepaalt waar de kaart eerst door mist en bos heen komt
  const cloud = mx_fractal_noise_float(vec3(local.mul(0.14), 0), 4).mul(0.5).add(0.5).clamp(0, 1)
  const mask = smoothstep(0, 0.14, reveal.mul(1.2).sub(cloud))
  const rim = mask.mul(mask.oneMinus()).mul(0.5)

  const mapMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })
  mapMat.colorNode = sheet.add(vec3(0.3, 0.31, 0.33).mul(rim))
  mapMat.opacityNode = mask
  const mapGeo = new THREE.PlaneGeometry(400, 400)

  return {
    geometry: mapGeo,
    material: mapMat,
    reveal,
    dispose() {
      disposed = true
      for (const item of [mapTexture, mapMat, mapGeo]) item.dispose()
    },
  }
}

// ---------------------------------------------------------------------------
// De stafkaart, zelf getekend. Rood kanaal = inkt, groen kanaal = water.

const RIVERS = [
  { // Columbia River
    width: 70,
    path: [[45.54, -122.15], [45.557, -122.28], [45.575, -122.38], [45.588, -122.46], [45.596, -122.56], [45.618, -122.67], [45.632, -122.72], [45.655, -122.768], [45.69, -122.774], [45.72, -122.77], [45.76, -122.77], [45.8, -122.788], [45.86, -122.798], [45.9, -122.812], [45.95, -122.825], [46.0, -122.856], [46.05, -122.885], [46.085, -122.92], [46.12, -123.0]],
  },
  { width: 26, path: [[45.5, -122.665], [45.55, -122.69], [45.58, -122.75], [45.62, -122.79], [45.65, -122.768]] }, // Willamette
  { // Lewis River, met Lake Merwin en Yale Lake
    width: 20,
    path: [[45.852, -122.79], [45.862, -122.755], [45.89, -122.735], [45.908, -122.715], [45.925, -122.68], [45.94, -122.63], [45.943, -122.59], [45.956, -122.555]],
  },
  { width: 44, path: [[45.956, -122.555], [45.966, -122.5], [45.985, -122.45], [45.978, -122.4], [45.964, -122.335]] },
  { width: 50, path: [[45.97, -122.33], [46.0, -122.32], [46.04, -122.29], [46.07, -122.2]] },
  { width: 11, path: [[45.876, -122.745], [45.862, -122.69], [45.832, -122.62], [45.815, -122.57], [45.832, -122.5], [45.815, -122.38], [45.82, -122.2]] }, // East Fork
  { width: 11, path: [[46.035, -122.875], [46.045, -122.8], [46.03, -122.73], [46.06, -122.6], [46.07, -122.4], [46.09, -122.2]] }, // Kalama
]
const RIVER_NAMES = [
  { name: 'Columbia River', lat: 45.8, lng: -122.82, angle: 1.45 },
  { name: 'Lewis River', lat: 45.912, lng: -122.61, angle: -0.3 },
]

function createMapCanvas() {
  const H = Math.min(window.screen.width, window.screen.height) < 700 ? 2048 : 4096
  const W = Math.round((H * MAP_W) / MAP_H)
  const s = H / 4096
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const xy = (lat, lng) => {
    const { u, v } = latLngToMap(lat, lng)
    return [u * W, (1 - v) * H]
  }
  const inkColor = (level) => `rgb(${level}, 0, 0)`

  function line(x1, y1, x2, y2) {
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }

  function river(path) {
    const pts = path.map(([lat, lng]) => xy(lat, lng))
    ctx.beginPath()
    ctx.moveTo(...pts[0])
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2)
    }
    ctx.lineTo(...pts[pts.length - 1])
    ctx.stroke()
  }

  function label(text, x, y, size, level) {
    ctx.font = `${size * s}px "Special Elite", "Courier New", monospace`
    ctx.lineJoin = 'round'
    ctx.lineWidth = 16 * s
    ctx.strokeStyle = '#000'
    ctx.strokeText(text, x, y) // zwarte rand: leesbaar over lijnen heen
    ctx.fillStyle = inkColor(level)
    ctx.fillText(text, x, y)
  }

  function draw() {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, W, H)

    // Raster: elke 0,05°, met om de 0,1° een duidelijkere lijn
    for (let i = 0; i <= 14; i++) {
      const [x] = xy(46, MAP_BOUNDS.lngMin + i * 0.05)
      ctx.lineWidth = (i % 2 ? 2 : 3) * s
      ctx.strokeStyle = inkColor(i % 2 ? 22 : 44)
      line(x, 0, x, H)
    }
    for (let i = 0; i <= 11; i++) {
      const [, y] = xy(MAP_BOUNDS.latMin + i * 0.05, -122)
      ctx.lineWidth = (i % 2 ? 2 : 3) * s
      ctx.strokeStyle = inkColor(i % 2 ? 22 : 44)
      line(0, y, W, y)
    }

    // Rivieren: eerst alle oevers, dan al het water, zodat ze in elkaar overlopen
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const r of RIVERS) {
      ctx.strokeStyle = inkColor(150)
      ctx.lineWidth = (r.width + 8) * s
      river(r.path)
    }
    for (const r of RIVERS) {
      ctx.strokeStyle = 'rgb(0, 255, 0)'
      ctx.lineWidth = r.width * s
      river(r.path)
    }

    // Vouwen in het papier
    ctx.strokeStyle = inkColor(7)
    ctx.lineWidth = 7 * s
    for (const k of [1 / 3, 2 / 3]) {
      line(W * k, 0, W * k, H)
      line(0, H * k, W, H * k)
    }

    // Kader en graden
    ctx.strokeStyle = inkColor(120)
    ctx.lineWidth = 5 * s
    ctx.strokeRect(74 * s, 74 * s, W - 148 * s, H - 148 * s)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    for (let i = 1; i <= 5; i++) {
      const lat = MAP_BOUNDS.latMin + i * 0.1 - 0.05
      label(`${lat.toFixed(1)}°N`, 100 * s, xy(lat, -122)[1] - 34 * s, 40, 90)
    }
    for (let i = 1; i <= 6; i++) {
      const lng = MAP_BOUNDS.lngMin + i * 0.1 + 0.05
      label(`${Math.abs(lng).toFixed(1)}°W`, xy(46, lng)[0] + 14 * s, H - 112 * s, 40, 90)
    }

    // Namen
    for (const r of RIVER_NAMES) {
      ctx.save()
      ctx.translate(...xy(r.lat, r.lng))
      ctx.rotate(r.angle)
      ctx.textAlign = 'center'
      label(r.name, 0, 0, 62, 150)
      ctx.restore()
    }
    for (const place of PLACES) {
      const [x, y] = xy(place.lat, place.lng)
      ctx.fillStyle = inkColor(255)
      ctx.strokeStyle = '#000'
      ctx.lineWidth = 8 * s
      ctx.beginPath()
      ctx.arc(x, y, 13 * s, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fill()
      label(place.name, x + 32 * s, y, 72, 235)
    }
  }

  draw()
  return { canvas, draw }
}
