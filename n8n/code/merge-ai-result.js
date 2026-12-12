// Reads the recommendation, in this order of preference:
//   1. the Investigator Agent (service ews-agent): Claude investigated the alarm with read-only tools;
//   2. one Claude call (single-call path, used when the agent is off or failed);
//   3. the playbook card of SOP UMRO v2 that the rule engine named (no API key, timeout, refusal, invalid JSON),
// so notifications are always sent.
// Severity, response time and escalation always come from the SOP severity matrix (SOP-SEV-01), never from the AI.
/** Output of an earlier node for this item, or undefined when that node did not run for it. */
const nodeJson = (name) => {
  try { return $(name).item.json; } catch { return undefined; }
};
const finding = nodeJson('Attach asset & procedures') || nodeJson('Build Claude request');
const response = $json;
const DOCUMENTS = /* @json:documents.json */ [];
// Result of the agent for this finding: the input itself on the agent path, else what "Agent: investigate" returned
// before the pipeline fell back to the single-call path (undefined when the agent is off).
const agentResult = response && typeof response === 'object' && 'ok' in response ? response : nodeJson('Agent: investigate');
const agentRan = Boolean(agentResult && typeof agentResult === 'object' && ('ok' in agentResult || 'error' in agentResult));

// SOP UMRO v2 §3. SENSOR_CHECK (sensor fault, §4) is not in the matrix: the team verifies it within one shift window.
const SEVERITY_MATRIX = {
  EMERGENCY: { minutes: 5, deadline: '< 5 menit (EOP, first safe state)', owner: 'Shift Leader (memimpin EOP)', escalation: 'UMRO Lead, vendor, pelanggan' },
  CRITICAL: { minutes: 15, deadline: '< 15 menit (ARP + MOP)', owner: 'Teknisi shift', escalation: 'Shift Leader, lalu UMRO Lead' },
  WARNING: { minutes: 240, deadline: '< 4 jam (verifikasi lapangan)', owner: 'Teknisi shift', escalation: 'Shift Leader' },
  WATCH: { minutes: 1440, deadline: '< 24 jam (review tren)', owner: 'Teknisi shift', escalation: 'Tidak perlu eskalasi; review tren' },
  SENSOR_CHECK: { minutes: 240, deadline: '< 4 jam (verifikasi sensor, WO kalibrasi)', owner: 'Teknisi shift / instrumen', escalation: 'ITAS atau vendor BMS bila sensor rusak' },
};
const severity = finding.severity === 'CHECK' ? 'SENSOR_CHECK' : finding.severity;
const matrix = SEVERITY_MATRIX[severity] || SEVERITY_MATRIX.WARNING;
const playbookCode = (finding.playbooks || [])[0] || null;
const L1_PLAYBOOKS = ['C3', 'H3', 'U3', 'U4']; // EOP/ARP cards (SOP-AI-01)

function parseClaudeAnalysis() {
  if (response.error) throw new Error(typeof response.error === 'string' ? response.error : (response.error.message || 'HTTP error'));
  if (response.stop_reason && response.stop_reason !== 'end_turn') throw new Error(`stop_reason ${response.stop_reason}`);
  const text = (response.content || []).filter((block) => block.type === 'text').map((block) => block.text).join('');
  const analysis = JSON.parse(text);
  if (!analysis.problem_name || !Array.isArray(analysis.action_steps) || !analysis.immediate_action) throw new Error('incomplete JSON');
  return analysis;
}

// Rough cost per module from KAT-HRG-01 (parameters [L] of SOP UMRO v2 §13).
const COSTS = {
  temperature: { range_idr: 'Rp0-0,8 juta', items: ['Sensor pengganti Rp0,8 juta bila sensor rusak'], lead_time: '2 minggu (sensor)' },
  battery: { range_idr: 'Rp22-43 juta', items: ['Blok VRLA Rp7 juta per blok [L]', 'Mobilisasi vendor Rp15 juta per kunjungan [L]', 'Maksimal 4 blok per jendela MOP'], lead_time: '45 hari' },
  genset: { range_idr: 'Rp5-23 juta', items: ['Jasa teknisi Rp5 juta per kunjungan', 'AVR Rp18 juta bila perlu ganti'], lead_time: '1-5 minggu' },
};
const sentenceCase = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// EMERGENCY: the EOP chosen by "Attach asset & procedures" comes first (SOP-PROC-01).
const activeEop = (finding.procedures || []).find((procedure) => procedure.role === 'eop_active');

/** Recommendation taken straight from the playbook card (or the generator SOP when there is no card). */
function templateAnalysis() {
  const card = DOCUMENTS.find((document) => document.id === `PB-${playbookCode}`);
  const sectionText = (title) => card?.sections.find((section) => section.title === title)?.text || '';
  const problemName = card ? card.title.replace(/^Playbook \w+: /, '') : 'Kinerja genset menurun';
  const source = card ? card.id : 'SOP-GEN-01';
  const steps = card
    ? card.sections.find((section) => section.title === 'Langkah').steps
    : ['Ukur ulang tegangan 3 fasa dan frekuensi dengan power analyzer terverifikasi', 'Periksa AVR, dioda exciter, governor, filter, dan baterai starter', 'Pastikan redundansi N+1 sebelum perbaikan (EOP-GEN-02)'];
  const causes = card ? sectionText('Kemungkinan penyebab').split(/;\s*/) : ['AVR atau sistem eksitasi bermasalah', 'Governor atau sistem bahan bakar'];
  return {
    problem_name: sentenceCase(problemName),
    playbook_code: playbookCode || '-',
    summary: `${sentenceCase(problemName)} pada ${finding.location}`,
    description: `${finding.rules.map((rule) => rule.text).join('. ')}.`,
    immediate_action: activeEop
      ? { text: `Jalankan ${activeEop.id} sekarang (${activeEop.title}). ${card ? sectionText('Aksi segera') : ''}`.trim(), source: activeEop.id }
      : { text: card ? sectionText('Aksi segera') : 'Pastikan genset lain siap menanggung beban (N+1).', source: card ? source : 'EOP-GEN-02' },
    decision: {
      question: 'Langkah mana yang dijalankan dan kapan?',
      options: [],
      recommendation: card ? sectionText('Keputusan preskriptif') : 'Perbaiki pada jendela yang tetap menjaga N+1.',
      source,
    },
    action_steps: steps.slice(0, 6).map((text, index) => ({ order: index + 1, text, performer: index === 0 ? 'Teknisi shift' : 'Teknisi berwenang', source })),
    likely_causes: causes.slice(0, 4).map((text) => ({ text: sentenceCase(text.replace(/\.$/, '')), source })),
    owner: { primary: matrix.owner, escalation: matrix.escalation, source: 'SOP-SEV-01' },
    autonomy_level: severity === 'EMERGENCY' || L1_PLAYBOOKS.includes(playbookCode) ? 'L1' : 'L2',
    expected_output: card ? sectionText('Output') : 'WO korektif genset dan laporan uji beban ulang.',
    cost_estimate: { ...COSTS[finding.module], source: 'KAT-HRG-01' },
    impact_if_ignored: finding.risk,
    confidence: 'medium',
    has_enough_context: true,
    needs_confirmation: ['Saran dari templat playbook SOP UMRO v2; ambang dan biaya [L] wajib divalidasi OEM/site'],
  };
}

/** Severity, deadline and escalation from the SOP matrix; action_due_at = detection time + response time. */
function withSopMatrix(analysis) {
  const detectedAt = new Date(finding.detected_at || Date.now());
  return {
    ...analysis,
    severity,
    playbook_code: analysis.playbook_code || playbookCode || '-',
    owner: { ...analysis.owner, escalation: analysis.owner?.escalation || matrix.escalation },
    action_deadline: matrix.deadline,
    action_deadline_minutes: matrix.minutes,
    action_due_at: new Date(detectedAt.getTime() + matrix.minutes * 60000).toISOString(),
  };
}

/** The agent's answer, checked like Claude's: a complete recommendation or nothing. */
function agentAnalysis() {
  const analysis = agentResult.analysis;
  if (!analysis?.problem_name || !Array.isArray(analysis.action_steps) || !analysis.immediate_action) throw new Error('jawaban agent tidak lengkap');
  return analysis;
}

/** Investigation trail for agent_traces: steps with inputs and one-line summaries, never the raw tool results. */
function agentTrace() {
  if (!agentRan) return null;
  const trace = agentResult.trace || {};
  const ok = agentResult.ok === true;
  const httpError = agentResult.error && typeof agentResult.error === 'object' ? (agentResult.error.message || 'HTTP error') : agentResult.error;
  return {
    started_at: trace.started_at || null, model: trace.model_used || trace.model || null,
    outcome: ok ? 'completed' : 'failed', error: ok ? null : String(httpError || trace.error || 'agent gagal').slice(0, 300),
    tool_calls: trace.tool_calls ?? null, duration_ms: trace.duration_ms ?? null, usage: trace.usage || null,
    steps: (trace.steps || []).map(({ step, tool, input, ok: stepOk, ms, summary, skipped }) => ({ step, tool, input, ok: stepOk, ms, summary, skipped })),
  };
}

let analysis;
let source;
let aiNote = '';
const notes = [];
if (agentRan && agentResult.ok === true) {
  try {
    analysis = agentAnalysis();
    source = 'agent';
  } catch (error) {
    notes.push(`AI agent: ${error.message}`);
  }
} else if (agentRan) {
  const reason = agentResult.error && typeof agentResult.error === 'object' ? agentResult.error.message : agentResult.error;
  notes.push(`AI agent tidak tersedia (${String(reason || 'tanpa keterangan').slice(0, 120)})`);
}
if (!analysis) {
  try {
    analysis = parseClaudeAnalysis();
    source = 'claude';
  } catch (error) {
    notes.push(`Analisis AI tidak tersedia (${String(error.message).slice(0, 120)})`);
    analysis = templateAnalysis();
    source = 'template';
  }
}
if (notes.length) aiNote = `${notes.join('. ')}. ${source === 'claude' ? 'Memakai analisis satu panggilan Claude.' : 'Memakai templat playbook SOP.'}`;

const trace = agentTrace();
const usage = source === 'agent'
  ? { ...(trace.usage || {}), tool_calls: trace.tool_calls, model: trace.model }
  : (response.usage ? { ...response.usage, ...(trace?.usage ? { agent_usage: trace.usage } : {}) } : (trace?.usage ? { agent_usage: trace.usage } : null));

const { request_body: requestBody, ...findingFields } = finding;
return { json: {
  ...findingFields,
  analysis: withSopMatrix(analysis),
  analysis_source: source,
  ai_note: aiNote,
  token_usage: usage,
  agent_trace: trace,
} };
