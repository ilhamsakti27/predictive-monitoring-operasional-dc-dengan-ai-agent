<script setup>
import { computed } from 'vue';
import Card from './Card.vue';
import Sparkline from './Sparkline.vue';
import { THRESHOLDS } from '../thresholds.js';
import { formatNumber } from '../format.js';

// UPS battery blocks from the quarterly service report: voltage, internal resistance (IR) and its trend.
const props = defineProps({
  blocks: { type: Array, required: true },
  alarmAssetIds: { type: Set, required: true },
});
const emit = defineEmits(['select-asset']);

const title = computed(() => (props.blocks[0] ? `Baterai ${props.blocks[0].upsId}` : 'Baterai UPS'));
const thresholdHint = 'SOP U1: IR dibanding baseline blok (+15 % pantau, +25 % waspada, +50 % kritis). U2: tegangan float vs target terkompensasi suhu, kritis < 13,0 V. Grafik: IR 6 kuartal.';
</script>

<template>
  <Card :title="title" :subtitle="blocks[0] ? `Laporan ${blocks[0].quarter}` : ''">
    <p v-if="!blocks.length" class="secondary">Belum ada laporan servis baterai</p>
    <div v-else class="grid" :title="thresholdHint">
      <button
        v-for="block in blocks"
        :key="block.id"
        type="button"
        :class="['tile', `status-${block.status}`, { 'has-alarm': alarmAssetIds.has(block.id) }]"
        @click="emit('select-asset', block.id)"
      >
        <span class="name"><span class="status-dot" /> Blok {{ block.blockNo }}</span>
        <span :class="['metric', `status-${block.statusByMetric.voltage}`]">{{ formatNumber(block.voltageV, 2) }} V</span>
        <span :class="['metric', `status-${block.statusByMetric.internalResistance}`]">IR {{ formatNumber(block.internalResistanceMohm, 2) }} mΩ</span>
        <Sparkline :class="`status-${block.statusByMetric.internalResistance}`" :values="block.history.map((entry) => entry.internalResistanceMohm)" :references="[block.baselineMohm * (1 + THRESHOLDS.internalResistance.criticalIncreaseRatio)]" :height="20" />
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
.grid { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 8px; }
.name { margin-bottom: 2px; }
.tile :deep(svg) { margin-top: 6px; }
</style>
