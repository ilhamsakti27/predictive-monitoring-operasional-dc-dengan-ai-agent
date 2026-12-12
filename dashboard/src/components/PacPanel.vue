<script setup>
import { computed } from 'vue';
import Card from './Card.vue';
import { useAnalytics } from '../composables/useAnalytics.js';
import { formatNumber } from '../format.js';
import { t } from '../i18n.js';

// Cooling performance per data hall (diagnostic): the rack inlet of the last 24 hours against the PAC supply setpoint,
// the spread between racks, the 14-day trend and the PM status of the hall's PACs (n8n/code/analyze-assets.js).
const { analytics } = useAnalytics();
const halls = computed(() => analytics.value?.pac || []);
const limits = computed(() => analytics.value?.pac_limits || {});
const STATUS_CLASS = { good: 'status-ok', attention: 'status-warning', poor: 'status-critical' };
/** "+1,2" / "-0,3" / "0,00": rounded first, so a tiny negative value never shows as "-0,00". */
const signed = (value, digits = 1) => {
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits || 0;
  return `${rounded > 0 ? '+' : ''}${formatNumber(rounded, digits)}`;
};

/** Diagnosis in words, most telling reason first; the PM finding names the PAC to check. */
function diagnosis(hall) {
  if (!hall.reasons.length) return t('pacPanel.reasons.none');
  return hall.reasons.map((reason) => t(`pacPanel.reasons.${reason.code}`, {
    value: reason.code === 'trend' ? signed(reason.value, 2) : formatNumber(reason.value, reason.code === 'pm_overdue' ? 0 : 1), asset: reason.asset || '',
  })).join(' · ');
}
</script>

<template>
  <Card :title="t('pacPanel.title')" :subtitle="t('pacPanel.subtitle')">
    <template #actions>
      <RouterLink to="/predictions" class="link">{{ t('pacPanel.openPredictions') }}</RouterLink>
    </template>
    <table v-if="halls.length" class="pac">
      <thead>
        <tr>
          <th>{{ t('pacPanel.columns.hall') }}</th>
          <th class="num">{{ t('pacPanel.columns.inlet') }}</th>
          <th class="num">{{ t('pacPanel.columns.deviation') }}</th>
          <th class="num">{{ t('pacPanel.columns.spread') }}</th>
          <th class="num">{{ t('pacPanel.columns.trend') }}</th>
          <th>{{ t('pacPanel.columns.diagnosis') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="hall in halls" :key="hall.hall" :class="STATUS_CLASS[hall.status]">
          <td>
            <span class="hall"><span class="status-dot" /> {{ hall.hall }}</span>
            <small>{{ hall.units.map((unit) => unit.asset.replace('PAC-', '')).join(' · ') }}</small>
          </td>
          <td class="num">{{ formatNumber(hall.inlet_avg_c) }} °C<small>{{ t('pacPanel.setpoint', { value: formatNumber(hall.setpoint_c, 0) }) }}</small></td>
          <td class="num" :class="{ flag: hall.deviation_c > limits.deviationGoodC }">{{ signed(hall.deviation_c) }} °C</td>
          <td class="num" :class="{ flag: hall.spread_c > limits.spreadGoodC }">{{ formatNumber(hall.spread_c) }} °C</td>
          <td class="num" :class="{ flag: hall.reasons.some((reason) => reason.code === 'trend') }">{{ hall.trend_c_per_day == null ? '–' : t('pacPanel.perDay', { value: signed(hall.trend_c_per_day, 2) }) }}</td>
          <td class="diagnosis">
            <span class="state">{{ t(`pacPanel.status.${hall.status}`) }}</span>
            <small>{{ diagnosis(hall) }}<template v-if="hall.days_to_alarm != null"> · {{ t('pacPanel.daysToAlarm', { days: formatNumber(hall.days_to_alarm, 0) }) }}</template></small>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-else class="empty">{{ t('pacPanel.empty') }}</p>
    <p class="footnote">{{ t('pacPanel.note', { good: formatNumber(limits.deviationGoodC ?? 1.5), spread: formatNumber(limits.spreadGoodC ?? 1.5) }) }}</p>
  </Card>
</template>

<style scoped>
.link { font: 500 13px/18px var(--font-text); color: var(--tint); text-decoration: none; }
.pac { width: 100%; border-collapse: collapse; font: var(--text-subheadline); }
.pac th { text-align: left; font: 500 12px/16px var(--font-text); color: var(--label-secondary); padding: 0 10px 6px 0; border-bottom: .5px solid var(--separator); white-space: nowrap; }
.pac th.num { text-align: right; }
.pac td { padding: 8px 10px 8px 0; border-bottom: .5px solid var(--separator); vertical-align: top; }
.pac tr:last-child td { border-bottom: none; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.flag { color: var(--status-warning); font-weight: 600; }
.hall { font-weight: 600; white-space: nowrap; }
small { display: block; font: var(--text-caption1); color: var(--label-secondary); font-weight: 400; }
.state { color: var(--status-color); font-weight: 600; }
.diagnosis { min-width: 220px; }
.empty { margin: 0; font: var(--text-subheadline); color: var(--label-secondary); }
.footnote { margin: 10px 0 0; font: var(--text-caption1); color: var(--label-secondary); }
</style>
