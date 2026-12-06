<script setup>
import Card from './Card.vue';
import Sparkline from './Sparkline.vue';
import { THRESHOLDS } from '../thresholds.js';
import { STATUS_LABEL, formatNumber } from '../format.js';

// Generators from the monthly load tests: phase voltages, frequency, starter battery, fuel cetane.
defineProps({
  gensets: { type: Array, required: true },
  alarmAssetIds: { type: Set, required: true },
});
const emit = defineEmits(['select-asset']);

const limits = THRESHOLDS.genset;
const voltageReferences = [limits.nominalVoltageV * (1 - limits.voltageTolerance), limits.nominalVoltageV * (1 - limits.maxRegulationDeviation)];
const thresholdHint = 'Tegangan 230 V ±10 %, frekuensi 50 Hz ±1 % (EN 50160), baterai starter ≥ 25,2 V, cetane ≥ 40. Grafik: tegangan rata-rata 12 uji terakhir.';
</script>

<template>
  <Card title="Genset" subtitle="Uji beban bulanan">
    <p v-if="!gensets.length" class="secondary">Belum ada laporan uji genset</p>
    <div v-else class="grid" :title="thresholdHint">
      <button
        v-for="genset in gensets"
        :key="genset.id"
        type="button"
        :class="['tile', `status-${genset.status}`, { 'has-alarm': alarmAssetIds.has(genset.id) }]"
        @click="emit('select-asset', genset.id)"
      >
        <span class="heading"><span class="name"><span class="status-dot" /> {{ genset.id }}</span><span class="status-text">{{ STATUS_LABEL[genset.status] }}</span></span>
        <dl>
          <dt>Tegangan rata-rata</dt><dd class="tabular">{{ formatNumber(genset.averageVoltage, 0) }} V</dd>
          <dt>Frekuensi</dt><dd class="tabular">{{ formatNumber(genset.frequencyHz) }} Hz</dd>
          <dt>Baterai starter</dt><dd class="tabular">{{ formatNumber(genset.starterVoltageV) }} V</dd>
          <dt>Cetane</dt><dd class="tabular">{{ formatNumber(genset.fuelCetane, 0) }}</dd>
        </dl>
        <Sparkline :values="genset.history.map((test) => test.averageVoltage)" :references="voltageReferences" :height="22" />
      </button>
    </div>
  </Card>
</template>

<style scoped>
.grid { display: grid; gap: 10px; }
/* Tiles: tinted surface and outline when the asset has an alarm in the latest run */
.tile { text-align: left; background: var(--bg-tertiary); color: var(--label); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; font-weight: 400; }
.tile:hover:not(:disabled) { background: color-mix(in srgb, var(--label) 6%, var(--bg-tertiary)); }
.tile.has-alarm { box-shadow: inset 0 0 0 1.5px var(--status-color); background: color-mix(in srgb, var(--status-color) 10%, var(--bg-tertiary)); }
.name { font: 600 13px/18px var(--font-text); display: flex; align-items: center; gap: 6px; }
.metric { font: var(--text-footnote); color: var(--label-secondary); }
.metric.status-warning, .metric.status-critical { color: var(--status-color); font-weight: 600; }
.grid { grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); }
.tile { gap: 8px; }
.heading { display: flex; justify-content: space-between; align-items: center; }
.status-text { font: var(--text-caption1); color: var(--status-color); font-weight: 600; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; margin: 0; font: var(--text-footnote); }
dt { color: var(--label-secondary); }
dd { margin: 0; text-align: right; }
</style>
