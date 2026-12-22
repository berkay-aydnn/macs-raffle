<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { Download, Printer } from '@lucide/vue';
import type { AuditEntry, ResultsResponse } from '@macs/shared';
import AppDialog from '../components/AppDialog.vue';
import { auditLabel, formatDateTime } from '../features/results/format.ts';
import { api, ApiError } from '../lib/api.ts';
import { user } from '../lib/session.ts';

const props = defineProps<{ id: string }>();
const router = useRouter();
const route = useRoute();

const data = ref<ResultsResponse | null>(null);
const entries = ref<AuditEntry[] | null>(null);
const loadError = ref('');
const auditError = ref('');
const archiveError = ref('');
const confirming = ref(false);
const busy = ref(false);
let auditBusy = false;

const event = computed(() => data.value?.event);
const winners = computed(() =>
  [...(data.value?.winners ?? [])].sort((a, b) => a.sequenceNumber - b.sequenceNumber),
);
const undrawn = computed(() =>
  (event.value?.prizes ?? []).reduce((sum, p) => sum + p.quantity - p.drawn, 0),
);
const finished = computed(
  () => event.value?.status === 'COMPLETED' || event.value?.status === 'ARCHIVED',
);

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.code === 'UNAUTHENTICATED') {
    user.value = null;
    void router.push({ name: 'login', query: { devam: route.fullPath } });
  }
  return error instanceof ApiError ? error.message : fallback;
}

async function load(): Promise<void> {
  loadError.value = '';
  try {
    data.value = await api<ResultsResponse>(`/events/${props.id}/results`);
  } catch (error) {
    loadError.value = messageFor(error, 'Sonuçlar yüklenemedi.');
  }
}

async function loadAudit(toggle?: Event): Promise<void> {
  if (toggle && !(toggle.target as HTMLDetailsElement).open) return;
  if (entries.value || auditBusy) return;
  auditBusy = true;
  auditError.value = '';
  try {
    entries.value = (await api<{ entries: AuditEntry[] }>(`/events/${props.id}/audit`)).entries;
  } catch (error) {
    auditError.value = messageFor(error, 'Kayıtlar yüklenemedi.');
  } finally {
    auditBusy = false;
  }
}

async function archive(): Promise<void> {
  if (!event.value || busy.value) return;
  busy.value = true;
  archiveError.value = '';
  try {
    await api(`/events/${props.id}/archive`, {
      method: 'POST',
      body: { revision: event.value.revision },
    });
    entries.value = null;
    await load();
  } catch (error) {
    archiveError.value = messageFor(error, 'Etkinlik arşivlenemedi.');
    await load();
  } finally {
    busy.value = false;
    confirming.value = false;
  }
}

function print(): void {
  window.print();
}

onMounted(load);
</script>

<template>
  <div class="container results-page">
    <template v-if="loadError && !data">
      <p class="notice notice-error" role="alert">{{ loadError }}</p>
      <button class="btn btn-secondary" type="button" @click="load">Tekrar dene</button>
    </template>
    <p v-else-if="!event" class="muted" role="status">Yükleniyor…</p>

    <template v-else>
      <header class="head">
        <h1>{{ event.name }}</h1>
        <p v-if="event.description" class="description">{{ event.description }}</p>
      </header>

      <p v-if="event.status === 'ACTIVE'" class="notice notice-warning no-print">
        Çekiliş sürüyor.
        <RouterLink :to="{ name: 'draw', params: { id } }">Çekiliş ekranına dönün</RouterLink>
      </p>

      <dl class="facts">
        <div>
          <dt>Başlangıçtaki katılımcı</dt>
          <dd class="num">{{ event.participantCount }}</dd>
        </div>
        <div>
          <dt>Kazanan</dt>
          <dd class="num">{{ event.winnerCount }}</dd>
        </div>
        <div>
          <dt>Kalan katılımcı</dt>
          <dd class="num">{{ event.remainingParticipants }}</dd>
        </div>
        <div v-if="event.completedAt">
          <dt>Tamamlanma</dt>
          <dd class="num">{{ formatDateTime(event.completedAt) }}</dd>
        </div>
      </dl>
      <p v-if="finished && undrawn > 0" class="muted">
        <span class="num">{{ undrawn }}</span> ödül çekilmedi.
      </p>

      <div class="actions no-print">
        <a class="btn btn-primary" :href="`/api/events/${id}/export`" download>
          <Download :size="18" aria-hidden="true" /> CSV indir
        </a>
        <button class="btn btn-secondary" type="button" @click="print">
          <Printer :size="18" aria-hidden="true" /> Yazdır
        </button>
        <RouterLink v-if="finished" class="btn btn-secondary" :to="{ name: 'draw', params: { id } }"
          >Kazananları ekranda göster</RouterLink
        >
        <RouterLink class="btn btn-quiet" :to="{ name: 'admin' }">Tüm çekilişler</RouterLink>
      </div>

      <section aria-labelledby="winners-title">
        <h2 id="winners-title">Kazananlar</h2>
        <p v-if="!winners.length" class="muted">Henüz kazanan yok.</p>
        <table v-else role="table">
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">Sıra</th>
              <th role="columnheader" scope="col">Ad</th>
              <th role="columnheader" scope="col">No</th>
              <th role="columnheader" scope="col">Ödül</th>
              <th role="columnheader" scope="col">Zaman</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            <tr v-for="winner in winners" :key="winner.sequenceNumber" role="row">
              <td role="cell" class="num seq">{{ winner.sequenceNumber }}</td>
              <td role="cell" class="name">{{ winner.name }}</td>
              <td role="cell" class="num no" data-label="No">{{ winner.externalId ?? '-' }}</td>
              <td role="cell" class="prize">{{ winner.prizeName }}</td>
              <td role="cell" class="num time">{{ formatDateTime(winner.drawnAt) }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <div v-if="event.status === 'COMPLETED'" class="no-print">
        <button class="btn btn-quiet" type="button" @click="confirming = true">Arşivle</button>
      </div>
      <p v-if="archiveError" class="notice notice-error no-print" role="alert">
        {{ archiveError }}
      </p>

      <details class="audit no-print" @toggle="loadAudit">
        <summary>Kayıtlar</summary>
        <p v-if="event.participantListHash" class="hash">
          Katılımcı listesi özeti: <code class="num">{{ event.participantListHash }}</code>
          <span class="muted">
            Listenin sonradan değişip değişmediğini karşılaştırmaya yarar. Çekilişin adil olduğunu
            tek başına kanıtlamaz.
          </span>
        </p>
        <template v-if="auditError">
          <p class="notice notice-error" role="alert">{{ auditError }}</p>
          <button class="btn btn-secondary" type="button" @click="loadAudit()">Tekrar dene</button>
        </template>
        <p v-else-if="!entries" class="muted" role="status">Yükleniyor…</p>
        <ol v-else>
          <li v-for="entry in entries" :key="entry.id">
            <span>{{ auditLabel(entry.action) }}</span>
            <span class="muted">{{ entry.actor }}</span>
            <time class="num muted" :datetime="entry.createdAt">
              {{ formatDateTime(entry.createdAt) }}
            </time>
          </li>
        </ol>
      </details>

      <AppDialog
        v-if="confirming"
        title="Etkinlik arşivlensin mi?"
        :busy="busy"
        @close="confirming = false"
      >
        <p>Sonuçlar saklanır. Arşivden çıkarma seçeneği yoktur.</p>
        <div class="dialog-actions">
          <button
            class="btn btn-secondary"
            type="button"
            :disabled="busy"
            @click="confirming = false"
          >
            Vazgeç
          </button>
          <button class="btn btn-primary" type="button" :disabled="busy" @click="archive">
            Arşivle
          </button>
        </div>
      </AppDialog>
    </template>
  </div>
</template>

<style scoped>
.results-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--s5);
  padding-block: var(--s6) var(--s8);
  overflow-wrap: anywhere;
}
.head {
  display: grid;
  gap: var(--s2);
}
.description {
  max-width: 65ch;
  white-space: pre-line;
}
.facts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s4) var(--s7);
  margin: 0;
  padding-block: var(--s4);
  border-block: 1px solid var(--line);
}
.facts dt {
  color: var(--text-muted);
  font-size: var(--text-sm);
}
.facts dd {
  margin: 0;
  font-size: var(--text-xl);
}
.actions,
.dialog-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}
.dialog-actions {
  justify-content: end;
  margin-top: var(--s5);
}
table {
  width: 100%;
  margin-top: var(--s3);
  border-collapse: collapse;
  text-align: left;
}
th,
td {
  padding: var(--s3) var(--s2);
  border-bottom: 1px solid var(--line);
  vertical-align: baseline;
}
th {
  color: var(--text-muted);
  font-size: var(--text-sm);
  text-align: left;
}
.name {
  font-weight: 700;
}
summary {
  min-height: var(--tap);
  padding-block: var(--s3);
  font-weight: 600;
  cursor: pointer;
}
.hash {
  display: grid;
  gap: var(--s1);
  margin-bottom: var(--s4);
  font-size: var(--text-sm);
}
.audit ol {
  padding: 0;
  list-style: none;
}
.audit li {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s1) var(--s4);
  padding-block: var(--s2);
  border-bottom: 1px solid var(--line);
  font-size: var(--text-sm);
}
.audit time {
  margin-left: auto;
}

@media screen and (max-width: 40rem) {
  table,
  tbody {
    display: block;
  }
  thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  tr {
    display: grid;
    grid-template-columns: 3ch minmax(0, 1fr);
    column-gap: var(--s3);
    padding-block: var(--s3);
    border-bottom: 1px solid var(--line);
  }
  td {
    grid-column: 2;
    padding: 0;
    border: 0;
  }
  td.seq {
    grid-column: 1;
    grid-row: 1;
  }
  td.no::before {
    content: attr(data-label) ' ';
    color: var(--text-muted);
  }
  td.time {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
}
@media print {
  .no-print {
    display: none !important;
  }
  .results-page {
    width: 100%;
    padding: 0;
  }
  tr {
    break-inside: avoid;
  }
  th,
  td {
    padding: var(--s1) var(--s2);
    font-size: var(--text-sm);
  }
}
</style>

<style>
@media print {
  body:has(.results-page) :is(.site-header, .site-footer, .skip) {
    display: none !important;
  }
}
</style>
