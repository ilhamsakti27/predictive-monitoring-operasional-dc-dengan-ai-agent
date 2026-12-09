<script setup>
import { computed, ref, watch } from 'vue';
import Card from './Card.vue';
import Sparkline from './Sparkline.vue';
import { THRESHOLDS, statusRank } from '../thresholds.js';
import { describeRackPosition } from '../data/floorPlan.js';
import { groupStatus, racksByHall } from '../assets.js';
import { STATUS_LABEL, formatNumber } from '../format.js';
import { t } from '../i18n.js';

// Rack inlet temperature and humidity of every hall: pick a hall, see its racks per row with a 6-hour trend.
// Click a tile for its 7-day detail.
const props = defineProps({
  racks: { type: Array, required: true },
  assetStatus: { type: Map, required: true },        // rack id -> status including alarms (siteStatus)
  alarmAssetIds: { type: Set, required: true },
});
const emit = defineEmits(['select-asset']);

const halls = computed(() => [...racksByHall(props.racks).entries()]
  .map(([hall, hallRacks]) => ({ hall, racks: hallRacks, status: groupStatus(props.assetStatus, hallRacks.map((rack) => rack.rackId)) }))
  .sort((first, second) => first.hall.localeCompare(second.hall, undefined, { numeric: true })));

// Opens on the hall that needs attention most; the user's choice is kept until the data changes it.
const selectedHall = ref(null);
const worstHall = computed(() => halls.value.reduce((worst, hall) => (statusRank(hall.status) > statusRank(worst?.status) ? hall : worst), halls.value[0])?.hall ?? null);
watch(worstHall, (hall, previousHall) => {
  if (!selectedHall.value || selectedHall.value === previousHall || !halls.value.some((entry) => entry.hall === selectedHall.value)) selectedHall.value = hall;
}, { immediate: true });

const currentHall = computed(() => halls.value.find((hall) => hall.hall === selectedHall.value) ?? null);
const rows = computed(() => {
  const byRow = new Map();
  for (const rack of [...(currentHall.value?.racks || [])].sort((first, second) => first.rowLabel.localeCompare(second.rowLabel) || first.position - second.position)) {
    if (!byRow.has(rack.rowLabel)) byRow.set(rack.rowLabel, []);
    byRow.get(rack.rowLabel).push(rack);
  }
  return [...byRow.values()].map((rowRacks) => ({ title: describeRackPosition(rowRacks[0]).rowText, racks: rowRacks }));
});
const location = computed(() => (currentHall.value ? describeRackPosition(currentHall.value.racks[0]).floorName : ''));

const withReadings = computed(() => (currentHall.value?.racks || []).filter((rack) => rack.hasReading));
const average = (key) => withReadings.value.reduce((sum, rack) => sum + rack[key], 0) / (withReadings.value.length || 1);
const siteCounts = computed(() => {
  const counts = { warning: 0, critical: 0 };
  for (const rack of props.racks) {
    const status = props.assetStatus.get(rack.rackId);
    if (status in counts) counts[status]++;
  }
  return counts;
});
const thresholdHint = computed(() => t('rackPanel.hint', {
  preAlarm: formatNumber(THRESHOLDS.temperature.preAlarmHighC), alarm: THRESHOLDS.temperature.alarmHighC,
  humidityAlarm: THRESHOLDS.humidity.alarmPct, humidityCritical: THRESHOLDS.humidity.criticalPct,
}));
</script>

<template>
  <Card :title="t('rackPanel.title')" :subtitle="t('rackPanel.subtitle', { total: racks.length, critical: siteCounts.critical, warning: siteCounts.warning })">
    <p v-if="!racks.length" class="secondary">{{ t('rackPanel.empty') }}</p>
    <template v-else>
      <div class="hall-picker segmented" role="group" :aria-label="t('rackPanel.hallPicker')">
        <button
          v-for="hall in halls"
          :key="hall.hall"
          type="button"
          :class="`status-${hall.status || 'none'}`"
          :aria-pressed="hall.hall === selectedHall"
          :aria-label="t('rackPanel.hallStatus', { hall: hall.hall, status: STATUS_LABEL[hall.status || 'none'] })"
          @click="selectedHall = hall.hall"
        >
          <span v-if="hall.status && hall.status !== 'ok'" class="status-dot" /> {{ hall.hall }}
        </button>
      </div>

      <div v-if="currentHall" class="hall-heading">
        <h3>{{ t('rackPanel.hallTitle', { hall: currentHall.hall }) }} <span class="secondary">{{ location }}</span></h3>
        <span v-if="withReadings.length" class="averages" :title="thresholdHint">
          {{ t('rackPanel.averages', { temperature: formatNumber(average('temperatureC')), humidity: formatNumber(average('humidityPct'), 0) }) }}
        </span>
      </div>

      <section v-for="row in rows" :key="row.title" class="row" :aria-label="row.title">
        <h4>{{ row.title }}</h4>
        <div class="grid">
          <button
            v-for="rack in row.racks"
            :key="rack.id"
            type="button"
            :class="['tile', `status-${rack.status}`, { 'has-alarm': alarmAssetIds.has(rack.id) }]"
            :aria-label="rack.hasReading
              ? t('rackPanel.rackReading', { id: rack.rackId, temperature: formatNumber(rack.temperatureC), humidity: formatNumber(rack.humidityPct, 0) })
              : t('rackPanel.rackNoData', { id: rack.rackId })"
            @click="emit('select-asset', rack.id)"
          >
            <span class="name"><span class="status-dot" /> {{ rack.label }}</span>
            <template v-if="rack.hasReading">
              <span :class="['temperature', `status-${rack.statusByMetric.temperature}`]">{{ formatNumber(rack.temperatureC) }}<small>°C</small></span>
              <span :class="['metric', `status-${rack.statusByMetric.humidity}`]">{{ t('rackPanel.humidity', { value: formatNumber(rack.humidityPct, 0) }) }}</span>
              <Sparkline :class="`status-${rack.statusByMetric.temperature}`" :values="rack.temperatureTrend" :references="[THRESHOLDS.temperature.preAlarmHighC, THRESHOLDS.temperature.alarmHighC]" :height="22" />
            </template>
            <span v-else class="metric">{{ t('common.noData') }}</span>
          </button>
        </div>
      </section>
    </template>
  </Card>
</template>

<style scoped>
.hall-picker { display: flex; width: 100%; margin-bottom: 14px; }
.hall-picker > button { flex: 1; padding: 4px 6px; font-size: 13px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; }
.hall-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 8px; }
h3 { margin: 0; font: var(--text-headline); }
h3 .secondary { font: var(--text-footnote); margin-left: 4px; }
.averages { font: var(--text-footnote); color: var(--label-secondary); cursor: help; }
.row + .row { margin-top: 12px; }
h4 { margin: 0 0 6px; font: 600 12px/16px var(--font-text); color: var(--label-secondary); }
.grid { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); }
/* Tiles: tinted surface and outline when the asset has an alarm in the latest run */
.tile { text-align: left; background: var(--bg-tertiary); color: var(--label); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; gap: 1px; font-weight: 400; }
.tile:hover:not(:disabled) { background: color-mix(in srgb, var(--label) 6%, var(--bg-tertiary)); }
.tile.has-alarm { box-shadow: inset 0 0 0 1.5px var(--status-color); background: color-mix(in srgb, var(--status-color) 10%, var(--bg-tertiary)); }
.name { font: 600 12px/16px var(--font-text); display: flex; align-items: center; gap: 6px; }
.temperature { font: 600 20px/26px var(--font-display); }
.temperature.status-warning, .temperature.status-critical { color: var(--status-color); }
.temperature small { font: var(--text-caption1); color: var(--label-secondary); margin-left: 2px; }
.metric { font: var(--text-caption1); color: var(--label-secondary); margin-bottom: 4px; white-space: nowrap; }
.metric.status-warning, .metric.status-critical { color: var(--status-color); font-weight: 600; }
</style>
