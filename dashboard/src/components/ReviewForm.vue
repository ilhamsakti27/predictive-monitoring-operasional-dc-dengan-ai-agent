<script setup>
import { ref } from 'vue';
import { VERDICT_LABEL, formatDateTime } from '../format.js';
import { t } from '../i18n.js';

// Human in the loop: the technician rates the recommendation (correct / incorrect) to calibrate thresholds.
defineProps({ finding: { type: Object, required: true } });
const emit = defineEmits(['submit']);
const note = ref('');
</script>

<template>
  <div class="review">
    <p v-if="finding.review_verdict" class="done">
      {{ t('review.done', { verdict: VERDICT_LABEL[finding.review_verdict] }) }}<template v-if="finding.reviewed_at">, {{ formatDateTime(finding.reviewed_at) }}</template>
      <span v-if="finding.review_note" class="secondary">{{ finding.review_note }}</span>
    </p>
    <template v-else>
      <p class="question">{{ t('review.question') }}</p>
      <input v-model="note" :placeholder="t('review.notePlaceholder')" maxlength="500" :aria-label="t('review.noteLabel')">
      <div class="actions">
        <button type="button" class="correct" @click="emit('submit', 'correct', note)">{{ t('review.correct') }}</button>
        <button type="button" class="incorrect" @click="emit('submit', 'incorrect', note)">{{ t('review.incorrect') }}</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.review { display: flex; flex-direction: column; gap: 10px; }
.question { margin: 0; font: var(--text-callout); }
.actions { display: flex; gap: 8px; }
.actions button { flex: 1; padding: 8px; font-weight: 600; }
.correct { color: var(--status-ok); background: color-mix(in srgb, var(--status-ok) 14%, transparent); }
.incorrect { color: var(--status-critical); background: color-mix(in srgb, var(--status-critical) 14%, transparent); }
.done { margin: 0; font: var(--text-subheadline); color: var(--status-ok); display: flex; flex-direction: column; gap: 2px; }
.done .secondary { font: var(--text-footnote); }
</style>
