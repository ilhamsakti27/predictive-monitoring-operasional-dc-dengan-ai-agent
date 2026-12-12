// Runs n8n Code-node sources (n8n/code/*.js) outside n8n, with the same `$input` interface.
const fs = require('node:fs');
const path = require('node:path');

const CODE_DIR = path.join(__dirname, '..', 'n8n', 'code');

/** Runs one Code node with a single input item and returns the `json` of every output item. */
function runCodeNode(file, inputJson) {
  const source = fs.readFileSync(path.join(CODE_DIR, file), 'utf8');
  const output = new Function('$input', '$getWorkflowStaticData', source)({ first: () => ({ json: inputJson }) }, () => ({}));
  return [].concat(output).map((item) => item.json);
}

const KNOWLEDGE_DIR = path.join(__dirname, '..', 'n8n', 'knowledge');

/**
 * Runs a per-item Code node ($json, $env, $(node)) with its knowledge files inlined, as n8n/bootstrap/build.js does on import.
 * `nodes` maps node names to the json that `$('<name>').item.json` returns.
 */
function runItemNode(file, json, { env = {}, nodes = {} } = {}) {
  const source = fs.readFileSync(path.join(CODE_DIR, file), 'utf8')
    .replace(/\/\* @json:([\w.-]+) \*\/ \[\]/g, (_, name) => fs.readFileSync(path.join(KNOWLEDGE_DIR, name), 'utf8').trim());
  const nodeOutput = (name) => ({ item: { json: nodes[name] } });
  return new Function('$json', '$env', '$', source)(json, env, nodeOutput).json;
}

/** Findings of the rule engine for a payload (items without a finding are dropped). */
const detect = (payload) => runCodeNode('detect-anomalies.js', { payload }).filter((item) => item.has_finding);

// Same layout as the seed in db/schema.sql: [hall, floor, racks per row], rows A and B.
const LAYOUT = [['H1', 'L2', 8], ['H2', 'L3', 10], ['H3', 'L3', 6], ['H4', 'L5', 6], ['H5', 'L5', 10], ['H6', 'L6', 10], ['H7', 'L6', 8], ['H8', 'L6', 10]];
const RACK_INVENTORY = LAYOUT.flatMap(([hall, floor, count]) => ['A', 'B'].flatMap((row) => Array.from({ length: count }, (_, index) => {
  const rackId = `${hall}-${row}-${String(index + 1).padStart(2, '0')}`;
  return { rack_id: rackId, sensor_id: `T-${rackId}`, site: 'SRP', floor, hall, row_label: row, position: index + 1 };
})));

/**
 * One rack sensor holding a constant temperature and humidity for 6 hours (10-minute samples).
 * Humidity alternates +0 / +0.01 % so the flatline sensor check stays quiet without crossing any limit downwards.
 */
function steadyRackSeries(temperatureC, humidityPct) {
  const samples = 36;
  return {
    source: 'test',
    rack_series: [{
      sensor_id: 'T-H3-A-05', rack_id: 'H3-A-05', site: 'SRP', floor: 'L3', hall: 'H3', row: 'A',
      start: '2026-12-08 00:00', interval_minutes: 10,
      temperature_c: Array(samples).fill(temperatureC),
      humidity_pct: Array.from({ length: samples }, (_, index) => +(humidityPct + (index % 2) * 0.01).toFixed(2)),
    }],
  };
}

/** Six quarterly reports for one battery string; `block` overrides the values of block 1 in the latest quarter. */
function batteryReports({ resistanceHistory = [3.0, 3.0, 3.01, 3.02, 3.02, 3.03], voltage = 13.6, temperatureC = 25 } = {}) {
  const quarters = ['Q3-2025', 'Q4-2025', 'Q1-2026', 'Q2-2026', 'Q3-2026', 'Q4-2026'];
  return {
    source: 'test',
    battery_reports: quarters.flatMap((quarter, quarterNo) => Array.from({ length: 6 }, (_, blockIndex) => {
      const isTestBlock = blockIndex === 0;
      const isLatest = quarterNo === quarters.length - 1;
      return {
        quarter, ups_id: 'UPS-03', string_no: 1, block_no: blockIndex + 1,
        voltage_v: isTestBlock && isLatest ? voltage : 13.6,
        internal_resistance_mohm: isTestBlock ? resistanceHistory[quarterNo] : 3.0 + (blockIndex % 3) * 0.01,
        room_temperature_c: isLatest ? temperatureC : 25,
        onsite_note: '',
      };
    })),
  };
}

/** Severity of the given rule ids in the findings ('NONE' when no such rule fired); the worst one wins. */
function severityOf(findings, ruleIds) {
  const order = ['NONE', 'CHECK', 'WATCH', 'WARNING', 'CRITICAL', 'EMERGENCY'];
  return findings.flatMap((finding) => finding.rules).filter((rule) => ruleIds.includes(rule.id))
    .map((rule) => rule.severity).reduce((worst, severity) => (order.indexOf(severity) > order.indexOf(worst) ? severity : worst), 'NONE');
}

module.exports = { runCodeNode, runItemNode, detect, RACK_INVENTORY, steadyRackSeries, batteryReports, severityOf };
