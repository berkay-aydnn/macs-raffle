<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import {
  CRUISE_ROWS_PER_S,
  landingPosition,
  nameTier,
  planLanding,
  shuffled,
  spinPosition,
  spinVelocity,
  stripName,
  type Landing,
} from './timeline.ts';

const emit = defineEmits<{ tick: [] }>();

const ROWS = 11;
const HALF = 5;
const rows = ref<HTMLElement[]>([]);
const landed = ref(false);

let decoys: string[] = [];
let winner = '';
let landing: Landing | null = null;
let startedAt = 0;
let landingAt = 0;
let position = 0;
let centre = Number.NaN;
let frame = 0;
let fallback = 0;
let settle: (() => void) | null = null;

function paint(): void {
  const next = Math.round(position);
  const rewrite = next !== centre;
  centre = next;
  rows.value.forEach((row, slot) => {
    const index = next - HALF + slot;
    const offset = index - position;
    const scale = 1 + 0.12 * Math.max(0, 1 - Math.abs(offset));
    row.style.transform = `translateY(${offset * 100}%) scale(${scale})`;
    if (!rewrite) return;
    const text = stripName(index, decoys, landing?.target ?? null, winner);
    const label = row.firstElementChild as HTMLElement;
    label.textContent = text;
    label.dataset.tier = nameTier(text);
    row.classList.toggle('centre', slot === HALF);
  });
}

function step(now: number): void {
  const before = centre;
  if (landing) {
    const elapsed = now - landingAt;
    position = landingPosition(landing, elapsed);
    paint();
    if (centre !== before) emit('tick');
    if (elapsed >= landing.durationMs) return finish();
  } else {
    position = spinPosition(now - startedAt);
    paint();
    if (centre !== before) emit('tick');
  }
  frame = requestAnimationFrame(step);
}

function halt(): void {
  cancelAnimationFrame(frame);
  window.clearTimeout(fallback);
}

function finish(): void {
  halt();
  if (landing) position = landing.target;
  centre = Number.NaN;
  paint();
  landed.value = true;
  settle?.();
  settle = null;
}

function spin(names: readonly string[]): void {
  halt();
  decoys = shuffled(names);
  landing = null;
  landed.value = false;
  position = 0;
  centre = Number.NaN;
  startedAt = performance.now();
  paint();
  frame = requestAnimationFrame(step);
}

/** Resolves once the reel rests on `name`. */
function land(name: string, durationMs: number): Promise<void> {
  winner = name;
  landingAt = performance.now();
  const elapsed = landingAt - startedAt;
  position = spinPosition(elapsed);
  landing = planLanding(position, Math.min(spinVelocity(elapsed), CRUISE_ROWS_PER_S), durationMs);
  centre = Number.NaN;
  paint();
  return new Promise((resolve) => {
    settle = resolve;
    // Animation frames stop in a hidden window; the draw must still finish there.
    fallback = window.setTimeout(finish, durationMs + 150);
  });
}

defineExpose({ spin, land });
onMounted(paint);
onBeforeUnmount(() => {
  halt();
  settle = null;
});
</script>

<template>
  <div class="reel" :class="{ landed }" aria-hidden="true">
    <div class="band"><span class="sweep" /></div>
    <div v-for="slot in ROWS" :key="slot" ref="rows" class="row">
      <span class="label" />
    </div>
    <div class="shade shade-top" />
    <div class="shade shade-bottom" />
  </div>
</template>

<style scoped>
.reel {
  --row: var(--reel-row, clamp(3.5rem, 9vh, 8.5rem));
  position: relative;
  width: 100%;
  height: calc(var(--row) * 5);
  overflow: hidden;
  container-type: inline-size;
}
.row {
  position: absolute;
  top: 40%;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 20%;
  padding-inline: 7%;
  will-change: transform;
}
.label {
  max-width: 100%;
  overflow-wrap: anywhere;
  text-align: center;
  text-wrap: balance;
  font-weight: 700;
  line-height: 1.22;
  font-size: min(calc(var(--row) * 0.5), 7.6cqw);
}
.label[data-tier='medium'] {
  font-size: min(calc(var(--row) * 0.36), 6.4cqw);
}
.label[data-tier='long'] {
  font-size: min(calc(var(--row) * 0.32), 4.8cqw);
}
.label[data-tier='huge'] {
  font-size: min(calc(var(--row) * 0.23), 3.6cqw);
}
.band {
  position: absolute;
  top: 40%;
  left: 0;
  width: 100%;
  height: 20%;
  border-block: 1px solid var(--line-dark);
  background: var(--navy-800);
}
.sweep {
  position: absolute;
  bottom: -2px;
  left: 0;
  width: 100%;
  height: 3px;
  background: var(--pink);
  transform: scaleX(0);
  transform-origin: left;
}
.shade {
  position: absolute;
  left: 0;
  width: 100%;
  height: 20%;
  background: color-mix(in srgb, var(--navy-900) 68%, transparent);
  pointer-events: none;
}
.shade-top {
  top: 0;
}
.shade-bottom {
  bottom: 0;
}
.row:not(.centre) {
  color: var(--on-dark-muted);
}
.landed .row {
  transition: opacity var(--slow) var(--ease-out);
}
.landed .row:not(.centre) {
  opacity: 0.25;
}
.landed .centre .label {
  color: var(--pink);
  animation: emphasis var(--slow) var(--ease-out);
}
.landed .sweep {
  transform: scaleX(1);
  transition: transform 600ms var(--ease-out);
}
@keyframes emphasis {
  from {
    transform: scale(0.94);
  }
  to {
    transform: scale(1);
  }
}
</style>
