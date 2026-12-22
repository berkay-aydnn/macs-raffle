<script setup lang="ts">
import { RouterLink } from 'vue-router';
</script>

<template>
  <div class="prep-page prep-stack">
    <h1>Sayfa bulunamadı</h1>
    <div>
      <RouterLink class="btn btn-primary" :to="{ name: 'home' }">Ana sayfaya dön</RouterLink>
    </div>
  </div>
</template>
