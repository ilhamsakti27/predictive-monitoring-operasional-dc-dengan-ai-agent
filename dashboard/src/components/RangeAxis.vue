<script setup>
import { computed, useId } from 'vue';

// Threshold bands on a proportional axis.
// Proportional on purpose: a 0.5 °C pre-alarm window looks as narrow as it is. Tick labels that would collide
// are staggered onto extra rows; zone names are drawn only where they fit (the rules table names every level).
const props = defineProps({
  label: { type: String, required: true },
  unit: { type: String, required: true },
  min: { type: Number, required: true },
  max: { type: Number, required: true },
  bands: { type: Array, required: true },          // [[from, to, status], ...] from low to high
  statusLabel: { type: Object, required: true },   // status -> level name
  format: { type: Function, required: true },      // number -> localized text
});

const WIDTH = 720;
const BAR_TOP = 4;
const BAR_HEIGHT = 24;
const ROW_HEIGHT = 15;
const MIN_LABEL_GAP = 46;
const clipId = `axis-${useId()}`;

const x = (value) => ((Math.min(Math.max(value, props.min), props.max) - props.min) / (props.max - props.min)) * WIDTH;

const zones = computed(() => props.bands.map(([from, to, status]) => {
  const left = x(from);
  const width = x(to) - left;
  return { left, width, status, name: width >= 62 ? props.statusLabel[status] : '' };
}));

const ticks = computed(() => {
  const values = [...new Set(props.bands.flatMap(([from, to]) => [from, to]))]
    .filter((value) => value > props.min && value < props.max).sort((first, second) => first - second);
  const lastXByRow = [];
  return values.map((value) => {
    const position = x(value);
    let row = lastXByRow.findIndex((lastX) => position - lastX >= MIN_LABEL_GAP);
    if (row === -1) row = lastXByRow.length;
    lastXByRow[row] = position;
    return { value, position, row };
  });
});
const rowCount = computed(() => Math.max(1, ...ticks.value.map((tick) => tick.row + 1)));
const height = computed(() => BAR_TOP + BAR_HEIGHT + 14 + rowCount.value * ROW_HEIGHT);
</script>

<template>
  <figure class="axis">
    <figcaption>{{ label }} <span class="unit">({{ unit }})</span></figcaption>
    <svg :viewBox="`-8 0 ${WIDTH + 16} ${height}`" role="img" :aria-label="`${label}: ${zones.map((zone) => statusLabel[zone.status]).join(', ')}`">
      <defs>
        <clipPath :id="clipId"><rect :y="BAR_TOP" :width="WIDTH" :height="BAR_HEIGHT" rx="6" /></clipPath>
      </defs>

      <g :clip-path="`url(#${clipId})`">
        <rect v-for="(zone, index) in zones" :key="index" :x="zone.left" :y="BAR_TOP" :width="zone.width" :height="BAR_HEIGHT" :class="['zone', `status-${zone.status}`]" />
        <line v-for="tick in ticks" :key="`gap-${tick.value}`" :x1="tick.position" :x2="tick.position" :y1="BAR_TOP" :y2="BAR_TOP + BAR_HEIGHT" class="gap" />
      </g>
      <text v-for="(zone, index) in zones.filter((item) => item.name)" :key="`name-${index}`" :x="zone.left + zone.width / 2" :y="BAR_TOP + 16" text-anchor="middle" :class="['zone-name', `status-${zone.status}`]">{{ zone.name }}</text>

      <g v-for="tick in ticks" :key="tick.value">
        <line :x1="tick.position" :x2="tick.position" :y1="BAR_TOP + BAR_HEIGHT + 2" :y2="BAR_TOP + BAR_HEIGHT + 6 + tick.row * ROW_HEIGHT" class="tick" />
        <text :x="tick.position" :y="BAR_TOP + BAR_HEIGHT + 18 + tick.row * ROW_HEIGHT" text-anchor="middle" class="tick-label">{{ format(tick.value) }}</text>
      </g>
    </svg>
  </figure>
</template>

<style scoped>
.axis { margin: 0; }
figcaption { font: 500 13px/18px var(--font-text); color: var(--label); margin-bottom: 4px; }
.unit { color: var(--label-secondary); font-weight: 400; }
svg { display: block; width: 100%; height: auto; overflow: visible; }
.zone { fill: var(--status-color); fill-opacity: .3; }
.zone.status-ok { fill-opacity: .18; }
.gap { stroke: var(--bg-elevated); stroke-width: 2; }
.zone-name { font: 600 11px var(--font-text); fill: color-mix(in srgb, var(--status-color) 60%, var(--label)); }
.tick { stroke: var(--separator); stroke-width: 1; }
.tick-label { font: 500 11.5px var(--font-text); fill: var(--label-secondary); font-variant-numeric: tabular-nums; }
</style>
