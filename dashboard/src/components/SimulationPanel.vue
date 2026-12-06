<script setup>
import { computed, reactive } from 'vue';
import Card from './Card.vue';

const props = defineProps({
  run: { type: Object, default: null },
  analyzedCount: { type: Number, default: 0 },
  phase: { type: String, required: true },
  isRunning: { type: Boolean, default: false },
});
const emit = defineEmits(['start']);

// `thresholdHint` is shown as a tooltip rather than permanent text.
const SUBSYSTEMS = [
  { key: 'temperature', label: 'Suhu rak', thresholdHint: 'SOP C1: waspada inlet > 27 °C, kritis > 32 °C' },
  { key: 'humidity', label: 'Kelembapan', thresholdHint: 'SOP H1: waspada RH > 60 % atau dew point > 15 °C, kritis RH > 80 % atau dew point > 17 °C' },
  { key: 'battery', label: 'Baterai UPS', thresholdHint: 'SOP U1/U2: waspada IR +25 %, kritis IR +50 % atau tegangan < 13,0 V' },
  { key: 'genset', label: 'Genset', thresholdHint: 'Kritis tegangan di bawah 207 V, waspada deviasi > 2,5 %' },
];
const LEVELS = [
  { key: 'normal', label: 'Normal' },
  { key: 'warning', label: 'Waspada' },
  { key: 'critical', label: 'Kritis' },
];
const PRESETS = {
  'Semua normal': { temperature: 'normal', humidity: 'normal', battery: 'normal', genset: 'normal' },
  Demo: { temperature: 'warning', humidity: 'warning', battery: 'critical', genset: 'warning' },
  'Semua kritis': { temperature: 'critical', humidity: 'critical', battery: 'critical', genset: 'critical' },
};

const scenario = reactive({ ...PRESETS.Demo });
const applyPreset = (preset) => Object.assign(scenario, preset);
function randomizeScenario() {
  for (const subsystem of SUBSYSTEMS) scenario[subsystem.key] = LEVELS[Math.floor(Math.random() * LEVELS.length)].key;
}

const statusText = computed(() => {
  switch (props.phase) {
    case 'idle': return 'Belum ada data';
    case 'preparing': return 'Membuat data';
    case 'detecting': return 'Mendeteksi';
    case 'analyzing': return `Menganalisis ${props.analyzedCount} dari ${props.run.finding_count}`;
    default: return props.run.finding_count ? `${props.run.finding_count} alarm` : 'Tidak ada alarm';
  }
});

// Assets made faulty in the last simulation, only for subsystems that were not normal.
const faultyAssetsText = computed(() => {
  const lastScenario = props.run?.scenario;
  const assets = lastScenario?.faulty_assets;
  if (!assets) return '';
  return [
    lastScenario.temperature !== 'normal' && `rak ${assets.temperature_rack}`,
    lastScenario.humidity !== 'normal' && `rak ${assets.humidity_rack}`,
    lastScenario.battery !== 'normal' && `blok ${assets.battery_block}`,
    lastScenario.genset !== 'normal' && assets.genset,
  ].filter(Boolean).join(', ');
});
</script>

<template>
  <Card title="Simulasi">
    <div v-for="subsystem in SUBSYSTEMS" :key="subsystem.key" class="row" :title="subsystem.thresholdHint">
      <span>{{ subsystem.label }}</span>
      <div class="segmented" role="radiogroup" :aria-label="subsystem.label">
        <button
          v-for="level in LEVELS"
          :key="level.key"
          type="button"
          role="radio"
          :aria-checked="scenario[subsystem.key] === level.key"
          :class="`level-${level.key}`"
          @click="scenario[subsystem.key] = level.key"
        >{{ level.label }}</button>
      </div>
    </div>

    <div class="presets">
      <button v-for="(preset, name) in PRESETS" :key="name" type="button" class="plain" @click="applyPreset(preset)">{{ name }}</button>
      <button type="button" class="plain" @click="randomizeScenario">Acak</button>
    </div>
    <button class="primary start" type="button" :disabled="isRunning" @click="emit('start', { ...scenario })">
      {{ isRunning ? 'Berjalan…' : 'Jalankan' }}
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
.start { width: 100%; padding: 9px; font-size: 15px; border-radius: 10px; }
.status { margin: 12px 0 0; font: var(--text-footnote); }
.status.busy { color: var(--tint); }
.status.busy::before { content: ''; display: inline-block; width: 9px; height: 9px; margin-right: 6px; vertical-align: -1px; border: 1.5px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
