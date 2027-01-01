<script setup>
import StoryText from '../components/StoryText.vue'
import { clockTime } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt (zonder: ze staat er al, overgenomen van de vorige sectie);
// until: wanneer ze verdwijnt (zonder: de volgende sectie neemt ze over).
const LINES = [
  { text: 'De passagiers weten van niets. Alleen jij weet het.', until: 0.06, kind: 'sub' }, // weg bij de landing
  { text: '17:39. Seattle-Tacoma. Het toestel landt ver van de terminal.', from: 0.08, to: 0.16, until: 0.3, kind: 'sub' },
  { text: 'Je laat de cabinelichten dimmen. Geen sluipschutters.', from: 0.305, to: 0.37, until: 0.51, kind: 'sub' },
  { text: 'Stewardess Tina Mucklow brengt het geld.', from: 0.55, to: 0.62, until: 0.79, kind: 'sub' },
  { text: '$200.000. Vier parachutes.', from: 0.81, to: 0.86, kind: 'sub' },
]

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

// Neemt 17:30 over en loopt tijdens de landing naar 17:39
const clock = (p) => ({ time: clockTime(17 * 60 + 30 + 9 * clamp01((p - 0.02) / 0.16)) })
</script>

<template>
  <StoryText id="sc03b" class="scene" next="sc03c" :lines="LINES" :clock="clock" />
</template>

<style scoped>
.scene {
  height: 400vh;
  margin-top: -100vh; /* 3B start op exact het scrollpunt waar de vorige sectie eindigt: geen sprong in beeld of tekst */
}
</style>
