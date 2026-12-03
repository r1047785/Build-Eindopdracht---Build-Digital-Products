<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { sectionProgress } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt; out: wanneer ze weer "ontypt" wordt; until: wanneer ze verdwijnt.
// De slotzin van 3C neemt het eindbeeld van SC03C.vue over (al getypt bij p = 0) en verdwijnt als de motoren aanslaan.
const LINES = [
  { text: 'Jij blijft zitten. Met Mucklow en de piloten.', from: -1, to: 0, out: [0.02, 0.06], kind: 'sub' },
  { text: '19:40. Het toestel stijgt weer op. Richting Mexico.', from: 0.1, to: 0.18, until: 0.3, kind: 'sub' },
  { text: 'Laag en langzaam. Het landingsgestel blijft uit.', from: 0.36, to: 0.44, until: 0.52, kind: 'sub' },
  { text: 'Tina Mucklow gaat naar de cockpit. De deur gaat dicht.', from: 0.58, to: 0.66, until: 0.8, kind: 'sub' },
  { text: 'De cabine is leeg. Achterin brandt een rood lampje.', from: 0.88, to: 0.95, kind: 'sub' },
]

const section = ref(null)
const progress = ref(0)
const active = ref(false) // pas tonen als #sc03d de bovenkant raakt; daarvoor staat de tekst nog in SC03C.vue
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

const shown = computed(() =>
  LINES.map((l) => {
    const p = progress.value
    let t = clamp01((p - l.from) / (l.to - l.from))
    if (l.out) t = Math.min(t, 1 - clamp01((p - l.out[0]) / (l.out[1] - l.out[0])))
    return { ...l, t, typed: l.text.slice(0, Math.ceil(l.text.length * t)), done: t >= 1 }
  }).filter((l) => l.t > 0 && progress.value < (l.until ?? Infinity)),
)

// Klok: neemt "3C · 19:40" over en loopt mee van het opstijgen (19:40) tot de lege cabine (20:05)
const clock = computed(() => {
  const p = progress.value
  if (p < 0.06) return '3C · 19:40'
  const minutes = Math.round(19 * 60 + 40 + 25 * clamp01((p - 0.06) / 0.88))
  return `3D · ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
})

function onScroll() {
  progress.value = sectionProgress(section.value)
  active.value = section.value.getBoundingClientRect().top <= 0
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})

onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
</script>

<template>
  <section id="sc03d" ref="section" class="scene" data-scene="SC03D">
    <div v-show="active" class="stage">
      <p class="type clock">{{ clock }}</p>
      <p v-for="l in shown" :key="l.text" :class="['type', l.kind]">
        {{ l.typed }}<span v-if="!l.done" class="caret">_</span>
      </p>
    </div>
  </section>
</template>

<style scoped>
.scene {
  height: 400vh;
  margin-top: -100vh; /* 3D start op exact het scrollpunt waar 3C eindigt: geen sprong in beeld of tekst */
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

.clock {
  position: absolute;
  top: 4vh;
  right: clamp(16px, 4vw, 64px);
  font-size: clamp(0.9rem, 1.6vw, 1.1rem);
  letter-spacing: 0.1em;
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
