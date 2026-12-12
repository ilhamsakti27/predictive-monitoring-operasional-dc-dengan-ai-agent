// API client. Every endpoint is an n8n webhook, proxied under /api by nginx (Docker) or Vite (npm run dev).
async function request(path, options = {}) {
  const response = await fetch(`/api${path}`, { headers: { 'Content-Type': 'application/json' }, ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || `HTTP ${response.status}`);
  return body;
}

/** { run, racks, findings }: latest run, current rack readings with a 6-hour trend, recent findings. */
export const fetchDashboard = () => request('/dashboard');

/** { points: [{ t, temperature_c, humidity_pct }], stats } for one rack sensor over the last `hours`. */
export const fetchRackHistory = (sensorId, hours) =>
  request(`/rack-history?${new URLSearchParams({ sensor_id: sensorId, hours: String(hours) })}`);

export const fetchDocuments = () => request('/documents');

/** { items }: asset record (SOP-AST-01) of one asset, as attached to tickets. module: temperature | battery | genset. */
export const fetchAsset = (module, asset) => request(`/asset?${new URLSearchParams({ module, asset })}`);

/**
 * Appends one event to the execution record of a procedure on a ticket (SOP-PROC-01).
 * entry: { finding_id, procedure_id, event: 'start' | 'step' | 'close', step_no?, actor, verifier?, note? }
 */
export const recordProcedure = (entry) => request('/procedure-log', { method: 'POST', body: JSON.stringify(entry) });

/** verdict: 'correct' | 'incorrect' */
export const submitReview = (findingId, verdict, note) =>
  request('/review', { method: 'POST', body: JSON.stringify({ id: findingId, verdict, note }) });

/** scenario: { temperature, humidity, battery, genset }, each 'normal' | 'warning' | 'critical' */
export const startSimulation = (scenario) =>
  request('/simulate', { method: 'POST', body: JSON.stringify({ scenario }) });

/** { customers: [{ id, name, contact_email, language, sla, racks, reports }], send_mode: 'test' | 'live', test_recipient } */
export const fetchCustomers = () => request('/customers');

/** Generates and archives a draft report. body: { customer_id, period_start, period_end (ISO, end exclusive), language, created_by } */
export const previewCustomerReport = (body) => request('/customer-report/preview', { method: 'POST', body: JSON.stringify(body) });

/** One archived report with its HTML. */
export const fetchCustomerReport = (reportId) => request(`/customer-report?${new URLSearchParams({ id: String(reportId) })}`);

/** Sends a reviewed draft (test mode: to the internal address). */
export const sendCustomerReport = (reportId, sentBy) =>
  request('/customer-report/send', { method: 'POST', body: JSON.stringify({ id: reportId, sent_by: sentBy }) });

/** Predictions, battery replacement plan, lifecycle and PAC performance (see n8n/code/analyze-assets.js). */
export const fetchAnalytics = () => request('/analytics');

/** The on-shift team takes the alarm (stops the L1-L5 escalation). */
export const acknowledgeFinding = (findingId, actor, note = '') =>
  request('/ack', { method: 'POST', body: JSON.stringify({ finding_id: findingId, actor, note }) });

/** Saves the root-cause analysis of a ticket. rca: { finding_id, category, whys[], root_cause, ..., status: 'draft' | 'final', author } */
export const saveRca = (rca) => request('/rca', { method: 'POST', body: JSON.stringify(rca) });

/** Approves the current revision of a controlled document. approval: { document_id, revision, approver, role, note, confirmed } */
export const approveDocument = (approval) => request('/document-approval', { method: 'POST', body: JSON.stringify(approval) });

/**
 * Ops Copilot (AI agent with read-only tools). messages: [{ role: 'user' | 'assistant', content }], the last from the user.
 * Returns { reply, tools_used: [{ tool, input, summary, ok }], usage }.
 */
export const askCopilot = (messages) => request('/agent/copilot', { method: 'POST', body: JSON.stringify({ messages }) });

/** Investigation trail(s) of the AI agent for one finding: { traces: [{ outcome, steps, tool_calls, duration_ms, usage, ... }] }. */
export const fetchAgentTrace = (findingId) => request(`/agent/trace/${Number(findingId)}`);

/** Download link of a CSV export. params: { dataset, from, to (YYYY-MM-DD, site time), hall?, sensor_id? } */
export const exportUrl = (params) => `/api/export?${new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([, value]) => value)))}`;
