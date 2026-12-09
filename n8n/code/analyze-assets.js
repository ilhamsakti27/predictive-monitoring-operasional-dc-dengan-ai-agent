// Predictive and prescriptive analytics for the "Prediksi" page (GET /ews/analytics). Input: one row of "Load analytics":
// { data: { generated_at, rack_daily, hall_daily, hall_now, run: { battery_reports, genset_tests } } }.
// Output (numbers and codes only; the dashboard writes the sentences in Indonesian or English):
//   predictions     when each asset is expected to reach its limit, with a confidence interval and a backtest error
//   battery_plan    cheapest replacement schedule for the UPS battery string that still meets every deadline
//   lifecycle       age of every registered asset against its design life (SOP-AST-01)
//   pac             cooling performance per data hall: rack inlet against the PAC supply setpoint (diagnostic)
// Method (no black box, explainable to a technician):
//   trend      Theil-Sen slope (median of pairwise slopes; robust to outliers) with Sen's 95 % confidence interval
//   evidence   Mann-Kendall trend test: a prediction is made only for a significant trend (p < 0.05)
//   accuracy   backtest: fit on the older points, predict the newest ones, report the mean absolute error
//   timing     days until the fitted line reaches the limit; the interval comes from the slope interval
const ASSET_REGISTER = /* @json:assets.json */ [];
const data = $json.data || {};
const now = new Date(data.generated_at || Date.now());
const DAY_MS = 864e5;
const Z_95 = 1.959964;

// ---------- Limits (same values as detect-anomalies.js THRESHOLDS and the menu Standar)
const LIMITS = {
  temperature: { alarmC: 27, preAlarmC: 26.5, horizonDays: 90, minDays: 7 },
  battery: { criticalIncrease: 0.5, warningIncrease: 0.25, horizonDays: 1095, daysPerQuarter: 91.31 },
  genset: { minVoltageV: 207, minStarterV: 25.2, horizonDays: 730, daysPerTest: 30.44 },
};
// Battery replacement (prescriptive). Prices from the asset register / KAT-HRG-01; [L] values are illustrative.
const PLAN = {
  mobilisationIdr: 15000000,   // vendor mobilisation per visit [L] (KAT-HRG-01, as in the ticket cost estimate)
  maxBlocksPerVisit: 4,        // at most 4 blocks per MOP window (asset register, BAT-ESC150-12)
  bufferDays: 14,              // replace at least 2 weeks before the earliest predicted crossing
};
// PAC performance ([L], to be set with the site): rack inlet against the supply setpoint, and the spread between racks.
const PAC = { deviationGoodC: 1.5, deviationPoorC: 3, spreadGoodC: 1.5, spreadPoorC: 3, trendAttentionCPerDay: 0.05 };

// ---------- Statistics
const round = (value, digits = 2) => (value == null || !Number.isFinite(value) ? null : Math.round(value * 10 ** digits) / 10 ** digits);
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
/** Standard normal CDF (Abramowitz-Stegun 26.2.17, error < 7.5e-8). */
function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const density = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
  const tail = density * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - tail : tail;
}
/** Mann-Kendall trend test (two-sided, normal approximation with tie correction). */
function mannKendall(values) {
  const n = values.length;
  let s = 0;
  for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) s += Math.sign(values[j] - values[i]);
  const ties = [...values.reduce((counts, value) => counts.set(value, (counts.get(value) || 0) + 1), new Map()).values()].filter((count) => count > 1);
  const variance = (n * (n - 1) * (2 * n + 5) - ties.reduce((sum, t) => sum + t * (t - 1) * (2 * t + 5), 0)) / 18;
  const z = variance > 0 ? (s > 0 ? (s - 1) : s < 0 ? (s + 1) : 0) / Math.sqrt(variance) : 0;
  return { s, z, p: 2 * (1 - normalCdf(Math.abs(z))) };
}
/** Theil-Sen line with Sen's (1968) 95 % confidence interval of the slope. */
function theilSen(xs, ys) {
  const slopes = [];
  for (let i = 0; i < xs.length - 1; i++) for (let j = i + 1; j < xs.length; j++) if (xs[j] !== xs[i]) slopes.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
  slopes.sort((a, b) => a - b);
  const slope = slopes.length ? median(slopes) : 0;
  const intercept = median(ys.map((y, index) => y - slope * xs[index]));
  const n = xs.length;
  const spread = Z_95 * Math.sqrt((n * (n - 1) * (2 * n + 5)) / 18);
  const lowIndex = Math.max(0, Math.floor((slopes.length - spread) / 2));
  const highIndex = Math.min(slopes.length - 1, Math.ceil((slopes.length + spread) / 2));
  return { slope, intercept, slopeLow: slopes[lowIndex] ?? slope, slopeHigh: slopes[highIndex] ?? slope };
}
/** Fit on all but the last `holdout` points, mean absolute error on the held-out points. */
function backtest(xs, ys, holdout) {
  if (xs.length - holdout < 3) return null;
  const fit = theilSen(xs.slice(0, -holdout), ys.slice(0, -holdout));
  const errors = xs.slice(-holdout).map((x, index) => Math.abs(fit.intercept + fit.slope * x - ys[ys.length - holdout + index]));
  return errors.reduce((sum, error) => sum + error, 0) / errors.length;
}
/**
 * Time (in x units after the last point) until the trend reaches `limit`, rising (direction 1) or falling (-1).
 * Returns { central, earliest, latest } (null = not within reach: no trend in that direction).
 */
function timeToLimit(fit, lastX, limit, direction) {
  const current = fit.intercept + fit.slope * lastX;
  const gap = (limit - current) * direction;
  if (gap <= 0) return { central: 0, earliest: 0, latest: 0, current };
  const reach = (slope) => (slope * direction > 0 ? gap / (slope * direction) : null);
  const steep = direction > 0 ? fit.slopeHigh : fit.slopeLow;
  const shallow = direction > 0 ? fit.slopeLow : fit.slopeHigh;
  return { central: reach(fit.slope), earliest: reach(steep), latest: reach(shallow), current };
}
const addDays = (date, days) => new Date(date.getTime() + days * DAY_MS);
const isoDay = (date) => (date ? date.toISOString().slice(0, 10) : null);
/** Urgency of a predicted crossing: days from today. */
const urgency = (days) => (days == null ? 'stable' : days <= 7 ? 'critical' : days <= 30 ? 'warning' : days <= 90 ? 'watch' : 'later');

/**
 * One prediction from a series. points: [{ x, y, at (Date) }]; x in `unit` steps (day, quarter, test).
 * Returns the trend, the evidence and the expected crossing date of `limit`.
 */
function predictSeries(points, { limit, direction, daysPerUnit, horizonDays, holdout }) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const fit = theilSen(xs, ys);
  const trend = mannKendall(ys);
  const lastX = xs[xs.length - 1];
  const lastAt = points[points.length - 1].at;
  const reach = timeToLimit(fit, lastX, limit, direction);
  const significant = trend.p < 0.05 && Math.sign(fit.slope) === direction;
  const dayOffset = (lastAt - now) / DAY_MS; // the last point may be in the past (quarterly reports)
  const toDays = (units) => (units == null ? null : Math.max(0, units * daysPerUnit + dayOffset));
  // Breached: the latest measurement (or the fitted line) is already at the limit; that is the rule engine's alarm.
  const breached = (ys[ys.length - 1] - limit) * direction >= 0 || reach.central === 0;
  const days = breached ? 0 : significant ? toDays(reach.central) : null;
  const withinHorizon = days != null && days <= horizonDays;
  return {
    current: round(ys[ys.length - 1]), fitted: round(reach.current), limit,
    slope_per_day: round(fit.slope / daysPerUnit, 4), slope_low_per_day: round(fit.slopeLow / daysPerUnit, 4), slope_high_per_day: round(fit.slopeHigh / daysPerUnit, 4),
    trend_p: round(trend.p, 4), significant, points: points.length,
    backtest_mae: round(backtest(xs, ys, holdout), 3),
    breached,
    days: withinHorizon ? round(days, 1) : null,
    days_earliest: breached ? 0 : significant ? round(toDays(reach.earliest), 1) : null,
    days_latest: breached ? 0 : significant ? round(toDays(reach.latest), 1) : null,
    date: withinHorizon ? isoDay(addDays(now, days)) : null,
    // 'later' = a significant trend that reaches the limit after the horizon; 'stable' = no significant trend.
    status: breached ? 'breached' : withinHorizon ? urgency(days) : significant && days != null ? 'later' : 'stable',
    series: points.map((point) => ({ at: point.at.toISOString(), value: round(point.y, 3) })),
    fit: { intercept: round(fit.intercept, 4), slope: round(fit.slope, 5), x0_at: points[0].at.toISOString(), x_unit_days: daysPerUnit, x0: xs[0] },
  };
}

// ---------- 1. Rack inlet temperature: daily maximum per rack (partial days left out), limit 27 °C (C1 alarm)
const wibDay = (day) => new Date(`${String(day).slice(0, 10)}T12:00:00+07:00`);
const rackSeries = new Map();
for (const row of data.rack_daily || []) {
  if (!rackSeries.has(row.rack_id)) rackSeries.set(row.rack_id, { rack_id: row.rack_id, hall: row.hall, rows: [] });
  rackSeries.get(row.rack_id).rows.push(row);
}
const fullDays = (rows) => {
  const typical = median(rows.map((row) => Number(row.n)));
  return rows.filter((row) => Number(row.n) >= typical * 0.5);
};
const temperatureByRack = [...rackSeries.values()].map((rack) => {
  const rows = fullDays(rack.rows);
  if (rows.length < LIMITS.temperature.minDays) return null;
  const points = rows.map((row) => ({ at: wibDay(row.day), y: Number(row.max_t) }));
  points.forEach((point) => { point.x = (point.at - points[0].at) / DAY_MS; });
  return { rack_id: rack.rack_id, hall: rack.hall, ...predictSeries(points, { limit: LIMITS.temperature.alarmC, direction: 1, daysPerUnit: 1, horizonDays: LIMITS.temperature.horizonDays, holdout: 3 }) };
}).filter(Boolean);

const hallSeries = new Map();
for (const row of data.hall_daily || []) {
  if (!hallSeries.has(row.hall)) hallSeries.set(row.hall, []);
  hallSeries.get(row.hall).push(row);
}
const byDays = (a, b) => (a.days ?? Infinity) - (b.days ?? Infinity);
const temperaturePredictions = [...hallSeries.entries()].map(([hall, allRows]) => {
  const rows = fullDays(allRows);
  if (rows.length < LIMITS.temperature.minDays) return null;
  const points = rows.map((row) => ({ at: wibDay(row.day), y: Number(row.p95_max) }));
  points.forEach((point) => { point.x = (point.at - points[0].at) / DAY_MS; });
  const racks = temperatureByRack.filter((rack) => rack.hall === hall);
  const atRisk = racks.filter((rack) => rack.days != null).sort(byDays);
  const prediction = predictSeries(points, { limit: LIMITS.temperature.alarmC, direction: 1, daysPerUnit: 1, horizonDays: LIMITS.temperature.horizonDays, holdout: 3 });
  const preAlarm = timeToLimit(theilSen(points.map((p) => p.x), points.map((p) => p.y)), points[points.length - 1].x, LIMITS.temperature.preAlarmC, 1);
  // The earliest rack decides the urgency of the hall: one hot rack is enough to raise the alarm.
  const first = atRisk[0];
  const rackFirst = first && (prediction.days == null || first.days < prediction.days);
  const days = rackFirst ? first.days : prediction.days;
  return {
    id: `temperature:${hall}`, module: 'temperature', asset: hall, parameter: 'inlet_max', unit: '°C',
    ...prediction,
    days: round(days, 1), date: days != null ? isoDay(addDays(now, days)) : null,
    days_earliest: rackFirst ? first.days_earliest : prediction.days_earliest,
    days_latest: rackFirst ? first.days_latest : prediction.days_latest,
    decided_by: rackFirst ? 'rack' : 'hall',
    status: prediction.breached || first?.breached ? 'breached' : urgency(days),
    pre_alarm_days: prediction.significant && preAlarm.central != null ? round(preAlarm.central, 1) : null,
    rack_count: racks.length, racks_at_risk: atRisk.length,
    first_rack: first ? { rack_id: first.rack_id, days: first.days, days_earliest: first.days_earliest, days_latest: first.days_latest, current: first.current } : null,
    racks: atRisk.slice(0, 8).map(({ series, fit, ...rack }) => rack),
  };
}).filter(Boolean);

// ---------- 2. UPS battery blocks: internal resistance per quarter, limit +50 % of the block baseline (U1)
const quarterEnd = (quarter) => {
  const [, q, year] = String(quarter).match(/Q(\d)-(\d{4})/) || [];
  return q ? new Date(Date.UTC(Number(year), Number(q) * 3, 0, 12)) : null;
};
const batteryReports = (data.run?.battery_reports || []).filter((report) => quarterEnd(report.quarter));
const blocks = new Map();
for (const report of batteryReports) {
  const tag = `${report.ups_id}-S${report.string_no || 1}-B${report.block_no}`;
  if (!blocks.has(tag)) blocks.set(tag, []);
  blocks.get(tag).push(report);
}
const batteryPredictions = [...blocks.entries()].map(([tag, reports]) => {
  const sorted = reports.sort((a, b) => quarterEnd(a.quarter) - quarterEnd(b.quarter)).filter((report) => Number(report.internal_resistance_mohm) > 0);
  if (sorted.length < 4) return null;
  const baseline = median(sorted.slice(0, 2).map((report) => Number(report.internal_resistance_mohm)));
  const points = sorted.map((report, index) => ({ x: index, y: Number(report.internal_resistance_mohm), at: quarterEnd(report.quarter) }));
  const prediction = predictSeries(points, { limit: baseline * (1 + LIMITS.battery.criticalIncrease), direction: 1, daysPerUnit: LIMITS.battery.daysPerQuarter, horizonDays: LIMITS.battery.horizonDays, holdout: 2 });
  return {
    id: `battery:${tag}`, module: 'battery', asset: tag, parameter: 'internal_resistance', unit: 'mΩ',
    baseline: round(baseline, 3), increase_pct: round((points[points.length - 1].y / baseline - 1) * 100, 1), ...prediction, limit: round(prediction.limit, 3),
  };
}).filter(Boolean);

// ---------- 3. Generators: loaded voltage (limit 207 V, -10 %) and starter battery (limit 25,2 V) per monthly test
const gensetTests = data.run?.genset_tests || [];
const gensetPredictions = [...new Set(gensetTests.map((test) => test.genset_id))].flatMap((gensetId) => {
  const tests = gensetTests.filter((test) => test.genset_id === gensetId).sort((a, b) => String(a.test_date).localeCompare(String(b.test_date)));
  if (tests.length < 4) return [];
  const at = (test) => new Date(`${test.test_date}T10:00:00+07:00`);
  const voltage = (test) => (Number(test.voltage_l1n) + Number(test.voltage_l2n) + Number(test.voltage_l3n)) / 3;
  const make = (parameter, unit, value, limit) => ({
    id: `genset:${gensetId}:${parameter}`, module: 'genset', asset: gensetId, parameter, unit,
    ...predictSeries(tests.map((test, index) => ({ x: index, y: value(test), at: at(test) })), { limit, direction: -1, daysPerUnit: LIMITS.genset.daysPerTest, horizonDays: LIMITS.genset.horizonDays, holdout: 3 }),
  });
  return [make('loaded_voltage', 'V', voltage, LIMITS.genset.minVoltageV), make('starter_voltage', 'V', (test) => Number(test.starter_voltage_v), LIMITS.genset.minStarterV)];
});

const STATUS_RANK = { breached: 0, critical: 1, warning: 2, watch: 3, later: 4, stable: 5 };
const predictions = [...temperaturePredictions, ...batteryPredictions, ...gensetPredictions]
  .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || byDays(a, b));

// ---------- 4. Battery replacement plan (prescriptive): optimal grouping of blocks into vendor visits
// Each block must be replaced before its earliest predicted crossing (minus a buffer) and not before the parts arrive
// (lead time). A visit replaces at most 4 blocks (MOP window). Cost of a plan = mobilisation per visit + block price
// + the value of battery life thrown away by replacing a block early (price x days early / design life).
// Blocks sorted by deadline are split into consecutive groups by dynamic programming (exact optimum for this model).
const assetModels = ASSET_REGISTER.models || {};
const batteryModel = assetModels['BAT-ESC150-12'] || {};
const blockPrice = batteryModel.unit_price_idr || 7000000;
const leadTimeDays = parseInt(batteryModel.lead_time, 10) || 45;
const lifeDays = (batteryModel.design_life_years || 10) * 365.25;
const due = batteryPredictions
  .filter((block) => block.breached || (block.days_earliest != null && block.days_earliest <= LIMITS.battery.horizonDays))
  .map((block) => ({
    asset: block.asset,
    deadline_days: block.breached ? 0 : Math.max(0, block.days_earliest - PLAN.bufferDays),
    expected_days: block.breached ? 0 : (block.days ?? block.days_earliest),
    status: block.status,
  }))
  .sort((a, b) => a.deadline_days - b.deadline_days);

/** One vendor visit replacing `group`; by default as late as the earliest deadline allows, or on `fixedDay`. */
function visitFor(group, fixedDay = null) {
  const deadline = Math.min(...group.map((block) => block.deadline_days));
  const day = fixedDay ?? Math.max(leadTimeDays, deadline);
  const wasted = group.reduce((sum, block) => sum + blockPrice * Math.max(0, block.expected_days - day) / lifeDays, 0);
  return {
    day: round(day, 0), date: isoDay(addDays(now, day)), order_by: isoDay(addDays(now, Math.max(0, day - leadTimeDays))),
    blocks: group.map((block) => block.asset), late: deadline < leadTimeDays,
    cost_idr: Math.round(PLAN.mobilisationIdr + blockPrice * group.length + wasted), wasted_life_idr: Math.round(wasted),
  };
}
const summarise = (key, visits) => ({ key, visits, visit_count: visits.length, block_count: visits.reduce((sum, visit) => sum + visit.blocks.length, 0), total_idr: visits.reduce((sum, visit) => sum + visit.cost_idr, 0), late: visits.some((visit) => visit.late) });
function optimalPlan(items) {
  const best = [{ cost: 0, visits: [] }];
  for (let end = 1; end <= items.length; end++) {
    best[end] = null;
    for (let start = Math.max(0, end - PLAN.maxBlocksPerVisit); start < end; start++) {
      const visit = visitFor(items.slice(start, end));
      const cost = best[start].cost + visit.cost_idr;
      if (!best[end] || cost < best[end].cost) best[end] = { cost, visits: [...best[start].visits, visit] };
    }
  }
  return best[items.length].visits;
}
const chunk = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
const options = due.length ? [
  summarise('optimal', optimalPlan(due)),
  summarise('per_block', due.map((block) => visitFor([block]))),
  summarise('all_now', chunk(due, PLAN.maxBlocksPerVisit).map((group) => visitFor(group, leadTimeDays))),
] : [];
const optimal = options[0];
const batteryPlan = {
  horizon_days: LIMITS.battery.horizonDays, lead_time_days: leadTimeDays, buffer_days: PLAN.bufferDays,
  block_price_idr: blockPrice, mobilisation_idr: PLAN.mobilisationIdr, max_blocks_per_visit: PLAN.maxBlocksPerVisit,
  design_life_years: batteryModel.design_life_years || 10, price_source: batteryModel.price_source || 'KAT-HRG-01',
  blocks: due, options,
  recommended: optimal ? 'optimal' : null,
  saving_vs_per_block_idr: optimal ? options[1].total_idr - optimal.total_idr : 0,
  first_order_by: optimal ? optimal.visits[0].order_by : null,
};

// ---------- 5. Lifecycle (SOP-AST-01): age against design life; plan at 70 %, replace at 90 %
const toMonth = (value) => (value ? new Date(`${value.length === 7 ? `${value}-01` : value}T00:00:00Z`) : null);
const lifecycle = (ASSET_REGISTER.assets || []).filter((asset) => asset.tag && assetModels[asset.model]?.design_life_years && asset.commissioned).map((asset) => {
  const model = assetModels[asset.model];
  const commissioned = toMonth(asset.commissioned);
  const lifeMs = model.design_life_years * 365.25 * DAY_MS;
  const usedPct = ((now - commissioned) / lifeMs) * 100;
  const dateAt = (pct) => isoDay(new Date(commissioned.getTime() + lifeMs * pct / 100));
  return {
    asset: asset.tag, model: asset.model, category: model.category, category_en: model.category_en, commissioned: asset.commissioned,
    design_life_years: model.design_life_years, life_used_pct: round(usedPct, 0),
    plan_from: dateAt(70), replace_by: dateAt(90), end_of_life: dateAt(100),
    status: usedPct >= 90 ? 'end' : usedPct >= 70 ? 'plan' : 'ok',
  };
}).sort((a, b) => b.life_used_pct - a.life_used_pct);

// ---------- 6. PAC performance per data hall (diagnostic): rack inlet against the supply setpoint
// With cold-aisle containment the rack inlet follows the PAC supply air, so inlet minus setpoint shows how well the
// hall's PACs hold their setpoint. Internal PAC points (supply/return air, compressor) are not connected yet (T3).
const setpointOf = (model) => {
  const rating = (model?.ratings || []).find((item) => /setpoint/i.test(item.label_en || item.label));
  const value = rating ? parseFloat(String(rating.value).replace(',', '.')) : NaN;
  return Number.isFinite(value) ? value : null;
};
const addMonths = (date, months) => { const result = new Date(date); result.setUTCMonth(result.getUTCMonth() + months); return result; };
const pac = (data.hall_now || []).map((hall) => {
  const units = (ASSET_REGISTER.assets || []).filter((asset) => (asset.serves || []).includes(hall.hall));
  const setpoint = setpointOf(assetModels[units[0]?.model]);
  const unitStatus = units.map((asset) => {
    const interval = assetModels[asset.model]?.maintenance?.interval_months;
    const next = asset.last_pm && interval ? addMonths(toMonth(asset.last_pm), interval) : null;
    return { asset: asset.tag, last_pm: asset.last_pm || null, next_pm: isoDay(next), pm_overdue_days: next && next < now ? Math.floor((now - next) / DAY_MS) : 0 };
  });
  const trend = temperaturePredictions.find((item) => item.asset === hall.hall);
  const hallDaily = fullDays(hallSeries.get(hall.hall) || []);
  const avgFit = hallDaily.length >= LIMITS.temperature.minDays
    ? (() => {
        const points = hallDaily.map((row) => ({ at: wibDay(row.day), y: Number(row.avg_t) }));
        const xs = points.map((point) => (point.at - points[0].at) / DAY_MS);
        return { slope: theilSen(xs, points.map((point) => point.y)).slope, p: mannKendall(points.map((point) => point.y)).p };
      })()
    : null;
  const deviation = setpoint == null ? null : Number(hall.avg_t) - setpoint;
  const spread = Number(hall.max_rack_avg) - Number(hall.min_rack_avg);
  const reasons = [];
  if (deviation != null && deviation > PAC.deviationGoodC) reasons.push({ code: 'deviation', value: round(deviation, 1), level: deviation > PAC.deviationPoorC ? 'poor' : 'attention' });
  if (spread > PAC.spreadGoodC) reasons.push({ code: 'spread', value: round(spread, 1), level: spread > PAC.spreadPoorC ? 'poor' : 'attention' });
  if (avgFit && avgFit.p < 0.05 && avgFit.slope > PAC.trendAttentionCPerDay) reasons.push({ code: 'trend', value: round(avgFit.slope, 2), level: 'attention' });
  for (const unit of unitStatus.filter((item) => item.pm_overdue_days > 0)) reasons.push({ code: 'pm_overdue', asset: unit.asset, value: unit.pm_overdue_days, level: 'attention' });
  return {
    hall: hall.hall, units: unitStatus, setpoint_c: setpoint,
    inlet_avg_c: round(Number(hall.avg_t), 1), inlet_p95_c: round(Number(hall.p95_t), 1), inlet_max_c: round(Number(hall.max_t), 1),
    deviation_c: round(deviation, 1), spread_c: round(spread, 1), rack_count: Number(hall.racks),
    trend_c_per_day: avgFit ? round(avgFit.slope, 3) : null, trend_p: avgFit ? round(avgFit.p, 4) : null,
    days_to_alarm: trend?.days ?? null,
    status: reasons.some((reason) => reason.level === 'poor') ? 'poor' : reasons.length ? 'attention' : 'good',
    reasons,
  };
}).sort((a, b) => ({ poor: 0, attention: 1, good: 2 }[a.status] - { poor: 0, attention: 1, good: 2 }[b.status]) || a.hall.localeCompare(b.hall));

return { json: {
  generated_at: now.toISOString(),
  latest_reading: data.latest_reading || null,
  source: data.run?.source || null,
  method: { trend: 'theil-sen', interval: 'sen-95', test: 'mann-kendall', alpha: 0.05 },
  limits: LIMITS, pac_limits: PAC,
  summary: {
    breached: predictions.filter((item) => item.status === 'breached').length,
    within_7_days: predictions.filter((item) => item.status === 'critical').length,
    within_30_days: predictions.filter((item) => ['critical', 'warning'].includes(item.status)).length,
    within_90_days: predictions.filter((item) => ['critical', 'warning', 'watch'].includes(item.status)).length,
    assets_planned: lifecycle.filter((item) => item.status !== 'ok').length,
    pac_attention: pac.filter((item) => item.status !== 'good').length,
  },
  predictions, battery_plan: batteryPlan, lifecycle, pac,
} };
