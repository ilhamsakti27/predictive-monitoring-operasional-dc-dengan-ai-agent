<script setup>
import { computed } from 'vue';
import { describeRackPosition } from '../../data/floorPlan.js';
import { formatNumber } from '../../format.js';
import { t } from '../../i18n.js';

// Every rack of one hall, grouped by row in floor-plan order. Hover highlights the rack on the map; click selects it.
const props = defineProps({
  racks: { type: Array, required: true },          // racks of the hall
  assetStatus: { type: Map, required: true },
  highlightedRackId: { type: String, default: null },
});
const emit = defineEmits(['select-rack', 'highlight-rack']);

const rows = computed(() => {
  const byRow = new Map();
  for (const rack of [...props.racks].sort((first, second) => first.rowLabel.localeCompare(second.rowLabel) || first.position - second.position)) {
    if (!byRow.has(rack.rowLabel)) byRow.set(rack.rowLabel, []);
    byRow.get(rack.rowLabel).push(rack);
  }
  return [...byRow.entries()].map(([rowLabel, rowRacks]) => ({ rowLabel, title: describeRackPosition(rowRacks[0]).rowText, racks: rowRacks }));
});

const withReadings = computed(() => props.racks.filter((rack) => rack.hasReading));
const averageTemperature = computed(() => withReadings.value.reduce((sum, rack) => sum + rack.temperatureC, 0) / (withReadings.value.length || 1));
const warmestRack = computed(() => withReadings.value.reduce((warmest, rack) => (!warmest || rack.temperatureC > warmest.temperatureC ? rack : warmest), null));
</script>

<template>
  <div class="hall-racks">
    <p class="summary">
      {{ t('hallRacks.racks', { count: racks.length }) }}
      <template v-if="warmestRack"> · {{ t('hallRacks.summary', { average: formatNumber(averageTemperature), max: formatNumber(warmestRack.temperatureC), rack: warmestRack.label }) }}</template>
      <template v-else> · {{ t('hallRacks.noSensorData') }}</template>
    </p>
    <div class="rows">
      <section v-for="row in rows" :key="row.rowLabel" :aria-label="row.title">
        <h4>{{ row.title }}</h4>
        <ol>
          <li v-for="rack in row.racks" :key="rack.rackId" :class="`status-${assetStatus.get(rack.rackId) || 'none'}`">
            <button
              type="button"
              :class="{ highlighted: rack.rackId === highlightedRackId }"
              @click="emit('select-rack', rack.rackId)"
              @mouseenter="emit('highlight-rack', rack.rackId)"
              @mouseleave="emit('highlight-rack', null)"
              @focus="emit('highlight-rack', rack.rackId)"
              @blur="emit('highlight-rack', null)"
            >
              <span class="status-dot" />
              <span class="name">{{ rack.label }}</span>
              <span class="reading">{{ rack.hasReading ? `${formatNumber(rack.temperatureC)} °C · ${formatNumber(rack.humidityPct, 0)} %` : t('common.noData') }}</span>
            </button>
          </li>
        </ol>
      </section>
    </div>
    <p class="caption">{{ t('hallRacks.caption') }}</p>
  </div>
</template>

<style scoped>
.hall-racks { width: 100%; display: flex; flex-direction: column; gap: 8px; }
.summary { margin: 0; font: var(--text-footnote); }
.rows { max-height: 380px; overflow: auto; margin: 0 -6px; padding: 0 6px; display: flex; flex-direction: column; gap: 10px; }
h4 { margin: 0 0 2px; font: 600 12px/16px var(--font-text); color: var(--label-secondary); position: sticky; top: 0; background: var(--bg-tertiary); padding: 2px 0; }
ol { list-style: none; margin: 0 -6px; padding: 0; }
button { width: 100%; display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; padding: 4px 6px; border-radius: 7px; background: transparent; color: var(--label); font: var(--text-footnote); font-weight: 400; text-align: left; }
button:hover, button.highlighted { background: var(--fill-quaternary); }
.name { font-weight: 600; }
.reading { color: var(--label-secondary); white-space: nowrap; }
li.status-warning .reading, li.status-critical .reading { color: var(--status-color); font-weight: 600; }
.caption { margin: 0; font: var(--text-caption1); color: var(--label-secondary); }
</style>
