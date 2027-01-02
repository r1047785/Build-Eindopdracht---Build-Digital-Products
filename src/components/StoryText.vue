<script>
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

/**
 * Maakt een functie die zegt wat er van een zin te zien is op voortgang p: { typed, done }, of null als ze weg is.
 * from/to: wanneer de zin getypt wordt (zonder: ze staat er al bij p = 0). until: wanneer ze verdwijnt (zonder: ze blijft).
 * Terugscrollen "ontypt" niet: wat er staat blijft staan, tot de hele zin met een fade verdwijnt.
 */
export function createTyper() {
  const reached = new Map() // per zin: hoe ver ze al getypt was
  return ({ text, id = text, from = -1, to = 0, until = Infinity }, p) => {
    if (p < from || p >= until) {
      reached.delete(id)
      return null
    }
    const t = Math.max(reached.get(id) ?? 0, clamp01((p - from) / (to - from)))
    reached.set(id, t)
    return { typed: text.slice(0, Math.ceil(text.length * t)), done: t >= 1 }
  }
}
</script>

<script setup>
// Eén scrollsectie met verhaalteksten (SC01 t/m SC05). De teksten staan vast op het scherm en schuiven nooit mee.
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { sectionProgress } from '../three/scroll.js'

const props = defineProps({
  id: { type: String, required: true },
  lines: { type: Array, required: true }, // { text, from, to, until, kind: 'title' | 'sub' | 'demand' | 'demand label' }
  clock: { type: Function, default: null }, // voortgang → { time, from, to, until }
  next: { type: String, default: '' }, // id van de sectie die het eindbeeld overneemt
  hold: Boolean, // de pagina staat vast op het einde van deze sectie (de val in SC05)
})

const section = ref(null)
const progress = ref(0)
const active = ref(false)

const isKind = (kind) => (l) => l.kind.startsWith(kind)
const type = createTyper()
const shown = shallowRef({ titles: [], sub: null, demands: [], clock: null })

watch([progress, () => props.lines, () => props.hold], () => {
  const p = props.hold ? 1 : progress.value
  const lines = props.lines.map((l) => ({ ...l, ...type(l, p) })).filter((l) => l.typed)
  const c = props.clock?.(p)
  shown.value = {
    titles: lines.filter(isKind('title')),
    sub: lines.findLast(isKind('sub')) ?? null,
    demands: lines.filter(isKind('demand')),
    clock: c ? type({ ...c, id: 'clock', text: c.time }, p) : null,
  }
}, { immediate: true })

/** Precies één sectie tegelijk toont tekst: zo wisselt een doorlopende zin zonder knipperen en staat ze nooit dubbel. */
function onScroll() {
  const rect = section.value.getBoundingClientRect()
  const taken = props.next && document.getElementById(props.next)?.getBoundingClientRect().top <= 0
  progress.value = sectionProgress(section.value)
  active.value = rect.top <= 0 && rect.bottom > window.innerHeight / 2 && !taken
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
  onScroll()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onScroll)
})
</script>

<template>
  <section :id="id" ref="section" :data-scene="id.toUpperCase()">
    <div v-if="active || hold" class="stage">
      <Transition name="text">
        <p v-if="shown.clock" class="type clock">{{ shown.clock.typed }}</p>
      </Transition>

      <Transition name="text">
        <div v-if="shown.titles.length" class="titles">
          <TransitionGroup name="text">
            <p v-for="l in shown.titles" :key="l.text" class="type title">
              {{ l.typed }}<span v-if="!l.done" class="caret">_</span>
            </p>
          </TransitionGroup>
        </div>
      </Transition>

      <!-- out-in: de volgende zin begint pas als de vorige weg is, want ze staan op dezelfde plaats -->
      <Transition name="text" mode="out-in">
        <p v-if="shown.sub" :key="shown.sub.text" class="type sub">
          {{ shown.sub.typed }}<span v-if="!shown.sub.done" class="caret">_</span>
        </p>
      </Transition>

      <Transition name="text">
        <div v-if="shown.demands.length" class="demands">
          <TransitionGroup name="text">
            <p v-for="l in shown.demands" :key="l.text" :class="['type', l.kind]">
              {{ l.typed }}<span v-if="!l.done" class="caret">_</span>
            </p>
          </TransitionGroup>
        </div>
      </Transition>

      <slot />
    </div>
  </section>
</template>

<style scoped>
.stage {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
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

.titles {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5rem;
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
