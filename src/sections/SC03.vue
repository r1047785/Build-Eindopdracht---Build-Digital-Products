<script setup>
import StoryText from '../components/StoryText.vue'
import { clockTime } from '../three/scroll.js'

// from/to: wanneer de tekst getypt wordt (zonder: ze staat er al, overgenomen van de vorige sectie);
// until: wanneer ze verdwijnt (zonder: de volgende sectie neemt ze over).
const LINES = [
  // De eisen verdwijnen als het rode licht wegzakt
  { text: 'JOUW EISEN', until: 0.24, kind: 'demand label' },
  { text: '$200.000 in Amerikaanse bankbiljetten.', until: 0.24, kind: 'demand' },
  { text: 'Vier parachutes.', until: 0.24, kind: 'demand' },
  { text: 'Een tankwagen klaar in Seattle.', until: 0.24, kind: 'demand' },
  {
    text: '"Ladies and gentlemen, this is your captain… een klein technisch probleem. We blijven even rondcirkelen boven Seattle."',
    from: 0.28, to: 0.38, until: 0.6, kind: 'sub',
  },
  { text: 'De passagiers weten van niets. Alleen jij weet het.', from: 0.62, to: 0.7, kind: 'sub' },
]

const clamp01 = (v) => Math.min(Math.max(v, 0), 1)

// 15:15 tot het raampje, daarna loopt ze mee tot 17:30
const clock = (p) => ({ time: clockTime(15 * 60 + 15 + 135 * clamp01((p - 0.45) / 0.55)), from: 0.001, to: 0.04 })
</script>

<template>
  <StoryText id="sc03" class="scene" next="sc03b" :lines="LINES" :clock="clock" />
</template>

<style scoped>
.scene {
  height: 400vh;
  margin-top: -100vh; /* 3A start op exact het scrollpunt waar de vorige sectie eindigt: geen sprong in beeld of tekst */
}
</style>
