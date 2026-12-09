// Asset register (SOP-AST-01) and automatic procedures (SOP-PROC-01) attached to every finding.
// Run: node --test "tests/*.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const { runItemNode } = require('./helpers');
const register = require('../n8n/knowledge/assets.json');
const documents = require('../n8n/knowledge/documents.json');

const documentIds = new Set(documents.map((document) => document.id));
const DETECTED_AT = '2026-12-09T03:00:00.000Z';

/** A finding as the rule engine emits it, run through "Attach asset & procedures". */
const attach = (finding) => runItemNode('attach-asset-context.js', { detected_at: DETECTED_AT, rules: [], facts: {}, ...finding });
const temperatureFinding = (severity) => attach({ module: 'temperature', asset: 'T-H3-A-05', location: 'SRP / L3 / H3-A-05', severity, playbooks: ['C1'] });
const roles = (finding) => finding.procedures.map((procedure) => `${procedure.role}:${procedure.id}`);

test('every asset uses a known model, and every datasheet and PM procedure exists', () => {
  const tags = register.assets.map((asset) => asset.tag).filter(Boolean);
  assert.equal(new Set(tags).size, tags.length, 'asset tags are unique');
  for (const asset of register.assets) assert.ok(register.models[asset.model], `${asset.tag || asset.tag_pattern}: model ${asset.model}`);
  for (const [id, model] of Object.entries(register.models)) {
    if (model.datasheet) assert.ok(documentIds.has(model.datasheet), `${id}: datasheet ${model.datasheet}`);
    if (model.maintenance.procedure) assert.ok(documentIds.has(model.maintenance.procedure), `${id}: PM procedure`);
    assert.ok(model.design_life_years > 0, `${id}: design life`);
  }
  for (const asset of register.assets.filter((item) => item.parent)) assert.ok(tags.includes(asset.parent), `${asset.tag}: parent`);
});

test('every EOP has the minimum structure of SOP-PROC-01', () => {
  const required = ['Kondisi pemicu EOP', 'Peran', 'Keselamatan', 'Langkah', 'Komunikasi & eskalasi', 'Kriteria selesai', 'Pasca-insiden', 'Kontrol dokumen'];
  for (const document of documents.filter((item) => item.type === 'EOP')) {
    const titles = (document.sections || []).map((section) => section.title);
    assert.deepEqual(required.filter((title) => !titles.includes(title)), [], document.id);
  }
});

test('battery block: the block and its UPS, with age against design life', () => {
  const finding = attach({ module: 'battery', asset: 'UPS-03-S1-B3', location: 'UPS-03 string 1 blok 3', severity: 'CRITICAL', playbooks: ['U1'] });
  const [block, ups] = finding.asset_profile.items;
  assert.deepEqual([block.role, block.tag, ups.role, ups.tag], ['battery_block', 'UPS-03-S1-B3', 'ups', 'UPS-03']);
  assert.equal(`${block.manufacturer} ${block.model}`, 'EnerRocket ESC 150-12');
  assert.equal(block.unit_price_idr, 7000000);
  assert.equal(block.lifecycle.design_life_years, 10);
  assert.equal(block.lifecycle.age_years, 7.1);      // commissioned 2019-11
  assert.equal(block.lifecycle.status, 'plan');      // 71 % of design life
  assert.equal(block.lifecycle.end_of_life, '2029-11');
  assert.equal(block.warranty.active, false);
});

test('temperature: the cooling units of the hall and the rack sensor', () => {
  const finding = temperatureFinding('WARNING');
  assert.deepEqual(finding.asset_profile.items.map((item) => `${item.role}:${item.tag}`), ['cooling:PAC-H3-01', 'cooling:PAC-H3-02', 'sensor:T-H3-A-05']);
  assert.equal(finding.asset_profile.items[1].maintenance.overdue, true); // PAC-H3-02 missed its monthly PM
  assert.equal(finding.asset_profile.items[0].maintenance.overdue, false);
});

test('generator: the unit and its N+1 partner, from the public Cummins datasheet', () => {
  const finding = attach({ module: 'genset', asset: 'GEN-01', location: 'GEN-01', severity: 'WARNING', playbooks: [] });
  assert.deepEqual(finding.asset_profile.items.map((item) => `${item.role}:${item.tag}`), ['genset:GEN-01', 'genset_backup:GEN-02']);
  const [unit] = finding.asset_profile.items;
  assert.equal(`${unit.manufacturer} ${unit.model}`, 'Cummins C1250 D5 P');
  assert.equal(unit.datasheet, 'DS-GEN-C1250');
  assert.equal(unit.data_status, 'datasheet');
  assert.deepEqual(roles(finding), ['response:SOP-GEN-01']);
});

test('procedures follow the severity: card only, EOP on standby, EOP to run now', () => {
  assert.deepEqual(roles(temperatureFinding('WARNING')), ['response:PB-C1']);
  assert.deepEqual(roles(temperatureFinding('CRITICAL')), ['response:PB-C1', 'eop_standby:PB-C3']);
  assert.deepEqual(roles(temperatureFinding('EMERGENCY')), ['eop_active:PB-C3', 'response:PB-C1']);
  const standby = temperatureFinding('CRITICAL').procedures[1];
  assert.match(standby.trigger, /32 °C/);
});

test('the generator EOP is chosen on CRITICAL and carries the fuel autonomy step', () => {
  const finding = attach({ module: 'genset', asset: 'GEN-02', severity: 'CRITICAL', playbooks: [] });
  assert.deepEqual(roles(finding), ['response:SOP-GEN-01', 'eop_standby:EOP-GEN-02']);
  const steps = documents.find((document) => document.id === 'EOP-GEN-02').sections.find((section) => section.title === 'Langkah').steps;
  assert.ok(steps.some((step) => step.includes('251,8 L/jam')));
});

test('battery temperature: the U3 card is itself the EOP and is listed once', () => {
  const battery = (severity) => attach({ module: 'battery', asset: 'UPS-03-S1-B1', severity, playbooks: ['U3'] });
  assert.deepEqual(roles(battery('CRITICAL')), ['eop_standby:PB-U3']);
  assert.deepEqual(roles(battery('EMERGENCY')), ['eop_active:PB-U3']);
  assert.deepEqual(roles(battery('WARNING')), ['response:PB-U3']);
});

test('sensor fault: the data quality SOP only', () => {
  assert.deepEqual(roles(temperatureFinding('CHECK')), ['response:SOP-DATA-01']);
});

test('WhatsApp and email show the procedures and the asset record', () => {
  const finding = attach({ module: 'battery', asset: 'UPS-03-S1-B3', location: 'UPS-03 string 1 blok 3', severity: 'CRITICAL', playbooks: ['U1'], risk_score: 0.8, data_time: 'Q4-2026' });
  const analysis = runItemNode('merge-ai-result.js', {}, { nodes: { 'Build Claude request': finding } }).analysis;
  const saved = { ...finding, id: 7, created_at: DETECTED_AT, analysis, analysis_source: 'template' };
  const message = runItemNode('compose-messages.js', saved, { env: { DASHBOARD_URL: 'http://dashboard' } });
  assert.match(message.whatsapp_text, /\*PROSEDUR\*\n- Respons alarm: \*PB-U1\*.*\n- EOP siaga: \*PB-U4\*/);
  assert.match(message.whatsapp_text, /Blok terdampak: \*UPS-03-S1-B3\* · EnerRocket ESC 150-12\n {4}_umur 7,1\/10 th \(71 %, rencanakan ganti\)/);
  assert.match(message.whatsapp_text, /KHS Rp7\.000\.000 · lead time 45 hari/);
  assert.match(message.email_html, /href="http:\/\/dashboard\/documents\?id=PB-U4"/);
});

test('template fallback starts the active EOP first', () => {
  const finding = temperatureFinding('EMERGENCY');
  const analysis = runItemNode('merge-ai-result.js', {}, { nodes: { 'Build Claude request': { ...finding, risk: 'x' } } }).analysis;
  assert.match(analysis.immediate_action.text, /^Jalankan PB-C3 sekarang/);
  assert.equal(analysis.immediate_action.source, 'PB-C3');
});
