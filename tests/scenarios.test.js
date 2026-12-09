// End-to-end check of the simulator and the rule engine: every scenario (3^4 combinations) must give the
// expected level per subsystem, with no alarm on healthy assets. Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const { runCodeNode, detect, RACK_INVENTORY } = require('./helpers.js');

const LEVELS = ['normal', 'warning', 'critical'];
// Scenario level per severity: EMERGENCY/CRITICAL -> critical, WARNING -> warning; WATCH and CHECK are early or data signals.
const levelOf = (severities) => (severities.some((severity) => severity === 'CRITICAL' || severity === 'EMERGENCY') ? 'critical'
  : severities.includes('WARNING') ? 'warning' : 'normal');

for (const temperature of LEVELS) for (const humidity of LEVELS) for (const battery of LEVELS) for (const genset of LEVELS) {
  const scenario = { temperature, humidity, battery, genset };
  test(`scenario ${JSON.stringify(scenario)}`, () => {
    const payload = runCodeNode('generate-simulation-data.js', { body: { scenario }, racks: RACK_INVENTORY })[0];
    const findings = detect(payload);
    const faulty = payload.scenario.faulty_assets;
    const severitiesOf = (asset, playbooks) => findings.filter((finding) => finding.asset === asset)
      .flatMap((finding) => finding.rules.filter((rule) => playbooks.includes(rule.playbook))).map((rule) => rule.severity);

    assert.deepEqual({
      temperature: levelOf(severitiesOf(`T-${faulty.temperature_rack}`, ['C1', 'C3'])),
      humidity: levelOf(severitiesOf(`T-${faulty.humidity_rack}`, ['H1', 'H2'])),
      battery: levelOf(findings.filter((finding) => finding.module === 'battery').map((finding) => finding.severity)),
      genset: levelOf(findings.filter((finding) => finding.module === 'genset').map((finding) => finding.severity)),
    }, scenario);

    const expectedRacks = [temperature !== 'normal' && faulty.temperature_rack, humidity !== 'normal' && faulty.humidity_rack]
      .filter(Boolean).map((rackId) => `T-${rackId}`);
    const falseAlarms = findings.filter((finding) => (finding.module === 'temperature' && !expectedRacks.includes(finding.asset))
      || (finding.module === 'battery' && (battery === 'normal' || !finding.asset.endsWith(`B${faulty.battery_block}`))
          // blocks aged on purpose (gradual degradation) may show an early WATCH, nothing more
          && !(finding.severity === 'WATCH' && (faulty.ageing_blocks || []).some((block) => finding.asset.endsWith(`B${block}`))))
      || (finding.module === 'genset' && (genset === 'normal' || finding.asset !== faulty.genset)));
    assert.deepEqual(falseAlarms.map((finding) => `${finding.asset}: ${finding.rules.map((rule) => rule.id)}`), []);
  });
}
