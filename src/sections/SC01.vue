<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { sectionProgress } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt; until: wanneer ze weer verdwijnt
const LINES = [
  { text: 'Portland International Airport — woensdag 24 november 1971, de dag voor Thanksgiving.', from: 0.02, to: 0.1, until: 0.2, kind: 'title' },
  { text: 'Jij bent een rustige man in een donker pak.', from: 0.11, to: 0.16, until: 0.2, kind: 'title' },
  { text: 'Een enkele reis naar Seattle. $18.52, cash.', from: 0.28, to: 0.38, until: 0.45, kind: 'sub' },
  { text: 'Flight 305 vertrekt om 14:50.', from: 0.86, to: 0.93, until: Infinity, kind: 'sub' },
]

const section = ref(null)
const progress = ref(0)

const shown = computed(() =>
  LINES.filter((l) => progress.value >= l.from && progress.value < l.until).map((l) => {
    const t = Math.min(1, (progress.value - l.from) / (l.to - l.from))
    return { ...l, typed: l.text.slice(0, Math.ceil(l.text.length * t)), done: t >= 1 }
  }),
)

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
  <section id="sc01" ref="section" class="scene" data-scene="SC01">
    <div class="stage">
      <p v-for="l in shown" :key="l.text" :class="['type', l.kind]">
        {{ l.typed }}<span v-if="!l.done" class="caret">_</span>
      </p>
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
