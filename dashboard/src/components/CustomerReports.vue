<script setup>
import { computed, inject, ref, watch } from 'vue';
import { fetchCustomerReport, previewCustomerReport, sendCustomerReport } from '../api.js';
import { formatDateTime, formatNumber } from '../format.js';
import { intlLocale, t } from '../i18n.js';

// Environment report of one customer (part of the Customers page): choose a period, generate a draft, review it,
// then send it by email. Every report is archived; the monthly schedule in n8n drafts last month's report for every customer.
// Internal first: nothing is sent without a named reviewer, and in test mode it goes to the internal address only.
const props = defineProps({
  customer: { type: Object, required: true },
  sendMode: { type: String, default: 'test' },        // test | live (CUSTOMER_REPORT_MODE)
  testRecipientCount: { type: Number, default: 0 },   // internal addresses are never shown, only counted
});
const emit = defineEmits(['changed']);
const showToast = inject('showToast');
const customer = computed(() => props.customer);
const sendMode = computed(() => props.sendMode);
const testRecipientCount = computed(() => props.testRecipientCount);
const loadCustomers = async () => emit('changed');

// ---------- Period (WIB, end exclusive)
const PRESETS = ['last30', 'last7', 'lastMonth', 'custom'];
const preset = ref('last30');
const customFrom = ref('');
const customTo = ref('');
const language = ref('id');
watch(customer, (value) => { if (value) language.value = value.language; }, { immediate: true });

const wibMidnight = (date) => new Date(`${date}T00:00:00+07:00`);
const wibToday = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
function period() {
  const now = new Date();
  if (preset.value === 'last7' || preset.value === 'last30') {
    const days = preset.value === 'last7' ? 7 : 30;
    return { start: new Date(now - days * 864e5), end: now };
  }
  if (preset.value === 'lastMonth') {
    const [year, month] = wibToday().split('-').map(Number);
    const first = (y, m) => `${y}-${String(m).padStart(2, '0')}-01`;
    const previous = month === 1 ? [year - 1, 12] : [year, month - 1];
    return { start: wibMidnight(first(...previous)), end: wibMidnight(first(year, month)) };
  }
  if (!customFrom.value || !customTo.value) return null;
  return { start: wibMidnight(customFrom.value), end: new Date(wibMidnight(customTo.value).getTime() + 864e5) };
}
const periodValid = computed(() => {
  preset.value; customFrom.value; customTo.value; // eslint-disable-line no-unused-expressions
  const value = period();
  return Boolean(value && value.end > value.start);
});

// ---------- Draft, review, send
const reviewer = ref((() => { try { return localStorage.getItem('ews-operator') || ''; } catch { return ''; } })());
const report = ref(null);        // the report shown in the viewer (new draft or from the archive)
const reviewed = ref(false);
const busy = ref('');
// The viewer shows the PDF document (A4 report) or the email body (cover letter); both go out together.
const view = ref('document');
const pdfUrl = (reportId) => `/api/customer-report/pdf?${new URLSearchParams({ id: String(reportId) })}`;
watch(() => props.customer.id, () => { report.value = null; reviewed.value = false; });

async function createDraft() {
  const value = period();
  if (!value || !customer.value) return;
  busy.value = 'preview';
  try {
    const result = await previewCustomerReport({
      customer_id: customer.value.id, period_start: value.start.toISOString(), period_end: value.end.toISOString(),
      language: language.value, created_by: reviewer.value.trim() || null,
    });
    report.value = result.report;
    reviewed.value = false;
    await loadCustomers();
  } catch (error) {
    showToast(t('reports.previewFailed', { message: error.message }));
  } finally {
    busy.value = '';
  }
}

async function openReport(reportId) {
  busy.value = `open-${reportId}`;
  try {
    report.value = await fetchCustomerReport(reportId);
    reviewed.value = false;
  } catch (error) {
    showToast(t('reports.openFailed', { message: error.message }));
  } finally {
    busy.value = '';
  }
}

// Test mode names no address on screen (EMAIL_TO stays private); the server knows it.
const recipient = computed(() => (sendMode.value === 'live' ? customer.value?.contact_email : (testRecipientCount.value ? t('reports.mode.internal', { count: testRecipientCount.value }) : null)));
const canSend = computed(() => report.value?.status === 'draft' && reviewed.value && reviewer.value.trim() && recipient.value && !busy.value);
async function send() {
  if (!canSend.value) return;
  busy.value = 'send';
  try { localStorage.setItem('ews-operator', reviewer.value.trim()); } catch { /* not remembered */ }
  try {
    const result = await sendCustomerReport(report.value.id, reviewer.value.trim());
    report.value = { ...report.value, ...result.report };
    showToast(t('reports.sent', { to: deliveredTo(result.report) }));
    await loadCustomers();
  } catch (error) {
    showToast(t('reports.sendFailed', { message: error.message }));
  } finally {
    busy.value = '';
  }
}

// ---------- Display helpers
/** Where a report went; test sends name no internal address on screen. */
const deliveredTo = (item) => (item.send_mode === 'test' ? t('reports.mode.internal', { count: 1 }) : item.sent_to);
const periodLabel = (item) => {
  const options = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' };
  return `${new Date(item.period_start).toLocaleDateString(intlLocale(), options)} – ${new Date(new Date(item.period_end) - 1).toLocaleDateString(intlLocale(), options)}`;
};
const percentText = (value) => (value == null ? '–' : `${formatNumber(value, 1)} %`);
const outsideText = (minutes) => (minutes >= 60 ? t('reports.hoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : t('reports.minutes', { minutes }));
const tiles = computed(() => {
  const summary = report.value?.summary;
  if (!summary) return [];
  return [
    { label: t('reports.summary.temp'), value: percentText(summary.temp_compliance_pct), alert: summary.temp_compliance_pct != null && summary.temp_compliance_pct < 100 },
    { label: t('reports.summary.rh'), value: percentText(summary.rh_compliance_pct), alert: summary.rh_compliance_pct != null && summary.rh_compliance_pct < 100 },
    { label: t('reports.summary.maxTemp'), value: summary.max_temp_c == null ? '–' : `${formatNumber(summary.max_temp_c)} °C`, note: summary.max_temp_rack },
    { label: t('reports.summary.outside'), value: outsideText(summary.outside_minutes || 0), alert: summary.outside_minutes > 0 },
    { label: t('reports.summary.incidents'), value: String(summary.incident_count), note: summary.open_incident_count ? t('reports.summary.open', { count: summary.open_incident_count }) : '' },
  ];
});
</script>

<template>
  <div class="customer-reports">
    <p :class="['mode', sendMode]">
      <strong>{{ t(`reports.mode.${sendMode}`) }}</strong>
      {{ sendMode === 'live' ? t('reports.mode.liveText') : t('reports.mode.testText', { to: recipient || t('reports.mode.noRecipient') }) }}
    </p>
    <h3>{{ t('reports.create') }}</h3>
    <div class="form">
      <div class="segmented" role="group" :aria-label="t('reports.period')">
        <button v-for="option in PRESETS" :key="option" type="button" :aria-pressed="preset === option" @click="preset = option">
          {{ t(`reports.presets.${option}`) }}
        </button>
      </div>
      <div v-if="preset === 'custom'" class="dates">
        <label>{{ t('reports.from') }} <input v-model="customFrom" type="date"></label>
        <label>{{ t('reports.to') }} <input v-model="customTo" type="date"></label>
      </div>
      <label class="inline-field">{{ t('reports.language') }}
        <select v-model="language"><option value="id">Bahasa Indonesia</option><option value="en">English</option></select>
      </label>
      <button type="button" class="primary" :disabled="!periodValid || busy === 'preview'" @click="createDraft">
        {{ busy === 'preview' ? t('reports.creating') : t('reports.createButton') }}
      </button>
      <p class="hint">{{ t('reports.createHint') }}</p>
    </div>

    <template v-if="report">
      <h3>{{ t('reports.preview') }} <span class="status-tag" :class="report.status">{{ t(`reports.status.${report.status}`) }}</span></h3>
      <p class="subject">{{ report.subject }}</p>
      <div class="viewer-bar">
        <div class="segmented" role="group" :aria-label="t('reports.viewLabel')">
          <button type="button" :aria-pressed="view === 'document'" @click="view = 'document'">{{ t('reports.viewDocument') }}</button>
          <button type="button" :aria-pressed="view === 'email'" :disabled="!report.email_html" @click="view = 'email'">{{ t('reports.viewEmail') }}</button>
        </div>
        <a class="download" :href="pdfUrl(report.id)" :download="report.file_name || ''">{{ t('reports.downloadPdf') }}</a>
      </div>
      <div v-if="tiles.length" class="tiles">
        <div v-for="tile in tiles" :key="tile.label" :class="['tile', { alert: tile.alert }]">
          <span class="tile-label">{{ tile.label }}</span>
          <span class="tile-value">{{ tile.value }}</span>
          <span v-if="tile.note" class="tile-note">{{ tile.note }}</span>
        </div>
      </div>
      <p v-if="report.summary?.simulated" class="simulated">{{ t('reports.simulated') }}</p>
      <iframe class="viewer" :srcdoc="view === 'email' && report.email_html ? report.email_html : report.html" sandbox="" :title="report.subject" />

      <div v-if="report.status === 'draft'" class="send">
        <h4>{{ t('reports.reviewTitle') }}</h4>
        <label class="inline-field">{{ t('reports.reviewer') }} <input v-model="reviewer" type="text" maxlength="60" :placeholder="t('reports.reviewerPlaceholder')"></label>
        <label class="confirm"><input v-model="reviewed" type="checkbox"> {{ t('reports.reviewedCheck') }}</label>
        <button type="button" class="primary" :disabled="!canSend" @click="send">
          {{ busy === 'send' ? t('reports.sending') : t(`reports.sendButton.${sendMode}`, { to: recipient || '–' }) }}
        </button>
      </div>
      <p v-else class="sent-note">{{ t('reports.sentNote', { time: formatDateTime(report.sent_at), to: deliveredTo(report), by: report.sent_by || '–' }) }}</p>
    </template>

    <h3>{{ t('reports.archive') }}</h3>
    <table v-if="customer.reports.length" class="archive">
      <thead><tr><th>{{ t('reports.columns.period') }}</th><th>{{ t('reports.columns.created') }}</th><th>{{ t('reports.columns.status') }}</th><th>{{ t('reports.columns.temp') }}</th><th /></tr></thead>
      <tbody>
        <tr v-for="item in customer.reports" :key="item.id">
          <td class="nowrap">{{ periodLabel(item) }}</td>
          <td class="nowrap">{{ formatDateTime(item.created_at) }}<small v-if="item.created_by"> · {{ item.created_by === 'schedule' ? t('reports.bySchedule') : item.created_by }}</small></td>
          <td>
            <span class="status-tag" :class="item.status">{{ t(`reports.status.${item.status}`) }}</span>
            <small v-if="item.sent_to"> {{ deliveredTo(item) }}</small>
          </td>
          <td class="nowrap">{{ percentText(item.summary.temp_compliance_pct) }}</td>
          <td><button type="button" class="plain" :disabled="busy === `open-${item.id}`" @click="openReport(item.id)">{{ t('reports.open') }}</button></td>
        </tr>
      </tbody>
    </table>
    <p v-else class="hint">{{ t('reports.noReports') }}</p>
  </div>
</template>

<style scoped>
.customer-reports { min-width: 0; }
.mode { margin: 0 0 4px; padding: 10px 14px; border-radius: 10px; font: var(--text-subheadline); }
.mode.test { background: color-mix(in srgb, var(--status-warning) 12%, var(--bg-elevated)); }
.mode.live { background: color-mix(in srgb, var(--status-critical) 12%, var(--bg-elevated)); }
.error { color: var(--status-critical); font: var(--text-subheadline); }



h3 { margin: 22px 0 10px; font: var(--text-headline); display: flex; align-items: center; gap: 8px; }
h4 { margin: 0; font: var(--text-headline); font-size: 15px; }
.form { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
.segmented > button[aria-pressed='true'] { background: var(--bg-elevated); box-shadow: 0 1px 2px rgb(0 0 0 / .12); color: var(--label); }
.dates { display: flex; gap: 12px; flex-wrap: wrap; }
.dates label, .inline-field { display: flex; align-items: center; gap: 8px; font: var(--text-subheadline); color: var(--label-secondary); }
input[type="date"], input[type="text"], select { font: var(--text-callout); color: var(--label); background: var(--fill-tertiary); border: 0; border-radius: 8px; padding: 6px 10px; }
button.primary { color: #fff; background: var(--tint); }
button:disabled { opacity: .45; cursor: default; }
.hint { margin: 0; font: var(--text-footnote); color: var(--label-secondary); }

.subject { margin: 0 0 10px; font: var(--text-subheadline); color: var(--label-secondary); }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 12px; }
.tile { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 10px; background: var(--fill-quaternary); }
.tile-label { font: var(--text-caption1); color: var(--label-secondary); }
.tile-value { font: 600 20px/26px var(--font-display, var(--font-text)); font-variant-numeric: tabular-nums; }
.tile.alert .tile-value { color: var(--status-critical); }
.tile-note { font: var(--text-caption1); color: var(--label-secondary); }
.simulated { margin: 0 0 10px; font: var(--text-footnote); color: var(--status-warning); }
.viewer-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 10px; }
.download { font: 600 14px/20px var(--font-text); color: var(--tint); text-decoration: none; }
.download:hover { text-decoration: underline; }
.viewer { width: 100%; height: 860px; border: .5px solid var(--separator); border-radius: 12px; background: #f5f5f7; }

.send { margin-top: 14px; padding: 14px 16px; border-radius: 12px; background: var(--fill-quaternary); display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
.confirm { display: flex; align-items: center; gap: 8px; font: var(--text-subheadline); }
.sent-note { margin: 12px 0 0; font: var(--text-subheadline); color: var(--status-ok); }
.status-tag { font: 600 12px/16px var(--font-text); padding: 1px 7px; border-radius: 6px; background: var(--fill-tertiary); color: var(--label-secondary); }
.status-tag.sent { background: color-mix(in srgb, var(--status-ok) 16%, transparent); color: var(--status-ok); }

.archive { width: 100%; border-collapse: collapse; font: var(--text-subheadline); }
.archive th { text-align: left; font: 500 12px/16px var(--font-text); color: var(--label-secondary); padding: 0 12px 6px 0; border-bottom: .5px solid var(--separator); }
.archive td { padding: 9px 12px 9px 0; border-bottom: .5px solid var(--separator); vertical-align: top; }
.archive small { color: var(--label-secondary); font: var(--text-caption1); }
.nowrap { white-space: nowrap; }
.plain { padding: 0; background: none; color: var(--tint); font: inherit; }

</style>
