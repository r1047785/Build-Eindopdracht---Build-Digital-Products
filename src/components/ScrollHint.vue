<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const IDLE_MS = 3000 // zo lang stilstaan voor de hint verschijnt

const visible = ref(false)
let timer = 0

/** Van SC01 t/m SC04. Op het allereerste punt van SC01 staat "Scroll om te beginnen" er al (SC00.vue). */
function inStory() {
  const top = (id) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity
  return top('sc01') < -8 && top('sc05') > 0
}

function restart() {
  visible.value = false
  clearTimeout(timer)
  timer = setTimeout(() => (visible.value = inStory()), IDLE_MS)
}

onMounted(() => {
  window.addEventListener('scroll', restart, { passive: true })
  restart()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', restart)
  clearTimeout(timer)
})
</script>

<template>
  <p v-if="visible" class="hint" aria-hidden="true">Scroll verder</p>
</template>

<style scoped>
.hint {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 3.5vh;
  margin: 0;
  text-align: center;
  font-size: clamp(0.8rem, 1.4vw, 0.95rem);
  text-shadow: 0 0 12px #000, 0 0 2px #000;
  pointer-events: none;
  animation: appear 0.6s both;
}

@keyframes appear {
  from {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hint {
    animation: none;
  }
}
</style>
