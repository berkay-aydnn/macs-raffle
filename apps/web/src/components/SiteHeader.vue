<script setup lang="ts">
import { ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { ApiError } from '../lib/api.ts';
import { logout, user } from '../lib/session.ts';

const router = useRouter();
const busy = ref(false);
const error = ref('');

async function signOut() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await logout();
    await router.replace({ name: 'home' });
  } catch (cause) {
    error.value = cause instanceof ApiError ? cause.message : 'Çıkış yapılamadı. Tekrar deneyin.';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <header class="site-header on-dark">
    <div class="container header-inner">
      <RouterLink class="brand" :to="{ name: 'home' }" aria-label="MACS Çekiliş ana sayfa">
        <img src="/macs-logo.png" width="40" height="40" alt="" />
        <span>Çekiliş</span>
      </RouterLink>
      <a class="club" href="https://macsclub.com.tr/">macsclub.com.tr</a>
      <div v-if="user" class="session">
        <span class="username">{{ user.username }}</span>
        <button
          class="btn btn-secondary"
          type="button"
          :disabled="busy"
          :aria-busy="busy"
          @click="signOut"
        >
          {{ busy ? 'Çıkılıyor…' : 'Çıkış' }}
        </button>
      </div>
      <p v-if="error" class="notice notice-error session-error" role="alert">{{ error }}</p>
    </div>
    <!-- Snow lying on the ground below the night sky. -->
    <svg
      v-if="user"
      class="drift"
      viewBox="0 0 1200 24"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d="M0 14Q90 2 210 12T430 13Q540 3 660 12T900 11Q1010 2 1200 14V24H0Z" />
    </svg>
  </header>
</template>

<style scoped>
.site-header {
  background: var(--navy-900);
  color: var(--on-dark);
}
.drift {
  display: block;
  width: 100%;
  height: 1.25rem;
  fill: var(--bg-page);
}
.header-inner,
.session {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s2) var(--s4);
}
.header-inner {
  justify-content: space-between;
  padding-block: var(--s3);
}
.brand,
.club {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
}
.brand {
  gap: var(--s2);
  color: var(--on-dark);
  font: 700 var(--text-lg) / 1 var(--font-mono);
  text-decoration: none;
}
.brand img {
  object-fit: contain;
}
.club,
.username {
  color: var(--on-dark-muted);
  font-size: var(--text-sm);
}
.session {
  min-width: 0;
}
.username {
  overflow-wrap: anywhere;
}
.session-error {
  flex-basis: 100%;
}
@media (min-width: 42rem) {
  .header-inner {
    justify-content: start;
    gap: var(--s5);
  }
  .session {
    margin-inline-start: auto;
  }
}
</style>
