<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import SideSheet from './SideSheet.vue';
import ReviewForm from './ReviewForm.vue';
import {
  AUTONOMY_LABEL, CONFIDENCE_LABEL, SEVERITY_LABEL, SEVERITY_STATUS_CLASS, formatFullDateTime, formatLongDate, formatTime, formatTimeLeft, isSimulated,
} from '../format.js';

// Finding detail in the order of an SOP UMRO v2 playbook card, most urgent first: deadline and owner, immediate action,
// what happened, the decision, the steps, then evidence, causes and cost.
const props = defineProps({ finding: { type: Object, required: true } });
const emit = defineEmits(['close', 'review', 'select-asset']);

const FACT_LABELS = {
  temperature_c: 'Suhu (°C)', humidity_pct: 'Kelembapan (%)', rise_c_per_hour: 'Laju naik (°C/jam)',
  max_temperature_in_window_c: 'Suhu tertinggi 6 jam (°C)', sample_interval_minutes: 'Interval sampel (menit)',
  internal_resistance_mohm: 'IR (mΩ)', baseline_internal_resistance_mohm: 'IR baseline (mΩ)', increase_pct: 'Kenaikan IR (%)',
  voltage_v: 'Tegangan (V)', internal_resistance_history: 'Riwayat IR', recorded_internal_resistance: 'IR tercatat',
  phase_voltages_v: 'Tegangan fasa (V)', frequency_hz: 'Frekuensi (Hz)', starter_voltage_v: 'Baterai starter (V)',
  fuel_cetane: 'Cetane', test_type: 'Jenis uji', dew_point_c: 'Dew point (°C)', rise_c_per_15_min: 'Laju (°C/15 menit)',
  target_voltage_v: 'Target float (V)', battery_temperature_c: 'Suhu baterai (°C)',
};

const analysis = computed(() => props.finding.analysis);
const statusClass = computed(() => SEVERITY_STATUS_CLASS[props.finding.severity]);
const isFromClaude = computed(() => props.finding.analysis_source === 'claude');
const facts = computed(() => Object.entries(props.finding.facts || {})
  .map(([key, value]) => [FACT_LABELS[key] || key, Array.isArray(value) ? value.join(' / ') : value]));

// The countdown refreshes every 30 seconds while the sheet is open.
const now = ref(Date.now());
let clockTimer;
onMounted(() => { clockTimer = setInterval(() => { now.value = Date.now(); }, 30000); });
onUnmounted(() => clearInterval(clockTimer));

// Findings saved before action_due_at existed only have the deadline in words.
const dueAt = computed(() => analysis.value.action_due_at);
const playbookCode = computed(() => (analysis.value.playbook_code && analysis.value.playbook_code !== '-' ? analysis.value.playbook_code : null));
const isOverdue = computed(() => Boolean(dueAt.value) && new Date(dueAt.value).getTime() < now.value && !props.finding.review_verdict);
</script>

<template>
  <SideSheet :label="analysis.problem_name" @close="emit('close')">
    <template #header>
      <p class="eyebrow">
        <span :class="['severity', statusClass]"><span class="status-dot" /> {{ SEVERITY_LABEL[finding.severity] }}</span>
        <RouterLink v-if="playbookCode" :to="{ path: '/documents', query: { id: `PB-${playbookCode}` } }" class="playbook">Playbook {{ playbookCode }}</RouterLink>
      </p>
      <h2>{{ analysis.problem_name }}</h2>
      <p class="subtitle">
        Terdeteksi <time :datetime="finding.created_at">{{ formatFullDateTime(finding.created_at) }}</time>
      </p>
      <p class="subtitle secondary">
        {{ finding.location }} · data {{ finding.data_time }} ·
        <button type="button" class="plain inline" @click="emit('select-asset', finding.asset)">Lihat grafik aset</button>
      </p>
    </template>

    <div class="urgent">
      <section class="group" aria-labelledby="deadline-title">
        <h3 id="deadline-title">Batas waktu</h3>
        <div :class="['panel', 'deadline', statusClass]">
          <template v-if="dueAt">
            <time class="due-time" :datetime="dueAt">{{ formatTime(dueAt) }}</time>
            <p class="due-date">{{ formatLongDate(dueAt) }}</p>
            <p :class="['time-left', { overdue: isOverdue }]">{{ finding.review_verdict ? 'Sudah dinilai teknisi' : formatTimeLeft(dueAt, now) }}</p>
            <p class="secondary caption">{{ analysis.action_deadline }}</p>
          </template>
          <p v-else class="due-text">{{ analysis.action_deadline }}</p>
        </div>
      </section>

      <section class="group" aria-labelledby="owner-title">
        <h3 id="owner-title">Penanggung jawab</h3>
        <dl class="panel rows">
          <div class="row"><dt>PIC</dt><dd>{{ analysis.owner.primary }}</dd></div>
          <div class="row"><dt>Eskalasi</dt><dd>{{ analysis.owner.escalation }}</dd></div>
          <div v-if="analysis.autonomy_level" class="row"><dt>Otonomi</dt><dd>{{ AUTONOMY_LABEL[analysis.autonomy_level] || analysis.autonomy_level }}</dd></div>
        </dl>
      </section>
    </div>

    <section v-if="analysis.immediate_action?.text" class="group" aria-labelledby="immediate-title">
      <h3 id="immediate-title">Aksi segera</h3>
      <p :class="['panel', 'immediate', statusClass]">
        {{ analysis.immediate_action.text }}
        <span class="caption secondary">{{ analysis.immediate_action.source }}</span>
      </p>
    </section>

    <section class="group" aria-labelledby="description-title">
      <h3 id="description-title">Deskripsi</h3>
      <p class="panel description">{{ analysis.description }}</p>
    </section>

    <section v-if="analysis.decision" class="group" aria-labelledby="decision-title">
      <h3 id="decision-title">Keputusan</h3>
      <div class="panel rows">
        <div class="row"><p class="question">{{ analysis.decision.question }}</p></div>
        <ol v-if="analysis.decision.options?.length" class="row options">
          <li v-for="option in analysis.decision.options" :key="option">{{ option }}</li>
        </ol>
        <div class="row">
          <span class="caption secondary">Rekomendasi</span>
          <p class="recommendation">{{ analysis.decision.recommendation }}</p>
          <span class="caption secondary">{{ analysis.decision.source }} · keputusan tetap di manusia</span>
        </div>
      </div>
    </section>

    <section class="group" aria-labelledby="steps-title">
      <h3 id="steps-title">Langkah penanganan</h3>
      <ol class="panel rows">
        <li v-for="step in analysis.action_steps" :key="step.order" class="row numbered">
          <span class="step-number" aria-hidden="true">{{ step.order }}</span>
          <span>
            {{ step.text }}
            <span class="caption secondary">{{ step.performer }} · {{ step.source }}</span>
          </span>
        </li>
      </ol>
      <p v-if="analysis.expected_output" class="footnote">Output: {{ analysis.expected_output }}</p>
    </section>

    <section v-if="analysis.impact_if_ignored" class="group" aria-labelledby="impact-title">
      <h3 id="impact-title">Dampak jika dibiarkan</h3>
      <p class="panel">{{ analysis.impact_if_ignored }}</p>
    </section>

    <section class="group" aria-labelledby="evidence-title">
      <h3 id="evidence-title">Bukti sensor</h3>
      <ul class="panel rows">
        <li v-for="rule in finding.rules" :key="rule.id" class="row">
          {{ rule.text }}
          <span class="caption secondary" :title="rule.source">{{ rule.id }}</span>
        </li>
        <li v-if="facts.length" class="row">
          <details>
            <summary>Data pendukung</summary>
            <dl class="facts">
              <template v-for="[label, value] in facts" :key="label"><dt>{{ label }}</dt><dd class="tabular">{{ value }}</dd></template>
            </dl>
          </details>
        </li>
      </ul>
    </section>

    <section class="group" aria-labelledby="causes-title">
      <h3 id="causes-title">Kemungkinan penyebab</h3>
      <ul class="panel rows">
        <li v-for="cause in analysis.likely_causes" :key="cause.text" class="row">
          {{ cause.text }}
          <span class="caption secondary">{{ cause.source }}</span>
        </li>
      </ul>
    </section>

    <section class="group" aria-labelledby="cost-title">
      <h3 id="cost-title">Estimasi biaya</h3>
      <div class="panel rows">
        <div class="row">
          <p class="cost-range">{{ analysis.cost_estimate.range_idr }}</p>
          <span class="caption secondary">Waktu pengadaan {{ analysis.cost_estimate.lead_time }} · {{ analysis.cost_estimate.source }}</span>
        </div>
        <ul v-if="analysis.cost_estimate.items?.length" class="row cost-items">
          <li v-for="item in analysis.cost_estimate.items" :key="item">{{ item }}</li>
        </ul>
      </div>
    </section>

    <section class="group" aria-labelledby="review-title">
      <h3 id="review-title">Penilaian teknisi</h3>
      <div class="panel">
        <ReviewForm :key="finding.id" :finding="finding" @submit="(verdict, note) => emit('review', finding.id, verdict, note)" />
      </div>
      <p class="footnote">
        Saran {{ isFromClaude ? 'disusun Claude' : 'dari templat SOP' }}, keyakinan {{ CONFIDENCE_LABEL[analysis.confidence] || analysis.confidence }}.
        <template v-if="isSimulated(finding.data_source)">Data simulasi.</template>
        SOP dan harga masih dokumen contoh.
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

details { font: var(--text-subheadline); }
summary { color: var(--tint); cursor: pointer; }
.facts { display: grid; grid-template-columns: auto 1fr; gap: 4px 16px; margin: 10px 0 2px; }
.facts dd { font: var(--text-footnote); }
</style>
