import * as THREE from 'three/webgpu'
import { float, max, mix, mx_noise_float, pass, screenUV, smoothstep, time, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { createSc00 } from './sc00.js'
import { createSc01 } from './sc01.js'
import { createSc02 } from './sc02.js'
import { createSc03 } from './sc03.js'
import { createSc03b } from './sc03b.js'
import { createSc03c } from './sc03c.js'
import { createSc03d } from './sc03d.js'
import { createSc04 } from './sc04.js'
import { createSc05 } from './sc05.js'
import { createSc06, SC06_FOREST, SC06_READY } from './sc06.js'
import { createSc07, sc07State } from './sc07.js'
import { sectionProgress } from './scroll.js'

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)
const LIFT_GAMMA = 1.35 // hoe sterk de schaduwen opgetild worden in SC 03 (1 = niet)
const LIFT_GAIN = 1.12 // en een klein beetje extra belichting

/**
 * Zet de achtergrondscène op in het gegeven canvas.
 * Geeft een object terug met dispose() om alles op te ruimen.
 */
export function createScene(canvas) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight, false)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x030303)

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.05, 200)
  scene.add(camera)

  const sc00 = createSc00(scene)
  const sc01 = createSc01(scene)
  const sc02 = createSc02(scene)
  const sc03 = createSc03(scene, sc02.rig)
  const sc03b = createSc03b(scene, sc02.rig)
  const sc03c = createSc03c(scene, sc02.rig)
  const sc03d = createSc03d(scene, sc02.rig) // na 3B: Mucklow staat dan in de rig
  const sc04 = createSc04(scene, sc02.rig) // na 3B en 3D: geld, parachutes en de achterdeur staan dan in de rig
  const sc05 = createSc05(scene, sc02.rig) // na SC 04: parachute, stuurlijnen en regen staan dan in de rig
  const sc06 = createSc06(scene) // een eigen bos, ver onder de kaart
  const sc07 = createSc07(scene, sc02.rig) // na SC 05: de kaart staat dan in de rig

  // Filmlook in TSL: korrel, vignet, bliksemflits, rode alarmtint en faden tussen scènes
  const flash = uniform(0)
  const alarm = uniform(0)
  const fade = uniform(0)
  // lift (0–1): tilt in SC 03 de schaduwen op met een zachte gammacurve. Donkere delen worden zichtbaar, het lichte blijft bijna gelijk
  const lift = uniform(0)
  const scenePass = pass(scene, camera)
  const lifted = max(scenePass.rgb, 0).pow(float(1).div(lift.mul(LIFT_GAMMA - 1).add(1))).mul(lift.mul(LIFT_GAIN - 1).add(1))
  const vignette = float(1).sub(smoothstep(0.25, 0.8, screenUV.sub(0.5).length())).mul(0.8).add(0.2)
  const grain = mx_noise_float(vec3(screenUV.mul(vec2(900, 520)), time.mul(24))).mul(0.045)
  const graded = lifted.mul(vignette).add(grain)
  const flashed = mix(graded, vec3(0.95, 0.96, 1), flash.pow(3).mul(0.5)) // witte pop enkel op de piek; de flanken tonen de door bliksem verlichte balie
  const tinted = flashed.mul(mix(vec3(1), vec3(1.2, 0.62, 0.58), alarm.mul(0.6))) // SC 02: het licht kleurt rood
  const pipeline = new THREE.RenderPipeline(renderer)
  pipeline.outputNode = vec4(tinted.mul(float(1).sub(fade)), 1)

  const timer = new THREE.Timer()

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight, false)
  }
  window.addEventListener('resize', onResize)

  renderer.setAnimationLoop((timestamp) => {
    timer.update(timestamp)
    const vh = window.innerHeight
    const el1 = document.getElementById('sc01')
    const el2 = document.getElementById('sc02')
    const above1 = document.getElementById('sc00') && el1 ? Math.max(el1.getBoundingClientRect().top / vh, 0) : 0 // hoe ver SC 01 nog onder de bovenkant zit (1 = SC 00 vult het scherm)
    const onSc00 = above1 > 0.4 // daartussen wissel je in het zwart van SC 00 naar SC 01
    const el3 = document.getElementById('sc03')
    const rect2 = el2?.getBoundingClientRect()
    const el3b = document.getElementById('sc03b')
    const rect3 = el3?.getBoundingClientRect()
    const rect3b = el3b?.getBoundingClientRect()
    const el3c = document.getElementById('sc03c')
    const rect3c = el3c?.getBoundingClientRect()
    const el3d = document.getElementById('sc03d')
    const rect3d = el3d?.getBoundingClientRect()
    const el4 = document.getElementById('sc04')
    const rect4 = el4?.getBoundingClientRect()
    const el5 = document.getElementById('sc05')
    const rect5 = el5?.getBoundingClientRect()
    const el6 = document.getElementById('sc06')
    const onSc06 = !!el6 && el6.getBoundingClientRect().top <= 0 // SC 06 begint op het eindbeeld van SC 05
    const el7 = document.getElementById('sc07')
    const onSc07 = !!el7 && el7.getBoundingClientRect().top < -2 // net voorbij het einde van SC 06: tijdens het graven staat de pagina daar precies op
    const p7 = onSc07 ? sectionProgress(el7) : 0
    const onMap = onSc07 && sc07.enter(p7, timer.getElapsed()) // daarvoor stijg je nog op uit het bos
    const nothingBuried = onSc07 && sc07State.phase === 'missing' // dan blijft het bos staan, zonder dat je er kunt lopen
    const p6 = nothingBuried ? SC06_READY - 0.01 : onSc06 ? sectionProgress(el6) : 0
    const inForest = onSc06 && p6 >= SC06_FOREST // daarna sta je in het bos: de vorige scènes gaan weg
    const onSc05 = !!rect5 && rect5.top <= 0 // SC 05 loopt verder op het eindbeeld van SC 04; onSc04 blijft dan ook waar
    const onSc04 = !!rect4 && rect4.top <= 0 // SC 04 neemt over op exact het eindbeeld van 3D
    const onSc03d = !onSc04 && !!rect3d && rect3d.top <= 0 // 3D neemt over op exact het eindbeeld van 3C
    const onSc03c = !onSc04 && !onSc03d && !!rect3c && rect3c.top <= 0 // 3C neemt over op exact het eindbeeld van 3B
    const onSc03b = !onSc04 && !onSc03d && !onSc03c && !!rect3b && rect3b.top <= 0 // 3B neemt over op exact het eindbeeld van 3A
    const onSc03 = !onSc04 && !onSc03d && !onSc03c && !onSc03b && !!rect3 && rect3.top <= 0 // 3A neemt over op exact het eindbeeld van SC 02
    const onSc02 = !onSc03 && !onSc03b && !onSc03c && !onSc03d && !onSc04 && !!rect2 && rect2.top <= 0 // SC 02 neemt over zodra #sc02 de bovenkant raakt
    const inCabin = onSc02 || onSc03 || onSc03b || onSc03c || onSc03d || onSc04
    sc07.reset()
    sc06.reset()
    sc05.reset()
    sc04.reset() // deur dicht, trapopgang terug, geen mist: SC 04 zet ze daarna zelf weer goed
    sc00.group.visible = onSc00
    sc01.group.visible = !!el1 && !inCabin && !onSc00
    sc02.group.visible = inCabin // de cabine loopt door in 3A tot en met SC 04
    sc03.group.visible = onSc03 || onSc03b || onSc03c || onSc03d || onSc04
    sc03b.group.visible = onSc03b || onSc03c || onSc03d || onSc04 // geld en parachutes blijven naast je liggen
    sc03c.group.visible = onSc03c
    sc03d.group.visible = onSc03d || onSc04 // de achterdeur met het rode lampje
    sc04.group.visible = onSc04
    sc05.group.visible = onSc05
    if (inForest) for (const sc of [sc00, sc01, sc02, sc03, sc03b, sc03c, sc03d, sc04, sc05]) sc.group.visible = false
    sc06.group.visible = inForest && !onMap
    sc07.group.visible = onMap
    flash.value = 0
    alarm.value = 0
    fade.value = 0
    lift.value = 0
    camera.fov = 45 // 3A zoomt in; elke andere scène begint weer op 45
    camera.updateProjectionMatrix()
    const black = sc00.blackout(timer.getElapsed()) // loopt ook door als SC 01 al in beeld is
    if (onMap) {
      fade.value = sc07.update(p7, timer.getElapsed(), camera)
    } else if (inForest) {
      fade.value = sc06.update(p6, timer.getElapsed(), camera) // zet ook zijn eigen mist
      if (onSc07 && !nothingBuried) fade.value = sc07.rise(p7, camera) // de camera stijgt op van je graf
    } else if (onSc00) {
      sc00.update(timer.getElapsed(), camera)
      fade.value = clamp01((1 - above1) / 0.6)
    } else if (sc01.group.visible) {
      flash.value = sc01.update(sectionProgress(el1), timer.getElapsed(), camera)
      // Zodra #sc01 wegscrolt, vloeiend naar zwart richting #sc02
      fade.value = Math.max(clamp01(1 - el1.getBoundingClientRect().bottom / vh), above1 / 0.4)
    } else if (onSc02) {
      alarm.value = sc02.update(sectionProgress(el2), timer.getElapsed(), camera)
      // Uit het zwart opkomen over de eerste halve schermhoogte; geen fade aan het eind, 3A loopt door
      fade.value = 1 - clamp01(-rect2.top / (vh * 0.5))
    } else if (onSc03) {
      sc02.update(1, timer.getElapsed(), camera)
      const p3 = sectionProgress(el3)
      alarm.value = sc03.update(p3, timer.getElapsed(), camera)
      lift.value = clamp01(p3 / 0.2) // loopt rustig op vanaf het eindbeeld van SC 02
    } else if (onSc03b) {
      lift.value = 1
      sc02.update(1, timer.getElapsed(), camera)
      sc03.update(1, timer.getElapsed(), camera)
      alarm.value = sc03b.update(sectionProgress(el3b), timer.getElapsed(), camera)
    } else if (onSc03c) {
      lift.value = 1
      sc02.update(1, timer.getElapsed(), camera)
      sc03.update(1, timer.getElapsed(), camera)
      sc03b.update(1, timer.getElapsed(), camera)
      alarm.value = sc03c.update(sectionProgress(el3c), timer.getElapsed(), camera)
    } else if (onSc03d) {
      lift.value = 1
      sc02.update(1, timer.getElapsed(), camera)
      sc03.update(1, timer.getElapsed(), camera)
      sc03b.update(1, timer.getElapsed(), camera)
      sc03c.update(1, timer.getElapsed(), camera)
      alarm.value = sc03d.update(sectionProgress(el3d), timer.getElapsed(), camera)
    } else if (onSc04) {
      lift.value = 1
      sc02.update(1, timer.getElapsed(), camera)
      sc03.update(1, timer.getElapsed(), camera)
      sc03b.update(1, timer.getElapsed(), camera)
      sc03c.update(1, timer.getElapsed(), camera)
      sc03d.update(1, timer.getElapsed(), camera)
      alarm.value = sc04.update(onSc05 ? 1 : sectionProgress(el4), timer.getElapsed(), camera)
      if (onSc05) alarm.value = sc05.update(sectionProgress(el5), timer.getElapsed(), camera)
      if (onSc06) fade.value = sc06.descend(p6, camera) // de camera zakt naar de rode markering
    }
    fade.value = Math.max(fade.value, black)
    pipeline.render()
  })

  return {
    dispose() {
      renderer.setAnimationLoop(null)
      window.removeEventListener('resize', onResize)
      timer.dispose()
      sc00.dispose()
      sc01.dispose()
      sc02.dispose()
      sc03.dispose()
      sc03b.dispose()
      sc03c.dispose()
      sc03d.dispose()
      sc04.dispose()
      sc05.dispose()
      sc06.dispose()
      sc07.dispose()
      pipeline.dispose()
      renderer.dispose()
    },
  }
}
