<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, useId, useTemplateRef } from 'vue';

defineProps<{ title: string; busy?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const titleId = useId();
const dialog = useTemplateRef('dialog');
let opener: HTMLElement | null = null;

onMounted(() => {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.value?.showModal();
});

onBeforeUnmount(() => {
  dialog.value?.close();
  void nextTick(() => {
    if (opener?.isConnected && !opener.matches(':disabled')) {
      opener.focus();
    } else if (document.activeElement === document.body) {
      document.getElementById('ana-icerik')?.focus();
    }
  });
});
</script>

<template>
  <dialog ref="dialog" :aria-labelledby="titleId" @cancel.prevent="!busy && emit('close')">
    <h2 :id="titleId">{{ title }}</h2>
    <slot />
  </dialog>
</template>

<style scoped>
dialog {
  width: min(100% - var(--s6), 28rem);
  max-height: calc(100dvh - var(--s6));
  padding: var(--s5);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--bg);
  color: var(--text);
}
dialog::backdrop {
  background: color-mix(in srgb, var(--navy-900) 72%, transparent);
}
h2 {
  margin-block-end: var(--s4);
}
</style>
