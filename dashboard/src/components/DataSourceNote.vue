<script setup>
import { formatTime, isSimulated } from '../format.js';
import { t } from '../i18n.js';

// One data-source note per page, instead of a label on every panel.
defineProps({ run: { type: Object, default: null } });
</script>

<template>
  <p v-if="run" :class="['note', { simulated: isSimulated(run.source) }]">
    <span>{{ isSimulated(run.source) ? t('dataSource.simulated') : t('dataSource.bms') }}</span>
    <span class="secondary">{{ t('dataSource.updated', { time: formatTime(run.created_at) }) }}</span>
  </p>
</template>

<style scoped>
.note {
  display: flex; justify-content: space-between; gap: 12px; margin: 0;
  font: var(--text-footnote); color: var(--label-secondary);
  padding: 8px 14px; border-radius: 10px; background: var(--fill-quaternary);
}
.note.simulated { color: var(--label); background: color-mix(in srgb, var(--yellow) 18%, transparent); }
</style>
