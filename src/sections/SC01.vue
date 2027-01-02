<script setup>
import StoryText from '../components/StoryText.vue'

// from/to: wanneer de tekst getypt wordt; until: wanneer ze weer verdwijnt
const LINES = [
  { text: 'Portland International Airport — woensdag 24 november 1971, de dag voor Thanksgiving.', from: 0.02, to: 0.08, until: 0.27, kind: 'title' },
  { text: 'Jij bent een rustige man in een donker pak.', from: 0.09, to: 0.13, until: 0.27, kind: 'title' },
  { text: 'Een enkele reis naar Seattle. $18.52, cash.', from: 0.3, to: 0.37, until: 0.51, kind: 'sub' },
  { text: 'Flight 305 vertrekt om 14:50.', from: 0.8, to: 0.86, until: 1, kind: 'sub' },
]
</script>

<template>
  <StoryText id="sc01" class="scene" :lines="LINES" />
</template>

<style scoped>
.scene {
  height: 400vh;
}
</style>
