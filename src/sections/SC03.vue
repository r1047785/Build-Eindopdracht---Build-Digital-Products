<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { sectionProgress } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt; out: wanneer ze weer "ontypt" wordt; until: wanneer ze verdwijnt.
// De eisen nemen het eindbeeld van SC02.vue over (al getypt bij p = 0) en verdwijnen als het rode licht wegzakt.
const LINES = [
  { text: 'JOUW EISEN', from: -1, to: 0, out: [0.2, 0.27], kind: 'demand label' },
  { text: '$200.000 in Amerikaanse bankbiljetten.', from: -1, to: 0, out: [0.2, 0.27], kind: 'demand' },
  { text: 'Vier parachutes.', from: -1, to: 0, out: [0.2, 0.27], kind: 'demand' },
  { text: 'Een tankwagen klaar in Seattle.', from: -1, to: 0, out: [0.2, 0.27], kind: 'demand' },
  {
    text: '"Ladies and gentlemen, this is your captain… een klein technisch probleem. We blijven even rondcirkelen boven Seattle."',
    from: 0.3, to: 0.42, until: 0.5, kind: 'sub',
  },
  { text: 'De passagiers weten van niets. Alleen jij weet het.', from: 0.62, to: 0.72, until: 1, kind: 'sub' }, // bij 1 neemt SC03B.vue over
]

const section = ref(null)
const progress = ref(0)
const active = ref(false) // pas tonen als #sc03 de bovenkant raakt; daarvoor staat de tekst nog in SC02.vue
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

const shown = computed(() =>
  LINES.map((l) => {
    const p = progress.value
    let t = clamp01((p - l.from) / (l.to - l.from))
    if (l.out) t = Math.min(t, 1 - clamp01((p - l.out[0]) / (l.out[1] - l.out[0])))
    return { ...l, t, typed: l.text.slice(0, Math.ceil(l.text.length * t)), done: t >= 1 }
  }).filter((l) => l.t > 0 && progress.value < (l.until ?? Infinity)),
)
const story = computed(() => shown.value.filter((l) => !l.kind.startsWith('demand')))
const demands = computed(() => shown.value.filter((l) => l.kind.startsWith('demand')))

// Getypte klok: 15:15 tot het raampje, daarna loopt ze mee tot 17:30
const clock = computed(() => {
  const p = progress.value
  const minutes = Math.round(15 * 60 + 15 + 135 * clamp01((p - 0.45) / 0.55))
  const text = `3A · ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  if (p >= 1) return '' // bij 1 neemt SC03B.vue de klok over
  return text.slice(0, Math.ceil(text.length * clamp01(p / 0.04)))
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
  <section id="sc03" ref="section" class="scene" data-scene="SC03">
    <div v-show="active" class="stage">
      <p v-if="clock" class="type clock">{{ clock }}</p>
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
  height: 400vh;
  margin-top: -100vh; /* 3A start op exact het scrollpunt waar SC 02 eindigt: geen sprong in beeld of tekst */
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
