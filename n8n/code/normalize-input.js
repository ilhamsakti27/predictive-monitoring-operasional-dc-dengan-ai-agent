// Normalizes data posted to the ingest webhook into the internal (English) payload.
// Accepted bodies:
//   JSON: { rack_readings: [...], battery_reports: [...], genset_tests: [...] }
//   CSV text: { csv_rack_readings, csv_battery_reports, csv_genset_tests }
//   Long BMS log format (Timestamp;Point Name;Value;Unit) in csv_rack_readings.
// Column names from the pilot data format (suhu_c, kuartal, tanggal, ...) are accepted and mapped to English fields,
// as are the older Indonesian body keys (suhu, baterai, genset, csv_suhu, csv_baterai, csv_genset).
const requestBody = $input.first().json.body || $input.first().json;

/** Parses CSV text (comma or semicolon separated, decimal comma allowed) into objects keyed by snake_case headers. */
function parseCsv(text) {
  if (!text) return [];
  const lines = String(text).replace(/^﻿/, '').trim().split(/\r?\n/);
  const header = lines[0];
  const separator = (header.match(/;/g) || []).length > (header.match(/,/g) || []).length ? ';' : ',';
  const columns = header.split(separator).map((name) => name.trim().toLowerCase().replace(/\s+/g, '_'));
  return lines.slice(1).filter(Boolean).map((line) => {
    const cells = line.split(separator);
    const record = {};
    columns.forEach((column, index) => {
      let value = (cells[index] || '').trim().replace(/^"|"$/g, '');
      if (separator === ';' && /^-?\d+,\d+$/.test(value)) value = value.replace(',', '.');
      record[column] = value;
    });
    return record;
  });
}

/** Long format "SRP.H3.A-05.TEMP" rows -> one wide row per sensor and timestamp. */
function pivotLongBmsLog(rows) {
  if (!rows.length || !('point_name' in rows[0])) return rows;
  const wideRows = new Map();
  for (const row of rows) {
    const match = String(row.point_name).match(/^(\w+)\.(\w+)\.([A-Z])-(\d+)\.(TEMP|RH)$/i);
    if (!match) continue;
    const [, site, hall, rowLabel, rackNumber, metric] = match;
    const rackId = `${hall}-${rowLabel}-${rackNumber}`;
    const key = `${row.timestamp}|${rackId}`;
    if (!wideRows.has(key)) wideRows.set(key, { timestamp: row.timestamp, site, hall, baris: rowLabel, rak_id: rackId });
    wideRows.get(key)[metric.toUpperCase() === 'TEMP' ? 'suhu_c' : 'rh_pct'] = row.value;
  }
  return [...wideRows.values()];
}

const pick = (record, ...names) => names.map((name) => record[name]).find((value) => value !== undefined && value !== '');
const toNumberOrNull = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
};
/** "dd/mm/yyyy hh:mm" or "yyyy-mm-dd hh:mm[:ss]" -> "yyyy-mm-dd hh:mm:ss" (wall clock, WIB). */
function normalizeTimestamp(value) {
  const text = String(value || '').trim();
  const dayFirst = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (dayFirst) {
    const [, day, month, year, hour, minute, second = '00'] = dayFirst;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')} ${hour.padStart(2, '0')}:${minute}:${second}`;
  }
  const isoLike = text.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?/);
  return isoLike ? `${isoLike[1]} ${isoLike[2]}:${isoLike[3] || '00'}` : null;
}

/** Rack ids follow the inventory (racks table): "<hall>-<row>-<position>". "A-05" in hall H3 becomes "H3-A-05". */
const toInventoryRackId = (rackId, hall) => {
  if (!rackId) return undefined;
  const id = String(rackId).trim();
  return hall && /^[A-Z]-\d+$/i.test(id) ? `${hall}-${id}` : id;
};

const toRackReading = (record) => {
  const rackId = toInventoryRackId(pick(record, 'rack_id', 'rak_id'), pick(record, 'hall'));
  return {
    recorded_at: normalizeTimestamp(pick(record, 'recorded_at', 'timestamp')),
    site: pick(record, 'site'),
    floor: pick(record, 'floor', 'lantai'),
    hall: pick(record, 'hall'),
    row: pick(record, 'row', 'baris'),
    rack_id: rackId,
    sensor_id: pick(record, 'sensor_id') || (rackId ? `T-${rackId}` : undefined),
    temperature_c: toNumberOrNull(pick(record, 'temperature_c', 'suhu_c')),
    humidity_pct: toNumberOrNull(pick(record, 'humidity_pct', 'rh_pct')),
  };
};
const toBatteryReport = (record) => ({
  quarter: pick(record, 'quarter', 'kuartal'),
  ups_id: pick(record, 'ups_id'),
  string_no: toNumberOrNull(pick(record, 'string_no')),
  block_no: toNumberOrNull(pick(record, 'block_no', 'blok_no')),
  voltage_v: toNumberOrNull(pick(record, 'voltage_v', 'tegangan_v')),
  internal_resistance_mohm: toNumberOrNull(pick(record, 'internal_resistance_mohm', 'ir_mohm')),
  room_temperature_c: toNumberOrNull(pick(record, 'room_temperature_c', 'suhu_ruang_c')),
  onsite_note: pick(record, 'onsite_note', 'temuan_onsite') || '',
});
const toGensetTest = (record) => {
  const testType = String(pick(record, 'test_type', 'jenis_uji') || '').toLowerCase();
  return {
    test_date: pick(record, 'test_date', 'tanggal'),
    genset_id: pick(record, 'genset_id'),
    test_type: /^(load|beban)/.test(testType) ? 'load' : 'no_load',
    load_pct: toNumberOrNull(pick(record, 'load_pct', 'beban_pct')),
    voltage_l1n: toNumberOrNull(pick(record, 'voltage_l1n', 'v_l1n')),
    voltage_l2n: toNumberOrNull(pick(record, 'voltage_l2n', 'v_l2n')),
    voltage_l3n: toNumberOrNull(pick(record, 'voltage_l3n', 'v_l3n')),
    frequency_hz: toNumberOrNull(pick(record, 'frequency_hz', 'frekuensi_hz')),
    starter_voltage_v: toNumberOrNull(pick(record, 'starter_voltage_v', 'v_starter')),
    fuel_cetane: toNumberOrNull(pick(record, 'fuel_cetane', 'cetane')),
  };
};

const recordsFrom = (jsonKeys, csvKeys, parse = parseCsv) => {
  const jsonRows = jsonKeys.map((key) => requestBody[key]).find(Array.isArray);
  if (jsonRows) return jsonRows;
  const csvText = csvKeys.map((key) => requestBody[key]).find(Boolean);
  return parse(csvText);
};

return [{ json: {
  source: 'webhook',
  rack_readings: recordsFrom(['rack_readings', 'suhu'], ['csv_rack_readings', 'csv_suhu'], (text) => pivotLongBmsLog(parseCsv(text)))
    .map(toRackReading).filter((reading) => reading.recorded_at && reading.sensor_id),
  battery_reports: recordsFrom(['battery_reports', 'baterai'], ['csv_battery_reports', 'csv_baterai']).map(toBatteryReport),
  genset_tests: recordsFrom(['genset_tests', 'genset'], ['csv_genset_tests', 'csv_genset']).map(toGensetTest),
  max_findings: requestBody.max_findings || 5,
} }];
