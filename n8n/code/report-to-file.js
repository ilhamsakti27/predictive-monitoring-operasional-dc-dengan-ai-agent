// Turns a stored customer report into the upload Gotenberg expects: one HTML file named index.html
// (binary property "index"), rendered to PDF by "Render report PDF". Input: a customer_reports row, or { report } from
// "Load report". The PDF file name travels along for the email attachment and the download.
const report = $json.report || $json;
if (!report || !report.html) return { json: { error: 'not_found' } };
const fileName = report.file_name || `Laporan-Layanan-${report.customer_id || 'pelanggan'}-${report.id}.pdf`;
const { report: _omit, ...rest } = $json;
return {
  json: { ...rest, id: report.id, file_name: fileName, pdf_name: fileName.replace(/\.pdf$/i, '') },
  binary: { index: { data: Buffer.from(report.html, 'utf8').toString('base64'), mimeType: 'text/html', fileName: 'index.html' } },
};
