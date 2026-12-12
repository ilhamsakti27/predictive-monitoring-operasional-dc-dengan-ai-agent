<script setup>
import { t } from '../i18n.js';

// Small capsule naming where information comes from. Used sparingly, only where sources must be told apart.
// Kinds: simulation, bms, claude, template, placeholder, summary, site_visit, assumption (see locales, sourceLabel.*).
defineProps({ kind: { type: String, required: true } });
</script>

<template>
  <span :class="['source-label', `kind-${kind}`]" :title="t(`sourceLabel.${kind}.description`)">{{ t(`sourceLabel.${kind}.label`) }}</span>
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
