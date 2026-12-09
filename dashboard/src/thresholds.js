// Display status per reading (indicator colours). Same limits as THRESHOLDS in n8n/code/detect-anomalies.js:
// keep both files in step (tests/thresholds.test.js covers the rule engine). Official alarms still come from the
// rule engine, which also looks at duration, rate of rise, trend and neighbouring racks.
//
// Pre-alarm principle (mentor review, 7 Dec 2026): each limit has a pre-alarm just inside it.
// Severity follows the impact on the data center: UPS battery high, inlet temperature high (upper side) or
// low (lower side), humidity medium.
export const THRESHOLDS = {
  temperature: {                                   // C1 inlet temperature: site 17-27 °C; ASHRAE TC9.9 recommended 18-27 °C, A1 15-32 °C
    watchC: 26,                                    // held >= 2 h: WATCH (site visit)
    preAlarmHighC: 26.5, alarmHighC: 27, emergencyHighC: 32,
    preAlarmLowC: 17.5, alarmLowC: 17,
  },
  humidity: {                                      // H1/H2: ASHRAE TC9.9 recommended DP -9..15 °C, RH <= 60 %; A1 DP <= 17 °C, RH 8-80 %
    preAlarmPct: 58, alarmPct: 60, criticalPct: 80, criticalLowPct: 8,
    preAlarmDewPointC: 14.5, alarmDewPointC: 15, criticalDewPointC: 17,
    preAlarmLowDewPointC: -8, alarmLowDewPointC: -9, criticalLowDewPointC: -12,
    siteRangePct: [35, 65],                        // NeutraDC site range (visit 23 Nov)
  },
  internalResistance: { watchIncreaseRatio: 0.15, warningIncreaseRatio: 0.25, criticalIncreaseRatio: 0.5, newMaxMohm: 4.0 }, // U1
  blockVoltage: { floatTargetV: 13.6, compensationVPerC: -0.02, maxTargetDeviationV: 0.2, criticalV: 13.0 },               // U2: ESC 150-12
  batteryTemperature: { nominalC: 25, preAlarmC: 27, alarmC: 28, emergencyC: 35 },                                          // U3: ESC 150-12 25 ± 3 °C
  genset: { nominalVoltageV: 230, voltageTolerance: 0.1, maxRegulationDeviation: 0.025, // EN 50160, ISO 8528-5 (outside the SOP)
    nominalFrequencyHz: 50, frequencyTolerance: 0.01, minStarterVoltageV: 25.2, minFuelCetane: 40 },
};

// 'none' (no data) ranks below everything; 'check' is a sensor fault, shown but below a real alarm.
const STATUS_RANK = { none: -1, ok: 0, check: 1, watch: 2, warning: 3, critical: 4, emergency: 5 };
const classify = (isCritical, isWarning, isWatch = false) => (isCritical ? 'critical' : isWarning ? 'warning' : isWatch ? 'watch' : 'ok');

export const statusRank = (status) => STATUS_RANK[status] ?? -1;
export const worstStatus = (...statuses) =>
  statuses.filter(Boolean).reduce((worst, status) => (statusRank(status) > statusRank(worst) ? status : worst), 'ok');

/** Dew point (Magnus formula, SOP UMRO v2 §6). */
export function dewPointC(temperatureC, humidityPct) {
  const gamma = Math.log(humidityPct / 100) + (17.62 * temperatureC) / (243.12 + temperatureC);
  return (243.12 * gamma) / (17.62 - gamma);
}

/** Inlet temperature: upper side high impact (pre-alarm Waspada, alarm Kritis, A1 exceeded Darurat), lower side low impact. */
export function temperatureStatus(valueC) {
  const limits = THRESHOLDS.temperature;
  if (valueC > limits.emergencyHighC) return 'emergency';
  return classify(
    valueC >= limits.alarmHighC,
    valueC >= limits.preAlarmHighC || valueC < limits.alarmLowC,
    valueC >= limits.watchC || valueC <= limits.preAlarmLowC,
  );
}

/** Relative humidity together with the dew point it gives at the measured temperature (impact medium). */
export function humidityStatus(valuePct, temperatureC) {
  const limits = THRESHOLDS.humidity;
  const dewPoint = Number.isFinite(temperatureC) ? dewPointC(temperatureC, valuePct) : NaN;
  return classify(
    valuePct > limits.criticalPct || dewPoint > limits.criticalDewPointC || valuePct < limits.criticalLowPct || dewPoint < limits.criticalLowDewPointC,
    valuePct >= limits.alarmPct || dewPoint >= limits.alarmDewPointC || dewPoint < limits.alarmLowDewPointC,
    valuePct >= limits.preAlarmPct || dewPoint >= limits.preAlarmDewPointC || dewPoint <= limits.preAlarmLowDewPointC,
  );
}

export function internalResistanceStatus(valueMohm, baselineMohm) {
  const limits = THRESHOLDS.internalResistance;
  const increase = baselineMohm > 0 ? valueMohm / baselineMohm - 1 : 0;
  return classify(increase >= limits.criticalIncreaseRatio, increase >= limits.warningIncreaseRatio, increase >= limits.watchIncreaseRatio);
}

/** Float target compensated for temperature: 13.6 V - 0.020 V x (T - 25 °C). */
export const floatTargetV = (temperatureC = 25) =>
  THRESHOLDS.blockVoltage.floatTargetV + THRESHOLDS.blockVoltage.compensationVPerC * ((Number.isFinite(temperatureC) ? temperatureC : 25) - 25);

export function blockVoltageStatus(valueV, temperatureC) {
  const limits = THRESHOLDS.blockVoltage;
  return classify(valueV < limits.criticalV, Math.abs(valueV - floatTargetV(temperatureC)) > limits.maxTargetDeviationV);
}

export function gensetStatus({ phaseVoltages, frequencyHz, starterVoltageV, fuelCetane }) {
  const limits = THRESHOLDS.genset;
  const averageVoltage = phaseVoltages.reduce((sum, voltage) => sum + voltage, 0) / phaseVoltages.length;
  return classify(
    phaseVoltages.some((voltage) => Math.abs(voltage - limits.nominalVoltageV) > limits.nominalVoltageV * limits.voltageTolerance)
      || Math.abs(frequencyHz - limits.nominalFrequencyHz) > limits.nominalFrequencyHz * limits.frequencyTolerance,
    Math.abs(averageVoltage - limits.nominalVoltageV) / limits.nominalVoltageV > limits.maxRegulationDeviation
      || starterVoltageV < limits.minStarterVoltageV || fuelCetane < limits.minFuelCetane,
  );
}
