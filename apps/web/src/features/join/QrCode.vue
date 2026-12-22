<script setup lang="ts">
import { computed } from 'vue';
import { encode } from 'uqr';

const props = defineProps<{ text: string }>();
const code = computed(() => {
  // Level Q still scans with a quarter of it creased, wet or covered.
  const { data, size } = encode(props.text, { ecc: 'Q', border: 0 });
  let path = '';
  data.forEach((row, y) => row.forEach((dark, x) => dark && (path += `M${x} ${y}h1v1h-1z`)));
  return { size, path };
});
</script>

<template>
  <svg
    class="qr"
    :viewBox="`-4 -4 ${code.size + 8} ${code.size + 8}`"
    shape-rendering="crispEdges"
    role="img"
    aria-label="Kayıt için QR kodu"
  >
    <path class="paper" :d="`M-4-4h${code.size + 8}v${code.size + 8}h-${code.size + 8}z`" />
    <path :d="code.path" />
  </svg>
</template>

<style scoped>
/* Black on white whatever the theme: anything else scans worse. */
.qr {
  display: block;
  width: 100%;
  height: auto;
}
.paper {
  fill: #fff;
}
</style>
