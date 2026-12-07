<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { sectionProgress } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt; out: wanneer ze weer "ontypt" wordt; until: wanneer ze verdwijnt.
// De slotzin van 3B neemt het eindbeeld van SC03B.vue over (al getypt bij p = 0) en verdwijnt als je opkijkt.
const LINES = [
  { text: '$200.000. Vier parachutes.', from: -1, to: 0, out: [0.03, 0.08], kind: 'sub' },
  { text: 'Je laat de passagiers gaan. Alle 36.', from: 0.12, to: 0.2, until: 0.3, kind: 'sub' },
  { text: 'Niemand kijkt om naar 18C.', from: 0.33, to: 0.4, until: 0.5, kind: 'sub' },
  { text: 'Buiten: regen. Een tankwagen bij de vleugel.', from: 0.64, to: 0.72, until: 0.82, kind: 'sub' },
  { text: 'Jij blijft zitten. Met Mucklow en de piloten.', from: 0.86, to: 0.94, until: 1, kind: 'sub' }, // bij 1 neemt SC03D.vue over
]

const section = ref(null)
const progress = ref(0)
const active = ref(false) // pas tonen als #sc03c de bovenkant raakt; daarvoor staat de tekst nog in SC03B.vue
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

const shown = computed(() =>
  LINES.map((l) => {
    const p = progress.value
    let t = clamp01((p - l.from) / (l.to - l.from))
    if (l.out) t = Math.min(t, 1 - clamp01((p - l.out[0]) / (l.out[1] - l.out[0])))
    return { ...l, t, typed: l.text.slice(0, Math.ceil(l.text.length * t)), done: t >= 1 }
  }).filter((l) => l.t > 0 && progress.value < (l.until ?? Infinity)),
)

// Klok: neemt "3B · 17:39" over en loopt tijdens het tanken van 18:00 naar 19:40
const clock = computed(() => {
  const p = progress.value
  if (p >= 1) return '' // bij 1 neemt SC03D.vue de klok over
  if (p < 0.04) return '3B · 17:39'
  const minutes = Math.round(18 * 60 + 100 * clamp01((p - 0.04) / 0.92))
  return `3C · ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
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
  <section id="sc03c" ref="section" class="scene" data-scene="SC03C">
    <div v-show="active" class="stage">
      <p v-if="clock" class="type clock">{{ clock }}</p>
      <p v-for="l in shown" :key="l.text" :class="['type', l.kind]">
        {{ l.typed }}<span v-if="!l.done" class="caret">_</span>
      </p>
    </div>
  </section>
</template>

<style scoped>
.scene {
  height: 400vh;
  margin-top: -100vh; /* 3C start op exact het scrollpunt waar 3B eindigt: geen sprong in beeld of tekst */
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
