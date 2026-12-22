<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ApiError } from '../lib/api.ts';
import { login } from '../lib/session.ts';
import WinterScene from '../features/winter/WinterScene.vue';

const route = useRoute();
const router = useRouter();
const username = ref('');
const password = ref('');
const busy = ref(false);
const error = ref('');
const fields = ref<Record<string, string>>({});
const errorSummary = useTemplateRef('errorSummary');

function returnPath(value: unknown) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//'))
    return '/admin';
  try {
    const target = new URL(value, window.location.origin);
    if (target.origin === window.location.origin && !target.pathname.startsWith('//')) {
      return target.pathname + target.search + target.hash;
    }
  } catch {
    return '/admin';
  }
  return '/admin';
}

async function submit() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  fields.value = {};
  try {
    await login(username.value.trim(), password.value);
    await router.replace(returnPath(route.query.devam));
  } catch (cause) {
    if (cause instanceof ApiError) {
      error.value = cause.message;
      fields.value = cause.fields;
    } else {
      error.value = 'Giriş yapılamadı. Tekrar deneyin.';
    }
    await nextTick();
    errorSummary.value?.focus();
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="night">
    <WinterScene />
    <div class="prep-page login prep-stack">
      <h1>Yönetici girişi</h1>
      <form class="prep-stack" :aria-busy="busy" @submit.prevent="submit">
        <p v-if="error" ref="errorSummary" class="notice notice-error" tabindex="-1" role="alert">
          {{ error }}
        </p>
        <div class="field">
          <label for="username">Kullanıcı adı</label>
          <input
            id="username"
            v-model="username"
            class="input"
            name="username"
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
            required
            maxlength="64"
            :aria-invalid="Boolean(fields.username)"
            :aria-describedby="fields.username ? 'username-error' : undefined"
          />
          <span v-if="fields.username" id="username-error" class="field-error">{{
            fields.username
          }}</span>
        </div>
        <div class="field">
          <label for="password">Şifre</label>
          <input
            id="password"
            v-model="password"
            class="input"
            name="password"
            type="password"
            autocomplete="current-password"
            required
            maxlength="256"
            :aria-invalid="Boolean(fields.password)"
            :aria-describedby="fields.password ? 'password-error' : undefined"
          />
          <span v-if="fields.password" id="password-error" class="field-error">{{
            fields.password
          }}</span>
        </div>
        <div>
          <button class="btn btn-primary" type="submit" :disabled="busy">
            {{ busy ? 'Giriş yapılıyor…' : 'Giriş yap' }}
          </button>
        </div>
      </form>
      <p class="muted">
        Yalnız denemek istiyorsanız <RouterLink :to="{ name: 'demo' }">demoyu açın</RouterLink>,
        hesap gerekmez.
      </p>
    </div>
  </div>
</template>

<style scoped>
.night {
  position: relative;
  min-height: 100%;
  padding: var(--s7) var(--s4) clamp(8rem, 24vh, 14rem);
  background: var(--navy-900);
}
.login {
  position: relative;
  z-index: 1;
  width: min(100%, 27rem);
  padding: var(--s6) var(--s5);
  border-radius: var(--radius-card);
  background: var(--bg);
}
</style>
