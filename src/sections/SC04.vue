<script setup>
import StoryText from '../components/StoryText.vue'
import { clockTime } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt (zonder: ze staat er al, overgenomen van de vorige sectie);
// until: wanneer ze verdwijnt (zonder: de volgende sectie neemt ze over).
const LINES = [
  { text: 'De cabine is leeg. Achterin brandt een rood lampje.', until: 0.05, kind: 'sub' }, // weg als je opstaat
  { text: 'Je laat je das achter. Je neemt het geld.', from: 0.07, to: 0.12, until: 0.26, kind: 'sub' },
  { text: '20:13. Boven het zuidwesten van Washington.', from: 0.44, to: 0.5, until: 0.62, kind: 'sub' },
  { text: 'Je werd nooit gevonden.', from: 0.88, to: 0.92, kind: 'sub' },
]

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

// Neemt 20:05 over en loopt mee tot de sprong (20:13), daarna verdwijnt ze in het donker
const clock = (p) => ({ time: clockTime(20 * 60 + 5 + 8 * clamp01((p - 0.02) / 0.42)), until: 0.7 })
</script>

<template>
  <StoryText id="sc04" class="scene" next="sc05" :lines="LINES" :clock="clock" />
</template>

<style scoped>
.scene {
  height: 500vh;
  margin-top: -100vh; /* SC 04 start op exact het scrollpunt waar de vorige sectie eindigt: geen sprong in beeld of tekst */
}
</style>
