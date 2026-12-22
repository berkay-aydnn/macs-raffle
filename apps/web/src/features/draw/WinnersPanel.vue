<script setup lang="ts">
import type { ListedWinner } from './winners.ts';

/** Everyone who has won so far, newest first. Beside the stage on wide screens, below it on narrow ones. */
defineProps<{ winners: ListedWinner[] }>();
</script>

<template>
  <aside class="panel" aria-labelledby="panel-title">
    <h2 id="panel-title">Kazananlar</h2>
    <ol tabindex="0" aria-labelledby="panel-title">
      <li v-for="winner in winners" :key="winner.sequenceNumber">
        <span class="name">
          {{ winner.name }}
          <span v-if="winner.detail" class="num detail">{{ winner.detail }}</span>
        </span>
        <span class="prize">{{ winner.prizeName }}</span>
      </li>
    </ol>
  </aside>
</template>

<style scoped>
.panel {
  width: min(100%, 44rem);
  min-width: 0;
  padding: var(--s4);
  border: 1px solid var(--line-dark);
  border-radius: var(--radius-card);
  background: rgb(11 29 56 / 70%);
  text-align: left;
}
ol {
  max-height: 20rem;
  margin-top: var(--s2);
  padding: 0;
  overflow-y: auto;
  list-style: none;
}
li {
  display: grid;
  padding-block: var(--s2);
  border-top: 1px solid var(--line-dark);
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.name {
  font-size: var(--panel-name, var(--text-lg));
  font-weight: 700;
}
.prize,
.detail {
  color: var(--on-dark-muted);
}
.detail {
  font-size: var(--text-sm);
  font-weight: 400;
}
@media (min-width: 75rem) {
  .panel {
    width: 100%;
  }
  ol {
    max-height: calc(100dvh - 16rem);
  }
}
</style>
