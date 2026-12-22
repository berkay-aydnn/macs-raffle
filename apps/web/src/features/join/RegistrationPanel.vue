<script setup lang="ts">
import type { EventDetail } from '@macs/shared';
import { ref } from 'vue';
import { RouterLink } from 'vue-router';
import { QrCode as QrIcon } from '@lucide/vue';
import ConfirmAction from '../setup/ConfirmAction.vue';
import { useFormError, type ChangeEvent } from '../setup/setup.ts';

const props = defineProps<{ event: EventDetail; busy: boolean; change: ChangeEvent }>();
const renewing = ref(false);
const note = ref('');
const { error, clearError, showError } = useFormError();

async function set(open: boolean): Promise<void> {
  clearError();
  note.value = '';
  try {
    await props.change('/registration', 'POST', { open });
  } catch (cause) {
    showError(cause);
  }
}
async function renew(): Promise<void> {
  await props.change('/registration', 'POST', { open: true, renewCode: true });
  note.value = 'Yeni kod hazır. Eski kod artık çalışmaz, girişteki kodu değiştirin.';
}
</script>

<template>
  <section class="registration prep-stack" aria-labelledby="registration-heading">
    <div>
      <h3 id="registration-heading">
        {{ event.registrationOpen ? 'QR kaydı açık' : 'QR kaydı kapalı' }}
      </h3>
      <p class="muted">
        {{
          event.registrationOpen
            ? 'Girişteki kodu okutan herkes kendini listeye ekler. Çekilişten önce kaydı kapatın.'
            : 'Kodu okutanlar kaydın kapalı olduğunu görür.'
        }}
      </p>
    </div>
    <p v-if="note" class="notice notice-success" role="status">{{ note }}</p>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <div class="prep-actions">
      <RouterLink
        v-if="event.registrationOpen"
        class="btn btn-primary"
        :to="{ name: 'qr', params: { id: event.id } }"
        target="_blank"
      >
        <QrIcon :size="18" aria-hidden="true" /> QR kodunu göster
      </RouterLink>
      <button
        class="btn btn-secondary"
        type="button"
        :disabled="busy"
        @click="set(!event.registrationOpen)"
      >
        {{ event.registrationOpen ? 'Kaydı kapat' : 'Kaydı aç' }}
      </button>
      <button
        v-if="event.registrationOpen"
        class="btn btn-quiet"
        type="button"
        :disabled="busy"
        @click="renewing = true"
      >
        Kodu yenile
      </button>
    </div>
    <ConfirmAction
      v-if="renewing"
      title="QR kodu yenilensin mi?"
      message="Eski kod çalışmaz olur; bastığınız ya da paylaştığınız kodları değiştirmeniz gerekir. Kayıtlı kişiler listede kalır."
      label="Kodu yenile"
      busy-label="Yenileniyor…"
      :action="renew"
      @close="renewing = false"
    />
  </section>
</template>

<style scoped>
.registration {
  padding: var(--s4);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--bg);
}
</style>
