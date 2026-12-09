// ===== EWS rule engine (compact port of ews-engine.js v1.0) =====
// Input:  one item { payload: { source, rack_readings: [...] and/or rack_series: [...], battery_reports: [...], genset_tests: [...] } }
// Output: one item per asset with a finding, or a single item { has_finding: false }.
// Thresholds live in THRESHOLDS and follow the rule library of SOP UMRO v2 (§5); each group cites its source.
// Severities follow the SOP matrix (§3): WATCH < WARNING < CRITICAL < EMERGENCY, plus CHECK for sensor faults.
// Each rule names its playbook card (C1-C4, H1-H4, U1-U5). Rule texts are Indonesian because technicians read them.

// Pre-alarm principle (mentor review, 7 Dec 2026): an alarm that fires only when a limit is reached is too late.
// Every limit has a pre-alarm just inside it, so technicians act before the limit, not after.
// Severity follows the impact on the data center, not the parameter alone:
//   UPS battery = high impact (it carries the IT load when mains fail: an alarm is CRITICAL);
//   inlet temperature above the range = high (IT equipment heats); below the range = low (no server risk);
//   humidity = medium (condensation and corrosion develop slowly).
// Each limit cites two references: a standard and the manufacturer or site specification.
const THRESHOLDS = {
  temperature: {
    // C1 inlet temperature. [Standard] ASHRAE TC9.9: recommended 18-27 °C, allowable A1 15-32 °C.
    // [Site] NeutraDC: lower limit 17 °C, upper 27 °C, early warning at 26 °C (visit 23 Nov). [Manufacturer] A1/A2 servers: allowable up to 32/35 °C.
    // The 17 °C lower limit sits inside ASHRAE allowable A1 (15 °C); overcooling has no server risk, so its impact is low.
    preAlarmHighC: 26.5,  // WARNING   pre-alarm: approaching the 27 °C limit, notify the shift
    alarmHighC: 27,       // CRITICAL  alarm: recommended limit reached (>= 27 °C)
    emergencyHighC: 32,   // EMERGENCY above allowable A1: IT equipment at risk
    preAlarmLowC: 17.5,   // WATCH     pre-alarm: approaching the 17 °C limit (low impact)
    alarmLowC: 17,        // WARNING   alarm: below the site lower limit (overcooling)
    emergencyRiseC: 5, riseWindowMinutes: 15, minSensorsForEmergency: 3,      // C3: > 5 °C / 15 min on >= 3 sensors
    watchTemperatureC: 26, persistenceHours: 2,                               // site visit: >= 26 °C for 2 h = WATCH
    watchRiseCPerHour: 1.0, peerDeltaC: 1.5, projectionHorizonHours: 1, projectionMinTemperatureC: 25,
    // H1 high humidity. [Standard] ASHRAE TC9.9: recommended dew point <= 15 °C and RH <= 60 %, allowable A1 <= 17 °C / 80 %.
    // [Site] NeutraDC: RH 35-65 %. Impact medium: pre-alarm WATCH, alarm WARNING, allowable exceeded CRITICAL.
    preAlarmDewPointC: 14.5, alarmDewPointC: 15, criticalDewPointC: 17,
    preAlarmHumidityPct: 58, alarmHumidityPct: 60, criticalHumidityPct: 80,
    // H2 dry air (ESD risk). [Standard] ASHRAE TC9.9: recommended dew point >= -9 °C, allowable A1 >= -12 °C and RH >= 8 %.
    preAlarmLowDewPointC: -8, alarmLowDewPointC: -9, criticalLowDewPointC: -12, criticalLowHumidityPct: 8,
    flatlineMinutes: 30, detectionWindowHours: 6,                             // SOP §4 data quality
    physicalTemperatureC: [0, 60], physicalHumidityPct: [0, 100],
  },
  // SOP UMRO v2 §5.3 (EnerRocket ESC 150-12, 12 V / 150 Ah VRLA): [D] IR <= 4.0 mOhm new, float 13.4-13.8 V, -20 mV/°C
  battery: {
    watchIncreaseRatio: 0.15, warningIncreaseRatio: 0.25, criticalIncreaseRatio: 0.50,   // U1 vs baseline
    floatTargetV: 13.6, floatCompensationVPerC: -0.020, referenceTemperatureC: 25,       // U2 target
    maxTargetDeviationV: 0.20, maxStringDeviationV: 0.15, criticalVoltageV: 13.0,         // U2
    // U3 battery temperature. [Manufacturer] ESC 150-12: 25 ± 3 °C. [Standard] IEEE 1188: life halves per ~8-10 °C above 25 °C.
    // High impact: pre-alarm WARNING, manufacturer limit reached CRITICAL, thermal runaway risk EMERGENCY.
    preAlarmTemperatureC: 27, alarmTemperatureC: 28, emergencyTemperatureC: 35,
    projectionHorizonQuarters: 2, maxModifiedZScore: 3.5,
  },
  // Generators are outside SOP UMRO v2 (their status only feeds U4); these rules stay as they were.
  // EN 50160 / SPLN: 230 V ±10 %, 50 Hz ±1 %, unbalance 2 % | ISO 8528-5 G2: 2.5 % | Site visit: cetane >= 40
  genset: {
    nominalVoltageV: 230, voltageTolerance: 0.10, nominalFrequencyHz: 50, frequencyTolerance: 0.01, maxUnbalance: 0.02,
    maxRegulationDeviation: 0.025, minStarterVoltageV: 25.2, minFuelCetane: 40, projectionHorizonTests: 3,
  },
  renotifyAfterMinutes: 60, // the same asset + severity is not notified again within this window
};
const RULE_WEIGHT = { EMERGENCY: 4, CRITICAL: 3, WARNING: 2, WATCH: 1, CHECK: 0 };
const RISK_PER_RULE = [0.15, 0.25, 0.45, 0.9, 0.97]; // by RULE_WEIGHT
const MODULE_RISK = {
  temperature: 'Cooling Failure (Key Fire Risk)',
  battery: 'Battery Thermal Runaway (Key Fire Risk)',
  genset: 'Kegagalan backup power (Tier III N+1)',
};

// ---------- helpers
const toNumber = (value) => {
  if (value === null || value === undefined || value === '') return NaN;
  const parsed = Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : NaN;
};
const isNumber = (value) => Number.isFinite(value);
const median = (values) => {
  const sorted = values.filter(isNumber).sort((first, second) => first - second);
  const count = sorted.length;
  if (!count) return NaN;
  return count % 2 ? sorted[(count - 1) / 2] : (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
};
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const standardDeviation = (values) => {
  if (values.length < 2) return NaN;
  const average = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / (values.length - 1));
};
const round = (value, decimals = 2) => (isNumber(value) ? Math.round(value * 10 ** decimals) / 10 ** decimals : null);

/** Parses "dd/mm/yyyy hh:mm" or "yyyy-mm-dd[ hh:mm]" as wall-clock time (no timezone shift). */
function parseTimestamp(text) {
  const value = String(text).trim();
  let match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})/);
  if (match) return Date.UTC(+match[3], +match[2] - 1, +match[1], +match[4], +match[5]);
  match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  return match ? Date.UTC(+match[1], +match[2] - 1, +match[3], +(match[4] || 0), +(match[5] || 0)) : NaN;
}

/** Robust trend line: median of pairwise slopes. Returns [slope, intercept]. */
function theilSenFit(xValues, yValues) {
  const slopes = [];
  for (let firstIndex = 0; firstIndex < xValues.length; firstIndex++) {
    for (let secondIndex = firstIndex + 1; secondIndex < xValues.length; secondIndex++) {
      if (xValues[secondIndex] !== xValues[firstIndex]) slopes.push((yValues[secondIndex] - yValues[firstIndex]) / (xValues[secondIndex] - xValues[firstIndex]));
    }
  }
  const slope = slopes.length ? median(slopes) : 0;
  return [slope, median(yValues.map((y, index) => y - slope * xValues[index]))];
}

/** Least-squares slope of values over time, in units per hour. */
function slopePerHour(timestamps, values) {
  const hours = timestamps.map((time) => (time - timestamps[0]) / 3.6e6);
  const meanHours = mean(hours), meanValue = mean(values);
  const denominator = hours.reduce((sum, hour) => sum + (hour - meanHours) ** 2, 0);
  return denominator ? hours.reduce((sum, hour, index) => sum + (hour - meanHours) * (values[index] - meanValue), 0) / denominator : 0;
}

/** Number of consecutive `true` values at the end of the list. */
const trailingRunLength = (flags) => {
  let count = 0;
  for (let index = flags.length - 1; index >= 0 && flags[index]; index--) count++;
  return count;
};

/** "Q3-2025" or "2025 Q3" -> sortable quarter index. */
const quarterIndex = (text) => {
  const value = String(text).toUpperCase();
  let match = value.match(/Q([1-4])\D*(\d{4})/);
  if (match) return +match[2] * 4 + +match[1] - 1;
  match = value.match(/(\d{4})\D*Q([1-4])/);
  return match ? +match[1] * 4 + +match[2] - 1 : NaN;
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

const findings = [];
function recordFinding(module, asset, location, dataTime, triggeredRules, facts) {
  if (!triggeredRules.length) return;
  for (const rule of triggeredRules) {
    // Trim long decimals and use the Indonesian decimal comma in rule texts.
    rule.text = rule.text.replace(/(\d+\.\d{3})\d+/g, '$1').replace(/(\d)\.(\d)/g, '$1,$2');
  }
  const severity = triggeredRules.reduce((worst, rule) => (RULE_WEIGHT[rule.severity] > RULE_WEIGHT[worst] ? rule.severity : worst), 'CHECK');
  const riskScore = 1 - triggeredRules.reduce((product, rule) => product * (1 - RISK_PER_RULE[RULE_WEIGHT[rule.severity]]), 1);
  findings.push({
    has_finding: true,
    detected_at: new Date().toISOString(),
    rule_finding_id: `${module.toUpperCase()}-${asset}-${dataTime}`.replace(/[^A-Za-z0-9-]/g, ''),
    module, risk: MODULE_RISK[module], asset, location, data_time: dataTime,
    severity, risk_score: round(riskScore), rules: triggeredRules, facts,
    playbooks: [...new Set(triggeredRules.map((rule) => rule.playbook).filter(Boolean))],
  });
}

// ---------- 1. Rack temperature & humidity (BMS log, every 5-15 minutes)
const DETECTION_LOOKBACK_HOURS = 12; // the rules look back at most 6 hours; older samples are not needed here

/** Compact series { start, interval_minutes, temperature_c[], humidity_pct[] } -> reading rows of the last hours. */
function readingsFromSeries(seriesList) {
  const rows = [];
  for (const series of seriesList) {
    const startTime = parseTimestamp(series.start);
    const intervalMs = Number(series.interval_minutes) * 6e4;
    const sampleCount = (series.temperature_c || []).length;
    if (!isNumber(startTime) || !(intervalMs > 0)) continue;
    const firstIndex = Math.max(0, sampleCount - Math.ceil((DETECTION_LOOKBACK_HOURS * 3.6e6) / intervalMs));
    for (let index = firstIndex; index < sampleCount; index++) {
      rows.push({
        recorded_at: new Date(startTime + index * intervalMs).toISOString().slice(0, 16).replace('T', ' '),
        sensor_id: series.sensor_id, rack_id: series.rack_id, site: series.site, floor: series.floor, hall: series.hall, row: series.row,
        temperature_c: series.temperature_c[index], humidity_pct: (series.humidity_pct || [])[index],
      });
    }
  }
  return rows;
}

/** Dew point (Magnus formula, SOP UMRO v2 §6). */
function dewPointC(temperatureC, humidityPct) {
  if (!isNumber(temperatureC) || !(humidityPct > 0)) return NaN;
  const gamma = Math.log(humidityPct / 100) + (17.62 * temperatureC) / (243.12 + temperatureC);
  return (243.12 * gamma) / (17.62 - gamma);
}

/** Row letter from a rack id such as "H3-A-05" or "A-05". */
const rowLabelOf = (rackId) => (String(rackId).match(/([A-Z])-\d+$/i) || [])[1] || '';

function checkRackReadings(rows) {
  const limits = THRESHOLDS.temperature;
  const readings = rows
    .map((row) => ({
      time: parseTimestamp(row.recorded_at),
      sensorId: String(row.sensor_id || row.rack_id || ''),
      rackId: row.rack_id || row.sensor_id,
      rowLabel: row.row || rowLabelOf(row.rack_id),
      hall: row.hall || '',
      floor: row.floor || '',
      site: row.site || '',
      temperature: toNumber(row.temperature_c),
      humidity: toNumber(row.humidity_pct),
    }))
    .filter((reading) => isNumber(reading.time) && reading.sensorId && (isNumber(reading.temperature) || isNumber(reading.humidity)))
    .sort((first, second) => first.time - second.time);
  if (!readings.length) return;

  const readingsBySensor = groupBy(readings, (reading) => reading.sensorId);
  const gapsMinutes = [];
  for (const sensorReadings of readingsBySensor.values()) {
    for (let index = 1; index < Math.min(sensorReadings.length, 50); index++) {
      gapsMinutes.push((sensorReadings[index].time - sensorReadings[index - 1].time) / 6e4);
    }
  }
  const intervalMinutes = median(gapsMinutes) || 10;
  const samplesPerHour = 60 / intervalMinutes;
  const persistenceSamples = Math.max(2, Math.round(limits.persistenceHours * samplesPerHour));
  const windowSamples = Math.max(persistenceSamples, Math.round(limits.detectionWindowHours * samplesPerHour));
  const latestTime = readings[readings.length - 1].time;
  const windowStart = latestTime - windowSamples * intervalMinutes * 6e4;

  // Temperatures of all racks in the same hall and row at the same timestamp, for the neighbour comparison.
  const rowKey = (reading) => `${reading.hall}|${reading.rowLabel}|${reading.time}`;
  const rowTemperatures = groupBy(readings.filter((reading) => reading.time > windowStart), rowKey);

  // C3 needs agreement: temperature rise over the last 15 minutes per sensor, then how many sensors per hall rose fast.
  const riseSamples = Math.max(1, Math.ceil(limits.riseWindowMinutes / intervalMinutes));
  const riseBySensor = new Map();
  for (const [sensorId, sensorReadings] of readingsBySensor) {
    const count = sensorReadings.length;
    if (count <= riseSamples) continue;
    const latestReading = sensorReadings[count - 1];
    const earlierReading = sensorReadings[count - 1 - riseSamples];
    const spanMinutes = (latestReading.time - earlierReading.time) / 6e4;
    if (spanMinutes > 0) riseBySensor.set(sensorId, ((latestReading.temperature - earlierReading.temperature) * limits.riseWindowMinutes) / spanMinutes);
  }
  const fastRiseCountByHall = new Map();
  for (const [sensorId, rise] of riseBySensor) {
    if (rise <= limits.emergencyRiseC) continue;
    const hall = readingsBySensor.get(sensorId)[0].hall;
    fastRiseCountByHall.set(hall, (fastRiseCountByHall.get(hall) || 0) + 1);
  }

  for (const [sensorId, allSensorReadings] of readingsBySensor) {
    const window = allSensorReadings.filter((reading) => reading.time > windowStart);
    if (window.length < 3) continue;
    // Median of 3 samples rejects single-sample spikes.
    const smoothedTemperature = window.map((_, index) => median(window.slice(Math.max(0, index - 2), index + 1).map((reading) => reading.temperature)));
    const smoothedHumidity = window.map((_, index) => median(window.slice(Math.max(0, index - 2), index + 1).map((reading) => reading.humidity)));
    const last = window.length - 1;
    const temperatureNow = smoothedTemperature[last];
    const humidityNow = smoothedHumidity[last];
    const rules = [];

    const smoothedDewPoint = smoothedTemperature.map((temperature, index) => dewPointC(temperature, smoothedHumidity[index]));
    const dewPointNow = smoothedDewPoint[last];
    const persists = (condition) => trailingRunLength(window.map((_, index) => condition(index))) >= 2; // two samples in a row

    // C1 inlet temperature: pre-alarm before each limit, severity by impact (upper side high, lower side low).
    const temperatureSource = 'ASHRAE TC9.9 Tabel 2; kunjungan NeutraDC 23 Nov; arahan mentor 7 Des (pre-alarm)';
    const temperatureText = `${round(temperatureNow, 1)} °C`;
    if (persists((index) => smoothedTemperature[index] > limits.emergencyHighC)) {
      rules.push({ id: 'C1', playbook: 'C1', text: `Suhu inlet ${temperatureText} di atas batas allowable A1 ${limits.emergencyHighC} °C (perangkat IT berisiko)`, severity: 'EMERGENCY', source: temperatureSource });
    } else if (persists((index) => smoothedTemperature[index] >= limits.alarmHighC)) {
      rules.push({ id: 'C1', playbook: 'C1', text: `Alarm: suhu inlet ${temperatureText} menyentuh batas rekomendasi ${limits.alarmHighC} °C`, severity: 'CRITICAL', source: temperatureSource });
    } else if (persists((index) => smoothedTemperature[index] >= limits.preAlarmHighC)) {
      rules.push({ id: 'C1', playbook: 'C1', text: `Pre-alarm: suhu inlet ${temperatureText} mendekati batas ${limits.alarmHighC} °C`, severity: 'WARNING', source: temperatureSource });
    }
    if (persists((index) => smoothedTemperature[index] < limits.alarmLowC)) {
      rules.push({ id: 'C1', playbook: 'C1', text: `Alarm: suhu inlet ${temperatureText} di bawah batas bawah ${limits.alarmLowC} °C (overcooling)`, severity: 'WARNING', source: temperatureSource });
    } else if (persists((index) => smoothedTemperature[index] <= limits.preAlarmLowC)) {
      rules.push({ id: 'C1', playbook: 'C1', text: `Pre-alarm: suhu inlet ${temperatureText} mendekati batas bawah ${limits.alarmLowC} °C`, severity: 'WATCH', source: temperatureSource });
    }
    // C3 loss of cooling: > 5 °C per 15 minutes on at least 3 sensors of the hall; a lone jump is a sensor check.
    const rise = riseBySensor.get(sensorId);
    if (rise > limits.emergencyRiseC) {
      const fastSensors = fastRiseCountByHall.get(window[last].hall) || 0;
      if (fastSensors >= limits.minSensorsForEmergency) {
        rules.push({ id: 'C3', playbook: 'C3', text: `Suhu naik ${round(rise, 1)} °C/15 menit, serentak di ${fastSensors} sensor hall ${window[last].hall} (indikasi loss of cooling)`, severity: 'EMERGENCY', source: 'ASHRAE TC9.9 catatan f Tabel 2; SOP UMRO v2 §5.1' });
      } else {
        rules.push({ id: 'S-Q3', playbook: 'C3', text: `Lonjakan ${round(rise, 1)} °C/15 menit hanya di ${fastSensors} sensor; verifikasi sensor sebelum EOP`, severity: 'CHECK', source: 'SOP UMRO v2 §4 (rule laju butuh 3 sensor)' });
      }
    }
    // H1 high humidity / dew point and H2 dry air: impact medium (pre-alarm WATCH, alarm WARNING, allowable exceeded CRITICAL).
    const humiditySource = 'ASHRAE TC9.9 Tabel 2; SOP UMRO v2 §5.2; arahan mentor 7 Des (pre-alarm)';
    const humidityText = `RH ${round(humidityNow, 1)} %, dew point ${round(dewPointNow, 1)} °C`;
    if (persists((index) => smoothedDewPoint[index] > limits.criticalDewPointC || smoothedHumidity[index] > limits.criticalHumidityPct)) {
      rules.push({ id: 'H1', playbook: 'H1', text: `${humidityText} di atas batas allowable A1 (${limits.criticalDewPointC} °C / ${limits.criticalHumidityPct} %)`, severity: 'CRITICAL', source: humiditySource });
    } else if (persists((index) => smoothedDewPoint[index] >= limits.alarmDewPointC || smoothedHumidity[index] >= limits.alarmHumidityPct)) {
      rules.push({ id: 'H1', playbook: 'H1', text: `Alarm: ${humidityText} menyentuh batas rekomendasi (${limits.alarmDewPointC} °C / ${limits.alarmHumidityPct} %)`, severity: 'WARNING', source: humiditySource });
    } else if (persists((index) => smoothedDewPoint[index] >= limits.preAlarmDewPointC || smoothedHumidity[index] >= limits.preAlarmHumidityPct)) {
      rules.push({ id: 'H1', playbook: 'H1', text: `Pre-alarm: ${humidityText} mendekati batas (${limits.alarmDewPointC} °C / ${limits.alarmHumidityPct} %)`, severity: 'WATCH', source: humiditySource });
    }
    if (persists((index) => smoothedDewPoint[index] < limits.criticalLowDewPointC || smoothedHumidity[index] < limits.criticalLowHumidityPct)) {
      rules.push({ id: 'H2', playbook: 'H2', text: `Udara terlalu kering: ${humidityText} di bawah batas allowable A1`, severity: 'CRITICAL', source: humiditySource });
    } else if (persists((index) => smoothedDewPoint[index] < limits.alarmLowDewPointC)) {
      rules.push({ id: 'H2', playbook: 'H2', text: `Alarm: dew point ${round(dewPointNow, 1)} °C di bawah rekomendasi ${limits.alarmLowDewPointC} °C (risiko ESD)`, severity: 'WARNING', source: humiditySource });
    } else if (persists((index) => smoothedDewPoint[index] <= limits.preAlarmLowDewPointC)) {
      rules.push({ id: 'H2', playbook: 'H2', text: `Pre-alarm: dew point ${round(dewPointNow, 1)} °C mendekati batas ${limits.alarmLowDewPointC} °C`, severity: 'WATCH', source: humiditySource });
    }

    // WATCH: early trend signals below the pre-alarm (SOP §3: trend review < 24 h).
    const belowPreAlarm = temperatureNow < limits.preAlarmHighC;
    const samplesAtWatchTemperature = trailingRunLength(smoothedTemperature.map((value) => value >= limits.watchTemperatureC));
    if (samplesAtWatchTemperature >= persistenceSamples && belowPreAlarm) {
      rules.push({ id: 'S-W1', playbook: 'C1', text: `Suhu bertahan >= ${limits.watchTemperatureC} °C selama ${round(samplesAtWatchTemperature / samplesPerHour, 1)} jam`, severity: 'WATCH', source: 'Notulensi kunjungan 23 Nov' });
    }
    const slopeSamples = Math.min(window.length, Math.max(4, Math.round(samplesPerHour)));
    const riseCPerHour = slopePerHour(window.slice(-slopeSamples).map((reading) => reading.time), smoothedTemperature.slice(-slopeSamples));
    if (riseCPerHour >= limits.watchRiseCPerHour && belowPreAlarm) {
      rules.push({ id: 'S-W2', playbook: 'C1', text: `Suhu naik ${round(riseCPerHour, 2)} °C/jam`, severity: 'WATCH', source: 'Usulan tim, terkalibrasi data uji' });
    }
    if (riseCPerHour > 0 && temperatureNow >= limits.projectionMinTemperatureC && belowPreAlarm) {
      const hoursToLimit = (limits.alarmHighC - temperatureNow) / riseCPerHour;
      if (hoursToLimit <= limits.projectionHorizonHours) {
        rules.push({ id: 'S-W6', playbook: 'C1', text: `Proyeksi tembus ${limits.alarmHighC} °C dalam ${Math.round(hoursToLimit * 60)} menit`, severity: 'WATCH', source: 'SOP UMRO v2 §2 (proyeksi tembus ambang)' });
      }
    }
    const deviationsFromRow = window.slice(-Math.round(samplesPerHour))
      .map((reading) => reading.temperature - median(rowTemperatures.get(rowKey(reading))?.map((peer) => peer.temperature) || []));
    if (deviationsFromRow.length >= 3 && deviationsFromRow.every((deviation) => deviation > limits.peerDeltaC)) {
      rules.push({ id: 'S-W4', playbook: 'C1', text: `Lebih panas ${round(median(deviationsFromRow), 1)} °C dari rak sebaris`, severity: 'WATCH', source: 'Usulan tim (deviasi tetangga)' });
    }

    // Data quality (SOP §4): flatline > 30 minutes or a value outside the sensor's physical range is a sensor fault.
    const flatlineSamples = Math.ceil(limits.flatlineMinutes / intervalMinutes) + 1;
    const recent = window.slice(-flatlineSamples);
    const isFlat = (key) => recent.every((reading) => reading[key] === recent[0][key]);
    if (recent.length >= flatlineSamples && isFlat('temperature') && isFlat('humidity')) {
      rules.push({ id: 'S-Q1', text: `Sensor datar (flatline) lebih dari ${limits.flatlineMinutes} menit`, severity: 'CHECK', source: 'SOP UMRO v2 §4' });
    }
    const raw = window[last];
    const outside = (value, [low, high]) => isNumber(value) && (value < low || value > high);
    if (outside(raw.temperature, limits.physicalTemperatureC) || outside(raw.humidity, limits.physicalHumidityPct)) {
      rules.push({ id: 'S-Q2', text: `Nilai di luar rentang fisik sensor (${raw.temperature} °C, ${raw.humidity} %)`, severity: 'CHECK', source: 'SOP UMRO v2 §4' });
    }

    const latest = window[last];
    recordFinding('temperature', sensorId, [latest.site, latest.floor, latest.rackId].filter(Boolean).join(' / '),
      new Date(latest.time).toISOString().slice(0, 16).replace('T', ' '), rules, {
        temperature_c: round(temperatureNow, 1),
        humidity_pct: round(humidityNow, 1),
        dew_point_c: round(dewPointNow, 1),
        rise_c_per_15_min: round(rise ?? NaN, 2),
        rise_c_per_hour: round(riseCPerHour, 2),
        max_temperature_in_window_c: round(Math.max(...smoothedTemperature.filter(isNumber)), 1),
        sample_interval_minutes: intervalMinutes,
      });
  }
}

// ---------- 2. UPS battery (quarterly service report, per block)
function checkBatteryReports(rows) {
  const limits = THRESHOLDS.battery;
  const reports = rows
    .map((row) => ({
      quarterIndex: quarterIndex(row.quarter),
      quarter: row.quarter,
      upsId: row.ups_id,
      stringNo: row.string_no,
      blockNo: row.block_no,
      voltage: toNumber(row.voltage_v),
      resistance: toNumber(row.internal_resistance_mohm),
      temperature: toNumber(row.room_temperature_c),
      onsiteNote: String(row.onsite_note || '').trim(),
    }))
    .filter((report) => isNumber(report.quarterIndex) && report.upsId);
  if (!reports.length) return;

  const latestQuarter = Math.max(...reports.map((report) => report.quarterIndex));
  const reportsByBlock = groupBy(reports, (report) => `${report.upsId}-S${report.stringNo}-B${report.blockNo}`);
  const latestResistanceByString = groupBy(reports.filter((report) => report.quarterIndex === latestQuarter), (report) => `${report.upsId}|${report.stringNo}`);

  for (const [blockId, blockReports] of reportsByBlock) {
    const history = blockReports.sort((first, second) => first.quarterIndex - second.quarterIndex);
    const latest = history[history.length - 1];
    if (latest.quarterIndex !== latestQuarter) continue;
    const location = `${latest.upsId} string ${latest.stringNo} blok ${latest.blockNo}`;
    const baseline = median(history.slice(0, 2).map((report) => report.resistance));
    const increaseRatio = isNumber(baseline) && baseline > 0 ? latest.resistance / baseline - 1 : NaN;
    const rules = [];

    if (latest.resistance > 20) {
      recordFinding('battery', blockId, location, latest.quarter, [{ id: 'B-Q1', text: `IR ${latest.resistance} tidak wajar, kemungkinan salah satuan (Ohm, bukan mOhm). Cek input`, severity: 'CHECK', source: 'Validasi data' }], { recorded_internal_resistance: latest.resistance });
      continue;
    }
    // U1: IR against the baseline of the same block (first two reports).
    const increasePct = Math.round(increaseRatio * 100);
    if (increaseRatio >= limits.criticalIncreaseRatio) {
      rules.push({ id: 'U1', playbook: 'U1', text: `IR ${round(latest.resistance, 2)} mΩ, naik ${increasePct} % dari baseline (kandidat ganti)`, severity: 'CRITICAL', source: 'SOP UMRO v2 §5.3; praktik ohmic trending (IEEE 1188)' });
    } else if (increaseRatio >= limits.warningIncreaseRatio) {
      rules.push({ id: 'U1', playbook: 'U1', text: `IR naik ${increasePct} % dari baseline`, severity: 'WARNING', source: 'SOP UMRO v2 §5.3; praktik ohmic trending (IEEE 1188)' });
    } else if (increaseRatio >= limits.watchIncreaseRatio) {
      rules.push({ id: 'U1', playbook: 'U1', text: `IR naik ${increasePct} % dari baseline`, severity: 'WATCH', source: 'SOP UMRO v2 §5.3; praktik ohmic trending (IEEE 1188)' });
    }
    // U1 prediction: quarters until +50 % (lead time for procurement).
    const measured = history.filter((report) => isNumber(report.resistance));
    if (measured.length >= 3 && increaseRatio < limits.criticalIncreaseRatio && baseline > 0) {
      const [slope, intercept] = theilSenFit(measured.map((report) => report.quarterIndex), measured.map((report) => report.resistance));
      if (slope > 0) {
        const quartersToLimit = (baseline * (1 + limits.criticalIncreaseRatio) - intercept) / slope - latestQuarter;
        if (quartersToLimit <= limits.projectionHorizonQuarters) {
          // Predictive pre-alarm: the block is still below +50 %, but the trend reaches it soon. High impact -> WARNING.
          rules.push({ id: 'B-W2', playbook: 'U1', text: `Pre-alarm prediktif: proyeksi IR tembus +50 % dalam ${Math.max(0, round(quartersToLimit, 1))} kuartal (lead time pengadaan 45 hari)`, severity: 'WARNING', source: 'SOP UMRO v2 §8 U1 (model tren); arahan mentor 7 Des' });
        }
      }
    }
    // U2: float voltage against the temperature-compensated target and the string average.
    const blockTemperature = isNumber(latest.temperature) ? latest.temperature : limits.referenceTemperatureC;
    const targetVoltage = limits.floatTargetV + limits.floatCompensationVPerC * (blockTemperature - limits.referenceTemperatureC);
    const stringVoltages = (latestResistanceByString.get(`${latest.upsId}|${latest.stringNo}`) || []).map((report) => report.voltage).filter(isNumber);
    // Median, not mean: one failing block must not make its healthy neighbours look deviant.
    const stringAverageVoltage = stringVoltages.length ? median(stringVoltages) : NaN;
    if (latest.voltage < limits.criticalVoltageV) {
      rules.push({ id: 'U2', playbook: 'U2', text: `Tegangan blok ${round(latest.voltage, 2)} V di bawah 13,0 V`, severity: 'CRITICAL', source: 'SOP UMRO v2 §5.3' });
    } else if (Math.abs(latest.voltage - targetVoltage) > limits.maxTargetDeviationV || Math.abs(latest.voltage - stringAverageVoltage) > limits.maxStringDeviationV) {
      rules.push({ id: 'U2', playbook: 'U2', text: `Tegangan float ${round(latest.voltage, 2)} V menyimpang (target ${round(targetVoltage, 2)} V, median string ${round(stringAverageVoltage, 2)} V)`, severity: 'WARNING', source: 'ESC 150-12 (-20 mV/°C); SOP UMRO v2 §5.3' });
    }
    // U3: battery temperature (high impact: the battery carries the IT load when mains fail).
    const batteryTemperatureSource = 'ESC 150-12 (25 ± 3 °C); IEEE 1188; SOP UMRO v2 §5.3';
    if (latest.temperature > limits.emergencyTemperatureC) {
      rules.push({ id: 'U3', playbook: 'U3', text: `Suhu baterai ${round(latest.temperature, 1)} °C di atas ${limits.emergencyTemperatureC} °C (risiko thermal runaway)`, severity: 'EMERGENCY', source: batteryTemperatureSource });
    } else if (latest.temperature > limits.alarmTemperatureC) {
      rules.push({ id: 'U3', playbook: 'U3', text: `Alarm: suhu baterai ${round(latest.temperature, 1)} °C di atas batas pabrikan ${limits.alarmTemperatureC} °C`, severity: 'CRITICAL', source: batteryTemperatureSource });
    } else if (latest.temperature >= limits.preAlarmTemperatureC) {
      rules.push({ id: 'U3', playbook: 'U3', text: `Pre-alarm: suhu baterai ${round(latest.temperature, 1)} °C mendekati batas ${limits.alarmTemperatureC} °C`, severity: 'WARNING', source: batteryTemperatureSource });
    }
    const stringResistances = (latestResistanceByString.get(`${latest.upsId}|${latest.stringNo}`) || []).map((report) => report.resistance);
    const stringMedian = median(stringResistances);
    const scaledMedianAbsoluteDeviation = median(stringResistances.map((value) => Math.abs(value - stringMedian))) * 1.4826;
    if (scaledMedianAbsoluteDeviation > 0) {
      const modifiedZScore = (latest.resistance - stringMedian) / scaledMedianAbsoluteDeviation;
      if (modifiedZScore >= limits.maxModifiedZScore) {
        rules.push({ id: 'B-W3', playbook: 'U1', text: `IR menyimpang dari blok lain di string (z = ${round(modifiedZScore, 1)})`, severity: 'WATCH', source: 'SOP UMRO v2 §8 U1 langkah 1; modified z-score' });
      }
    }
    if (latest.onsiteNote && !/^(-|tidak ada|normal|nan)$/i.test(latest.onsiteNote)) {
      rules.push({ id: 'B-W6', playbook: 'U3', text: `Temuan onsite: ${latest.onsiteNote}`, severity: 'WARNING', source: 'Inspeksi visual (playbook U3 langkah 5)' });
    }
    recordFinding('battery', blockId, location, latest.quarter, rules, {
      internal_resistance_mohm: round(latest.resistance, 3),
      baseline_internal_resistance_mohm: round(baseline, 3),
      increase_pct: round(increaseRatio * 100, 0),
      voltage_v: round(latest.voltage, 3),
      target_voltage_v: round(targetVoltage, 2),
      battery_temperature_c: isNumber(latest.temperature) ? round(latest.temperature, 1) : null,
      internal_resistance_history: history.map((report) => `${report.quarter}: ${report.resistance}`).join(', '),
    });
  }
}

// ---------- 3. Generator (monthly load test report)
function checkGensetTests(rows) {
  const limits = THRESHOLDS.genset;
  const tests = rows
    .map((row) => ({
      time: parseTimestamp(row.test_date),
      testDate: String(row.test_date).slice(0, 10),
      gensetId: row.genset_id,
      isLoaded: row.test_type === 'load' || toNumber(row.load_pct) > 5,
      phaseVoltages: [toNumber(row.voltage_l1n), toNumber(row.voltage_l2n), toNumber(row.voltage_l3n)],
      frequency: toNumber(row.frequency_hz),
      starterVoltage: toNumber(row.starter_voltage_v),
      fuelCetane: toNumber(row.fuel_cetane),
    }))
    .filter((test) => isNumber(test.time) && test.gensetId);

  for (const [gensetId, gensetTests] of groupBy(tests, (test) => test.gensetId)) {
    const history = gensetTests.sort((first, second) => first.time - second.time);
    const latestTime = history[history.length - 1].time;
    const latestTests = history.filter((test) => test.time === latestTime);
    const rules = [];

    for (const test of latestTests) {
      const voltages = test.phaseVoltages.filter(isNumber);
      if (!voltages.length) continue;
      const loadLabel = test.isLoaded ? 'berbeban' : 'tanpa beban';
      const minVoltage = Math.min(...voltages), maxVoltage = Math.max(...voltages), averageVoltage = mean(voltages);
      if (minVoltage < limits.nominalVoltageV * (1 - limits.voltageTolerance) || maxVoltage > limits.nominalVoltageV * (1 + limits.voltageTolerance)) {
        rules.push({ id: 'G-R1', text: `Tegangan fasa ${round(minVoltage, 1)}-${round(maxVoltage, 1)} V (${loadLabel}) di luar 230 V +/-10 %`, severity: 'CRITICAL', source: 'EN 50160 / SPLN' });
      } else if (Math.abs(averageVoltage - limits.nominalVoltageV) / limits.nominalVoltageV > limits.maxRegulationDeviation) {
        rules.push({ id: 'G-W2', text: `Deviasi tegangan ${round((averageVoltage / limits.nominalVoltageV - 1) * 100, 1)} % (${loadLabel})`, severity: 'WARNING', source: 'ISO 8528-5 kelas G2' });
      }
      if (isNumber(test.frequency) && Math.abs(test.frequency - limits.nominalFrequencyHz) > limits.nominalFrequencyHz * limits.frequencyTolerance) {
        rules.push({ id: 'G-R2', text: `Frekuensi ${test.frequency} Hz (${loadLabel}) di luar 50 Hz +/-1 %`, severity: 'CRITICAL', source: 'EN 50160' });
      }
      if (voltages.length === 3 && Math.max(...voltages.map((voltage) => Math.abs(voltage - averageVoltage))) / averageVoltage > limits.maxUnbalance) {
        rules.push({ id: 'G-W1', text: `Ketidakseimbangan tegangan > 2 % (${loadLabel})`, severity: 'WARNING', source: 'EN 50160' });
      }
      if (isNumber(test.starterVoltage) && test.starterVoltage < limits.minStarterVoltageV) {
        rules.push({ id: 'G-W4', text: `Tegangan baterai starter ${test.starterVoltage} V (< 25,2 V)`, severity: 'WARNING', source: 'Manual genset (konfirmasi)' });
      }
      if (isNumber(test.fuelCetane) && test.fuelCetane < limits.minFuelCetane) {
        rules.push({ id: 'G-W5', text: `Cetane bahan bakar ${test.fuelCetane} (< 40)`, severity: 'WARNING', source: 'Notulensi: Perkins >= 40' });
      }
    }

    // Trend of the average loaded voltage: will it cross the limit within the next few tests?
    const loadedTests = history.filter((test) => test.isLoaded && test.phaseVoltages.some(isNumber));
    if (loadedTests.length >= 4 && !rules.some((rule) => rule.id === 'G-R1')) {
      const testNumbers = loadedTests.map((_, index) => index);
      const averageVoltages = loadedTests.map((test) => mean(test.phaseVoltages.filter(isNumber)));
      const [slope, intercept] = theilSenFit(testNumbers, averageVoltages);
      const limitVoltage = slope < 0 ? limits.nominalVoltageV * (1 - limits.voltageTolerance) : limits.nominalVoltageV * (1 + limits.voltageTolerance);
      if (slope !== 0) {
        const testsToLimit = (limitVoltage - intercept) / slope - (testNumbers.length - 1);
        if (testsToLimit > 0 && testsToLimit <= limits.projectionHorizonTests) {
          rules.push({ id: 'G-W3', text: `Tren tegangan berbeban tembus batas dalam ${Math.ceil(testsToLimit)} uji`, severity: 'WARNING', source: 'Usulan tim (Theil-Sen)' });
        }
      }
    }

    const uniqueRules = rules.filter((rule, index) => rules.findIndex((other) => other.id === rule.id) === index);
    const reference = latestTests.find((test) => test.isLoaded) || latestTests[0];
    recordFinding('genset', gensetId, gensetId, latestTests[0].testDate, uniqueRules, {
      phase_voltages_v: reference.phaseVoltages.map((voltage) => round(voltage, 1)),
      frequency_hz: reference.frequency,
      starter_voltage_v: reference.starterVoltage,
      fuel_cetane: reference.fuelCetane,
      test_type: reference.isLoaded ? 'load' : 'no_load',
    });
  }
}

// ---------- run
const payload = $input.first().json.payload;
const errors = [];
for (const [name, check, rows] of [
  ['temperature', checkRackReadings, [...(payload.rack_readings || []), ...readingsFromSeries(payload.rack_series || [])]],
  ['battery', checkBatteryReports, payload.battery_reports],
  ['genset', checkGensetTests, payload.genset_tests],
]) {
  try { check(Array.isArray(rows) ? rows : []); } catch (error) { errors.push(`${name}: ${error.message}`); }
}

// Most severe first; drop findings notified recently (except simulations).
// Workflow static data persists only for production (active workflow) executions.
const staticData = $getWorkflowStaticData('global');
staticData.lastNotifiedAt = staticData.lastNotifiedAt || {};
const now = Date.now();
const newFindings = findings
  .sort((first, second) => RULE_WEIGHT[second.severity] - RULE_WEIGHT[first.severity] || second.risk_score - first.risk_score)
  .filter((finding) => {
    const key = `${finding.module}|${finding.asset}|${finding.severity}`;
    const lastNotified = staticData.lastNotifiedAt[key];
    if (lastNotified && now - lastNotified < THRESHOLDS.renotifyAfterMinutes * 6e4 && payload.source !== 'simulation') return false;
    staticData.lastNotifiedAt[key] = now;
    return true;
  });

const runSummary = {
  finding_count: newFindings.length,
  critical_count: newFindings.filter((finding) => finding.severity === 'CRITICAL').length,
  source: payload.source || '-',
  executed_at: new Date().toISOString(),
  errors,
};
if (!newFindings.length) return [{ json: { has_finding: false, ...runSummary } }];
return newFindings.slice(0, payload.max_findings || 5).map((finding) => ({ json: { ...finding, run_summary: runSummary } }));
