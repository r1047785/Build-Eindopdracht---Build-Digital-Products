<script setup>
import StoryText from '../components/StoryText.vue'

// from/to: wanneer de tekst getypt wordt; until: wanneer ze weer verdwijnt. De eisen blijven staan: SC03.vue neemt ze over.
const LINES = [
  { text: 'Flight 305, kort na het opstijgen.', from: 0.06, to: 0.11, until: 0.25, kind: 'title' },
  { text: 'Stoel 18C, aan het gangpad.', from: 0.115, to: 0.15, until: 0.25, kind: 'title' },
  { text: 'Je geeft stewardess Florence Schaffner een briefje.', from: 0.27, to: 0.32, until: 0.42, kind: 'sub' },
  { text: 'Ze stopt het ongelezen weg.', from: 0.42, to: 0.445, until: 0.545, kind: 'sub' },
  { text: '"Miss, you\'d better look at that note. I have a bomb."', from: 0.545, to: 0.59, until: 0.69, kind: 'sub' },
  { text: 'Je opent de koffer. Draden. Rode staven.', from: 0.69, to: 0.725, until: 0.825, kind: 'sub' },
  { text: 'JOUW EISEN', from: 0.77, to: 0.79, kind: 'demand label' },
  { text: '$200.000 in Amerikaanse bankbiljetten.', from: 0.79, to: 0.84, kind: 'demand' },
  { text: 'Vier parachutes.', from: 0.85, to: 0.88, kind: 'demand' },
  { text: 'Een tankwagen klaar in Seattle.', from: 0.89, to: 0.94, kind: 'demand' },
]
</script>

<template>
  <StoryText id="sc02" class="scene" next="sc03" :lines="LINES" />
</template>

<style scoped>
.scene {
  height: 500vh;
}
</style>
