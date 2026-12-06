<script setup>
import { onMounted, onUnmounted, ref } from 'vue';
import { useTheme } from '../composables/useTheme.js';
import ThemeIcon from './ThemeIcon.vue';

defineProps({ errorMessage: { type: String, default: '' } });

const NAVIGATION = [
  { to: '/', label: 'Beranda' },
  { to: '/monitoring', label: 'Monitoring' },
  { to: '/documents', label: 'Dokumen' },
];
const THEME_OPTIONS = [
  { value: 'system', label: 'Otomatis' },
  { value: 'light', label: 'Terang' },
  { value: 'dark', label: 'Gelap' },
];
const theme = useTheme();

const now = ref(new Date());
let clockTimer;
onMounted(() => { clockTimer = setInterval(() => { now.value = new Date(); }, 10_000); });
onUnmounted(() => clearInterval(clockTimer));
</script>

<template>
  <header class="toolbar">
    <h1>EWS Serpong</h1>

    <nav class="segmented" aria-label="Menu utama">
      <RouterLink v-for="item in NAVIGATION" :key="item.to" :to="item.to">{{ item.label }}</RouterLink>
    </nav>

    <div class="trailing">
      <span v-if="errorMessage" class="connection-error" :title="errorMessage">Tidak terhubung</span>
      <time class="tabular">{{ now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) }}</time>
      <div class="segmented theme-picker" role="radiogroup" aria-label="Tampilan">
        <button
          v-for="option in THEME_OPTIONS"
          :key="option.value"
          type="button"
          role="radio"
          :aria-checked="theme === option.value"
          :aria-label="option.label"
          :title="option.label"
          @click="theme = option.value"
        >
          <ThemeIcon :name="option.value" />
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
/* Translucent toolbar pinned to the top, like a macOS window toolbar */
.toolbar {
  position: sticky; top: 0; z-index: 5;
  display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 16px;
  padding: 10px 24px;
  background: var(--material); backdrop-filter: var(--material-blur); -webkit-backdrop-filter: var(--material-blur);
  border-bottom: .5px solid var(--separator);
}
h1 { margin: 0; font: var(--text-headline); }
nav > a { min-width: 96px; }
.trailing { justify-self: end; display: flex; align-items: center; gap: 14px; font: var(--text-subheadline); color: var(--label-secondary); }
.connection-error { color: var(--status-critical); }
.theme-picker > button { padding: 4px 9px; color: var(--label-secondary); }
.theme-picker > [aria-checked="true"] { color: var(--label); }
@media (max-width: 760px) {
  .toolbar { grid-template-columns: 1fr auto; }
  nav { grid-column: 1 / -1; grid-row: 2; justify-self: stretch; }
}
</style>
