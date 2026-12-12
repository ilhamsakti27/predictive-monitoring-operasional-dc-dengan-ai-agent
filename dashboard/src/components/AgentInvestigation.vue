<script setup>
import { computed, ref } from 'vue';
import { fetchAgentTrace } from '../api.js';
import { t } from '../i18n.js';

// What the Investigator Agent checked before it wrote the recommendation: its conclusion, the evidence it quotes,
// and (on request) every tool call of the investigation trail (agent_traces).
const props = defineProps({ finding: { type: Object, required: true } });

const investigation = computed(() => props.finding.analysis?.investigation || null);
const trail = ref(null);
const trailError = ref('');
const loading = ref(false);

async function loadTrail(event) {
  if (!event.target.open || trail.value || loading.value) return;
  loading.value = true;
  trailError.value = '';
  try {
    const { traces } = await fetchAgentTrace(props.finding.id);
    trail.value = traces || [];
  } catch (error) {
    trailError.value = error.message;
  } finally {
    loading.value = false;
  }
}

const toolLabel = (name) => {
  const label = t(`agent.tools.${name}`);
  return label.startsWith('agent.') ? name : label;
};
const seconds = (ms) => (ms == null ? '-' : (ms / 1000).toFixed(1));
const tokens = (usage) => (usage ? Number(usage.input_tokens || 0) + Number(usage.cache_read_input_tokens || 0) + Number(usage.cache_creation_input_tokens || 0) + Number(usage.output_tokens || 0) : 0);
const inputText = (input) => Object.entries(input || {}).map(([key, value]) => `${key}: ${value}`).join(' · ');
</script>

<template>
  <div v-if="investigation" class="investigation">
    <div class="panel rows">
      <div class="row">
        <p class="summary">{{ investigation.summary }}</p>
        <p class="flags">
          <span v-if="investigation.sensor_fault_suspected" class="flag sensor">{{ t('agent.sensorFault') }}</span>
          <span :class="['flag', `redundancy-${investigation.redundancy}`]">{{ t('agent.redundancy', { state: t(`agent.redundancyStates.${investigation.redundancy}`) }) }}</span>
        </p>
      </div>
      <ul v-if="investigation.evidence?.length" class="row evidence">
        <li v-for="(item, index) in investigation.evidence" :key="index">
          {{ item.text }} <span class="caption secondary">{{ toolLabel(item.source) }}</span>
        </li>
      </ul>
      <div v-if="investigation.data_gaps?.length" class="row">
        <span class="caption secondary">{{ t('agent.dataGaps') }}</span>
        <ul class="gaps"><li v-for="gap in investigation.data_gaps" :key="gap">{{ gap }}</li></ul>
      </div>
      <div class="row">
        <details @toggle="loadTrail">
          <summary>{{ t('agent.showTrail') }}</summary>
          <p v-if="loading" class="caption secondary">{{ t('agent.loadingTrail') }}</p>
          <p v-else-if="trailError" class="caption error">{{ t('agent.trailError', { error: trailError }) }}</p>
          <p v-else-if="trail && !trail.length" class="caption secondary">{{ t('agent.noTrail') }}</p>
          <div v-for="trace in trail || []" :key="trace.id" class="trace">
            <p class="caption secondary">
              {{ t('agent.traceMeta', { outcome: t(`agent.outcomes.${trace.outcome}`), tools: trace.tool_calls ?? 0, seconds: seconds(trace.duration_ms), tokens: tokens(trace.usage).toLocaleString(), model: trace.model || '-' }) }}
              <template v-if="trace.error"> · {{ trace.error }}</template>
            </p>
            <ol class="steps">
              <li v-for="(step, index) in trace.steps" :key="index" :class="{ failed: step.ok === false }">
                <span class="tool">{{ toolLabel(step.tool) }}</span>
                <span class="caption secondary input">{{ inputText(step.input) }}</span>
                <span class="result">{{ step.summary }}</span>
              </li>
            </ol>
          </div>
        </details>
      </div>
    </div>
  </div>
</template>

<style scoped>
.panel { margin: 0; padding: 0 16px; background: var(--bg-elevated); border-radius: 12px; font: var(--text-callout); }
.rows { list-style: none; }
.row { display: flex; flex-direction: column; gap: 4px; padding: 11px 0; margin: 0; }
.row + .row { border-top: .5px solid var(--separator); }
.summary { margin: 0; font: 600 15px/20px var(--font-text); }
.flags { margin: 2px 0 0; display: flex; flex-wrap: wrap; gap: 6px; }
.flag { padding: 1px 8px; border-radius: var(--radius-capsule); font: 600 12px/18px var(--font-text); background: var(--fill-tertiary); color: var(--label-secondary); }
.flag.sensor { background: color-mix(in srgb, var(--status-check) 16%, transparent); color: var(--status-check); }
.flag.redundancy-intact { color: var(--status-ok); }
.flag.redundancy-attention { color: var(--status-warning); }
.flag.redundancy-at_risk { background: color-mix(in srgb, var(--status-critical) 14%, transparent); color: var(--status-critical); }
.evidence, .gaps { padding-left: 18px; display: block; }
.evidence li + li, .gaps li + li { margin-top: 6px; }
.caption { font: var(--text-footnote); }
.secondary { color: var(--label-secondary); }
.error { color: var(--status-critical); }
details { font: var(--text-subheadline); }
summary { color: var(--tint); cursor: pointer; }
.trace { margin-top: 10px; }
.trace > p { margin: 0 0 6px; }
.steps { margin: 0; padding-left: 22px; }
.steps li { display: flex; flex-direction: column; gap: 1px; padding: 4px 0; }
.steps li.failed .result { color: var(--status-critical); }
.tool { font-weight: 600; }
.input { font-family: var(--font-mono); font-size: 12px; }
</style>
