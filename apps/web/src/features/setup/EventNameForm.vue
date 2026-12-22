<script setup lang="ts">
import { LIMITS } from '@macs/shared';
import { ref } from 'vue';
import AppDialog from '../../components/AppDialog.vue';
import { useFormError, type ChangeEvent } from './setup.ts';

const props = defineProps<{ name: string; busy: boolean; change: ChangeEvent }>();
const open = ref(false);
const saving = ref(false);
const draftName = ref('');
const { error, fields, clearError, showError } = useFormError();

function edit() {
  draftName.value = props.name;
  clearError();
  open.value = true;
}

async function save() {
  if (props.busy || saving.value) return;
  saving.value = true;
  clearError();
  try {
    await props.change('', 'PATCH', { name: draftName.value.trim() });
    open.value = false;
  } catch (cause) {
    showError(cause);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <button class="btn btn-quiet" type="button" :disabled="busy" @click="edit">
    Çekiliş adını değiştir
  </button>
  <AppDialog v-if="open" title="Çekiliş adını değiştir" :busy="saving" @close="open = false">
    <form class="prep-stack" :aria-busy="saving" @submit.prevent="save">
      <div class="field">
        <label for="event-name">Çekiliş adı</label>
        <input
          id="event-name"
          v-model="draftName"
          class="input"
          required
          autofocus
          :maxlength="LIMITS.nameLength"
          :aria-invalid="Boolean(fields.name)"
          :aria-describedby="fields.name ? 'event-name-error' : undefined"
        />
        <span v-if="fields.name" id="event-name-error" class="field-error">{{ fields.name }}</span>
      </div>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <div class="prep-actions">
        <button class="btn btn-primary" type="submit" :disabled="busy || saving">
          {{ saving ? 'Kaydediliyor…' : 'Kaydet' }}
        </button>
        <button class="btn btn-quiet" type="button" :disabled="saving" @click="open = false">
          Vazgeç
        </button>
      </div>
    </form>
  </AppDialog>
</template>
