<script setup>
import { computed, ref } from 'vue';
import Card from './Card.vue';
import { SEVERITY_LABEL, SEVERITY_STATUS_CLASS, VERDICT_LABEL, formatDateTime, isSimulated } from '../format.js';
import { t } from '../i18n.js';

const props = defineProps({
  latestFindings: { type: Array, required: true },
  findings: { type: Array, required: true },
  selectedId: { type: Number, default: null },
});
const emit = defineEmits(['select-finding']);

const view = ref('latest'); // latest | history
const visibleFindings = computed(() => (view.value === 'latest' ? props.latestFindings : props.findings));
</script>

<template>
  <Card :title="t('findingList.title')">
    <template #actions>
      <div class="segmented">
        <button type="button" :aria-pressed="view === 'latest'" @click="view = 'latest'">{{ t('findingList.latest') }}</button>
        <button type="button" :aria-pressed="view === 'history'" @click="view = 'history'">{{ t('findingList.history') }}</button>
      </div>
    </template>

    <p v-if="!visibleFindings.length" class="empty">{{ t('findingList.empty') }}</p>
    <ul class="list">
      <li v-for="finding in visibleFindings" :key="finding.id">
        <button
          type="button"
          :class="['item', SEVERITY_STATUS_CLASS[finding.severity]]"
          :aria-current="finding.id === selectedId"
          @click="emit('select-finding', finding.id)"
        >
          <span class="first-line">
            <span class="severity"><span class="status-dot" /> {{ SEVERITY_LABEL[finding.severity] }}</span>
            <time>{{ formatDateTime(finding.created_at) }}</time>
          </span>
          <span class="problem">{{ finding.analysis.problem_name }}</span>
          <span class="meta">
            {{ finding.location }}
            <template v-if="view === 'history' && isSimulated(finding.data_source)"> · {{ t('findingList.simulated') }}</template>
            <template v-if="finding.review_verdict"> · {{ t('findingList.reviewed', { verdict: VERDICT_LABEL[finding.review_verdict] }) }}</template>
          </span>
        </button>
      </li>
    </ul>
  </Card>
</template>

<style scoped>
.segmented > button { padding: 3px 10px; font-size: 12px; }
.empty { color: var(--label-secondary); font: var(--text-subheadline); margin: 8px 0; }
.list { list-style: none; margin: 0 -8px; padding: 0; display: flex; flex-direction: column; max-height: 640px; overflow: auto; }
.list li + li .item { border-top-color: var(--separator); }
/* Inset-grouped list rows: hairline separators, highlighted when selected */
.item {
  width: 100%; text-align: left; color: var(--label); background: transparent; display: flex; flex-direction: column; gap: 2px;
  border-top: .5px solid transparent; border-radius: 10px; padding: 10px; font-weight: 400;
}
.item:hover:not(:disabled) { background: var(--fill-quaternary); }
.item[aria-current="true"] { background: color-mix(in srgb, var(--tint) 12%, transparent); }
.first-line { display: flex; justify-content: space-between; align-items: center; font: var(--text-caption1); color: var(--label-secondary); }
.severity { color: var(--status-color); font-weight: 600; }
.problem { font: 600 14px/19px var(--font-text); }
.meta { font: var(--text-caption1); color: var(--label-secondary); }
</style>
