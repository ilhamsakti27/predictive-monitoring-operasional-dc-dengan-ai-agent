// Composes the WhatsApp and email messages from one saved `findings` row (output of "Save finding").
// Recipients and the dashboard link come from .env: WA_CHAT_ID, EMAIL_TO, EMAIL_FROM, DASHBOARD_URL.
// Message text is Indonesian because on-shift technicians read it.
const finding = $json;
const analysis = finding.analysis;
const dashboardUrl = $env.DASHBOARD_URL || 'http://localhost:8080';
const findingUrl = `${dashboardUrl}/monitoring?finding=${finding.id}`;
// Severity levels of SOP UMRO v2 §3.
const severityLabel = { EMERGENCY: 'DARURAT', CRITICAL: 'KRITIS', WARNING: 'WASPADA', WATCH: 'PANTAU', SENSOR_CHECK: 'CEK SENSOR' }[analysis.severity] || analysis.severity;
const playbook = analysis.playbook_code && analysis.playbook_code !== '-' ? ` · playbook ${analysis.playbook_code}` : '';
const immediateAction = analysis.immediate_action ? `${analysis.immediate_action.text} [${analysis.immediate_action.source}]` : '';
const decision = analysis.decision ? `${analysis.decision.recommendation} [${analysis.decision.source}]` : '';
// Site time (WIB), e.g. "Sab, 6 Des 2026 14.32 WIB".
const formatSiteTime = (value) => `${new Date(value).toLocaleString('id-ID', {
  timeZone: 'Asia/Jakarta', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
}).replace(' pukul', '')} WIB`;
const detectedAt = formatSiteTime(finding.created_at);
const deadline = analysis.action_due_at ? `${formatSiteTime(analysis.action_due_at)} · ${analysis.action_deadline}` : analysis.action_deadline;
// Investigation of the AI agent (analysis_source 'agent'): conclusion and the evidence it checked.
const investigation = finding.analysis_source === 'agent' ? analysis.investigation : null;
const REDUNDANCY_LABEL = { intact: 'utuh', attention: 'perlu perhatian', at_risk: 'BERISIKO', unknown: 'belum diperiksa' };
const recommendationSource = { agent: 'AI agent (Claude, investigasi dengan data hanya-baca)', claude: 'AI (Claude)' }[finding.analysis_source] || 'templat SOP';
const investigationLines = investigation ? [
  investigation.summary,
  ...(investigation.sensor_fault_suspected ? ['⚠ _Dugaan sensor bermasalah: verifikasi dengan alat ukur terkalibrasi. Severity tetap dari rule engine._'] : []),
  ...(investigation.evidence || []).slice(0, 4).map((item) => `- ${item.text} _(${item.source})_`),
  `_Redundansi: ${REDUNDANCY_LABEL[investigation.redundancy] || investigation.redundancy}_`,
] : [];

// ---------- WhatsApp
// Scannable on a phone: urgent facts first, one titled block per section, WhatsApp markup only
// (*bold*, _italic_, "> " quote, "- " list). Sources are listed once at the end instead of after every line.
const SEVERITY_MARK = { EMERGENCY: '🔴', CRITICAL: '🔴', WARNING: '🟠', WATCH: '🟡', SENSOR_CHECK: '🟣' };
const siteDate = (value) => new Date(value).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const siteClock = (value) => `${new Date(value).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })} WIB`;
const dueAt = analysis.action_due_at;
const responseTime = String(analysis.action_deadline || '').replace(/\s*\(.*\)$/, '');
const sources = [...new Set([
  analysis.immediate_action?.source, analysis.decision?.source,
  ...analysis.action_steps.map((step) => step.source), ...analysis.likely_causes.map((cause) => cause.source),
].filter(Boolean).flatMap((source) => String(source).split(/[;,]\s*/)).map((source) => source.trim()).filter(Boolean))];
const section = (title, lines) => (lines.length ? ['', `*${title}*`, ...lines] : []);

// Procedures (SOP-PROC-01) and asset record (SOP-AST-01) from "Attach asset & procedures"; empty on older findings.
const procedures = finding.procedures || [];
const assetItems = (finding.asset_profile?.items || []).slice(0, 3);
const shortTitle = (procedure) => procedure.title.replace(/^Playbook \w+: /, '');
const ROLE_LABEL = {
  response: 'Respons alarm', eop_active: 'JALANKAN SEKARANG', eop_standby: 'EOP siaga',
  battery_block: 'Blok terdampak', ups: 'UPS induk', genset: 'Genset terdampak', genset_backup: 'Genset cadangan',
  cooling: 'Pendingin hall', sensor: 'Sensor',
};
const LIFE_NOTE = { plan: 'rencanakan ganti', end: 'akhir umur pakai' };
const rupiah = (value) => `Rp${Number(value).toLocaleString('id-ID')}`;
const decimal = (value) => String(value).replace('.', ',');
const siteDay = (value) => new Date(`${value}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
/** "Umur 7,1/10 th (71 %, rencanakan ganti) · PM terlambat (8 Nov 2026) · KHS Rp7.000.000 · lead time 45 hari" */
function assetFacts(item) {
  const life = item.lifecycle;
  return [
    life && `umur ${decimal(life.age_years)}/${life.design_life_years} th (${[`${life.life_used_pct} %`, LIFE_NOTE[life.status]].filter(Boolean).join(', ')})`,
    item.maintenance?.next && (item.maintenance.overdue ? `PM terlambat (${siteDay(item.maintenance.next)})` : `PM berikut ${siteDay(item.maintenance.next)}`),
    item.unit_price_idr && `KHS ${rupiah(item.unit_price_idr)}`,
    item.unit_price_idr && item.lead_time && `lead time ${item.lead_time}`,
  ].filter(Boolean).join(' · ');
}
const procedureLines = procedures.flatMap((procedure) => (procedure.role === 'eop_active'
  ? [`▶ *${ROLE_LABEL.eop_active}: ${procedure.id}* ${shortTitle(procedure)}`]
  : [`- ${ROLE_LABEL[procedure.role]}: *${procedure.id}* ${shortTitle(procedure)}`, ...(procedure.trigger ? [`    _Jalankan bila: ${procedure.trigger}_`] : [])]));
const assetLines = assetItems.flatMap((item) => [
  `- ${ROLE_LABEL[item.role] || item.role}: *${item.tag}* · ${[item.manufacturer, item.model].filter(Boolean).join(' ')}`,
  ...(assetFacts(item) ? [`    _${assetFacts(item)}_`] : []),
]);

const whatsappText = [
  `${SEVERITY_MARK[analysis.severity] || '⚪'} *${severityLabel} · ${analysis.problem_name}*`,
  `${finding.location}`,
  `_${[playbook && `Playbook ${analysis.playbook_code}`, `data ${finding.data_time}`, `skor risiko ${String(finding.risk_score).replace('.', ',')}`].filter(Boolean).join(' · ')}_`,
  '',
  dueAt
    ? `*Batas waktu: ${siteClock(dueAt)}* (${responseTime})`
    : `*Batas waktu:* ${analysis.action_deadline}`,
  ...(dueAt ? [`Terdeteksi ${siteDate(finding.created_at)}, ${siteClock(finding.created_at)}`] : [`Terdeteksi ${detectedAt}`]),
  `PIC: *${analysis.owner.primary}* → eskalasi ${analysis.owner.escalation}`,
  ...section('AKSI SEGERA', analysis.immediate_action ? [`> ${analysis.immediate_action.text}`] : []),
  ...section('PROSEDUR', procedureLines),
  ...section('RINGKASAN', analysis.description ? [analysis.description] : []),
  ...section('HASIL INVESTIGASI AI AGENT', investigationLines),
  ...section('KEPUTUSAN', analysis.decision?.recommendation ? [analysis.decision.recommendation] : []),
  ...section('LANGKAH SOP', analysis.action_steps.flatMap((step) => [`${step.order}. ${step.text}`, `    _${step.performer}_`])),
  ...section('BUKTI SENSOR', finding.rules.map((rule) => `- ${rule.text} _(${rule.id})_`)),
  ...section('ASET', assetLines),
  ...section('KEMUNGKINAN PENYEBAB', analysis.likely_causes.map((cause) => `- ${cause.text}`)),
  ...section('ESTIMASI BIAYA', analysis.cost_estimate ? [`${analysis.cost_estimate.range_idr} · lead time ${analysis.cost_estimate.lead_time}`] : []),
  ...(sources.length ? ['', `_Rujukan: ${sources.join(', ')}_`] : []),
].join('\n');

// ---------- Email (HTML, sent for CRITICAL only)
const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const htmlList = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
const emailHtml = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;max-width:640px;color:#1d1d1f">
<h2 style="margin:0 0 4px">[${severityLabel}] ${escapeHtml(analysis.problem_name)}${escapeHtml(playbook)}</h2>
<p style="color:#6e6e73;margin:0 0 12px">${escapeHtml(finding.location)} · data ${escapeHtml(finding.data_time)} · skor risiko ${escapeHtml(finding.risk_score)} · ${escapeHtml(finding.risk)}</p>
<p><b>Terdeteksi:</b> ${escapeHtml(detectedAt)}<br><b>Batas waktu:</b> ${escapeHtml(deadline)}<br>
<b>PIC:</b> ${escapeHtml(analysis.owner.primary)} · eskalasi: ${escapeHtml(analysis.owner.escalation)}</p>
${immediateAction ? `<p><b>Aksi segera:</b> ${escapeHtml(immediateAction)}</p>` : ''}
${procedures.length ? `<h3>Prosedur</h3>${htmlList(procedures.map((procedure) => `<b>${escapeHtml(ROLE_LABEL[procedure.role])}:</b> <a href="${dashboardUrl}/documents?id=${encodeURIComponent(procedure.id)}">${escapeHtml(procedure.id)}</a> ${escapeHtml(shortTitle(procedure))}${procedure.trigger ? `<br><small>Jalankan bila: ${escapeHtml(procedure.trigger)}</small>` : ''}`))}` : ''}
<p>${escapeHtml(analysis.description)}</p>
${investigation ? `<h3>Hasil investigasi AI agent</h3><p>${escapeHtml(investigation.summary)}</p>${investigation.sensor_fault_suspected ? '<p><b>Dugaan sensor bermasalah:</b> verifikasi dengan alat ukur terkalibrasi. Severity tetap dari rule engine.</p>' : ''}${htmlList((investigation.evidence || []).slice(0, 5).map((item) => `${escapeHtml(item.text)} <small>[${escapeHtml(item.source)}]</small>`))}<p><small>Redundansi: ${escapeHtml(REDUNDANCY_LABEL[investigation.redundancy] || investigation.redundancy)}</small></p>` : ''}
${decision ? `<p><b>Keputusan:</b> ${escapeHtml(decision)}</p>` : ''}
<h3>Langkah</h3><ol>${analysis.action_steps.map((step) => `<li>${escapeHtml(step.text)} (${escapeHtml(step.performer)}) <small>[${escapeHtml(step.source)}]</small></li>`).join('')}</ol>
${assetItems.length ? `<h3>Aset</h3>${htmlList(assetItems.map((item) => `<b>${escapeHtml(ROLE_LABEL[item.role] || item.role)}: ${escapeHtml(item.tag)}</b> · ${escapeHtml([item.manufacturer, item.model, item.serial && `SN ${item.serial}`].filter(Boolean).join(' '))}<br><small>${escapeHtml(assetFacts(item))}${item.data_status === 'illustrative' ? ' · data ilustratif [L]' : ''}</small>`))}` : ''}
<h3>Kemungkinan penyebab</h3>${htmlList(analysis.likely_causes.map((cause) => `${escapeHtml(cause.text)} <small>[${escapeHtml(cause.source)}]</small>`))}
<h3>Bukti sensor</h3>${htmlList(finding.rules.map((rule) => `${escapeHtml(rule.text)} <small>[${escapeHtml(rule.id)} · ${escapeHtml(rule.source)}]</small>`))}
<p><b>Estimasi biaya:</b> ${escapeHtml(analysis.cost_estimate.range_idr)} (lead time ${escapeHtml(analysis.cost_estimate.lead_time)})</p>
<p><a href="${findingUrl}">Buka di dashboard EWS</a></p>
<p style="color:#6e6e73;font-size:12px">Saran ${recommendationSource}. AI hanya membaca dan menyarankan, tidak mengendalikan peralatan. Keputusan tetap di teknisi berotoritas.</p>
</div>`;

return { json: {
  id: finding.id,
  severity: analysis.severity,
  whatsapp_chat_id: $env.WA_CHAT_ID || '',
  whatsapp_text: whatsappText,
  email_to: $env.EMAIL_TO || '',
  email_from: $env.EMAIL_FROM || 'ews@neutradc.local',
  email_subject: `[EWS ${severityLabel}] ${analysis.problem_name} - ${finding.location}`,
  email_html: emailHtml,
} };
