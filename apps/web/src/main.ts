import { createApp } from 'vue';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-ext-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import '@fontsource/jetbrains-mono/latin-ext-700.css';
import './styles/base.css';
import App from './App.vue';
import { router } from './router/index.ts';

createApp(App).use(router).mount('#app');
