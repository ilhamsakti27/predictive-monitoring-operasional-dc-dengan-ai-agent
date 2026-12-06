<script setup>
import { formatTime, isSimulated } from '../format.js';

// One data-source note per page, instead of a label on every panel.
defineProps({ run: { type: Object, default: null } });
</script>

<template>
  <p v-if="run" :class="['note', { simulated: isSimulated(run.source) }]">
    <span>{{ isSimulated(run.source) ? 'Data simulasi, bukan pembacaan BMS' : 'Data BMS' }}</span>
    <span class="secondary">Diperbarui {{ formatTime(run.created_at) }}</span>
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
