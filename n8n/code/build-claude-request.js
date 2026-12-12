// Builds the Claude Messages API request for one finding. Model and effort come from .env (CLAUDE_MODEL, CLAUDE_EFFORT).
const MODEL = $env.CLAUDE_MODEL || 'claude-opus-5-5';
const EFFORT = $env.CLAUDE_EFFORT || 'low'; // low = fast and cheap; medium = deeper analysis

// Knowledge base (simple RAG): n8n/knowledge/documents.json, inlined at import time by bootstrap/build.js.
// Documents with status "placeholder" MUST be replaced by official NeutraDC documents.
const DOCUMENTS = /* @json:documents.json */ [];

const SYSTEM_PROMPT = `You are an AI advisor for data center operations at NeutraDC (early warning system, ALP group 18).
Task: turn one finding from the rule engine into a recommendation for the on-shift team, following SOP UMRO v2.
Write every text value in plain, direct Bahasa Indonesia. Short, active sentences.
MANDATORY RULES:
1. Use only the documents in CONTEXT and the data in FINDING. Do not add facts, numbers or vendor names.
2. Every cause, step, decision, owner and cost estimate must cite its source document id, e.g. PB-U1 or SOP-SEV-01.
3. Standardized work: follow the playbook card(s) listed in FINDING.playbooks (document PB-<code>). Take the immediate action,
   the prescriptive decision and the steps from that card and adapt them to this asset and its data. Do not invent new procedures.
   Generator findings have no playbook: use SOP-GEN-01 and EOP-GEN-02.
4. The system is advisory and read-only (SOP-AI-01). It never controls equipment and never writes back to the BMS or UPS.
   Write steps as advice for an authorised technician following the ARP/EOP/MOP.
5. The first step is always on-site verification with a calibrated instrument.
6. Poka-yoke: never recommend isolating equipment while the redundancy of its zone is lost.
7. Severity and response time are fixed by the rule engine and SOP-SEV-01 (given in FINDING). Owner and escalation follow
   SOP-SEV-01 for that severity: WATCH teknisi shift; WARNING Shift Leader; CRITICAL Shift Leader then UMRO Lead;
   EMERGENCY UMRO Lead, vendor and pelanggan. SENSOR_CHECK: teknisi shift, calibration work order.
8. decision: the concrete question a human must decide, 2-3 realistic options (one may be "tunda / pantau"), and the
   recommended option with its reason, as in the card's "Keputusan preskriptif".
9. autonomy_level: L1 for EMERGENCY and for EOP/ARP cards (C3, H3, U3 runaway, U4); otherwise L2. Never L3 or L4.
10. Cost estimate: price the most likely action from the catalogue (KAT-HRG-01) as a rupiah range. If it is not in the
    catalogue, write "belum ada di katalog".
11. If the context is not enough, set has_enough_context = false and list what must be confirmed. Do not guess.
12. At most 4 causes, 6 steps and 3 options.
13. ASSETS lists the equipment record (SOP-AST-01): model, age against design life, PM status, unit price and lead time.
    Use it when it changes the decision, e.g. repair versus replace an asset near its end of life, or an overdue PM as a
    likely cause. Cite it as SOP-AST-01. Values marked [L] are illustrative: list them in needs_confirmation when used.
14. PROCEDURES lists the procedures chosen for this finding (SOP-PROC-01). If one has role eop_active, the immediate action
    is to start that EOP. If one has role eop_standby, name its entry condition in the decision.`;

const sourced = { type: 'object', additionalProperties: false, required: ['text', 'source'], properties: { text: { type: 'string' }, source: { type: 'string' } } };
const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['problem_name', 'playbook_code', 'summary', 'description', 'immediate_action', 'decision', 'action_steps', 'likely_causes',
    'owner', 'autonomy_level', 'expected_output', 'cost_estimate', 'impact_if_ignored', 'confidence', 'has_enough_context', 'needs_confirmation'],
  properties: {
    problem_name: { type: 'string', description: 'Short problem name, at most 8 words' },
    playbook_code: { type: 'string', description: 'Main playbook card, e.g. U1, C1, H1; "-" for generators' },
    summary: { type: 'string', description: 'One sentence for the notification title' },
    description: { type: 'string', description: '2-3 sentences: what happened, the evidence, and the risk' },
    immediate_action: { ...sourced, description: "The card's immediate action, adapted to this asset" },
    decision: {
      type: 'object', additionalProperties: false, required: ['question', 'options', 'recommendation', 'source'],
      properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, recommendation: { type: 'string' }, source: { type: 'string' } },
    },
    action_steps: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['order', 'text', 'performer', 'source'],
        properties: { order: { type: 'integer' }, text: { type: 'string' }, performer: { type: 'string' }, source: { type: 'string' } },
      },
    },
    likely_causes: { type: 'array', items: sourced },
    owner: {
      type: 'object', additionalProperties: false, required: ['primary', 'escalation', 'source'],
      properties: { primary: { type: 'string' }, escalation: { type: 'string' }, source: { type: 'string' } },
    },
    autonomy_level: { type: 'string', enum: ['L1', 'L2'] },
    expected_output: { type: 'string', description: "The card's output: work order, incident ticket, RCA" },
    cost_estimate: {
      type: 'object', additionalProperties: false, required: ['range_idr', 'items', 'lead_time', 'source'],
      properties: { range_idr: { type: 'string' }, items: { type: 'array', items: { type: 'string' } }, lead_time: { type: 'string' }, source: { type: 'string' } },
    },
    impact_if_ignored: { type: 'string' },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    has_enough_context: { type: 'boolean' },
    needs_confirmation: { type: 'array', items: { type: 'string' } },
  },
};

/** Plain text of a document: playbook cards and matrices are stored as sections. */
const documentText = (document) => document.content
  || document.sections.map((section) => (section.steps
    ? `${section.title}: ${section.steps.map((step, index) => `${index + 1}. ${step}`).join(' ')}`
    : `${section.title}: ${section.text}`)).join('\n');

// The input is the finding itself (AI agent off), or the answer of "Agent: investigate" when the agent failed and the
// pipeline falls back to this single call: then the finding comes from "Attach asset & procedures".
const attachedFinding = () => {
  try { return $('Attach asset & procedures').item.json; } catch { return undefined; }
};
const finding = $json.module ? $json : (attachedFinding() || $json);
const context = DOCUMENTS
  .filter((document) => document.modules.includes(finding.module))
  .map((document) => `[${document.id}] ${document.title}${document.status === 'placeholder' ? ' (dummy)' : ''}\n${documentText(document)}`)
  .join('\n\n');
const findingForPrompt = {
  module: finding.module,
  risk: finding.risk,
  asset: finding.asset,
  location: finding.location,
  data_time: finding.data_time,
  severity: finding.severity === 'CHECK' ? 'SENSOR_CHECK' : finding.severity,
  playbooks: finding.playbooks,
  risk_score: finding.risk_score,
  triggered_rules: finding.rules,
  facts: finding.facts,
  assets: (finding.asset_profile?.items || []).map((item) => ({
    role: item.role, tag: item.tag, model: [item.manufacturer, item.model].filter(Boolean).join(' '), criticality: item.criticality,
    redundancy: item.redundancy, lifecycle: item.lifecycle, maintenance: item.maintenance, warranty: item.warranty,
    unit_price_idr: item.unit_price_idr, lead_time: item.lead_time, spare: item.spare, data_status: item.data_status,
  })),
  procedures: (finding.procedures || []).map(({ id, role, type, trigger }) => ({ id, role, type, trigger })),
};

return { json: { ...finding, request_body: {
  model: MODEL,
  max_tokens: 8000,
  fallbacks: 'default',
  output_config: { effort: EFFORT, format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
  system: SYSTEM_PROMPT,
  messages: [{ role: 'user', content: `CONTEXT:\n${context}\n\nFINDING:\n${JSON.stringify(findingForPrompt, null, 2)}\n\nWrite the analysis following the schema.` }],
} } };
