// Escalation ladder L1-L5 (SOP-SEV-01). Mirror of n8n/knowledge/escalation.json: tests/escalation.test.js checks
// that both are the same. An alarm starts at `start`; while nobody responds, the next level is due after each
// `step_minutes`, up to `max`.
export const ESCALATION = {
  levels: [
    { level: 1, role: 'Teknisi shift', role_en: 'Shift technician' },
    { level: 2, role: 'Shift Leader', role_en: 'Shift Leader' },
    { level: 3, role: 'UMRO Lead', role_en: 'UMRO Lead' },
    { level: 4, role: 'Site Manager (Manajer Operasi DC)', role_en: 'Site Manager (DC Operations Manager)' },
    { level: 5, role: 'Head of DC Operations dan Service Delivery', role_en: 'Head of DC Operations and Service Delivery' },
  ],
  severity: {
    EMERGENCY: { start: 2, max: 5, step_minutes: 5 },
    CRITICAL: { start: 1, max: 4, step_minutes: 15 },
    WARNING: { start: 1, max: 3, step_minutes: 240 },
    SENSOR_CHECK: { start: 1, max: 2, step_minutes: 240 },
    WATCH: { start: 1, max: 1, step_minutes: 1440 },
  },
};

/**
 * The ladder of one finding: every level with the time it is (or was) due and its state.
 * state: 'notified' (first level, at detection) | 'escalated' (recorded) | 'pending' (due later) | 'stopped' (responded first)
 */
export function escalationLadder(finding) {
  const rule = ESCALATION.severity[finding.severity];
  if (!rule) return [];
  const events = finding.events || [];
  const ack = events.find((event) => event.event === 'ack');
  const respondedAt = [ack?.recorded_at, finding.reviewed_at, (finding.procedure_log || [])[0]?.recorded_at]
    .filter(Boolean).map((value) => new Date(value).getTime()).sort((a, b) => a - b)[0] ?? null;
  const createdAt = new Date(finding.created_at).getTime();
  return Array.from({ length: rule.max - rule.start + 1 }, (_, index) => {
    const level = rule.start + index;
    const dueAt = createdAt + index * rule.step_minutes * 60000;
    const recorded = events.find((event) => event.event === 'escalate' && event.level === level);
    const state = index === 0 ? 'notified' : recorded ? 'escalated' : respondedAt != null && respondedAt <= dueAt ? 'stopped' : 'pending';
    return { level, role: ESCALATION.levels[level - 1], due_at: new Date(dueAt).toISOString(), recorded_at: recorded?.recorded_at || null, notified: recorded?.notified || null, state };
  });
}
