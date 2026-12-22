<script setup lang="ts">
import { LIMITS, type JoinState } from '@macs/shared';
import { nextTick, onMounted, ref, useTemplateRef } from 'vue';
import WinterScene from '../features/winter/WinterScene.vue';
import { api, ApiError } from '../lib/api.ts';

const props = defineProps<{ code: string }>();
const path = `/join/${encodeURIComponent(props.code)}`;

const state = ref<JoinState | null>(null);
const loadError = ref('');
const unknown = ref(false);
const name = ref('');
const studentNo = ref('');
const guest = ref(false);
const saving = ref(false);
const error = ref('');
const fields = ref<Record<string, string>>({});
const heading = useTemplateRef('heading');

async function load(): Promise<void> {
  loadError.value = '';
  error.value = '';
  try {
    state.value = await api<JoinState>(path);
  } catch (cause) {
    unknown.value = cause instanceof ApiError && cause.status === 404;
    loadError.value = cause instanceof ApiError ? cause.message : 'Sayfa yüklenemedi.';
  }
}

async function join(): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  error.value = '';
  fields.value = {};
  try {
    state.value = await api<JoinState>(path, {
      method: 'POST',
      body: { name: name.value, studentNo: guest.value ? null : studentNo.value },
    });
    await nextTick();
    heading.value?.focus();
  } catch (cause) {
    if (cause instanceof ApiError) {
      fields.value = cause.fields;
      error.value = Object.keys(cause.fields).length ? '' : cause.message;
      // Closed or replaced while the form was open.
      if (cause.code === 'INVALID_STATE' || cause.code === 'NOT_FOUND') await load();
      await nextTick();
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    } else {
      error.value = 'Kayıt yapılamadı. Tekrar deneyin.';
    }
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="join-page on-dark">
    <WinterScene fixed />
    <div class="join-inner">
      <img src="/macs-logo.png" width="72" height="72" alt="MACS" />

      <template v-if="loadError">
        <h1>{{ unknown ? 'Kod geçerli değil' : 'Bağlantı kurulamadı' }}</h1>
        <p role="alert">{{ loadError }}</p>
        <button v-if="!unknown" class="btn btn-secondary" type="button" @click="load">
          Tekrar dene
        </button>
      </template>

      <p v-else-if="!state" role="status">Yükleniyor…</p>

      <template v-else-if="state.me">
        <h1 ref="heading" tabindex="-1">Çekilişe katıldınız</h1>
        <p class="me">{{ state.me.name }}</p>
        <p>
          {{ state.eventName }} çekilişinde adınız listede. Kazananlar salondaki ekranda çıkacak.
        </p>
        <p class="small">
          Sayfayı kapatabilirsiniz. Bu telefonu kullanacak başka biri varsa görevliye adını
          yazdırsın.
        </p>
      </template>

      <template v-else-if="!state.open">
        <template v-if="state.ended">
          <h1>Kayıtlar kapandı</h1>
          <p>{{ state.eventName }} çekilişine artık katılım alınmıyor.</p>
        </template>
        <template v-else>
          <h1>Kayıt şu an kapalı</h1>
          <p>{{ state.eventName }} çekilişine kayıt açıldığında buradan katılabilirsiniz.</p>
          <button class="btn btn-secondary" type="button" @click="load">Tekrar dene</button>
        </template>
      </template>

      <template v-else>
        <h1>{{ state.eventName }}</h1>
        <p>Çekilişe katılmak için adınızı yazın.</p>
        <form class="join-form" novalidate :aria-busy="saving" @submit.prevent="join">
          <div class="field">
            <label for="join-name">Ad soyad</label>
            <input
              id="join-name"
              v-model="name"
              class="input"
              name="name"
              autocomplete="name"
              autocapitalize="words"
              enterkeyhint="next"
              :maxlength="LIMITS.nameLength"
              :aria-invalid="Boolean(fields.name)"
              :aria-describedby="fields.name ? 'join-name-error' : undefined"
            />
            <span v-if="fields.name" id="join-name-error" class="field-error">{{
              fields.name
            }}</span>
          </div>
          <div v-if="!guest" class="field">
            <label for="join-no">Öğrenci numarası</label>
            <input
              id="join-no"
              v-model="studentNo"
              class="input"
              name="student-no"
              inputmode="numeric"
              autocomplete="off"
              enterkeyhint="send"
              maxlength="20"
              :aria-invalid="Boolean(fields.studentNo)"
              :aria-describedby="fields.studentNo ? 'join-no-error' : undefined"
            />
            <span v-if="fields.studentNo" id="join-no-error" class="field-error">{{
              fields.studentNo
            }}</span>
          </div>
          <label class="guest"><input v-model="guest" type="checkbox" /> Öğrenci değilim</label>
          <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
          <button class="btn btn-primary submit" type="submit" :disabled="saving">
            {{ saving ? 'Kaydediliyor…' : 'Çekilişe katıl' }}
          </button>
          <p class="privacy">
            Adınız ve numaranız yalnız bu çekiliş için ESOGÜ Matematik ve Bilgisayar Bilimleri
            Topluluğu (MACS) tarafından kullanılır. Kazanırsanız adınız salondaki ekranda
            gösterilir.
          </p>
        </form>
      </template>
    </div>
  </div>
</template>

<style scoped>
.join-form {
  display: grid;
  gap: var(--s4);
  width: 100%;
  margin-top: var(--s2);
  padding: var(--s5);
  border-radius: var(--radius-card);
  background: var(--bg);
  color: var(--text);
  text-align: left;
}
.join-form :focus-visible {
  outline-color: var(--accent-ink);
}
.guest {
  display: inline-flex;
  align-items: center;
  gap: var(--s2);
  min-height: var(--tap);
}
.guest input {
  width: 1.25rem;
  height: 1.25rem;
  margin: 0;
  accent-color: var(--navy-900);
}
.submit {
  min-height: 56px;
  font-size: var(--text-lg);
}
.privacy {
  color: var(--text-muted);
  font-size: var(--text-sm);
}
.me {
  color: var(--warm) !important;
  font-size: var(--text-xl) !important;
  font-weight: 800;
}
.small {
  font-size: var(--text-md) !important;
}
h1:focus {
  outline: none;
}
</style>
