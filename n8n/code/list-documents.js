// Returns the SOP/MOP/EOP, standards, datasheet and catalogue documents for the dashboard Documents page.
// Same source as Claude's knowledge base: n8n/knowledge/documents.json (inlined at import time).
// Input: one row of "Load approvals" ({ approvals: [...] }). A document with a "Kontrol dokumen" section gets
// `control`: its revision and the approval of that revision (document_approvals, ISO 9001 §7.5), or null while pending.
const DOCUMENTS = /* @json:documents.json */ [];
const approvals = $input.first()?.json?.approvals || [];
const revisionOf = (document) => {
  const control = (document.sections || []).find((section) => section.title === 'Kontrol dokumen');
  return control ? (String(control.text).match(/Revisi\s+([\d.]+)/) || [])[1] || null : null;
};
return [{ json: { documents: DOCUMENTS.map((document) => {
  const revision = revisionOf(document);
  if (!revision) return document;
  const approval = approvals.find((item) => item.document_id === document.id && item.revision === revision) || null;
  return { ...document, control: { revision, approval, status: approval ? 'approved' : 'pending' } };
}) } }];
