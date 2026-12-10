<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { FALL_SECONDS, sc05State } from '../three/sc05.js'
import { sectionProgress } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt; out: wanneer ze weer "ontypt" wordt.
// De slotzin neemt het eindbeeld van SC04.vue over (al getypt bij p = 0).
const ENDING = { text: 'Je werd nooit gevonden.', from: -1, to: 0, out: [0.05, 0.3], kind: 'sub' }
const QUESTION = { text: 'Waar land jij?', from: 0.6, to: 0.85, kind: 'sub' }

const section = ref(null)
const progress = ref(0)
const active = ref(false) // pas tonen als #sc05 de bovenkant raakt; daarvoor staat de tekst nog in SC04.vue
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

const falling = computed(() => sc05State.phase === 'falling')
const asking = computed(() => sc05State.phase === 'idle' || (falling.value && sc05State.seconds > FALL_SECONDS - 5))

const shown = computed(() =>
  (asking.value ? [ENDING, QUESTION] : [ENDING]).map((l) => {
    const p = falling.value ? 1 : progress.value
    let t = clamp01((p - l.from) / (l.to - l.from))
    if (l.out) t = Math.min(t, 1 - clamp01((p - l.out[0]) / (l.out[1] - l.out[0])))
    return { ...l, t, typed: l.text.slice(0, Math.ceil(l.text.length * t)), done: t >= 1 }
  }).filter((l) => l.t > 0),
)

// --- Scrollen vastzetten tijdens de val ---
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown', 'Home', 'End']
let locked = false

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

function lock() {
  if (locked || !section.value) return
  locked = true
  snap()
  document.documentElement.style.overflow = 'hidden'
  document.documentElement.style.touchAction = 'none'
  for (const type of ['wheel', 'touchmove', 'keydown']) window.addEventListener(type, block, { passive: false })
}

function unlock() {
  if (!locked) return
  locked = false
  document.documentElement.style.overflow = ''
  document.documentElement.style.touchAction = ''
  for (const type of ['wheel', 'touchmove', 'keydown']) window.removeEventListener(type, block)
}

watch(falling, (on) => (on ? lock() : unlock()), { flush: 'sync' })

// SC04.vue laat de slotzin staan: verberg ze daar zodra deze sectie ze overneemt, anders zie je ze dubbel
function hideSc04(hide) {
  const el = document.getElementById('sc04')
  if (el) el.style.visibility = hide ? 'hidden' : ''
}

function onScroll() {
  if (locked) snap()
  progress.value = sectionProgress(section.value)
  active.value = section.value.getBoundingClientRect().top <= 0
  hideSc04(active.value)
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
  onScroll()
  if (falling.value) lock()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onScroll)
  if (falling.value) sc05State.phase = 'idle' // de val stopt; sc05.js begint later opnieuw
  unlock()
  hideSc04(false)
})
</script>

<template>
  <section id="sc05" ref="section" class="scene" data-scene="SC05">
    <div v-show="active" class="stage">
      <p v-if="falling" class="type count">{{ sc05State.seconds }}</p>
      <p v-for="l in shown" :key="l.text" :class="['type', l.kind]">
        {{ l.typed }}<span v-if="!l.done" class="caret">_</span>
      </p>
      <p v-if="falling && asking" class="type hint">Stuur met je muis, pijltjes of vinger</p>
    </div>
  </section>
</template>

<style scoped>
.scene {
  height: 200vh;
  margin-top: -100vh; /* SC 05 start op exact het scrollpunt waar SC 04 eindigt: geen sprong in beeld of tekst */
}

.stage {
  position: sticky;
  top: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 1.5rem;
  padding: 0 16px;
  pointer-events: none;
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

.hint {
  position: absolute;
  bottom: 4.5vh;
  font-size: clamp(0.8rem, 1.4vw, 0.95rem);
}

.count {
  position: absolute;
  top: 4vh;
  font-size: clamp(2rem, 5vw, 3.25rem);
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
