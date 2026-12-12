// Attaches the asset record and the procedures to one finding, so the ticket, WhatsApp, email and Claude all see
// the same data. The asset record is a snapshot: the ticket keeps the age and PM status at the time of the alarm.
// Sources: n8n/knowledge/assets.json (asset register, SOP-AST-01) and documents.json (procedures, SOP-PROC-01).
const finding = $json;
const ASSET_REGISTER = /* @json:assets.json */ [];
const DOCUMENTS = /* @json:documents.json */ [];

const detectedAt = new Date(finding.detected_at || Date.now());
const severity = finding.severity === 'CHECK' ? 'SENSOR_CHECK' : finding.severity;

// ---------- Asset record
const YEAR_MS = 365.25 * 864e5;
const LIFE_PLAN_PCT = 70; // SOP-AST-01: from 70 % of design life, plan and budget the replacement
const LIFE_END_PCT = 90;  // from 90 %, replace as planned work
const toDate = (value) => (value ? new Date(`${value.length === 7 ? `${value}-01` : value}T00:00:00Z`) : null);
const addMonths = (date, months) => { const result = new Date(date); result.setUTCMonth(result.getUTCMonth() + months); return result; };
const round1 = (value) => Math.round(value * 10) / 10;
const assets = ASSET_REGISTER.assets || [];
const models = ASSET_REGISTER.models || {};

/** Asset by exact tag, else the shared record whose tag_pattern matches (rack sensors). */
const findAsset = (tag) => assets.find((asset) => asset.tag === tag)
  || assets.find((asset) => asset.tag_pattern && new RegExp(asset.tag_pattern).test(tag));

function lifecycle(asset, model) {
  const commissioned = toDate(asset.commissioned);
  if (!commissioned || !model.design_life_years) return null;
  const ageYears = (detectedAt - commissioned) / YEAR_MS;
  const usedPct = Math.round((ageYears / model.design_life_years) * 100);
  return {
    manufactured: asset.manufactured || null,
    commissioned: asset.commissioned,
    design_life_years: model.design_life_years,
    age_years: round1(ageYears),
    remaining_years: round1(Math.max(0, model.design_life_years - ageYears)),
    life_used_pct: usedPct,
    end_of_life: addMonths(commissioned, model.design_life_years * 12).toISOString().slice(0, 7),
    status: usedPct >= LIFE_END_PCT ? 'end' : usedPct >= LIFE_PLAN_PCT ? 'plan' : 'ok',
  };
}

function maintenance(asset, model) {
  const plan = model.maintenance || {};
  const lastPm = toDate(asset.last_pm);
  const nextPm = lastPm && plan.interval_months ? addMonths(lastPm, plan.interval_months) : null;
  return {
    plan: plan.plan || null, plan_en: plan.plan_en || null, procedure: plan.procedure || null,
    last: asset.last_pm || null,
    next: nextPm ? nextPm.toISOString().slice(0, 10) : null,
    overdue: Boolean(nextPm && nextPm < detectedAt),
  };
}

/** One asset as shown on the ticket. `role` says why it is listed (see ROLE_LABEL in compose-messages.js). */
function describe(asset, role, tag = asset.tag) {
  const model = models[asset.model];
  if (!model) return null;
  const warrantyUntil = toDate(asset.warranty_until);
  return {
    role,
    tag,
    name: asset.tag ? asset.name : `${asset.name} ${tag}`,
    name_en: asset.tag ? (asset.name_en || asset.name) : `${asset.name_en || asset.name} ${tag}`,
    category: model.category, category_en: model.category_en,
    manufacturer: model.manufacturer, model: model.model, serial: asset.serial || null,
    ratings: model.ratings || [],
    location: asset.location || finding.location, location_en: asset.location_en || asset.location || finding.location,
    criticality: asset.criticality || null,
    redundancy: asset.redundancy || null, redundancy_en: asset.redundancy_en || asset.redundancy || null,
    lifecycle: lifecycle(asset, model),
    warranty: asset.warranty_until ? { until: asset.warranty_until, active: warrantyUntil > detectedAt } : null,
    maintenance: maintenance(asset, model),
    unit_price_idr: model.unit_price_idr, price_source: model.price_source,
    lead_time: model.lead_time, lead_time_en: model.lead_time_en,
    spare: model.spare || null, spare_en: model.spare_en || null,
    datasheet: model.datasheet, standards: model.standards,
    data_status: model.data_status,
  };
}

function assetItems() {
  if (finding.module === 'battery') {
    const block = findAsset(finding.asset);
    const ups = block && findAsset(block.parent);
    return [block && describe(block, 'battery_block'), ups && describe(ups, 'ups')];
  }
  if (finding.module === 'genset') {
    const unit = findAsset(finding.asset);
    const backups = unit ? assets.filter((asset) => asset.group === unit.group && asset.tag !== unit.tag) : [];
    return [unit && describe(unit, 'genset'), ...backups.map((asset) => describe(asset, 'genset_backup'))];
  }
  // Temperature and humidity: the rack itself is not maintained equipment; list the cooling units of its hall and the sensor.
  const hall = String(finding.asset).replace(/^T-/, '').split('-')[0];
  const coolingUnits = assets.filter((asset) => (asset.serves || []).includes(hall));
  const sensor = findAsset(finding.asset);
  return [...coolingUnits.map((asset) => describe(asset, 'cooling')), sensor && describe(sensor, 'sensor', finding.asset)];
}

// ---------- Procedures (SOP-PROC-01)
// Alarm type (playbook code) -> the EOP to run when the condition becomes an emergency.
const EOP_BY_PLAYBOOK = {
  C1: 'PB-C3', C2: 'PB-C3', C3: 'PB-C3', C4: 'PB-C3', H4: 'PB-C3',
  H1: 'PB-H3', H3: 'PB-H3',
  U1: 'PB-U4', U2: 'PB-U4', U4: 'PB-U4', U5: 'PB-U4',
  U3: 'PB-U3',
};
const GENSET_PROCEDURE = 'SOP-GEN-01';
const GENSET_EOP = 'EOP-GEN-02';
const findDocument = (id) => DOCUMENTS.find((document) => document.id === id);
const sectionText = (document, title) => (document.sections || []).find((section) => section.title === title)?.text || '';

/**
 * Procedures for the ticket, in the order to use them:
 *   eop_active   EMERGENCY: run this EOP now (first)
 *   response     the alarm response card(s) of the triggered rules
 *   eop_standby  CRITICAL: the EOP to run if the entry condition is met
 * WATCH and WARNING get the response card only (SOP-SEV-01: ARP + planned WO).
 */
function procedures() {
  if (severity === 'SENSOR_CHECK') return procedureList([['SOP-DATA-01', 'response']]);
  const responseIds = finding.module === 'genset' ? [GENSET_PROCEDURE] : (finding.playbooks || []).map((code) => `PB-${code}`);
  const eopIds = finding.module === 'genset' ? [GENSET_EOP] : (finding.playbooks || []).map((code) => EOP_BY_PLAYBOOK[code]).filter(Boolean);
  const entries = [];
  if (severity === 'EMERGENCY') entries.push(...eopIds.map((id) => [id, 'eop_active']));
  entries.push(...responseIds.map((id) => [id, severity === 'CRITICAL' && eopIds.includes(id) ? 'eop_standby' : 'response']));
  if (severity === 'CRITICAL') entries.push(...eopIds.map((id) => [id, 'eop_standby']));
  return procedureList(entries);
}

/** Unique, existing documents; the first role given to a document wins. */
function procedureList(entries) {
  const list = [];
  for (const [id, role] of entries) {
    const document = findDocument(id);
    if (!document || list.some((procedure) => procedure.id === id)) continue;
    list.push({
      id, role, type: document.type, title: document.title,
      trigger: role === 'response' ? '' : sectionText(document, 'Kondisi pemicu EOP'),
    });
  }
  return list;
}

return { json: {
  ...finding,
  asset_profile: { items: assetItems().filter(Boolean), source: 'assets.json' },
  procedures: procedures(),
} };
