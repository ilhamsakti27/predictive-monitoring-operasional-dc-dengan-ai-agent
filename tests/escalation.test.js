// Response and escalation (SOP-SEV-01, L1-L5), CSV export, document approval and the live-report branding guard.
// Run: node --test "tests/*.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { runItemNode } = require('./helpers');
const POLICY = require('../n8n/knowledge/escalation.json');

const CREATED = '2026-12-10T03:00:00Z';
const at = (minutes) => new Date(Date.parse(CREATED) + minutes * 60000).toISOString();
const finding = (overrides = {}) => ({
  id: 41, severity: 'CRITICAL', created_at: CREATED, location: 'SRP / L3 / H3-B-06', asset: 'T-H3-B-06', data_source: 'simulation',
  analysis: { problem_name: 'Hotspot inlet rak H3-B-06', action_due_at: at(15) }, escalated_levels: [], ...overrides,
});
const escalate = (row, env = {}) => runItemNode('escalate-findings.js', row, { env });

test('the dashboard mirror of the escalation policy matches n8n/knowledge/escalation.json', async () => {
  const { ESCALATION } = await import(pathToFileURL(path.join(__dirname, '..', 'dashboard', 'src', 'data', 'escalation.js')).href);
  assert.deepEqual(ESCALATION.levels, POLICY.levels);
  assert.deepEqual(ESCALATION.severity, POLICY.severity);
});

test('nothing is due before one response time; then the next level, one at a time', () => {
  assert.deepEqual(escalate(finding({ now: at(14) })).levels, []);
  const first = escalate(finding({ now: at(16) }));
  assert.deepEqual(first.levels.map((step) => step.level), [2]);           // CRITICAL: L1 at detection, L2 after 15 min
  assert.equal(first.levels[0].role, 'Shift Leader');
  const recorded = escalate(finding({ now: at(31), escalated_levels: [2] }));
  assert.deepEqual(recorded.levels.map((step) => step.level), [3]);
});

test('highest level per severity: CRITICAL stops at L4, EMERGENCY starts at L2 and reaches L5, WATCH never escalates', () => {
  assert.deepEqual(escalate(finding({ now: at(600) })).levels.map((step) => step.level), [2, 3, 4]);
  assert.deepEqual(escalate(finding({ severity: 'EMERGENCY', now: at(600) })).levels.map((step) => step.level), [3, 4, 5]);
  assert.deepEqual(escalate(finding({ severity: 'WATCH', now: at(6000) })).levels, []);
  assert.deepEqual(escalate(finding({ severity: 'WARNING', now: at(239) })).levels, []);
});

test('after a long gap only the highest new level gets a message; the skipped ones are recorded', () => {
  const result = escalate(finding({ now: at(46) }), { ESCALATION_NOTIFY: 'on', WA_CHAT_ID: '120363000000000000@g.us', EMAIL_TO: 'ops@example.test' });
  assert.deepEqual(result.levels.map((step) => step.notified.mode), ['skipped', 'skipped', 'on']);
  assert.match(result.notify.whatsapp_text, /ESKALASI L4/);
  assert.match(result.notify.whatsapp_text, /belum ditanggapi selama 46 menit/);
  assert.match(result.notify.whatsapp_text, /monitoring\?finding=41/);
  assert.match(result.notify.email_subject, /^\[ESKALASI L4\] KRITIS:/);
});

test('notifications are off by default, stale escalations are never sent, and per-level recipients win', () => {
  const off = escalate(finding({ now: at(16) }), { WA_CHAT_ID: 'x@g.us' });
  assert.equal(off.notify, null);
  assert.equal(off.levels[0].notified.mode, 'off');
  const stale = escalate(finding({ now: at(45 + POLICY.notify_stale_minutes + 5) }), { ESCALATION_NOTIFY: 'on', WA_CHAT_ID: 'x@g.us' });
  assert.equal(stale.notify, null);                                         // a restart does not flood the group
  const routed = escalate(finding({ now: at(16) }), { ESCALATION_NOTIFY: 'on', WA_CHAT_ID: 'group@g.us', ESCALATION_WA_L2: 'leader@c.us', EMAIL_TO: 'all@example.test' });
  assert.equal(routed.notify.whatsapp_chat_id, 'leader@c.us');
  assert.equal(routed.notify.email_to, 'all@example.test');
});

test('ladder on the dashboard: notified, escalated, stopped by a response, pending', async () => {
  const { escalationLadder } = await import(pathToFileURL(path.join(__dirname, '..', 'dashboard', 'src', 'data', 'escalation.js')).href);
  const ladder = escalationLadder({ ...finding(), events: [{ event: 'escalate', level: 2, recorded_at: at(16) }, { event: 'ack', actor: 'Budi', recorded_at: at(20) }] });
  assert.deepEqual(ladder.map((step) => [step.level, step.state]), [[1, 'notified'], [2, 'escalated'], [3, 'stopped'], [4, 'stopped']]);
  const open = escalationLadder({ ...finding(), events: [] });
  assert.deepEqual(open.map((step) => step.state), ['notified', 'pending', 'pending', 'pending']);
});

test('CSV export: RFC 4180 quoting, UTF-8 BOM, site-time columns, and errors as 400', () => {
  const result = runItemNode('build-csv.js', { dataset: 'rca', from_wib: '2026-12-01', to_wib: '2026-12-09', rows: [
    { finding_id: 41, asset: 'T-H3-B-06', whys: ['Filter PAC kotor', 'PM terlambat, "jadwal" tidak tercatat'], root_cause: 'Jadwal PM, tidak di CMMS', status: 'final' },
  ] });
  assert.equal(result.status, 200);
  assert.ok(result.csv.startsWith('﻿finding_id,asset,severity,detected_at_wib,category,whys'));
  assert.match(result.csv, /"Filter PAC kotor > PM terlambat, ""jadwal"" tidak tercatat"/);
  assert.match(result.csv, /"Jadwal PM, tidak di CMMS"/);
  assert.equal(result.file_name, 'ews-rca-2026-12-01_2026-12-09.csv');
  assert.deepEqual(runItemNode('build-csv.js', { dataset: 'readings', error: 'readings need a hall or a sensor_id' }), { error: 'readings need a hall or a sensor_id', status: 400 });
  assert.equal(runItemNode('build-csv.js', { dataset: 'secrets', rows: [] }).status, 400);
});

test('document approval: only the current revision of a controlled document, by an allowed role, after confirming', () => {
  const check = (body) => runItemNode('check-document-approval.js', { body });
  const valid = check({ document_id: 'PB-C3', revision: '0.1', approver: ' Andi ', role: 'UMRO Lead', confirmed: true });
  assert.deepEqual(valid, { document_id: 'PB-C3', revision: '0.1', approver: 'Andi', role: 'UMRO Lead', note: null });
  assert.match(check({ document_id: 'PB-C3', revision: '0.2', approver: 'Andi', role: 'UMRO Lead', confirmed: true }).error, /not the current revision 0.1/);
  assert.match(check({ document_id: 'PB-C3', revision: '0.1', approver: 'Andi', role: 'Teknisi', confirmed: true }).error, /role must be one of/);
  assert.match(check({ document_id: 'PB-C3', revision: '0.1', approver: 'Andi', role: 'UMRO Lead' }).error, /confirm/);
  assert.match(check({ document_id: 'KAT-HRG-01', revision: '0.1', approver: 'Andi', role: 'UMRO Lead', confirmed: true }).error, /not under document control/);
});

test('the document list carries the approval of the current revision', () => {
  const source = require('node:fs').readFileSync(path.join(__dirname, '..', 'n8n', 'code', 'list-documents.js'), 'utf8')
    .replace(/\/\* @json:([\w.-]+) \*\/ \[\]/g, (_, name) => require('node:fs').readFileSync(path.join(__dirname, '..', 'n8n', 'knowledge', name), 'utf8'));
  const run = (approvals) => new Function('$input', source)({ first: () => ({ json: { approvals } }) })[0].json.documents;
  const pending = run([]).find((document) => document.id === 'PB-C3');
  assert.deepEqual(pending.control, { revision: '0.1', approval: null, status: 'pending' });
  const approved = run([{ document_id: 'PB-C3', revision: '0.1', approver: 'Andi', role: 'UMRO Lead' }]).find((document) => document.id === 'PB-C3');
  assert.equal(approved.control.status, 'approved');
  assert.equal(run([]).find((document) => document.id === 'KAT-HRG-01').control, undefined);
});
