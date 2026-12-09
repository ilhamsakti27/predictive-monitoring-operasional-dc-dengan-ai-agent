<script setup>
import { computed } from 'vue';
import { formatDay, formatMonthYear, formatNumber, formatRupiah } from '../format.js';
import { localized, t } from '../i18n.js';

// Asset record of a ticket (SOP-AST-01): a snapshot taken when the alarm was raised, so the age and PM status
// are those at alarm time. First the facts that change a decision (life used, PM, unit price and lead time),
// then the full specification on request.
const props = defineProps({
  items: { type: Array, required: true },
  snapshot: { type: Boolean, default: true }, // ticket: copied at alarm time; detail sheet: current values
});

const LIFE_STATUS_CLASS = { ok: 'status-ok', plan: 'status-warning', end: 'status-critical' };
const assets = computed(() => props.items.map((item) => ({
  ...item,
  // The brand is always shown; an empty one says so instead of disappearing (SOP-AST-01: brand is a required field).
  heading: [item.manufacturer || t('assetProfile.brandUnknown'), item.model].join(' · '),
  lifeClass: LIFE_STATUS_CLASS[item.lifecycle?.status] || 'status-none',
  specification: [
    [t('assetProfile.brand'), item.manufacturer || t('assetProfile.brandMissing')],
    [t('assetProfile.model'), item.model],
    ...item.ratings.map((rating) => [localized(rating, 'label'), rating.value]),
    [t('assetProfile.serial'), item.serial],
    [t('assetProfile.manufactured'), item.lifecycle?.manufactured && formatMonthYear(item.lifecycle.manufactured)],
    [t('assetProfile.commissioned'), item.lifecycle?.commissioned && formatMonthYear(item.lifecycle.commissioned)],
    [t('assetProfile.warranty'), item.warranty && t(item.warranty.active ? 'assetProfile.warrantyActive' : 'assetProfile.warrantyEnded', { date: formatMonthYear(item.warranty.until) })],
    [t('assetProfile.pmPlan'), localized(item.maintenance, 'plan')],
    [t('assetProfile.redundancy'), localized(item, 'redundancy')],
    [t('assetProfile.location'), localized(item, 'location')],
    [t('assetProfile.spare'), localized(item, 'spare')],
    [t('assetProfile.standards'), item.standards],
  ].filter(([, value]) => value),
})));
const hasIllustrativeData = computed(() => props.items.some((item) => item.data_status === 'illustrative'));
</script>

<template>
  <ul class="panel rows">
    <li v-for="asset in assets" :key="asset.tag" class="row asset">
      <p class="caption secondary">
        {{ t(`assetProfile.roles.${asset.role}`) }}<template v-if="asset.criticality"> · {{ t('assetProfile.criticality', { level: asset.criticality }) }}</template>
      </p>
      <p class="name">{{ asset.tag }} <span class="model">{{ asset.heading }}</span></p>
      <p class="caption secondary">{{ localized(asset, 'category') }}</p>

      <div v-if="asset.lifecycle" :class="['life', asset.lifeClass]">
        <div class="life-text">
          <span>{{ t('assetProfile.lifeUsed', { age: formatNumber(asset.lifecycle.age_years), life: asset.lifecycle.design_life_years }) }}</span>
          <span class="tabular">{{ asset.lifecycle.life_used_pct }} %</span>
        </div>
        <div class="bar" role="meter" :aria-valuenow="asset.lifecycle.life_used_pct" aria-valuemin="0" aria-valuemax="100"
             :aria-label="t('assetProfile.lifeMeter')">
          <span :style="{ width: `${Math.min(100, asset.lifecycle.life_used_pct)}%` }" />
        </div>
        <p class="caption">
          <span v-if="asset.lifecycle.status !== 'ok'" class="life-status">{{ t(`assetProfile.lifeStatus.${asset.lifecycle.status}`) }} · </span>
          {{ t('assetProfile.endOfLife', { date: formatMonthYear(asset.lifecycle.end_of_life) }) }}
        </p>
      </div>

      <dl class="key-facts">
        <div v-if="asset.maintenance?.next">
          <dt>{{ t('assetProfile.nextPm') }}</dt>
          <dd :class="{ overdue: asset.maintenance.overdue }">
            {{ formatDay(asset.maintenance.next) }}<template v-if="asset.maintenance.overdue"> · {{ t('assetProfile.overdue') }}</template>
          </dd>
        </div>
        <div v-if="asset.maintenance?.last">
          <dt>{{ t('assetProfile.lastPm') }}</dt><dd>{{ formatDay(asset.maintenance.last) }}</dd>
        </div>
        <div>
          <dt>{{ t('assetProfile.unitPrice') }}</dt>
          <dd>{{ asset.unit_price_idr ? formatRupiah(asset.unit_price_idr) : t('assetProfile.notInCatalogue') }}</dd>
        </div>
        <div v-if="asset.unit_price_idr">
          <dt>{{ t('assetProfile.leadTime') }}</dt><dd>{{ localized(asset, 'lead_time') }}</dd>
        </div>
      </dl>

      <details>
        <summary>{{ t('assetProfile.specification') }}</summary>
        <dl class="specification">
          <template v-for="[label, value] in asset.specification" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></template>
        </dl>
        <RouterLink v-if="asset.datasheet" :to="{ path: '/documents', query: { id: asset.datasheet } }" class="link">
          {{ t('assetProfile.datasheet', { id: asset.datasheet }) }}
        </RouterLink>
      </details>
    </li>
  </ul>
  <p class="footnote">
    {{ snapshot ? t('assetProfile.snapshot') : t('assetProfile.current') }}
    <template v-if="hasIllustrativeData">{{ t('assetProfile.illustrative') }}</template>
  </p>
</template>

<style scoped>
.panel { margin: 0; background: var(--bg-elevated); border-radius: 12px; font: var(--text-callout); }
.rows { list-style: none; padding: 0 16px; }
.row { display: flex; flex-direction: column; gap: 2px; padding: 12px 0; }
.row + .row { border-top: .5px solid var(--separator); }
.caption { margin: 0; font: var(--text-footnote); }
.footnote { margin: 0 4px; font: var(--text-caption1); color: var(--label-secondary); }
p { margin: 0; }
.name { font: var(--text-headline); }
.model { font: var(--text-callout); color: var(--label-secondary); margin-left: 4px; }

/* Life used against design life: the bar takes the lifecycle status colour (ok, plan, end). */
.life { margin-top: 10px; display: flex; flex-direction: column; gap: 4px; }
.life-text { display: flex; justify-content: space-between; gap: 12px; font: var(--text-subheadline); }
.bar { height: 6px; border-radius: 3px; background: var(--fill-tertiary); overflow: hidden; }
.bar span { display: block; height: 100%; border-radius: 3px; background: var(--status-color); }
.life-status { color: var(--status-color); font-weight: 600; }
.life .caption { color: var(--label-secondary); }

.key-facts { margin: 10px 0 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px 16px; }
dt { font: var(--text-footnote); color: var(--label-secondary); }
dd { margin: 0; font: var(--text-subheadline); }
dd.overdue { color: var(--status-critical); font-weight: 600; }

details { margin-top: 10px; font: var(--text-subheadline); }
summary { color: var(--tint); cursor: pointer; }
.specification { display: grid; grid-template-columns: minmax(120px, auto) 1fr; gap: 6px 16px; margin: 10px 0; }
.specification dd { font: var(--text-footnote); }
.link { font: var(--text-footnote); color: var(--tint); text-decoration: none; }
</style>
