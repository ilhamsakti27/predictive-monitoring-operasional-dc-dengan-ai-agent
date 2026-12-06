<script setup>
import { computed, ref, watch } from 'vue';
import SideSheet from '../SideSheet.vue';
import StatRow from '../StatRow.vue';
import TimeSeriesChart from '../TimeSeriesChart.vue';
import RelatedFindings from '../RelatedFindings.vue';
import { fetchRackHistory } from '../../api.js';
import { THRESHOLDS, humidityStatus, temperatureStatus } from '../../thresholds.js';
import { STATUS_LABEL, formatDuration, formatNumber } from '../../format.js';
import { describeRackPosition } from '../../data/floorPlan.js';

// Rack detail: temperature and humidity history (6 hours, 24 hours or 7 days) with statistics, like a Grafana panel.
const props = defineProps({
  rack: { type: Object, required: true },
  findings: { type: Array, required: true },
});
const emit = defineEmits(['close', 'select-finding']);

const RANGES = [
  { hours: 6, label: '6 jam' },
  { hours: 24, label: '24 jam' },
  { hours: 168, label: '7 hari' },
];
const selectedHours = ref(168);
const history = ref(null);
const isLoading = ref(false);
const errorMessage = ref('');

async function loadHistory() {
  isLoading.value = true;
  errorMessage.value = '';
  try {
    history.value = await fetchRackHistory(props.rack.id, selectedHours.value);
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    isLoading.value = false;
  }
}
watch([() => props.rack.id, selectedHours], loadHistory, { immediate: true });

const temperaturePoints = computed(() => (history.value?.points || []).map((point) => ({ x: Date.parse(point.t), y: Number(point.temperature_c) })));
const humidityPoints = computed(() => (history.value?.points || []).map((point) => ({ x: Date.parse(point.t), y: Number(point.humidity_pct) })));
const bucketMinutes = computed(() => (selectedHours.value <= 24 ? 10 : selectedHours.value <= 72 ? 20 : 30));

const temperatureLimits = THRESHOLDS.temperature;
const humidityLimits = THRESHOLDS.humidity;
// SOP UMRO v2 C1 and H1 (ASHRAE TC9.9): recommended limit = Waspada, allowable A1 = Kritis.
const temperatureReferences = [
  { value: temperatureLimits.criticalC, label: `Kritis ${temperatureLimits.criticalC} °C`, status: 'critical' },
  { value: temperatureLimits.warningC, label: `Waspada ${temperatureLimits.warningC} °C`, status: 'warning' },
];
const humidityReferences = [
  { value: humidityLimits.criticalPct, label: `Kritis ${humidityLimits.criticalPct} %`, status: 'critical' },
  { value: humidityLimits.warningPct, label: `Waspada ${humidityLimits.warningPct} %`, status: 'warning' },
];

const statistics = computed(() => history.value?.stats);
const temperatureStats = computed(() => {
  const stats = statistics.value?.temperature_c;
  if (!stats) return [];
  return [
    { label: 'Sekarang', value: `${formatNumber(stats.latest)} °C`, statusClass: `status-${temperatureStatus(Number(stats.latest))}` },
    { label: 'Terendah', value: `${formatNumber(stats.min)} °C` },
    { label: 'Tertinggi', value: `${formatNumber(stats.max)} °C` },
    { label: 'Rata-rata', value: `${formatNumber(stats.avg)} °C` },
    { label: `Di atas ${temperatureLimits.watchC} °C`, value: formatDuration(statistics.value.minutes_at_or_above_warning) },
  ];
});
const humidityStats = computed(() => {
  const stats = statistics.value?.humidity_pct;
  if (!stats) return [];
  return [
    { label: 'Sekarang', value: `${formatNumber(stats.latest, 0)} %`, statusClass: `status-${humidityStatus(Number(stats.latest), Number(statistics.value.temperature_c?.latest))}` },
    { label: 'Terendah', value: `${formatNumber(stats.min, 0)} %` },
    { label: 'Tertinggi', value: `${formatNumber(stats.max, 0)} %` },
    { label: 'Rata-rata', value: `${formatNumber(stats.avg, 0)} %` },
  ];
});

const formatPointTime = (time) => new Date(time).toLocaleString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const position = computed(() => describeRackPosition(props.rack));
const rangeLabel = computed(() => RANGES.find((range) => range.hours === selectedHours.value).label);
</script>

<template>
  <SideSheet :label="`Rak ${rack.rackId}`" @close="emit('close')">
    <template #header>
      <span :class="['status', `status-${rack.status}`]"><span class="status-dot" /> {{ STATUS_LABEL[rack.status] }}</span>
      <h2>Rak {{ rack.rackId }}</h2>
      <p class="subtitle">
        {{ position.floorName }} · {{ position.hallName }} · {{ position.rowText }}, {{ position.positionText }} ·
        <RouterLink :to="{ path: '/', query: { rack: rack.rackId } }" class="map-link">Lihat di denah</RouterLink>
      </p>
      <p class="subtitle">Sensor {{ rack.id }}</p>
    </template>

    <div class="filters">
      <div class="segmented" role="group" aria-label="Rentang waktu">
        <button v-for="range in RANGES" :key="range.hours" type="button" :aria-pressed="selectedHours === range.hours" @click="selectedHours = range.hours">
          {{ range.label }}
        </button>
      </div>
      <span class="secondary">Rata-rata per {{ bucketMinutes }} menit</span>
    </div>
    <p v-if="errorMessage" class="error">Riwayat tidak dapat dimuat</p>

    <section class="panel">
      <h3>Suhu inlet</h3>
      <StatRow :stats="temperatureStats" />
      <TimeSeriesChart
        :points="temperaturePoints"
        :label="`Suhu inlet rak ${rack.rackId}, ${rangeLabel}`"
        unit="°C"
        :format-x="formatPointTime"
        :references="temperatureReferences"
        :is-loading="isLoading"
      />
    </section>

    <section class="panel">
      <h3>Kelembapan relatif</h3>
      <StatRow :stats="humidityStats" />
      <TimeSeriesChart
        :points="humidityPoints"
        :label="`Kelembapan rak ${rack.rackId}, ${rangeLabel}`"
        unit="%"
        :decimals="0"
        :format-x="formatPointTime"
        :references="humidityReferences"
        :is-loading="isLoading"
        :height="170"
      />
    </section>

    <details class="panel data-table">
      <summary>Tabel data ({{ temperaturePoints.length }} baris)</summary>
      <div class="scroll">
        <table>
          <thead><tr><th>Waktu</th><th>Suhu (°C)</th><th>Kelembapan (%)</th></tr></thead>
          <tbody>
            <tr v-for="(point, index) in temperaturePoints" :key="point.x">
              <td>{{ formatPointTime(point.x) }}</td>
              <td class="tabular">{{ formatNumber(point.y) }}</td>
              <td class="tabular">{{ formatNumber(humidityPoints[index].y, 0) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>

    <RelatedFindings :findings="findings" @select-finding="(id) => emit('select-finding', id)" />
  </SideSheet>
</template>

<style scoped>
.status { font: 600 13px/18px var(--font-text); color: var(--status-color); }
h2 { margin: 4px 0 2px; font: var(--text-title3); }
.subtitle { margin: 0; font: var(--text-footnote); color: var(--label-secondary); }
.map-link { color: var(--tint); text-decoration: none; }
.filters { display: flex; align-items: center; gap: 12px; font: var(--text-footnote); }
.error { margin: 0; color: var(--status-critical); font: var(--text-footnote); }
.panel { background: var(--bg-elevated); border-radius: 12px; padding: 12px 16px 14px; display: flex; flex-direction: column; gap: 12px; }
h3 { margin: 0; font: var(--text-headline); font-size: 15px; }
.data-table summary { color: var(--tint); cursor: pointer; font: var(--text-subheadline); }
.scroll { max-height: 280px; overflow: auto; }
table { width: 100%; border-collapse: collapse; font: var(--text-footnote); }
th { text-align: left; font-weight: 600; color: var(--label-secondary); position: sticky; top: 0; background: var(--bg-elevated); padding: 6px 4px; }
td { padding: 4px; border-top: .5px solid var(--separator); }
th:not(:first-child), td:not(:first-child) { text-align: right; }
</style>
