<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { sc05State } from '../three/sc05.js'
import { sc06State, SC06_FOREST, SC06_READY } from '../three/sc06.js'
import { sectionProgress } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt; out: wanneer ze weer "ontypt" wordt
const INTRO = { text: 'Cooper verdween met zijn geheim. Nu begraaf jij het jouwe.', from: 0.4, to: 0.6, out: [0.72, 0.8] }
const ENDING = 'Je geheim ligt begraven. Nu de geheimen van de anderen.'
const ENDING_SECONDS = 2.2

const section = ref(null)
const ending = ref(null)
const progress = ref(0)
const active = ref(false) // pas tonen als #sc06 de bovenkant raakt
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

const inForest = computed(() => progress.value >= SC06_FOREST)
const ready = computed(() => progress.value >= SC06_READY)
const missing = computed(() => sc06State.phase === 'missing')
const choosing = computed(() => sc06State.phase === 'choosing')
const digging = computed(() => sc06State.phase === 'digging')
const buried = computed(() => sc06State.phase === 'buried')

const intro = computed(() => {
  const p = progress.value
  let t = clamp01((p - INTRO.from) / (INTRO.to - INTRO.from))
  if (!buried.value) t = Math.min(t, 1 - clamp01((p - INTRO.out[0]) / (INTRO.out[1] - INTRO.out[0])))
  else t = 0 // al begraven: meteen het eindbeeld
  return { t, typed: INTRO.text.slice(0, Math.ceil(INTRO.text.length * t)), done: t >= 1 }
})

const coords = computed(() => {
  const { lat, lng } = sc06State
  return `${Math.abs(lat).toFixed(5)}° ${lat < 0 ? 'Z' : 'N'}  ${Math.abs(lng).toFixed(5)}° ${lng < 0 ? 'W' : 'O'}`
})

// --- De slotzin typt zich na het graven; na herladen of terugscrollen staat ze er meteen ---
const endT = ref(buried.value ? 1 : 0)
let frame = 0
function typeEnding() {
  cancelAnimationFrame(frame)
  const start = performance.now()
  const tick = (now) => {
    endT.value = clamp01((now - start) / 1000 / ENDING_SECONDS)
    if (endT.value < 1) frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}
const endTyped = computed(() => ENDING.slice(0, Math.ceil(ENDING.length * endT.value)))

watch(() => sc06State.phase, (now, before) => {
  if (now !== 'buried') endT.value = 0
  else if (before === 'digging') {
    typeEnding()
    nextTick(() => ending.value?.focus({ preventScroll: true })) // de knop is weg: de focus gaat naar de slotzin
  } else endT.value = 1
})

function bury() {
  if (!choosing.value || !ready.value || sc06State.blocked) return
  sc06State.phase = 'digging' // sc06.js begint te graven
}

// --- Scrollen vastzetten: tijdens het graven ('dig') en tijdens de automatische overgang na de landing ('auto') ---
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown', 'Home', 'End']
const holds = new Set()

function block(e) {
  if (e.type === 'keydown' && (!SCROLL_KEYS.includes(e.code) || e.ctrlKey || e.metaKey || e.altKey)) return
  if (e.type === 'wheel' && e.ctrlKey) return // inzoomen mag
  if (e.cancelable) e.preventDefault()
}

/** Zet de pagina precies op het einde van de sectie, ook als je er voorbij scrolde. */
function snap() {
  const end = section.value.getBoundingClientRect().bottom + window.scrollY - window.innerHeight
  if (Math.abs(window.scrollY - end) > 1) window.scrollTo({ top: end, behavior: 'instant' })
}

function hold(reason, on) {
  const was = holds.size > 0
  if (on) holds.add(reason)
  else holds.delete(reason)
  const now = holds.size > 0
  if (now === was) return
  document.documentElement.style.overflow = now ? 'hidden' : ''
  document.documentElement.style.touchAction = now ? 'none' : ''
  for (const type of ['wheel', 'touchmove', 'keydown']) {
    if (now) window.addEventListener(type, block, { passive: false })
    else window.removeEventListener(type, block)
  }
}

function lock() {
  if (!section.value) return
  snap()
  hold('dig', true)
}

const unlock = () => hold('dig', false)

watch(digging, (on) => (on ? lock() : unlock()), { flush: 'sync' })

// --- Na de landing in SC 05 meteen door naar het bos, zonder zelf te scrollen ---
const AUTO_TEXT = 0.6 // tot hier: zakken, zwart, het bos komt op en de zin is getypt
const AUTO_END = 0.82 // daarna door tot je kunt wandelen (de zin is dan weer weg)
const AUTO_STEPS = [
  { to: AUTO_TEXT, seconds: 4.5 },
  { to: AUTO_TEXT, seconds: 2 }, // even blijven staan om de zin te lezen
  { to: AUTO_END, seconds: 1.2 },
]
let autoFrame = 0
const easeInOut = (v) => (v < 0.5 ? 2 * v * v : 1 - (-2 * v + 2) ** 2 / 2)

/** Scrollpositie waarop #sc06 op voortgang p staat. */
function scrollAt(p) {
  const el = section.value
  return el.getBoundingClientRect().top + window.scrollY + (el.offsetHeight - window.innerHeight) * p
}

function autoEnter() {
  if (!section.value || sc06State.phase === 'buried') return
  cancelAnimationFrame(autoFrame)
  // Tussen het einde van SC 05 en het begin van SC 06 verandert het beeld niet: daar meteen naartoe springen
  window.scrollTo({ top: scrollAt(0), behavior: 'instant' })
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.scrollTo({ top: scrollAt(AUTO_END), behavior: 'instant' })
    return
  }
  hold('auto', true)
  const targets = AUTO_STEPS.map((s) => ({ y: scrollAt(s.to), ms: s.seconds * 1000 }))
  let from = window.scrollY
  let step = 0
  let start = performance.now()
  const tick = (now) => {
    const { y, ms } = targets[step]
    const k = clamp01((now - start) / ms)
    window.scrollTo({ top: from + (y - from) * easeInOut(k), behavior: 'instant' })
    if (k < 1) return (autoFrame = requestAnimationFrame(tick))
    from = y
    start = now
    if (++step < targets.length) return (autoFrame = requestAnimationFrame(tick))
    hold('auto', false)
  }
  autoFrame = requestAnimationFrame(tick)
}

watch(() => sc05State.phase, (now, before) => {
  if (before === 'falling' && now === 'landed') autoEnter()
})

function onScroll() {
  if (holds.has('dig')) snap()
  progress.value = sectionProgress(section.value)
  active.value = section.value.getBoundingClientRect().top <= 0
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
  onScroll()
  if (digging.value) lock()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onScroll)
  cancelAnimationFrame(frame)
  cancelAnimationFrame(autoFrame)
  if (digging.value) sc06State.phase = 'choosing' // het graven stopt; je begint later opnieuw
  hold('dig', false)
  hold('auto', false)
})
</script>

<template>
  <section id="sc06" ref="section" class="scene" data-scene="SC06">
    <div v-show="active && inForest" class="stage">
      <div v-if="missing" class="notice" role="status">
        <template v-if="sc06State.missing === 'case'">
          <p>Je hebt nog geen dossier. Zonder geheim valt er niets te begraven.</p>
          <a href="#sc00">Maak je dossier</a>
        </template>
        <template v-else>
          <p>Je bent nog niet geland. Kies eerst waar je neerkomt.</p>
          <a href="#sc05">Terug naar de sprong</a>
        </template>
      </div>

      <template v-else>
        <p v-if="ready || buried || digging" class="type coords" aria-label="Coördinaten van je plek">{{ coords }}</p>

        <p v-if="intro.t > 0" class="type sub">
          {{ intro.typed }}<span v-if="!intro.done" class="caret">_</span>
        </p>

        <div v-if="choosing && ready" class="controls">
          <button
            type="button" class="dig" :aria-disabled="sc06State.blocked" :aria-describedby="sc06State.blocked ? 'sc06-blocked' : undefined"
            @click="bury"
          >
            Begraaf hier
          </button>
          <p v-if="sc06State.blocked" id="sc06-blocked" class="type hint">Te dicht bij een boom</p>
          <p v-else class="type hint">Klik of tik op de grond om te lopen · pijltjes of WASD</p>
        </div>

        <p v-if="buried" ref="ending" class="type sub" role="status" tabindex="-1">
          {{ endTyped }}<span v-if="endT < 1" class="caret">_</span>
        </p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.scene {
  height: 400vh;
}

.stage {
  position: sticky;
  top: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 0 16px;
  pointer-events: none; /* klikken gaan door naar het bos; enkel knoppen en links vangen ze */
}

.type {
  margin: 0;
  max-width: 40rem;
  font-family: var(--font-type);
  color: var(--paper);
  text-align: center;
  text-shadow: 0 0 12px #000, 0 0 2px #000;
}

.sub {
  position: absolute;
  bottom: 9vh;
  font-size: clamp(1rem, 2vw, 1.25rem);
  background: rgb(0 0 0 / 0.55);
  padding: 0.35em 0.8em;
}

.sub:focus {
  outline: none;
}

.coords {
  position: absolute;
  top: 4vh;
  font-size: clamp(0.95rem, 2vw, 1.2rem);
  letter-spacing: 0.06em;
  white-space: pre;
  font-variant-numeric: tabular-nums;
}

.controls {
  position: absolute;
  bottom: 5vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9rem;
}

.hint {
  font-size: clamp(0.8rem, 1.4vw, 0.95rem);
}

.dig {
  pointer-events: auto;
  font: inherit;
  font-family: var(--font-type);
  font-size: clamp(1rem, 2vw, 1.2rem);
  color: var(--paper);
  background: rgb(0 0 0 / 0.6);
  border: 1px solid var(--paper);
  padding: 0.6em 1.4em;
  cursor: pointer;
  touch-action: manipulation;
}

.dig:hover,
.dig:focus-visible {
  border-color: var(--red);
  color: #fff;
}

.dig:focus-visible {
  outline: 2px solid var(--red);
  outline-offset: 3px;
}

.dig[aria-disabled='true'] {
  opacity: 0.45;
  cursor: not-allowed;
}

.notice {
  pointer-events: auto;
  max-width: 30rem;
  text-align: center;
  background: rgb(0 0 0 / 0.7);
  border: 1px solid var(--grey);
  padding: 1.2em 1.5em;
}

.notice p {
  margin: 0 0 1em;
}

.notice a {
  color: var(--paper);
  text-decoration-color: var(--red);
  text-underline-offset: 0.2em;
}

.caret {
  color: var(--red);
  animation: blink 0.8s steps(1) infinite;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}
</style>
