import { onMounted, onUnmounted, ref } from 'vue';
import { fetchAnalytics } from '../api.js';

const REFRESH_INTERVAL_MS = 5 * 60_000;

// One shared copy: the Prediksi page and the PAC panel on Monitoring read the same analysis.
const analytics = ref(null);
const loading = ref(false);
const errorMessage = ref('');
let users = 0;
let timer;

async function load() {
  loading.value = true;
  try {
    analytics.value = await fetchAnalytics();
    errorMessage.value = '';
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    loading.value = false;
  }
}

/** Predictions, battery plan, lifecycle and PAC performance, refreshed every 5 minutes while a page uses them. */
export function useAnalytics() {
  onMounted(() => {
    users += 1;
    if (!analytics.value && !loading.value) load();
    if (users === 1) timer = setInterval(load, REFRESH_INTERVAL_MS);
  });
  onUnmounted(() => {
    users -= 1;
    if (!users) clearInterval(timer);
  });
  return { analytics, loading, errorMessage, reload: load };
}
