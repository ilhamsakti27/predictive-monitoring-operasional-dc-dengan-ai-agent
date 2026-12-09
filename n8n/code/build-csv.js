// Turns the rows of "Load export rows" into a CSV file (RFC 4180, UTF-8 with BOM so Excel shows Indonesian text
// correctly). Times are site time (WIB). Input: { dataset, error, rows: [...] } (one row of the SQL).
const COLUMNS = {
  readings: ['recorded_at_wib', 'sensor_id', 'rack_id', 'hall', 'row', 'temperature_c', 'humidity_pct', 'source', 'run_id'],
  findings: ['id', 'created_at_wib', 'module', 'asset', 'location', 'severity', 'rules', 'problem_name', 'playbook', 'action_due_at_wib',
    'acknowledged_at_wib', 'acknowledged_by', 'escalation_level', 'eop_started_at_wib', 'eop_closed_at_wib', 'review_verdict', 'reviewed_at_wib',
    'recurrence_90d', 'rca_status', 'rca_category', 'root_cause', 'data_source'],
  procedure_logs: ['finding_id', 'asset', 'procedure_id', 'event', 'step_no', 'actor', 'verifier', 'note', 'recorded_at_wib'],
  events: ['finding_id', 'asset', 'event', 'level', 'role', 'actor', 'note', 'recorded_at_wib'],
  rca: ['finding_id', 'asset', 'severity', 'detected_at_wib', 'category', 'whys', 'root_cause', 'corrective_action', 'preventive_action',
    'action_owner', 'action_due', 'status', 'author', 'revision', 'finalized_at_wib'],
};
const { dataset, error, rows = [], from_wib: fromWib, to_wib: toWib } = $json;
if (error) return { json: { error, status: 400 } };
const columns = COLUMNS[dataset];
if (!columns) return { json: { error: `dataset must be one of: ${Object.keys(COLUMNS).join(', ')}`, status: 400 } };
const cell = (value) => {
  if (value == null) return '';
  const text = Array.isArray(value) ? value.join(' > ') : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const csv = `\uFEFF${[columns.join(','), ...rows.map((row) => columns.map((column) => cell(row[column])).join(','))].join('\r\n')}\r\n`;
const stamp = (value) => String(value || '').slice(0, 10);
return { json: {
  csv, status: 200, row_count: rows.length,
  file_name: `ews-${dataset}${rows[0]?.hall && dataset === 'readings' && $json.hall ? `-${$json.hall}` : ''}${$json.sensor_id ? `-${$json.sensor_id}` : ''}-${stamp(fromWib)}_${stamp(toWib)}.csv`,
} };
