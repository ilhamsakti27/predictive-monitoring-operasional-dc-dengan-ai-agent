<script setup>
import { computed } from 'vue';

// Mini line chart for tiles. `references` are horizontal limit lines (e.g. 26 and 27 °C).
const props = defineProps({
  values: { type: Array, required: true },
  references: { type: Array, default: () => [] },
  width: { type: Number, default: 120 },
  height: { type: Number, default: 28 },
});

const scale = computed(() => {
  const all = [...props.values, ...props.references].filter(Number.isFinite);
  const minimum = Math.min(...all), maximum = Math.max(...all);
  const padding = (maximum - minimum || 1) * 0.15;
  return { minimum: minimum - padding, maximum: maximum + padding };
});
const toY = (value) => props.height - ((value - scale.value.minimum) / (scale.value.maximum - scale.value.minimum)) * props.height;
const linePoints = computed(() => {
  const count = props.values.length;
  return props.values.map((value, index) => `${((index / Math.max(1, count - 1)) * props.width).toFixed(1)},${toY(value).toFixed(1)}`).join(' ');
});
</script>

<template>
  <svg :viewBox="`0 0 ${width} ${height}`" :width="width" :height="height" preserveAspectRatio="none" aria-hidden="true">
    <line v-for="reference in references" :key="reference" x1="0" :x2="width" :y1="toY(reference)" :y2="toY(reference)" class="reference" />
    <polyline :points="linePoints" class="line" />
  </svg>
</template>

<style scoped>
svg { display: block; width: 100%; overflow: visible; }
.line { fill: none; stroke: var(--status-color, var(--tint)); stroke-width: 1.6; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.reference { stroke: var(--separator); stroke-width: 1; vector-effect: non-scaling-stroke; }
</style>
