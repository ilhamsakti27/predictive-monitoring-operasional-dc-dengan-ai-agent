<script setup>
import { provide, ref } from 'vue';
import { useDashboard } from './composables/useDashboard.js';
import AppToolbar from './components/AppToolbar.vue';

// Dashboard state is shared with every page through provide/inject.
const dashboard = useDashboard();
provide('dashboard', dashboard);

const toastMessage = ref('');
let toastTimer;
function showToast(message) {
  toastMessage.value = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastMessage.value = ''; }, 4000);
}
provide('showToast', showToast);
</script>

<template>
  <AppToolbar :error-message="dashboard.errorMessage.value" />
  <RouterView />
  <div :class="['toast', { visible: toastMessage }]" role="status">{{ toastMessage }}</div>
</template>

<style scoped>
/* Material HUD notification */
.toast {
  position: fixed; bottom: 24px; left: 50%; transform: translate(-50%, 8px); z-index: 20;
  background: var(--material); backdrop-filter: var(--material-blur); -webkit-backdrop-filter: var(--material-blur);
  color: var(--label); font: 500 14px/20px var(--font-text); padding: 10px 18px; border-radius: var(--radius-capsule);
  box-shadow: var(--shadow-popover); opacity: 0; pointer-events: none;
  transition: opacity var(--duration) var(--easing), transform var(--duration) var(--easing);
}
.toast.visible { opacity: 1; transform: translate(-50%, 0); }
</style>
