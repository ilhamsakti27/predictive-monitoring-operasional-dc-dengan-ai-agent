import {
  blockVoltageStatus, gensetStatus, humidityStatus, internalResistanceStatus, temperatureStatus, worstStatus,
} from './thresholds.js';

// Turns API payloads into per-asset view models shared by the panels, detail sheets and the floor plan.

const SEVERITY_TO_STATUS = { EMERGENCY: 'emergency', CRITICAL: 'critical', WARNING: 'warning', WATCH: 'watch', SENSOR_CHECK: 'check' };
const quarterSortKey = (quarter) => {
  const match = String(quarter).match(/Q([1-4])\D*(\d{4})/);
  return match ? Number(match[2]) * 4 + Number(match[1]) : 0;
};
const groupBy = (items, keyOf) => {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
};

/**
 * Every rack of the inventory (GET /dashboard), with display status per metric.
 * A rack without a recent reading has status 'none' ("Tidak ada data"), never 'ok'.
 */
export function toRacks(racks = []) {
  return racks.map((rack) => {
    const hasReading = rack.temperature_c !== null && rack.temperature_c !== undefined;
    const temperatureC = hasReading ? Number(rack.temperature_c) : NaN;
    const humidityPct = hasReading ? Number(rack.humidity_pct) : NaN;
    const statusByMetric = hasReading
      ? { temperature: temperatureStatus(temperatureC), humidity: humidityStatus(humidityPct, temperatureC) }
      : { temperature: 'none', humidity: 'none' };
    return {
      id: rack.sensor_id,
      rackId: rack.rack_id,                                     // "H3-A-01"
      label: `${rack.row_label}-${String(rack.position).padStart(2, '0')}`, // "A-01", unique within its hall
      site: rack.site,
      floor: rack.floor,
      hall: rack.hall,
      rowLabel: rack.row_label,
      position: Number(rack.position),
      hasReading,
      recordedAt: rack.recorded_at,
      temperatureC,
      humidityPct,
      temperatureTrend: (rack.temperature_trend || []).map(Number),
      statusByMetric,
      status: hasReading ? worstStatus(statusByMetric.temperature, statusByMetric.humidity) : 'none',
    };
  });
}

/** Racks grouped by hall, in hall order ("H1", "H2", ...). */
export const racksByHall = (racks) => groupBy(racks, (rack) => rack.hall);

/** Worst status of a set of asset keys; null when none of them has data. */
export function groupStatus(statusByAsset, keys) {
  const statuses = keys.map((key) => statusByAsset.get(key)).filter((status) => status && status !== 'none');
  return statuses.length ? worstStatus(...statuses) : null;
}

/** Battery blocks from the quarterly service reports of a run. */
export function toBatteryBlocks(reports = []) {
  const blocks = groupBy(reports, (report) => `${report.ups_id}-S${report.string_no}-B${report.block_no}`);
  return [...blocks.entries()]
    .map(([id, blockReports]) => {
      const history = [...blockReports]
        .sort((first, second) => quarterSortKey(first.quarter) - quarterSortKey(second.quarter))
        .map((report) => ({
          quarter: report.quarter, voltageV: Number(report.voltage_v), internalResistanceMohm: Number(report.internal_resistance_mohm),
          temperatureC: report.room_temperature_c == null ? NaN : Number(report.room_temperature_c),
        }));
      const latest = history[history.length - 1];
      const baselineHistory = history.slice(0, 2);
      const baselineMohm = baselineHistory.reduce((sum, entry) => sum + entry.internalResistanceMohm, 0) / baselineHistory.length;
      const statusByMetric = {
        voltage: blockVoltageStatus(latest.voltageV, latest.temperatureC),
        internalResistance: internalResistanceStatus(latest.internalResistanceMohm, baselineMohm),
      };
      return {
        id,
        upsId: blockReports[0].ups_id,
        stringNo: blockReports[0].string_no,
        blockNo: Number(blockReports[0].block_no),
        quarter: latest.quarter,
        voltageV: latest.voltageV,
        internalResistanceMohm: latest.internalResistanceMohm,
        baselineMohm,
        increasePct: (latest.internalResistanceMohm / baselineMohm - 1) * 100,
        history,
        statusByMetric,
        status: worstStatus(statusByMetric.voltage, statusByMetric.internalResistance),
      };
    })
    .sort((first, second) => first.blockNo - second.blockNo);
}

/** Generators from the monthly load tests of a run. */
export function toGensets(tests = []) {
  return [...groupBy(tests, (test) => test.genset_id).entries()]
    .map(([id, unitTests]) => {
      const history = [...unitTests]
        .sort((first, second) => String(first.test_date).localeCompare(String(second.test_date)))
        .map((test) => {
          const phaseVoltages = [test.voltage_l1n, test.voltage_l2n, test.voltage_l3n].map(Number);
          return {
            testDate: test.test_date,
            phaseVoltages,
            averageVoltage: phaseVoltages.reduce((sum, voltage) => sum + voltage, 0) / phaseVoltages.length,
            frequencyHz: Number(test.frequency_hz),
            starterVoltageV: Number(test.starter_voltage_v),
            fuelCetane: Number(test.fuel_cetane),
          };
        });
      const latest = history[history.length - 1];
      return { id, ...latest, history, status: gensetStatus(latest) };
    })
    .sort((first, second) => first.id.localeCompare(second.id));
}

/**
 * Status per asset and per module for the floor plan: worst of the latest reading and the rule-engine alarm.
 * Asset keys: rack id ("H3-A-05"), battery block ("B4"), generator id ("GEN-01").
 */
export function siteStatus(racks, batteryBlocks, gensets, latestFindings) {
  const alarmByAsset = new Map(latestFindings.map((finding) => [finding.asset, SEVERITY_TO_STATUS[finding.severity]]));
  const assets = new Map();
  for (const rack of racks) assets.set(rack.rackId, rack.hasReading ? worstStatus(rack.status, alarmByAsset.get(rack.id)) : 'none');
  for (const block of batteryBlocks) assets.set(`B${block.blockNo}`, worstStatus(block.status, alarmByAsset.get(block.id)));
  for (const genset of gensets) assets.set(genset.id, worstStatus(genset.status, alarmByAsset.get(genset.id)));

  const modules = {};
  const moduleOf = { temperature: racks.map((rack) => rack.rackId), battery: batteryBlocks.map((block) => `B${block.blockNo}`), genset: gensets.map((genset) => genset.id) };
  for (const [module, keys] of Object.entries(moduleOf)) {
    const status = groupStatus(assets, keys);
    if (status) modules[module] = status;
  }
  return { assets, modules };
}
