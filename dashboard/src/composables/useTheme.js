import { ref, watch } from 'vue';

// Theme preference: 'system' (follows prefers-color-scheme), 'light' or 'dark'. Stored per browser.
// index.html applies the same attribute before the app loads, so there is no flash of the wrong theme.
const STORAGE_KEY = 'ews-theme';
const theme = ref(localStorage.getItem(STORAGE_KEY) || 'system');

watch(theme, (preference) => {
  if (preference === 'system') {
    delete document.documentElement.dataset.theme;
    localStorage.removeItem(STORAGE_KEY);
  } else {
    document.documentElement.dataset.theme = preference;
    localStorage.setItem(STORAGE_KEY, preference);
  }
}, { immediate: true });

export const useTheme = () => theme;
