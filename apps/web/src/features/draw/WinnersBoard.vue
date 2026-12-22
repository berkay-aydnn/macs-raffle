<script setup lang="ts">
import { computed } from 'vue';
import { byPrize, type ListedWinner } from './winners.ts';

/** The closing screen: every winner at once, readable from the back of the hall. */
const props = defineProps<{ winners: ListedWinner[] }>();
const groups = computed(() => byPrize(props.winners));
/** One name per line. A second column starts only when the lines would no longer fit a screen. */
const LINES = 16;
const columns = computed(() => Math.min(4, Math.ceil(props.winners.length / LINES) || 1));
const lines = computed(() => Math.ceil(props.winners.length / columns.value));
</script>

<template>
  <div
    class="board"
    :class="{ wide: columns > 1 }"
    :style="{ '--lines': Math.max(lines, 4), '--columns': columns }"
  >
    <h2>{{ winners.length === 1 ? 'Kazanan' : 'Kazananlar' }}</h2>
    <p v-if="!winners.length" class="prize">Kazanan seçilmedi.</p>
    <dl v-else>
      <div v-for="group in groups" :key="group.prize">
        <dt class="prize">{{ group.prize }}</dt>
        <dd v-for="winner in group.winners" :key="winner.sequenceNumber">
          {{ winner.name }}
          <span v-if="winner.detail" class="num detail">{{ winner.detail }}</span>
        </dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.board {
  /* Shares 58% of the screen height between the lines; the width keeps long names on one line. */
  --name: clamp(1.25rem, min(58vh / var(--lines) / 1.5, 4.2vw), 4.5rem);
  display: grid;
  gap: clamp(var(--s4), 4vh, var(--s7));
  justify-items: center;
  width: 100%;
  text-align: center;
}
h2 {
  font-size: clamp(var(--text-xl), 1rem + 2.5vw, 3.5rem);
}
dl {
  display: grid;
  gap: var(--s4);
  max-width: 100%;
  margin: 0;
}
dl > div {
  min-width: 0;
  animation: enter var(--slow) var(--ease-out) both;
}
.prize {
  color: var(--on-dark-muted);
  font-size: clamp(var(--text-md), calc(var(--name) * 0.65), 2rem);
  overflow-wrap: anywhere;
}
dd {
  margin: 0;
  color: var(--warm);
  font-size: var(--name);
  font-weight: 800;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.detail {
  color: var(--on-dark-muted);
  font-size: var(--text-md);
  font-weight: 400;
}
@media (min-width: 48rem) {
  dl {
    grid-template-columns: minmax(0, auto) minmax(0, auto);
    gap: 0 var(--s6);
    text-align: left;
  }
  dl > div {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: baseline;
    padding-block: calc(var(--name) * 0.07);
  }
  dl > div + div {
    border-top: 1px solid var(--line-dark);
  }
  dt {
    text-align: right;
  }
  dd {
    grid-column: 2;
  }
  .wide dl {
    display: block;
    width: 100%;
    columns: var(--columns);
    column-gap: var(--s6);
  }
  .wide dl > div {
    display: block;
    border-top: 0;
  }
  .wide dt {
    break-after: avoid;
    text-align: left;
  }
  .wide dd {
    break-inside: avoid;
  }
}
@keyframes enter {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}
</style>
