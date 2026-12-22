<script setup lang="ts">
import { LIMITS, type EventDetail, type EventStatus, type EventSummary } from '@macs/shared';
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { api, ApiError } from '../lib/api.ts';
import { user } from '../lib/session.ts';
import DemoStage from '../features/demo/DemoStage.vue';
import WinterScene from '../features/winter/WinterScene.vue';

const router = useRouter();
const scene = useTemplateRef('scene');
const events = ref<EventSummary[]>([]);
const loading = ref(false);
const loadError = ref('');
const creating = ref(false);
const saving = ref(false);
const name = ref('');
const description = ref('');
const createError = ref('');
const nameError = ref('');
const nameInput = useTemplateRef('nameInput');
const createButton = useTemplateRef('createButton');
const pageSize = 15;
const pages = ref({ current: 1, past: 1 });
let request: AbortController | undefined;

const statuses: Record<EventStatus, string> = {
  DRAFT: 'Taslak',
  READY: 'Kilitli',
  ACTIVE: 'Çekiliş sürüyor',
  COMPLETED: 'Tamamlandı',
  ARCHIVED: 'Arşivlendi',
};
const dates = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'medium',
  timeZone: 'Europe/Istanbul',
});
const groups = computed(() => {
  const isPast = (event: EventSummary) =>
    event.status === 'COMPLETED' || event.status === 'ARCHIVED';
  return [
    {
      key: 'current',
      title: 'Devam eden çekilişler',
      empty: 'Devam eden çekiliş yok.',
      events: events.value.filter((event) => !isPast(event)),
    },
    {
      key: 'past',
      title: 'Geçmiş çekilişler',
      empty: 'Geçmiş çekiliş yok.',
      events: events.value.filter(isPast),
    },
  ] as const;
});

async function loadEvents() {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  loading.value = true;
  loadError.value = '';
  try {
    const data = await api<{ events: EventSummary[] }>('/events', { signal: controller.signal });
    if (controller.signal.aborted) return;
    events.value = data.events;
    pages.value = { current: 1, past: 1 };
  } catch (cause) {
    if (!controller.signal.aborted) {
      loadError.value = cause instanceof ApiError ? cause.message : 'Çekilişler yüklenemedi.';
    }
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}

watch(
  user,
  (signedIn) => {
    if (signedIn) void loadEvents();
    else {
      request?.abort();
      events.value = [];
      creating.value = false;
      name.value = '';
      description.value = '';
      createError.value = '';
      nameError.value = '';
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => request?.abort());

function destination(status: EventStatus) {
  if (status === 'ACTIVE') return 'draw';
  if (status === 'COMPLETED' || status === 'ARCHIVED') return 'results';
  return 'setup';
}

async function openForm() {
  creating.value = true;
  await nextTick();
  nameInput.value?.focus();
}

async function closeForm() {
  creating.value = false;
  name.value = '';
  description.value = '';
  createError.value = '';
  nameError.value = '';
  await nextTick();
  createButton.value?.focus();
}

async function createEvent() {
  if (saving.value || !user.value) return;
  saving.value = true;
  createError.value = '';
  nameError.value = '';
  try {
    const { event } = await api<{ event: EventDetail }>('/events', {
      method: 'POST',
      body: { name: name.value.trim(), description: description.value.trim() },
    });
    if (user.value)
      await router.push({
        name: 'setup',
        params: { id: event.id },
        query: { adim: 'katilimcilar' },
      });
  } catch (cause) {
    createError.value = cause instanceof ApiError ? cause.message : 'Çekiliş oluşturulamadı.';
    nameError.value = cause instanceof ApiError ? (cause.fields.name ?? '') : '';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div v-if="!user">
    <section class="hero on-dark">
      <WinterScene ref="scene" />
      <div class="container hero-inner">
        <div class="intro prep-stack">
          <h1>MACS Çekiliş</h1>
          <p>Kış etkinliğimizin çekilişi burada yapılıyor. Hesap açmadan deneyin.</p>
          <div class="prep-actions">
            <RouterLink class="btn btn-draw" :to="{ name: 'demo' }">Demoyu tam ekran aç</RouterLink>
            <RouterLink class="btn btn-secondary" :to="{ name: 'login' }">Giriş yap</RouterLink>
          </div>
        </div>
        <div class="preview"><DemoStage @reveal="scene?.burst()" /></div>
      </div>
    </section>
    <section class="container rules prep-stack">
      <h2>Nasıl işler?</h2>
      <ul>
        <li>Katılımcı listesi çekilişten önce kilitlenir.</li>
        <li>Her kişi bir etkinlikte en fazla bir kez kazanır.</li>
        <li>Her çekiliş kayda alınır.</li>
      </ul>
    </section>
  </div>

  <div v-else class="prep-page event-home prep-stack">
    <div class="home-heading prep-actions">
      <h1>Çekilişler</h1>
      <button
        v-if="!creating"
        ref="createButton"
        class="btn btn-primary"
        type="button"
        @click="openForm"
      >
        Yeni çekiliş
      </button>
    </div>

    <form
      v-if="creating"
      class="new-event prep-stack"
      :aria-busy="saving"
      @submit.prevent="createEvent"
    >
      <div class="field">
        <label for="new-event-name">Çekiliş adı</label>
        <input
          id="new-event-name"
          ref="nameInput"
          v-model="name"
          class="input"
          required
          :maxlength="LIMITS.nameLength"
          :aria-invalid="Boolean(nameError)"
          :aria-describedby="nameError ? 'new-event-name-error' : undefined"
        />
        <span v-if="nameError" id="new-event-name-error" class="field-error">{{ nameError }}</span>
      </div>
      <div class="field">
        <label for="new-event-description">Açıklama (isteğe bağlı)</label>
        <input id="new-event-description" v-model="description" class="input" maxlength="1000" />
      </div>
      <p v-if="createError" class="notice notice-error" role="alert">{{ createError }}</p>
      <div class="prep-actions">
        <button class="btn btn-primary" type="submit" :disabled="saving">
          {{ saving ? 'Oluşturuluyor…' : 'Çekilişi oluştur' }}
        </button>
        <button class="btn btn-quiet" type="button" :disabled="saving" @click="closeForm">
          Vazgeç
        </button>
      </div>
    </form>

    <p v-if="loading" role="status">Çekilişler yükleniyor…</p>
    <div v-else-if="loadError" class="prep-stack">
      <p class="notice notice-error" role="alert">{{ loadError }}</p>
      <div>
        <button class="btn btn-secondary" type="button" @click="loadEvents">Tekrar dene</button>
      </div>
    </div>
    <template v-else>
      <section v-for="group in groups" :key="group.key" class="prep-stack prep-divider">
        <h2>{{ group.title }}</h2>
        <p v-if="!group.events.length" class="muted">{{ group.empty }}</p>
        <ul v-else class="event-list">
          <li
            v-for="event in group.events.slice(
              (pages[group.key] - 1) * pageSize,
              pages[group.key] * pageSize,
            )"
            :key="event.id"
          >
            <RouterLink
              class="event-row"
              :to="{ name: destination(event.status), params: { id: event.id } }"
            >
              <strong>{{ event.name }}</strong>
              <span class="event-meta">
                <span>{{ statuses[event.status] }}</span>
                <span>{{ event.participantCount }} katılımcı</span>
                <span>{{ event.winnerCount }}/{{ event.plannedWinners }} kazanan</span>
                <time :datetime="event.completedAt ?? event.createdAt">{{
                  dates.format(new Date(event.completedAt ?? event.createdAt))
                }}</time>
              </span>
            </RouterLink>
          </li>
        </ul>
        <div v-if="group.events.length > pageSize" class="prep-actions">
          <button
            class="btn btn-quiet"
            type="button"
            :disabled="pages[group.key] === 1"
            @click="pages[group.key]--"
          >
            Önceki
          </button>
          <span role="status"
            >Sayfa {{ pages[group.key] }} / {{ Math.ceil(group.events.length / pageSize) }}</span
          >
          <button
            class="btn btn-quiet"
            type="button"
            :disabled="pages[group.key] * pageSize >= group.events.length"
            @click="pages[group.key]++"
          >
            Sonraki
          </button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.hero {
  position: relative;
  background: var(--navy-900);
  color: var(--on-dark);
}
.hero-inner {
  position: relative;
  z-index: 1;
  display: grid;
  gap: var(--s6);
  align-items: center;
  padding-block: var(--s7) clamp(6rem, 18vh, 11rem);
}
.intro h1 {
  font: 700 clamp(2.25rem, 1.5rem + 3.2vw, 4rem) / 1.1 var(--font-mono);
}
.intro p {
  max-width: 32ch;
  color: var(--on-dark-muted);
  font-size: var(--text-lg);
}
.intro .prep-actions {
  gap: var(--s3);
  margin-block-start: var(--s3);
}
.preview {
  --reel-row: 3.75rem;
  min-width: 0;
  padding: var(--s5) var(--s4);
  border: 1px solid var(--line-dark);
  border-radius: var(--radius-card);
  background: rgb(11 29 56 / 72%);
}
.rules {
  padding-block: var(--s6) var(--s7);
}
@media (min-width: 56rem) {
  .hero-inner {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
  }
}
.rules ul {
  display: grid;
  gap: var(--s2);
  padding-inline-start: var(--s5);
}
.rules li::marker {
  color: var(--accent-ink);
}
.home-heading {
  justify-content: space-between;
}
.new-event {
  background: var(--bg);
  padding: var(--s4);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
}
.event-list {
  padding: 0;
  list-style: none;
}
.event-row {
  display: grid;
  gap: var(--s1);
  padding-block: var(--s3);
  border-bottom: 1px solid var(--line);
  text-decoration: none;
}
.event-row:hover strong {
  text-decoration: underline;
}
.event-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s1) var(--s4);
  color: var(--text-muted);
  font-size: var(--text-sm);
}
</style>
