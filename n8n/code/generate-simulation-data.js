// ===== Simulation data generator (DUMMY data, not from equipment or the BMS) =====
// Input (from "Load rack inventory"): { body: { scenario: { temperature, humidity, battery, genset } }, racks: [...] },
// each level 'normal' | 'warning' | 'critical'. Without a scenario (e.g. the manual trigger) the DEMO scenario is used.
// Output: 14 days of readings for every rack in the inventory (as compact series, one per sensor),
// 6 quarters of battery reports, 12 monthly generator load tests.
// Gradual degradation (scenario.degradation 'on', default): the cooling of hall H3 slowly loses capacity, +0.08-0.11 °C
// per day over the 14 days (PAC-H3-02 has an overdue PM in the asset register), and two battery blocks age faster than
// the rest. The hall trips no rule yet: the prediction page has to find it (time to the 27 °C limit); the ageing blocks
// are at most WATCH and set up the battery replacement plan (RUL per block).
// Fault levels are tuned to the SOP UMRO v2 rule library (§5) in detect-anomalies.js:
//   temperature warning: inlet 26.5-26.9 °C (C1 pre-alarm, WARNING)   critical: inlet climbs to 28.3 °C (C1 alarm >= 27 °C, CRITICAL)
//   humidity    warning: RH 62-64 %, dew point > 15 °C (H1 alarm, WARNING)   critical: RH above 80 % (H1 CRITICAL)
//   battery     warning: IR +28 % from baseline (U1 WARNING)           critical: IR +52 % and 12.92 V (U1, U2 CRITICAL)
//   genset      warning: voltage deviation > 2.5 %, low starter battery and cetane (G-W2, G-W4, G-W5)
//               critical: voltage < 207 V and 49.3 Hz (G-R1, G-R2)
const LEVELS = ['normal', 'warning', 'critical'];
const DEMO_SCENARIO = { temperature: 'warning', humidity: 'warning', battery: 'critical', genset: 'warning' };

const { body: requestBody, racks: rackInventory, busy_sensors: busySensors = [] } = $input.first().json;
if (!Array.isArray(rackInventory) || !rackInventory.length) throw new Error('Rack inventory is empty: the racks table is seeded by db/schema.sql (db-migrate).');
const scenario = requestBody && requestBody.scenario
  ? Object.fromEntries(Object.keys(DEMO_SCENARIO).map((key) => [key, LEVELS.includes(requestBody.scenario[key]) ? requestBody.scenario[key] : 'normal']))
  : { ...DEMO_SCENARIO };
scenario.degradation = requestBody?.scenario?.degradation === 'off' ? 'off' : 'on';
const DEGRADING_HALL = 'H3';

const pickRandom = (items) => items[Math.floor(Math.random() * items.length)];
const noise = (amplitude) => (Math.random() * 2 - 1) * amplitude;
const round = (value, decimals = 1) => +value.toFixed(decimals);

// The faulty assets are picked at random from the whole site; the temperature and humidity racks differ.
// Racks whose sensor raised an alarm in the last 24 hours are skipped: their readings are evidence of that alarm
// and are not overwritten ("Save run"), so a new fault there would not show.
const freeRacks = rackInventory.filter((rack) => !busySensors.includes(rack.sensor_id));
const candidateRacks = freeRacks.length >= 2 ? freeRacks : rackInventory;
const hotRackId = pickRandom(candidateRacks).rack_id;
// The humidity fault sets the relative humidity; in the warming hall the same RH means a higher dew point (a more
// severe fault than the scenario asks for), so with degradation on that rack is picked outside the degrading hall.
const humidCandidates = candidateRacks.filter((rack) => rack.rack_id !== hotRackId && (scenario.degradation !== 'on' || rack.hall !== DEGRADING_HALL));
const humidRackId = pickRandom(humidCandidates.length ? humidCandidates : candidateRacks.filter((rack) => rack.rack_id !== hotRackId)).rack_id;
const faultyBatteryBlock = 1 + Math.floor(Math.random() * 6);
const faultyGensetId = pickRandom(['GEN-01', 'GEN-02']);

// Wall-clock time in WIB (UTC+7), rounded down to 10 minutes.
const WIB_OFFSET_MS = 7 * 3600e3;
const SAMPLE_INTERVAL_MS = 10 * 60e3;
const latestSampleTime = Math.floor((Date.now() + WIB_OFFSET_MS) / SAMPLE_INTERVAL_MS) * SAMPLE_INTERVAL_MS;
const formatWallClock = (time) => new Date(time).toISOString().slice(0, 19).replace('T', ' ');

// ---------- 1. Rack temperature & humidity: every rack, every 10 minutes for 14 days
const SAMPLE_COUNT = 14 * 24 * 6;
const SAMPLES_PER_DAY = 24 * 6;
// Cooling degradation of one hall: °C per day, per row (row B is nearer PAC-H3-02). Values tuned so the hall stays
// below the 26 °C watch level today and the trend reaches 27 °C in about two weeks (DEGRADING_HALL, above).
const DEGRADATION_C_PER_DAY = { A: 0.08, B: 0.11 };
const FAULT_WINDOW = 36;   // last 6 hours carry the fault pattern
const RAMP_WINDOW = 36;    // the 6 hours before that ease from normal into the fault

// Each rack gets a small fixed offset (0-0.75 °C, 0-2 %) so racks differ without tripping the neighbour rule (1.5 °C).
function normalTemperature(time, sampleIndex, rackIndex) {
  const hourOfDay = new Date(time).getUTCHours() + new Date(time).getUTCMinutes() / 60;
  const dailyCycle = 0.35 * Math.sin((2 * Math.PI * (hourOfDay - 9)) / 24); // warmest mid-afternoon
  return 22.4 + (rackIndex % 6) * 0.15 + dailyCycle + Math.sin(sampleIndex / 5 + rackIndex) * 0.15;
}
function normalHumidity(time, sampleIndex, rackIndex) {
  const hourOfDay = new Date(time).getUTCHours();
  return 49 + (rackIndex % 5) * 0.5 - 1.2 * Math.sin((2 * Math.PI * (hourOfDay - 9)) / 24) + Math.cos(sampleIndex / 7 + rackIndex) * 1.5;
}
// `step` counts samples inside the fault window (0 = 6 hours ago, 35 = now).
// Both curves climb gradually (a real fault has a trend, not a jump), so the pre-alarm fires before the limit.
function faultTemperature(step, level) {
  if (level === 'warning') return step < 12 ? 24.2 + step * 0.2 : Math.min(26.85, 26.5 + (step - 12) * 0.02); // pre-alarm 26.5-26.9 °C
  return step < 20 ? 23.5 + step * 0.15 : 26.5 + (step - 20) * 0.12; // passes 26.5 (pre-alarm), reaches 28.3 °C (alarm)
}
function faultHumidity(step, level) {
  if (level === 'warning') return 61.5 + Math.min(2, step * 0.08);
  return step < 20 ? 52 + step * 0.6 : 64 + (step - 20) * 1.3;   // reaches 83 %
}

// Air that warms up keeps its moisture: the dew point stays, so relative humidity drops (Magnus formula).
const MAGNUS_A = 17.62, MAGNUS_B = 243.12;
const dewPointC = (temperatureC, humidityPct) => {
  const gamma = Math.log(humidityPct / 100) + (MAGNUS_A * temperatureC) / (MAGNUS_B + temperatureC);
  return (MAGNUS_B * gamma) / (MAGNUS_A - gamma);
};
const humidityAtDewPoint = (temperatureC, dewPoint) =>
  100 * Math.exp((MAGNUS_A * dewPoint) / (MAGNUS_B + dewPoint) - (MAGNUS_A * temperatureC) / (MAGNUS_B + temperatureC));
/** Normal value, easing into the fault curve over RAMP_WINDOW and following it during FAULT_WINDOW. */
function withFault(normalValue, sampleIndex, level, faultCurve) {
  if (level === 'normal') return normalValue;
  const faultStart = SAMPLE_COUNT - FAULT_WINDOW;
  if (sampleIndex >= faultStart) return faultCurve(sampleIndex - faultStart, level);
  const rampStart = faultStart - RAMP_WINDOW;
  if (sampleIndex < rampStart) return normalValue;
  const progress = (sampleIndex - rampStart) / RAMP_WINDOW;
  return normalValue + (faultCurve(0, level) - normalValue) * progress;
}

// One series per sensor: start time, interval and two value arrays (index i = start + i x interval).
// Far smaller than one object per reading (136 racks x 1008 samples); "Save run" expands it in SQL.
const firstSampleTime = latestSampleTime - (SAMPLE_COUNT - 1) * SAMPLE_INTERVAL_MS;
const rackSeries = rackInventory.map((rack, rackIndex) => {
  const temperatures = [];
  const humidities = [];
  for (let sampleIndex = 0; sampleIndex < SAMPLE_COUNT; sampleIndex++) {
    const time = firstSampleTime + sampleIndex * SAMPLE_INTERVAL_MS;
    const drift = scenario.degradation === 'on' && rack.hall === DEGRADING_HALL ? (DEGRADATION_C_PER_DAY[rack.row_label] ?? 0.14) * (sampleIndex / SAMPLES_PER_DAY) : 0;
    const normalTemperatureC = normalTemperature(time, sampleIndex, rackIndex) + drift;
    const normalHumidityPct = normalHumidity(time, sampleIndex, rackIndex);
    const temperature = withFault(normalTemperatureC, sampleIndex, rack.rack_id === hotRackId ? scenario.temperature : 'normal', faultTemperature);
    const humidity = rack.rack_id === humidRackId
      ? withFault(normalHumidityPct, sampleIndex, scenario.humidity, faultHumidity)
      : humidityAtDewPoint(temperature, dewPointC(normalTemperatureC, normalHumidityPct));
    temperatures.push(round(temperature + noise(0.05), 2));
    humidities.push(round(humidity + noise(0.1)));
  }
  return {
    sensor_id: rack.sensor_id, rack_id: rack.rack_id, site: rack.site, floor: rack.floor, hall: rack.hall, row: rack.row_label,
    start: formatWallClock(firstSampleTime), interval_minutes: SAMPLE_INTERVAL_MS / 60e3, temperature_c: temperatures, humidity_pct: humidities,
  };
});

// ---------- 2. UPS-03 battery string 1: 6 blocks, last 6 quarters
const FAULTY_RESISTANCE_MOHM = {
  warning: [3.0, 3.02, 3.15, 3.4, 3.7, 3.85],   // +28 % vs baseline 3.01
  critical: [3.0, 3.05, 3.3, 3.7, 4.1, 4.6],    // +52 % vs baseline 3.025
};
// Ageing per quarter (fraction of the baseline). In a battery scenario other than normal, with degradation on, blocks
// 2 and 5 age faster than the rest (an old string): they reach the WATCH level (B-W3 / U1 +15 %) and give the
// replacement plan something to group. In the normal scenario the string stays healthy.
const AGEING_PER_QUARTER = { 2: 0.036, 5: 0.03 };
const ageingBlocks = scenario.degradation === 'on' && scenario.battery !== 'normal'
  ? Object.keys(AGEING_PER_QUARTER).map(Number).filter((blockNo) => blockNo !== faultyBatteryBlock) : [];
const latestDate = new Date(latestSampleTime);
const currentQuarter = latestDate.getUTCFullYear() * 4 + Math.floor(latestDate.getUTCMonth() / 3);
const quarters = Array.from({ length: 6 }, (_, index) => {
  const quarter = currentQuarter - 5 + index;
  return `Q${(quarter % 4) + 1}-${Math.floor(quarter / 4)}`;
});
const batteryReports = [];
quarters.forEach((quarter, quarterIndex) => {
  for (let blockNo = 1; blockNo <= 6; blockNo++) {
    const isFaulty = blockNo === faultyBatteryBlock && scenario.battery !== 'normal';
    const baseline = 3.0 + ((blockNo * 7) % 5) * 0.03;
    const ageing = ageingBlocks.includes(blockNo) ? AGEING_PER_QUARTER[blockNo] : 0;
    const resistance = isFaulty ? FAULTY_RESISTANCE_MOHM[scenario.battery][quarterIndex] : baseline * (1 + ageing * Math.max(0, quarterIndex - 0.5)) + quarterIndex * 0.008;
    const isLatestQuarter = quarterIndex === quarters.length - 1;
    const voltage = isFaulty && scenario.battery === 'critical' && isLatestQuarter ? 12.92 : 13.55 + ((blockNo * 3) % 4) * 0.03;
    batteryReports.push({
      quarter, ups_id: 'UPS-03', string_no: 1, block_no: blockNo,
      voltage_v: round(voltage, 2), internal_resistance_mohm: round(resistance, 3), room_temperature_c: 25.5, onsite_note: '',
    });
  }
});

// ---------- 3. Generators GEN-01 and GEN-02 (N+1): last 12 monthly load tests
const TEST_COUNT = 12;
const FAULTY_VOLTAGES_V = { warning: [228, 226, 224, 222], critical: [227, 222, 216, 203] };
const gensetTests = [];
for (let testIndex = 0; testIndex < TEST_COUNT; testIndex++) {
  const testDate = new Date(latestSampleTime);
  testDate.setUTCMonth(testDate.getUTCMonth() - (TEST_COUNT - 1 - testIndex));
  const recentIndex = testIndex - (TEST_COUNT - 4); // 0..3 for the last four tests, where faults develop
  const isLatestTest = testIndex === TEST_COUNT - 1;
  for (const gensetId of ['GEN-01', 'GEN-02']) {
    const level = gensetId === faultyGensetId ? scenario.genset : 'normal';
    const isDegrading = level !== 'normal' && recentIndex >= 0;
    const voltage = isDegrading ? FAULTY_VOLTAGES_V[level][recentIndex] : 230.1;
    gensetTests.push({
      test_date: testDate.toISOString().slice(0, 10), genset_id: gensetId, test_type: 'load', load_pct: 60,
      voltage_l1n: round(voltage + noise(0.3)), voltage_l2n: round(voltage - 0.4 + noise(0.3)), voltage_l3n: round(voltage + 0.3 + noise(0.3)),
      frequency_hz: level === 'critical' && isLatestTest ? 49.3 : 50.0,
      starter_voltage_v: isDegrading ? round(26.2 - recentIndex * 0.5, 2) : 27.1,
      fuel_cetane: level !== 'normal' && isLatestTest ? 39.5 : 47,
    });
  }
}

return [{ json: {
  source: 'simulation',
  scenario: { ...scenario, faulty_assets: { temperature_rack: hotRackId, humidity_rack: humidRackId, battery_block: faultyBatteryBlock, genset: faultyGensetId, degrading_hall: scenario.degradation === 'on' ? DEGRADING_HALL : null, ageing_blocks: ageingBlocks } },
  rack_series: rackSeries,
  battery_reports: batteryReports,
  genset_tests: gensetTests,
} }];
