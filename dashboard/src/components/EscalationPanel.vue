<script setup>
import { computed, ref } from 'vue';
import { escalationLadder } from '../data/escalation.js';
import { formatDateTime, formatDuration, formatTime } from '../format.js';
import { localized, t } from '../i18n.js';

// Response and escalation of one ticket (SOP-SEV-01): who has been told, who is next and when, and the button that
// takes the alarm. Taking it (or a review, or starting the EOP) stops the escalation; the escalation job runs every 5 min.
// onAcknowledge(actor, note) is awaited so the button shows its progress.
const props = defineProps({
  finding: { type: Object, required: true },
  onAcknowledge: { type: Function, required: true },
  now: { type: Number, default: () => Date.now() },
});

const ladder = computed(() => escalationLadder(props.finding));
const ack = computed(() => (props.finding.events || []).find((event) => event.event === 'ack') || null);
const responded = computed(() => ack.value || props.finding.review_verdict || (props.finding.procedure_log || []).length > 0);
const responseMinutes = computed(() => (ack.value ? Math.max(0, Math.round((new Date(ack.value.recorded_at) - new Date(props.finding.created_at)) / 60000)) : null));
const topLevel = computed(() => [...ladder.value].reverse().find((step) => step.state === 'escalated' || step.state === 'notified'));

const STORAGE_KEY = 'ews-operator';
const actor = ref((() => { try { return localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; } })());
const note = ref('');
const saving = ref(false);
const error = ref('');
async function acknowledge() {
  if (!actor.value.trim() || saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    try { localStorage.setItem(STORAGE_KEY, actor.value.trim()); } catch { /* private mode */ }
    await props.onAcknowledge(actor.value.trim(), note.value.trim());
  } catch (failure) {
    error.value = failure.message;
  } finally {
    saving.value = false;
  }
}

function stepText(step) {
  if (step.state === 'notified') return t('escalation.state.notified', { time: formatTime(step.due_at) });
  if (step.state === 'escalated') {
    const channel = step.notified?.mode === 'on' && step.notified?.channels?.length ? t('escalation.sent') : t('escalation.recordedOnly');
    return t('escalation.state.escalated', { time: formatTime(step.recorded_at), channel });
  }
  if (step.state === 'stopped') return t('escalation.state.stopped');
  return new Date(step.due_at).getTime() <= props.now ? t('escalation.state.due') : t('escalation.state.pending', { time: formatTime(step.due_at) });
}
const STATE_CLASS = { notified: 'status-ok', escalated: 'status-critical', stopped: 'status-none', pending: 'status-watch' };
</script>

<template>
  <div class="escalation">
    <div v-if="ack" class="responded">
      <span class="status-ok"><span class="status-dot" /> {{ t('escalation.acknowledged', { actor: ack.actor, time: formatDateTime(ack.recorded_at) }) }}</span>
      <small>{{ t('escalation.responseTime', { duration: formatDuration(responseMinutes) }) }}<template v-if="ack.note"> · {{ ack.note }}</template></small>
    </div>
    <div v-else-if="responded" class="responded">
      <span class="status-ok"><span class="status-dot" /> {{ t('escalation.respondedOtherwise') }}</span>
    </div>
    <form v-else class="ack" @submit.prevent="acknowledge">
      <p class="lead">{{ topLevel && topLevel.level > ladder[0].level ? t('escalation.leadEscalated', { level: topLevel.level }) : t('escalation.lead') }}</p>
      <div class="fields">
        <input v-model="actor" type="text" maxlength="80" required :placeholder="t('escalation.actorPlaceholder')" :aria-label="t('escalation.actorLabel')">
        <input v-model="note" type="text" maxlength="200" :placeholder="t('escalation.notePlaceholder')" :aria-label="t('escalation.noteLabel')">
      </div>
      <button type="submit" class="primary" :disabled="!actor.trim() || saving">{{ saving ? t('escalation.saving') : t('escalation.acknowledge') }}</button>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
    </form>

    <ol class="ladder" :aria-label="t('escalation.ladderLabel')">
      <li v-for="step in ladder" :key="step.level" :class="STATE_CLASS[step.state]">
        <span class="level">L{{ step.level }}</span>
        <span class="who">{{ localized(step.role, 'role') }}</span>
        <span class="when"><span class="status-dot" /> {{ stepText(step) }}</span>
      </li>
    </ol>
    <p v-if="ladder.length === 1" class="caption">{{ t('escalation.noEscalation') }}</p>
  </div>
</template>

<style scoped>
.escalation { display: flex; flex-direction: column; gap: 12px; }
.responded { display: flex; flex-direction: column; gap: 2px; font: 600 15px/20px var(--font-text); }
.responded .status-ok { color: var(--status-color); }
small, .caption { font: var(--text-footnote); color: var(--label-secondary); font-weight: 400; margin: 0; }
.ack { display: flex; flex-direction: column; gap: 8px; }
.lead { margin: 0; font: var(--text-callout); }
.fields { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 8px; }
.ack .primary { align-self: flex-start; padding: 7px 16px; }
.error { margin: 0; font: var(--text-footnote); color: var(--status-critical); }
.ladder { list-style: none; margin: 0; padding: 0; }
.ladder li { display: grid; grid-template-columns: 34px minmax(0, 1fr) minmax(0, 1.2fr); gap: 10px; align-items: baseline; padding: 8px 0; font: var(--text-subheadline); }
.ladder li + li { border-top: .5px solid var(--separator); }
.level { font: 600 13px/18px var(--font-text); color: var(--label-secondary); font-variant-numeric: tabular-nums; }
.who { font-weight: 600; }
.when { font: var(--text-footnote); color: var(--label-secondary); }
.status-critical .when { color: var(--status-color); font-weight: 600; }
@media (max-width: 560px) {
  .fields { grid-template-columns: 1fr; }
  .ladder li { grid-template-columns: 34px minmax(0, 1fr); }
  .when { grid-column: 2; }
}
</style>
