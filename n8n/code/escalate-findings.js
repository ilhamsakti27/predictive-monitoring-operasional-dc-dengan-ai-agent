// Escalation of alarms nobody responded to (SOP-SEV-01, ladder L1-L5 in n8n/knowledge/escalation.json).
// Input: one row of "Load unanswered findings": { id, severity, created_at, location, asset, analysis, data_source,
// escalated_levels: [2, 3] }. Runs every 5 minutes. Output: the levels that are now due and not yet recorded, and the
// message for the highest of them (one message, even if the job was down and several levels became due at once).
// ESCALATION_NOTIFY: 'off' (default) records the escalation on the ticket only; 'on' also sends WhatsApp and email to
// ESCALATION_WA_L<n> / ESCALATION_EMAIL_L<n> (falling back to WA_CHAT_ID / EMAIL_TO). Escalations that became due more
// than notify_stale_minutes ago are recorded without a message, so a restart never floods the group.
const POLICY = /* @json:escalation.json */ [];
const finding = $json;
const now = new Date($json.now || Date.now());
const severity = finding.severity === 'CHECK' ? 'SENSOR_CHECK' : finding.severity;
const rule = POLICY.severity?.[severity];
const roleOf = (level) => POLICY.levels.find((item) => item.level === level)?.role || `L${level}`;

/** Levels of the ladder with the time each becomes due (the first level is due at detection). */
function ladder() {
  if (!rule) return [];
  const createdAt = new Date(finding.created_at).getTime();
  return Array.from({ length: rule.max - rule.start + 1 }, (_, index) => ({
    level: rule.start + index,
    role: roleOf(rule.start + index),
    due_at: new Date(createdAt + index * rule.step_minutes * 60000).toISOString(),
  }));
}

const recorded = new Set((finding.escalated_levels || []).map(Number));
// The first level is the detection notification itself (pipeline); only higher levels are escalations.
const dueLevels = ladder().slice(1).filter((step) => !recorded.has(step.level) && new Date(step.due_at) <= now);
if (!dueLevels.length) return { json: { finding_id: finding.id, levels: [], notify: null } };

const top = dueLevels[dueLevels.length - 1];
const minutesOpen = Math.round((now - new Date(finding.created_at)) / 60000);
const stale = (now - new Date(top.due_at)) / 60000 > (POLICY.notify_stale_minutes || 30);
const notifyOn = String($env.ESCALATION_NOTIFY || 'off').toLowerCase() === 'on';
const severityLabel = { EMERGENCY: 'DARURAT', CRITICAL: 'KRITIS', WARNING: 'WASPADA', SENSOR_CHECK: 'CEK SENSOR', WATCH: 'PANTAU' }[severity] || severity;
const analysis = finding.analysis || {};
const dashboardUrl = $env.DASHBOARD_URL || 'http://localhost:8080';
const link = `${dashboardUrl}/monitoring?finding=${finding.id}`;
const clock = (value) => `${new Date(value).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(' pukul', '')} WIB`;
const simulated = finding.data_source === 'simulation' ? '\n_Data simulasi_' : '';
const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const whatsappText = [
  `*⏫ ESKALASI L${top.level} · ${top.role}*`,
  `Alarm *${severityLabel}* belum ditanggapi selama ${minutesOpen} menit.`,
  '',
  `*${analysis.problem_name || finding.asset}*`,
  `${finding.location || finding.asset}`,
  `Terdeteksi ${clock(finding.created_at)} · batas respons ${analysis.action_due_at ? clock(analysis.action_due_at) : (analysis.action_deadline || '-')}`,
  '',
  `Tanggapi di tiket: ${link}`,
].join('\n') + simulated;
const emailHtml = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:21px;color:#1d1d1f">
<p style="margin:0 0 6px;font-weight:600;color:#d70015">Eskalasi L${top.level} · ${escapeHtml(top.role)}</p>
<p style="margin:0 0 12px">Alarm <b>${severityLabel}</b> belum ditanggapi selama ${minutesOpen} menit.</p>
<p style="margin:0 0 4px"><b>${escapeHtml(analysis.problem_name || finding.asset)}</b></p>
<p style="margin:0 0 12px;color:#6e6e73">${escapeHtml(finding.location || finding.asset)} · terdeteksi ${clock(finding.created_at)}</p>
<p style="margin:0 0 12px"><a href="${link}">Buka tiket dan tanggapi</a></p>
${simulated ? '<p style="margin:0;color:#6e6e73"><i>Data simulasi</i></p>' : ''}</div>`;

const target = (kind, fallback) => String($env[`ESCALATION_${kind}_L${top.level}`] || fallback || '').trim();
const send = notifyOn && !stale;
const notify = send ? {
  whatsapp_chat_id: target('WA', $env.WA_CHAT_ID),
  whatsapp_text: whatsappText,
  email_to: target('EMAIL', $env.EMAIL_TO),
  email_from: $env.EMAIL_FROM || 'ews@neutradc.local',
  email_subject: `[ESKALASI L${top.level}] ${severityLabel}: ${analysis.problem_name || finding.asset}`,
  email_html: emailHtml,
} : null;
const channels = notify ? ['whatsapp', 'email'].filter((channel) => (channel === 'whatsapp' ? notify.whatsapp_chat_id : notify.email_to)) : [];

return { json: {
  finding_id: finding.id,
  levels: dueLevels.map((step) => ({
    level: step.level, role: step.role, due_at: step.due_at,
    // Only the highest level gets a message; lower ones that were skipped are recorded for the audit trail.
    notified: step.level === top.level ? { mode: notifyOn ? 'on' : 'off', channels, stale } : { mode: 'skipped' },
  })),
  notify,
} };
