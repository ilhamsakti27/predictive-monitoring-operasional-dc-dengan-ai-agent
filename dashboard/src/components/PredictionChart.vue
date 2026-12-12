<script setup>
import { computed } from 'vue';
import { formatDate, formatNumber } from '../format.js';
import { t } from '../i18n.js';

// History, trend and projection of one prediction (n8n/code/analyze-assets.js): measured points, the Theil-Sen line,
// the projection to the limit with its 95 % interval (cone), the limit, today, and the expected crossing.
const props = defineProps({ prediction: { type: Object, required: true } });

const W = 640;
const H = 230;
const PAD = { left: 46, right: 18, top: 16, bottom: 30 };
const DAY = 864e5;

const geometry = computed(() => {
  const p = props.prediction;
  const points = p.series.map((point) => ({ t: new Date(point.at).getTime(), y: point.value }));
  const lastT = points[points.length - 1].t;
  const now = Date.now();
  const lastFit = p.fitted ?? points[points.length - 1].y;
  // The projection runs to the latest expected crossing (or 30 % past the history when there is none).
  const span = lastT - points[0].t;
  const reachDays = [p.days_latest, p.days, p.days_earliest].find((value) => value != null);
  const endT = Math.max(now, lastT + span * 0.3, reachDays != null ? now + Math.min(reachDays, 400) * DAY * 1.08 : 0);
  const project = (slopePerDay, time) => lastFit + slopePerDay * ((time - lastT) / DAY);
  const ys = [...points.map((point) => point.y), p.limit, project(p.slope_low_per_day, endT), project(p.slope_high_per_day, endT)].filter(Number.isFinite);
  let low = Math.min(...ys);
  let high = Math.max(...ys);
  const margin = (high - low || 1) * 0.12;
  low -= margin; high += margin;
  const x = (time) => PAD.left + ((time - points[0].t) / (endT - points[0].t || 1)) * (W - PAD.left - PAD.right);
  const y = (value) => PAD.top + (1 - (value - low) / (high - low)) * (H - PAD.top - PAD.bottom);
  const clampY = (value) => Math.min(Math.max(value, low), high);
  const fitAt = (time) => p.fit.intercept + p.fit.slope * (p.fit.x0 + (time - new Date(p.fit.x0_at).getTime()) / (p.fit.x_unit_days * DAY));
  const cone = p.significant && !p.breached
    ? `${x(lastT)},${y(lastFit)} ${x(endT)},${y(clampY(project(p.slope_low_per_day, endT)))} ${x(endT)},${y(clampY(project(p.slope_high_per_day, endT)))}`
    : '';
  const crossingT = p.days != null && !p.breached ? now + p.days * DAY : null;
  const ticks = Array.from({ length: 4 }, (_, index) => low + ((high - low) * (index + 0.5)) / 4);
  return {
    history: points.map((point) => `${x(point.t)},${y(point.y)}`).join(' '),
    dots: points.map((point) => ({ cx: x(point.t), cy: y(point.y) })),
    fitLine: { x1: x(points[0].t), y1: y(fitAt(points[0].t)), x2: x(lastT), y2: y(fitAt(lastT)) },
    projection: p.significant && !p.breached ? { x1: x(lastT), y1: y(lastFit), x2: x(endT), y2: y(clampY(project(p.slope_per_day, endT))) } : null,
    cone,
    limitY: y(p.limit),
    todayX: x(now),
    crossing: crossingT && crossingT <= endT ? { cx: x(crossingT), cy: y(p.limit), label: formatDate(crossingT) } : null,
    ticks: ticks.map((value) => ({ y: y(value), label: formatNumber(value, p.unit === '°C' ? 1 : p.unit === 'mΩ' ? 2 : 0) })),
    startLabel: formatDate(points[0].t),
    endLabel: formatDate(endT),
  };
});
const label = computed(() => t('predictionChart.label', {
  asset: props.prediction.asset, limit: formatNumber(props.prediction.limit, 2), unit: props.prediction.unit,
}));
</script>

<template>
  <figure class="chart">
    <svg :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="label">
      <g class="grid">
        <template v-for="tick in geometry.ticks" :key="tick.y">
          <line :x1="PAD.left" :x2="W - PAD.right" :y1="tick.y" :y2="tick.y" />
          <text :x="PAD.left - 8" :y="tick.y + 4" text-anchor="end">{{ tick.label }}</text>
        </template>
      </g>
      <polygon v-if="geometry.cone" class="cone" :points="geometry.cone" />
      <line class="limit" :x1="PAD.left" :x2="W - PAD.right" :y1="geometry.limitY" :y2="geometry.limitY" />
      <text class="limit-label" :x="W - PAD.right" :y="geometry.limitY - 6" text-anchor="end">{{ t('predictionChart.limit', { value: formatNumber(prediction.limit, 2), unit: prediction.unit }) }}</text>
      <line class="fit" v-bind="geometry.fitLine" />
      <polyline class="history" :points="geometry.history" />
      <circle v-for="(dot, index) in geometry.dots" :key="index" class="dot" :cx="dot.cx" :cy="dot.cy" r="3" />
      <line v-if="geometry.projection" class="projection" v-bind="geometry.projection" />
      <line class="today" :x1="geometry.todayX" :x2="geometry.todayX" :y1="PAD.top" :y2="H - PAD.bottom" />
      <text class="axis" :x="geometry.todayX" :y="H - 10" text-anchor="middle">{{ t('predictionChart.today') }}</text>
      <template v-if="geometry.crossing">
        <circle class="crossing" :cx="geometry.crossing.cx" :cy="geometry.crossing.cy" r="5" />
        <text class="crossing-label" :x="geometry.crossing.cx" :y="geometry.crossing.cy + 18" text-anchor="middle">{{ geometry.crossing.label }}</text>
      </template>
      <text class="axis" :x="PAD.left" :y="H - 10">{{ geometry.startLabel }}</text>
      <text class="axis" :x="W - PAD.right" :y="H - 10" text-anchor="end">{{ geometry.endLabel }}</text>
    </svg>
    <figcaption>
      <span><i class="key history-key" />{{ t('predictionChart.measured') }}</span>
      <span><i class="key fit-key" />{{ t('predictionChart.trend') }}</span>
      <span v-if="geometry.cone"><i class="key cone-key" />{{ t('predictionChart.interval') }}</span>
      <span><i class="key limit-key" />{{ t('predictionChart.limitKey') }}</span>
    </figcaption>
  </figure>
</template>

<style scoped>
.chart { margin: 0; }
svg { display: block; width: 100%; height: auto; overflow: visible; font: 500 11px/1 var(--font-text); }
.grid line { stroke: var(--separator); stroke-width: .5; }
.grid text, .axis { fill: var(--label-secondary); font-variant-numeric: tabular-nums; }
.history { fill: none; stroke: var(--tint); stroke-width: 2; stroke-linejoin: round; }
.dot { fill: var(--tint); stroke: var(--bg-elevated); stroke-width: 1.5; }
.fit { stroke: var(--label-secondary); stroke-width: 1.5; stroke-dasharray: 2 3; }
.projection { stroke: var(--tint); stroke-width: 2; stroke-dasharray: 6 4; }
.cone { fill: color-mix(in srgb, var(--tint) 14%, transparent); }
.limit { stroke: var(--status-critical); stroke-width: 1.5; stroke-dasharray: 5 4; }
.limit-label { fill: var(--status-critical); font-weight: 600; }
.today { stroke: var(--label-tertiary); stroke-width: 1; }
.crossing { fill: var(--status-critical); stroke: var(--bg-elevated); stroke-width: 2; }
.crossing-label { fill: var(--status-critical); font-weight: 600; }
figcaption { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 6px; font: var(--text-caption1); color: var(--label-secondary); }
.key { display: inline-block; width: 16px; height: 0; margin-right: 6px; vertical-align: 3px; border-top: 2px solid; }
.history-key { border-color: var(--tint); }
.fit-key { border-top-style: dotted; border-color: var(--label-secondary); }
.cone-key { height: 8px; border: 0; vertical-align: -1px; border-radius: 2px; background: color-mix(in srgb, var(--tint) 18%, transparent); }
.limit-key { border-top-style: dashed; border-color: var(--status-critical); }
</style>
