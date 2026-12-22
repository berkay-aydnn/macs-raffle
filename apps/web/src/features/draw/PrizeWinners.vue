<script setup lang="ts">
import { computed } from 'vue';
import type { ListedWinner } from './winners.ts';

/**
 * Winners of the prize on stage, while several are drawn one after another. It hangs at the side of a
 * positioned parent, so the stage in the middle never moves.
 */
const props = defineProps<{
  prize: string;
  quantity: number;
  drawn: number;
  winners: ListedWinner[];
}>();
const SHOWN = 10;
/** The newest ones; `winners` may lack the oldest, so places count back from the total. */
const rows = computed(() => {
  const shown = props.winners.slice(-SHOWN);
  return shown.map((w, i) => ({ ...w, place: props.drawn - shown.length + i + 1 }));
});
</script>

<template>
  <aside class="side" aria-labelledby="side-title">
    <h2 id="side-title">{{ prize }}</h2>
    <p class="num progress">{{ drawn }} / {{ quantity }}</p>
    <ol>
      <li v-for="winner in rows" :key="winner.sequenceNumber">
        <span class="num place">{{ winner.place }}</span>
        <span class="name">
          {{ winner.name }}
          <span v-if="winner.detail" class="num detail">{{ winner.detail }}</span>
        </span>
      </li>
    </ol>
  </aside>
</template>

<style scoped>
.side {
  z-index: 1;
  width: min(100%, 30rem);
  padding: var(--s4);
  border: 1px solid var(--line-dark);
  border-radius: var(--radius-card);
  background: rgb(11 29 56 / 72%);
  text-align: left;
  overflow-wrap: anywhere;
}
h2 {
  font-size: clamp(var(--text-md), 1.3vw, 1.75rem);
}
.progress,
.place,
.detail {
  color: var(--on-dark-muted);
  font-size: var(--text-sm);
}
ol {
  margin-top: var(--s2);
  padding: 0;
  list-style: none;
}
li {
  display: grid;
  grid-template-columns: 2.5ch minmax(0, 1fr);
  gap: var(--s2);
  align-items: baseline;
  padding-block: var(--s2);
  border-top: 1px solid var(--line-dark);
  animation: enter var(--slow) var(--ease-out) both;
}
.name {
  color: var(--warm);
  font-size: clamp(var(--text-md), 1.4vw, 1.75rem);
  font-weight: 700;
  line-height: 1.3;
}
.detail {
  display: block;
  font-weight: 400;
}
@media (min-width: 60rem) {
  .side {
    position: absolute;
    top: 50%;
    right: 0;
    width: var(--side);
    transform: translateY(-50%);
  }
}
@keyframes enter {
  from {
    opacity: 0;
  }
}
</style>
