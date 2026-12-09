<script setup>
import { computed, reactive, ref } from 'vue';
import Card from './Card.vue';
import { THRESHOLDS } from '../thresholds.js';
import { formatNumber } from '../format.js';
import { t } from '../i18n.js';

const props = defineProps({
  run: { type: Object, default: null },
  analyzedCount: { type: Number, default: 0 },
  phase: { type: String, required: true },
  isRunning: { type: Boolean, default: false },
});
const emit = defineEmits(['start']);

// `thresholdHint` is shown as a tooltip rather than permanent text.
// Hints are built from THRESHOLDS so they never drift from the limits the dashboard and rule engine use.
const { temperature: T, humidity: H, internalResistance: IR, blockVoltage: V, genset: G } = THRESHOLDS;
const percent = (ratio) => `${Math.round(ratio * 100)} %`;
const SUBSYSTEM_KEYS = ['temperature', 'humidity', 'battery', 'genset'];
const LEVEL_KEYS = ['normal', 'warning', 'critical'];
const subsystems = computed(() => {
  const hintParams = {
    temperature: { preAlarm: formatNumber(T.preAlarmHighC), alarm: T.alarmHighC },
    humidity: { alarm: H.alarmPct, dewPoint: H.alarmDewPointC, critical: H.criticalPct, criticalDewPoint: H.criticalDewPointC },
    battery: { warning: percent(IR.warningIncreaseRatio), critical: percent(IR.criticalIncreaseRatio), voltage: formatNumber(V.criticalV) },
    genset: { critical: formatNumber(G.nominalVoltageV * (1 - G.voltageTolerance), 0), deviation: formatNumber(G.maxRegulationDeviation * 100) },
  };
  return SUBSYSTEM_KEYS.map((key) => ({ key, label: t(`simulation.subsystems.${key}`), thresholdHint: t(`simulation.hints.${key}`, hintParams[key]) }));
});
const PRESETS = {
  allNormal: { temperature: 'normal', humidity: 'normal', battery: 'normal', genset: 'normal' },
  demo: { temperature: 'warning', humidity: 'warning', battery: 'critical', genset: 'warning' },
  allCritical: { temperature: 'critical', humidity: 'critical', battery: 'critical', genset: 'critical' },
};

const scenario = reactive({ ...PRESETS.demo });
// Gradual degradation over the 14 days of data (hall H3 cooling, two ageing battery blocks): input for the Prediksi page.
const degradation = ref(true);
const applyPreset = (preset) => Object.assign(scenario, preset);
function randomizeScenario() {
  for (const key of SUBSYSTEM_KEYS) scenario[key] = LEVEL_KEYS[Math.floor(Math.random() * LEVEL_KEYS.length)];
}

const statusText = computed(() => {
  switch (props.phase) {
    case 'idle': return t('simulation.status.idle');
    case 'preparing': return t('simulation.status.preparing');
    case 'detecting': return t('simulation.status.detecting');
    case 'analyzing': return t('simulation.status.analyzing', { done: props.analyzedCount, total: props.run.finding_count });
    default: return props.run.finding_count ? t('simulation.status.alarms', { count: props.run.finding_count }) : t('simulation.status.none');
  }
});

// Assets made faulty in the last simulation, only for subsystems that were not normal.
const faultyAssetsText = computed(() => {
  const lastScenario = props.run?.scenario;
  const assets = lastScenario?.faulty_assets;
  if (!assets) return '';
  return [
    lastScenario.temperature !== 'normal' && t('simulation.faulty.rack', { id: assets.temperature_rack }),
    lastScenario.humidity !== 'normal' && t('simulation.faulty.rack', { id: assets.humidity_rack }),
    lastScenario.battery !== 'normal' && t('simulation.faulty.block', { id: assets.battery_block }),
    lastScenario.genset !== 'normal' && assets.genset,
  ].filter(Boolean).join(', ');
});
</script>

<template>
  <Card :title="t('simulation.title')">
    <div v-for="subsystem in subsystems" :key="subsystem.key" class="row" :title="subsystem.thresholdHint">
      <span>{{ subsystem.label }}</span>
      <div class="segmented" role="radiogroup" :aria-label="subsystem.label">
        <button
          v-for="level in LEVEL_KEYS"
          :key="level"
          type="button"
          role="radio"
          :aria-checked="scenario[subsystem.key] === level"
          :class="`level-${level}`"
          @click="scenario[subsystem.key] = level"
        >{{ t(`simulation.levels.${level}`) }}</button>
      </div>
    </div>

    <div class="presets">
      <button v-for="(preset, name) in PRESETS" :key="name" type="button" class="plain" @click="applyPreset(preset)">{{ t(`simulation.presets.${name}`) }}</button>
      <button type="button" class="plain" @click="randomizeScenario">{{ t('simulation.random') }}</button>
    </div>
    <label class="degradation" :title="t('simulation.degradationHint')">
      <input v-model="degradation" type="checkbox">
      <span>{{ t('simulation.degradation') }}<small>{{ t('simulation.degradationNote') }}</small></span>
    </label>
    <button class="primary start" type="button" :disabled="isRunning" @click="emit('start', { ...scenario, degradation: degradation ? 'on' : 'off' })">
      {{ isRunning ? t('simulation.running') : t('simulation.run') }}
    </button>

    <p v-if="run" :class="['status', { busy: phase !== 'done' }]">
      {{ statusText }}<span v-if="faultyAssetsText && phase === 'done'" class="secondary">, {{ faultyAssetsText }}</span>
    </p>
  </Card>
</template>

<style scoped>
.row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-bottom: .5px solid var(--separator); font: var(--text-subheadline); }
.segmented { flex-shrink: 0; }
.segmented > button { padding: 3px 8px; font-size: 12px; }
/* The selected segment is filled with its status color (readable in light and dark mode) */
.segmented > [aria-checked="true"].level-normal { background: var(--status-ok); color: var(--on-tint); }
.segmented > [aria-checked="true"].level-warning { background: var(--status-warning); color: var(--on-tint); }
.segmented > [aria-checked="true"].level-critical { background: var(--status-critical); color: var(--on-tint); }
.presets { display: flex; flex-wrap: wrap; gap: 2px 4px; margin: 10px -6px; }
.presets .plain { font-size: 13px; }
.degradation { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 12px; font: var(--text-subheadline); cursor: pointer; }
.degradation input { margin-top: 2px; flex-shrink: 0; }
.degradation small { display: block; font: var(--text-caption1); color: var(--label-secondary); }
.start { width: 100%; padding: 9px; font-size: 15px; border-radius: 10px; }
.status { margin: 12px 0 0; font: var(--text-footnote); }
.status.busy { color: var(--tint); }
.status.busy::before { content: ''; display: inline-block; width: 9px; height: 9px; margin-right: 6px; vertical-align: -1px; border: 1.5px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
