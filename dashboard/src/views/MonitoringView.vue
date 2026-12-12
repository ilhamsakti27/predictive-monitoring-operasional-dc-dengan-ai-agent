<script setup>
import { computed, inject } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import SimulationPanel from '../components/SimulationPanel.vue';
import FindingSummary from '../components/FindingSummary.vue';
import RackPanel from '../components/RackPanel.vue';
import BatteryPanel from '../components/BatteryPanel.vue';
import GensetPanel from '../components/GensetPanel.vue';
import PacPanel from '../components/PacPanel.vue';
import ExportCard from '../components/ExportCard.vue';
import FindingList from '../components/FindingList.vue';
import FindingSheet from '../components/FindingSheet.vue';
import DataSourceNote from '../components/DataSourceNote.vue';
import RackDetail from '../components/details/RackDetail.vue';
import BatteryDetail from '../components/details/BatteryDetail.vue';
import GensetDetail from '../components/details/GensetDetail.vue';
import { siteStatus } from '../assets.js';
import { t } from '../i18n.js';

const { run, racks, batteryBlocks, gensets, findings, latestFindings, phase, pendingSimulation, simulate, review, recordProcedureEvent, acknowledge, saveRootCause } = inject('dashboard');
const showToast = inject('showToast');
const route = useRoute();
const router = useRouter();

const alarmAssetIds = computed(() => new Set(latestFindings.value.map((finding) => finding.asset)));
const status = computed(() => siteStatus(racks.value, batteryBlocks.value, gensets.value, latestFindings.value));

// Sheets follow the query string (?finding=<id> or ?asset=<id>) so notification links open them directly.
const selectedFindingId = computed(() => Number(route.query.finding) || null);
const selectedFinding = computed(() => findings.value.find((finding) => finding.id === selectedFindingId.value) ?? null);
const selectedAssetId = computed(() => route.query.asset || null);
const selectedRack = computed(() => racks.value.find((rack) => rack.id === selectedAssetId.value) ?? null);
const selectedBlock = computed(() => batteryBlocks.value.find((block) => block.id === selectedAssetId.value) ?? null);
const selectedGenset = computed(() => gensets.value.find((genset) => genset.id === selectedAssetId.value) ?? null);
const assetFindings = computed(() => findings.value.filter((finding) => finding.asset === selectedAssetId.value));

const openFinding = (findingId) => router.replace({ query: { finding: findingId } });
const openAsset = (assetId) => router.replace({ query: { asset: assetId } });
const closeSheet = () => router.replace({ query: {} });

async function startSimulation(scenario) {
  try {
    await simulate(scenario);
    showToast(t('monitoring.simulationStarted'));
  } catch (error) {
    showToast(t('monitoring.simulationFailed', { message: error.message }));
  }
}

async function saveProcedureEvent(entry) {
  try {
    await recordProcedureEvent(entry);
  } catch (error) {
    showToast(t('monitoring.procedureFailed', { message: error.message }));
  }
}

// Both are awaited by the forms in the sheet; errors are shown there and as a toast.
async function acknowledgeFinding(findingId, actor, note) {
  try {
    await acknowledge(findingId, actor, note);
    showToast(t('monitoring.acknowledged'));
  } catch (error) {
    showToast(t('monitoring.acknowledgeFailed', { message: error.message }));
    throw error;
  }
}

async function saveRca(rca) {
  try {
    await saveRootCause(rca);
    showToast(rca.status === 'final' ? t('monitoring.rcaFinal') : t('monitoring.rcaSaved'));
  } catch (error) {
    showToast(t('monitoring.rcaFailed', { message: error.message }));
    throw error;
  }
}

async function saveReview(findingId, verdict, note) {
  try {
    await review(findingId, verdict, note);
    showToast(t('monitoring.reviewSaved'));
  } catch (error) {
    showToast(t('monitoring.reviewFailed', { message: error.message }));
  }
}
</script>

<template>
  <main class="layout">
    <aside class="sidebar">
      <SimulationPanel :run="run" :phase="phase" :analyzed-count="latestFindings.length" :is-running="Boolean(pendingSimulation)" @start="startSimulation" />
      <ExportCard />
    </aside>

    <section class="content">
      <DataSourceNote :run="run" />
      <FindingSummary :latest-findings="latestFindings" :findings="findings" />
      <RackPanel :racks="racks" :asset-status="status.assets" :alarm-asset-ids="alarmAssetIds" @select-asset="openAsset" />
      <PacPanel />
      <div class="two-columns">
        <BatteryPanel :blocks="batteryBlocks" :alarm-asset-ids="alarmAssetIds" @select-asset="openAsset" />
        <GensetPanel :gensets="gensets" :alarm-asset-ids="alarmAssetIds" @select-asset="openAsset" />
      </div>
    </section>

    <aside class="findings">
      <FindingList :latest-findings="latestFindings" :findings="findings" :selected-id="selectedFindingId" @select-finding="openFinding" />
    </aside>
  </main>

  <FindingSheet v-if="selectedFinding" :finding="selectedFinding" @close="closeSheet" @review="saveReview" @record-procedure="saveProcedureEvent"
    @acknowledge="acknowledgeFinding" @save-rca="saveRca" @select-asset="openAsset" />
  <RackDetail v-else-if="selectedRack" :rack="selectedRack" :findings="assetFindings" @close="closeSheet" @select-finding="openFinding" />
  <BatteryDetail v-else-if="selectedBlock" :block="selectedBlock" :findings="assetFindings" @close="closeSheet" @select-finding="openFinding" />
  <GensetDetail v-else-if="selectedGenset" :genset="selectedGenset" :findings="assetFindings" @close="closeSheet" @select-finding="openFinding" />
</template>

<style scoped>
.layout { display: grid; grid-template-columns: 300px minmax(0, 1fr) 340px; gap: 16px; padding: 20px 24px 32px; align-items: start; max-width: 1760px; margin: 0 auto; }
.content { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.two-columns { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.sidebar, .findings { position: sticky; top: 76px; }
.sidebar { display: flex; flex-direction: column; gap: 16px; }
@media (max-width: 1400px) {
  .layout { grid-template-columns: 290px minmax(0, 1fr); }
  .findings { grid-column: 1 / -1; position: static; }
}
@media (max-width: 1000px) {
  .layout { grid-template-columns: 1fr; padding: 10px; }
  .sidebar { position: static; }
  .two-columns { grid-template-columns: 1fr; }
}
</style>
