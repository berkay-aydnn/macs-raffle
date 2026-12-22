<script setup lang="ts">
import { ref } from 'vue';
import AppDialog from '../../components/AppDialog.vue';
import { useFormError } from './setup.ts';

const props = defineProps<{
  title: string;
  message: string;
  label: string;
  busyLabel?: string;
  action: () => Promise<void>;
}>();
const emit = defineEmits<{ close: [] }>();
const busy = ref(false);
const { error, clearError, showError } = useFormError();

async function confirm() {
  if (busy.value) return;
  busy.value = true;
  clearError();
  try {
    await props.action();
    emit('close');
  } catch (cause) {
    showError(cause);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AppDialog :title="title" :busy="busy" @close="emit('close')">
    <form class="prep-stack" :aria-busy="busy" @submit.prevent="confirm">
      <p>{{ message }}</p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <div class="prep-actions">
        <button
          class="btn btn-secondary"
          type="button"
          autofocus
          :disabled="busy"
          @click="emit('close')"
        >
          Vazgeç
        </button>
        <button class="btn btn-danger" type="submit" :disabled="busy">
          {{ busy ? (busyLabel ?? 'Siliniyor…') : label }}
        </button>
      </div>
    </form>
  </AppDialog>
</template>
