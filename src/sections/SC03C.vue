<script setup>
import StoryText from '../components/StoryText.vue'
import { clockTime } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt (zonder: ze staat er al, overgenomen van de vorige sectie);
// until: wanneer ze verdwijnt (zonder: de volgende sectie neemt ze over).
const LINES = [
  { text: '$200.000. Vier parachutes.', until: 0.06, kind: 'sub' }, // weg als je opkijkt
  { text: 'Je laat de passagiers gaan. Alle 36.', from: 0.09, to: 0.15, until: 0.29, kind: 'sub' },
  { text: 'Niemand kijkt om naar 18C.', from: 0.3, to: 0.35, until: 0.49, kind: 'sub' },
  { text: 'Buiten: regen. Een tankwagen bij de vleugel.', from: 0.62, to: 0.68, until: 0.82, kind: 'sub' },
  { text: 'Jij blijft zitten. Met Mucklow en de piloten.', from: 0.84, to: 0.9, kind: 'sub' },
]

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

// Neemt 17:39 over en loopt tijdens het tanken van 18:00 naar 19:40
const clock = (p) => ({ time: clockTime(p < 0.04 ? 17 * 60 + 39 : 18 * 60 + 100 * clamp01((p - 0.04) / 0.92)) })
</script>

<template>
  <StoryText id="sc03c" class="scene" next="sc03d" :lines="LINES" :clock="clock" />
</template>

<style scoped>
.scene {
  height: 400vh;
  margin-top: -100vh; /* 3C start op exact het scrollpunt waar de vorige sectie eindigt: geen sprong in beeld of tekst */
}
</style>
