<script setup>
import { computed } from 'vue';
import SideSheet from '../SideSheet.vue';
import StatRow from '../StatRow.vue';
import TimeSeriesChart from '../TimeSeriesChart.vue';
import RelatedFindings from '../RelatedFindings.vue';
import AssetSection from '../AssetSection.vue';
import { THRESHOLDS, floatTargetV } from '../../thresholds.js';
import { STATUS_LABEL, formatNumber } from '../../format.js';
import { t } from '../../i18n.js';

// Battery block detail: internal resistance and voltage per quarter (the cadence of the service reports).
const props = defineProps({
  block: { type: Object, required: true },
  findings: { type: Array, required: true },
});
const emit = defineEmits(['close', 'select-finding']);

const resistanceLimits = THRESHOLDS.internalResistance;
const voltageLimits = THRESHOLDS.blockVoltage;
const quarterTicks = computed(() => props.block.history.map((entry, index) => ({ value: index, label: entry.quarter })));
const formatQuarter = (index) => t('batteryDetail.report', { quarter: props.block.history[index]?.quarter ?? '' });

const resistancePoints = computed(() => props.block.history.map((entry, index) => ({ x: index, y: entry.internalResistanceMohm })));
const voltagePoints = computed(() => props.block.history.map((entry, index) => ({ x: index, y: entry.voltageV })));
// SOP UMRO v2 U1: IR against the block's own baseline; U2: 13.0 V critical, ±0.20 V around the float target.
const resistanceReferences = computed(() => [
  { value: props.block.baselineMohm * (1 + resistanceLimits.criticalIncreaseRatio), label: t('batteryDetail.references.critical', { value: `+${Math.round(resistanceLimits.criticalIncreaseRatio * 100)} %` }), status: 'critical' },
  { value: props.block.baselineMohm * (1 + resistanceLimits.warningIncreaseRatio), label: t('batteryDetail.references.warning', { value: `+${Math.round(resistanceLimits.warningIncreaseRatio * 100)} %` }), status: 'warning' },
]);
const voltageReferences = computed(() => {
  const target = floatTargetV(props.block.history.at(-1)?.temperatureC);
  return [
    { value: voltageLimits.criticalV, label: t('batteryDetail.references.critical', { value: `${formatNumber(voltageLimits.criticalV)} V` }), status: 'critical' },
    { value: target - voltageLimits.maxTargetDeviationV, label: t('batteryDetail.references.warning', { value: `${formatNumber(target - voltageLimits.maxTargetDeviationV, 2)} V` }), status: 'warning' },
  ];
});

const stats = computed(() => [
  { label: t('batteryDetail.stats.voltage'), value: `${formatNumber(props.block.voltageV, 2)} V`, statusClass: `status-${props.block.statusByMetric.voltage}` },
  { label: t('batteryDetail.stats.resistance'), value: `${formatNumber(props.block.internalResistanceMohm, 2)} mΩ`, statusClass: `status-${props.block.statusByMetric.internalResistance}` },
  { label: t('batteryDetail.stats.baseline'), value: `${formatNumber(props.block.baselineMohm, 2)} mΩ` },
  { label: t('batteryDetail.stats.increase'), value: `${formatNumber(props.block.increasePct, 0)} %` },
]);
</script>

<template>
  <SideSheet :label="t('batteryDetail.block', { number: block.blockNo })" @close="emit('close')">
    <template #header>
      <span :class="['status', `status-${block.status}`]"><span class="status-dot" /> {{ STATUS_LABEL[block.status] }}</span>
      <h2>{{ t('batteryDetail.title', { ups: block.upsId, number: block.blockNo }) }}</h2>
      <p class="subtitle">{{ t('batteryDetail.subtitle', { string: block.stringNo }) }}</p>
    </template>

    <StatRow :stats="stats" />

    <section class="panel">
      <h3>{{ t('batteryDetail.resistance') }}</h3>
      <TimeSeriesChart
        :points="resistancePoints"
        :label="t('batteryDetail.resistanceChart', { number: block.blockNo })"
        unit="mΩ"
        :decimals="2"
        :format-x="formatQuarter"
        :x-ticks="quarterTicks"
        :references="resistanceReferences"
        show-markers
      />
    </section>

    <section class="panel">
      <h3>{{ t('batteryDetail.voltage') }}</h3>
      <TimeSeriesChart
        :points="voltagePoints"
        :label="t('batteryDetail.voltageChart', { number: block.blockNo })"
        unit="V"
        :decimals="2"
        :format-x="formatQuarter"
        :x-ticks="quarterTicks"
        :references="voltageReferences"
        :height="170"
        show-markers
      />
    </section>

    <details class="panel data-table">
      <summary>{{ t('common.dataTable') }}</summary>
      <table>
        <thead><tr><th>{{ t('batteryDetail.columns.quarter') }}</th><th>{{ t('batteryDetail.columns.voltage') }}</th><th>{{ t('batteryDetail.columns.resistance') }}</th></tr></thead>
        <tbody>
          <tr v-for="entry in block.history" :key="entry.quarter">
            <td>{{ entry.quarter }}</td>
            <td class="tabular">{{ formatNumber(entry.voltageV, 2) }}</td>
            <td class="tabular">{{ formatNumber(entry.internalResistanceMohm, 2) }}</td>
          </tr>
        </tbody>
      </table>
    </details>

    <AssetSection module="battery" :asset="`${block.upsId}-S${block.stringNo}-B${block.blockNo}`" />
    <RelatedFindings :findings="findings" @select-finding="(id) => emit('select-finding', id)" />
  </SideSheet>
</template>

<style scoped>
.status { font: 600 13px/18px var(--font-text); color: var(--status-color); }
h2 { margin: 4px 0 2px; font: var(--text-title3); }
.subtitle { margin: 0; font: var(--text-footnote); color: var(--label-secondary); }
.panel { background: var(--bg-elevated); border-radius: 12px; padding: 12px 16px 14px; display: flex; flex-direction: column; gap: 10px; }
h3 { margin: 0; font: var(--text-headline); font-size: 15px; }
.data-table summary { color: var(--tint); cursor: pointer; font: var(--text-subheadline); }
table { width: 100%; border-collapse: collapse; font: var(--text-footnote); }
th { text-align: left; font-weight: 600; color: var(--label-secondary); padding: 6px 4px; }
td { padding: 4px; border-top: .5px solid var(--separator); }
th:not(:first-child), td:not(:first-child) { text-align: right; }
</style>
