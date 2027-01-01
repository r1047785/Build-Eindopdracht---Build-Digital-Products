<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import StoryText from '../components/StoryText.vue'
import { FALL_SECONDS, sc05State } from '../three/sc05.js'

// from/to: wanneer de tekst getypt wordt (zonder: ze staat er al, overgenomen van SC04.vue); until: wanneer ze verdwijnt
const ENDING = { text: 'Je werd nooit gevonden.', until: 0.2, kind: 'sub' }
const QUESTION = { text: 'Waar land jij?', from: 0.6, to: 0.85, kind: 'sub' }

const story = ref(null)

const falling = computed(() => sc05State.phase === 'falling')
const asking = computed(() => sc05State.phase === 'idle' || (falling.value && sc05State.seconds > FALL_SECONDS - 5))
const lines = computed(() => (asking.value ? [ENDING, QUESTION] : [ENDING]))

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
  const end = story.value.$el.getBoundingClientRect().bottom + window.scrollY - window.innerHeight
  if (Math.abs(window.scrollY - end) > 1) window.scrollTo({ top: end, behavior: 'instant' })
}

function lock() {
  if (locked || !story.value) return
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

function onScroll() {
  if (locked) snap()
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
  if (falling.value) lock()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onScroll)
  if (falling.value) sc05State.phase = 'idle' // de val stopt; sc05.js begint later opnieuw
  unlock()
})
</script>

<template>
  <StoryText id="sc05" ref="story" class="scene" :lines="lines" :hold="falling">
    <p v-if="falling" class="type count">{{ sc05State.seconds }}</p>
    <p v-if="falling && asking" class="type hint">Stuur met je muis, pijltjes of vinger</p>
  </StoryText>
</template>

<style scoped>
.scene {
  height: 200vh;
  margin-top: -100vh; /* SC 05 start op exact het scrollpunt waar SC 04 eindigt: geen sprong in beeld of tekst */
}

.type {
  margin: 0;
  max-width: 40rem;
  font-family: var(--font-type);
  color: var(--paper);
  text-align: center;
  text-shadow: 0 0 12px #000, 0 0 2px #000;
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
</style>
