<script setup lang="ts">
import { computed } from 'vue';
import { Gift } from '@lucide/vue';
import { byPrize, type ListedWinner } from './winners.ts';

/** The closing screen: prizes under each other with their winners, readable from the back of the hall. */
const props = defineProps<{ winners: ListedWinner[] }>();
const groups = computed(() => byPrize(props.winners));

/** Text lines that fit a screen; a card's padding costs about half a line. Beyond that, columns of plain lists. */
const LINES = 18;
const lines = computed(() => props.winners.length + groups.value.length * 0.6);
const columns = computed(() => Math.min(4, Math.ceil(lines.value / LINES) || 1));
</script>

<template>
  <div
    class="board"
    :class="{ wide: columns > 1 }"
    :style="{ '--lines': Math.max(lines / columns, 5), '--columns': columns }"
  >
    <h2>{{ winners.length === 1 ? 'Kazanan' : 'Kazananlar' }}</h2>
    <p v-if="!winners.length" class="none">Kazanan seçilmedi.</p>
    <dl v-else>
      <div
        v-for="(group, index) in groups"
        :key="group.prize"
        class="card"
        :class="{ long: group.winners.length > 8 }"
        :style="{ animationDelay: `${Math.min(index, 8) * 250}ms` }"
      >
        <dt>
          <span class="gift"><Gift aria-hidden="true" /></span>
          <span class="prize">{{ group.prize }}</span>
        </dt>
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
  /* Shares the screen height between the lines; the width keeps long names on one line. */
  --name: clamp(1.25rem, min(58vh / var(--lines) / 1.5, 3.4vw), 4rem);
  display: grid;
  gap: clamp(var(--s4), 4vh, var(--s7));
  justify-items: center;
  width: 100%;
  text-align: center;
}
h2 {
  font-size: clamp(var(--text-xl), 1rem + 2.5vw, 3.5rem);
}
.none {
  color: var(--on-dark-muted);
  font-size: var(--text-xl);
}
dl {
  display: grid;
  gap: calc(var(--name) * 0.28);
  width: min(100%, 86rem);
  margin: 0;
}
.card {
  display: grid;
  gap: var(--s1);
  min-width: 0;
  padding: calc(var(--name) * 0.22) clamp(var(--s4), 2vw, var(--s6));
  border: 1px solid var(--line-dark);
  border-radius: var(--radius-card);
  background: linear-gradient(100deg, rgb(125 211 252 / 16%), rgb(11 29 56 / 72%) 55%);
  animation: enter 600ms var(--ease-out) both;
}
dt {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.6em;
  min-width: 0;
  color: var(--on-dark);
  font-size: clamp(var(--text-lg), calc(var(--name) * 0.85), 2.75rem);
  font-weight: 700;
  line-height: 1.25;
}
.prize {
  min-width: 0;
  overflow-wrap: anywhere;
}
.gift {
  display: grid;
  flex: none;
  place-items: center;
  width: 1.7em;
  height: 1.7em;
  border-radius: 50%;
  background: var(--accent-hot);
  color: var(--navy-900);
}
.gift svg {
  width: 1em;
  height: 1em;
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
  .board:not(.wide) .card {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: 0 var(--s6);
    align-items: center;
    text-align: left;
  }
  .board:not(.wide) dt {
    grid-row: 1 / span 100;
    justify-content: start;
  }
  .board:not(.wide) dd {
    grid-column: 2;
  }
  .wide dl {
    display: block;
    width: min(100%, 106rem);
    columns: var(--columns);
    column-gap: var(--s6);
    text-align: left;
  }
  .wide .card {
    display: block;
    padding: 0 0 calc(var(--name) * 0.4);
    border: 0;
    background: none;
    break-inside: avoid;
  }
  .wide .long {
    break-inside: auto;
  }
  .wide dt {
    justify-content: start;
    font-size: var(--text-lg);
    break-inside: avoid;
  }
  .wide dd {
    break-inside: avoid;
  }
}
@keyframes enter {
  from {
    opacity: 0;
    transform: translateY(24px);
  }
}
</style>
