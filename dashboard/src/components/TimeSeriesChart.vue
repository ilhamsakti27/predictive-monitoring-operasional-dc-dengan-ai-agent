<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { formatNumber } from '../format.js';
import { intlLocale, t } from '../i18n.js';

/**
 * Single-series line chart with reference lines, crosshair and keyboard-accessible tooltip.
 * Follows the dataviz rules: one y-axis, 2px line, ~10% area wash, solid hairline grid, values in text colors.
 */
const props = defineProps({
  /** [{ x: number (epoch ms or index), y: number }], sorted by x */
  points: { type: Array, required: true },
  /** Accessible name, e.g. "Suhu inlet rak A-05, 7 hari" */
  label: { type: String, required: true },
  unit: { type: String, default: '' },
  decimals: { type: Number, default: 1 },
  /** Tooltip / axis text for an x value */
  formatX: { type: Function, required: true },
  /** Optional fixed x ticks [{ value, label }] (categories such as quarters); otherwise time ticks are computed */
  xTicks: { type: Array, default: null },
  /** [{ value, label, status: 'warning' | 'critical' }] */
  references: { type: Array, default: () => [] },
  height: { type: Number, default: 200 },
  showMarkers: { type: Boolean, default: false },
  /** Keeps the previous render visible but dimmed while new data loads */
  isLoading: { type: Boolean, default: false },
});

// Reference labels sit outside the plot on the right, so they never collide with the line.
const MARGIN_BASE = { top: 12, right: 16, bottom: 26, left: 46 };
const REFERENCE_LABEL_WIDTH = 92;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const container = ref(null);
const width = ref(600);
let resizeObserver;
onMounted(() => {
  resizeObserver = new ResizeObserver(([entry]) => { width.value = Math.max(240, entry.contentRect.width); });
  resizeObserver.observe(container.value);
});
onUnmounted(() => resizeObserver?.disconnect());

const MARGIN = computed(() => ({ ...MARGIN_BASE, right: props.references.length ? REFERENCE_LABEL_WIDTH : MARGIN_BASE.right }));
const plotWidth = computed(() => width.value - MARGIN.value.left - MARGIN.value.right);
const plotHeight = computed(() => props.height - MARGIN.value.top - MARGIN.value.bottom);
const validPoints = computed(() => props.points.filter((point) => Number.isFinite(point.y)));

/** Round tick step: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(rawStep) {
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return factor * magnitude;
}

const yScale = computed(() => {
  const values = [...validPoints.value.map((point) => point.y), ...props.references.map((reference) => reference.value)];
  let minimum = Math.min(...values);
  let maximum = Math.max(...values);
  if (!Number.isFinite(minimum)) { minimum = 0; maximum = 1; }
  if (minimum === maximum) { minimum -= 1; maximum += 1; }
  const step = niceStep((maximum - minimum) / 4);
  const domainMin = Math.floor(minimum / step) * step;
  const domainMax = Math.ceil(maximum / step) * step;
  const ticks = [];
  for (let tick = domainMin; tick <= domainMax + step / 2; tick += step) ticks.push(Number(tick.toFixed(6)));
  const toPixel = (value) => MARGIN.value.top + plotHeight.value * (1 - (value - domainMin) / (domainMax - domainMin));
  return { ticks, toPixel, stepDecimals: step < 1 ? (step < 0.1 ? 2 : 1) : 0 };
});

const xScale = computed(() => {
  const xs = validPoints.value.map((point) => point.x);
  const minimum = Math.min(...xs);
  const maximum = Math.max(...xs);
  const span = maximum - minimum || 1;
  // Categorical charts keep half a step of padding so the first and last markers are not on the edge.
  const padding = props.xTicks ? span / Math.max(1, xs.length - 1) / 2 : 0;
  const toPixel = (value) => MARGIN.value.left + plotWidth.value * ((value - minimum + padding) / (span + 2 * padding));
  const fromPixel = (pixel) => minimum - padding + ((pixel - MARGIN.value.left) / plotWidth.value) * (span + 2 * padding);
  return { minimum, maximum, toPixel, fromPixel };
});

/** Time ticks on whole hours or local midnights, about one per 90px. */
const timeTicks = computed(() => {
  const { minimum, maximum } = xScale.value;
  const maxTickCount = Math.max(2, Math.floor(plotWidth.value / 90));
  const intervals = [HOUR_MS, 2 * HOUR_MS, 3 * HOUR_MS, 6 * HOUR_MS, 12 * HOUR_MS, DAY_MS, 2 * DAY_MS];
  const interval = intervals.find((candidate) => (maximum - minimum) / candidate <= maxTickCount) || 7 * DAY_MS;
  const first = new Date(minimum);
  first.setMinutes(0, 0, 0);
  if (interval >= DAY_MS) first.setHours(0);
  const ticks = [];
  for (let time = first.getTime(); time <= maximum; time += interval) {
    if (time < minimum) continue;
    if (interval < DAY_MS && new Date(time).getHours() % (interval / HOUR_MS) !== 0) continue;
    const date = new Date(time);
    ticks.push({
      value: time,
      label: interval >= DAY_MS || (date.getHours() === 0 && interval >= 6 * HOUR_MS)
        ? date.toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' })
        : date.toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' }),
    });
  }
  return ticks;
});
/** Given category ticks are thinned to keep labels at least 64px apart; the last tick is always kept. */
const MIN_TICK_SPACING_PX = 64;
const xAxisTicks = computed(() => {
  if (!props.xTicks) return timeTicks.value;
  const maxTickCount = Math.max(2, Math.floor(plotWidth.value / MIN_TICK_SPACING_PX));
  const step = Math.ceil(props.xTicks.length / maxTickCount);
  return props.xTicks.filter((_, index) => (props.xTicks.length - 1 - index) % step === 0);
});

const linePath = computed(() => validPoints.value
  .map((point, index) => `${index ? 'L' : 'M'}${xScale.value.toPixel(point.x).toFixed(1)},${yScale.value.toPixel(point.y).toFixed(1)}`)
  .join(''));
const areaPath = computed(() => {
  if (validPoints.value.length < 2) return '';
  const baseline = MARGIN.value.top + plotHeight.value;
  const first = xScale.value.toPixel(validPoints.value[0].x).toFixed(1);
  const last = xScale.value.toPixel(validPoints.value[validPoints.value.length - 1].x).toFixed(1);
  return `${linePath.value}L${last},${baseline}L${first},${baseline}Z`;
});

// ---------- hover and keyboard
const activeIndex = ref(null);
const activePoint = computed(() => (activeIndex.value === null ? null : validPoints.value[activeIndex.value]));

function nearestIndex(xValue) {
  const points = validPoints.value;
  let low = 0, high = points.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (points[middle].x < xValue) low = middle; else high = middle;
  }
  return Math.abs(points[low].x - xValue) <= Math.abs(points[high].x - xValue) ? low : high;
}
function handlePointerMove(event) {
  if (!validPoints.value.length) return;
  const bounds = event.currentTarget.getBoundingClientRect();
  activeIndex.value = nearestIndex(xScale.value.fromPixel(event.clientX - bounds.left + MARGIN.value.left));
}
function handleKeydown(event) {
  const lastIndex = validPoints.value.length - 1;
  if (lastIndex < 0) return;
  const current = activeIndex.value ?? lastIndex;
  const moves = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: lastIndex };
  if (!(event.key in moves)) return;
  event.preventDefault();
  activeIndex.value = Math.min(lastIndex, Math.max(0, moves[event.key]));
}

const tooltipStyle = computed(() => {
  if (!activePoint.value) return null;
  const left = xScale.value.toPixel(activePoint.value.x);
  const flip = left > width.value - 150;
  return { left: `${left}px`, top: `${yScale.value.toPixel(activePoint.value.y)}px`, transform: flip ? 'translate(calc(-100% - 12px), -50%)' : 'translate(12px, -50%)' };
});
const formatValue = (value) => `${formatNumber(value, props.decimals)}${props.unit ? ` ${props.unit}` : ''}`;
</script>

<template>
  <div ref="container" :class="['chart', { loading: isLoading }]">
    <svg :width="width" :height="height" role="img" :aria-label="label">
      <!-- grid and y axis -->
      <g class="grid">
        <template v-for="tick in yScale.ticks" :key="`y-${tick}`">
          <line :x1="MARGIN.left" :x2="width - MARGIN.right" :y1="yScale.toPixel(tick)" :y2="yScale.toPixel(tick)" />
          <text class="axis-label" :x="MARGIN.left - 8" :y="yScale.toPixel(tick)" text-anchor="end" dominant-baseline="middle">
            {{ formatNumber(tick, yScale.stepDecimals) }}
          </text>
        </template>
      </g>
      <!-- x axis -->
      <g>
        <text
          v-for="tick in xAxisTicks"
          :key="`x-${tick.value}`"
          class="axis-label"
          :x="xScale.toPixel(tick.value)"
          :y="height - 8"
          text-anchor="middle"
        >{{ tick.label }}</text>
      </g>
      <!-- reference lines (warning / critical limits) -->
      <g v-for="reference in references" :key="`ref-${reference.value}`" :class="['reference', `status-${reference.status}`]">
        <line :x1="MARGIN.left" :x2="width - MARGIN.right" :y1="yScale.toPixel(reference.value)" :y2="yScale.toPixel(reference.value)" />
        <text class="reference-label" :x="width - MARGIN.right + 6" :y="yScale.toPixel(reference.value)" dominant-baseline="middle">{{ reference.label }}</text>
      </g>
      <!-- series -->
      <path :d="areaPath" class="area" />
      <path :d="linePath" class="line" />
      <template v-if="showMarkers">
        <circle v-for="point in validPoints" :key="`m-${point.x}`" :cx="xScale.toPixel(point.x)" :cy="yScale.toPixel(point.y)" r="4" class="marker" />
      </template>
      <!-- crosshair -->
      <g v-if="activePoint">
        <line class="crosshair" :x1="xScale.toPixel(activePoint.x)" :x2="xScale.toPixel(activePoint.x)" :y1="MARGIN.top" :y2="height - MARGIN.bottom" />
        <circle :cx="xScale.toPixel(activePoint.x)" :cy="yScale.toPixel(activePoint.y)" r="4.5" class="marker active" />
      </g>
      <!-- pointer and keyboard target, larger than the marks -->
      <rect
        class="hit-area"
        :x="MARGIN.left"
        :y="MARGIN.top"
        :width="plotWidth"
        :height="plotHeight"
        tabindex="0"
        :aria-label="t('chart.keyboardHint', { label })"
        @pointermove="handlePointerMove"
        @pointerleave="activeIndex = null"
        @focus="activeIndex = validPoints.length - 1"
        @blur="activeIndex = null"
        @keydown="handleKeydown"
      />
    </svg>
    <div v-if="activePoint" class="tooltip" :style="tooltipStyle" role="status">
      <strong class="tabular">{{ formatValue(activePoint.y) }}</strong>
      <span>{{ formatX(activePoint.x) }}</span>
    </div>
    <p v-if="!validPoints.length" class="empty">{{ t('chart.empty') }}</p>
  </div>
</template>

<style scoped>
.chart { position: relative; width: 100%; transition: opacity var(--duration) var(--easing); }
.chart.loading { opacity: .5; }
svg { display: block; overflow: visible; }
.grid line { stroke: var(--separator); stroke-width: 1; shape-rendering: crispEdges; }
.axis-label { fill: var(--label-secondary); font: 400 11px var(--font-text); font-variant-numeric: tabular-nums; }
.reference line { stroke: var(--status-color); stroke-width: 1; opacity: .7; shape-rendering: crispEdges; }
.reference-label { fill: var(--label-secondary); font: 500 11px var(--font-text); }
.area { fill: var(--tint); opacity: .1; }
.line { fill: none; stroke: var(--tint); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.marker { fill: var(--tint); stroke: var(--bg-elevated); stroke-width: 2; }
.marker.active { r: 5; }
.crosshair { stroke: var(--label-tertiary); stroke-width: 1; }
.hit-area { fill: transparent; cursor: crosshair; outline: none; }
.hit-area:focus-visible { stroke: color-mix(in srgb, var(--tint) 55%, transparent); stroke-width: 2; }
.tooltip {
  position: absolute; pointer-events: none; z-index: 2; display: flex; flex-direction: column; gap: 1px; white-space: nowrap;
  padding: 6px 10px; border-radius: 10px; box-shadow: var(--shadow-popover);
  background: var(--material); backdrop-filter: var(--material-blur); -webkit-backdrop-filter: var(--material-blur);
}
.tooltip strong { font: 600 15px/20px var(--font-text); color: var(--label); }
.tooltip span { font: var(--text-caption1); color: var(--label-secondary); }
.empty { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; font: var(--text-footnote); color: var(--label-secondary); }
</style>
