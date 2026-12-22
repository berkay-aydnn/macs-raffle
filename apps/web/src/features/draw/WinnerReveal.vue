<script setup lang="ts">
import { nameTier } from './timeline.ts';

export interface RevealedWinner {
  sequenceNumber: number;
  name: string;
  /** External ID or its ending, when it helps tell people apart. */
  detail?: string | null;
}
/** `prizeName` is left out where the page heading already shows it. */
defineProps<{ winners: RevealedWinner[]; prizeName?: string }>();
</script>

<template>
  <div class="reveal">
    <p v-if="prizeName" class="prize">{{ prizeName }}</p>
    <div v-if="winners.length === 1" class="single">
      <p class="winner" :data-tier="nameTier(winners[0]!.name)">{{ winners[0]!.name }}</p>
      <p v-if="winners[0]!.detail" class="detail num">{{ winners[0]!.detail }}</p>
      <p class="order">
        <span class="num">{{ winners[0]!.sequenceNumber }}</span>. çekiliş
      </p>
    </div>
    <template v-else>
      <p class="order">
        <span class="num">{{ winners.length }}</span> kazanan
      </p>
      <ol class="list" :class="{ few: winners.length <= 4 }">
        <li
          v-for="(winner, index) in winners"
          :key="winner.sequenceNumber"
          :style="{ animationDelay: `${Math.min(index, 14) * 70}ms` }"
        >
          <span class="num seq">{{ winner.sequenceNumber }}</span>
          <span class="name">
            {{ winner.name }}
            <span v-if="winner.detail" class="detail num">{{ winner.detail }}</span>
          </span>
        </li>
      </ol>
    </template>
  </div>
</template>

<style scoped>
.reveal {
  display: grid;
  gap: var(--s3);
  width: 100%;
  min-width: 0;
  text-align: center;
  container-type: inline-size;
  animation: enter var(--slow) var(--ease-out) both;
}
.prize {
  font-size: clamp(var(--text-lg), 3cqw, 2.5rem);
  color: var(--on-dark-muted);
  overflow-wrap: anywhere;
}
.single {
  display: grid;
  gap: var(--s3);
}
.winner {
  color: var(--warm);
  font-size: min(var(--text-winner), 11cqw);
  font-weight: 800;
  line-height: 1.1;
  overflow-wrap: anywhere;
  text-wrap: balance;
  text-shadow: 0 0 2.5rem rgb(251 191 36 / 35%);
  animation: arrive 700ms var(--ease-out) both;
}
.winner[data-tier='medium'] {
  font-size: min(var(--text-winner), 8.5cqw);
}
.winner[data-tier='long'] {
  font-size: min(calc(var(--text-winner) * 0.6), 7cqw);
}
.winner[data-tier='huge'] {
  font-size: min(calc(var(--text-winner) * 0.42), 5.5cqw);
}
.order,
.detail {
  color: var(--on-dark-muted);
}
.order {
  font-size: clamp(var(--text-md), 1.8cqw, 1.75rem);
}
.list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, max(18rem, 40cqw)), 1fr));
  gap: 0 var(--s6);
  max-height: 55vh;
  overflow-y: auto;
  padding: 0;
  list-style: none;
  text-align: left;
}
.list li {
  display: flex;
  gap: var(--s3);
  align-items: baseline;
  padding-block: var(--s2);
  border-bottom: 1px solid var(--line-dark);
  color: var(--warm);
  font-size: clamp(var(--text-lg), 3.4cqw, 3rem);
  font-weight: 700;
  line-height: 1.3;
  animation: enter var(--slow) var(--ease-out) both;
}
.list.few {
  grid-template-columns: auto;
  justify-content: center;
}
.list.few li {
  font-size: clamp(var(--text-xl), 5.2cqw, 5rem);
}
.seq {
  min-width: 2.5ch;
  color: var(--accent);
}
.name {
  min-width: 0;
  overflow-wrap: anywhere;
}
.name .detail {
  display: block;
  font-size: var(--text-sm);
  font-weight: 400;
}
@keyframes arrive {
  from {
    opacity: 0;
    transform: scale(0.8);
  }
}
@keyframes enter {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
