// Display status per reading (indicator colours), following the rule library of SOP UMRO v2 (§5).
// Same limits as THRESHOLDS in n8n/code/detect-anomalies.js. Official alarms still come from the rule engine,
// which also looks at duration, rate of rise, trend and neighbouring racks.
export const THRESHOLDS = {
  temperature: { recommendedMinC: 18, watchC: 26, warningC: 27, criticalC: 32 },              // C1: ASHRAE TC9.9, site visit (26 °C)
  humidity: { warningPct: 60, criticalPct: 80, criticalLowPct: 8,                              // H1/H2: ASHRAE TC9.9
    warningDewPointC: 15, criticalDewPointC: 17, watchLowDewPointC: -9, criticalLowDewPointC: -12 },
  internalResistance: { watchIncreaseRatio: 0.15, warningIncreaseRatio: 0.25, criticalIncreaseRatio: 0.5, newMaxMohm: 4.0 }, // U1
  blockVoltage: { floatTargetV: 13.6, compensationVPerC: -0.02, maxTargetDeviationV: 0.2, criticalV: 13.0 },               // U2: ESC 150-12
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

export function temperatureStatus(valueC) {
  const limits = THRESHOLDS.temperature;
  return classify(valueC > limits.criticalC, valueC > limits.warningC, valueC >= limits.watchC);
}

/** Relative humidity together with the dew point it gives at the measured temperature. */
export function humidityStatus(valuePct, temperatureC) {
  const limits = THRESHOLDS.humidity;
  const dewPoint = Number.isFinite(temperatureC) ? dewPointC(temperatureC, valuePct) : NaN;
  return classify(
    valuePct > limits.criticalPct || dewPoint > limits.criticalDewPointC || valuePct < limits.criticalLowPct || dewPoint < limits.criticalLowDewPointC,
    valuePct > limits.warningPct || dewPoint > limits.warningDewPointC,
    dewPoint < limits.watchLowDewPointC,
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
