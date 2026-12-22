<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { RouterLink } from 'vue-router';
import { Maximize } from '@lucide/vue';
import DemoStage from '../features/demo/DemoStage.vue';
import { useProjectorScreen } from '../features/presentation/useProjectorScreen.ts';
import WinterScene from '../features/winter/WinterScene.vue';

const scene = useTemplateRef('scene');
const { fullscreen, canFullscreen, enterFullscreen } = useProjectorScreen();
</script>

<template>
  <div class="demo-page on-dark">
    <WinterScene ref="scene" fixed />
    <div class="bar">
      <RouterLink class="btn btn-quiet" :to="{ name: 'home' }">Ana sayfa</RouterLink>
      <button
        v-if="canFullscreen && !fullscreen"
        class="btn btn-secondary"
        type="button"
        @click="enterFullscreen"
      >
        <Maximize :size="18" aria-hidden="true" /> Tam ekran
      </button>
    </div>
    <h1>MACS Çekiliş demosu</h1>
    <DemoStage class="stage" @reveal="scene?.burst()" />
  </div>
</template>

<style scoped>
.demo-page {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--s4);
  min-height: 100dvh;
  padding: var(--s3) var(--s4) var(--s6);
  background: var(--navy-900);
  color: var(--on-dark);
  text-align: center;
}
.demo-page > :not(.scene) {
  position: relative;
  z-index: 1;
}
.bar {
  display: flex;
  justify-content: space-between;
  width: 100%;
}
h1 {
  font-size: var(--text-lg);
}
.stage {
  max-width: 80rem;
  margin-block: auto;
}
</style>
