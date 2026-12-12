<script setup>
import { computed } from 'vue';
import Sparkline from '../Sparkline.vue';
import { describeRackPosition } from '../../data/floorPlan.js';
import { THRESHOLDS } from '../../thresholds.js';
import { SEVERITY_LABEL, STATUS_LABEL, formatNumber, formatTime } from '../../format.js';
import { t } from '../../i18n.js';

// One rack on the floor plan: where it stands, its latest reading and alarm, and a link to its 7-day charts.
const props = defineProps({
  rack: { type: Object, required: true },
  status: { type: String, default: null },        // reading status combined with the latest alarm
  finding: { type: Object, default: null },        // alarm of the latest run for this rack
});
const emit = defineEmits(['back']);

const position = computed(() => describeRackPosition(props.rack));
const displayStatus = computed(() => props.status || 'none');
</script>

<template>
  <div class="rack-info">
    <button type="button" class="plain back" @click="emit('back')">‹ {{ position.hallName }}</button>
    <span :class="['status', `status-${displayStatus}`]"><span class="status-dot" /> {{ STATUS_LABEL[displayStatus] }}</span>
    <h3>{{ t('rackInfo.rack', { id: rack.rackId }) }}</h3>

    <dl class="location">
      <div><dt>{{ t('rackInfo.floor') }}</dt><dd>{{ position.floorName }}</dd></div>
      <div><dt>{{ t('rackInfo.room') }}</dt><dd>{{ position.hallName }}</dd></div>
      <div><dt>{{ t('rackInfo.row') }}</dt><dd>{{ position.rowText }}</dd></div>
      <div><dt>{{ t('rackInfo.position') }}</dt><dd>{{ position.positionText }}</dd></div>
      <div><dt>{{ t('rackInfo.sensor') }}</dt><dd>{{ rack.id }}</dd></div>
    </dl>

    <template v-if="rack.hasReading">
      <div class="readings">
        <p :class="['reading', `status-${rack.statusByMetric.temperature}`]">{{ formatNumber(rack.temperatureC) }}<small>°C</small></p>
        <p :class="['reading', `status-${rack.statusByMetric.humidity}`]">{{ formatNumber(rack.humidityPct, 0) }}<small>% RH</small></p>
      </div>
      <Sparkline
        :class="`status-${rack.statusByMetric.temperature}`"
        :values="rack.temperatureTrend"
        :references="[THRESHOLDS.temperature.preAlarmHighC, THRESHOLDS.temperature.alarmHighC]"
        :height="32"
      />
      <p class="caption">{{ t('rackInfo.trend', { time: formatTime(rack.recordedAt) }) }}</p>
    </template>
    <p v-else class="caption">{{ t('rackInfo.noSensorData') }}</p>

    <RouterLink v-if="finding" :to="{ path: '/monitoring', query: { finding: finding.id } }" :class="['alarm', `status-${displayStatus}`]">
      <span class="status-dot" /> {{ t('rackInfo.alarm', { severity: SEVERITY_LABEL[finding.severity], problem: finding.analysis.problem_name }) }}
    </RouterLink>
    <RouterLink :to="{ path: '/monitoring', query: { asset: rack.id } }" class="open-charts">{{ t('rackInfo.openCharts') }}</RouterLink>
  </div>
</template>

<style scoped>
.rack-info { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; width: 100%; }
.back { padding: 0; color: var(--tint); font: var(--text-footnote); margin-bottom: 4px; }
.status { font: 600 13px/18px var(--font-text); color: var(--status-color); }
h3 { margin: 0; font: var(--text-headline); }
.location { margin: 4px 0; display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; font: var(--text-footnote); width: 100%; }
.location div { display: contents; }
.location dt { color: var(--label-secondary); }
.location dd { margin: 0; }
.readings { display: flex; gap: 16px; }
.reading { margin: 0; font: 600 22px/28px var(--font-display); }
.reading.status-warning, .reading.status-critical { color: var(--status-color); }
.reading small { font: var(--text-footnote); color: var(--label-secondary); margin-left: 3px; }
.caption { margin: 0; font: var(--text-caption1); color: var(--label-secondary); }
.alarm { font: 600 13px/18px var(--font-text); color: var(--status-color); text-decoration: none; display: inline-flex; gap: 6px; align-items: baseline; }
.open-charts { margin-top: 6px; font: 600 14px/19px var(--font-text); color: var(--tint); text-decoration: none; }
.open-charts:hover, .alarm:hover { text-decoration: underline; }
</style>
