// Boundary tests for the rule library: pre-alarm before each limit, severity by impact (mentor review, 7 Dec 2026).
// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const { detect, steadyRackSeries, batteryReports, severityOf } = require('./helpers.js');

const NORMAL_HUMIDITY = 45; // dew point ~11 °C at 24 °C: inside every humidity band

test('inlet temperature: pre-alarm before 27 °C, alarm at 27 °C, emergency above 32 °C', async (t) => {
  const cases = [
    [24.0, 'NONE'],       // normal
    [26.4, 'NONE'],       // below the pre-alarm (only the 2-hour WATCH trend rule may fire)
    [26.5, 'WARNING'],    // pre-alarm (Waspada)
    [26.9, 'WARNING'],
    [27.0, 'CRITICAL'],   // alarm: recommended limit reached (Kritis)
    [31.9, 'CRITICAL'],
    [32.5, 'EMERGENCY'],  // above allowable A1 (Darurat)
  ];
  for (const [temperature, expected] of cases) {
    await t.test(`${temperature} °C -> ${expected}`, () => {
      assert.equal(severityOf(detect(steadyRackSeries(temperature, NORMAL_HUMIDITY)), ['C1']), expected);
    });
  }
});

test('inlet temperature, lower side: low impact (pre-alarm WATCH, alarm WARNING)', async (t) => {
  for (const [temperature, expected] of [[18.0, 'NONE'], [17.5, 'WATCH'], [17.2, 'WATCH'], [16.9, 'WARNING']]) {
    await t.test(`${temperature} °C -> ${expected}`, () => {
      assert.equal(severityOf(detect(steadyRackSeries(temperature, NORMAL_HUMIDITY)), ['C1']), expected);
    });
  }
});

test('26 °C held for 2 hours is an early WATCH (site visit rule), not an alarm', () => {
  const findings = detect(steadyRackSeries(26.1, NORMAL_HUMIDITY));
  assert.equal(severityOf(findings, ['C1']), 'NONE');
  assert.equal(severityOf(findings, ['S-W1']), 'WATCH');
});

test('humidity: medium impact (pre-alarm WATCH, alarm WARNING, allowable exceeded CRITICAL)', async (t) => {
  // At 20 °C the dew point stays below 15 °C up to RH ~73 %, so these cases test the RH limits.
  for (const [humidity, expected] of [[55, 'NONE'], [58, 'WATCH'], [60, 'WARNING'], [70, 'WARNING'], [81, 'CRITICAL']]) {
    await t.test(`RH ${humidity} % -> ${expected}`, () => {
      assert.equal(severityOf(detect(steadyRackSeries(20, humidity)), ['H1']), expected);
    });
  }
  await t.test('dew point 15 °C at RH below 58 % (24 °C, RH 57.3 %) -> WARNING', () => {
    assert.equal(severityOf(detect(steadyRackSeries(24, 57.3)), ['H1']), 'WARNING');
  });
});

test('UPS battery: high impact (pre-alarm WARNING, alarm CRITICAL)', async (t) => {
  await t.test('IR +52 % -> CRITICAL', () => {
    assert.equal(severityOf(detect(batteryReports({ resistanceHistory: [3.0, 3.0, 3.3, 3.7, 4.1, 4.56] })), ['U1']), 'CRITICAL');
  });
  await t.test('IR +28 % -> WARNING', () => {
    assert.equal(severityOf(detect(batteryReports({ resistanceHistory: [3.0, 3.0, 3.1, 3.3, 3.6, 3.84] })), ['U1']), 'WARNING');
  });
  await t.test('IR +40 % trending up -> predictive pre-alarm WARNING (B-W2)', () => {
    assert.equal(severityOf(detect(batteryReports({ resistanceHistory: [3.0, 3.0, 3.3, 3.6, 3.9, 4.2] })), ['B-W2']), 'WARNING');
  });
  await t.test('voltage 12.9 V -> CRITICAL', () => {
    assert.equal(severityOf(detect(batteryReports({ voltage: 12.9 })), ['U2']), 'CRITICAL');
  });
  for (const [temperature, expected] of [[26, 'NONE'], [27, 'WARNING'], [28.5, 'CRITICAL'], [36, 'EMERGENCY']]) {
    await t.test(`battery ${temperature} °C -> ${expected}`, () => {
      assert.equal(severityOf(detect(batteryReports({ temperatureC: temperature })), ['U3']), expected);
    });
  }
});
