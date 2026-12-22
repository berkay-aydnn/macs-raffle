<script setup lang="ts">
import { type EventDetail, type Prize } from '@macs/shared';
import { ArrowDown, ArrowUp } from '@lucide/vue';
import { nextTick, ref, useTemplateRef } from 'vue';
import ConfirmAction from './ConfirmAction.vue';
import DisplaySettings from './DisplaySettings.vue';
import PrizeForm from './PrizeForm.vue';
import { useFormError, type ChangeEvent } from './setup.ts';

const props = defineProps<{ event: EventDetail; busy: boolean; change: ChangeEvent }>();
const namesOnly = ref(false);
const namesButton = useTemplateRef('namesButton');
const editing = ref<string | null>(null);
const deleting = ref<Prize | null>(null);
const reordering = ref(false);
const feedback = ref('');
const { error, clearError, showError } = useFormError();

async function finishNamesOnly(saved: boolean) {
  namesOnly.value = false;
  if (saved) feedback.value = 'Kazanan sayısı kaydedildi.';
  await nextTick();
  if (saved) {
    const prize = props.event.prizes[0];
    if (prize) document.getElementById('edit-prize-' + prize.id)?.focus();
  } else namesButton.value?.focus();
}

async function finishEdit(prize: Prize, saved: boolean) {
  editing.value = null;
  if (saved) feedback.value = 'Ödül güncellendi.';
  await nextTick();
  document.getElementById('edit-prize-' + prize.id)?.focus();
}

async function move(prize: Prize, index: number, direction: -1 | 1) {
  if (props.busy || reordering.value) return;
  const ids = props.event.prizes.map(({ id }) => id);
  const target = index + direction;
  const neighbor = ids[target];
  if (!neighbor) return;
  ids[index] = neighbor;
  ids[target] = prize.id;
  clearError();
  feedback.value = '';
  reordering.value = true;
  try {
    await props.change('/prizes/order', 'PUT', { prizeIds: ids });
    feedback.value = `“${prize.name}” ${target + 1}. sıraya taşındı.`;
  } catch (cause) {
    showError(cause);
  } finally {
    reordering.value = false;
    await nextTick();
    const row = document.getElementById('prize-' + prize.id);
    const sameDirection = row?.querySelector<HTMLButtonElement>(
      direction === -1 ? '.move-up' : '.move-down',
    );
    const fallback = row?.querySelector<HTMLButtonElement>('.move:not(:disabled)');
    (sameDirection?.disabled ? fallback : sameDirection)?.focus();
  }
}

async function removePrize() {
  if (!deleting.value) return;
  await props.change('/prizes/' + deleting.value.id, 'DELETE');
  feedback.value = 'Ödül silindi.';
}
</script>

<template>
  <section class="prep-stack prep-divider" aria-labelledby="prizes-heading">
    <div class="section-heading prep-actions">
      <div>
        <h2 id="prizes-heading">Ödüller</h2>
        <p class="muted" role="status">
          {{ event.plannedWinners }} kazanan / {{ event.participantCount }} katılımcı
        </p>
      </div>
      <slot name="advance" />
    </div>

    <p v-if="event.plannedWinners > event.participantCount" class="notice" role="status">
      Ödülleri şimdiden girebilirsiniz. Listeyi kilitlerken en az
      {{ event.plannedWinners }} katılımcı gerekir, şu an {{ event.participantCount }} kişi var.
    </p>
    <p v-if="feedback" class="notice notice-success" role="status">{{ feedback }}</p>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

    <div class="prize-entry prep-stack">
      <template v-if="!namesOnly">
        <PrizeForm
          :event="event"
          :busy="busy"
          :change="change"
          @saved="feedback = 'Ödül eklendi.'"
        />
        <div v-if="!event.prizes.length" class="names-only-option">
          <button
            ref="namesButton"
            class="btn btn-quiet"
            type="button"
            :disabled="busy"
            @click="namesOnly = true"
          >
            Ödülsüz çekiliş: sadece isim seç
          </button>
        </div>
      </template>
      <PrizeForm
        v-else
        :event="event"
        :busy="busy"
        :change="change"
        names-only
        @saved="finishNamesOnly(true)"
        @cancel="finishNamesOnly(false)"
      />
    </div>

    <ol v-if="event.prizes.length" class="prizes" aria-label="Çekiliş sırasına göre ödüller">
      <li v-for="(prize, index) in event.prizes" :id="'prize-' + prize.id" :key="prize.id">
        <div class="prize-row">
          <div class="prize-name">
            <span class="num">{{ index + 1 }}.</span>
            <div>
              <strong>{{ prize.name }}</strong>
              <p class="muted">{{ prize.quantity }} kazanan</p>
            </div>
          </div>
          <div class="prep-actions">
            <template v-if="event.prizes.length > 1">
              <button
                class="btn btn-quiet move move-up"
                type="button"
                :disabled="busy || reordering || index === 0"
                :aria-label="`${prize.name} ödülünü yukarı taşı`"
                title="Yukarı taşı"
                @click="move(prize, index, -1)"
              >
                <ArrowUp :size="18" aria-hidden="true" />
              </button>
              <button
                class="btn btn-quiet move move-down"
                type="button"
                :disabled="busy || reordering || index === event.prizes.length - 1"
                :aria-label="`${prize.name} ödülünü aşağı taşı`"
                title="Aşağı taşı"
                @click="move(prize, index, 1)"
              >
                <ArrowDown :size="18" aria-hidden="true" />
              </button>
            </template>
            <button
              v-if="editing !== prize.id"
              :id="'edit-prize-' + prize.id"
              class="btn btn-quiet"
              type="button"
              :disabled="busy"
              :aria-label="`Düzenle: ${prize.name}`"
              @click="editing = prize.id"
            >
              Düzenle
            </button>
            <button
              class="btn btn-quiet delete"
              type="button"
              :disabled="busy"
              :aria-label="`Sil: ${prize.name}`"
              @click="deleting = prize"
            >
              Sil
            </button>
          </div>
        </div>
        <PrizeForm
          v-if="editing === prize.id"
          :prize="prize"
          :event="event"
          :change="change"
          :busy="busy"
          @saved="finishEdit(prize, true)"
          @cancel="finishEdit(prize, false)"
        />
      </li>
    </ol>
    <p v-else class="muted">Henüz ödül eklenmedi.</p>

    <DisplaySettings :event="event" :busy="busy" :change="change" />
    <ConfirmAction
      v-if="deleting"
      title="Ödül silinsin mi?"
      :message="`“${deleting.name}” çekilişten çıkarılacak.`"
      label="Ödülü sil"
      :action="removePrize"
      @close="deleting = null"
    />
  </section>
</template>

<style scoped>
.section-heading,
.prize-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s2);
}
.prize-entry {
  background: var(--bg);
  padding: var(--s4);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
}
.names-only-option {
  border-top: 1px solid var(--line);
  padding-block-start: var(--s2);
}
.prizes {
  list-style: none;
  padding: 0;
}
.prizes li {
  display: grid;
  gap: var(--s3);
  border-top: 1px solid var(--line);
  padding-block: var(--s2);
}
.prize-name {
  display: flex;
  align-items: baseline;
  gap: var(--s2);
}
.move {
  min-width: var(--tap);
}
.delete {
  color: var(--danger);
}
</style>
