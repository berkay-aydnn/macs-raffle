<script setup lang="ts">
import { LIMITS, type ImportReport } from '@macs/shared';
import { ref, useId } from 'vue';
import { ApiError } from '../../lib/api.ts';
import ImportSummary from './ImportSummary.vue';
import { useFormError, type ImportParticipants } from './setup.ts';

const props = defineProps<{
  source: 'paste' | 'file';
  busy: boolean;
  submitImport: ImportParticipants;
}>();
const id = useId();
const content = ref('');
const filename = ref('');
const fileError = ref('');
const working = ref<'preview' | 'apply' | null>(null);
const reading = ref(false);
const report = ref<ImportReport | null>(null);
const { error, fields, clearError, showError } = useFormError();
const sample =
  'data:text/csv;charset=utf-8,' +
  encodeURIComponent(
    '\uFEFFAd Soyad;Numara\r\nDeniz Örnek;1001\r\nIrmak Örnek;1002\r\nÇağla Örnek;\r\n',
  );

function resetReport() {
  report.value = null;
  clearError();
}

async function readFile(file: File) {
  if (reading.value || working.value || props.busy) return;
  resetReport();
  content.value = '';
  filename.value = '';
  fileError.value = '';

  if (file.size > LIMITS.importBytes) {
    fileError.value = 'Dosya en fazla 2 MB olabilir.';
    return;
  }
  reading.value = true;
  try {
    const bytes = await file.arrayBuffer();
    try {
      content.value = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      content.value = new TextDecoder('windows-1254').decode(bytes);
    }
    filename.value = file.name;
  } catch {
    fileError.value = 'Dosya okunamadı. Tekrar seçin.';
  } finally {
    reading.value = false;
  }
}

function pickFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) void readFile(file);
  input.value = '';
}

function dropFile(event: DragEvent) {
  const file = event.dataTransfer?.files[0];
  if (file) void readFile(file);
}

async function submit(dryRun: boolean) {
  if (props.busy || working.value || reading.value || !content.value.trim()) return;
  if (!dryRun && (!report.value?.dryRun || !report.value.added)) return;
  clearError();
  if (new TextEncoder().encode(content.value).length > LIMITS.importBytes) {
    error.value = 'İçe aktarma metni en fazla 2 MB olabilir.';
    return;
  }
  working.value = dryRun ? 'preview' : 'apply';
  try {
    report.value = await props.submitImport(content.value, dryRun);
    if (!dryRun) {
      content.value = '';
      filename.value = '';
    }
  } catch (cause) {
    showError(cause);
    report.value = null;
    if (!dryRun && cause instanceof ApiError && cause.code === 'NETWORK') {
      error.value =
        'İçe aktarma sonucu alınamadı. Tekrar denemeden önce katılımcı listesini kontrol edin.';
    }
  } finally {
    working.value = null;
  }
}
</script>

<template>
  <form class="prep-stack" :aria-busy="Boolean(working) || reading" @submit.prevent="submit(true)">
    <div v-if="source === 'paste'" class="field">
      <label :for="id">Katılımcı adları</label>
      <p :id="id + '-help'" class="muted">Her satıra bir kişinin adını yazın.</p>
      <textarea
        :id="id"
        v-model="content"
        class="input"
        rows="5"
        :disabled="Boolean(working)"
        :maxlength="LIMITS.importBytes"
        :aria-invalid="Boolean(fields.text)"
        :aria-describedby="fields.text ? id + '-help ' + id + '-error' : id + '-help'"
        @input="resetReport"
      ></textarea>
    </div>
    <div v-else class="prep-stack">
      <div class="field drop-zone" @dragover.prevent @drop.prevent="dropFile">
        <label :for="id">CSV dosyası</label>
        <p :id="id + '-help'" class="muted">Dosyayı seçin veya buraya bırakın. En fazla 2 MB.</p>
        <input
          :id="id"
          class="input file"
          type="file"
          accept=".csv,text/csv"
          :disabled="busy || reading || Boolean(working)"
          :aria-invalid="Boolean(fileError || fields.text)"
          :aria-describedby="
            fileError || fields.text ? id + '-help ' + id + '-error' : id + '-help'
          "
          @change="pickFile"
        />
        <span v-if="filename || reading" role="status">{{
          reading ? 'Dosya okunuyor…' : filename
        }}</span>
      </div>
      <div>
        <a class="btn btn-quiet" :href="sample" download="ornek-katilimcilar.csv"
          >Örnek CSV indir</a
        >
      </div>
    </div>

    <p v-if="fileError || fields.text" :id="id + '-error'" class="field-error" role="alert">
      {{ fileError || fields.text }}
    </p>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

    <ImportSummary v-if="report" :key="String(report.dryRun)" :report="report" />
    <div v-if="report?.dryRun" class="prep-actions">
      <button
        class="btn btn-secondary"
        type="button"
        :disabled="busy || Boolean(working) || report.added === 0"
        @click="submit(false)"
      >
        {{ working === 'apply' ? 'Ekleniyor…' : 'Katılımcıları ekle' }}
      </button>
    </div>
    <div v-else>
      <button
        class="btn btn-secondary"
        type="submit"
        :disabled="busy || reading || Boolean(working) || !content.trim()"
      >
        {{ working === 'preview' ? 'Önizleme hazırlanıyor…' : 'Önizle' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
textarea {
  resize: vertical;
}
.drop-zone {
  padding: var(--s4);
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-control);
}
.file::file-selector-button {
  min-height: var(--tap);
  padding-inline: var(--s3);
  border: 0;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  color: var(--navy-900);
  cursor: pointer;
}
</style>
