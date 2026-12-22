<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { Copy, MonitorUp, Volume2, VolumeX } from '@lucide/vue';
import {
  LIMITS,
  type DrawResponse,
  type EventDetail,
  type PresentationLink,
  type ResultsResponse,
  type Winner,
} from '@macs/shared';
import AppDialog from '../components/AppDialog.vue';
import CountdownDigit from '../features/draw/CountdownDigit.vue';
import NameReel from '../features/draw/NameReel.vue';
import PrizeWinners from '../features/draw/PrizeWinners.vue';
import WinnerReveal from '../features/draw/WinnerReveal.vue';
import WinnersBoard from '../features/draw/WinnersBoard.vue';
import { prefersReducedMotion } from '../features/draw/motionPreference.ts';
import {
  drawErrorAction,
  latestBatch,
  pendingDraws,
  type PendingDraw,
} from '../features/draw/pendingDraw.ts';
import { createSound } from '../features/draw/sound.ts';
import { countdownMs, revealSchedule, type DrawUiState } from '../features/draw/timeline.ts';
import { useCountdown } from '../features/draw/useCountdown.ts';
import WinterScene from '../features/winter/WinterScene.vue';
import { api, ApiError } from '../lib/api.ts';

const props = defineProps<{ id: string }>();
const router = useRouter();

const event = ref<EventDetail | null>(null);
const winners = ref<Winner[]>([]);
const batch = ref<Winner[]>([]);
const state = ref<DrawUiState>('IDLE');
const loadError = ref('');
const message = ref('');
const announcement = ref('');
const drawAll = ref(false);
const unanswered = ref(false);
const busy = ref(false);
const calm = ref(false);
const confirming = ref(false);
const link = ref('');
const linkNote = ref('');
const linkBusy = ref(false);
const soundBusy = ref(false);
const nextButton = useTemplateRef<HTMLButtonElement>('nextButton');
const reel = useTemplateRef<InstanceType<typeof NameReel>>('reel');
const scene = useTemplateRef('scene');
const title = useTemplateRef('title');
const countdown = useCountdown();
const count = countdown.count;

const pending = pendingDraws(props.id, () => window.sessionStorage);
const sound = createSound();
const base = `/events/${props.id}`;
const PROJECTOR_CATCH_UP_MS = 3000;
/** Between two draws of a series. The projector shows the name about two seconds later than this page. */
const SERIES_PAUSE_MS = 5500;

const response = shallowRef<DrawResponse | null>(null);
const settling = ref(false);
/** Draws still to come in a series started with one click. Each is a normal draw of its own. */
const seriesLeft = ref(0);
let seriesPrize = '';
// A double click on one button must not press the one that replaces it.
let steadyAt = 0;
let timers: (() => void)[] = [];
let gone = false;

const prize = computed(() => event.value?.prizes.find((p) => p.id === event.value?.activePrizeId));
const nothingLeft = computed(
  () => !!event.value && (!prize.value || event.value.remainingParticipants === 0),
);
const allCount = computed(() => {
  if (!prize.value || !event.value) return 1;
  return Math.min(
    prize.value.quantity - prize.value.drawn,
    event.value.remainingParticipants,
    LIMITS.winnersPerDraw,
  );
});
const animating = computed(() => state.value === 'PLAYING' || state.value === 'REVEALING');
const idle = computed(() => state.value === 'IDLE' || state.value === 'RESULT');
const soundOn = computed(() => !!event.value?.soundEnabled);
const finished = computed(
  () => event.value?.status === 'COMPLETED' || event.value?.status === 'ARCHIVED',
);
const history = computed(() =>
  [...winners.value]
    .sort((a, b) => b.sequenceNumber - a.sequenceNumber)
    .map((w) => ({ ...w, detail: w.sharesName ? w.externalId : null })),
);
const revealed = computed(() =>
  batch.value.map((w) => ({
    sequenceNumber: w.sequenceNumber,
    name: w.name,
    // Only worth the room when someone else could be mistaken for the winner.
    detail: w.sharesName ? (w.externalId ?? 'Aynı adda başka katılımcı var') : null,
  })),
);
const stagePrize = computed(() => {
  if (state.value === 'RESULT' || animating.value)
    return response.value?.winners[0]?.prizeName ?? batch.value[0]?.prizeName;
  return prize.value?.name;
});
const onStage = computed(() => {
  const id =
    batch.value[0]?.prizeId ?? (animating.value ? response.value?.winners[0]?.prizeId : undefined);
  return event.value?.prizes.find((p) => p.id === (id ?? event.value?.activePrizeId));
});
const stageProgress = computed(() =>
  onStage.value ? `${onStage.value.drawn} / ${onStage.value.quantity} çekildi` : '',
);
const series = computed(() =>
  onStage.value && onStage.value.quantity > 1
    ? history.value.filter((w) => w.prizeId === onStage.value!.id).reverse()
    : null,
);

watch(count, (value) => {
  if (value && soundOn.value) sound.count();
});

/**
 * Browsers slow a long chain of timers in a background tab down to one a minute. The message in between
 * ends the chain, so a series keeps its pace while the organizer looks at the projector's tab.
 */
function later(run: () => void, ms: number): void {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    port1.close();
    run();
  };
  const timer = window.setTimeout(() => port2.postMessage(null), ms);
  timers.push(() => {
    window.clearTimeout(timer);
    port1.close();
  });
}
function clearTimers(): void {
  timers.forEach((cancel) => cancel());
  timers = [];
}

/** Returns false when there is nothing left to draw here: not started yet, or already finished. */
function applyResults(data: ResultsResponse): boolean {
  const status = data.event.status;
  if (status === 'DRAFT') {
    void router.replace({ name: 'setup', params: { id: props.id } });
    return false;
  }
  event.value = data.event;
  winners.value = data.winners;
  if (finished.value) pending.clear();
  return !finished.value;
}

/**
 * Saved but not yet revealed, after a refresh or from another tab: put the winners on the stage and
 * let the projector follow, so no name turns up in the list before it was announced.
 */
function showPending(data: ResultsResponse): void {
  if (!data.pendingRequestId) return;
  void postReveal(data.pendingRequestId);
  if (finished.value) return;
  batch.value = latestBatch(data.winners, data.pendingRequestId);
  state.value = 'RESULT';
  announce();
  settle();
}

/** All winners except those of a draw that is not revealed yet. */
function announced({ winners, pendingRequestId }: ResultsResponse): Winner[] {
  if (!pendingRequestId) return winners;
  const hidden = new Set(latestBatch(winners, pendingRequestId));
  return winners.filter((w) => !hidden.has(w));
}

/** The answer to a draw or a setting counts the winners drawn on another device, but does not name them. */
async function catchUp(): Promise<void> {
  if (event.value?.winnerCount === winners.value.length) return;
  try {
    const data = await api<ResultsResponse>(`${base}/results`);
    if (!gone && !animating.value) winners.value = announced(data);
  } catch {
    /* the closing screen asks again */
  }
}

/** After a refused or lost request: show where the event really stands. */
async function refresh(): Promise<void> {
  const data = await api<ResultsResponse>(`${base}/results`);
  applyResults(data);
  showPending(data);
}

async function load(): Promise<void> {
  loadError.value = '';
  try {
    const data = await api<ResultsResponse>(`${base}/results`);
    if (gone) return;
    if (!applyResults(data)) return showPending(data);
    const unfinished = pending.load();
    if (unfinished && unfinished.body.revision !== data.event.revision) {
      // Its winners stay out of the list until the answer to the same request reveals them.
      winners.value = announced(data);
      return await send(unfinished);
    }
    if (unfinished) {
      // Every draw raises the revision, so this one was never made. It must not start without a click.
      pending.clear();
      message.value =
        'Yarım kalan çekiliş yapılmadı, kimse seçilmedi. Hazır olduğunuzda yeniden başlatın.';
    }
    showPending(data);
  } catch (error) {
    loadError.value = error instanceof ApiError ? error.message : 'Etkinlik yüklenemedi.';
  }
}

function draw(): void {
  if (busy.value || soundBusy.value || !event.value || performance.now() < steadyAt) return;
  const existing = pending.load();
  if (!existing && !prize.value) return;
  if (soundOn.value) sound.unlock();
  if (existing) return void send(existing);
  seriesLeft.value = drawAll.value ? allCount.value - 1 : 0;
  seriesPrize = prize.value!.id;
  drawOne();
}

function drawOne(): void {
  if (!event.value || !prize.value) return;
  void send(pending.begin({ revision: event.value.revision, prizeId: prize.value.id, count: 1 }));
}

async function send(request: PendingDraw): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  unanswered.value = false;
  message.value = '';
  announcement.value = '';
  batch.value = [];
  response.value = null;
  state.value = 'REQUESTING';
  try {
    const result = await api<DrawResponse>(`${base}/draw`, {
      method: 'POST',
      body: request.body,
      headers: { 'Idempotency-Key': request.key },
      timeoutMs: 15_000,
    });
    // A cut-off body is not an answer.
    if (!result?.winners?.length) throw new ApiError('NETWORK', 'Sunucudan eksik yanıt geldi.', 0);
    pending.clear();
    if (!gone) await play(result);
  } catch (error) {
    if (gone) return;
    state.value = 'IDLE';
    busy.value = false;
    await fail(error);
  }
}

async function fail(error: unknown): Promise<void> {
  const known = error instanceof ApiError ? error : null;
  const action = known ? drawErrorAction(known.code, known.status) : 'retry';
  if (action === 'login') return;
  if (action === 'retry') {
    unanswered.value = true;
    message.value = `${known?.message ?? 'Beklenmeyen bir sorun oluştu.'} Tekrar denemek güvenlidir, aynı çekiliş iki kez yapılmaz.`;
    return;
  }
  pending.clear();
  seriesLeft.value = 0;
  message.value = `${known!.message} Güncel durum yüklendi.`;
  try {
    await refresh();
  } catch {
    message.value = `${known!.message} Sayfayı yenileyin.`;
  }
}

async function play(result: DrawResponse): Promise<void> {
  response.value = result;
  const fresh = new Set(result.winners.map((w) => w.drawId + w.sequenceNumber));
  winners.value = winners.value.filter((w) => !fresh.has(w.drawId + w.sequenceNumber));
  if (result.revealInMs <= 0) return reveal();

  state.value = 'PLAYING';
  calm.value = prefersReducedMotion();
  if (calm.value) return later(reveal, result.revealInMs);

  const revealAt = performance.now() + result.revealInMs;
  await countdown.run(countdownMs(result.revealInMs, result.event.animationMs));
  await nextTick();
  if (gone || !reel.value) return;
  reel.value.spin(result.reelNames);
  const { landAfterMs, landMs } = revealSchedule(revealAt - performance.now());
  later(async () => {
    await reel.value?.land(result.winners[0]!.name, landMs);
    if (gone || state.value !== 'PLAYING') return;
    state.value = 'REVEALING';
    if (soundOn.value) sound.land();
    later(reveal, 900);
  }, landAfterMs);
}

function reveal(): void {
  const result = response.value;
  if (!result) return;
  clearTimers();
  countdown.stop();
  batch.value = [...result.winners].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const known = new Set(winners.value.map((w) => w.sequenceNumber));
  winners.value = [...winners.value, ...batch.value.filter((w) => !known.has(w.sequenceNumber))];
  event.value = result.event;
  void catchUp();
  drawAll.value = false;
  state.value = 'RESULT';
  scene.value?.burst();
  busy.value = false;
  steadyAt = performance.now() + 500;
  announce();
  settle();
  void nextTick(() => nextButton.value?.focus({ preventScroll: true }));
}

/** The projector polls once a second, then lands its reel: the next draw waits until it has caught up. */
function settle(): void {
  settling.value = true;
  const pause = seriesLeft.value > 0 ? SERIES_PAUSE_MS : PROJECTOR_CATCH_UP_MS;
  later(async () => {
    settling.value = false;
    // Another tab may have finished this prize: a series never runs on into the next one.
    if (prize.value?.id !== seriesPrize) seriesLeft.value = 0;
    seriesLeft.value = Math.min(seriesLeft.value, allCount.value);
    if (seriesLeft.value > 0) {
      seriesLeft.value -= 1;
      return drawOne();
    }
    await nextTick();
    if (document.activeElement === document.body) nextButton.value?.focus({ preventScroll: true });
  }, pause);
}

function announce(): void {
  const names = batch.value.map((w) => w.name).join(', ');
  announcement.value = `${batch.value[0]?.prizeName ?? ''} kazananı: ${names}`;
}

async function postReveal(requestId: string): Promise<void> {
  try {
    await api(`${base}/reveal`, { method: 'POST', body: { requestId } });
  } catch {
    /* the projector reveals on its own at the scheduled time */
  }
}

function next(): void {
  if (performance.now() < steadyAt) return;
  steadyAt = performance.now() + 300;
  batch.value = [];
  response.value = null;
  announcement.value = '';
  message.value = '';
  state.value = 'IDLE';
}

function askToFinish(): void {
  seriesLeft.value = 0;
  confirming.value = true;
}

/** The hall is watching this screen, so it ends on the winners and not on the admin pages. */
async function complete(): Promise<void> {
  if (busy.value || !event.value) return;
  busy.value = true;
  message.value = '';
  try {
    const data = await api<{ event: EventDetail }>(`${base}/complete`, {
      method: 'POST',
      body: { revision: event.value.revision },
    });
    event.value = data.event;
    scene.value?.burst();
    // Someone may have drawn on another device, even a moment ago. A short list must not pass for the final one.
    if (data.event.winnerCount !== winners.value.length) await load();
    announcement.value = `Kazananlar: ${history.value.map((w) => w.name).join(', ')}`;
    await nextTick();
    title.value?.focus();
  } catch (error) {
    message.value = error instanceof ApiError ? error.message : 'Çekiliş tamamlanamadı.';
    try {
      await refresh();
      if (finished.value) message.value = '';
    } catch {
      /* the message above already asks to try again */
    }
  } finally {
    confirming.value = false;
    busy.value = false;
  }
}

async function toggleSound(): Promise<void> {
  if (!event.value || soundBusy.value) return;
  const enabled = !event.value.soundEnabled;
  if (enabled) sound.unlock();
  soundBusy.value = true;
  try {
    const data = await api<{ event: EventDetail }>(base, {
      method: 'PATCH',
      body: { soundEnabled: enabled },
    });
    // Keep the counters on screen as they are while a result is still hidden.
    if (busy.value) return;
    event.value = data.event;
    void catchUp();
  } catch (error) {
    message.value = error instanceof ApiError ? error.message : 'Ses ayarı kaydedilemedi.';
  } finally {
    soundBusy.value = false;
  }
}

async function createLink(): Promise<string> {
  const data = await api<PresentationLink>(`${base}/presentation-access`, { method: 'POST' });
  link.value = new URL(data.path, window.location.origin).href;
  return link.value;
}

/** A new link for every click: an older one may have expired or been revoked in another tab. */
async function openPresentation(): Promise<void> {
  // Opened inside the click so popup blockers allow it; the opener is cut before navigating.
  const target = window.open('', '_blank');
  if (target) target.opener = null;
  linkBusy.value = true;
  try {
    const url = await createLink();
    if (target) {
      target.location.replace(url);
      linkNote.value = '';
    } else {
      linkNote.value = 'Tarayıcı yeni pencereyi engelledi. Bağlantıyı elle açın:';
    }
  } catch (error) {
    target?.close();
    linkNote.value = error instanceof ApiError ? error.message : 'Bağlantı oluşturulamadı.';
  } finally {
    linkBusy.value = false;
  }
}

async function copyLink(): Promise<void> {
  linkBusy.value = true;
  try {
    const url = await createLink();
    try {
      await navigator.clipboard.writeText(url);
      linkNote.value = 'Bağlantı kopyalandı. 24 saat geçerli.';
    } catch {
      linkNote.value = 'Kopyalanamadı. Bağlantıyı seçip kopyalayın:';
    }
  } catch (error) {
    linkNote.value = error instanceof ApiError ? error.message : 'Bağlantı oluşturulamadı.';
  } finally {
    linkBusy.value = false;
  }
}

async function revokeLinks(): Promise<void> {
  linkBusy.value = true;
  try {
    await api(`${base}/presentation-access`, { method: 'DELETE' });
    link.value = '';
    linkNote.value = 'Tüm sunum bağlantıları iptal edildi.';
  } catch (error) {
    linkNote.value = error instanceof ApiError ? error.message : 'Bağlantılar iptal edilemedi.';
  } finally {
    linkBusy.value = false;
  }
}

function onKey(keyboard: KeyboardEvent): void {
  if (keyboard.repeat && (keyboard.key === 'Enter' || keyboard.key === ' ')) {
    // A held key must not walk from one button to the next.
    if ((keyboard.target as HTMLElement).closest('button')) keyboard.preventDefault();
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey);
  void load();
});
onBeforeUnmount(() => {
  gone = true;
  clearTimers();
  sound.close();
  window.removeEventListener('keydown', onKey);
});
</script>

<template>
  <div class="stage on-dark">
    <WinterScene ref="scene" fixed />
    <div class="bar">
      <div class="lead">
        <img src="/macs-logo.png" width="64" height="64" alt="MACS" />
        <RouterLink
          class="btn btn-quiet"
          :to="event?.status === 'READY' ? { name: 'setup', params: { id } } : { name: 'admin' }"
        >
          {{ event?.status === 'READY' ? 'Hazırlık' : 'Çekilişler' }}
        </RouterLink>
      </div>
      <div v-if="event" class="tools">
        <button
          v-if="!finished"
          class="btn btn-quiet"
          type="button"
          :aria-pressed="soundOn"
          :disabled="soundBusy || busy || seriesLeft > 0"
          @click="toggleSound"
        >
          <component :is="soundOn ? Volume2 : VolumeX" :size="18" aria-hidden="true" />
          {{ soundOn ? 'Ses açık' : 'Ses kapalı' }}
        </button>
        <button
          class="btn btn-secondary"
          type="button"
          :disabled="linkBusy"
          @click="openPresentation"
        >
          <MonitorUp :size="18" aria-hidden="true" /> Sunum ekranını aç
        </button>
        <button class="btn btn-quiet" type="button" :disabled="linkBusy" @click="copyLink">
          <Copy :size="18" aria-hidden="true" /> Bağlantıyı kopyala
        </button>
        <button class="btn btn-quiet" type="button" :disabled="linkBusy" @click="revokeLinks">
          Bağlantıları iptal et
        </button>
      </div>
    </div>
    <div v-if="linkNote" class="link-note" role="status">
      <p>{{ linkNote }}</p>
      <input
        v-if="link && linkNote.endsWith(':')"
        class="input link-input"
        readonly
        :value="link"
        aria-label="Sunum bağlantısı"
        @focus="($event.target as HTMLInputElement).select()"
      />
    </div>

    <div v-if="loadError" class="center">
      <p class="notice notice-error" role="alert">{{ loadError }}</p>
      <button class="btn btn-secondary" type="button" @click="load">Tekrar dene</button>
    </div>
    <p v-else-if="!event" class="center muted-dark" role="status">Yükleniyor…</p>

    <template v-else-if="finished">
      <h1 ref="title" tabindex="-1">{{ event.name }}</h1>
      <WinnersBoard class="closing" :winners="history" />
      <RouterLink class="btn btn-secondary" :to="{ name: 'results', params: { id } }">
        Sonuç listesi ve CSV
      </RouterLink>
    </template>

    <div v-else class="main">
      <header class="titles">
        <h1>{{ event.name }}</h1>
        <p v-if="stagePrize" class="prize">
          <strong>{{ stagePrize }}</strong>
          <span class="num muted-dark">{{ stageProgress }}</span>
        </p>
        <p v-else class="prize"><strong>Tüm ödüller çekildi</strong></p>
      </header>

      <div class="stage-row" :class="{ multi: series }">
        <div class="area">
          <p v-if="animating && calm" class="calm" role="status">Çekiliş yapılıyor</p>
          <CountdownDigit v-else-if="animating && count" :value="count" />
          <NameReel
            v-else-if="animating"
            ref="reel"
            class="area-reel"
            @tick="soundOn && sound.tick()"
          />
          <WinnerReveal v-else-if="state === 'RESULT'" :winners="revealed" />
          <p v-else class="calm">
            {{
              state === 'REQUESTING'
                ? 'Sonuç kaydediliyor…'
                : nothingLeft
                  ? 'Çekilecek kimse ya da ödül kalmadı'
                  : 'Çekiliş için hazır'
            }}
          </p>
        </div>
        <PrizeWinners
          v-if="series?.length && onStage"
          :prize="onStage.name"
          :quantity="onStage.quantity"
          :drawn="series.length"
          :winners="series"
        />
      </div>

      <p v-if="message" class="notice notice-warning message" role="alert">{{ message }}</p>

      <div class="actions">
        <template v-if="unanswered">
          <button key="retry" class="btn btn-draw" type="button" :disabled="busy" @click="draw">
            Tekrar dene
          </button>
        </template>
        <template v-else-if="state === 'RESULT' && !nothingLeft">
          <button
            key="next"
            ref="nextButton"
            class="btn btn-draw"
            type="button"
            :disabled="settling"
            @click="next"
          >
            Sıradaki çekiliş
          </button>
          <p class="muted-dark">
            {{
              seriesLeft
                ? `Sıradaki kazanan birazdan çekiliyor, kalan: ${seriesLeft}`
                : settling
                  ? 'Sonuç sunum ekranına yansıyor…'
                  : `Sıradaki ödül: ${prize?.name}`
            }}
          </p>
        </template>
        <button
          v-else-if="nothingLeft && idle"
          key="complete"
          ref="nextButton"
          class="btn btn-draw"
          type="button"
          :disabled="busy || settling"
          @click="complete"
        >
          Kazananları göster
        </button>
        <template v-else>
          <fieldset v-if="allCount > 1 && !busy" class="count">
            <legend class="sr-only">Bu çekilişte kazanan sayısı</legend>
            <label><input v-model="drawAll" type="radio" :value="false" /> 1 kazanan</label>
            <label>
              <input v-model="drawAll" type="radio" :value="true" />
              <span
                >Kalanların hepsi, sırayla (<span class="num">{{ allCount }}</span
                >)</span
              >
            </label>
          </fieldset>
          <button key="draw" class="btn btn-draw" type="button" :disabled="busy" @click="draw">
            {{ busy ? 'Çekiliyor…' : 'Çekilişi başlat' }}
          </button>
        </template>
        <button v-if="seriesLeft" class="btn btn-quiet" type="button" @click="seriesLeft = 0">
          Sırayı durdur
        </button>
        <p class="muted-dark">
          Kalan katılımcı: <span class="num">{{ event.remainingParticipants }}</span>
        </p>
      </div>

      <div v-if="event.status === 'ACTIVE' && idle && !nothingLeft && !unanswered" class="finish">
        <button class="btn btn-quiet" type="button" :disabled="busy" @click="askToFinish">
          Çekilişi erken bitir
        </button>
      </div>

      <AppDialog
        v-if="confirming"
        title="Çekiliş erken bitirilsin mi?"
        :busy="busy"
        @close="confirming = false"
      >
        <p>Çekilmemiş ödüller çekilmeden kalır. Bu işlem geri alınamaz.</p>
        <div class="dialog-actions">
          <button
            class="btn btn-secondary"
            type="button"
            :disabled="busy"
            @click="confirming = false"
          >
            Vazgeç
          </button>
          <button class="btn btn-danger" type="button" :disabled="busy" @click="complete">
            Erken bitir
          </button>
        </div>
      </AppDialog>
    </div>

    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
  </div>
</template>

<style scoped>
.stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--s4);
  min-height: 100dvh;
  padding: var(--s3) var(--s4) var(--s7);
  position: relative;
  background: var(--navy-900);
  color: var(--on-dark);
}
.stage > :not(.scene, dialog) {
  position: relative;
  z-index: 1;
}
.bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--s2);
  width: 100%;
}
.lead {
  display: flex;
  align-items: center;
  gap: var(--s2);
}
.main {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: var(--s4);
  width: 100%;
  min-width: 0;
}
.closing {
  margin-block: auto;
}
.tools {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}
.link-note {
  display: grid;
  gap: var(--s2);
  width: min(100%, 40rem);
  color: var(--on-dark-muted);
  text-align: center;
}
.link-input {
  color: var(--text);
}
.center {
  display: grid;
  gap: var(--s4);
  justify-items: center;
  margin-block: auto;
}
.muted-dark {
  color: var(--on-dark-muted);
}
.titles {
  display: grid;
  gap: var(--s2);
  max-width: 100%;
  text-align: center;
  overflow-wrap: anywhere;
}
.prize {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: baseline;
  gap: var(--s1) var(--s4);
  font-size: var(--text-xl);
  line-height: 1.3;
}
.prize span {
  font-size: var(--text-md);
}
.stage-row {
  position: relative;
  display: grid;
  gap: var(--s4);
  justify-items: center;
  width: 100%;
}
/* Equal room on both sides: the stage stays in the exact middle, with or without the list. */
@media (min-width: 60rem) {
  .multi {
    --side: clamp(13rem, 20vw, 22rem);
    padding-inline: calc(var(--side) + var(--s5));
  }
}
.area {
  display: flex;
  align-items: center;
  justify-content: center;
  width: min(100%, 62rem);
  min-height: calc(clamp(3.5rem, 9vh, 8.5rem) * 5); /* five reel rows, no jump */
}
.calm {
  font-size: var(--text-xl);
  color: var(--on-dark-muted);
  text-align: center;
}
.message {
  width: min(100%, 40rem);
}
.actions {
  display: grid;
  gap: var(--s3);
  justify-items: center;
  text-align: center;
}
.btn-draw {
  min-width: min(20rem, 100%);
}
.count {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--s2) var(--s5);
  margin: 0;
  padding: 0;
  border: 0;
}
.count label {
  display: inline-flex;
  align-items: center;
  gap: var(--s2);
  min-height: var(--tap);
}
.count input {
  width: 1.25rem;
  height: 1.25rem;
  accent-color: var(--accent);
}
.finish {
  margin-top: auto;
}
@media (max-width: 40rem) {
  .bar {
    justify-content: center;
  }
  .lead {
    width: 100%;
  }
  .lead img {
    width: 48px;
    height: 48px;
  }
  .tools {
    justify-content: center;
    gap: var(--s1);
  }
  .tools .btn,
  .lead .btn {
    padding-inline: var(--s3);
    font-size: var(--text-sm);
  }
  .area {
    min-height: calc(clamp(3.25rem, 7.5vh, 8.5rem) * 5);
  }
  .area-reel {
    --reel-row: clamp(3.25rem, 7.5vh, 8.5rem);
  }
}
.dialog-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: end;
  gap: var(--s2);
  margin-top: var(--s5);
}
</style>
