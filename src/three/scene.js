import * as THREE from 'three/webgpu'
import { float, mix, mx_noise_float, pass, screenUV, smoothstep, time, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { createSc01 } from './sc01.js'
import { createSc02 } from './sc02.js'
import { sectionProgress } from './scroll.js'

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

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

  const sc01 = createSc01(scene)
  const sc02 = createSc02(scene)

  // Filmlook in TSL: korrel, vignet, bliksemflits, rode alarmtint en faden tussen scènes
  const flash = uniform(0)
  const alarm = uniform(0)
  const fade = uniform(0)
  const scenePass = pass(scene, camera)
  const vignette = float(1).sub(smoothstep(0.25, 0.8, screenUV.sub(0.5).length())).mul(0.8).add(0.2)
  const grain = mx_noise_float(vec3(screenUV.mul(vec2(900, 520)), time.mul(24))).mul(0.045)
  const graded = scenePass.rgb.mul(vignette).add(grain)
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
    const rect2 = el2?.getBoundingClientRect()
    const onSc02 = !!rect2 && rect2.top <= 0 // SC 02 neemt over zodra #sc02 de bovenkant raakt
    sc01.group.visible = !!el1 && !onSc02
    sc02.group.visible = onSc02
    flash.value = 0
    alarm.value = 0
    if (sc01.group.visible) {
      flash.value = sc01.update(sectionProgress(el1), timer.getElapsed(), camera)
      // Zodra #sc01 wegscrolt, vloeiend naar zwart richting #sc02
      fade.value = clamp01(1 - el1.getBoundingClientRect().bottom / vh)
    } else if (onSc02) {
      alarm.value = sc02.update(sectionProgress(el2), timer.getElapsed(), camera)
      // Uit het zwart opkomen over de eerste halve schermhoogte, aan het eind weer naar zwart
      const fadeIn = clamp01(-rect2.top / (vh * 0.5))
      const fadeOut = clamp01(1 - rect2.bottom / vh)
      fade.value = 1 - fadeIn * (1 - fadeOut)
    }
    pipeline.render()
  })

  return {
    dispose() {
      renderer.setAnimationLoop(null)
      window.removeEventListener('resize', onResize)
      timer.dispose()
      sc01.dispose()
      sc02.dispose()
      pipeline.dispose()
      renderer.dispose()
    },
  }
}
