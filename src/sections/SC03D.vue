<script setup>
import StoryText from '../components/StoryText.vue'
import { clockTime } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt (zonder: ze staat er al, overgenomen van de vorige sectie);
// until: wanneer ze verdwijnt (zonder: de volgende sectie neemt ze over).
const LINES = [
  { text: 'Jij blijft zitten. Met Mucklow en de piloten.', until: 0.05, kind: 'sub' }, // weg als de motoren aanslaan
  { text: '19:40. Het toestel stijgt weer op. Richting Mexico.', from: 0.08, to: 0.15, until: 0.3, kind: 'sub' },
  { text: 'Laag en langzaam. Het landingsgestel blijft uit.', from: 0.33, to: 0.39, until: 0.53, kind: 'sub' },
  { text: 'Tina Mucklow gaat naar de cockpit. De deur gaat dicht.', from: 0.56, to: 0.63, until: 0.8, kind: 'sub' },
  { text: 'De cabine is leeg. Achterin brandt een rood lampje.', from: 0.84, to: 0.89, kind: 'sub' },
]

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

// Neemt 19:40 over en loopt mee van het opstijgen tot de lege cabine (20:05)
const clock = (p) => ({ time: clockTime(19 * 60 + 40 + 25 * clamp01((p - 0.06) / 0.88)) })
</script>

<template>
  <StoryText id="sc03d" class="scene" next="sc04" :lines="LINES" :clock="clock" />
</template>

<style scoped>
.scene {
  height: 400vh;
  margin-top: -100vh; /* 3D start op exact het scrollpunt waar de vorige sectie eindigt: geen sprong in beeld of tekst */
}
</style>
