<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef } from 'vue';
import CountdownDigit from '../draw/CountdownDigit.vue';
import NameReel from '../draw/NameReel.vue';
import WinnerReveal from '../draw/WinnerReveal.vue';
import WinnersBoard from '../draw/WinnersBoard.vue';
import { prefersReducedMotion } from '../draw/motionPreference.ts';
import { LAND_MS, shuffled } from '../draw/timeline.ts';
import { useCountdown } from '../draw/useCountdown.ts';
import { maskName } from '@macs/shared';
import { DEMO_NAMES, DEMO_PRIZES } from './sample.ts';

/** A pretend draw in the browser: made-up names, no account, nothing is sent or saved. */
const emit = defineEmits<{ reveal: [] }>();

const pool = ref(shuffled(DEMO_NAMES));
const winners = ref<string[]>([]);
const state = ref<'idle' | 'count' | 'spin' | 'result' | 'final'>('idle');
const calm = ref(false);
const reel = useTemplateRef<InstanceType<typeof NameReel>>('reel');
const { count, run } = useCountdown();
let gone = false;
let steadyAt = 0;
let finishWait = () => {};
let timer = 0;

const running = computed(() => state.value === 'count' || state.value === 'spin');
const done = computed(() => winners.value.length === DEMO_PRIZES.length);
const prize = computed(
  () => DEMO_PRIZES[winners.value.length - (state.value === 'result' ? 1 : 0)] ?? DEMO_PRIZES[0]!,
);
const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    finishWait = resolve;
    timer = window.setTimeout(resolve, ms);
  });

async function draw(): Promise<void> {
  // A double click must not run through the closing screen.
  if (running.value || performance.now() < steadyAt) return;
  steadyAt = performance.now() + 500;
  if (done.value && state.value === 'result') {
    state.value = 'final';
    emit('reveal');
    return;
  }
  if (done.value) {
    winners.value = [];
    pool.value = shuffled(DEMO_NAMES);
    state.value = 'idle';
    return;
  }
  const [winner, ...rest] = shuffled(pool.value);
  state.value = 'count';
  calm.value = prefersReducedMotion();
  if (calm.value) {
    await wait(1200);
  } else {
    await run(3000);
    if (gone) return;
    state.value = 'spin';
    await nextTick();
    reel.value?.spin(pool.value.map(maskName));
    await wait(2200);
    await reel.value?.land(maskName(winner!), LAND_MS);
    await wait(900);
  }
  if (gone) return;
  pool.value = rest;
  winners.value = [...winners.value, winner!];
  state.value = 'result';
  emit('reveal');
}

onBeforeUnmount(() => {
  gone = true;
  window.clearTimeout(timer);
  finishWait();
});
</script>

<template>
  <div class="demo">
    <p v-if="state !== 'final'" class="prize">{{ prize }}</p>
    <div class="area">
      <p v-if="running && calm" class="calm">Çekiliş yapılıyor</p>
      <CountdownDigit v-else-if="state === 'count'" :value="count" />
      <NameReel v-else-if="state === 'spin'" ref="reel" />
      <WinnersBoard
        v-else-if="state === 'final'"
        :winners="
          winners.map((name, i) => ({ sequenceNumber: i + 1, name, prizeName: DEMO_PRIZES[i]! }))
        "
      />
      <WinnerReveal
        v-else-if="state === 'result'"
        :winners="[{ sequenceNumber: winners.length, name: winners.at(-1)! }]"
      />
      <div v-else>
        <p class="question">Kim kazanacak?</p>
        <p class="calm">{{ pool.length }} örnek katılımcı</p>
      </div>
    </div>
    <button class="btn btn-draw" type="button" :disabled="running" @click="draw">
      {{
        running
          ? 'Çekiliyor…'
          : done
            ? state === 'final'
              ? 'Baştan başla'
              : 'Kazananları göster'
            : winners.length
              ? 'Sıradaki ödülü çek'
              : 'Deneme çekilişi yap'
      }}
    </button>
    <p class="note">Adlar uydurmadır, hiçbir şey kaydedilmez.</p>
    <p class="sr-only" aria-live="polite">
      {{ state === 'result' ? `${prize} kazananı: ${winners.at(-1)}` : '' }}
    </p>
  </div>
</template>

<style scoped>
.demo {
  display: grid;
  gap: var(--s4);
  justify-items: center;
  width: 100%;
  min-width: 0;
  text-align: center;
}
.prize {
  font-size: clamp(var(--text-xl), 3.5vw, 3.5rem);
  font-weight: 700;
  line-height: 1.25;
}
.area {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: calc(var(--reel-row, clamp(3.5rem, 9vh, 8.5rem)) * 5);
}
.question {
  font-size: clamp(2.25rem, 1.5rem + 3.5vw, 6rem);
  font-weight: 800;
  line-height: 1.2;
}
.calm {
  font-size: var(--text-xl);
}
.calm,
.note {
  color: var(--on-dark-muted);
}
.note {
  font-size: var(--text-sm);
}
</style>
