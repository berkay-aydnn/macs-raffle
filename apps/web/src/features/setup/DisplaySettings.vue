<script setup lang="ts">
import { LIMITS, type EventDetail } from '@macs/shared';
import { computed, ref, watch } from 'vue';
import { useFormError, type ChangeEvent } from './setup.ts';

const props = defineProps<{ event: EventDetail; busy: boolean; change: ChangeEvent }>();
const seconds = ref<number | ''>(props.event.animationMs / 1000);
const sound = ref(props.event.soundEnabled);
const mask = ref(props.event.maskNames);
const saving = ref(false);
const saved = ref(false);
const { error, fields, clearError, showError } = useFormError();
const changed = computed(
  () =>
    seconds.value !== props.event.animationMs / 1000 ||
    sound.value !== props.event.soundEnabled ||
    mask.value !== props.event.maskNames,
);

watch(
  () => props.event.animationMs,
  (ms, previous) => {
    if (seconds.value === previous / 1000) seconds.value = ms / 1000;
  },
);
watch(
  () => props.event.soundEnabled,
  (enabled, previous) => {
    if (sound.value === previous) sound.value = enabled;
  },
);
watch(
  () => props.event.maskNames,
  (enabled, previous) => {
    if (mask.value === previous) mask.value = enabled;
  },
);

async function save() {
  if (props.busy || saving.value || seconds.value === '' || !changed.value) return;
  saving.value = true;
  saved.value = false;
  clearError();
  try {
    const event = await props.change('', 'PATCH', {
      animationMs: Math.round(seconds.value * 1000),
      soundEnabled: sound.value,
      maskNames: mask.value,
    });
    seconds.value = event.animationMs / 1000;
    sound.value = event.soundEnabled;
    mask.value = event.maskNames;
    saved.value = true;
  } catch (cause) {
    showError(cause);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <details class="settings prep-divider">
    <summary>Gösterim ayarları</summary>
    <form class="prep-stack" :aria-busy="saving" @input="saved = false" @submit.prevent="save">
      <div class="field duration">
        <label for="animation-seconds">Animasyon süresi (saniye)</label>
        <input
          id="animation-seconds"
          v-model.number="seconds"
          class="input"
          type="number"
          inputmode="decimal"
          :min="LIMITS.animationMinMs / 1000"
          :max="LIMITS.animationMaxMs / 1000"
          step="0.001"
          required
          :aria-invalid="Boolean(fields.animationMs)"
          :aria-describedby="fields.animationMs ? 'animation-error' : undefined"
        />
        <span v-if="fields.animationMs" id="animation-error" class="field-error">{{
          fields.animationMs
        }}</span>
      </div>
      <div>
        <label class="check-row">
          <input
            v-model="sound"
            type="checkbox"
            :aria-invalid="Boolean(fields.soundEnabled)"
            :aria-describedby="fields.soundEnabled ? 'sound-error' : undefined"
          />
          Çekiliş sesi
        </label>
        <p v-if="fields.soundEnabled" id="sound-error" class="field-error">
          {{ fields.soundEnabled }}
        </p>
      </div>
      <div>
        <label class="check-row">
          <input
            v-model="mask"
            type="checkbox"
            :aria-invalid="Boolean(fields.maskNames)"
            :aria-describedby="fields.maskNames ? 'mask-help mask-error' : 'mask-help'"
          />
          Soyadlarını maskeyle göster
        </label>
        <p id="mask-help" class="muted">
          Sunum ekranında “Deniz Örnek” adı “Deniz Ö.” olarak görünür.
        </p>
        <p v-if="fields.maskNames" id="mask-error" class="field-error">{{ fields.maskNames }}</p>
      </div>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <p v-if="saved" class="notice notice-success" role="status">Gösterim ayarları kaydedildi.</p>
      <div>
        <button class="btn btn-secondary" type="submit" :disabled="busy || saving || !changed">
          {{ saving ? 'Kaydediliyor…' : 'Ayarları kaydet' }}
        </button>
      </div>
    </form>
  </details>
</template>

<style scoped>
.settings summary {
  align-content: center;
  min-height: var(--tap);
  cursor: pointer;
  font-weight: 700;
}
.settings form {
  margin-block-start: var(--s3);
}
.duration {
  max-width: 18rem;
}
.check-row {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  gap: var(--s2);
  cursor: pointer;
}
.check-row input {
  width: var(--s4);
  height: var(--s4);
  margin: 0;
  accent-color: var(--navy-900);
}
</style>
