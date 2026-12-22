<script setup lang="ts">
import type { ImportReport } from '@macs/shared';
import { computed, ref } from 'vue';

const props = defineProps<{ report: ImportReport }>();
const size = 12;
const page = ref(1);
const sections = computed(() => [
  {
    title: 'Atlanan tekrarlar',
    total: props.report.duplicates.length,
    lines: props.report.duplicates
      .slice((page.value - 1) * size, page.value * size)
      .map(({ line, name }) => `Satır ${line}: ${name}`),
  },
  {
    title: 'Hatalı satırlar',
    total: props.report.errors.length,
    lines: props.report.errors
      .slice((page.value - 1) * size, page.value * size)
      .map(({ line, message }) => `Satır ${line}: ${message}`),
  },
  {
    title: 'Netleştirilecek adlar',
    total: props.report.ambiguousNames.length,
    lines: props.report.ambiguousNames.slice((page.value - 1) * size, page.value * size),
  },
]);
const pageCount = computed(() =>
  Math.ceil(Math.max(...sections.value.map((section) => section.total)) / size),
);
</script>

<template>
  <div class="report prep-stack">
    <div role="status">
      <h3>{{ report.dryRun ? 'İçe aktarma önizlemesi' : 'İçe aktarma sonucu' }}</h3>
      <p>{{ report.added }} {{ report.dryRun ? 'katılımcı eklenecek' : 'katılımcı eklendi' }}.</p>
      <p class="muted">
        {{ report.duplicates.length }} tekrar, {{ report.errors.length }} hata,
        {{ report.ambiguousNames.length }} netleştirilecek ad.
      </p>
    </div>
    <p v-if="report.ignoredColumns.length" class="notice notice-warning">
      Aktarılmayan sütunlar: {{ report.ignoredColumns.join(', ') }}. Numara sütunu bunlardan biriyse
      başlığını “Öğrenci No” yapıp dosyayı yeniden seçin.
    </p>
    <div v-if="report.preview.length">
      <strong>{{ report.dryRun ? 'Eklenecek ilk adlar' : 'Eklenen ilk adlar' }}</strong>
      <ul>
        <li v-for="(entry, index) in report.preview.slice(0, 10)" :key="index">
          {{ entry.name }}<template v-if="entry.externalId"> ({{ entry.externalId }})</template>
        </li>
      </ul>
    </div>
    <details v-if="pageCount" open>
      <summary>Tekrar, hata ve ad ayrıntıları</summary>
      <div
        v-for="section in sections.filter((item) => item.lines.length)"
        :key="section.title"
        class="report-detail"
      >
        <strong>{{ section.title }}</strong>
        <ul>
          <li v-for="(line, index) in section.lines" :key="index">{{ line }}</li>
        </ul>
      </div>
      <div v-if="pageCount > 1" class="prep-actions">
        <button class="btn btn-quiet" type="button" :disabled="page <= 1" @click="page--">
          Önceki
        </button>
        <span role="status">Ayrıntı sayfası {{ page }} / {{ pageCount }}</span>
        <button class="btn btn-quiet" type="button" :disabled="page >= pageCount" @click="page++">
          Sonraki
        </button>
      </div>
    </details>
  </div>
</template>

<style scoped>
.report {
  padding: var(--s4);
  border-radius: var(--radius-card);
  background: var(--bg-subtle);
}
.report h3 {
  font-size: var(--text-md);
}
.report ul {
  padding-inline-start: var(--s5);
}
.report summary {
  align-content: center;
  min-height: var(--tap);
  cursor: pointer;
  font-weight: 600;
}
.report-detail + .report-detail {
  margin-block-start: var(--s3);
}
</style>
