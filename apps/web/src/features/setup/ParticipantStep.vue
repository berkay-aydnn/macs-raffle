<script setup lang="ts">
import { LIMITS, type EventDetail, type Participant, type ParticipantPage } from '@macs/shared';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { api, ApiError } from '../../lib/api.ts';
import RegistrationPanel from '../join/RegistrationPanel.vue';
import ConfirmAction from './ConfirmAction.vue';
import ParticipantForm from './ParticipantForm.vue';
import ParticipantImport from './ParticipantImport.vue';
import SamplePeople from './SamplePeople.vue';
import {
  useDebouncedSearch,
  useFormError,
  type ChangeEvent,
  type ImportParticipants,
} from './setup.ts';

const props = defineProps<{
  event: EventDetail;
  active: boolean;
  busy: boolean;
  change: ChangeEvent;
  importParticipants: ImportParticipants;
}>();
const method = ref<'single' | 'paste' | 'file'>('single');
const search = ref('');
const query = useDebouncedSearch(search);
const filter = ref<'all' | 'issues'>('all');
const page = ref(1);
const pageSize = 50;
const data = ref<ParticipantPage | null>(null);
const loading = ref(false);
const loadError = ref('');
const selected = ref(new Set<string>());
const editing = ref<{ id: string; number: boolean; opener: HTMLElement | null } | null>(null);
const deletion = ref<{
  title: string;
  message: string;
  label: string;
  action: () => Promise<void>;
} | null>(null);
const feedback = ref('');
const resolving = ref(false);
const { error, showError, clearError } = useFormError();
const pageCount = computed(() => Math.max(1, Math.ceil((data.value?.total ?? 0) / pageSize)));
const allSelected = computed(
  () =>
    Boolean(data.value?.items.length) &&
    data.value!.items.every(({ id }) => selected.value.has(id)),
);
const path = '/events/' + encodeURIComponent(props.event.id) + '/participants';

watch(
  [query, filter],
  () => {
    page.value = 1;
  },
  { flush: 'sync' },
);
watch([query, filter, page], () => {
  selected.value.clear();
});
let request: AbortController | null = null;
let outdated = false;

/** A quiet load keeps the list usable: during registration the list changes every few seconds. */
async function load(quiet: boolean): Promise<void> {
  request?.abort();
  if (!props.active) return;
  const controller = (request = new AbortController());
  outdated = false;
  loading.value = !quiet || !data.value;
  try {
    const params = new URLSearchParams({
      q: query.value,
      filter: filter.value,
      page: String(page.value),
      pageSize: String(pageSize),
    });
    const result = await api<ParticipantPage>(path + '?' + params, { signal: controller.signal });
    if (controller.signal.aborted) return;
    loadError.value = '';
    const lastPage = Math.max(1, Math.ceil(result.total / pageSize));
    if (page.value > lastPage) {
      page.value = lastPage;
      return;
    }
    data.value = result;
    const visible = new Set(result.items.map((item) => item.id));
    selected.value = new Set([...selected.value].filter((id) => visible.has(id)));
    if (editing.value && !visible.has(editing.value.id)) editing.value = null;
  } catch (cause) {
    if (controller.signal.aborted) return;
    loadError.value = cause instanceof ApiError ? cause.message : 'Katılımcılar yüklenemedi.';
    // Rows of another page or search must not stand under the new one.
    if (!quiet) data.value = null;
  } finally {
    if (request === controller) {
      request = null;
      loading.value = false;
      if (outdated) void load(true);
    }
  }
}
watch([query, filter, page, () => props.active], () => load(false), { immediate: true });
watch(
  () => props.event.revision,
  () => {
    // Let a slow request finish instead of restarting it for every newcomer.
    if (request) outdated = true;
    else void load(true);
  },
);
onBeforeUnmount(() => {
  outdated = false;
  request?.abort();
});

function selectPage() {
  selected.value = allSelected.value ? new Set() : new Set(data.value?.items.map(({ id }) => id));
}

function edit(item: Participant, number: boolean, click: MouseEvent) {
  editing.value = {
    id: item.id,
    number,
    opener: click.currentTarget instanceof HTMLElement ? click.currentTarget : null,
  };
}

async function finishEdit(saved: boolean) {
  const previous = editing.value;
  editing.value = null;
  if (saved) feedback.value = 'Katılımcı bilgileri güncellendi.';
  await nextTick();
  if (previous?.opener?.isConnected) previous.opener.focus();
}

async function confirmDistinct(item: Participant) {
  if (props.busy || resolving.value) return;
  clearError();
  feedback.value = '';
  resolving.value = true;
  try {
    await props.change('/participants/confirm-distinct', 'POST', {
      normalizedName: item.normalizedName,
      group: item.group,
    });
    feedback.value = `“${item.name}” adlı katılımcılar farklı kişiler olarak işaretlendi.`;
  } catch (cause) {
    showError(cause);
  } finally {
    resolving.value = false;
  }
}

function removePerson(item: Participant) {
  deletion.value = {
    title: 'Katılımcı silinsin mi?',
    message: `“${item.name}” katılımcı listesinden çıkarılacak.`,
    label: 'Katılımcıyı sil',
    action: async () => {
      await props.change('/participants/' + item.id, 'DELETE');
      selected.value.delete(item.id);
      feedback.value = 'Katılımcı silindi.';
    },
  };
}

function removeGroup(all: boolean) {
  const ids = [...selected.value];
  const count = all ? props.event.participantCount : ids.length;
  if (!count) return;
  // The list as it is when the question is asked: people added meanwhile must survive.
  const { revision } = props.event;
  deletion.value = {
    title: all ? 'Tüm katılımcılar silinsin mi?' : 'Seçili katılımcılar silinsin mi?',
    message: all
      ? `Listedeki ${count} katılımcının tamamı silinecek.`
      : `Seçtiğiniz ${count} katılımcı silinecek.`,
    label: all ? 'Tüm katılımcıları sil' : 'Seçilenleri sil',
    action: async () => {
      try {
        await props.change(
          '/participants/bulk-delete',
          'POST',
          all ? { all: true, revision } : { ids },
        );
      } catch (cause) {
        if (!(cause instanceof ApiError && cause.code === 'STALE_REVISION')) throw cause;
        // The question was about another list, so it has to be asked again.
        feedback.value = '';
        error.value = `Liste bu sırada değişti, kimse silinmedi. ${props.event.registrationOpen ? 'Önce QR kaydını kapatın.' : 'Tekrar deneyin.'}`;
        return;
      }
      clearError();
      selected.value.clear();
      feedback.value = all ? 'Katılımcı listesi silindi.' : `${count} katılımcı silindi.`;
    },
  };
}
</script>

<template>
  <section class="prep-stack prep-divider" aria-labelledby="participants-heading">
    <div class="section-heading prep-actions">
      <div>
        <h2 id="participants-heading">Katılımcılar</h2>
        <p class="muted" role="status">{{ event.participantCount }} kayıtlı</p>
      </div>
      <slot name="advance" />
    </div>

    <RegistrationPanel :event="event" :busy="busy" :change="change" />

    <details class="entry">
      <summary>Elle ekle (telefonu olmayanlar için)</summary>
      <div class="prep-stack">
        <fieldset class="entry-methods">
          <legend>Katılımcı ekleme yöntemi</legend>
          <div class="prep-actions">
            <label
              ><input v-model="method" type="radio" value="single" name="participant-method" /> Tek
              tek</label
            >
            <label
              ><input v-model="method" type="radio" value="paste" name="participant-method" /> Metin
              yapıştır</label
            >
            <label
              ><input v-model="method" type="radio" value="file" name="participant-method" /> CSV
              dosyası</label
            >
          </div>
        </fieldset>
        <ParticipantForm
          v-show="method === 'single'"
          :busy="busy"
          :change="change"
          @saved="feedback = 'Katılımcı eklendi.'"
        />
        <ParticipantImport
          v-show="method === 'paste'"
          source="paste"
          :busy="busy"
          :submit-import="importParticipants"
        />
        <ParticipantImport
          v-show="method === 'file'"
          source="file"
          :busy="busy"
          :submit-import="importParticipants"
        />
      </div>
    </details>

    <SamplePeople
      :event="event"
      :busy="busy"
      :change="change"
      :import-participants="importParticipants"
    />

    <section class="prep-stack prep-divider" aria-labelledby="participant-list-heading">
      <h3 id="participant-list-heading">Katılımcı listesi</h3>
      <div class="search-fields">
        <div class="field">
          <label for="participant-search">Ad veya numara ara</label>
          <input
            id="participant-search"
            v-model="search"
            class="input"
            type="search"
            :maxlength="LIMITS.nameLength"
          />
        </div>
        <div class="field">
          <label for="participant-filter">Gösterilecek kayıtlar</label>
          <select id="participant-filter" v-model="filter" class="input">
            <option value="all">Tümü</option>
            <option value="issues">
              Netleştirilecekler{{ data ? ` (${data.counts.issues})` : '' }}
            </option>
          </select>
        </div>
      </div>
      <p v-if="data?.counts.issues" class="notice notice-warning">
        Aynı ad iki farklı kişiye ait olabilir. En güvenlisi numara eklemektir: numarasız adaşlardan
        biri kazanırsa hangisi olduğu ekrandan anlaşılamaz. Farklı kişiler olduğunu onaylayabilir
        veya tekrar kaydı silebilirsiniz.
      </p>
      <p v-if="feedback" class="notice notice-success" role="status">{{ feedback }}</p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <p v-if="loading && !data" role="status">Katılımcılar yükleniyor…</p>
      <div v-if="loadError" class="prep-stack">
        <p class="notice notice-error" role="alert">{{ loadError }}</p>
        <div>
          <button class="btn btn-secondary" type="button" @click="load(true)">Tekrar dene</button>
        </div>
      </div>

      <template v-if="data">
        <div v-if="data.items.length || event.participantCount" class="prep-actions list-actions">
          <label v-if="data.items.length" class="check-row">
            <input
              type="checkbox"
              :checked="allSelected"
              :indeterminate="selected.size > 0 && !allSelected"
              :disabled="loading"
              @change="selectPage"
            />
            Bu sayfayı seç
          </label>
          <button
            v-if="selected.size"
            class="btn btn-quiet delete"
            type="button"
            :disabled="busy || loading"
            @click="removeGroup(false)"
          >
            Seçilenleri sil ({{ selected.size }})
          </button>
          <button
            v-if="event.participantCount"
            class="btn btn-quiet delete delete-all"
            type="button"
            :disabled="busy || loading"
            @click="removeGroup(true)"
          >
            Tümünü sil
          </button>
        </div>
        <p v-if="!loading && !data.items.length" class="muted" role="status">
          {{
            filter === 'issues'
              ? 'Netleştirilecek kayıt bulunamadı.'
              : query
                ? 'Aramanızla eşleşen katılımcı bulunamadı.'
                : 'Henüz katılımcı eklenmedi.'
          }}
        </p>
        <ul v-if="data.items.length" class="participants" :aria-busy="loading">
          <li v-for="item in data.items" :key="item.id" class="person">
            <div class="person-heading">
              <label class="check-row">
                <input v-model="selected" type="checkbox" :value="item.id" :disabled="loading" />
                <span class="sr-only"
                  >{{ item.name }}{{ item.externalId ? ` (${item.externalId})` : '' }} kaydını
                  seç</span
                >
              </label>
              <div>
                <strong>{{ item.name }}</strong>
                <span v-if="item.externalId" class="person-number muted"
                  >Numara {{ item.externalId }}</span
                >
                <span v-if="!item.viaQr" class="person-number muted">Elle eklendi</span>
                <span v-if="item.ambiguous" class="issue">Adı netleştirin</span>
              </div>
            </div>
            <ParticipantForm
              v-if="editing?.id === item.id"
              :participant="item"
              :focus-number="editing.number"
              :change="change"
              :busy="busy || loading"
              @saved="finishEdit(true)"
              @cancel="finishEdit(false)"
            />
            <div v-if="editing?.id !== item.id" class="prep-actions person-actions">
              <button
                v-if="item.ambiguous"
                class="btn btn-quiet"
                type="button"
                :disabled="busy || loading || resolving"
                :aria-label="`Farklı kişiler: ${item.name}`"
                @click="confirmDistinct(item)"
              >
                Farklı kişiler
              </button>
              <button
                class="btn btn-quiet"
                type="button"
                :disabled="busy || loading"
                :aria-label="`${item.ambiguous && !item.externalId ? 'Numara ekle' : 'Düzenle'}: ${item.name}`"
                @click="edit(item, item.ambiguous && !item.externalId, $event)"
              >
                {{ item.ambiguous && !item.externalId ? 'Numara ekle' : 'Düzenle' }}
              </button>
              <button
                class="btn btn-quiet delete"
                type="button"
                :disabled="busy || loading"
                :aria-label="`Sil: ${item.name}`"
                @click="removePerson(item)"
              >
                Sil
              </button>
            </div>
          </li>
        </ul>

        <div v-if="pageCount > 1 || query || filter === 'issues'" class="prep-actions pagination">
          <button
            v-if="pageCount > 1"
            class="btn btn-quiet"
            type="button"
            :disabled="loading || page === 1"
            @click="page--"
          >
            Önceki
          </button>
          <span class="muted" role="status"
            >{{ data.total }} kayıt<span v-if="pageCount > 1">
              · Sayfa {{ data.page }} / {{ pageCount }}</span
            ></span
          >
          <button
            v-if="pageCount > 1"
            class="btn btn-quiet"
            type="button"
            :disabled="loading || page >= pageCount"
            @click="page++"
          >
            Sonraki
          </button>
        </div>
      </template>
    </section>

    <ConfirmAction v-if="deletion" v-bind="deletion" @close="deletion = null" />
  </section>
</template>

<style scoped>
.section-heading {
  justify-content: space-between;
}
.entry {
  background: var(--bg);
  padding: var(--s4);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
}
.entry summary {
  min-height: var(--tap);
  align-content: center;
  font-weight: 600;
  cursor: pointer;
}
.entry-methods {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.entry-methods legend {
  font-weight: 600;
  padding: 0;
}
.entry-methods label,
.check-row {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  gap: var(--s2);
  cursor: pointer;
}
input[type='checkbox'],
input[type='radio'] {
  margin: 0;
  width: var(--s4);
  height: var(--s4);
  accent-color: var(--navy-900);
}
.search-fields {
  display: grid;
  gap: var(--s3);
}
.participants {
  list-style: none;
  padding: 0;
}
.person {
  display: grid;
  min-width: 0;
  gap: var(--s2);
  padding-block: var(--s2);
  border-top: 1px solid var(--line);
}
.person-heading {
  display: flex;
  align-items: center;
}
.person-heading .check-row {
  flex: 0 0 var(--tap);
  justify-content: center;
}
.person-number,
.issue {
  display: block;
  font-size: var(--text-sm);
}
.issue {
  color: var(--warning);
}
.delete {
  color: var(--danger);
}
.delete-all {
  margin-inline-start: auto;
}
.pagination {
  justify-content: center;
}
@media (min-width: 42rem) {
  .search-fields {
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  }
  .person {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
  }
  .person form {
    grid-column: 1 / -1;
  }
}
</style>
