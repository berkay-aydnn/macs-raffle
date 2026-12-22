<script setup lang="ts">
defineProps<{ value: number }>();
</script>

<template>
  <p :key="value" class="digit" aria-hidden="true">{{ value }}</p>
</template>

<style scoped>
.digit {
  color: var(--accent);
  font: 700 clamp(7rem, 34vh, 22rem) / 1 var(--font-mono);
  text-align: center;
  text-shadow: var(--frost);
  animation: drop 900ms var(--ease-out) both;
}
@keyframes drop {
  from {
    opacity: 0;
    transform: scale(1.5);
  }
}
</style>
