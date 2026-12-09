import { computed, onMounted, onUnmounted, ref } from 'vue';
import { acknowledgeFinding, fetchDashboard, recordProcedure, saveRca, startSimulation, submitReview } from '../api.js';
import { toBatteryBlocks, toGensets, toRacks } from '../assets.js';

const REFRESH_INTERVAL_MS = 30_000;
const SIMULATION_POLL_INTERVAL_MS = 3_000;
const SIMULATION_TIMEOUT_MS = 180_000;

/** Dashboard state shared by every page: latest run, rack readings, findings, and a running simulation. */
export function useDashboard() {
  const run = ref(null);
  const rawRacks = ref([]);
  const findings = ref([]);
  const errorMessage = ref('');
  const pendingSimulation = ref(null); // { startedAt, previousRunId } while a simulation is processed

  const racks = computed(() => toRacks(rawRacks.value));
  const batteryBlocks = computed(() => toBatteryBlocks(run.value?.battery_reports));
  const gensets = computed(() => toGensets(run.value?.genset_tests));
  const latestFindings = computed(() => (run.value ? findings.value.filter((finding) => finding.run_id === run.value.id) : []));

  // idle | preparing | detecting | analyzing | done
  const phase = computed(() => {
    if (pendingSimulation.value && run.value?.id === pendingSimulation.value.previousRunId) return 'preparing';
    if (!run.value) return 'idle';
    if (run.value.finding_count == null) return 'detecting';
    if (latestFindings.value.length < run.value.finding_count) return 'analyzing';
    return 'done';
  });

  let refreshTimer;
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    if (pendingSimulation.value) {
      const timedOut = Date.now() - pendingSimulation.value.startedAt > SIMULATION_TIMEOUT_MS;
      if (timedOut || phase.value === 'done') pendingSimulation.value = null;
    }
    refreshTimer = setTimeout(refresh, pendingSimulation.value ? SIMULATION_POLL_INTERVAL_MS : REFRESH_INTERVAL_MS);
  }

  async function refresh() {
    try {
      const data = await fetchDashboard();
      run.value = data.run;
      rawRacks.value = data.racks;
      findings.value = data.findings;
      errorMessage.value = '';
    } catch (error) {
      errorMessage.value = error.message;
    }
    scheduleRefresh();
  }

  async function simulate(scenario) {
    pendingSimulation.value = { startedAt: Date.now(), previousRunId: run.value?.id ?? null };
    try {
      await startSimulation(scenario);
    } catch (error) {
      pendingSimulation.value = null;
      throw error;
    }
    scheduleRefresh();
  }

  async function review(findingId, verdict, note) {
    await submitReview(findingId, verdict, note);
    await refresh();
  }

  async function recordProcedureEvent(entry) {
    await recordProcedure(entry);
    await refresh();
  }

  async function acknowledge(findingId, actor, note) {
    await acknowledgeFinding(findingId, actor, note);
    await refresh();
  }

  async function saveRootCause(rca) {
    const result = await saveRca(rca);
    await refresh();
    return result;
  }

  onMounted(refresh);
  onUnmounted(() => clearTimeout(refreshTimer));

  return { run, racks, batteryBlocks, gensets, findings, latestFindings, phase, errorMessage, pendingSimulation, refresh, simulate, review, recordProcedureEvent, acknowledge, saveRootCause };
}
