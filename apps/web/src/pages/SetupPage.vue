<script setup lang="ts">
import type { EventDetail, ImportReport } from '@macs/shared';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { api, ApiError } from '../lib/api.ts';
import ConfirmAction from '../features/setup/ConfirmAction.vue';
import { useEventRefresh } from '../features/join/useEventRefresh.ts';
import EventNameForm from '../features/setup/EventNameForm.vue';
import ParticipantStep from '../features/setup/ParticipantStep.vue';
import PrizeStep from '../features/setup/PrizeStep.vue';
import {
  issueSteps,
  steps,
  useFormError,
  type ChangeEvent,
  type ImportParticipants,
  type Step,
} from '../features/setup/setup.ts';

const props = defineProps<{ id: string }>();
const route = useRoute();
const router = useRouter();
const path = '/events/' + encodeURIComponent(props.id);
const event = ref<EventDetail | null>(null);
const loadError = ref('');
const loading = ref(false);
const pending = ref(false);
const notice = ref('');
const removing = ref(false);
const review = useTemplateRef('review');
const stepper = useTemplateRef('stepper');
const controller = new AbortController();
const { error, clearError, showError } = useFormError();

const step = computed<Step>(
  () => steps.find((item) => item.key === route.query.adim)?.key ?? 'katilimcilar',
);
const locked = computed(() => event.value?.status === 'READY');
const unavailable = computed(() => pending.value || loading.value || Boolean(loadError.value));

function stepTarget(adim: Step) {
  return { name: 'setup', params: { id: props.id }, query: { ...route.query, adim } };
}

watch(step, async () => {
  clearError();
  await nextTick();
  stepper.value?.focus();
});

async function accept(updated: EventDetail) {
  event.value = updated;
  if (
    updated.status === 'ACTIVE' ||
    updated.status === 'COMPLETED' ||
    updated.status === 'ARCHIVED'
  ) {
    await router.replace({
      name: updated.status === 'ACTIVE' ? 'draw' : 'results',
      params: { id: props.id },
    });
  }
}

async function loadEvent() {
  loading.value = true;
  loadError.value = '';
  try {
    const result = await api<{ event: EventDetail }>(path, { signal: controller.signal });
    if (!controller.signal.aborted) await accept(result.event);
  } catch (cause) {
    if (!controller.signal.aborted) {
      loadError.value =
        cause instanceof ApiError ? cause.message : 'Çekiliş bilgileri yüklenemedi.';
    }
  } finally {
    loading.value = false;
  }
}

onMounted(loadEvent);
useEventRefresh(
  props.id,
  () => !unavailable.value && event.value?.registrationOpen === true,
  (fresh) => {
    if (fresh.revision > event.value!.revision) void accept(fresh);
  },
);
onBeforeUnmount(() => controller.abort());

async function mutate<T>(operation: () => Promise<T>) {
  pending.value = true;
  notice.value = '';
  try {
    return await operation();
  } catch (cause) {
    const code = cause instanceof ApiError ? cause.code : undefined;
    // NOT_FOUND: the person or prize was deleted in another tab.
    const changed = code === 'STALE_REVISION' || code === 'NOT_FOUND';
    if (changed || code === 'INVALID_STATE' || code === 'NETWORK') {
      await loadEvent();
      if (changed) {
        notice.value = loadError.value
          ? 'Çekiliş başka bir oturumda değişti. Güncel bilgileri tekrar yükleyin.'
          : 'Çekiliş başka bir oturumda değişti. Güncel bilgiler yüklendi.';
      }
    }
    throw cause;
  } finally {
    pending.value = false;
  }
}

const change: ChangeEvent = (suffix, method, body) =>
  mutate(async () => {
    const result = await api<{ event: EventDetail }>(path + suffix, { method, body });
    if (!controller.signal.aborted) await accept(result.event);
    return result.event;
  });

const importParticipants: ImportParticipants = (text, dryRun) =>
  mutate(async () => {
    const report = await api<ImportReport>(path + '/participants/import', {
      method: 'POST',
      body: { text, dryRun },
    });
    if (!dryRun && !controller.signal.aborted) await loadEvent();
    return report;
  });

async function setLock(lock: boolean) {
  if (!event.value || unavailable.value) return;
  clearError();
  try {
    await change(lock ? '/lock' : '/unlock', 'POST', { revision: event.value.revision });
    await nextTick();
    if (lock) review.value?.focus();
    else stepper.value?.focus();
  } catch (cause) {
    if (!(cause instanceof ApiError && cause.code === 'STALE_REVISION')) showError(cause);
  }
}

async function deleteDraft() {
  if (unavailable.value) return;
  await mutate(async () => {
    await api(path, { method: 'DELETE' });
    await router.replace({ name: 'admin' });
  });
}
</script>

<template>
  <div class="prep-page prep-stack setup-page">
    <h1>{{ event?.name ?? 'Çekiliş hazırlığı' }}</h1>
    <p v-if="loading && !event" role="status">Çekiliş bilgileri yükleniyor…</p>
    <div v-if="loadError" class="prep-stack">
      <p class="notice notice-error" role="alert">{{ loadError }}</p>
      <div>
        <button
          class="btn btn-secondary"
          type="button"
          :disabled="loading || pending"
          @click="loadEvent"
        >
          Tekrar yükle
        </button>
      </div>
    </div>
    <p v-if="notice" class="notice notice-warning" role="status">{{ notice }}</p>

    <template v-if="event && (event.status === 'DRAFT' || locked)">
      <template v-if="!locked">
        <nav ref="stepper" class="stepper" aria-label="Hazırlık adımları" tabindex="-1">
          <ol>
            <li v-for="(item, index) in steps" :key="item.key">
              <RouterLink v-slot="{ href, navigate }" :to="stepTarget(item.key)" custom>
                <a
                  :href="href"
                  :aria-current="step === item.key ? 'step' : undefined"
                  @click="navigate"
                >
                  <span class="num" aria-hidden="true">{{ index + 1 }}</span>
                  {{ item.label }}
                </a>
              </RouterLink>
            </li>
          </ol>
        </nav>

        <ParticipantStep
          v-show="step === 'katilimcilar'"
          :event="event"
          :active="step === 'katilimcilar'"
          :busy="unavailable"
          :change="change"
          :import-participants="importParticipants"
        >
          <template #advance>
            <RouterLink class="btn btn-primary" :to="stepTarget('oduller')"
              >Ödüllere geç</RouterLink
            >
          </template>
        </ParticipantStep>

        <PrizeStep v-show="step === 'oduller'" :event="event" :busy="unavailable" :change="change">
          <template #advance>
            <RouterLink class="btn btn-primary" :to="stepTarget('kontrol')"
              >Son kontrole geç</RouterLink
            >
          </template>
        </PrizeStep>
      </template>

      <section
        v-if="step === 'kontrol' || locked"
        ref="review"
        class="prep-stack prep-divider"
        tabindex="-1"
      >
        <h2>{{ locked ? 'Liste kilitli' : 'Son kontrol' }}</h2>
        <p v-if="locked">
          Katılımcı listesi ve ödüller kilitlendi. İlk çekilişe kadar kilidi açıp
          düzenleyebilirsiniz.
        </p>
        <dl class="summary">
          <div>
            <dt>Katılımcılar</dt>
            <dd class="num">{{ event.participantCount }}</dd>
          </div>
          <div>
            <dt>Ödüller</dt>
            <dd class="num">{{ event.prizes.length }}</dd>
          </div>
          <div>
            <dt>Toplam kazanan</dt>
            <dd class="num">{{ event.plannedWinners }}</dd>
          </div>
        </dl>
        <ul v-if="event.prizes.length" class="prize-summary">
          <li v-for="prize in event.prizes" :key="prize.id">
            {{ prize.name }} ({{ prize.quantity }})
          </li>
        </ul>
        <p v-if="event.sampleCount" class="notice notice-warning">
          Listede {{ event.sampleCount }} örnek kişi var, onlar da kazanabilir. Gerçek çekilişse
          Katılımcılar adımından silin.
        </p>
        <ul
          v-if="!locked && event.readiness.length"
          class="notice notice-warning readiness"
          aria-label="Kilitlenmeden önce düzeltilecekler"
        >
          <li v-for="issue in event.readiness" :key="issue.code">
            <RouterLink :to="stepTarget(issueSteps[issue.code])">{{ issue.message }}</RouterLink>
          </li>
        </ul>
        <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
        <div v-if="locked" class="prep-actions">
          <RouterLink class="btn btn-primary" :to="{ name: 'draw', params: { id } }"
            >Çekiliş ekranına geç</RouterLink
          >
          <button
            class="btn btn-secondary"
            type="button"
            :disabled="unavailable"
            :aria-busy="pending"
            @click="setLock(false)"
          >
            {{ pending ? 'İşleniyor…' : 'Kilidi aç ve düzenle' }}
          </button>
        </div>
        <div v-else>
          <button
            class="btn btn-primary"
            type="button"
            :disabled="unavailable || event.readiness.length > 0"
            :aria-busy="pending"
            @click="setLock(true)"
          >
            {{ pending ? 'Liste kilitleniyor…' : 'Listeyi kilitle' }}
          </button>
        </div>
      </section>

      <div class="prep-divider prep-actions event-actions">
        <EventNameForm :name="event.name" :busy="unavailable" :change="change" />
        <button
          v-if="!locked"
          class="btn btn-quiet draft-delete"
          type="button"
          :disabled="unavailable"
          @click="removing = true"
        >
          Taslağı sil
        </button>
      </div>
      <ConfirmAction
        v-if="removing"
        title="Taslak silinsin mi?"
        :message="`“${event.name}” çekilişi, katılımcıları ve ödülleriyle birlikte silinecek.`"
        label="Taslağı sil"
        :action="deleteDraft"
        @close="removing = false"
      />
    </template>
  </div>
</template>

<style scoped>
.setup-page {
  gap: var(--s5);
}
/* One line: the current step marks the divider itself. */
.stepper {
  border-bottom: 1px solid var(--line);
}
.stepper ~ .prep-divider:not(.event-actions) {
  padding-block-start: 0;
  border-top: 0;
}
.stepper ol {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--s3);
  margin-block-end: -1px;
  padding: 0;
  list-style: none;
}
.stepper a {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  gap: var(--s1);
  padding-inline: var(--s2);
  border-bottom: 2px solid transparent;
  color: var(--text-muted);
  font-size: var(--text-sm);
  text-decoration: none;
}
.stepper a:hover {
  text-decoration: underline;
}
.stepper a[aria-current='step'] {
  color: var(--navy-900);
  border-color: var(--accent-ink);
  font-weight: 700;
}
.summary {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s3) var(--s7);
  margin: 0;
}
.summary dd {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 700;
}
.prize-summary {
  padding-inline-start: var(--s5);
}
.readiness {
  padding-inline: var(--s5);
}
.readiness a {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
}
.event-actions {
  justify-content: space-between;
}
.draft-delete {
  color: var(--danger);
}
</style>
