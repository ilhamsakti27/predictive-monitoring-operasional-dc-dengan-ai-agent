<script setup>
import { computed } from 'vue';

const props = defineProps({ latestFindings: { type: Array, required: true }, findings: { type: Array, required: true } });

const tiles = computed(() => {
  const countBySeverity = (severity) => props.latestFindings.filter((finding) => finding.severity === severity).length;
  const reviewed = props.findings.filter((finding) => finding.review_verdict);
  const correct = reviewed.filter((finding) => finding.review_verdict === 'correct').length;
  return [
    { label: 'Darurat & kritis', value: countBySeverity('EMERGENCY') + countBySeverity('CRITICAL'), statusClass: 'status-critical' },
    { label: 'Waspada', value: countBySeverity('WARNING'), statusClass: 'status-warning' },
    { label: 'Pantau', value: countBySeverity('WATCH'), statusClass: 'status-watch' },
    { label: 'Belum dinilai', value: props.findings.length - reviewed.length },
    { label: 'Saran tepat', value: reviewed.length ? `${Math.round((correct / reviewed.length) * 100)}%` : '–' },
  ];
});
</script>

<template>
  <section class="summary" aria-label="Ringkasan alarm">
    <div v-for="tile in tiles" :key="tile.label" :class="['tile', tile.statusClass]">
      <span class="tile-label"><span v-if="tile.statusClass" class="status-dot" /> {{ tile.label }}</span>
      <strong>{{ tile.value }}</strong>
    </div>
  </section>
</template>

<style scoped>
.summary { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
.tile { background: var(--bg-elevated); border-radius: var(--radius-card); box-shadow: var(--shadow-card); padding: 12px 16px; }
.tile-label { font: 600 13px/18px var(--font-text); color: var(--label-secondary); }
.tile.status-critical .tile-label, .tile.status-warning .tile-label, .tile.status-watch .tile-label { color: var(--status-color); }
strong { display: block; margin-top: 2px; font: var(--text-title1); }
@media (max-width: 700px) { .summary { grid-template-columns: repeat(2, 1fr); } }
</style>
