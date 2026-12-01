<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { sectionProgress } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt; until: wanneer ze weer verdwijnt
const LINES = [
  { text: 'Flight 305, kort na het opstijgen.', from: 0.1, to: 0.15, until: 0.22, kind: 'title' },
  { text: 'Stoel 18C, aan het gangpad.', from: 0.16, to: 0.2, until: 0.24, kind: 'title' },
  { text: 'Je geeft stewardess Florence Schaffner een briefje.', from: 0.3, to: 0.37, until: 0.43, kind: 'sub' },
  { text: 'Ze stopt het ongelezen weg.', from: 0.44, to: 0.48, until: 0.52, kind: 'sub' },
  { text: '"Miss, you\'d better look at that note. I have a bomb."', from: 0.52, to: 0.6, until: 0.65, kind: 'sub' },
  { text: 'Je opent de koffer. Draden. Rode staven.', from: 0.66, to: 0.72, until: 0.77, kind: 'sub' },
  { text: 'JOUW EISEN', from: 0.77, to: 0.79, until: Infinity, kind: 'demand label' },
  { text: '$200.000 in Amerikaanse bankbiljetten.', from: 0.79, to: 0.84, until: Infinity, kind: 'demand' },
  { text: 'Vier parachutes.', from: 0.85, to: 0.88, until: Infinity, kind: 'demand' },
  { text: 'Een tankwagen klaar in Seattle.', from: 0.89, to: 0.94, until: Infinity, kind: 'demand' },
]

const section = ref(null)
const progress = ref(0)

const shown = computed(() =>
  LINES.filter((l) => progress.value >= l.from && progress.value < l.until).map((l) => {
    const t = Math.min(1, (progress.value - l.from) / (l.to - l.from))
    return { ...l, typed: l.text.slice(0, Math.ceil(l.text.length * t)), done: t >= 1 }
  }),
)
const story = computed(() => shown.value.filter((l) => !l.kind.startsWith('demand')))
const demands = computed(() => shown.value.filter((l) => l.kind.startsWith('demand')))

function onScroll() {
  progress.value = sectionProgress(section.value)
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})

onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
</script>

<template>
  <section id="sc02" ref="section" class="scene" data-scene="SC02">
    <div class="stage">
      <p v-for="l in story" :key="l.text" :class="['type', l.kind]">
        {{ l.typed }}<span v-if="!l.done" class="caret">_</span>
      </p>
      <div v-if="demands.length" class="demands">
        <p v-for="l in demands" :key="l.text" :class="['type', l.kind]">
          {{ l.typed }}<span v-if="!l.done" class="caret">_</span>
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.scene {
  height: 500vh;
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

.title {
  font-size: clamp(1.1rem, 2.4vw, 1.6rem);
  line-height: 1.5;
}

.sub {
  position: absolute;
  bottom: 9vh;
  font-size: clamp(1rem, 2vw, 1.25rem);
  background: rgb(0 0 0 / 0.55);
  padding: 0.35em 0.8em;
}

.demands {
  position: absolute;
  top: 10vh;
  left: clamp(16px, 6vw, 96px);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  background: rgb(0 0 0 / 0.55);
  padding: 0.9em 1.2em;
}

.demand {
  text-align: left;
  font-size: clamp(1rem, 2vw, 1.25rem);
}

.label {
  color: var(--red);
  font-size: 0.85rem;
  letter-spacing: 0.2em;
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
