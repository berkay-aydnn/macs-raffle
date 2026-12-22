<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { Maximize } from '@lucide/vue';
import { maskName, type PresentationState, type PresentationWinner } from '@macs/shared';
import CountdownDigit from '../features/draw/CountdownDigit.vue';
import NameReel from '../features/draw/NameReel.vue';
import PrizeWinners from '../features/draw/PrizeWinners.vue';
import WinnerReveal from '../features/draw/WinnerReveal.vue';
import WinnersBoard from '../features/draw/WinnersBoard.vue';
import { prefersReducedMotion } from '../features/draw/motionPreference.ts';
import { countdownMs, LAND_MS, type DrawUiState } from '../features/draw/timeline.ts';
import { useCountdown } from '../features/draw/useCountdown.ts';
import WinterScene from '../features/winter/WinterScene.vue';
import { stageStep } from '../features/presentation/polling.ts';
import { usePresentationPoll } from '../features/presentation/usePresentationPoll.ts';
import { useProjectorScreen } from '../features/presentation/useProjectorScreen.ts';

const props = defineProps<{ id: string }>();
const reel = useTemplateRef<InstanceType<typeof NameReel>>('reel');
const scene = useTemplateRef('scene');
const { count, run: countDown, stop: stopCount } = useCountdown();

const view = shallowRef<PresentationState | null>(null);
const stage = ref<DrawUiState>('IDLE');
const calm = ref(false);
const announcement = ref('');
let shownKey: string | null = null;
let spinningKey: string | null = null;
let turn = 0;
let timer = 0;

function show(): void {
  stage.value = 'RESULT';
  scene.value?.burst();
  const latest = view.value?.latest ?? [];
  announcement.value = `${latest[0]?.prizeName ?? ''} kazananı: ${latest.map((w) => w.name).join(', ')}`;
}

async function apply(next: PresentationState): Promise<void> {
  view.value = next;
  if (next.phase === 'idle') {
    turn += 1;
    spinningKey = null;
    stage.value = 'IDLE';
    return;
  }
  const step = stageStep(next, shownKey, spinningKey);
  if (step === 'keep') return;
  const current = ++turn;
  window.clearTimeout(timer);
  stopCount();

  if (step === 'spin') {
    spinningKey = next.drawKey;
    calm.value = prefersReducedMotion();
    announcement.value = '';
    stage.value = 'PLAYING';
    if (calm.value) return;
    await countDown(countdownMs(next.revealInMs, next.animationMs));
    await nextTick();
    if (current === turn) reel.value?.spin(next.reelNames);
    return;
  }

  shownKey = next.drawKey;
  spinningKey = null;
  const name = next.latest[0]?.name;
  if (step === 'show' || !name || !reel.value) return show();
  // Same short form as the decoys, so the slowing reel does not give the winner away by its shape.
  await reel.value.land(maskName(name), LAND_MS);
  if (current !== turn) return;
  stage.value = 'REVEALING';
  timer = window.setTimeout(show, 900);
}

const { invalid, offline } = usePresentationPoll(props.id, (state) => void apply(state));
const { fullscreen, still, canFullscreen, enterFullscreen } = useProjectorScreen();

const animating = computed(() => stage.value === 'PLAYING' || stage.value === 'REVEALING');
const latest = computed(() => view.value?.latest ?? []);
const winners = computed(() =>
  latest.value.map((w) => ({
    sequenceNumber: w.sequenceNumber,
    name: w.name,
    detail: w.hint && `…${w.hint}`,
  })),
);
const listed = (w: PresentationWinner) => ({ ...w, detail: w.hint && `…${w.hint}` });
/** For the closing screen only: during the raffle the stage belongs to one draw. */
const everyone = computed(() => [...latest.value, ...(view.value?.recent ?? [])].map(listed));
/** Several winners for one prize are drawn one by one; those already announced gather at the side. */
const series = computed(() => {
  const prize = view.value?.prize;
  if (!prize || prize.quantity < 2) return null;
  // Known to this page, but still on the reel.
  const landing = view.value?.phase === 'result' && animating.value ? latest.value.length : 0;
  const drawn = prize.drawn - landing;
  // Another prize may have the same name: only the newest `drawn` belong to this one.
  const winners = everyone.value
    .filter((w) => w.prizeName === prize.name)
    .sort((a, b) => b.sequenceNumber - a.sequenceNumber)
    .slice(landing, prize.drawn)
    .reverse();
  return { ...prize, drawn, winners };
});
const finished = computed(
  () => view.value?.status === 'COMPLETED' || view.value?.status === 'ARCHIVED',
);

const closing = computed(() => finished.value && !animating.value && everyone.value.length > 0);
watch(closing, (now) => now && scene.value?.burst());

onBeforeUnmount(() => {
  turn += 1;
  window.clearTimeout(timer);
});
</script>

<template>
  <div class="screen on-dark" :class="{ still }">
    <WinterScene ref="scene" fixed />
    <div v-if="invalid" class="center" role="alert">
      <h1>Sunum bağlantısı geçersiz</h1>
      <p class="sub">Bağlantının süresi dolmuş ya da iptal edilmiş olabilir.</p>
      <p class="sub">Etkinlik görevlisinden yeni bir bağlantı isteyin.</p>
    </div>

    <p v-else-if="!view" class="center sub" role="status">Bağlanılıyor…</p>

    <template v-else>
      <img class="logo" src="/macs-logo.png" width="96" height="96" alt="MACS" />
      <h1 class="event">{{ view.eventName }}</h1>

      <div v-if="closing" class="middle"><WinnersBoard :winners="everyone" /></div>
      <div v-else class="middle" :class="{ multi: series }">
        <template v-if="animating">
          <p class="prize">{{ view.prize?.name }}</p>
          <p v-if="calm" class="big" role="status">Çekiliş yapılıyor</p>
          <CountdownDigit v-else-if="count" :value="count" />
          <NameReel v-else ref="reel" />
        </template>
        <WinnerReveal
          v-else-if="stage === 'RESULT' && latest.length"
          :winners="winners"
          :prize-name="latest[0]!.prizeName"
        />
        <div v-else class="waiting">
          <template v-if="finished">
            <p class="big">Çekiliş tamamlandı</p>
            <p class="sub">
              <span class="num">{{ view.totalWinners }}</span> kazanan
            </p>
          </template>
          <p v-else-if="!view.prize" class="big">Çekiliş birazdan başlayacak</p>
          <template v-else>
            <p class="big">{{ view.prize.name }}</p>
            <p class="sub">
              <span class="num">{{ view.prize.drawn }} / {{ view.prize.quantity }}</span> çekildi
            </p>
            <p class="sub">
              Kalan katılımcı: <span class="num">{{ view.remainingParticipants }}</span>
            </p>
            <p class="sub">Çekiliş birazdan başlayacak</p>
          </template>
        </div>
        <PrizeWinners
          v-if="series && series.winners.length"
          :prize="series.name"
          :quantity="series.quantity"
          :drawn="series.drawn"
          :winners="series.winners"
        />
      </div>
    </template>

    <p v-if="offline && !invalid" class="offline" role="status">Bağlantı bekleniyor</p>
    <button
      v-if="canFullscreen && !fullscreen && !invalid"
      class="btn btn-secondary full"
      type="button"
      @click="enterFullscreen"
    >
      <Maximize :size="18" aria-hidden="true" /> Tam ekran
    </button>
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
  </div>
</template>

<style scoped>
.screen {
  --reel-row: clamp(3.5rem, 11vh, 11rem);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--s4);
  min-height: 100dvh;
  padding: var(--s5) var(--s4) var(--s8);
  background: var(--navy-900);
  position: relative;
  color: var(--on-dark);
  text-align: center;
}
.screen > :is(.center, .event, .middle) {
  position: relative;
  z-index: 1;
}
.still {
  cursor: none;
}
.center {
  display: grid;
  gap: var(--s4);
  margin-block: auto;
}
.event {
  max-width: 100%;
  font-size: clamp(var(--text-lg), 2.6vw, 3rem);
  overflow-wrap: anywhere;
}
.logo {
  position: relative;
  z-index: 1;
  width: 4rem;
  height: auto;
}
@media (min-width: 48rem) {
  .logo {
    position: absolute;
    top: var(--s5);
    left: var(--s5);
    width: clamp(4rem, 6vw, 7rem);
  }
  .event {
    max-width: calc(100% - 2 * clamp(5rem, 8vw, 10rem));
  }
}
.middle {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--s5);
  flex: 1;
  width: 100%;
}
/* Equal room on both sides: the stage stays in the exact middle, with or without the list. */
@media (min-width: 60rem) {
  .multi {
    --side: clamp(13rem, 20vw, 26rem);
    padding-inline: calc(var(--side) + var(--s5));
  }
}
.waiting {
  display: grid;
  gap: var(--s4);
  width: 100%;
}
.big {
  font-size: var(--text-stage);
  font-weight: 800;
  line-height: 1.2;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.prize {
  font-size: clamp(var(--text-xl), 3.5vw, 4rem);
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.sub {
  color: var(--on-dark-muted);
}
.sub {
  font-size: clamp(var(--text-lg), 2.4vw, 2.75rem);
}
.offline,
.full {
  position: fixed;
  z-index: 1;
  bottom: var(--s4);
}
.offline {
  left: var(--s4);
  color: var(--on-dark-muted);
}
.full {
  right: var(--s4);
  background: var(--navy-900);
}
.still .full {
  opacity: 0;
  pointer-events: none;
}
.still .full:focus-visible {
  opacity: 1;
}
</style>
