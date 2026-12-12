<script setup>
import { onMounted, onUnmounted } from 'vue';
import { t } from '../i18n.js';

// Sheet sliding in from the right over a scrim, closed with "Selesai", Escape or a click outside.
defineProps({ label: { type: String, required: true } });
const emit = defineEmits(['close']);

const closeOnEscape = (event) => event.key === 'Escape' && emit('close');
onMounted(() => window.addEventListener('keydown', closeOnEscape));
onUnmounted(() => window.removeEventListener('keydown', closeOnEscape));
</script>

<template>
  <div class="scrim" @click.self="emit('close')">
    <aside class="sheet" role="dialog" aria-modal="true" :aria-label="label">
      <header>
        <div class="heading"><slot name="header" /></div>
        <button type="button" class="plain" @click="emit('close')">{{ t('common.done') }}</button>
      </header>
      <div class="body"><slot /></div>
    </aside>
  </div>
</template>

<style scoped>
.scrim { position: fixed; inset: 0; z-index: 10; display: flex; justify-content: flex-end; background: var(--scrim); animation: fade-in var(--duration) var(--easing); }
.sheet {
  width: min(720px, 100%); height: 100%; display: flex; flex-direction: column;
  background: var(--bg-grouped); box-shadow: var(--shadow-popover); border-radius: 16px 0 0 16px; overflow: hidden;
  animation: slide-in .3s var(--easing);
}
@keyframes fade-in { from { opacity: 0; } }
@keyframes slide-in { from { transform: translateX(32px); opacity: .6; } }
header {
  display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 18px 22px 14px;
  background: var(--material); backdrop-filter: var(--material-blur); -webkit-backdrop-filter: var(--material-blur);
  border-bottom: .5px solid var(--separator);
}
header .plain { font-weight: 600; }
.heading { min-width: 0; }
.body { overflow: auto; padding: 18px 22px 32px; display: flex; flex-direction: column; gap: 16px; }
/* Content scrolls instead of shrinking (an overflow:hidden child would otherwise collapse to zero height). */
.body > * { flex-shrink: 0; }
</style>
