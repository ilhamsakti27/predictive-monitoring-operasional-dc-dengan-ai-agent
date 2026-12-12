// Prediction page (n8n/code/analyze-assets.js): trend, interval and backtest; battery replacement plan; PAC performance;
// lifecycle. Also the simulation's gradual degradation that feeds it. Run: node --test "tests/*.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const { runCodeNode, runItemNode, RACK_INVENTORY } = require('./helpers');

const NOW = '2026-12-10T03:00:00Z';
const day = (offset) => new Date(Date.parse('2026-12-10T00:00:00Z') + offset * 864e5).toISOString().slice(0, 10);
/** Daily rows of one rack: `max(dayIndex)` gives the daily maximum; 144 samples a day. */
const rackDays = (rackId, hall, max, days = 14) => Array.from({ length: days }, (_, index) => ({
  rack_id: rackId, hall, day: day(index - days), max_t: max(index), avg_t: max(index) - 0.5, n: 144,
}));
const hallDays = (hall, max, days = 14) => Array.from({ length: days }, (_, index) => ({ hall, day: day(index - days), p95_max: max(index), avg_t: max(index) - 0.5, n: 1440 }));
const analyze = (data) => runItemNode('analyze-assets.js', { data: { generated_at: NOW, rack_daily: [], hall_daily: [], hall_now: [], run: { battery_reports: [], genset_tests: [] }, ...data } });
const wobble = (index) => [0.03, -0.02, 0.01, -0.03, 0.02][index % 5];

test('a rising inlet trend gives a crossing date with a 95 % interval and a backtest error', () => {
  const rising = (index) => 23.5 + 0.1 * index + wobble(index);          // 24.8 °C now, 27 °C in about 22 days
  const result = analyze({ rack_daily: rackDays('H3-B-06', 'H3', rising), hall_daily: hallDays('H3', rising) });
  const hall = result.predictions.find((item) => item.id === 'temperature:H3');
  assert.equal(hall.significant, true);
  assert.ok(hall.trend_p < 0.05);
  assert.ok(hall.days > 15 && hall.days < 30, `days ${hall.days}`);
  assert.ok(hall.days_earliest <= hall.days && hall.days <= hall.days_latest);
  assert.equal(hall.status, 'warning');                                 // within 30 days
  assert.ok(hall.backtest_mae < 0.1);
  assert.equal(hall.first_rack.rack_id, 'H3-B-06');
});

test('no prediction without a significant trend; a reading already at the limit is "breached"', () => {
  const flat = (index) => 23 + wobble(index);
  const stable = analyze({ hall_daily: hallDays('H1', flat) }).predictions.find((item) => item.asset === 'H1');
  assert.equal(stable.significant, false);
  assert.equal(stable.days, null);
  assert.equal(stable.status, 'stable');
  const hot = analyze({ hall_daily: hallDays('H2', (index) => 25 + 0.2 * index) }).predictions.find((item) => item.asset === 'H2');
  assert.equal(hot.status, 'breached');                                 // 27.6 °C on the last day
});

test('partial days (less than half the samples) are left out of the trend', () => {
  const rows = hallDays('H4', (index) => 23 + 0.05 * index + wobble(index));
  rows[0].n = 100; rows[0].p95_max = 30;                                // a partial first day with a misleading value
  const hall = analyze({ hall_daily: rows }).predictions.find((item) => item.asset === 'H4');
  assert.equal(hall.points, 13);
});

const batteryReports = (resistances) => ['Q3-2025', 'Q4-2025', 'Q1-2026', 'Q2-2026', 'Q3-2026', 'Q4-2026'].flatMap((quarter, index) =>
  Object.entries(resistances).map(([block, values]) => ({ quarter, ups_id: 'UPS-03', string_no: 1, block_no: Number(block), internal_resistance_mohm: values[index], voltage_v: 13.6 })));

test('battery RUL: time to +50 % of the block baseline; the plan groups blocks to save mobilisation', () => {
  const result = analyze({ run: { battery_reports: batteryReports({
    1: [3.0, 3.0, 3.01, 3.01, 3.02, 3.02],                              // healthy
    2: [3.0, 3.1, 3.2, 3.32, 3.42, 3.55],                               // ageing: +50 % in ~2.5 years
    3: [3.0, 3.05, 3.3, 3.7, 3.85, 4.1],                                // fast: +50 % in under a year
    4: [3.0, 3.02, 3.4, 3.6, 3.9, 4.6],                                 // already past +50 %
  }), genset_tests: [] } });
  const block = (number) => result.predictions.find((item) => item.asset === `UPS-03-S1-B${number}`);
  assert.equal(block(4).status, 'breached');
  assert.ok(block(3).days > 0 && block(3).days < 400, `B3 ${block(3).days}`);
  assert.ok(block(2).days > block(3).days);
  assert.notEqual(block(1).status, 'critical');

  const plan = result.battery_plan;
  const [optimal, perBlock, allNow] = plan.options;
  assert.deepEqual(plan.options.map((option) => option.key), ['optimal', 'per_block', 'all_now']);
  assert.ok(optimal.total_idr <= perBlock.total_idr && optimal.total_idr <= allNow.total_idr);
  assert.equal(plan.saving_vs_per_block_idr, perBlock.total_idr - optimal.total_idr);
  assert.ok(optimal.visits.every((visit) => visit.blocks.length <= plan.max_blocks_per_visit));
  // The breached block cannot be replaced before the parts arrive: the visit is at the lead time and flagged late.
  const first = optimal.visits[0];
  assert.ok(first.blocks.includes('UPS-03-S1-B4'));
  assert.equal(first.day, plan.lead_time_days);
  assert.equal(first.late, true);
  // Every due block is replaced before its deadline (or as soon as possible), never later.
  for (const visit of optimal.visits) for (const asset of visit.blocks) {
    const due = plan.blocks.find((item) => item.asset === asset);
    assert.ok(visit.day <= Math.max(plan.lead_time_days, due.deadline_days) + 1e-9);
  }
});

test('generator: a falling loaded voltage and starter battery are predicted against 207 V and 25.2 V', () => {
  const tests = Array.from({ length: 12 }, (_, index) => {
    const voltage = index < 8 ? 230 : 230 - (index - 7) * 4;           // 226, 222, 218, 214 V in the last four tests
    return { test_date: `2026-${String(index + 1).padStart(2, '0')}-05`, genset_id: 'GEN-02', voltage_l1n: voltage, voltage_l2n: voltage, voltage_l3n: voltage, starter_voltage_v: 27.1 - index * 0.1 };
  });
  const result = analyze({ run: { battery_reports: [], genset_tests: tests } });
  const voltage = result.predictions.find((item) => item.id === 'genset:GEN-02:loaded_voltage');
  const starter = result.predictions.find((item) => item.id === 'genset:GEN-02:starter_voltage');
  assert.equal(voltage.significant, true);
  assert.ok(voltage.slope_per_day < 0);
  assert.equal(starter.significant, true);
  assert.ok(starter.days != null);
});

test('PAC performance: inlet above setpoint, a rising trend and an overdue PM are reported with the PAC to check', () => {
  const result = analyze({
    hall_daily: hallDays('H3', (index) => 23.5 + 0.1 * index + wobble(index)),
    hall_now: [{ hall: 'H3', racks: 12, avg_t: 25.2, p95_t: 25.9, max_t: 26.1, min_rack_avg: 24.6, max_rack_avg: 25.6 },
               { hall: 'H5', racks: 20, avg_t: 22.8, p95_t: 23.3, max_t: 23.4, min_rack_avg: 22.5, max_rack_avg: 23.1 }],
  });
  const h3 = result.pac.find((item) => item.hall === 'H3');
  assert.equal(h3.setpoint_c, 23);                                       // PAC-DX-100 supply setpoint (asset register)
  assert.equal(h3.deviation_c, 2.2);
  assert.equal(h3.status, 'attention');
  assert.deepEqual(h3.reasons.map((reason) => reason.code).sort(), ['deviation', 'pm_overdue', 'trend']);
  assert.equal(h3.reasons.find((reason) => reason.code === 'pm_overdue').asset, 'PAC-H3-02');
  const h5 = result.pac.find((item) => item.hall === 'H5');
  assert.equal(h5.status, 'good');
  assert.equal(result.pac[0].hall, 'H3');                                // worst first
});

test('lifecycle: age against design life with the 70 % plan and 90 % replace dates (SOP-AST-01)', () => {
  const { lifecycle } = analyze({});
  const block = lifecycle.find((item) => item.asset === 'UPS-03-S1-B1');  // commissioned 2019-11, 10-year life
  assert.equal(block.status, 'plan');
  assert.ok(block.life_used_pct >= 70 && block.life_used_pct < 90);
  assert.equal(block.replace_by.slice(0, 4), '2028');
  assert.ok(lifecycle.every((item, index) => index === 0 || lifecycle[index - 1].life_used_pct >= item.life_used_pct));
});

test('simulation: 14 days of data, hall H3 degrades slowly and no rule fires on it', () => {
  const payload = runCodeNode('generate-simulation-data.js', { body: { scenario: { temperature: 'normal', humidity: 'normal', battery: 'normal', genset: 'normal' } }, racks: RACK_INVENTORY })[0];
  assert.equal(payload.rack_series[0].temperature_c.length, 14 * 24 * 6);
  assert.equal(payload.scenario.degradation, 'on');
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const h3 = payload.rack_series.filter((series) => series.hall === 'H3');
  const h1 = payload.rack_series.filter((series) => series.hall === 'H1');
  const rise = (series) => mean(series.map((item) => mean(item.temperature_c.slice(-144)) - mean(item.temperature_c.slice(0, 144))));
  assert.ok(rise(h3) > 1 && rise(h3) < 1.8, `H3 rise ${rise(h3)}`);       // 0.08-0.11 °C/day over 13 days
  assert.ok(Math.abs(rise(h1)) < 0.2);
  const findings = runCodeNode('detect-anomalies.js', { payload: { ...payload, run_id: 't' } }).filter((item) => item.has_finding && item.asset.startsWith('T-H3'));
  assert.deepEqual(findings, []);
  const off = runCodeNode('generate-simulation-data.js', { body: { scenario: { degradation: 'off' } }, racks: RACK_INVENTORY })[0];
  assert.equal(off.scenario.degradation, 'off');
});

test('simulation: racks with a recent alarm are not chosen for a new fault (their readings are evidence)', () => {
  const busy = RACK_INVENTORY.slice(0, RACK_INVENTORY.length - 3).map((rack) => rack.sensor_id);
  for (let run = 0; run < 5; run++) {
    const payload = runCodeNode('generate-simulation-data.js', { body: { scenario: { temperature: 'warning', humidity: 'warning' } }, racks: RACK_INVENTORY, busy_sensors: busy })[0];
    const { temperature_rack: hot, humidity_rack: humid } = payload.scenario.faulty_assets;
    assert.ok(!busy.includes(`T-${hot}`) && !busy.includes(`T-${humid}`));
  }
});
