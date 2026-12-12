<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import SideSheet from '../components/SideSheet.vue';
import CustomerReports from '../components/CustomerReports.vue';
import { fetchCustomers } from '../api.js';
import { SEVERITY_LABEL, SEVERITY_STATUS_CLASS, formatDateTime, formatDay, formatNumber } from '../format.js';
import { t } from '../i18n.js';

// Customer relations and capacity (CRM + DCIM view of NeutraDC Serpong): how full the site is, who rents what,
// contract terms and renewals, power sold against power drawn, and the environment of each customer's racks.
// Contract and power figures are dummy [L] until the CRM and the DCIM/PDU meters are connected.
const route = useRoute();
const router = useRouter();

const customers = ref([]);
const halls = ref([]);
const sendMode = ref('test');
const testRecipientCount = ref(0);
const loadError = ref('');
const loaded = ref(false);

async function load() {
  try {
    const data = await fetchCustomers();
    customers.value = data.customers || [];
    halls.value = data.halls || [];
    sendMode.value = data.send_mode;
    testRecipientCount.value = data.test_recipient_count || 0;
    loadError.value = '';
  } catch (error) {
    loadError.value = error.message;
  } finally {
    loaded.value = true;
  }
}
onMounted(load);

const selected = computed(() => customers.value.find((customer) => customer.id === route.query.customer) || null);
const openCustomer = (id) => router.replace({ query: { customer: id } });
const closeCustomer = () => router.replace({ query: {} });

// ---------- Contract status
const RENEWAL_WINDOW_DAYS = 90; // contracts ending within 90 days need a renewal decision
function contractStatus(customer) {
  const { days_left: daysLeft, start } = customer.contract;
  if (daysLeft == null) return 'unknown';
  if (daysLeft < 0) return 'ended';
  if (daysLeft <= RENEWAL_WINDOW_DAYS) return 'renewal';
  if ((Date.now() - new Date(start)) / 864e5 <= RENEWAL_WINDOW_DAYS) return 'new';
  return 'active';
}
const STATUS_CLASS = { active: 'status-ok', new: 'status-ok', renewal: 'status-warning', ended: 'status-critical', unknown: 'status-none' };

/** "6 tahun", "3 tahun 4 bulan", "8 bulan": the contract term from start to end (inclusive). */
function durationText(start, end) {
  if (!start || !end) return '–';
  const from = new Date(`${start}T00:00:00Z`);
  const to = new Date(`${end}T00:00:00Z`);
  to.setUTCDate(to.getUTCDate() + 1);
  const months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (!years) return t('customers.duration.months', { count: rest });
  return rest ? t('customers.duration.yearsMonths', { years, months: rest }) : t('customers.duration.years', { count: years });
}
const daysLeftText = (days) => (days < 0 ? t('customers.daysAgo', { count: -days }) : t('customers.daysLeft', { count: days }));
const percent = (part, whole) => (whole ? (part / whole) * 100 : 0);
const percentText = (part, whole) => (whole ? `${formatNumber(percent(part, whole), 0)} %` : '–');
const kw = (value) => `${formatNumber(value, 0)} kW`;

// ---------- Site summary (DCIM)
const totals = computed(() => halls.value.reduce((sum, hall) => ({
  racks: sum.racks + Number(hall.rack_total), rented: sum.rented + Number(hall.rack_rented),
  capacityKw: sum.capacityKw + Number(hall.capacity_kw), contractedKw: sum.contractedKw + Number(hall.contracted_kw),
  loadKw: sum.loadKw + Number(hall.it_load_kw),
}), { racks: 0, rented: 0, capacityKw: 0, contractedKw: 0, loadKw: 0 }));
const renewals = computed(() => customers.value.filter((customer) => contractStatus(customer) === 'renewal'));
const openAlarmCount = computed(() => customers.value.reduce((sum, customer) => sum + customer.open_alarms.length, 0));
const kpis = computed(() => [
  { label: t('customers.kpi.siteCapacity'), value: `${formatNumber(7.5, 1)} MW`, note: t('customers.kpi.siteCapacityNote') },
  { label: t('customers.kpi.occupancy'), value: percentText(totals.value.rented, totals.value.racks), note: t('customers.kpi.occupancyNote', { rented: totals.value.rented, total: totals.value.racks }), bar: percent(totals.value.rented, totals.value.racks) },
  { label: t('customers.kpi.contracted'), value: kw(totals.value.contractedKw), note: t('customers.kpi.contractedNote', { pct: percentText(totals.value.contractedKw, totals.value.capacityKw), capacity: kw(totals.value.capacityKw) }), bar: percent(totals.value.contractedKw, totals.value.capacityKw) },
  { label: t('customers.kpi.itLoad'), value: kw(totals.value.loadKw), note: t('customers.kpi.itLoadNote', { pct: percentText(totals.value.loadKw, totals.value.contractedKw) }), bar: percent(totals.value.loadKw, totals.value.contractedKw) },
  { label: t('customers.kpi.renewals'), value: String(renewals.value.length), note: t('customers.kpi.renewalsNote'), alert: renewals.value.length > 0 },
  { label: t('customers.kpi.alarms'), value: String(openAlarmCount.value), note: t('customers.kpi.alarmsNote'), alert: openAlarmCount.value > 0 },
]);

// ---------- Customer list
const SORTS = ['name', 'end', 'power'];
const sortBy = ref('end');
const rows = computed(() => [...customers.value].sort((first, second) => {
  if (sortBy.value === 'name') return first.name.localeCompare(second.name);
  if (sortBy.value === 'power') return Number(second.contracted_kw) - Number(first.contracted_kw);
  return (first.contract.days_left ?? Infinity) - (second.contract.days_left ?? Infinity);
}));

// ---------- Detail: racks per hall
const rackGroups = computed(() => {
  const groups = new Map();
  for (const rack of selected.value?.racks || []) {
    const group = groups.get(rack.hall) || { hall: rack.hall, floor: rack.floor, racks: [], contracted: 0, load: 0, capacity: 0 };
    group.racks.push(rack);
    group.contracted += Number(rack.contracted_kw || 0);
    group.load += Number(rack.it_load_kw || 0);
    group.capacity += Number(rack.capacity_kw || 0);
    groups.set(rack.hall, group);
  }
  return [...groups.values()];
});
</script>

<template>
  <main class="customers">
    <header class="page-header">
      <h1>{{ t('customers.title') }}</h1>
      <p>{{ t('customers.lead') }}</p>
    </header>
    <p v-if="loadError" class="error">{{ t('customers.loadFailed', { message: loadError }) }}</p>

    <section aria-labelledby="site-title">
      <h2 id="site-title" class="section-title">{{ t('customers.siteTitle') }}</h2>
      <div class="kpis">
        <div v-for="kpi in kpis" :key="kpi.label" :class="['kpi', { alert: kpi.alert }]">
          <span class="kpi-label">{{ kpi.label }}</span>
          <span class="kpi-value">{{ kpi.value }}</span>
          <span v-if="kpi.bar != null" class="bar" aria-hidden="true"><span :style="{ width: `${Math.min(100, kpi.bar)}%` }" /></span>
          <span class="kpi-note">{{ kpi.note }}</span>
        </div>
      </div>
    </section>

    <div class="columns">
      <section class="card" aria-labelledby="customers-title">
        <div class="card-head">
          <h2 id="customers-title">{{ t('customers.listTitle') }} <span class="count">{{ customers.length }}</span></h2>
          <div class="segmented" role="group" :aria-label="t('customers.sortLabel')">
            <button v-for="option in SORTS" :key="option" type="button" :aria-pressed="sortBy === option" @click="sortBy = option">{{ t(`customers.sort.${option}`) }}</button>
          </div>
        </div>
        <table class="list">
          <thead>
            <tr>
              <th>{{ t('customers.columns.customer') }}</th><th>{{ t('customers.columns.racks') }}</th><th>{{ t('customers.columns.power') }}</th>
              <th>{{ t('customers.columns.contract') }}</th><th>{{ t('customers.columns.status') }}</th><th>{{ t('customers.columns.alarms') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="customer in rows" :key="customer.id" :aria-selected="selected?.id === customer.id" tabindex="0"
                @click="openCustomer(customer.id)" @keydown.enter="openCustomer(customer.id)">
              <td>
                <span class="name">{{ customer.name }}</span>
                <small>{{ customer.segment }} · {{ customer.contract.service }}</small>
              </td>
              <td class="num">{{ customer.racks.length }}</td>
              <td class="num">
                {{ kw(customer.contracted_kw) }}
                <small>{{ t('customers.loadShort', { load: kw(customer.it_load_kw), pct: percentText(customer.it_load_kw, customer.contracted_kw) }) }}</small>
              </td>
              <td>
                <span class="nowrap">{{ formatDay(customer.contract.start) }} – {{ formatDay(customer.contract.end) }}</span>
                <small>{{ durationText(customer.contract.start, customer.contract.end) }}</small>
              </td>
              <td :class="STATUS_CLASS[contractStatus(customer)]">
                <span class="status"><span class="status-dot" /> {{ t(`customers.status.${contractStatus(customer)}`) }}</span>
                <small>{{ daysLeftText(customer.contract.days_left) }}</small>
              </td>
              <td class="num" :class="{ 'alarm-count': customer.open_alarms.length }">{{ customer.open_alarms.length || '–' }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="card" aria-labelledby="halls-title">
        <h2 id="halls-title">{{ t('customers.hallsTitle') }}</h2>
        <ul class="halls">
          <li v-for="hall in halls" :key="hall.hall">
            <div class="hall-head">
              <span class="name">{{ hall.hall }} <small>{{ t('customers.floor', { floor: hall.floor.replace('L', '') }) }}</small></span>
              <span class="num">{{ hall.rack_rented }}/{{ hall.rack_total }} {{ t('customers.racksShort') }}</span>
            </div>
            <span class="bar" :title="t('customers.occupancyBar')"><span :style="{ width: `${percent(hall.rack_rented, hall.rack_total)}%` }" /></span>
            <small>{{ t('customers.hallPower', { contracted: kw(hall.contracted_kw), capacity: kw(hall.capacity_kw), load: kw(hall.it_load_kw) }) }}</small>
          </li>
        </ul>
        <p class="footnote">{{ t('customers.dummyNote') }}</p>
      </section>
    </div>

    <p v-if="loaded && !customers.length && !loadError" class="footnote">{{ t('customers.empty') }}</p>

    <SideSheet v-if="selected" :label="selected.name" @close="closeCustomer">
      <template #header>
        <p :class="['sheet-status', STATUS_CLASS[contractStatus(selected)]]"><span class="status-dot" /> {{ t(`customers.status.${contractStatus(selected)}`) }} · {{ daysLeftText(selected.contract.days_left) }}</p>
        <h2 class="sheet-title">{{ selected.name }}</h2>
        <p class="sheet-subtitle">{{ selected.segment }} · {{ selected.contract.number }}</p>
      </template>

      <section class="group">
        <h3>{{ t('customers.detail.contract') }}</h3>
        <dl class="panel grid">
          <div><dt>{{ t('customers.detail.service') }}</dt><dd>{{ selected.contract.service }}</dd></div>
          <div><dt>{{ t('customers.detail.term') }}</dt><dd>{{ formatDay(selected.contract.start) }} – {{ formatDay(selected.contract.end) }}</dd></div>
          <div><dt>{{ t('customers.detail.duration') }}</dt><dd>{{ durationText(selected.contract.start, selected.contract.end) }}</dd></div>
          <div><dt>{{ t('customers.detail.renewal') }}</dt><dd>{{ selected.contract.auto_renew ? t('customers.detail.autoRenew') : t('customers.detail.manualRenew') }}<template v-if="selected.contract.renewal_status"> · {{ selected.contract.renewal_status }}</template></dd></div>
          <div><dt>{{ t('customers.detail.accountManager') }}</dt><dd>{{ selected.account_manager }}</dd></div>
          <div><dt>{{ t('customers.detail.contact') }}</dt><dd>{{ selected.contact_name }} · {{ selected.contact_email }}</dd></div>
          <div><dt>{{ t('customers.detail.slaPower') }}</dt><dd>{{ formatNumber(selected.sla.power_availability_pct, 3) }} % · {{ t('customers.detail.feed', { feed: selected.contract.power_feed }) }}</dd></div>
          <div><dt>{{ t('customers.detail.slaEnvironment') }}</dt><dd>{{ formatNumber(selected.sla.temp_min_c, 0) }}–{{ formatNumber(selected.sla.temp_max_c, 0) }} °C · {{ formatNumber(selected.sla.rh_min_pct, 0) }}–{{ formatNumber(selected.sla.rh_max_pct, 0) }} % RH</dd></div>
        </dl>
      </section>

      <section class="group">
        <h3>{{ t('customers.detail.capacity') }}</h3>
        <div class="panel">
          <div class="usage">
            <span>{{ t('customers.detail.usage', { load: kw(selected.it_load_kw), contracted: kw(selected.contracted_kw) }) }}</span>
            <span class="num">{{ percentText(selected.it_load_kw, selected.contracted_kw) }}</span>
          </div>
          <span class="bar wide"><span :style="{ width: `${Math.min(100, percent(selected.it_load_kw, selected.contracted_kw))}%` }" /></span>
          <table class="racks">
            <thead><tr><th>{{ t('customers.detail.hall') }}</th><th>{{ t('customers.columns.racks') }}</th><th>{{ t('customers.detail.contracted') }}</th><th>{{ t('customers.detail.load') }}</th><th>{{ t('customers.detail.rackCapacity') }}</th></tr></thead>
            <tbody>
              <tr v-for="group in rackGroups" :key="group.hall">
                <td>{{ group.hall }} <small>{{ t('customers.floor', { floor: group.floor.replace('L', '') }) }}</small></td>
                <td>{{ group.racks.length }} <small>({{ group.racks[0].rack_id }} … {{ group.racks.at(-1).rack_id }})</small></td>
                <td class="num">{{ kw(group.contracted) }}</td>
                <td class="num">{{ kw(group.load) }}</td>
                <td class="num">{{ kw(group.capacity) }}</td>
              </tr>
            </tbody>
          </table>
          <p class="caption">{{ t('customers.detail.since', { date: formatDay(selected.racks[0]?.since || selected.contract.start) }) }}</p>
        </div>
      </section>

      <section class="group">
        <h3>{{ t('customers.detail.environment') }}</h3>
        <div class="panel">
          <p class="usage">
            <span>{{ t('customers.detail.compliance') }}</span>
            <span class="num">{{ selected.temp_compliance_30d_pct == null ? '–' : `${formatNumber(selected.temp_compliance_30d_pct, 1)} %` }}</span>
          </p>
          <ul v-if="selected.open_alarms.length" class="alarms">
            <li v-for="alarm in selected.open_alarms" :key="alarm.id" :class="SEVERITY_STATUS_CLASS[alarm.severity]">
              <RouterLink :to="{ path: '/monitoring', query: { finding: alarm.id } }">
                <span class="status-dot" /> {{ alarm.problem_name || alarm.rack_id }}
              </RouterLink>
              <small>{{ SEVERITY_LABEL[alarm.severity] }} · {{ alarm.rack_id }} · {{ formatDateTime(alarm.created_at) }}</small>
            </li>
          </ul>
          <p v-else class="caption">{{ t('customers.detail.noAlarms') }}</p>
        </div>
      </section>

      <section class="group">
        <h3>{{ t('customers.detail.reports') }}</h3>
        <div class="panel">
          <CustomerReports :customer="selected" :send-mode="sendMode" :test-recipient-count="testRecipientCount" @changed="load" />
        </div>
      </section>
    </SideSheet>
  </main>
</template>

<style scoped>
.customers { max-width: 1240px; margin: 0 auto; padding: 28px 24px 48px; display: flex; flex-direction: column; gap: 22px; }
.page-header h1 { margin: 0; font: var(--text-large-title); letter-spacing: -.01em; }
.page-header p { margin: 4px 0 0; font: var(--text-body); color: var(--label-secondary); }
.error { margin: 0; color: var(--status-critical); font: var(--text-subheadline); }
.section-title { margin: 0 0 10px; font: var(--text-headline); }
small { display: block; font: var(--text-caption1); color: var(--label-secondary); }
.num { font-variant-numeric: tabular-nums; }
.nowrap { white-space: nowrap; }

/* Site KPIs: one row of facts, bars only where a ratio is the point */
.kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; }
.kpi { display: flex; flex-direction: column; gap: 4px; padding: 14px 16px; background: var(--bg-elevated); border-radius: var(--radius-card); box-shadow: var(--shadow-card); min-width: 0; }
.kpi-label { font: var(--text-footnote); color: var(--label-secondary); }
.kpi-value { font: 600 24px/30px var(--font-text); font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
.kpi.alert .kpi-value { color: var(--status-warning); }
.kpi-note { font: var(--text-caption1); color: var(--label-secondary); }
.bar { display: block; height: 6px; border-radius: 3px; background: var(--fill-tertiary); overflow: hidden; }
.bar > span { display: block; height: 100%; border-radius: 3px; background: var(--tint); }

.columns { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 16px; align-items: start; }
.card { background: var(--bg-elevated); border-radius: var(--radius-card); box-shadow: var(--shadow-card); padding: 18px 20px; min-width: 0; }
.card h2 { margin: 0; font: var(--text-headline); }
.card-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 10px; flex-wrap: wrap; }
.count { font-weight: 400; color: var(--label-secondary); }
.segmented > button[aria-pressed='true'] { background: var(--bg-elevated); box-shadow: 0 1px 2px rgb(0 0 0 / .12); color: var(--label); }

.list { width: 100%; border-collapse: collapse; font: var(--text-subheadline); }
.list th { text-align: left; font: 500 12px/16px var(--font-text); color: var(--label-secondary); padding: 0 12px 6px 0; border-bottom: .5px solid var(--separator); white-space: nowrap; }
.list td { padding: 10px 12px 10px 0; border-bottom: .5px solid var(--separator); vertical-align: top; }
.list tbody tr { cursor: pointer; }
.list tbody tr:hover, .list tbody tr[aria-selected='true'] { background: var(--fill-quaternary); }
.list tbody tr:focus-visible { outline: 2px solid var(--tint); outline-offset: -2px; }
.list tr:last-child td { border-bottom: none; }
.name { font-weight: 600; }
.status { color: var(--status-color); font-weight: 600; white-space: nowrap; }
.alarm-count { color: var(--status-critical); font-weight: 600; }

.halls { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.halls li { display: flex; flex-direction: column; gap: 4px; }
.hall-head { display: flex; justify-content: space-between; font: var(--text-subheadline); }
.hall-head small { display: inline; margin-left: 4px; }
.footnote { margin: 14px 0 0; font: var(--text-caption1); color: var(--label-secondary); }

/* Detail sheet */
.sheet-status { margin: 0; font: 600 13px/18px var(--font-text); color: var(--status-color); }
.sheet-title { margin: 4px 0 2px; font: var(--text-title2); }
.sheet-subtitle { margin: 0; font: var(--text-subheadline); color: var(--label-secondary); }
.group { display: flex; flex-direction: column; gap: 8px; }
.group + .group { margin-top: 8px; }
h3 { margin: 0 4px; font: var(--text-headline); }
.panel { margin: 0; padding: 12px 16px; background: var(--bg-elevated); border-radius: 12px; font: var(--text-callout); }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 20px; }
dt { font: var(--text-footnote); color: var(--label-secondary); }
dd { margin: 2px 0 0; font: var(--text-subheadline); }
.usage { margin: 0 0 6px; display: flex; justify-content: space-between; gap: 12px; font: var(--text-subheadline); }
.bar.wide { margin-bottom: 12px; }
.racks { width: 100%; border-collapse: collapse; font: var(--text-footnote); }
.racks th { text-align: left; font-weight: 500; color: var(--label-secondary); padding: 0 8px 4px 0; border-bottom: .5px solid var(--separator); }
.racks td { padding: 6px 8px 6px 0; border-bottom: .5px solid var(--separator); vertical-align: top; }
.racks small { display: inline; }
.caption { margin: 8px 0 0; font: var(--text-footnote); color: var(--label-secondary); }
.alarms { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.alarms a { color: var(--label); text-decoration: none; font: var(--text-subheadline); }
.alarms a:hover { color: var(--tint); }

@media (max-width: 1100px) {
  .kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .columns { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 640px) {
  .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
