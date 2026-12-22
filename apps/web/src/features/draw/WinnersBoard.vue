<script setup lang="ts">
import { computed } from 'vue';
import { byPrize, type ListedWinner } from './winners.ts';

/** The closing screen: every winner at once, readable from the back of the hall. */
const props = defineProps<{ winners: ListedWinner[] }>();
const groups = computed(() => byPrize(props.winners));
const size = computed(() =>
  props.winners.length <= 4 ? 'few' : props.winners.length <= 12 ? 'some' : 'many',
);
</script>

<template>
  <div class="board" :data-size="size">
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
  --name: clamp(1.75rem, 1rem + 3vw, 4.5rem);
  display: grid;
  gap: var(--s6);
  width: 100%;
  text-align: center;
}
.board[data-size='some'] {
  --name: clamp(1.5rem, 1rem + 1.7vw, 3rem);
}
.board[data-size='many'] {
  --name: clamp(1.25rem, 1rem + 0.8vw, 2rem);
}
h2 {
  font-size: clamp(var(--text-xl), 1rem + 2.5vw, 3.5rem);
}
dl {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--s6) var(--s8);
  margin: 0;
}
dl > div {
  min-width: 0;
  max-width: 100%;
  animation: enter var(--slow) var(--ease-out) both;
}
.prize {
  color: var(--on-dark-muted);
  font-size: clamp(var(--text-md), 0.8rem + 0.9vw, 1.75rem);
  overflow-wrap: anywhere;
}
dd {
  margin: 0;
  color: var(--warm);
  font-size: var(--name);
  font-weight: 800;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.detail {
  color: var(--on-dark-muted);
  font-size: var(--text-md);
  font-weight: 400;
}
@keyframes enter {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}
</style>
