<script setup lang="ts">
import { LIMITS, type EventDetail, type Prize } from '@macs/shared';
import { nextTick, onMounted, ref, useId, useTemplateRef } from 'vue';
import { useFormError, type ChangeEvent } from './setup.ts';

const props = defineProps<{
  event: EventDetail;
  busy: boolean;
  change: ChangeEvent;
  prize?: Prize | undefined;
  namesOnly?: boolean;
}>();
const emit = defineEmits<{ saved: []; cancel: [] }>();
const id = useId();
const nameInput = useTemplateRef('nameInput');
const quantityInput = useTemplateRef('quantityInput');
const name = ref(props.prize?.name ?? '');
const quantity = ref<number | ''>(props.prize?.quantity ?? 1);
const saving = ref(false);
const { error, fields, clearError, showError } = useFormError();

onMounted(() => {
  if (props.prize || props.namesOnly) (props.namesOnly ? quantityInput : nameInput).value?.focus();
});

async function save() {
  if (props.busy || saving.value || quantity.value === '') return;
  clearError();
  const proposed = props.event.plannedWinners - (props.prize?.quantity ?? 0) + quantity.value;
  const reducing = props.prize && quantity.value < props.prize.quantity;
  if (proposed > props.event.participantCount && !reducing) {
    fields.value = { quantity: 'Toplam kazanan sayısı katılımcı sayısını aşamaz.' };
    return;
  }
  saving.value = true;
  try {
    const body = {
      name: props.namesOnly ? 'Kazanan' : name.value.trim(),
      quantity: quantity.value,
    };
    if (props.prize) await props.change('/prizes/' + props.prize.id, 'PATCH', body);
    else await props.change('/prizes', 'POST', body);

    if (!props.prize && !props.namesOnly) {
      name.value = '';
      quantity.value = 1;
      await nextTick();
      nameInput.value?.focus();
    }
    emit('saved');
  } catch (cause) {
    showError(cause);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <form class="prep-stack" :aria-busy="saving" @submit.prevent="save">
    <div class="prize-fields">
      <div v-if="!namesOnly" class="field">
        <label :for="id + '-name'">Ödül adı</label>
        <input
          :id="id + '-name'"
          ref="nameInput"
          v-model="name"
          class="input"
          required
          :maxlength="LIMITS.nameLength"
          :aria-invalid="Boolean(fields.name)"
          :aria-describedby="fields.name ? id + '-name-error' : undefined"
        />
        <span v-if="fields.name" :id="id + '-name-error'" class="field-error">{{
          fields.name
        }}</span>
      </div>
      <div class="field">
        <label :for="id + '-quantity'">Kazanan sayısı</label>
        <input
          :id="id + '-quantity'"
          ref="quantityInput"
          v-model.number="quantity"
          class="input"
          type="number"
          inputmode="numeric"
          min="1"
          :max="LIMITS.participantsPerEvent"
          step="1"
          required
          :aria-invalid="Boolean(fields.quantity)"
          :aria-describedby="fields.quantity ? id + '-quantity-error' : undefined"
        />
        <span
          v-if="fields.quantity"
          :id="id + '-quantity-error'"
          class="field-error"
          role="alert"
          >{{ fields.quantity }}</span
        >
      </div>
    </div>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <div class="prep-actions">
      <button class="btn btn-secondary" type="submit" :disabled="busy || saving">
        {{ saving ? 'Kaydediliyor…' : prize || namesOnly ? 'Kaydet' : 'Ödül ekle' }}
      </button>
      <button
        v-if="prize || namesOnly"
        class="btn btn-quiet"
        type="button"
        :disabled="saving"
        @click="emit('cancel')"
      >
        Vazgeç
      </button>
    </div>
  </form>
</template>

<style scoped>
.prize-fields {
  display: grid;
  align-items: start;
  gap: var(--s3);
}
@media (min-width: 40rem) {
  .prize-fields:has(> :nth-child(2)) {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  }
}
</style>
