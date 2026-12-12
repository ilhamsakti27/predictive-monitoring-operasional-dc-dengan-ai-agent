// Read-only tools of the EWS agent. Every tool only reads: SQL runs as role ews_agent, which can SELECT from the views in
// schema "agent" and nothing else (db/agent.sql); knowledge comes from the repository files. No tool writes, sends a
// message or touches equipment (SOP-AI-01).
// Each SQL statement starts with a /* tag */ comment, so tests can answer it with a fake database.

const SEVERITY_RANK = { SENSOR_CHECK: 0, WATCH: 1, WARNING: 2, CRITICAL: 3, EMERGENCY: 4 };
const ANALYTICS_CACHE_MS = 60_000;
const HOUR_MS = 3_600_000;

// ---------- small helpers
const round = (value, digits = 2) => (value == null || !Number.isFinite(Number(value)) ? null : Math.round(Number(value) * 10 ** digits) / 10 ** digits);
const num = (value) => (value == null || value === '' ? NaN : Number(value));
const median = (values) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
/** Site time (WIB) as "YYYY-MM-DD HH:MM". */
const wib = (value) => (value ? new Date(new Date(value).getTime() + 7 * HOUR_MS).toISOString().slice(0, 16).replace('T', ' ') : null);
const quarterIndex = (quarter) => {
  const text = String(quarter || '');
  const match = text.match(/Q([1-4])\D*(\d{4})/i) || text.match(/(\d{4})\D*Q([1-4])/i);
  if (!match) return null;
  return /^Q/i.test(match[0]) ? Number(match[2]) * 4 + Number(match[1]) : Number(match[1]) * 4 + Number(match[2]);
};
const clampInt = (value, min, max, fallback) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

/**
 * What kind of asset an id names, in the formats the rule engine uses:
 * rack sensor T-H3-A-05 (or rack H3-A-05), battery block UPS-03-S1-B1, UPS UPS-03, generator GEN-01, data hall H3.
 */
function assetKind(asset) {
  const value = String(asset || '').trim().toUpperCase();
  if (/^T-H\d+-[A-Z]-\d+$/.test(value)) return { module: 'temperature', sensor: value, hall: value.split('-')[1] };
  if (/^H\d+-[A-Z]-\d+$/.test(value)) return { module: 'temperature', sensor: `T-${value}`, hall: value.split('-')[0] };
  if (/^H\d+$/.test(value)) return { module: 'hall', hall: value };
  const block = value.match(/^(UPS-[A-Z0-9]+)-S(\d+)-B(\d+)$/);
  if (block) return { module: 'battery', tag: value, ups: block[1], string: Number(block[2]), block: Number(block[3]) };
  if (/^UPS-[A-Z0-9]+$/.test(value)) return { module: 'ups', ups: value };
  if (/^GEN/.test(value)) return { module: 'genset', genset: value };
  return null;
}

/** Battery replacement plan of analyze-assets.js without the per-visit detail of the rejected options. */
const planSummary = (plan) => (plan ? {
  blocks_due: plan.blocks, lead_time_days: plan.lead_time_days, max_blocks_per_visit: plan.max_blocks_per_visit, price_source: plan.price_source,
  recommended: plan.recommended ? (plan.options || []).find((option) => option.key === plan.recommended) || null : null,
  options: (plan.options || []).map(({ key, total_idr: totalIdr, visit_count: visitCount, block_count: blockCount, late }) => ({ key, total_idr: totalIdr, visit_count: visitCount, block_count: blockCount, late })),
  saving_vs_per_block_idr: plan.saving_vs_per_block_idr, first_order_by: plan.first_order_by,
} : null);

/** Plain text of a document (playbook cards and matrices are stored as sections), as in build-claude-request.js. */
const documentText = (document) => document.content
  || (document.sections || []).map((section) => (section.steps
    ? `${section.title}: ${section.steps.map((step, index) => `${index + 1}. ${step}`).join(' ')}`
    : `${section.title}: ${section.text}`)).join('\n');

// ---------- tool definitions (strict: every property required, no extra properties)
const stringParam = (description) => ({ type: 'string', description });
const ASSET_PARAM = stringParam('Asset id as in the finding: rack sensor (T-H3-A-05, or rack H3-A-05), battery block (UPS-03-S1-B1) or generator (GEN-01).');
const tool = (name, description, properties) => ({
  name, description, strict: true,
  input_schema: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties },
});

const TOOL_DEFINITIONS = {
  get_sensor_history: tool('get_sensor_history',
    'History of one asset. Rack sensor: summary and hourly averages of inlet temperature and humidity over the last N hours, the largest jump between two samples and the longest run of identical values (both hint at a sensor fault). Battery block: internal resistance, voltage and temperature per quarter. Generator: the monthly load tests.',
    { asset: ASSET_PARAM, hours: { type: 'integer', description: 'Hours of rack-sensor history, 1 to 72 (24 is a good start). Ignored for batteries and generators.' } }),
  get_zone_neighbors: tool('get_zone_neighbors',
    'Compares the asset with its neighbours. Rack sensor: the other racks of the same data hall over the last 6 hours (same row first, nearest first), with the hall median and a pattern: "isolated" (only this rack is high, suspect a sensor or local airflow) or "zone_wide" (the zone is warm, suspect cooling). Battery block: the other blocks of the same string in the latest quarter. Generator: the other generators.',
    { asset: ASSET_PARAM }),
  get_asset_profile: tool('get_asset_profile',
    'Asset record (SOP-AST-01) of the equipment behind an alarm: model, age against design life, preventive maintenance status, warranty, unit price, lead time and spare. Rack sensors return the cooling units (PAC) of the hall and the sensor.',
    { asset: ASSET_PARAM }),
  run_forecast: tool('run_forecast',
    'Statistical forecast for the asset (no AI): Theil-Sen trend with a 95 % interval, Mann-Kendall significance and a backtest, the days until the limit is reached, plus the battery replacement plan, asset lifecycle and the cooling (PAC) performance of the hall. Same numbers as the "Prediksi" page.',
    { asset: ASSET_PARAM }),
  check_redundancy: tool('check_redundancy',
    'Redundancy of the system around the asset (poka-yoke: never isolate equipment while its zone has lost redundancy): design (N+1), the peer units, their open alarms and maintenance status, and an assessment: intact, attention or at_risk.',
    { asset: ASSET_PARAM }),
  find_similar_cases: tool('find_similar_cases',
    'Earlier alarms of the same asset or the same playbook in the last 180 days: severity, whether the team acknowledged it, the technician review of the AI advice (correct or incorrect) and the root cause from the RCA when one was written.',
    { asset: ASSET_PARAM, playbook_code: stringParam('Playbook code of the alarm, e.g. C1 or U1. Use "-" when there is none (generators).') }),
  search_sop: tool('search_sop',
    'Reads the SOP UMRO v2 library: playbook cards (PB-C1 ... PB-U5), SOPs (SOP-SEV-01, SOP-DATA-01, SOP-AI-01, SOP-AST-01, SOP-GEN-01), EOPs, standards, datasheets and the price catalogue KAT-HRG-01. Give one or more document ids (e.g. "PB-U1, SOP-SEV-01") to get their full text, or keywords to search.',
    { query: stringParam('Document ids separated by commas, or keywords.') }),
  list_findings: tool('list_findings',
    'Alarms of the last N hours, most severe first: severity, asset, location, problem, whether the team acknowledged it, the highest escalation level reached and the technician review.',
    { hours: { type: 'integer', description: 'Look-back window in hours, 1 to 720.' }, min_severity: { type: 'string', enum: ['SENSOR_CHECK', 'WATCH', 'WARNING', 'CRITICAL', 'EMERGENCY'], description: 'Lowest severity to include.' } }),
  get_risk_overview: tool('get_risk_overview',
    'Site-wide risk overview from the statistical forecasts: assets closest to their limit, the battery replacement plan, assets near the end of their design life and data halls whose cooling performance needs attention.',
    {}),
};
const INVESTIGATOR_TOOLS = ['get_sensor_history', 'get_zone_neighbors', 'get_asset_profile', 'run_forecast', 'check_redundancy', 'find_similar_cases', 'search_sop'];
const COPILOT_TOOLS = [...INVESTIGATOR_TOOLS, 'list_findings', 'get_risk_overview'];

// ---------- shared reads (memoised per toolbox, i.e. per investigation or chat turn)
let analyticsCache = { at: 0, value: null };

function createToolbox({ db, knowledge, now = () => new Date() }) {
  const memo = new Map();
  const once = (key, load) => {
    if (!memo.has(key)) memo.set(key, load().catch((error) => { memo.delete(key); throw error; }));
    return memo.get(key);
  };

  /** Battery reports of the last 20 runs, one per (block, quarter): the newest upload wins. */
  const batteryReports = () => once('battery', async () => {
    const rows = await db.query(`/* battery_reports */
      SELECT runs.created_at, report
      FROM (SELECT created_at, battery_reports FROM runs WHERE jsonb_array_length(battery_reports) > 0 ORDER BY created_at DESC LIMIT 20) AS runs,
           jsonb_array_elements(runs.battery_reports) AS report
      ORDER BY runs.created_at`);
    const latest = new Map();
    for (const { report } of rows) {
      const tag = `${String(report.ups_id).toUpperCase()}-S${report.string_no || 1}-B${report.block_no}`;
      latest.set(`${tag}|${report.quarter}`, { tag, ...report });
    }
    return [...latest.values()].filter((report) => quarterIndex(report.quarter) != null);
  });

  /** Generator load tests of the last 20 runs, one per (generator, test date). */
  const gensetTests = () => once('genset', async () => {
    const rows = await db.query(`/* genset_tests */
      SELECT runs.created_at, test
      FROM (SELECT created_at, genset_tests FROM runs WHERE jsonb_array_length(genset_tests) > 0 ORDER BY created_at DESC LIMIT 20) AS runs,
           jsonb_array_elements(runs.genset_tests) AS test
      ORDER BY runs.created_at`);
    const latest = new Map();
    for (const { test } of rows) latest.set(`${String(test.genset_id).toUpperCase()}|${test.test_date}`, test);
    return [...latest.values()].sort((a, b) => String(a.test_date).localeCompare(String(b.test_date)));
  });

  /** Alarms of the last `days` days (for peers and repeats). */
  const recentFindings = (days) => once(`findings:${days}`, () => db.query(`/* recent_findings */
      SELECT id, created_at, module, asset, location, severity, analysis->>'problem_name' AS problem_name
      FROM findings WHERE created_at > now() - make_interval(days => $1) ORDER BY created_at DESC LIMIT 500`, [days]));

  /** Output of analyze-assets.js on the same data as the "Prediksi" page; cached for a minute across requests. */
  const analytics = () => once('analytics', async () => {
    if (analyticsCache.value && Date.now() - analyticsCache.at < ANALYTICS_CACHE_MS) return analyticsCache.value;
    const [row] = await db.query(`/* analytics */\n${knowledge.analyticsQuery}`);
    const value = knowledge.analyze(row || { data: {} });
    analyticsCache = { at: Date.now(), value };
    return value;
  });

  const profileOf = (kind) => knowledge.attachAssetContext({
    module: kind.module, asset: kind.module === 'battery' ? kind.tag : kind.module === 'genset' ? kind.genset : kind.sensor,
    location: '', severity: 'WARNING', playbooks: [], detected_at: now().toISOString(), rules: [],
  }).asset_profile.items;

  const requireKind = (asset, allowed = ['temperature', 'battery', 'genset']) => {
    const kind = assetKind(asset);
    if (!kind || !allowed.includes(kind.module)) {
      throw new Error(`Unknown asset "${asset}". Use a rack sensor (T-H3-A-05), a battery block (UPS-03-S1-B1) or a generator (GEN-01).`);
    }
    return kind;
  };

  // ---------- 1. history
  async function rackHistory(kind, hours) {
    const rows = await db.query(`/* sensor_history */
      WITH last AS (SELECT max(recorded_at) AS at FROM rack_readings WHERE sensor_id = $1)
      SELECT recorded_at, temperature_c::float AS t, humidity_pct::float AS rh
      FROM rack_readings, last
      WHERE sensor_id = $1 AND recorded_at > last.at - make_interval(hours => $2)
      ORDER BY recorded_at`, [kind.sensor, hours]);
    const points = rows.map((row) => ({ at: new Date(row.recorded_at), t: num(row.t), rh: num(row.rh) })).filter((point) => Number.isFinite(point.t));
    if (!points.length) return { asset: kind.sensor, module: 'temperature', found: false, note: 'No readings for this sensor.' };
    const temps = points.map((point) => point.t);
    const humidity = points.map((point) => point.rh).filter(Number.isFinite);
    const hoursFromStart = points.map((point) => (point.at - points[0].at) / HOUR_MS);
    const meanX = hoursFromStart.reduce((sum, x) => sum + x, 0) / points.length;
    const meanY = temps.reduce((sum, y) => sum + y, 0) / points.length;
    const denominator = hoursFromStart.reduce((sum, x) => sum + (x - meanX) ** 2, 0);
    const slope = denominator > 0 ? hoursFromStart.reduce((sum, x, index) => sum + (x - meanX) * (temps[index] - meanY), 0) / denominator : 0;
    let largestStep = null;
    let flat = { samples: 1, value: temps[0], end: points[0].at };
    let run = 1;
    for (let index = 1; index < points.length; index++) {
      const change = temps[index] - temps[index - 1];
      if (!largestStep || Math.abs(change) > Math.abs(largestStep.change)) {
        largestStep = { change, at: points[index].at, minutes: (points[index].at - points[index - 1].at) / 60000 };
      }
      run = temps[index] === temps[index - 1] ? run + 1 : 1;
      if (run > flat.samples) flat = { samples: run, value: temps[index], end: points[index].at };
    }
    const intervals = points.slice(1).map((point, index) => (point.at - points[index].at) / 60000);
    const intervalMinutes = median(intervals) || null;
    const hourly = new Map();
    for (const point of points) {
      const key = wib(new Date(Math.floor(point.at.getTime() / HOUR_MS) * HOUR_MS)).slice(0, 13);
      if (!hourly.has(key)) hourly.set(key, []);
      hourly.get(key).push(point);
    }
    return {
      asset: kind.sensor, module: 'temperature', found: true, time_zone: 'WIB',
      samples: points.length, from: wib(points[0].at), to: wib(points[points.length - 1].at), interval_minutes: intervalMinutes,
      temperature_c: { last: round(temps[temps.length - 1], 1), min: round(Math.min(...temps), 1), max: round(Math.max(...temps), 1), mean: round(meanY, 2) },
      humidity_pct: humidity.length ? { last: round(humidity[humidity.length - 1], 1), min: round(Math.min(...humidity), 1), max: round(Math.max(...humidity), 1) } : null,
      trend_c_per_hour: round(slope, 3),
      largest_step: largestStep && { change_c: round(largestStep.change, 2), at: wib(largestStep.at), minutes_between_samples: round(largestStep.minutes, 0) },
      longest_flat_run: { samples: flat.samples, minutes: intervalMinutes ? round((flat.samples - 1) * intervalMinutes, 0) : null, value_c: round(flat.value, 2), ended: wib(flat.end) },
      hourly: [...hourly.entries()].slice(-72).map(([hour, group]) => ({
        hour: `${hour}:00`,
        avg_c: round(group.reduce((sum, point) => sum + point.t, 0) / group.length, 2),
        max_c: round(Math.max(...group.map((point) => point.t)), 2),
        avg_rh: round(median(group.map((point) => point.rh)), 1),
      })),
    };
  }

  /** History of one battery block with its baseline (median of the first two quarters, as the rule engine). */
  const blockHistory = (reports, tag) => {
    const history = reports.filter((report) => report.tag === tag).sort((a, b) => quarterIndex(a.quarter) - quarterIndex(b.quarter));
    const resistances = history.map((report) => num(report.internal_resistance_mohm));
    const baseline = median(resistances.slice(0, 2));
    const latest = history[history.length - 1];
    return {
      history, baseline,
      increase_pct: latest && baseline ? round((num(latest.internal_resistance_mohm) / baseline - 1) * 100, 1) : null,
    };
  };

  async function batteryHistory(kind) {
    const reports = await batteryReports();
    const { history, baseline, increase_pct: increasePct } = blockHistory(reports, kind.tag);
    if (!history.length) return { asset: kind.tag, module: 'battery', found: false, note: 'No service reports for this block.' };
    return {
      asset: kind.tag, module: 'battery', found: true, baseline_internal_resistance_mohm: round(baseline, 3), increase_pct_latest: increasePct,
      quarters: history.map((report) => ({
        quarter: report.quarter,
        internal_resistance_mohm: round(report.internal_resistance_mohm, 3),
        voltage_v: round(report.voltage_v, 3),
        room_temperature_c: round(report.room_temperature_c, 1),
        onsite_note: report.onsite_note || '',
      })),
    };
  }

  const gensetRow = (test) => ({
    test_date: test.test_date, test_type: test.test_type || (num(test.load_pct) > 5 ? 'load' : 'no_load'), load_pct: round(test.load_pct, 0),
    phase_voltages_v: [test.voltage_l1n, test.voltage_l2n, test.voltage_l3n].map((value) => round(value, 1)),
    frequency_hz: round(test.frequency_hz, 2), starter_voltage_v: round(test.starter_voltage_v, 2), fuel_cetane: round(test.fuel_cetane, 0),
  });

  async function gensetHistory(kind) {
    const tests = (await gensetTests()).filter((test) => String(test.genset_id).toUpperCase() === kind.genset);
    if (!tests.length) return { asset: kind.genset, module: 'genset', found: false, note: 'No load tests for this generator.' };
    return { asset: kind.genset, module: 'genset', found: true, tests: tests.slice(-12).map(gensetRow) };
  }

  // ---------- 2. neighbours
  async function rackNeighbors(kind) {
    const rows = await db.query(`/* zone_neighbors */
      WITH me AS (SELECT hall, row_label, position FROM racks WHERE sensor_id = $1),
      last AS (SELECT max(recorded_at) AS at FROM rack_readings),
      recent AS (
        SELECT readings.sensor_id, avg(readings.temperature_c)::float AS avg_t, max(readings.temperature_c)::float AS max_t,
               (array_agg(readings.temperature_c ORDER BY readings.recorded_at DESC))[1]::float AS last_t,
               (array_agg(readings.humidity_pct ORDER BY readings.recorded_at DESC))[1]::float AS last_rh
        FROM rack_readings readings, last
        WHERE readings.recorded_at > last.at - interval '6 hours'
        GROUP BY readings.sensor_id),
      alarms AS (
        SELECT asset, count(*)::int AS n FROM findings
        WHERE module = 'temperature' AND created_at > now() - interval '24 hours' GROUP BY asset)
      SELECT racks.rack_id, racks.sensor_id, racks.row_label, racks.position, racks.sensor_id = $1 AS is_self,
             recent.avg_t, recent.max_t, recent.last_t, recent.last_rh, COALESCE(alarms.n, 0) AS alarms_24h
      FROM racks JOIN me ON racks.hall = me.hall
      LEFT JOIN recent ON recent.sensor_id = racks.sensor_id
      LEFT JOIN alarms ON alarms.asset = racks.sensor_id
      ORDER BY (racks.row_label = me.row_label) DESC, abs(racks.position - me.position), racks.rack_id`, [kind.sensor]);
    const self = rows.find((row) => row.is_self);
    if (!self) return { asset: kind.sensor, module: 'temperature', found: false, note: 'Sensor not in the rack inventory.' };
    const others = rows.filter((row) => !row.is_self && Number.isFinite(num(row.last_t)));
    const hallMedian = median(others.map((row) => num(row.last_t)));
    const selfLast = num(self.last_t);
    const difference = Number.isFinite(selfLast) && hallMedian != null ? selfLast - hallMedian : null;
    const near = others.filter((row) => row.row_label === self.row_label && Math.abs(row.position - self.position) <= 2);
    const warmOthers = others.filter((row) => num(row.last_t) >= 26.5 || (Number.isFinite(selfLast) && num(row.last_t) >= selfLast - 1));
    let pattern = 'mixed';
    if (difference != null && difference >= 2 && warmOthers.length <= 1) pattern = 'isolated';
    else if (others.length && warmOthers.length >= Math.ceil(others.length / 2)) pattern = 'zone_wide';
    else if (difference != null && Math.abs(difference) < 1) pattern = 'normal_spread';
    const describe = (row) => ({
      rack_id: row.rack_id, row: row.row_label, position: row.position,
      last_c: round(row.last_t, 1), avg_6h_c: round(row.avg_t, 1), max_6h_c: round(row.max_t, 1), last_rh: round(row.last_rh, 1), alarms_24h: Number(row.alarms_24h),
    });
    return {
      asset: kind.sensor, module: 'temperature', found: true, hall: kind.hall, window: 'last 6 hours',
      self: describe(self), hall_median_last_c: round(hallMedian, 1), self_minus_median_c: round(difference, 1),
      racks_compared: others.length, racks_at_or_above_26_5_c: others.filter((row) => num(row.last_t) >= 26.5).length,
      racks_with_alarm_24h: others.filter((row) => Number(row.alarms_24h) > 0).length,
      adjacent_racks: near.map(describe), nearest_racks: others.slice(0, 8).map(describe),
      pattern,
      pattern_meaning: {
        isolated: 'Only this rack is high: suspect the sensor (check with a calibrated instrument) or local airflow (blanking panel, tile, cable).',
        zone_wide: 'Most racks of the hall are warm too: suspect cooling capacity or a PAC problem.',
        normal_spread: 'This rack is close to the hall median.',
        mixed: 'Neither isolated nor zone-wide.',
      }[pattern],
    };
  }

  async function batteryNeighbors(kind) {
    const reports = await batteryReports();
    const stringTags = [...new Set(reports.filter((report) => report.tag.startsWith(`${kind.ups}-S${kind.string}-`)).map((report) => report.tag))];
    if (!stringTags.includes(kind.tag)) return { asset: kind.tag, module: 'battery', found: false, note: 'No service reports for this string.' };
    const blocks = stringTags.map((tag) => {
      const { history, increase_pct: increasePct } = blockHistory(reports, tag);
      const latest = history[history.length - 1];
      return { asset: tag, quarter: latest.quarter, internal_resistance_mohm: round(latest.internal_resistance_mohm, 3), voltage_v: round(latest.voltage_v, 3), increase_pct: increasePct };
    }).sort((a, b) => a.asset.localeCompare(b.asset, 'en', { numeric: true }));
    const self = blocks.find((block) => block.asset === kind.tag);
    const others = blocks.filter((block) => block.asset !== kind.tag);
    const stringMedian = median(others.map((block) => num(block.internal_resistance_mohm)));
    return {
      asset: kind.tag, module: 'battery', found: true, string: `${kind.ups} string ${kind.string}`,
      self, string_median_internal_resistance_mohm: round(stringMedian, 3),
      self_vs_string_median_pct: self && stringMedian ? round((self.internal_resistance_mohm / stringMedian - 1) * 100, 1) : null,
      other_blocks_increase_25_pct_or_more: others.filter((block) => block.increase_pct >= 25).map((block) => block.asset),
      blocks,
    };
  }

  async function gensetNeighbors(kind) {
    const tests = await gensetTests();
    const ids = [...new Set(tests.map((test) => String(test.genset_id).toUpperCase()))].sort();
    return {
      asset: kind.genset, module: 'genset', found: ids.includes(kind.genset),
      generators: ids.map((id) => {
        const latest = tests.filter((test) => String(test.genset_id).toUpperCase() === id).pop();
        return { asset: id, is_self: id === kind.genset, latest_test: latest ? gensetRow(latest) : null };
      }),
    };
  }

  // ---------- 3. asset record
  const trimProfile = (item) => ({
    role: item.role, tag: item.tag, name: item.name, category: item.category, manufacturer: item.manufacturer, model: item.model,
    criticality: item.criticality, redundancy: item.redundancy, lifecycle: item.lifecycle, maintenance: item.maintenance && {
      plan: item.maintenance.plan, last: item.maintenance.last, next: item.maintenance.next, overdue: item.maintenance.overdue,
    },
    warranty: item.warranty, unit_price_idr: item.unit_price_idr, lead_time: item.lead_time, spare: item.spare, data_status: item.data_status,
  });

  // ---------- 4. forecast
  async function forecast(kind) {
    const result = await analytics();
    const trim = ({ series, fit, racks, ...prediction }) => prediction;
    const base = { asset: kind.tag || kind.genset || kind.sensor || kind.hall, generated_at: result.generated_at, latest_reading: result.latest_reading, method: result.method };
    if (kind.module === 'temperature' || kind.module === 'hall') {
      const hallPrediction = (result.predictions || []).find((item) => item.module === 'temperature' && item.asset === kind.hall);
      const rackId = kind.sensor ? kind.sensor.replace(/^T-/, '') : null;
      const rackPrediction = hallPrediction?.racks?.find((rack) => rack.rack_id === rackId) || null;
      const units = (knowledge.assets.assets || []).filter((asset) => (asset.serves || []).includes(kind.hall)).map((asset) => asset.tag);
      return {
        ...base, module: 'temperature', hall: kind.hall, limit_c: result.limits?.temperature?.alarmC,
        hall_prediction: hallPrediction ? trim(hallPrediction) : null, rack_prediction: rackPrediction,
        pac_performance: (result.pac || []).find((item) => item.hall === kind.hall) || null,
        cooling_lifecycle: (result.lifecycle || []).filter((item) => units.includes(item.asset)),
        note: hallPrediction ? undefined : 'No prediction: fewer than 7 full days of data or no significant trend (Mann-Kendall p >= 0.05).',
      };
    }
    if (kind.module === 'battery') {
      const prediction = (result.predictions || []).find((item) => item.module === 'battery' && item.asset === kind.tag);
      const plan = result.battery_plan;
      return {
        ...base, module: 'battery', prediction: prediction ? trim(prediction) : null,
        battery_plan: planSummary(plan),
        lifecycle: (result.lifecycle || []).filter((item) => [kind.tag, kind.ups].includes(item.asset)),
        note: prediction ? undefined : 'No prediction: fewer than 4 quarterly reports or no significant trend.',
      };
    }
    const predictions = (result.predictions || []).filter((item) => item.module === 'genset' && String(item.asset).toUpperCase() === kind.genset).map(trim);
    return {
      ...base, module: 'genset', predictions,
      lifecycle: (result.lifecycle || []).filter((item) => String(item.asset).toUpperCase() === kind.genset),
      note: predictions.length ? undefined : 'No prediction: fewer than 4 load tests.',
    };
  }

  // ---------- 5. redundancy
  async function redundancy(kind) {
    const items = profileOf(kind);
    const findings30 = await recentFindings(30);
    const sinceHours = (finding, hours) => now() - new Date(finding.created_at) <= hours * HOUR_MS;
    const atLeast = (finding, severity) => SEVERITY_RANK[finding.severity] >= SEVERITY_RANK[severity];
    const reasons = [];
    if (kind.module === 'temperature') {
      const units = items.filter((item) => item.role === 'cooling');
      const hallAlarms = new Set(findings30.filter((finding) => finding.module === 'temperature' && sinceHours(finding, 24) && atLeast(finding, 'WARNING')
        && assetKind(finding.asset)?.hall === kind.hall && finding.asset !== kind.sensor).map((finding) => finding.asset));
      const overdue = units.filter((item) => item.maintenance?.overdue);
      if (units.length < 2) reasons.push(`Only ${units.length} cooling unit(s) registered for ${kind.hall}: no N+1.`);
      if (hallAlarms.size >= 2) reasons.push(`${hallAlarms.size} other racks in ${kind.hall} had a WARNING or worse in the last 24 hours.`);
      overdue.forEach((item) => reasons.push(`${item.tag}: preventive maintenance overdue since ${item.maintenance.next}.`));
      const assessment = units.length < 2 || hallAlarms.size >= 3 ? 'at_risk' : (overdue.length || hallAlarms.size >= 1 ? 'attention' : 'intact');
      return {
        asset: kind.sensor, module: 'temperature', design: units[0]?.redundancy || 'unknown',
        units: units.map((item) => ({ tag: item.tag, model: [item.manufacturer, item.model].filter(Boolean).join(' '), pm_overdue: Boolean(item.maintenance?.overdue), next_pm: item.maintenance?.next || null })),
        other_racks_with_alarm_24h: [...hallAlarms], assessment, reasons,
        note: 'PAC internal points (supply/return air, compressor) are not connected yet; the assessment uses the asset register and rack alarms.',
      };
    }
    if (kind.module === 'battery') {
      const ups = items.find((item) => item.role === 'ups');
      const reports = await batteryReports();
      const stringTags = [...new Set(reports.filter((report) => report.tag.startsWith(`${kind.ups}-S${kind.string}-`)).map((report) => report.tag))];
      const weakPeers = stringTags.filter((tag) => tag !== kind.tag && blockHistory(reports, tag).increase_pct >= 25);
      const upsAlarms = findings30.filter((finding) => finding.module === 'battery' && finding.asset !== kind.tag && String(finding.asset).toUpperCase().startsWith(`${kind.ups}-`) && atLeast(finding, 'WARNING'));
      if (weakPeers.length) reasons.push(`Other blocks of the string with IR +25 % or more: ${weakPeers.join(', ')}. Blocks are in series: one weak block weakens the whole string.`);
      if (upsAlarms.length) reasons.push(`${upsAlarms.length} other battery alarm(s) on ${kind.ups} in the last 30 days.`);
      return {
        asset: kind.tag, module: 'battery', design: ups?.redundancy || 'unknown', series_string: items.find((item) => item.role === 'battery_block')?.redundancy || null,
        weak_blocks_in_string: weakPeers, other_alarms_30d: upsAlarms.map((finding) => ({ asset: finding.asset, severity: finding.severity, at: wib(finding.created_at) })),
        assessment: weakPeers.length >= 2 ? 'at_risk' : (weakPeers.length || upsAlarms.length ? 'attention' : 'intact'), reasons,
      };
    }
    const backups = items.filter((item) => item.role === 'genset_backup');
    const backupAlarms = findings30.filter((finding) => finding.module === 'genset' && backups.some((item) => item.tag === String(finding.asset).toUpperCase()));
    const severeBackup = backupAlarms.filter((finding) => atLeast(finding, 'CRITICAL'));
    if (!backups.length) reasons.push('No backup generator registered: no N+1.');
    backupAlarms.forEach((finding) => reasons.push(`Backup ${finding.asset}: ${finding.severity} on ${wib(finding.created_at)} (${finding.problem_name || 'alarm'}).`));
    return {
      asset: kind.genset, module: 'genset', design: items.find((item) => item.role === 'genset')?.redundancy || 'unknown',
      backups: backups.map((item) => ({ tag: item.tag, pm_overdue: Boolean(item.maintenance?.overdue), next_pm: item.maintenance?.next || null })),
      backup_alarms_30d: backupAlarms.map((finding) => ({ asset: finding.asset, severity: finding.severity, at: wib(finding.created_at) })),
      assessment: !backups.length || severeBackup.length ? 'at_risk' : (backupAlarms.length || backups.some((item) => item.maintenance?.overdue) ? 'attention' : 'intact'),
      reasons,
    };
  }

  // ---------- 6. similar cases
  async function similarCases(kind, playbookCode) {
    const asset = kind.tag || kind.genset || kind.sensor;
    const code = String(playbookCode || '-').trim().toUpperCase();
    const rows = await db.query(`/* similar_cases */
      SELECT findings.id, findings.created_at, findings.asset, findings.location, findings.severity,
             findings.analysis->>'problem_name' AS problem_name, findings.analysis->>'playbook_code' AS playbook_code,
             findings.review_verdict, findings.review_note, findings.analysis_source,
             EXISTS (SELECT 1 FROM finding_events WHERE finding_events.finding_id = findings.id AND finding_events.event = 'ack') AS acknowledged,
             rca_reports.category AS rca_category, rca_reports.root_cause AS rca_root_cause, rca_reports.status AS rca_status,
             findings.asset = $1 AS same_asset
      FROM findings LEFT JOIN rca_reports ON rca_reports.finding_id = findings.id
      WHERE findings.created_at > now() - interval '180 days'
        AND (findings.asset = $1 OR (findings.module = $2 AND $3 <> '-' AND findings.analysis->>'playbook_code' = $3))
      ORDER BY (findings.asset = $1) DESC, (rca_reports.finding_id IS NOT NULL) DESC, findings.created_at DESC
      LIMIT 12`, [asset, kind.module, code]);
    const sameAsset = rows.filter((row) => row.same_asset);
    const reviewed = rows.filter((row) => row.review_verdict);
    const categories = rows.filter((row) => row.rca_category).reduce((counts, row) => ({ ...counts, [row.rca_category]: (counts[row.rca_category] || 0) + 1 }), {});
    return {
      asset, playbook_code: code, window: 'last 180 days (max 12 shown)',
      same_asset_count: sameAsset.length, same_playbook_count: rows.length - sameAsset.length,
      reviews: { correct: reviewed.filter((row) => row.review_verdict === 'correct').length, incorrect: reviewed.filter((row) => row.review_verdict === 'incorrect').length },
      rca_categories: categories,
      cases: rows.map((row) => ({
        finding_id: Number(row.id), at: wib(row.created_at), asset: row.asset, severity: row.severity, problem: row.problem_name, playbook: row.playbook_code,
        acknowledged: row.acknowledged, review: row.review_verdict || null, review_note: row.review_note || undefined,
        rca: row.rca_root_cause ? { category: row.rca_category, root_cause: row.rca_root_cause, status: row.rca_status } : undefined,
      })),
    };
  }

  // ---------- 7. SOP library
  function searchSop(query) {
    const documents = knowledge.documents;
    const text = String(query || '').trim();
    const ids = text.split(/[\s,;]+/).map((part) => part.toUpperCase()).filter((part) => documents.some((document) => document.id === part));
    const full = (document) => {
      const body = documentText(document);
      return { id: document.id, type: document.type, title: document.title, status: document.status, text: body.length > 6000 ? `${body.slice(0, 6000)} [...]` : body };
    };
    if (ids.length) return { query: text, documents: [...new Set(ids)].slice(0, 4).map((id) => full(documents.find((document) => document.id === id))) };
    const terms = text.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter((term) => term.length >= 3);
    const scored = documents.map((document) => {
      const title = document.title.toLowerCase();
      const body = documentText(document).toLowerCase();
      const score = terms.reduce((sum, term) => sum + (title.includes(term) ? 3 : 0) + (body.split(term).length - 1), 0);
      return { document, score };
    }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
    return {
      query: text,
      results: scored.map(({ document }) => ({ ...full(document), text: documentText(document).slice(0, 1500) })),
      catalogue: scored.length ? undefined : documents.map((document) => `${document.id}: ${document.title}`),
    };
  }

  // ---------- 8-9. copilot overviews
  async function listFindings(hours, minSeverity) {
    const rows = await db.query(`/* list_findings */
      SELECT findings.id, findings.created_at, findings.module, findings.asset, findings.location, findings.severity,
             findings.analysis->>'problem_name' AS problem_name, findings.analysis_source, findings.review_verdict,
             EXISTS (SELECT 1 FROM finding_events WHERE finding_events.finding_id = findings.id AND finding_events.event = 'ack') AS acknowledged,
             (SELECT max(level) FROM finding_events WHERE finding_events.finding_id = findings.id AND finding_events.event = 'escalate') AS escalation_level
      FROM findings WHERE findings.created_at > now() - make_interval(hours => $1)
      ORDER BY findings.created_at DESC LIMIT 200`, [hours]);
    const minimum = SEVERITY_RANK[minSeverity] ?? 0;
    const kept = rows.filter((row) => (SEVERITY_RANK[row.severity] ?? 0) >= minimum)
      .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || new Date(b.created_at) - new Date(a.created_at));
    return {
      hours, min_severity: minSeverity, total: kept.length,
      by_severity: kept.reduce((counts, row) => ({ ...counts, [row.severity]: (counts[row.severity] || 0) + 1 }), {}),
      unacknowledged: kept.filter((row) => !row.acknowledged).length,
      findings: kept.slice(0, 30).map((row) => ({
        finding_id: Number(row.id), at: wib(row.created_at), severity: row.severity, module: row.module, asset: row.asset, location: row.location,
        problem: row.problem_name, acknowledged: row.acknowledged, escalation_level: row.escalation_level ?? null, review: row.review_verdict || null,
      })),
    };
  }

  async function riskOverview() {
    const result = await analytics();
    const trim = ({ series, fit, racks, ...prediction }) => prediction;
    return {
      generated_at: result.generated_at, latest_reading: result.latest_reading, summary: result.summary,
      closest_to_limit: (result.predictions || []).filter((item) => item.status !== 'stable').slice(0, 10).map(trim),
      battery_plan: planSummary(result.battery_plan),
      lifecycle_attention: (result.lifecycle || []).filter((item) => item.status !== 'ok').slice(0, 8),
      cooling_attention: (result.pac || []).filter((item) => item.status !== 'good'),
    };
  }

  // ---------- dispatch
  const executors = {
    get_sensor_history: async ({ asset, hours }) => {
      const kind = requireKind(asset);
      if (kind.module === 'temperature') return rackHistory(kind, clampInt(hours, 1, 72, 24));
      return kind.module === 'battery' ? batteryHistory(kind) : gensetHistory(kind);
    },
    get_zone_neighbors: async ({ asset }) => {
      const kind = requireKind(asset);
      if (kind.module === 'temperature') return rackNeighbors(kind);
      return kind.module === 'battery' ? batteryNeighbors(kind) : gensetNeighbors(kind);
    },
    get_asset_profile: async ({ asset }) => {
      const kind = requireKind(asset);
      return { asset: String(asset).toUpperCase(), items: profileOf(kind).map(trimProfile), source: 'assets.json (SOP-AST-01)' };
    },
    run_forecast: async ({ asset }) => forecast(requireKind(asset, ['temperature', 'hall', 'battery', 'genset'])),
    check_redundancy: async ({ asset }) => redundancy(requireKind(asset)),
    find_similar_cases: async ({ asset, playbook_code: playbookCode }) => similarCases(requireKind(asset), playbookCode),
    search_sop: async ({ query }) => searchSop(query),
    list_findings: async ({ hours, min_severity: minSeverity }) => listFindings(clampInt(hours, 1, 720, 24), minSeverity),
    get_risk_overview: async () => riskOverview(),
  };

  return {
    definitions: (names) => names.map((name) => TOOL_DEFINITIONS[name]),
    /** Runs one tool; unknown tools and bad input are reported back to the model as an error result. */
    async execute(name, input) {
      const executor = executors[name];
      if (!executor) throw new Error(`Unknown tool ${name}`);
      return executor(input || {});
    },
  };
}

module.exports = { createToolbox, TOOL_DEFINITIONS, INVESTIGATOR_TOOLS, COPILOT_TOOLS, assetKind, documentText, quarterIndex, wib };
