<script setup lang="ts">
import type { EventDetail } from '@macs/shared';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Maximize, Printer } from '@lucide/vue';
import QrCode from '../features/join/QrCode.vue';
import { useEventRefresh } from '../features/join/useEventRefresh.ts';
import { useProjectorScreen } from '../features/presentation/useProjectorScreen.ts';
import WinterScene from '../features/winter/WinterScene.vue';
import { api, ApiError } from '../lib/api.ts';
import { user } from '../lib/session.ts';

/** Stands on a tablet or laptop at the door, or is printed. */
const props = defineProps<{ id: string }>();
const route = useRoute();
const router = useRouter();
const event = ref<EventDetail | null>(null);
const loadError = ref('');
const offline = ref(false);
const { fullscreen, still, canFullscreen, enterFullscreen } = useProjectorScreen();
const link = computed(() =>
  event.value?.joinCode ? `${window.location.origin}/katil/${event.value.joinCode}` : '',
);

async function load(): Promise<void> {
  loadError.value = '';
  try {
    event.value = (await api<{ event: EventDetail }>(`/events/${props.id}`)).event;
  } catch (cause) {
    showFailure(cause);
  }
}
function showFailure(cause: unknown): void {
  if (cause instanceof ApiError && cause.code === 'UNAUTHENTICATED') {
    user.value = null;
    void router.push({ name: 'login', query: { devam: route.fullPath } });
    return;
  }
  loadError.value = cause instanceof ApiError ? cause.message : 'QR kodu yüklenemedi.';
}
onMounted(load);
useEventRefresh(
  props.id,
  () => event.value !== null,
  (fresh) => {
    event.value = fresh;
    offline.value = false;
  },
  (cause) => {
    // Without access the code may have been renewed: a dead code must not stay on the door.
    if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) {
      event.value = null;
      showFailure(cause);
    } else offline.value = true;
  },
);
const print = () => window.print();
</script>

<template>
  <div class="join-page qr-page on-dark" :class="{ still }">
    <WinterScene fixed />
    <div class="join-inner">
      <template v-if="loadError">
        <p role="alert">{{ loadError }}</p>
        <button class="btn btn-secondary" type="button" @click="load">Tekrar dene</button>
      </template>
      <p v-else-if="!event" role="status">Yükleniyor…</p>
      <template v-else-if="event.registrationOpen">
        <h1>{{ event.name }}</h1>
        <p class="call">Çekilişe katılmak için kodu telefonunuzla okutun</p>
        <div class="card"><QrCode :text="link" /></div>
        <p class="joined" role="status">
          <span class="num">{{ event.participantCount }}</span> kişi katıldı
        </p>
        <p v-if="offline" class="offline" role="status">
          Bağlantı yok; kod çalışır, sayı güncel olmayabilir.
        </p>
      </template>
      <template v-else>
        <h1>{{ event.name }}</h1>
        <p class="call">Kayıtlar kapandı</p>
        <p class="joined">
          <span class="num">{{ event.participantCount }}</span> kişi katıldı
        </p>
      </template>
    </div>
    <div v-if="event?.registrationOpen" class="tools">
      <button class="btn btn-secondary" type="button" @click="print">
        <Printer :size="18" aria-hidden="true" /> Yazdır
      </button>
      <button
        v-if="canFullscreen && !fullscreen"
        class="btn btn-secondary"
        type="button"
        @click="enterFullscreen"
      >
        <Maximize :size="18" aria-hidden="true" /> Tam ekran
      </button>
    </div>
  </div>
</template>

<style scoped>
.qr-page .join-inner {
  width: 100%;
  max-width: 60rem;
}
h1 {
  font-size: clamp(1.75rem, 1rem + 3vw, 4rem);
}
.call {
  color: var(--on-dark);
  font-size: clamp(1.25rem, 1rem + 1.6vw, 2.5rem);
}
.card {
  width: min(100%, 58vh);
  overflow: hidden;
  border-radius: var(--radius-card);
}
.joined {
  font-size: var(--text-xl);
}
.joined .num {
  color: var(--accent);
  font-weight: 700;
}
.tools {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--s2);
}
.still {
  cursor: none;
}
.still .tools:not(:focus-within) {
  opacity: 0;
}
@media print {
  .qr-page,
  .qr-page .call {
    background: none;
    color: #000;
  }
  .qr-page .scene,
  .tools,
  .offline,
  .joined {
    display: none;
  }
  .card {
    width: 15cm;
  }
}
</style>
