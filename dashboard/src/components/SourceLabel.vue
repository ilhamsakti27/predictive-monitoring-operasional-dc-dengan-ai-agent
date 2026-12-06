<script setup>
// Small capsule naming where information comes from. Used sparingly, only where sources must be told apart.
const KINDS = {
  simulation: { label: 'Simulasi', description: 'Angka buatan generator simulasi, bukan dari BMS' },
  bms: { label: 'BMS', description: 'Data dari BMS / service report' },
  claude: { label: 'Claude', description: 'Disusun Claude dari dokumen SOP' },
  template: { label: 'Templat', description: 'Claude tidak tersedia, saran dari templat SOP' },
  placeholder: { label: 'Contoh', description: 'Dokumen contoh, ganti dengan dokumen resmi NeutraDC' },
  summary: { label: 'Ringkasan', description: 'Ringkasan oleh tim, periksa dokumen asli' },
  site_visit: { label: 'Kunjungan', description: 'Disebut narasumber saat kunjungan' },
  assumption: { label: 'Asumsi', description: 'Penempatan oleh tim, belum dari denah resmi' },
};
defineProps({ kind: { type: String, required: true } });
</script>

<template>
  <span :class="['source-label', `kind-${kind}`]" :title="KINDS[kind].description">{{ KINDS[kind].label }}</span>
</template>

<style scoped>
.source-label {
  --label-color: var(--gray);
  display: inline-block; vertical-align: 1px; white-space: nowrap;
  font: 500 11px/15px var(--font-text); padding: 0 7px; border-radius: var(--radius-capsule);
  color: var(--label-color); background: color-mix(in srgb, var(--label-color) 14%, transparent);
}
.kind-simulation, .kind-placeholder { --label-color: var(--brown); }
.kind-bms { --label-color: var(--teal); }
.kind-claude { --label-color: var(--mark-ai); }
.kind-summary { --label-color: var(--blue); }
.kind-site_visit { --label-color: var(--green); }
.kind-assumption { --label-color: var(--orange); }
</style>
