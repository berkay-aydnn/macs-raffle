<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { prefersReducedMotion } from '../draw/motionPreference.ts';
import { createSnow } from './snow.ts';

/** Night sky, falling snow and a pine forest behind the content. `fixed` keeps it in place on scroll. */
defineProps<{ fixed?: boolean }>();

const canvas = useTemplateRef('canvas');
let snow: ReturnType<typeof createSnow> | null = null;
onMounted(() => {
  if (canvas.value) snow = createSnow(canvas.value, prefersReducedMotion());
});
onBeforeUnmount(() => snow?.stop());
defineExpose({ burst: () => snow?.burst() });

// [x, ground y, height]; the open middle leaves room for the names.
const FAR = [
  [40, 205, 70],
  [130, 196, 90],
  [215, 190, 66],
  [330, 182, 84],
  [440, 180, 58],
  [1130, 180, 62],
  [1240, 184, 88],
  [1370, 192, 72],
  [1470, 198, 94],
  [1565, 206, 70],
];
const NEAR = [
  [70, 262, 150],
  [190, 254, 108],
  [290, 246, 74],
  [1310, 246, 82],
  [1420, 256, 122],
  [1545, 264, 164],
];
const LIGHTS = [
  [-9, 0.42],
  [8, 0.54],
  [-15, 0.68],
  [3, 0.76],
  [18, 0.86],
  [-5, 0.93],
];
const pine = (x: number, y: number, h: number) =>
  [0, 0.28, 0.56]
    .map((top, i) => {
      const half = h * (0.17 + i * 0.075);
      return `M${x} ${y - h * (1 - top)}L${x + half} ${y - h * (0.56 - i * 0.28)}H${x - half}Z`;
    })
    .join('');
</script>

<template>
  <div class="scene" :class="{ fixed }" aria-hidden="true">
    <svg class="land" viewBox="0 0 1600 300" preserveAspectRatio="xMinYMax slice">
      <path class="hill-far" d="M0 205Q400 150 800 188T1600 205V300H0Z" />
      <path class="pine-far" :d="FAR.map(([x, y, h]) => pine(x!, y!, h!)).join('')" />
      <path class="hill-near" d="M0 258Q330 222 760 256T1600 258V300H0Z" />
      <path class="pine-near" :d="NEAR.map(([x, y, h]) => pine(x!, y!, h!)).join('')" />
      <g v-for="[x, y, h] in [NEAR[0]!, NEAR[5]!]" :key="x">
        <circle
          v-for="([dx, dy], i) in LIGHTS"
          :key="i"
          class="light"
          :style="{ animationDelay: `${(i * 0.7) % 2.4}s` }"
          :cx="x! + dx! * (h! / 100)"
          :cy="y! - h! * (1 - dy!)"
          r="2.6"
        />
      </g>
      <path class="ground" d="M0 276Q420 250 860 274T1600 272V300H0Z" />
    </svg>
    <canvas ref="canvas" />
  </div>
</template>

<style scoped>
.scene {
  position: absolute;
  z-index: 0;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  background:
    radial-gradient(
      ellipse 80% 55% at 50% -10%,
      color-mix(in srgb, var(--accent) 22%, transparent),
      transparent 70%
    ),
    linear-gradient(var(--navy-900), var(--navy-800) 60%, var(--navy-700));
}
.scene.fixed {
  position: fixed;
}
canvas,
.land {
  position: absolute;
  left: 0;
  width: 100%;
}
canvas {
  top: 0;
  height: 100%;
}
.land {
  bottom: 0;
  height: clamp(7rem, 26vh, 19rem);
}
.hill-far {
  fill: #143058;
}
.pine-far {
  fill: #102848;
}
.hill-near {
  fill: #1b3d69;
}
.pine-near {
  fill: #0a1b34;
}
.ground {
  fill: #27507f;
}
.light {
  fill: var(--warm);
  animation: twinkle 2.4s ease-in-out infinite alternate;
}
@keyframes twinkle {
  from {
    opacity: 0.35;
  }
}
</style>
