<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { AVATARS, drawAvatar } from '../data/avatars.js'
import { getCase, LIMITS, saveCase, shrinkPhoto, validateCase } from '../data/case.js'
import { sc00State } from '../three/sc00.js'

const draft = sc00State.draft
const errors = ref({})
const form = ref(null)
const hasCase = ref(!!getCase())
const hint = ref(false) // "Scroll om te beginnen", na het instappen
const open = computed(() => sc00State.phase === 'open')

const vAvatar = { mounted: (el, { value }) => drawAvatar(el.getContext('2d'), value, el.width) }

function pickAvatar(i) {
  draft.avatar = i
  draft.photo = null
  delete errors.value.photo
}

async function pickPhoto(e) {
  const file = e.target.files[0]
  e.target.value = '' // dezelfde foto opnieuw kiezen moet ook werken
  if (!file) return
  try {
    draft.photo = await shrinkPhoto(file)
    delete errors.value.photo
  } catch (err) {
    errors.value.photo = err.message
  }
}

async function board() {
  if (!open.value) return
  errors.value = validateCase(draft)
  if (Object.keys(errors.value).length) {
    await nextTick()
    form.value.querySelector('[aria-invalid="true"]')?.focus()
    return
  }
  saveCase(draft)
  document.activeElement?.blur() // toetsenbord van een gsm dicht
  sc00State.phase = 'closing'
}

// --- Scrollen: vast zolang er geen dossier is, en terwijl de map dichtgaat ---
// Enkel overflow, geen toetsen blokkeren: spatie en pijltjes moeten werken in de tekstvelden.
const root = document.documentElement
const locked = computed(() => !hasCase.value || sc00State.phase === 'closing')
const setLock = (on) => (root.style.overflow = on ? 'hidden' : '')
watch(locked, setLock)

const sc01Top = () => document.getElementById('sc01').getBoundingClientRect().top

watch(() => sc00State.phase, async (phase) => {
  if (phase !== 'boarded') return
  hasCase.value = true
  history.scrollRestoration = 'auto'
  await nextTick()
  window.scrollTo({ top: sc01Top() + window.scrollY, behavior: 'instant' })
  hint.value = true
})

// Een veld dat focus krijgt, kan de pagina toch verschuiven. Terug naar boven, maar niet tijdens het typen:
// op een gsm schuift de pagina dan mee om het veld boven het toetsenbord te houden.
function stayOnTop() {
  if (!hasCase.value && window.scrollY && !form.value.contains(document.activeElement)) window.scrollTo(0, 0)
}

function onScroll() {
  stayOnTop()
  if (hint.value && Math.abs(sc01Top()) > 8) hint.value = false
}

onMounted(() => {
  if (!hasCase.value) {
    history.scrollRestoration = 'manual' // zonder dossier begin je altijd bovenaan
    window.scrollTo(0, 0)
  }
  setLock(locked.value)
  window.addEventListener('scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  setLock(false)
})
</script>

<template>
  <section id="sc00" class="scene" data-scene="SC00">
    <form ref="form" class="panel" :class="{ gone: !open }" :inert="!open" novalidate @submit.prevent="board" @focusout="nextTick(stayOnTop)">
      <h1>Voor je verdwijnt, open je een dossier.</h1>

      <div class="row">
        <div class="field grow">
          <label for="case-name">Naam of bijnaam</label>
          <input
            id="case-name" v-model="draft.name" type="text" autocomplete="off" :maxlength="LIMITS.nameMax"
            :aria-invalid="!!errors.name" aria-describedby="case-name-error" @input="delete errors.name"
          />
        </div>
        <div class="field age">
          <label for="case-age">Leeftijd</label>
          <input
            id="case-age" v-model="draft.age" type="text" inputmode="numeric" autocomplete="off" maxlength="3"
            :aria-invalid="!!errors.age" aria-describedby="case-age-error" @input="delete errors.age"
          />
        </div>
      </div>
      <p id="case-name-error" class="error" role="alert">{{ errors.name }}</p>
      <p id="case-age-error" class="error" role="alert">{{ errors.age }}</p>

      <fieldset>
        <legend>Foto of avatar</legend>
        <div class="faces">
          <label class="face upload" :class="{ on: draft.photo }" title="Eigen foto">
            <input
              type="file" accept="image/jpeg,image/png,image/webp" aria-label="Eigen foto uploaden"
              :aria-invalid="!!errors.photo" aria-describedby="case-photo-error" @change="pickPhoto"
            />
            <img v-if="draft.photo" :src="draft.photo" alt="Jouw foto" />
            <span v-else aria-hidden="true">+ foto</span>
          </label>
          <label v-for="(a, i) in AVATARS" :key="a.label" class="face" :title="a.label">
            <input
              type="radio" name="avatar" :value="i" :aria-label="`Avatar: ${a.label}`"
              :checked="!draft.photo && draft.avatar === i" @change="pickAvatar(i)"
            />
            <canvas v-avatar="i" width="96" height="96"></canvas>
          </label>
        </div>
      </fieldset>
      <p id="case-photo-error" class="error" role="alert">{{ errors.photo }}</p>

      <div class="field">
        <label for="case-secret">Welk geheim heb je nog nooit verteld?</label>
        <textarea
          id="case-secret" v-model="draft.secret" rows="3" :maxlength="LIMITS.secretMax"
          :aria-invalid="!!errors.secret" aria-describedby="case-secret-error case-note" @input="delete errors.secret"
        ></textarea>
        <span class="counter">{{ draft.secret.length }} / {{ LIMITS.secretMax }}</span>
      </div>
      <p id="case-secret-error" class="error" role="alert">{{ errors.secret }}</p>

      <p id="case-note" class="note">
        Andere bezoekers kunnen je geheim later vinden. Gebruik gerust een bijnaam en noem geen andere mensen.
      </p>
      <button type="submit">Instappen</button>
      <p v-if="hasCase" class="note">Je dossier staat klaar. Pas het aan, of scroll verder.</p>
    </form>
    <p v-if="hint" class="hint">Scroll om te beginnen</p>
  </section>
</template>

<style scoped>
.scene {
  position: relative;
  height: 100vh;
}

.panel {
  position: absolute;
  top: 50%;
  right: clamp(16px, 5vw, 88px);
  transform: translateY(-50%);
  width: min(420px, 39vw);
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  scrollbar-width: none;
  padding: 1.5rem;
  background: rgb(8 8 9 / 0.78);
  border: 1px solid var(--grey);
  transition: opacity 0.4s;
}

.gone {
  opacity: 0;
}

h1 {
  margin: 0 0 1.25rem;
  font-size: clamp(1.15rem, 2vw, 1.5rem);
  font-weight: 400;
  line-height: 1.35;
}

.row {
  display: flex;
  gap: 1rem;
}

.grow {
  flex: 1;
  min-width: 0;
}

.age {
  width: 6rem;
}

label,
legend {
  display: block;
  margin-bottom: 0.4rem;
  padding: 0;
  font-size: 0.9rem;
}

input[type='text'],
textarea {
  width: 100%;
  padding: 0.6rem 0.7rem;
  font: inherit;
  font-size: 1rem; /* kleiner dan 16px laat een iPhone inzoomen */
  color: #141414;
  background: var(--paper);
  border: 2px solid transparent;
  border-radius: 0;
}

textarea {
  display: block;
  resize: none;
}

[aria-invalid='true'] {
  border-color: var(--red) !important;
}

input:focus-visible,
textarea:focus-visible,
button:focus-visible,
.face:has(:focus-visible) {
  outline: 2px solid var(--paper);
  outline-offset: 2px;
}

.counter {
  display: block;
  margin-top: 0.3rem;
  text-align: right;
  font-size: 0.8rem;
  color: #a5a29a;
}

fieldset {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.faces {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
}

.face {
  position: relative;
  margin: 0;
  aspect-ratio: 1;
  border: 2px solid var(--grey);
  cursor: pointer;
}

.face:has(:checked),
.face.on {
  border-color: var(--red);
}

.face input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.face input[type='file'] {
  width: 100%;
}

.face canvas,
.face img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: grayscale(1);
}

.upload {
  display: grid;
  place-items: center;
  overflow: hidden;
  font-size: 0.7rem;
  text-align: center;
}

.error {
  margin: 0.35rem 0 0.7rem;
  font-size: 0.85rem;
  color: #ff8d8d; /* lichter dan --red: leesbaar op zwart */
}

.error:empty {
  margin: 0 0 0.9rem;
}

.error:empty + .error:empty {
  margin: 0;
}

.note {
  margin: 0 0 1rem;
  font-size: 0.85rem;
  line-height: 1.45;
  color: #a5a29a;
}

button {
  width: 100%;
  padding: 0.8rem;
  font: inherit;
  font-size: 1.1rem;
  color: #fff;
  background: var(--red);
  border: 0;
  cursor: pointer;
}

button:hover {
  background: #cb1b23;
}

button + .note {
  margin: 0.8rem 0 0;
}

.hint {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 9vh;
  margin: 0;
  text-align: center;
  font-size: clamp(1rem, 2vw, 1.25rem);
  pointer-events: none;
  animation: appear 1s 1.2s both;
}

@keyframes appear {
  from {
    opacity: 0;
  }
}

/* Smal scherm: de map staat boven, het formulier eronder. Zelfde grens als camera.aspect in sc00.js */
@media (max-aspect-ratio: 11/10) {
  .panel {
    top: auto;
    bottom: 0;
    left: 0;
    right: 0;
    transform: none;
    width: 100%;
    max-height: 62dvh;
    padding: 0.9rem 16px 1rem;
  }
}
</style>
