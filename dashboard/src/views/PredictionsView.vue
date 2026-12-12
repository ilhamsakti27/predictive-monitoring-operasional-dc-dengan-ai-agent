<script setup>
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import SideSheet from '../components/SideSheet.vue';
import PredictionChart from '../components/PredictionChart.vue';
import { useAnalytics } from '../composables/useAnalytics.js';
import { formatDate, formatDateTime, formatDay, formatNumber, formatRupiah, isSimulated } from '../format.js';
import { localized, t } from '../i18n.js';

// Predictive and prescriptive view: when each asset is expected to reach its limit (trend of the measured data, with a
// 95 % interval and a backtest), what to do before then, the cheapest battery replacement plan, and asset life.
// Computed by n8n/code/analyze-assets.js from the BMS readings and the service reports.
const { analytics, errorMessage } = useAnalytics();
const route = useRoute();
const router = useRouter();

const MODULES = ['all', 'temperature', 'battery', 'genset'];
const moduleFilter = ref('all');
const showStable = ref(false);
const STATUS_CLASS = { breached: 'status-emergency', critical: 'status-critical', warning: 'status-warning', watch: 'status-watch', later: 'status-ok', stable: 'status-none' };
// Days before the earliest crossing by which the work has to be done: parts lead time for batteries, a test window for generators.
const ACTION_LEAD_DAYS = { temperature: 1, battery: 59, genset: 7 };
const PLAYBOOK = { temperature: 'PB-C1', battery: 'PB-U1', genset: 'SOP-GEN-01' };

const predictions = computed(() => analytics.value?.predictions || []);
const visible = computed(() => predictions.value.filter((item) => (moduleFilter.value === 'all' || item.module === moduleFilter.value)
  && (showStable.value || !['stable', 'later'].includes(item.status))));
const hiddenCount = computed(() => predictions.value.filter((item) => (moduleFilter.value === 'all' || item.module === moduleFilter.value)).length - visible.value.length);
const summary = computed(() => analytics.value?.summary || {});
const tiles = computed(() => [
  { key: 'breached', value: summary.value.breached ?? 0, status: 'status-emergency' },
  { key: 'within7', value: summary.value.within_7_days ?? 0, status: 'status-critical' },
  { key: 'within30', value: summary.value.within_30_days ?? 0, status: 'status-warning' },
  { key: 'within90', value: summary.value.within_90_days ?? 0, status: 'status-watch' },
  { key: 'lifecycle', value: summary.value.assets_planned ?? 0, status: 'status-none' },
]);

// ---------- Wording of one prediction
const blockOf = (asset) => asset.match(/^(.+)-S(\d+)-B(\d+)$/);
function assetName(item) {
  if (item.module === 'temperature') return t('predictions.assets.hall', { hall: item.asset });
  if (item.module === 'battery') {
    const [, ups, string, block] = blockOf(item.asset) || [];
    return ups ? t('predictions.assets.block', { ups, string, block }) : item.asset;
  }
  return item.asset;
}
const parameterName = (item) => t(`predictions.parameters.${item.parameter}`);
const digits = (item) => (item.unit === '°C' ? 1 : item.unit === 'mΩ' ? 2 : 1);
const valueText = (item, value) => `${formatNumber(value, digits(item))} ${item.unit}`;
/** Rate in the unit a technician reads: per day (temperature), per quarter (battery), per monthly test (generator). */
function rateText(item) {
  const factor = item.module === 'battery' ? 91.31 : item.module === 'genset' ? 30.44 : 1;
  const value = item.slope_per_day * factor;
  const digitsOf = item.module === 'battery' ? 3 : 2;
  const rounded = Math.round(value * 10 ** digitsOf) / 10 ** digitsOf || 0;
  return t(`predictions.rate.${item.module}`, { value: `${rounded > 0 ? '+' : ''}${formatNumber(rounded, digitsOf)}`, unit: item.unit });
}
const dateIn = (days) => new Date(Date.now() + days * 864e5);
function timingText(item) {
  if (item.status === 'breached') return t('predictions.timing.breached');
  if (item.days != null) return t('predictions.timing.inDays', { days: formatNumber(item.days, 0) });
  if (item.status === 'later') return t('predictions.timing.later');
  return t('predictions.timing.stable');
}
function rangeText(item) {
  if (item.days == null || item.status === 'breached') return '';
  const latest = item.days_latest == null ? t('predictions.timing.openEnd') : formatNumber(item.days_latest, 0);
  return t('predictions.timing.range', { earliest: formatNumber(item.days_earliest ?? item.days, 0), latest, date: formatDate(dateIn(item.days)) });
}
/** Evidence strength: significant trend (Mann-Kendall), enough points, and a small backtest error. */
function confidence(item) {
  if (!item.significant) return 'low';
  return item.trend_p < 0.01 && item.points >= 10 ? 'high' : 'medium';
}
function actionText(item) {
  const by = item.status === 'breached' ? null : formatDate(dateIn(Math.max(0, (item.days_earliest ?? item.days ?? 0) - ACTION_LEAD_DAYS[item.module])));
  const key = item.status === 'breached' ? 'now' : 'before';
  if (item.module === 'temperature') return t(`predictions.actions.temperature.${key}`, { hall: item.asset, date: by, rack: item.first_rack?.rack_id || '-' });
  if (item.module === 'battery') return t(`predictions.actions.battery.${key}`, { date: by });
  return t(`predictions.actions.genset.${item.parameter}.${key}`, { date: by });
}

// ---------- Detail sheet (?id=battery:UPS-03-S1-B5 opens it from a link)
const selected = computed(() => predictions.value.find((item) => item.id === route.query.id) || null);
const open = (item) => router.replace({ query: { id: item.id } });
const close = () => router.replace({ query: {} });

// ---------- Battery replacement plan
const plan = computed(() => analytics.value?.battery_plan || null);
const recommended = computed(() => plan.value?.options.find((option) => option.key === plan.value.recommended) || null);
const blockLabel = (asset) => {
  const [, , , block] = blockOf(asset) || [];
  return block ? t('predictions.plan.blockShort', { block }) : asset;
};

// ---------- Lifecycle
const showAllAssets = ref(false);
const lifecycle = computed(() => (analytics.value?.lifecycle || []).filter((item) => showAllAssets.value || item.status !== 'ok'));
const LIFE_CLASS = { end: 'status-critical', plan: 'status-warning', ok: 'status-ok' };
</script>

<template>
  <main class="predictions">
    <header class="page-header">
      <h1>{{ t('predictions.title') }}</h1>
      <p>{{ t('predictions.subtitle') }}</p>
      <p v-if="analytics" class="meta">
        <span v-if="isSimulated(analytics.source)" class="simulated">{{ t('predictions.simulated') }}</span>
        {{ t('predictions.updated', { time: formatDateTime(analytics.generated_at) }) }}
      </p>
    </header>
    <p v-if="errorMessage" class="error" role="alert">{{ t('predictions.loadFailed', { message: errorMessage }) }}</p>

    <section v-if="analytics" class="tiles" :aria-label="t('predictions.summaryLabel')">
      <div v-for="tile in tiles" :key="tile.key" :class="['tile', tile.status, { zero: !tile.value }]">
        <span class="tile-label"><span class="status-dot" /> {{ t(`predictions.tiles.${tile.key}`) }}</span>
        <span class="tile-value">{{ tile.value }}</span>
      </div>
    </section>

    <section v-if="analytics" class="card" aria-labelledby="forecast-title">
      <div class="card-head">
        <h2 id="forecast-title">{{ t('predictions.listTitle') }}</h2>
        <div class="segmented" role="group" :aria-label="t('predictions.filterLabel')">
          <button v-for="key in MODULES" :key="key" type="button" :aria-pressed="moduleFilter === key" @click="moduleFilter = key">{{ t(`predictions.modules.${key}`) }}</button>
        </div>
      </div>
      <ul v-if="visible.length" class="forecasts">
        <li v-for="item in visible" :key="item.id">
          <button type="button" :class="['forecast', STATUS_CLASS[item.status]]" @click="open(item)">
            <span class="forecast-main">
              <span class="forecast-name"><span class="status-dot" /> {{ assetName(item) }}</span>
              <span class="forecast-parameter">{{ parameterName(item) }} · {{ valueText(item, item.current) }} / {{ t('predictions.limitShort', { value: valueText(item, item.limit) }) }}</span>
              <span class="forecast-action">{{ actionText(item) }}</span>
            </span>
            <span class="forecast-timing">
              <span class="timing">{{ timingText(item) }}</span>
              <span class="range">{{ rangeText(item) }}</span>
              <span class="rate">{{ rateText(item) }} · {{ t('predictions.confidence', { level: t(`predictions.confidenceLevels.${confidence(item)}`) }) }}</span>
            </span>
            <span class="chevron" aria-hidden="true">›</span>
          </button>
        </li>
      </ul>
      <p v-else class="empty">{{ t('predictions.empty') }}</p>
      <button v-if="hiddenCount > 0 || showStable" type="button" class="plain more" @click="showStable = !showStable">
        {{ showStable ? t('predictions.hideStable') : t('predictions.showStable', { count: hiddenCount }) }}
      </button>
    </section>

    <div v-if="analytics" class="columns">
      <section class="card" aria-labelledby="plan-title">
        <h2 id="plan-title">{{ t('predictions.plan.title') }}</h2>
        <p class="lead">{{ t('predictions.plan.lead') }}</p>
        <template v-if="recommended">
          <div class="recommendation">
            <span class="eyebrow">{{ t('predictions.plan.recommended') }}</span>
            <p class="headline">{{ t('predictions.plan.headline', { visits: recommended.visit_count, blocks: recommended.block_count, total: formatRupiah(recommended.total_idr) }) }}</p>
            <p v-if="plan.saving_vs_per_block_idr > 0" class="saving">{{ t('predictions.plan.saving', { amount: formatRupiah(plan.saving_vs_per_block_idr) }) }}</p>
            <p class="order-by">{{ t('predictions.plan.orderBy', { date: formatDay(plan.first_order_by) }) }}</p>
          </div>
          <table class="table">
            <thead><tr><th>{{ t('predictions.plan.columns.visit') }}</th><th>{{ t('predictions.plan.columns.blocks') }}</th><th>{{ t('predictions.plan.columns.orderBy') }}</th><th class="num">{{ t('predictions.plan.columns.cost') }}</th></tr></thead>
            <tbody>
              <tr v-for="visit in recommended.visits" :key="visit.date">
                <td>{{ formatDay(visit.date) }}<small v-if="visit.late" class="late">{{ t('predictions.plan.late') }}</small></td>
                <td class="nowrap">{{ visit.blocks.map(blockLabel).join(', ') }}</td>
                <td>{{ formatDay(visit.order_by) }}</td>
                <td class="num">{{ formatRupiah(visit.cost_idr) }}</td>
              </tr>
            </tbody>
          </table>
          <h3>{{ t('predictions.plan.compare') }}</h3>
          <table class="table">
            <thead><tr><th>{{ t('predictions.plan.columns.option') }}</th><th class="num">{{ t('predictions.plan.columns.visits') }}</th><th class="num">{{ t('predictions.plan.columns.total') }}</th></tr></thead>
            <tbody>
              <tr v-for="option in plan.options" :key="option.key" :class="{ chosen: option.key === plan.recommended }">
                <td>{{ t(`predictions.plan.options.${option.key}`) }}<small>{{ t(`predictions.plan.optionNotes.${option.key}`) }}</small></td>
                <td class="num">{{ option.visit_count }}</td>
                <td class="num">{{ formatRupiah(option.total_idr) }}</td>
              </tr>
            </tbody>
          </table>
          <p class="footnote">{{ t('predictions.plan.assumptions', { price: formatRupiah(plan.block_price_idr), mobilisation: formatRupiah(plan.mobilisation_idr), max: plan.max_blocks_per_visit, lead: plan.lead_time_days, buffer: plan.buffer_days, life: plan.design_life_years, source: plan.price_source }) }}</p>
        </template>
        <p v-else class="empty">{{ t('predictions.plan.none', { years: Math.round((plan?.horizon_days || 1095) / 365) }) }}</p>
      </section>

      <section class="card" aria-labelledby="life-title">
        <div class="card-head">
          <h2 id="life-title">{{ t('predictions.life.title') }}</h2>
          <button type="button" class="plain" @click="showAllAssets = !showAllAssets">{{ showAllAssets ? t('predictions.life.planned') : t('predictions.life.all') }}</button>
        </div>
        <ul class="life">
          <li v-for="item in lifecycle" :key="item.asset" :class="LIFE_CLASS[item.status]">
            <div class="life-head">
              <span class="name">{{ item.asset }} <small>{{ localized(item, 'category') }}</small></span>
              <span class="num pct">{{ item.life_used_pct }} %</span>
            </div>
            <span class="bar"><span :style="{ width: `${Math.min(100, item.life_used_pct)}%` }" /></span>
            <small>{{ t(`predictions.life.status.${item.status}`, { plan: formatDay(item.plan_from), replace: formatDay(item.replace_by), end: formatDay(item.end_of_life), years: item.design_life_years }) }}</small>
          </li>
        </ul>
        <p class="footnote">{{ t('predictions.life.note') }}</p>
      </section>
    </div>

    <p v-if="analytics" class="footnote method">{{ t('predictions.method') }}</p>

    <SideSheet v-if="selected" :label="assetName(selected)" @close="close">
      <template #header>
        <p :class="['sheet-status', STATUS_CLASS[selected.status]]"><span class="status-dot" /> {{ timingText(selected) }}</p>
        <h2 class="sheet-title">{{ assetName(selected) }}</h2>
        <p class="sheet-subtitle">{{ parameterName(selected) }} · {{ rangeText(selected) || rateText(selected) }}</p>
      </template>
      <section class="group">
        <div class="panel"><PredictionChart :prediction="selected" /></div>
      </section>
      <section class="group">
        <h3>{{ t('predictions.detail.action') }}</h3>
        <p :class="['panel', 'action', STATUS_CLASS[selected.status]]">
          {{ actionText(selected) }}
          <RouterLink :to="{ path: '/documents', query: { id: PLAYBOOK[selected.module] } }" class="caption">{{ t('predictions.detail.procedure', { id: PLAYBOOK[selected.module] }) }}</RouterLink>
        </p>
      </section>
      <section class="group">
        <h3>{{ t('predictions.detail.evidence') }}</h3>
        <dl class="panel grid">
          <div><dt>{{ t('predictions.detail.current') }}</dt><dd>{{ valueText(selected, selected.current) }}</dd></div>
          <div><dt>{{ t('predictions.detail.limit') }}</dt><dd>{{ valueText(selected, selected.limit) }}<template v-if="selected.baseline"> · {{ t('predictions.detail.baseline', { value: valueText(selected, selected.baseline) }) }}</template></dd></div>
          <div><dt>{{ t('predictions.detail.trend') }}</dt><dd>{{ rateText(selected) }}</dd></div>
          <div><dt>{{ t('predictions.detail.significance') }}</dt><dd>{{ selected.significant ? t('predictions.detail.significant', { p: formatNumber(selected.trend_p, 4) }) : t('predictions.detail.notSignificant', { p: formatNumber(selected.trend_p, 2) }) }}</dd></div>
          <div><dt>{{ t('predictions.detail.points') }}</dt><dd>{{ t(`predictions.detail.pointsValue.${selected.module}`, { count: selected.points }) }}</dd></div>
          <div><dt>{{ t('predictions.detail.backtest') }}</dt><dd>{{ selected.backtest_mae == null ? '–' : `± ${valueText(selected, selected.backtest_mae)}` }}</dd></div>
        </dl>
      </section>
      <section v-if="selected.racks?.length" class="group">
        <h3>{{ t('predictions.detail.racks', { count: selected.racks_at_risk, total: selected.rack_count }) }}</h3>
        <ul class="panel rows">
          <li v-for="rack in selected.racks" :key="rack.rack_id" class="row rack-row">
            <RouterLink :to="{ path: '/monitoring', query: { asset: rack.rack_id } }">{{ rack.rack_id }}</RouterLink>
            <span class="num">{{ valueText(selected, rack.current) }}</span>
            <span class="num secondary">{{ t('predictions.timing.inDays', { days: formatNumber(rack.days, 0) }) }}</span>
          </li>
        </ul>
      </section>
      <p class="footnote">{{ t(`predictions.detail.note.${selected.module}`) }}</p>
    </SideSheet>
  </main>
</template>

<style scoped>
.predictions { max-width: 1240px; margin: 0 auto; padding: 28px 24px 48px; display: flex; flex-direction: column; gap: 22px; }
.page-header h1 { margin: 0; font: var(--text-large-title); letter-spacing: -.01em; }
.page-header p { margin: 4px 0 0; font: var(--text-body); color: var(--label-secondary); max-width: 760px; }
.page-header .meta { font: var(--text-footnote); display: flex; gap: 8px; align-items: center; }
.simulated { padding: 1px 8px; border-radius: var(--radius-capsule); background: color-mix(in srgb, var(--mark-dummy) 28%, transparent); color: var(--label); font-weight: 600; }
.error { margin: 0; color: var(--status-critical); font: var(--text-subheadline); }
small { display: block; font: var(--text-caption1); color: var(--label-secondary); }
.num { font-variant-numeric: tabular-nums; text-align: right; }

.tiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
.tile { display: flex; flex-direction: column; gap: 4px; padding: 14px 16px; background: var(--bg-elevated); border-radius: var(--radius-card); box-shadow: var(--shadow-card); }
.tile-label { font: var(--text-footnote); color: var(--label-secondary); }
.tile-value { font: 600 28px/34px var(--font-text); font-variant-numeric: tabular-nums; color: var(--status-color); }
.tile.zero .tile-value { color: var(--label-tertiary); }
.tile.zero .status-dot { opacity: .35; }

.card { background: var(--bg-elevated); border-radius: var(--radius-card); box-shadow: var(--shadow-card); padding: 18px 20px; min-width: 0; }
.card h2 { margin: 0; font: var(--text-headline); }
.card h3 { margin: 18px 0 6px; font: 600 13px/18px var(--font-text); color: var(--label-secondary); }
.card-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 8px; flex-wrap: wrap; }
.segmented > button[aria-pressed='true'] { background: var(--segment-selected); box-shadow: 0 1px 2px rgb(0 0 0 / .12); color: var(--label); font-weight: 600; }
.lead { margin: 4px 0 12px; font: var(--text-subheadline); color: var(--label-secondary); }
.empty { margin: 10px 0 0; font: var(--text-subheadline); color: var(--label-secondary); }
.more { margin-top: 6px; font-size: 13px; }

/* Forecast list: one row per asset, the most urgent first */
.forecasts { list-style: none; margin: 0; padding: 0; }
.forecasts li + li { border-top: .5px solid var(--separator); }
.forecast {
  width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 260px) 12px; gap: 16px; align-items: center;
  padding: 12px 6px; margin: 0; background: transparent; color: var(--label); text-align: left; border-radius: 10px; font: var(--text-subheadline);
}
.forecast:hover:not(:disabled) { background: var(--fill-quaternary); }
.forecast-main, .forecast-timing { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.forecast-name { font: var(--text-headline); }
.forecast-parameter, .range, .rate { font: var(--text-footnote); color: var(--label-secondary); }
.forecast-action { font: var(--text-footnote); }
.forecast-timing { text-align: right; }
.timing { font: 600 15px/20px var(--font-text); color: var(--status-color); }
.chevron { color: var(--label-tertiary); font-size: 20px; }

.columns { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 16px; align-items: start; }
.recommendation { padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--tint) 9%, var(--bg-elevated)); display: flex; flex-direction: column; gap: 2px; }
.eyebrow { font: 600 12px/16px var(--font-text); color: var(--tint); text-transform: uppercase; letter-spacing: .02em; }
.headline { margin: 0; font: var(--text-headline); }
.saving { margin: 0; font: var(--text-subheadline); color: var(--status-ok); font-weight: 600; }
.order-by { margin: 0; font: var(--text-subheadline); }
.table { width: 100%; border-collapse: collapse; font: var(--text-subheadline); margin-top: 10px; }
.table th { text-align: left; font: 500 12px/16px var(--font-text); color: var(--label-secondary); padding: 0 10px 6px 0; border-bottom: .5px solid var(--separator); }
.table th.num { text-align: right; }
.table td { padding: 8px 10px 8px 0; border-bottom: .5px solid var(--separator); vertical-align: top; }
.table tr:last-child td { border-bottom: none; }
.table tr.chosen td { font-weight: 600; }
.table tr.chosen td:first-child::before { content: '✓ '; color: var(--tint); }
.late { color: var(--status-critical); }
.nowrap { white-space: nowrap; }
.footnote { margin: 12px 0 0; font: var(--text-caption1); color: var(--label-secondary); }
.method { margin: 0 4px; max-width: 900px; }

.life { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.life li { display: flex; flex-direction: column; gap: 4px; }
.life-head { display: flex; justify-content: space-between; gap: 8px; font: var(--text-subheadline); }
.life-head small { display: inline; margin-left: 4px; }
.name { font-weight: 600; }
.pct { color: var(--status-color); font-weight: 600; }
.bar { display: block; height: 6px; border-radius: 3px; background: var(--fill-tertiary); overflow: hidden; }
.bar > span { display: block; height: 100%; border-radius: 3px; background: var(--status-color); }

/* Detail sheet */
.sheet-status { margin: 0; font: 600 13px/18px var(--font-text); color: var(--status-color); }
.sheet-title { margin: 4px 0 2px; font: var(--text-title2); }
.sheet-subtitle { margin: 0; font: var(--text-subheadline); color: var(--label-secondary); }
.group { display: flex; flex-direction: column; gap: 8px; }
.group h3 { margin: 0 4px; font: var(--text-headline); }
.panel { margin: 0; padding: 12px 16px; background: var(--bg-elevated); border-radius: 12px; font: var(--text-callout); }
.panel.action { display: flex; flex-direction: column; gap: 4px; font-weight: 600; background: color-mix(in srgb, var(--status-color) 9%, var(--bg-elevated)); }
.panel.action .caption { font: var(--text-footnote); text-decoration: none; }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 20px; }
dt { font: var(--text-footnote); color: var(--label-secondary); }
dd { margin: 2px 0 0; font: var(--text-subheadline); }
.rows { list-style: none; padding: 0 16px; }
.row { padding: 10px 0; }
.row + .row { border-top: .5px solid var(--separator); }
.rack-row { display: grid; grid-template-columns: minmax(0, 1fr) auto 90px; gap: 12px; font: var(--text-subheadline); }
.rack-row a { color: var(--tint); text-decoration: none; font-weight: 600; }

@media (max-width: 1100px) {
  .tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .columns { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 640px) {
  .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .forecast { grid-template-columns: minmax(0, 1fr) 12px; }
  .forecast-timing { grid-column: 1; text-align: left; }
  .grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
