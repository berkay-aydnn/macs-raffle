<script setup lang="ts">
import { watch } from 'vue';
import { RouterView, useRoute } from 'vue-router';
import SiteHeader from './components/SiteHeader.vue';
import SiteFooter from './components/SiteFooter.vue';

const route = useRoute();

function focusMain() {
  document.getElementById('ana-icerik')?.focus();
}

function setRobots(noindex: boolean) {
  const existing = document.head.querySelector('meta[name="robots"]');
  if (!noindex) {
    existing?.remove();
  } else if (!existing) {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.append(meta);
  }
}

watch(
  () => route.name,
  (name) => {
    if (name) setRobots(name !== 'welcome');
  },
  { immediate: true },
);
</script>

<template>
  <a class="skip" href="#ana-icerik" @click.prevent="focusMain">Ana içeriğe geç</a>
  <SiteHeader v-if="!route.meta.bare" />
  <main id="ana-icerik" tabindex="-1" :class="{ 'site-main': !route.meta.bare }">
    <RouterView :key="route.path" />
  </main>
  <SiteFooter v-if="!route.meta.bare" />
</template>

<style scoped>
.site-main {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr);
}

.skip {
  position: fixed;
  z-index: 2;
  inset-block-start: var(--s2);
  inset-inline-start: var(--s2);
  padding: var(--s3) var(--s4);
  border-radius: var(--radius-control);
  background: var(--bg);
  color: var(--navy-900);
}

.skip:not(:focus) {
  clip-path: inset(50%);
}
</style>
