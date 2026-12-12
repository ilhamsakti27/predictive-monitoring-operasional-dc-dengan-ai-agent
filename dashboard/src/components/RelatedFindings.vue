<script setup>
import { SEVERITY_LABEL, SEVERITY_STATUS_CLASS, formatDateTime } from '../format.js';
import { t } from '../i18n.js';

// Alarms raised for one asset, newest first. Clicking one opens the finding sheet.
defineProps({ findings: { type: Array, required: true } });
const emit = defineEmits(['select-finding']);
</script>

<template>
  <section class="related">
    <h3>{{ t('relatedFindings.title') }}</h3>
    <p v-if="!findings.length" class="secondary">{{ t('relatedFindings.empty') }}</p>
    <ul v-else>
      <li v-for="finding in findings.slice(0, 6)" :key="finding.id">
        <button type="button" :class="['row', SEVERITY_STATUS_CLASS[finding.severity]]" @click="emit('select-finding', finding.id)">
          <span class="status-dot" :title="SEVERITY_LABEL[finding.severity]" />
          <span class="problem">{{ finding.analysis.problem_name }}</span>
          <time>{{ formatDateTime(finding.created_at) }}</time>
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.related { background: var(--bg-elevated); border-radius: 12px; padding: 12px 16px; }
h3 { margin: 0 0 6px; font: var(--text-headline); font-size: 15px; }
p { margin: 0; font: var(--text-subheadline); }
ul { list-style: none; margin: 0 -8px; padding: 0; }
.row { width: 100%; display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: center; text-align: left; background: transparent; color: var(--label); font: var(--text-subheadline); padding: 7px 8px; border-radius: 8px; }
time { font: var(--text-caption1); color: var(--label-secondary); }
</style>
