<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useTheme } from '../composables/useTheme.js';
import { LOCALES, intlLocale, locale, t } from '../i18n.js';
import ThemeIcon from './ThemeIcon.vue';

defineProps({ errorMessage: { type: String, default: '' } });

const NAVIGATION = [
  { to: '/', key: 'home' },
  { to: '/monitoring', key: 'monitoring' },
  { to: '/predictions', key: 'predictions' },
  { to: '/standards', key: 'standards' },
  { to: '/documents', key: 'documents' },
  { to: '/customers', key: 'customers' },
  { to: '/copilot', key: 'copilot' },
];
const THEME_OPTIONS = ['system', 'light', 'dark'];
const theme = useTheme();

const now = ref(new Date());
let clockTimer;
onMounted(() => { clockTimer = setInterval(() => { now.value = new Date(); }, 10_000); });
onUnmounted(() => clearInterval(clockTimer));
const clock = computed(() => now.value.toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' }));
</script>

<template>
  <header class="toolbar">
    <h1>EWS Serpong</h1>

    <nav class="segmented" :aria-label="t('nav.label')">
      <RouterLink v-for="item in NAVIGATION" :key="item.to" :to="item.to">{{ t(`nav.${item.key}`) }}</RouterLink>
    </nav>

    <div class="trailing">
      <span v-if="errorMessage" class="connection-error" :title="errorMessage">{{ t('toolbar.disconnected') }}</span>
      <time class="tabular">{{ clock }}</time>
      <div class="segmented theme-picker" role="radiogroup" :aria-label="t('toolbar.theme')">
        <button
          v-for="option in THEME_OPTIONS"
          :key="option"
          type="button"
          role="radio"
          :aria-checked="theme === option"
          :aria-label="t(`toolbar.themes.${option}`)"
          :title="t(`toolbar.themes.${option}`)"
          @click="theme = option"
        >
          <ThemeIcon :name="option" />
        </button>
      </div>
      <!-- Interface language for every page; data written by the system stays in Indonesian. -->
      <div class="segmented language-picker" role="radiogroup" :aria-label="t('toolbar.language')">
        <button
          v-for="option in LOCALES"
          :key="option.value"
          type="button"
          role="radio"
          :lang="option.value"
          :aria-checked="locale === option.value"
          :aria-label="option.name"
          :title="option.name"
          @click="locale = option.value"
        >{{ option.label }}</button>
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
.language-picker > button { min-width: 34px; padding: 4px 8px; font: 600 12px/16px var(--font-text); color: var(--label-secondary); }
.language-picker > [aria-checked="true"] { color: var(--label); }
@media (max-width: 760px) {
  .toolbar { grid-template-columns: 1fr auto; }
  nav { grid-column: 1 / -1; grid-row: 2; justify-self: stretch; }
}
</style>
