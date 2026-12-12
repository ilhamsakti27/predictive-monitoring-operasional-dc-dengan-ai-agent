// AI agent (service agent/): read-only tools, the tool-use loop, the Investigator Agent, the Ops Copilot input, and how
// n8n merges and notifies its result. Claude and PostgreSQL are replaced by fakes: no network, no API key, no cost.
// Run: node --test "tests/*.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runItemNode } = require('./helpers');
const { loadKnowledge } = require('../agent/src/knowledge');
const { createToolbox, TOOL_DEFINITIONS, INVESTIGATOR_TOOLS, COPILOT_TOOLS, assetKind } = require('../agent/src/tools');
const { runAgentLoop, AgentError } = require('../agent/src/agent-loop');
const { investigate } = require('../agent/src/investigate');
const { validateMessages } = require('../agent/src/copilot');

const ROOT = path.join(__dirname, '..');
const knowledge = loadKnowledge(path.join(ROOT, 'n8n'));
const NOW = new Date('2026-12-12T08:00:00Z');
const CONFIG = { model: 'claude-opus-5-5', effort: 'low', copilotEffort: 'low', maxSteps: 8, timeoutMs: 60_000 };

/** Fake database: answers each statement by its leading /* tag *\/ comment. */
function fakeDb(answers) {
  const calls = [];
  return {
    calls,
    async query(text, params = []) {
      const tag = (text.match(/\/\* (\w+) \*\//) || [])[1];
      calls.push({ tag, params });
      if (!(tag in answers)) throw new Error(`unexpected query ${tag}`);
      return typeof answers[tag] === 'function' ? answers[tag](params) : answers[tag];
    },
  };
}
const toolbox = (answers) => createToolbox({ db: fakeDb(answers), knowledge, now: () => NOW });
const minutes = (count) => new Date(NOW.getTime() - count * 60000).toISOString();

/** 6 hours of 10-minute rack readings ending at NOW; `at(index)` gives the temperature of sample `index`. */
const rackRows = (at) => Array.from({ length: 37 }, (_, index) => ({ recorded_at: minutes((36 - index) * 10), t: at(index), rh: 45 }));

// ---------- tool definitions
test('every tool is strict: all properties required, no extra properties', () => {
  for (const definition of Object.values(TOOL_DEFINITIONS)) {
    assert.equal(definition.strict, true, definition.name);
    assert.equal(definition.input_schema.additionalProperties, false, definition.name);
    assert.deepEqual(definition.input_schema.required, Object.keys(definition.input_schema.properties), definition.name);
  }
  assert.ok(INVESTIGATOR_TOOLS.every((name) => COPILOT_TOOLS.includes(name)));
  assert.ok(!INVESTIGATOR_TOOLS.includes('list_findings'));
});

test('asset ids in the rule-engine formats are recognised', () => {
  assert.deepEqual(assetKind('T-H3-A-05'), { module: 'temperature', sensor: 'T-H3-A-05', hall: 'H3' });
  assert.equal(assetKind('h3-a-05').sensor, 'T-H3-A-05');
  assert.deepEqual(assetKind('UPS-03-S1-B2'), { module: 'battery', tag: 'UPS-03-S1-B2', ups: 'UPS-03', string: 1, block: 2 });
  assert.equal(assetKind('GEN-02').module, 'genset');
  assert.equal(assetKind('PAC-H3-01'), null);
});

// ---------- tools
test('sensor history shows the jump and the flat line that point to a sensor fault', async () => {
  const rows = rackRows((index) => (index < 20 ? 23 + index * 0.01 : 38.5));
  const result = await toolbox({ sensor_history: rows }).execute('get_sensor_history', { asset: 'T-H3-A-05', hours: 6 });
  assert.equal(result.found, true);
  assert.equal(result.largest_step.change_c, 15.31);
  assert.equal(result.longest_flat_run.samples, 17);
  assert.equal(result.temperature_c.max, 38.5);
  assert.ok(result.hourly.length >= 6);
});

test('sensor history clamps the hours and rejects unknown assets', async () => {
  const db = fakeDb({ sensor_history: [] });
  const box = createToolbox({ db, knowledge, now: () => NOW });
  assert.equal((await box.execute('get_sensor_history', { asset: 'T-H3-A-05', hours: 999 })).found, false);
  assert.equal(db.calls[0].params[1], 72);
  await assert.rejects(box.execute('get_sensor_history', { asset: 'PAC-H3-01', hours: 6 }), /Unknown asset/);
});

const hallRows = (selfTemp, othersTemp) => Array.from({ length: 12 }, (_, index) => {
  const position = (index % 6) + 1;
  const row = index < 6 ? 'A' : 'B';
  const isSelf = row === 'A' && position === 5;
  const last = isSelf ? selfTemp : othersTemp;
  return { rack_id: `H3-${row}-0${position}`, sensor_id: `T-H3-${row}-0${position}`, row_label: row, position, is_self: isSelf, avg_t: last, max_t: last, last_t: last, last_rh: 45, alarms_24h: 0 };
});

test('neighbours: one hot rack is "isolated", a warm hall is "zone_wide"', async () => {
  const isolated = await toolbox({ zone_neighbors: hallRows(31, 23) }).execute('get_zone_neighbors', { asset: 'T-H3-A-05' });
  assert.equal(isolated.pattern, 'isolated');
  assert.equal(isolated.self_minus_median_c, 8);
  const zoneWide = await toolbox({ zone_neighbors: hallRows(28, 27.5) }).execute('get_zone_neighbors', { asset: 'T-H3-A-05' });
  assert.equal(zoneWide.pattern, 'zone_wide');
  assert.equal(zoneWide.racks_at_or_above_26_5_c, 11);
});

const batteryRuns = () => ['Q3-2025', 'Q4-2025', 'Q1-2026', 'Q2-2026'].flatMap((quarter, quarterNo) => [1, 2, 3].map((block) => ({
  created_at: '2026-12-01T00:00:00Z',
  report: { quarter, ups_id: 'UPS-03', string_no: 1, block_no: block, internal_resistance_mohm: block === 2 ? 3 + quarterNo * 0.6 : 3, voltage_v: 13.6, room_temperature_c: 25 },
})));

test('battery: block history against its baseline and against the string', async () => {
  const box = toolbox({ battery_reports: batteryRuns() });
  const history = await box.execute('get_sensor_history', { asset: 'UPS-03-S1-B2', hours: 24 });
  assert.equal(history.quarters.length, 4);
  assert.equal(history.baseline_internal_resistance_mohm, 3.3);
  assert.equal(history.increase_pct_latest, 45.5);
  const neighbours = await box.execute('get_zone_neighbors', { asset: 'UPS-03-S1-B2' });
  assert.equal(neighbours.self_vs_string_median_pct, 60);
  assert.deepEqual(neighbours.other_blocks_increase_25_pct_or_more, []);
});

test('redundancy: a backup generator with a critical alarm puts the N+1 at risk', async () => {
  const result = await toolbox({ recent_findings: [{ id: 9, created_at: minutes(60), module: 'genset', asset: 'GEN-02', severity: 'CRITICAL', problem_name: 'Tegangan genset' }] })
    .execute('check_redundancy', { asset: 'GEN-01' });
  assert.equal(result.assessment, 'at_risk');
  assert.deepEqual(result.backups.map((unit) => unit.tag), ['GEN-02']);
});

test('redundancy: cooling of a hall without other alarms is intact or needs attention for overdue PM only', async () => {
  const result = await toolbox({ recent_findings: [] }).execute('check_redundancy', { asset: 'T-H3-A-05' });
  assert.equal(result.units.length, 2);
  assert.ok(['intact', 'attention'].includes(result.assessment));
  assert.equal(result.other_racks_with_alarm_24h.length, 0);
});

test('SOP library: full text by document id, excerpts by keyword', async () => {
  const box = toolbox({});
  const byId = await box.execute('search_sop', { query: 'PB-U1, SOP-SEV-01' });
  assert.deepEqual(byId.documents.map((document) => document.id), ['PB-U1', 'SOP-SEV-01']);
  assert.match(byId.documents[0].text, /Langkah/);
  const byKeyword = await box.execute('search_sop', { query: 'kondensasi kelembapan' });
  assert.equal(byKeyword.results[0].id, 'PB-H1');
});

test('similar cases count repeats, reviews and root causes', async () => {
  const rows = [
    { id: 3, created_at: minutes(5000), asset: 'T-H3-A-05', severity: 'WARNING', problem_name: 'Hotspot', playbook_code: 'C1', review_verdict: 'incorrect', review_note: 'sensor', analysis_source: 'claude', acknowledged: true, rca_category: 'sensor', rca_root_cause: 'Sensor drift', rca_status: 'final', same_asset: true },
    { id: 2, created_at: minutes(9000), asset: 'T-H2-B-01', severity: 'WARNING', problem_name: 'Hotspot', playbook_code: 'C1', review_verdict: 'correct', acknowledged: false, same_asset: false },
  ];
  const db = fakeDb({ similar_cases: rows });
  const result = await createToolbox({ db, knowledge, now: () => NOW }).execute('find_similar_cases', { asset: 'T-H3-A-05', playbook_code: 'c1' });
  assert.deepEqual(db.calls[0].params, ['T-H3-A-05', 'temperature', 'C1']);
  assert.equal(result.same_asset_count, 1);
  assert.deepEqual(result.reviews, { correct: 1, incorrect: 1 });
  assert.deepEqual(result.rca_categories, { sensor: 1 });
  assert.equal(result.cases[0].rca.root_cause, 'Sensor drift');
});

test('forecast uses the analytics query of the dashboard and says when there is no trend', async () => {
  const db = fakeDb({ analytics: [{ data: { generated_at: NOW.toISOString(), rack_daily: [], hall_daily: [], hall_now: [], run: null } }] });
  const result = await createToolbox({ db, knowledge, now: () => NOW }).execute('run_forecast', { asset: 'T-H5-B-02' });
  assert.equal(result.hall, 'H5');
  assert.equal(result.hall_prediction, null);
  assert.match(result.note, /No prediction/);
});

// ---------- tool-use loop
/** Fake Claude: returns the given responses in order and records every request. */
function fakeClaude(responses) {
  const requests = [];
  return {
    requests,
    beta: { messages: { create: async (params) => {
      requests.push(JSON.parse(JSON.stringify(params)));
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return { model: params.model, usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 50, cache_creation_input_tokens: 0 }, ...next };
    } } },
  };
}
const toolUse = (...calls) => ({ stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 'x' }, ...calls.map(([id, name, input]) => ({ type: 'tool_use', id, name, input }))] });
const finalText = (text) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });

test('loop: parallel tool calls go back in one user message, usage adds up', async () => {
  const client = fakeClaude([toolUse(['a', 'search_sop', { query: 'PB-C1' }], ['b', 'search_sop', { query: 'SOP-SEV-01' }]), finalText('selesai')]);
  const { text, trace } = await runAgentLoop({
    client, params: { model: 'm', messages: [{ role: 'user', content: 'hi' }] },
    execute: async (name, input) => ({ read: input.query }), maxToolCalls: 8, deadlineAt: Infinity,
  });
  assert.equal(text, 'selesai');
  assert.equal(trace.tool_calls, 2);
  assert.equal(trace.usage.input_tokens, 200);
  const second = client.requests[1].messages;
  assert.equal(second.length, 3);
  assert.equal(second[1].role, 'assistant');
  assert.equal(second[1].content[0].type, 'thinking'); // the assistant turn goes back unchanged
  assert.deepEqual(second[2].content.map((block) => [block.type, block.tool_use_id]), [['tool_result', 'a'], ['tool_result', 'b']]);
});

test('loop: a failing tool is reported to Claude as an error result, not thrown', async () => {
  const client = fakeClaude([toolUse(['a', 'get_sensor_history', { asset: 'X', hours: 1 }]), finalText('ok')]);
  const { trace } = await runAgentLoop({
    client, params: { model: 'm', messages: [{ role: 'user', content: 'hi' }] },
    execute: async () => { throw new Error('Unknown asset'); }, maxToolCalls: 8, deadlineAt: Infinity,
  });
  assert.equal(trace.steps[0].ok, false);
  const result = client.requests[1].messages[2].content[0];
  assert.equal(result.is_error, true);
  assert.match(result.content, /Unknown asset/);
});

test('loop: the tool budget is enforced', async () => {
  const always = () => toolUse([`id${Math.random()}`, 'search_sop', { query: 'PB-C1' }]);
  const client = fakeClaude([always(), always(), always(), always(), always(), always()]);
  await assert.rejects(runAgentLoop({
    client, params: { model: 'm', messages: [{ role: 'user', content: 'hi' }] },
    execute: async () => ({}), maxToolCalls: 2, deadlineAt: Infinity,
  }), (error) => error instanceof AgentError && error.code === 'max_steps' && error.trace.tool_calls === 2);
});

test('loop: refusal and API errors stop the agent and keep the trail', async () => {
  const params = { model: 'm', messages: [{ role: 'user', content: 'hi' }] };
  await assert.rejects(runAgentLoop({ client: fakeClaude([{ stop_reason: 'refusal', content: [] }]), params, execute: async () => ({}), maxToolCalls: 8, deadlineAt: Infinity }),
    (error) => error.code === 'refusal');
  await assert.rejects(runAgentLoop({ client: fakeClaude([toolUse(['a', 'search_sop', { query: 'x' }]), new Error('overloaded')]), params, execute: async () => ({}), maxToolCalls: 8, deadlineAt: Infinity }),
    (error) => error.code === 'api_error' && error.trace.steps.length === 1);
});

// ---------- Investigator Agent
const finding = runItemNode('attach-asset-context.js', {
  module: 'temperature', asset: 'T-H3-A-05', location: 'SRP / L3 / H3-A-05', data_time: '2026-12-12 14:50', severity: 'WARNING',
  playbooks: ['C1'], risk: 'Hotspot', risk_score: 0.4, detected_at: NOW.toISOString(),
  rules: [{ id: 'T-W1', playbook: 'C1', text: 'Inlet 28,1 °C > 27 °C', severity: 'WARNING', source: 'ASHRAE' }], facts: { temperature_c: 28.1 },
});

const agentAnswer = (overrides = {}) => ({
  problem_name: 'Sensor inlet H3-A-05 diduga rusak', playbook_code: 'C1', summary: 'Lonjakan 15 °C tanpa kenaikan di rak tetangga',
  description: 'Suhu inlet melonjak 15 °C dalam 10 menit, rak tetangga tetap 23 °C.',
  immediate_action: { text: 'Ukur suhu inlet dengan termometer terkalibrasi', source: 'SOP-DATA-01' },
  decision: { question: 'Ganti sensor?', options: ['Kalibrasi', 'Tunda'], recommendation: 'Kalibrasi hari ini', source: 'SOP-DATA-01' },
  action_steps: [{ order: 1, text: 'Verifikasi dengan alat ukur terkalibrasi', performer: 'Teknisi shift', source: 'PB-C1' }],
  likely_causes: [{ text: 'Sensor drift', source: 'SOP-DATA-01' }],
  owner: { primary: 'Teknisi shift', escalation: 'Shift Leader', source: 'SOP-SEV-01' },
  autonomy_level: 'L2', expected_output: 'WO kalibrasi',
  cost_estimate: { range_idr: 'Rp0-0,8 juta', items: ['Sensor Rp0,8 juta'], lead_time: '2 minggu', source: 'KAT-HRG-01' },
  impact_if_ignored: 'Alarm palsu berulang', confidence: 'medium', has_enough_context: true, needs_confirmation: [],
  investigation: {
    summary: 'Kemungkinan besar sensor rusak.', sensor_fault_suspected: true, redundancy: 'intact', data_gaps: [],
    evidence: [{ text: 'Lonjakan +15,3 °C dalam 10 menit', source: 'get_sensor_history' }, { text: 'Rak tetangga 23 °C (pola isolated)', source: 'get_zone_neighbors' }],
  },
  ...overrides,
});

test('investigator: request has the tools, the extended schema and fallbacks; answer comes back with the trail', async () => {
  const client = fakeClaude([toolUse(['a', 'search_sop', { query: 'PB-C1' }]), finalText(JSON.stringify(agentAnswer()))]);
  const result = await investigate({ finding, client, knowledge, toolbox: toolbox({}), config: CONFIG, now: () => NOW.getTime() });
  assert.equal(result.ok, true);
  assert.equal(result.analysis.investigation.sensor_fault_suspected, true);
  assert.equal(result.trace.outcome, 'completed');
  assert.equal(result.trace.steps[0].summary, 'Membaca PB-C1');
  const request = client.requests[0];
  assert.deepEqual(request.tools.map((tool) => tool.name), INVESTIGATOR_TOOLS);
  assert.ok(request.output_config.format.schema.required.includes('investigation'));
  assert.ok(request.output_config.format.schema.required.includes('immediate_action'));
  assert.equal(request.fallbacks, 'default');
  assert.deepEqual(request.betas, ['server-side-fallback-2026-07-01']);
  assert.match(request.system[0].text, /INVESTIGATOR AGENT/);
  assert.match(request.messages[0].content, /PB-C1 \[SOP\]/);
  assert.equal(request.model, 'claude-opus-5-5');
});

test('investigator: an answer without the investigation fails, so n8n falls back', async () => {
  const { investigation, ...incomplete } = agentAnswer();
  const result = await investigate({ finding, client: fakeClaude([finalText(JSON.stringify(incomplete))]), knowledge, toolbox: toolbox({}), config: CONFIG, now: () => NOW.getTime() });
  assert.equal(result.ok, false);
  assert.equal(result.trace.outcome, 'failed');
  assert.match(result.error, /investigation/);
});

// ---------- n8n: merge and notify
test('merge: the agent result is used, severity and deadline still come from the SOP matrix', () => {
  const agentResult = { ok: true, analysis: agentAnswer({ severity: 'WATCH' }), trace: { started_at: NOW.toISOString(), model: 'claude-opus-5-5', tool_calls: 4, duration_ms: 31000, usage: { input_tokens: 9000, output_tokens: 1500 }, steps: [{ step: 1, tool: 'get_sensor_history', input: { asset: 'T-H3-A-05', hours: 24 }, ok: true, ms: 12, summary: 's', result_chars: 900 }] } };
  const merged = runItemNode('merge-ai-result.js', agentResult, { nodes: { 'Attach asset & procedures': finding } });
  assert.equal(merged.analysis_source, 'agent');
  assert.equal(merged.analysis.severity, 'WARNING');
  assert.equal(merged.analysis.action_deadline_minutes, 240);
  assert.equal(merged.ai_note, '');
  assert.equal(merged.agent_trace.outcome, 'completed');
  assert.equal(merged.agent_trace.steps[0].result_chars, undefined); // the trail keeps summaries, not raw results
  assert.equal(merged.token_usage.tool_calls, 4);
});

test('merge: when the agent failed, the single Claude call is used and the failure is recorded', () => {
  const claudeResponse = { stop_reason: 'end_turn', usage: { input_tokens: 8000, output_tokens: 2500 }, content: [{ type: 'text', text: JSON.stringify(agentAnswer({ investigation: undefined })) }] };
  const failed = { ok: false, error: 'Claude API: overloaded', trace: { started_at: NOW.toISOString(), tool_calls: 2, steps: [], usage: { input_tokens: 100, output_tokens: 10 } } };
  const merged = runItemNode('merge-ai-result.js', claudeResponse, { nodes: { 'Attach asset & procedures': finding, 'Agent: investigate': failed } });
  assert.equal(merged.analysis_source, 'claude');
  assert.match(merged.ai_note, /AI agent tidak tersedia \(Claude API: overloaded\)\. Memakai analisis satu panggilan Claude\./);
  assert.equal(merged.agent_trace.outcome, 'failed');
  assert.equal(merged.token_usage.agent_usage.input_tokens, 100);
});

test('merge: agent unreachable and no Claude answer ends with the SOP template', () => {
  const merged = runItemNode('merge-ai-result.js', { error: { message: 'connect ECONNREFUSED' } }, { nodes: { 'Attach asset & procedures': finding, 'Agent: investigate': { error: { message: 'connect ECONNREFUSED' } } } });
  assert.equal(merged.analysis_source, 'template');
  assert.match(merged.ai_note, /AI agent tidak tersedia \(connect ECONNREFUSED\).*templat playbook SOP/);
  assert.equal(merged.agent_trace.outcome, 'failed');
});

test('fallback: after a failed agent, the single call is built from the finding, not from the agent answer', () => {
  const failedAgent = { ok: false, error: 'timeout', trace: { steps: [] } };
  const built = runItemNode('build-claude-request.js', failedAgent, { nodes: { 'Attach asset & procedures': finding } });
  assert.equal(built.asset, 'T-H3-A-05');
  assert.match(built.request_body.messages[0].content, /"asset": "T-H3-A-05"/);
  assert.match(built.request_body.messages[0].content, /\[PB-C1\]/);
  const direct = runItemNode('build-claude-request.js', finding, {});
  assert.equal(direct.module, 'temperature');
});

test('merge: agent switched off leaves no trail', () => {
  const merged = runItemNode('merge-ai-result.js', {}, { nodes: { 'Attach asset & procedures': finding } });
  assert.equal(merged.analysis_source, 'template');
  assert.equal(merged.agent_trace, null);
});

test('WhatsApp and email carry the investigation of the agent', () => {
  const merged = runItemNode('merge-ai-result.js', { ok: true, analysis: agentAnswer(), trace: { steps: [] } }, { nodes: { 'Attach asset & procedures': finding } });
  const saved = { ...merged, id: 11, created_at: NOW.toISOString() };
  const message = runItemNode('compose-messages.js', saved, { env: { DASHBOARD_URL: 'http://dashboard' } });
  assert.match(message.whatsapp_text, /\*HASIL INVESTIGASI AI AGENT\*\nKemungkinan besar sensor rusak\.\n⚠ _Dugaan sensor bermasalah/);
  assert.match(message.whatsapp_text, /- Rak tetangga 23 °C \(pola isolated\) _\(get_zone_neighbors\)_/);
  assert.match(message.email_html, /Hasil investigasi AI agent/);
  assert.match(message.email_html, /Saran AI agent \(Claude, investigasi dengan data hanya-baca\)/);
});

// ---------- copilot input
test('copilot: history is trimmed and must end with a question', () => {
  const history = validateMessages([{ role: 'assistant', content: 'halo' }, { role: 'user', content: '  alarm hari ini?  ' }]);
  assert.deepEqual(history, [{ role: 'user', content: 'alarm hari ini?' }]);
  assert.throws(() => validateMessages([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]), /terakhir/);
  assert.throws(() => validateMessages([]), /kosong/);
});

// ---------- wiring and guardrails
test('pipeline: agent path with fallback to the single call, trail saved with the finding', () => {
  const workflow = JSON.parse(fs.readFileSync(path.join(ROOT, 'n8n', 'workflows', 'ews-pipeline.json'), 'utf8'));
  const next = (name, output = 0) => (workflow.connections[name].main[output] || []).map((link) => link.node);
  assert.deepEqual(next('Attach asset & procedures'), ['Agent enabled?']);
  assert.deepEqual(next('Agent enabled?', 0), ['Agent: investigate']);
  assert.deepEqual(next('Agent enabled?', 1), ['Build Claude request']);
  assert.deepEqual(next('Agent succeeded?', 0), ['Merge AI result']);
  assert.deepEqual(next('Agent succeeded?', 1), ['Build Claude request']);
  const agentNode = workflow.nodes.find((node) => node.name === 'Agent: investigate');
  assert.equal(agentNode.onError, 'continueRegularOutput');
  assert.match(workflow.nodes.find((node) => node.name === 'Save finding').parameters.query, /INSERT INTO agent_traces/);
});

test('guardrails: the agent role reads views only, /investigate is not exposed by nginx', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'db', 'agent.sql'), 'utf8');
  assert.match(sql, /GRANT SELECT ON ALL TABLES IN SCHEMA agent TO ews_agent/);
  assert.match(sql, /default_transaction_read_only = on/);
  assert.doesNotMatch(sql, /GRANT (INSERT|UPDATE|DELETE|ALL)/i);
  assert.doesNotMatch(sql, /VIEW agent\.(customers|customer_reports|procedure_logs|document_approvals)/);
  const nginx = fs.readFileSync(path.join(ROOT, 'dashboard', 'nginx.conf'), 'utf8');
  assert.doesNotMatch(nginx, /rewrite[^\n]*investigate/);
  assert.match(nginx, /location = \/api\/agent\/copilot \{\n\s+limit_req zone=ews_copilot/);
});
