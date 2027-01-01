<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { sc07State, SC07_READY } from '../three/sc07.js'
import { sectionProgress } from '../three/scroll.js'

// De slotzin neemt het eindbeeld van SC06.vue over en wordt bij het opstijgen weer "ontypt"
const OPENING = { text: 'Je geheim ligt begraven. Nu de geheimen van de anderen.', out: [0.03, 0.14] }
const ENDING = 'Alle geheimen zijn opgegraven. Alleen dat van Cooper niet.'
const ENDING_SECONDS = 2.4
const LEVELS = ['IJSKOUD', 'KOUD', 'LAUW', 'WARM', 'HEET']

const section = ref(null)
const cardTitle = ref(null)
const foundText = ref(null)
const ending = ref(null)
const progress = ref(0)
const active = ref(false) // pas tonen als je voorbij het eindbeeld van SC 06 scrolt
const hintCount = ref(1)
const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

const phase = computed(() => sc07State.phase)
const ready = computed(() => progress.value >= SC07_READY)
const digging = computed(() => phase.value === 'digging')
const searching = computed(() => phase.value === 'searching' || digging.value)

const opening = computed(() => {
  if (phase.value === 'missing') return ''
  const [from, to] = OPENING.out
  const t = 1 - clamp01((progress.value - from) / (to - from))
  return OPENING.text.slice(0, Math.ceil(OPENING.text.length * t))
})

// --- Het slotbeeld typt zich ---
const endT = ref(0)
let frame = 0
const endTyped = computed(() => ENDING.slice(0, Math.ceil(ENDING.length * endT.value)))
function typeEnding() {
  const start = performance.now()
  const tick = (now) => {
    endT.value = clamp01((now - start) / 1000 / ENDING_SECONDS)
    if (endT.value < 1) frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}

// Een knop die verdwijnt, geeft de focus door aan wat ervoor in de plaats komt
const focus = (el) => nextTick(() => el.value?.focus({ preventScroll: true }))
watch(phase, (now, before) => {
  cancelAnimationFrame(frame)
  if (now === 'found') focus(foundText)
  if (now === 'searching' && before !== 'digging') {
    hintCount.value = 1
    if (before === 'next' || before === 'found') focus(cardTitle)
  }
  if (now === 'done') {
    typeEnding()
    if (before === 'next' || before === 'found') focus(ending)
  }
}, { immediate: true })

/** Na een muisklik laat de knop de focus los, zodat de pijltjes meteen weer de kaart verschuiven. */
function release(e) {
  if (e.detail) e.currentTarget.blur()
}

function nextHint(e) {
  hintCount.value++
  if (hintCount.value >= sc07State.hints.length) focus(cardTitle) // de knop verdwijnt
  else release(e)
}

function digHere(e) {
  if (phase.value !== 'searching') return
  sc07State.phase = 'digging' // sc07.js graaft
  release(e)
}

/** Terug naar het bos van SC 06, op de plek waar je kunt begraven (of je graf ziet). */
function backToForest() {
  const el = document.getElementById('sc06')
  const top = el.getBoundingClientRect().top + window.scrollY + (el.offsetHeight - window.innerHeight) * 0.9
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top, behavior: calm ? 'instant' : 'smooth' })
}

// SC06.vue laat zijn slotzin staan: verberg ze daar zodra deze sectie ze overneemt, anders zie je ze dubbel
function hideSc06(hide) {
  const el = document.getElementById('sc06')
  if (el) el.style.visibility = hide ? 'hidden' : ''
}

function onScroll() {
  progress.value = sectionProgress(section.value)
  active.value = section.value.getBoundingClientRect().top < -2 // zelfde grens als in scene.js
  hideSc06(active.value)
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
  onScroll()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onScroll)
  cancelAnimationFrame(frame)
  hideSc06(false)
})
</script>

<template>
  <section id="sc07" ref="section" class="scene" data-scene="SC07">
    <div v-show="active" class="stage">
      <div v-if="phase === 'missing'" class="notice" role="status">
        <p>Je hebt nog niets begraven. Pas daarna kun je de geheimen van anderen zoeken.</p>
        <a href="#sc06" @click.prevent="backToForest">Begraaf eerst je geheim</a>
      </div>

      <p v-else-if="opening" class="type sub">{{ opening }}</p>

      <template v-else-if="ready">
        <div v-if="phase === 'failed'" class="notice" role="alert">
          <p>De zaken konden niet geladen worden.</p>
          <button type="button" class="btn" @click="sc07State.phase = 'loading'">Probeer opnieuw</button>
        </div>

        <template v-if="searching">
          <div class="pan" data-pan role="group" tabindex="0" aria-label="Kaart. Verschuif ze met de pijltjes of WASD."></div>

          <div class="card">
            <h2 ref="cardTitle" tabindex="-1">Zaak {{ sc07State.number }} van {{ sc07State.total }}</h2>
            <ol aria-live="polite">
              <li v-for="hint in sc07State.hints.slice(0, hintCount)" :key="hint">{{ hint }}</li>
            </ol>
            <button v-if="hintCount < sc07State.hints.length" type="button" class="link" @click="nextHint">Volgende hint</button>
          </div>

          <div class="controls">
            <p class="type message" role="status">
              <template v-if="sc07State.missed">Hier ligt niets.</template>
              <template v-else-if="sc07State.error === 'dig'">Het graven is mislukt. Probeer het opnieuw.</template>
            </p>
            <div class="meter">
              <span v-for="(name, i) in LEVELS" :key="name" :class="{ on: i <= sc07State.level }" aria-hidden="true"></span>
            </div>
            <p class="type level" :class="{ hot: sc07State.level >= 3 }" role="status">{{ LEVELS[sc07State.level] }}</p>
            <button type="button" class="btn" :aria-disabled="digging" @click="digHere">
              {{ digging ? 'Graven…' : sc07State.error === 'dig' ? 'Graaf opnieuw' : 'Graaf hier' }}
            </button>
            <p class="type hint">Versleep de kaart · pijltjes of WASD</p>
          </div>
        </template>

        <template v-if="phase === 'found' && sc07State.dossier">
          <!-- Het papier zelf is 3D; dit is dezelfde inhoud voor schermlezers -->
          <p ref="foundText" class="sr-only" tabindex="-1">
            Gevonden! {{ sc07State.dossier.name }}, {{ sc07State.dossier.age }} jaar. Geheim: {{ sc07State.dossier.secret }}
          </p>
          <div class="controls">
            <button type="button" class="btn" @click="sc07State.phase = 'next'">
              {{ sc07State.last ? 'Sluit de laatste zaak' : 'Volgende zaak' }}
            </button>
          </div>
        </template>

        <p v-if="phase === 'done'" ref="ending" class="type sub" tabindex="-1" :aria-label="ENDING">
          {{ endTyped }}<span v-if="endT < 1" class="caret">_</span>
        </p>

        <button type="button" class="link back" @click="backToForest">Terug naar je geheim</button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.scene {
  height: 400vh;
  margin-top: -100vh; /* SC 07 start op exact het scrollpunt waar SC 06 eindigt: geen sprong in beeld of tekst */
}

.stage {
  position: sticky;
  top: 0;
  height: 100vh;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 0 16px;
  pointer-events: none;
}

.pan {
  position: absolute;
  inset: 0;
  pointer-events: auto;
  touch-action: none; /* slepen verschuift de kaart, het scrolt niet; terug kan met de knop */
  user-select: none;
  cursor: grab;
}

.pan:active {
  cursor: grabbing;
}

.pan:focus-visible {
  outline: 2px solid var(--red);
  outline-offset: -4px;
}

.type {
  margin: 0;
  max-width: 40rem;
  font-family: var(--font-type);
  color: var(--paper);
  text-align: center;
  text-wrap: balance;
  text-shadow: 0 0 12px #000, 0 0 2px #000;
}

.sub {
  position: absolute;
  bottom: 9vh;
  font-size: clamp(1rem, 2vw, 1.25rem);
  background: rgb(0 0 0 / 0.55);
  padding: 0.35em 0.8em;
}

.sub:focus,
.card h2:focus {
  outline: none;
}

.card {
  position: absolute;
  top: 4vh;
  left: 16px;
  width: min(19rem, calc(100% - 32px));
  box-sizing: border-box;
  padding: 0.9em 1.1em;
  font-family: var(--font-type);
  font-size: clamp(0.85rem, 1.4vw, 1rem);
  color: #141414;
  background: var(--paper);
  pointer-events: auto;
}

.card h2 {
  margin: 0 0 0.5em;
  font: inherit;
  font-size: 1.15em;
  color: var(--red);
}

.card ol {
  margin: 0;
  padding-left: 1.4em;
}

.card li + li {
  margin-top: 0.4em;
}

.controls {
  position: absolute;
  bottom: 4vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
}

.message {
  min-height: 1.3em;
}

.meter {
  display: flex;
  gap: 4px;
}

.meter span {
  width: 2rem;
  height: 5px;
  background: rgb(232 228 218 / 0.25);
}

.meter .on {
  background: var(--red);
}

.level {
  letter-spacing: 0.12em;
}

.level.hot {
  color: #ff5a5f;
}

.hint {
  font-size: clamp(0.8rem, 1.4vw, 0.95rem);
}

.btn {
  pointer-events: auto;
  font-family: var(--font-type);
  font-size: clamp(1rem, 2vw, 1.2rem);
  color: var(--paper);
  background: rgb(0 0 0 / 0.75);
  border: 1px solid var(--paper);
  padding: 0.6em 1.4em;
  cursor: pointer;
  touch-action: manipulation;
}

.btn:hover,
.btn:focus-visible {
  border-color: var(--red);
  color: #fff;
}

.btn[aria-disabled='true'] {
  opacity: 0.6;
  cursor: progress;
}

.link {
  pointer-events: auto;
  font: inherit;
  font-family: var(--font-type);
  color: inherit;
  background: none;
  border: 0;
  padding: 0.6em 0;
  text-decoration: underline;
  text-decoration-color: var(--red);
  text-underline-offset: 0.2em;
  cursor: pointer;
  touch-action: manipulation;
}

.btn:focus-visible,
.link:focus-visible {
  outline: 2px solid var(--red);
  outline-offset: 3px;
}

.back {
  position: absolute;
  top: 4vh;
  right: 16px;
  color: var(--paper);
  background: rgb(0 0 0 / 0.75);
  padding: 0.5em 0.8em;
}

@media (max-width: 640px) {
  .card {
    top: calc(2vh + 2.6rem); /* onder de terugknop */
  }

  .back {
    top: 1vh;
  }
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

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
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
