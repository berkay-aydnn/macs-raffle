<script setup lang="ts">
import { LIMITS, type Participant } from '@macs/shared';
import { onMounted, ref, useId, useTemplateRef } from 'vue';
import { useFormError, type ChangeEvent } from './setup.ts';

const props = defineProps<{
  change: ChangeEvent;
  busy: boolean;
  participant?: Participant | undefined;
  focusNumber?: boolean;
}>();
const emit = defineEmits<{ saved: []; cancel: [] }>();
const formId = useId();
const nameInput = useTemplateRef('nameInput');
const numberInput = useTemplateRef('numberInput');
const name = ref(props.participant?.name ?? '');
const externalId = ref(props.participant?.externalId ?? '');
const saving = ref(false);
const { error, fields, clearError, showError } = useFormError();

onMounted(() => {
  if (props.participant) (props.focusNumber ? numberInput : nameInput).value?.focus();
});

async function save() {
  if (props.busy || saving.value) return;
  saving.value = true;
  clearError();
  try {
    const body = { name: name.value.trim(), externalId: externalId.value.trim() || null };
    if (props.participant) {
      await props.change('/participants/' + props.participant.id, 'PATCH', body);
    } else {
      await props.change('/participants', 'POST', body);
      name.value = '';
      externalId.value = '';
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
    <div class="person-fields">
      <div class="field">
        <label :for="formId + '-name'">Ad soyad</label>
        <input
          :id="formId + '-name'"
          ref="nameInput"
          v-model="name"
          class="input"
          required
          :maxlength="LIMITS.nameLength"
          :aria-invalid="Boolean(fields.name)"
          :aria-describedby="fields.name ? formId + '-name-error' : undefined"
        />
        <span v-if="fields.name" :id="formId + '-name-error'" class="field-error">{{
          fields.name
        }}</span>
      </div>
      <div class="field">
        <label :for="formId + '-no'">Numara <span class="muted">(isteğe bağlı)</span></label>
        <input
          :id="formId + '-no'"
          ref="numberInput"
          v-model="externalId"
          class="input"
          :maxlength="LIMITS.externalIdLength"
          :aria-invalid="Boolean(fields.externalId)"
          :aria-describedby="fields.externalId ? formId + '-no-error' : undefined"
        />
        <span v-if="fields.externalId" :id="formId + '-no-error'" class="field-error">{{
          fields.externalId
        }}</span>
      </div>
    </div>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <div class="prep-actions">
      <button class="btn btn-secondary" type="submit" :disabled="busy || saving">
        {{ saving ? 'Kaydediliyor…' : participant ? 'Kaydet' : 'Katılımcı ekle' }}
      </button>
      <button
        v-if="participant"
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
.person-fields {
  display: grid;
  align-items: start;
  gap: var(--s3);
}
@media (min-width: 40rem) {
  .person-fields {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  }
}
</style>
