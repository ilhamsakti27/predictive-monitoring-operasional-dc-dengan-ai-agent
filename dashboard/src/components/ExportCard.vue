<script setup>
import { computed, ref } from 'vue';
import Card from './Card.vue';
import { exportUrl } from '../api.js';
import { t } from '../i18n.js';

// CSV export over a period (RCA, audits, reports): sensor readings of one hall, alarms with their response and RCA,
// the EOP record, response and escalation events, or the RCA register. At most 31 days; site dates (WIB).
const DATASETS = ['readings', 'findings', 'procedure_logs', 'events', 'rca'];
const HALLS = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8'];
const MAX_DAYS = 31;
const siteDay = (offsetDays = 0) => new Date(Date.now() + 7 * 3600e3 + offsetDays * 864e5).toISOString().slice(0, 10);

const dataset = ref('findings');
const from = ref(siteDay(-6));
const to = ref(siteDay(0));
const hall = ref('H3');

const days = computed(() => Math.round((new Date(`${to.value}T00:00:00Z`) - new Date(`${from.value}T00:00:00Z`)) / 864e5) + 1);
const problem = computed(() => {
  if (!from.value || !to.value) return t('exportCard.errors.dates');
  if (days.value < 1) return t('exportCard.errors.order');
  if (days.value > MAX_DAYS) return t('exportCard.errors.range', { max: MAX_DAYS });
  return '';
});
const href = computed(() => (problem.value ? null : exportUrl({ dataset: dataset.value, from: from.value, to: to.value, hall: dataset.value === 'readings' ? hall.value : '' })));
</script>

<template>
  <Card :title="t('exportCard.title')">
    <div class="form">
      <label class="field">
        <span>{{ t('exportCard.dataset') }}</span>
        <select v-model="dataset">
          <option v-for="key in DATASETS" :key="key" :value="key">{{ t(`exportCard.datasets.${key}`) }}</option>
        </select>
      </label>
      <label v-if="dataset === 'readings'" class="field">
        <span>{{ t('exportCard.hall') }}</span>
        <select v-model="hall"><option v-for="item in HALLS" :key="item" :value="item">{{ item }}</option></select>
      </label>
      <div class="pair">
        <label class="field"><span>{{ t('exportCard.from') }}</span><input v-model="from" type="date" :max="to"></label>
        <label class="field"><span>{{ t('exportCard.to') }}</span><input v-model="to" type="date" :min="from"></label>
      </div>
      <p :class="['hint', { error: problem }]">{{ problem || t(`exportCard.hints.${dataset}`, { days }) }}</p>
      <a :class="['download', { disabled: !href }]" :href="href || undefined" :aria-disabled="!href" download>{{ t('exportCard.download') }}</a>
    </div>
  </Card>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 10px; }
.field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.field > span { font: 500 12px/16px var(--font-text); color: var(--label-secondary); }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.pair input { padding: 6px 8px; font-size: 14px; }
.hint { margin: 0; font: var(--text-caption1); color: var(--label-secondary); }
.hint.error { color: var(--status-critical); }
.download { display: block; text-align: center; padding: 8px; border-radius: 10px; background: var(--fill-tertiary); color: var(--tint); font: 600 14px/20px var(--font-text); text-decoration: none; }
.download:hover { background: var(--fill-secondary); }
.download.disabled { opacity: .4; pointer-events: none; }
</style>
