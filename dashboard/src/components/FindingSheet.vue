<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import SideSheet from './SideSheet.vue';
import ReviewForm from './ReviewForm.vue';
import AssetProfile from './AssetProfile.vue';
import ProcedureRun from './ProcedureRun.vue';
import EscalationPanel from './EscalationPanel.vue';
import RcaForm from './RcaForm.vue';
import AgentInvestigation from './AgentInvestigation.vue';
import { useDocuments } from '../composables/useDocuments.js';
import {
  AUTONOMY_LABEL, CONFIDENCE_LABEL, SEVERITY_LABEL, SEVERITY_STATUS_CLASS, formatFullDateTime, formatLongDate, formatTime, formatTimeLeft, isSimulated,
} from '../format.js';
import { locale, t } from '../i18n.js';

// Finding detail in the order of an SOP UMRO v2 playbook card, most urgent first: deadline and owner, immediate action,
// what happened, the decision, the steps, then evidence, causes and cost.
// onRecordProcedure, onAcknowledge and onSaveRca are listeners taken as props, so the forms can await the save.
const props = defineProps({
  finding: { type: Object, required: true },
  onRecordProcedure: { type: Function, default: async () => {} },
  onAcknowledge: { type: Function, default: async () => {} },
  onSaveRca: { type: Function, default: async () => {} },
});
const emit = defineEmits(['close', 'review', 'select-asset']);


const analysis = computed(() => props.finding.analysis);
const statusClass = computed(() => SEVERITY_STATUS_CLASS[props.finding.severity]);
// Who wrote the recommendation: the AI agent (investigated with read-only tools), one Claude call, or the SOP template.
const originKey = computed(() => ({ agent: 'fromAgent', claude: 'fromClaude' }[props.finding.analysis_source] || 'fromTemplate'));
const facts = computed(() => Object.entries(props.finding.facts || {})
  .map(([key, value]) => {
    const label = t(`findingSheet.facts.${key}`);
    return [label.startsWith('findingSheet.') ? key : label, Array.isArray(value) ? value.join(' / ') : value];
  }));

// The countdown refreshes every 30 seconds while the sheet is open.
const now = ref(Date.now());
let clockTimer;
onMounted(() => { clockTimer = setInterval(() => { now.value = Date.now(); }, 30000); });
onUnmounted(() => clearInterval(clockTimer));

// Findings saved before action_due_at existed only have the deadline in words.
const dueAt = computed(() => analysis.value.action_due_at);
const playbookCode = computed(() => (analysis.value.playbook_code && analysis.value.playbook_code !== '-' ? analysis.value.playbook_code : null));
// Ticket context from the pipeline (SOP-PROC-01, SOP-AST-01); missing on findings saved before it existed.
const procedures = computed(() => props.finding.procedures || []);
const assetItems = computed(() => props.finding.asset_profile?.items || []);
const { findDocument } = useDocuments();
const logFor = (procedureId) => (props.finding.procedure_log || []).filter((entry) => entry.procedure_id === procedureId);
/** Label of the EOP checklist toggle: not started, running (steps done), or closed. */
function runSummary(procedureId) {
  const log = logFor(procedureId);
  if (log.some((entry) => entry.event === 'close')) return t('procedureRun.summaryClosed');
  if (!log.length) return t('procedureRun.summaryIdle');
  const steps = findDocument(procedureId)?.sections?.find((section) => section.title === 'Langkah')?.steps.length || 0;
  return t('procedureRun.summaryRunning', { done: new Set(log.filter((entry) => entry.event === 'step').map((entry) => entry.step_no)).size, total: steps });
}
const shortTitle = (title) => title.replace(/^Playbook \w+: /, '');
const isOverdue = computed(() => Boolean(dueAt.value) && new Date(dueAt.value).getTime() < now.value && !props.finding.review_verdict);
// Same asset in the 90 days before this alarm (Load dashboard): a repeat calls for a root-cause analysis.
const recurrence = computed(() => props.finding.recurrence || { count: 0 });
const needsRca = computed(() => props.finding.severity !== 'WATCH');
/** Approval of a controlled procedure (document control); null for documents outside document control. */
const approvalOf = (procedureId) => findDocument(procedureId)?.control || null;
</script>

<template>
  <SideSheet :label="analysis.problem_name" @close="emit('close')">
    <template #header>
      <p class="eyebrow">
        <span :class="['severity', statusClass]"><span class="status-dot" /> {{ SEVERITY_LABEL[finding.severity] }}</span>
        <RouterLink v-if="playbookCode" :to="{ path: '/documents', query: { id: `PB-${playbookCode}` } }" class="playbook">{{ t('findingSheet.playbook', { code: playbookCode }) }}</RouterLink>
      </p>
      <h2>{{ analysis.problem_name }}</h2>
      <p class="subtitle">
        {{ t('findingSheet.detected') }} <time :datetime="finding.created_at">{{ formatFullDateTime(finding.created_at) }}</time>
      </p>
      <p class="subtitle secondary">
        {{ finding.location }} · {{ t('findingSheet.data', { time: finding.data_time }) }} ·
        <button type="button" class="plain inline" @click="emit('select-asset', finding.asset)">{{ t('findingSheet.openAssetCharts') }}</button>
      </p>
    </template>

    <div class="urgent">
      <section class="group" aria-labelledby="deadline-title">
        <h3 id="deadline-title">{{ t('findingSheet.deadline') }}</h3>
        <div :class="['panel', 'deadline', statusClass]">
          <template v-if="dueAt">
            <time class="due-time" :datetime="dueAt">{{ formatTime(dueAt) }}</time>
            <p class="due-date">{{ formatLongDate(dueAt) }}</p>
            <p :class="['time-left', { overdue: isOverdue }]">{{ finding.review_verdict ? t('findingSheet.reviewed') : formatTimeLeft(dueAt, now) }}</p>
            <p class="secondary caption">{{ analysis.action_deadline }}</p>
          </template>
          <p v-else class="due-text">{{ analysis.action_deadline }}</p>
        </div>
      </section>

      <section class="group" aria-labelledby="owner-title">
        <h3 id="owner-title">{{ t('findingSheet.owner') }}</h3>
        <dl class="panel rows">
          <div class="row"><dt>{{ t('findingSheet.pic') }}</dt><dd>{{ analysis.owner.primary }}</dd></div>
          <div class="row"><dt>{{ t('findingSheet.escalation') }}</dt><dd>{{ analysis.owner.escalation }}</dd></div>
          <div v-if="analysis.autonomy_level" class="row"><dt>{{ t('findingSheet.autonomy') }}</dt><dd>{{ AUTONOMY_LABEL[analysis.autonomy_level] || analysis.autonomy_level }}</dd></div>
        </dl>
      </section>
    </div>

    <section class="group" aria-labelledby="response-title">
      <h3 id="response-title">{{ t('findingSheet.response') }}</h3>
      <div class="panel">
        <EscalationPanel :finding="finding" :now="now" :on-acknowledge="(actor, note) => onAcknowledge(finding.id, actor, note)" />
      </div>
    </section>

    <section v-if="analysis.immediate_action?.text" class="group" aria-labelledby="immediate-title">
      <h3 id="immediate-title">{{ t('findingSheet.immediateAction') }}</h3>
      <p :class="['panel', 'immediate', statusClass]">
        {{ analysis.immediate_action.text }}
        <span class="caption secondary">{{ analysis.immediate_action.source }}</span>
      </p>
    </section>

    <section v-if="procedures.length" class="group" aria-labelledby="procedures-title">
      <h3 id="procedures-title">{{ t('findingSheet.procedures') }}</h3>
      <ul class="panel rows">
        <li v-for="procedure in procedures" :key="procedure.id" :class="['row', 'procedure', { active: procedure.role === 'eop_active' }, procedure.role === 'eop_active' && statusClass]">
          <span class="caption procedure-role">{{ t(`findingSheet.procedureRoles.${procedure.role}`) }}</span>
          <RouterLink :to="{ path: '/documents', query: { id: procedure.id } }" class="procedure-link">
            <span class="doc-type">{{ procedure.type }}</span> {{ procedure.id }} · {{ shortTitle(procedure.title) }}
          </RouterLink>
          <span v-if="procedure.trigger" class="caption secondary">{{ t('findingSheet.runWhen', { condition: procedure.trigger }) }}</span>
          <span v-if="approvalOf(procedure.id)" :class="['caption', 'approval', approvalOf(procedure.id).status]">
            {{ approvalOf(procedure.id).approval
              ? t('findingSheet.approved', { revision: approvalOf(procedure.id).revision, approver: approvalOf(procedure.id).approval.approver, role: approvalOf(procedure.id).approval.role })
              : t('findingSheet.draftProcedure', { revision: approvalOf(procedure.id).revision }) }}
          </span>
          <details v-if="procedure.type === 'EOP'" class="run-toggle" :open="procedure.role === 'eop_active' || logFor(procedure.id).length > 0">
            <summary>{{ runSummary(procedure.id) }}</summary>
            <ProcedureRun :finding-id="Number(finding.id)" :procedure-id="procedure.id" :document="findDocument(procedure.id)" :log="logFor(procedure.id)" :save="onRecordProcedure" />
          </details>
        </li>
      </ul>
    </section>

    <section class="group" aria-labelledby="description-title">
      <h3 id="description-title">{{ t('findingSheet.description') }}</h3>
      <p class="panel description">{{ analysis.description }}</p>
    </section>

    <section v-if="analysis.investigation" class="group" aria-labelledby="investigation-title">
      <h3 id="investigation-title">{{ t('findingSheet.investigation') }}</h3>
      <AgentInvestigation :finding="finding" />
    </section>

    <section v-if="analysis.decision" class="group" aria-labelledby="decision-title">
      <h3 id="decision-title">{{ t('findingSheet.decision') }}</h3>
      <div class="panel rows">
        <div class="row"><p class="question">{{ analysis.decision.question }}</p></div>
        <ol v-if="analysis.decision.options?.length" class="row options">
          <li v-for="option in analysis.decision.options" :key="option">{{ option }}</li>
        </ol>
        <div class="row">
          <span class="caption secondary">{{ t('findingSheet.recommendation') }}</span>
          <p class="recommendation">{{ analysis.decision.recommendation }}</p>
          <span class="caption secondary">{{ analysis.decision.source }} · {{ t('findingSheet.humanDecides') }}</span>
        </div>
      </div>
    </section>

    <section class="group" aria-labelledby="steps-title">
      <h3 id="steps-title">{{ t('findingSheet.steps') }}</h3>
      <ol class="panel rows">
        <li v-for="step in analysis.action_steps" :key="step.order" class="row numbered">
          <span class="step-number" aria-hidden="true">{{ step.order }}</span>
          <span>
            {{ step.text }}
            <span class="caption secondary">{{ step.performer }} · {{ step.source }}</span>
          </span>
        </li>
      </ol>
      <p v-if="analysis.expected_output" class="footnote">{{ t('findingSheet.output', { output: analysis.expected_output }) }}</p>
    </section>

    <section v-if="assetItems.length" class="group" aria-labelledby="assets-title">
      <h3 id="assets-title">{{ t('findingSheet.assets') }}</h3>
      <AssetProfile :items="assetItems" />
    </section>

    <section v-if="analysis.impact_if_ignored" class="group" aria-labelledby="impact-title">
      <h3 id="impact-title">{{ t('findingSheet.impact') }}</h3>
      <p class="panel">{{ analysis.impact_if_ignored }}</p>
    </section>

    <section class="group" aria-labelledby="evidence-title">
      <h3 id="evidence-title">{{ t('findingSheet.evidence') }}</h3>
      <ul class="panel rows">
        <li v-if="recurrence.count > 0" class="row recurrence">
          <span>{{ t('findingSheet.recurrence', { count: recurrence.count }) }}</span>
          <RouterLink v-if="recurrence.last_id" :to="{ query: { finding: recurrence.last_id } }" class="caption">{{ t('findingSheet.previousAlarm', { time: formatFullDateTime(recurrence.last_at) }) }}</RouterLink>
        </li>
        <li v-for="rule in finding.rules" :key="rule.id" class="row">
          {{ rule.text }}
          <span class="caption secondary" :title="rule.source">{{ rule.id }}</span>
        </li>
        <li v-if="facts.length" class="row">
          <details>
            <summary>{{ t('findingSheet.supportingData') }}</summary>
            <dl class="facts">
              <template v-for="[label, value] in facts" :key="label"><dt>{{ label }}</dt><dd class="tabular">{{ value }}</dd></template>
            </dl>
          </details>
        </li>
      </ul>
    </section>

    <section class="group" aria-labelledby="causes-title">
      <h3 id="causes-title">{{ t('findingSheet.causes') }}</h3>
      <ul class="panel rows">
        <li v-for="cause in analysis.likely_causes" :key="cause.text" class="row">
          {{ cause.text }}
          <span class="caption secondary">{{ cause.source }}</span>
        </li>
      </ul>
    </section>

    <section class="group" aria-labelledby="cost-title">
      <h3 id="cost-title">{{ t('findingSheet.cost') }}</h3>
      <div class="panel rows">
        <div class="row">
          <p class="cost-range">{{ analysis.cost_estimate.range_idr }}</p>
          <span class="caption secondary">{{ t('findingSheet.leadTime', { leadTime: analysis.cost_estimate.lead_time, source: analysis.cost_estimate.source }) }}</span>
        </div>
        <ul v-if="analysis.cost_estimate.items?.length" class="row cost-items">
          <li v-for="item in analysis.cost_estimate.items" :key="item">{{ item }}</li>
        </ul>
      </div>
    </section>

    <section v-if="needsRca" class="group" aria-labelledby="rca-title">
      <h3 id="rca-title">{{ t('findingSheet.rca') }}</h3>
      <div class="panel">
        <RcaForm :key="finding.id" :finding="finding" :on-save="onSaveRca" />
      </div>
    </section>

    <section class="group" aria-labelledby="review-title">
      <h3 id="review-title">{{ t('findingSheet.review') }}</h3>
      <div class="panel">
        <ReviewForm :key="finding.id" :finding="finding" @submit="(verdict, note) => emit('review', finding.id, verdict, note)" />
      </div>
      <p class="footnote">
        {{ t('findingSheet.footnote', { origin: t(`findingSheet.${originKey}`), confidence: CONFIDENCE_LABEL[analysis.confidence] || analysis.confidence }) }}
        <template v-if="isSimulated(finding.data_source)">{{ t('findingSheet.simulatedData') }}</template>
        {{ t('findingSheet.sampleDocuments') }}
        <template v-if="locale !== 'id'">{{ t('findingSheet.contentLanguage') }}</template>
      </p>
    </section>
  </SideSheet>
</template>

<style scoped>
/* Header */
.eyebrow { margin: 0; display: flex; align-items: baseline; gap: 10px; }
.severity { font: 600 13px/18px var(--font-text); color: var(--status-color); }
.playbook { font: 600 13px/18px var(--font-text); color: var(--tint); text-decoration: none; }
.immediate { display: flex; flex-direction: column; gap: 4px; background: color-mix(in srgb, var(--status-color) 8%, var(--bg-elevated)); font-weight: 600; }
.immediate .caption { font-weight: 400; }
.question { margin: 0; font: 600 15px/20px var(--font-text); }
.row.options { margin: 0; padding: 11px 0 11px 20px; display: block; font: var(--text-subheadline); }
.row.options li + li { margin-top: 4px; }
.recommendation { margin: 2px 0; font: var(--text-callout); }
h2 { margin: 4px 0 6px; font: var(--text-title2); }
.subtitle { margin: 0; font: var(--text-subheadline); }
.subtitle.secondary { font: var(--text-footnote); margin-top: 2px; }
.inline { padding: 0; font: inherit; color: var(--tint); }

/* Inset-grouped sections: a title above a white panel, with more space between sections than inside them. */
.group { display: flex; flex-direction: column; gap: 8px; }
.group + .group, .urgent + .group { margin-top: 8px; }
h3 { margin: 0 4px; font: var(--text-headline); }
.panel { margin: 0; padding: 12px 16px; background: var(--bg-elevated); border-radius: 12px; font: var(--text-callout); }
.rows { list-style: none; padding: 0 16px; }
.row { display: flex; flex-direction: column; gap: 2px; padding: 11px 0; }
.row + .row { border-top: .5px solid var(--separator); }
.caption { font: var(--text-footnote); }
.footnote { margin: 0 4px; font: var(--text-caption1); color: var(--label-secondary); }

/* Most urgent first: deadline (tinted with the severity) next to the owner. */
.urgent { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 16px; }
@media (max-width: 560px) { .urgent { grid-template-columns: 1fr; } }
.urgent .group { min-width: 0; }
.urgent .panel { flex: 1; }
.deadline { background: color-mix(in srgb, var(--status-color) 12%, var(--bg-elevated)); display: flex; flex-direction: column; gap: 2px; }
.due-time { font: var(--text-large-title); letter-spacing: -.01em; }
.due-date { margin: 0; font: var(--text-subheadline); }
.due-text { margin: 0; font: var(--text-title3); }
.time-left { margin: 6px 0 0; font: 600 15px/20px var(--font-text); }
.time-left.overdue { color: var(--status-critical); }
.deadline .caption { margin: 0; }
dt { font: var(--text-footnote); color: var(--label-secondary); }
dd { margin: 0; font: var(--text-callout); }

/* Steps: number column + text */
.numbered { display: grid; grid-template-columns: 22px minmax(0, 1fr); flex-direction: row; gap: 8px; }
.numbered .caption { display: block; margin-top: 2px; }
.step-number { font: 600 15px/20px var(--font-text); color: var(--label-secondary); font-variant-numeric: tabular-nums; }

.cost-range { margin: 0; font: var(--text-headline); }
.cost-range::first-letter { text-transform: uppercase; }
.cost-items { margin: 0; padding: 11px 0 11px 18px; display: block; font: var(--text-subheadline); }
.cost-items li + li { margin-top: 4px; }

/* Procedures: the EOP to run now is tinted with the severity colour and listed first. */
.procedure-role { color: var(--label-secondary); }
.procedure-link { font: 600 15px/20px var(--font-text); color: var(--tint); text-decoration: none; }
.doc-type { display: inline-block; padding: 0 5px; margin-right: 2px; border-radius: 4px; font: 600 11px/16px var(--font-text); color: var(--label-secondary); background: var(--fill-tertiary); vertical-align: 1px; }
.procedure.active { margin: 0 -16px; padding: 11px 16px; background: color-mix(in srgb, var(--status-color) 12%, var(--bg-elevated)); }
.procedure.active:first-child { border-radius: 12px 12px 0 0; }
.procedure.active:only-child { border-radius: 12px; }
.run-toggle { margin-top: 6px; }
.run-toggle > summary { font: 600 13px/18px var(--font-text); }
.procedure.active .procedure-role { color: var(--status-color); font-weight: 600; }
.approval.pending { color: var(--status-warning); }
.approval.approved { color: var(--status-ok); }
.recurrence { font-weight: 600; color: var(--status-warning); }
.recurrence .caption { font-weight: 400; color: var(--tint); text-decoration: none; }

details { font: var(--text-subheadline); }
summary { color: var(--tint); cursor: pointer; }
.facts { display: grid; grid-template-columns: auto 1fr; gap: 4px 16px; margin: 10px 0 2px; }
.facts dd { font: var(--text-footnote); }
</style>
