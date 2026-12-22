<script setup lang="ts">
import { SAMPLE_PREFIX, type EventDetail, type ParticipantPage } from '@macs/shared';
import { ref } from 'vue';
import { api } from '../../lib/api.ts';
import { DEMO_NAMES } from '../demo/sample.ts';
import { newKey } from '../draw/pendingDraw.ts';
import { shuffled } from '../draw/timeline.ts';
import { useFormError, type ChangeEvent, type ImportParticipants } from './setup.ts';

/** Made-up people for a rehearsal. Their numbers start with TEST-, so they can be told apart and removed. */
const props = defineProps<{
  event: EventDetail;
  busy: boolean;
  change: ChangeEvent;
  importParticipants: ImportParticipants;
}>();
const COUNT = 20;
const working = ref(false);
const note = ref('');
const { error, clearError, showError } = useFormError();

async function run(action: () => Promise<string>): Promise<void> {
  if (props.busy || working.value) return;
  working.value = true;
  note.value = '';
  clearError();
  try {
    note.value = await action();
  } catch (cause) {
    showError(cause);
  } finally {
    working.value = false;
  }
}

const add = () =>
  run(async () => {
    const parts = DEMO_NAMES.map((name) => name.split(' '));
    const last = shuffled(parts.map((part) => part[1]!));
    const batch = newKey().slice(0, 4).toUpperCase();
    const lines = shuffled(parts.map((part) => part[0]!))
      .slice(0, COUNT)
      .map((first, i) => `${SAMPLE_PREFIX}${batch}-${i + 1};${first} ${last[i]}`);
    const { added } = await props.importParticipants(lines.join('\n'), false);
    return `${added} örnek kişi eklendi.`;
  });

const remove = () =>
  run(async () => {
    let removed = 0;
    for (;;) {
      const query = new URLSearchParams({ q: SAMPLE_PREFIX, pageSize: '100' });
      const { items } = await api<ParticipantPage>(
        `/events/${encodeURIComponent(props.event.id)}/participants?${query}`,
      );
      const ids = items.filter((p) => p.externalId?.startsWith(SAMPLE_PREFIX)).map((p) => p.id);
      if (!ids.length) return `${removed} örnek kişi silindi.`;
      await props.change('/participants/bulk-delete', 'POST', { ids });
      removed += ids.length;
    }
  });
</script>

<template>
  <section class="samples prep-stack" aria-labelledby="samples-heading">
    <div>
      <h3 id="samples-heading">Deneme</h3>
      <p class="muted">
        Uydurma kişiler ekler. Provayı ayrı bir çekilişte yapın: ilk kazanan çekildikten sonra liste
        ve QR kaydı yeniden açılamaz.
      </p>
    </div>
    <p v-if="note" class="notice notice-success" role="status">{{ note }}</p>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <div class="prep-actions">
      <button class="btn btn-secondary" type="button" :disabled="busy || working" @click="add">
        {{ COUNT }} örnek kişi ekle
      </button>
      <button
        v-if="event.sampleCount"
        class="btn btn-quiet remove"
        type="button"
        :disabled="busy || working"
        @click="remove"
      >
        Örnek kişileri sil ({{ event.sampleCount }})
      </button>
    </div>
  </section>
</template>

<style scoped>
.samples {
  padding: var(--s4);
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-card);
}
.remove {
  color: var(--danger);
}
</style>
