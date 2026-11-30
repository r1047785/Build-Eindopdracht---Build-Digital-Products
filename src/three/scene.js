import * as THREE from 'three/webgpu'
import { float, mix, mx_noise_float, pass, screenUV, smoothstep, time, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { createSc01 } from './sc01.js'
import { sectionProgress } from './scroll.js'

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

  // Filmlook in TSL: korrel, vignet, bliksemflits en uitfaden naar de volgende scène
  const flash = uniform(0)
  const fade = uniform(0)
  const scenePass = pass(scene, camera)
  const vignette = float(1).sub(smoothstep(0.25, 0.8, screenUV.sub(0.5).length())).mul(0.8).add(0.2)
  const grain = mx_noise_float(vec3(screenUV.mul(vec2(900, 520)), time.mul(24))).mul(0.045)
  const graded = scenePass.rgb.mul(vignette).add(grain)
  const flashed = mix(graded, vec3(0.95, 0.96, 1), flash.pow(3).mul(0.5)) // witte pop enkel op de piek; de flanken tonen de door bliksem verlichte balie
  const pipeline = new THREE.RenderPipeline(renderer)
  pipeline.outputNode = vec4(flashed.mul(float(1).sub(fade)), 1)

  const timer = new THREE.Timer()

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight, false)
  }
  window.addEventListener('resize', onResize)

  renderer.setAnimationLoop((timestamp) => {
    timer.update(timestamp)
    const el = document.getElementById('sc01')
    sc01.group.visible = !!el
    if (el) {
      flash.value = sc01.update(sectionProgress(el), timer.getElapsed(), camera)
      // Zodra #sc01 wegscrolt, vloeiend naar zwart richting #sc02
      fade.value = Math.min(Math.max(1 - el.getBoundingClientRect().bottom / window.innerHeight, 0), 1)
    }
    pipeline.render()
  })

  return {
    dispose() {
      renderer.setAnimationLoop(null)
      window.removeEventListener('resize', onResize)
      timer.dispose()
      sc01.dispose()
      pipeline.dispose()
      renderer.dispose()
    },
  }
}
