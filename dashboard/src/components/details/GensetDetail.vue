<script setup>
import { computed } from 'vue';
import SideSheet from '../SideSheet.vue';
import StatRow from '../StatRow.vue';
import TimeSeriesChart from '../TimeSeriesChart.vue';
import RelatedFindings from '../RelatedFindings.vue';
import AssetSection from '../AssetSection.vue';
import { THRESHOLDS } from '../../thresholds.js';
import { STATUS_LABEL, formatDate, formatMonth, formatNumber } from '../../format.js';
import { t } from '../../i18n.js';

// Generator detail: the last 12 monthly load tests, one small chart per measure (never two scales on one chart).
const props = defineProps({
  genset: { type: Object, required: true },
  findings: { type: Array, required: true },
});
const emit = defineEmits(['close', 'select-finding']);

const limits = THRESHOLDS.genset;
const testTicks = computed(() => props.genset.history.map((test, index) => ({ value: index, label: formatMonth(test.testDate) })));
const formatTest = (index) => t('gensetDetail.test', { date: formatDate(props.genset.history[index]?.testDate) });
const critical = (value) => t('gensetDetail.references.critical', { value });
const warning = (value) => t('gensetDetail.references.warning', { value });
const seriesOf = (selectValue) => props.genset.history.map((test, index) => ({ x: index, y: selectValue(test) }));

const charts = computed(() => [
  {
    title: t('gensetDetail.charts.voltage'), unit: 'V', decimals: 1, points: seriesOf((test) => test.averageVoltage),
    references: [
      { value: limits.nominalVoltageV * (1 - limits.voltageTolerance), label: critical(`${formatNumber(limits.nominalVoltageV * (1 - limits.voltageTolerance), 0)} V`), status: 'critical' },
      { value: limits.nominalVoltageV * (1 - limits.maxRegulationDeviation), label: warning(`${formatNumber(limits.nominalVoltageV * (1 - limits.maxRegulationDeviation), 0)} V`), status: 'warning' },
    ],
  },
  {
    title: t('gensetDetail.charts.frequency'), unit: 'Hz', decimals: 1, points: seriesOf((test) => test.frequencyHz),
    references: [{ value: limits.nominalFrequencyHz * (1 - limits.frequencyTolerance), label: critical(`${formatNumber(limits.nominalFrequencyHz * (1 - limits.frequencyTolerance))} Hz`), status: 'critical' }],
  },
  {
    title: t('gensetDetail.charts.starter'), unit: 'V', decimals: 1, points: seriesOf((test) => test.starterVoltageV),
    references: [{ value: limits.minStarterVoltageV, label: warning(`${formatNumber(limits.minStarterVoltageV)} V`), status: 'warning' }],
  },
  {
    title: t('gensetDetail.charts.cetane'), unit: '', decimals: 0, points: seriesOf((test) => test.fuelCetane),
    references: [{ value: limits.minFuelCetane, label: warning(String(limits.minFuelCetane)), status: 'warning' }],
  },
]);

const stats = computed(() => [
  { label: t('gensetDetail.stats.phaseVoltage'), value: `${props.genset.phaseVoltages.map((voltage) => formatNumber(voltage, 0)).join(' / ')} V` },
  { label: t('gensetDetail.stats.frequency'), value: `${formatNumber(props.genset.frequencyHz)} Hz` },
  { label: t('gensetDetail.stats.starter'), value: `${formatNumber(props.genset.starterVoltageV)} V` },
  { label: t('gensetDetail.stats.cetane'), value: formatNumber(props.genset.fuelCetane, 0) },
]);
</script>

<template>
  <SideSheet :label="genset.id" @close="emit('close')">
    <template #header>
      <span :class="['status', `status-${genset.status}`]"><span class="status-dot" /> {{ STATUS_LABEL[genset.status] }}</span>
      <h2>{{ genset.id }}</h2>
      <p class="subtitle">{{ t('gensetDetail.subtitle', { date: formatDate(genset.testDate) }) }}</p>
    </template>

    <StatRow :stats="stats" />

    <div class="chart-grid">
      <section v-for="chart in charts" :key="chart.title" class="panel">
        <h3>{{ chart.title }}</h3>
        <TimeSeriesChart
          :points="chart.points"
          :label="t('gensetDetail.chartLabel', { title: chart.title, id: genset.id })"
          :unit="chart.unit"
          :decimals="chart.decimals"
          :format-x="formatTest"
          :x-ticks="testTicks"
          :references="chart.references"
          :height="160"
          show-markers
        />
      </section>
    </div>

    <details class="panel data-table">
      <summary>{{ t('common.dataTable') }}</summary>
      <table>
        <thead><tr><th>{{ t('gensetDetail.columns.date') }}</th><th>L1 / L2 / L3 (V)</th><th>Hz</th><th>{{ t('gensetDetail.columns.starter') }}</th><th>{{ t('gensetDetail.columns.cetane') }}</th></tr></thead>
        <tbody>
          <tr v-for="test in genset.history" :key="test.testDate">
            <td>{{ formatDate(test.testDate) }}</td>
            <td class="tabular">{{ test.phaseVoltages.map((voltage) => formatNumber(voltage)).join(' / ') }}</td>
            <td class="tabular">{{ formatNumber(test.frequencyHz) }}</td>
            <td class="tabular">{{ formatNumber(test.starterVoltageV) }}</td>
            <td class="tabular">{{ formatNumber(test.fuelCetane, 0) }}</td>
          </tr>
        </tbody>
      </table>
    </details>

    <AssetSection module="genset" :asset="genset.id" />
    <RelatedFindings :findings="findings" @select-finding="(id) => emit('select-finding', id)" />
  </SideSheet>
</template>

<style scoped>
.status { font: 600 13px/18px var(--font-text); color: var(--status-color); }
h2 { margin: 4px 0 2px; font: var(--text-title3); }
.subtitle { margin: 0; font: var(--text-footnote); color: var(--label-secondary); }
.chart-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.panel { background: var(--bg-elevated); border-radius: 12px; padding: 12px 14px 12px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
h3 { margin: 0; font: var(--text-headline); font-size: 15px; }
.data-table summary { color: var(--tint); cursor: pointer; font: var(--text-subheadline); }
table { width: 100%; border-collapse: collapse; font: var(--text-footnote); }
th { text-align: left; font-weight: 600; color: var(--label-secondary); padding: 6px 4px; }
td { padding: 4px; border-top: .5px solid var(--separator); }
th:not(:first-child), td:not(:first-child) { text-align: right; }
@media (max-width: 640px) { .chart-grid { grid-template-columns: 1fr; } }
</style>
