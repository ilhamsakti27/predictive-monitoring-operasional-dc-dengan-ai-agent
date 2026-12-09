// Validates an approval request (POST /ews/document-approval) against the document library: the document must exist,
// be under document control ("Kontrol dokumen" section) and the revision must be its current one, so an approval
// always refers to the text the approver read. The database keeps one approval per revision (append-only).
const DOCUMENTS = /* @json:documents.json */ [];
const ROLES = ['UMRO Lead', 'Site Manager', 'Head of DC Operations'];
const body = $json.body || {};
const document = DOCUMENTS.find((item) => item.id === body.document_id);
const control = document?.sections?.find((section) => section.title === 'Kontrol dokumen');
const revision = control ? (String(control.text).match(/Revisi\s+([\d.]+)/) || [])[1] : null;
const approver = String(body.approver || '').trim();
let error = null;
if (!document) error = 'unknown document';
else if (!revision) error = 'document is not under document control';
else if (String(body.revision || '') !== revision) error = `revision ${body.revision || '-'} is not the current revision ${revision}`;
else if (!approver) error = 'approver is required';
else if (!ROLES.includes(body.role)) error = `role must be one of: ${ROLES.join(', ')}`;
else if (body.confirmed !== true) error = 'the approver must confirm the review';
return { json: error ? { error } : { document_id: document.id, revision, approver, role: body.role, note: String(body.note || '').trim() || null } };
