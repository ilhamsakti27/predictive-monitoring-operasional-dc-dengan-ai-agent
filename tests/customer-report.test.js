// Monthly customer service report (menu Pelanggan): figures, periods, language, the PDF document and the cover letter,
// and that nothing internal reaches the customer. Run: node --test "tests/*.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const { runItemNode } = require('./helpers');

const CUSTOMER = {
  id: 'CUST-01', name: 'PT Contoh <Uji>', contact_email: 'noc@contoh.example', language: 'id',
  sla_temp_min_c: 17, sla_temp_max_c: 27, sla_rh_min_pct: 35, sla_rh_max_pct: 65, sla_power_availability_pct: 99.982,
};
const rack = (rackId, overrides = {}) => ({
  rack_id: rackId, hall: 'H2', samples: 1000, min_t: 21.5, avg_t: 23.1, max_t: 25.9,
  min_rh: 44, avg_rh: 50, max_rh: 57, temp_ok: 1000, rh_ok: 1000, outside_minutes: 0, ...overrides,
});
const NOVEMBER = { period_start: '2026-10-31T17:00:00Z', period_end: '2026-11-30T17:00:00Z' };
const compose = (report = {}) => runItemNode('compose-customer-report.js', { report: {
  customer: CUSTOMER,
  contract: { number: 'NDC-SRP-2021-014', service: 'Colocation rak', start: '2021-04-01', end: '2027-03-31', power_feed: 'A+B' },
  ...NOVEMBER,
  racks: [rack('H2-A-01'), rack('H2-A-02', { temp_ok: 990, max_t: 28.3, outside_minutes: 95 })],
  power: { racks: 2, halls: ['H2'], contracted_kw: 10, it_load_kw: 8.5, capacity_kw: 16 },
  incidents: [{
    id: 9, created_at: '2026-11-05T03:10:00Z', rack_id: 'H2-A-02', severity: 'CRITICAL', kind: 'temperature',
    facts: { temperature_c: 28.3 }, status: 'resolved', response_minutes: 4,
    timeline: [{ event: 'start', recorded_at: '2026-11-05T03:14:00Z' }, { event: 'close', recorded_at: '2026-11-05T03:40:00Z' }],
  }],
  facility_events: ['B1', 'B2', 'B3'].map((block, index) => ({
    id: 20 + index, created_at: '2026-11-12T02:00:00Z', module: 'battery', asset: `UPS-03-S1-${block}`, severity: 'CRITICAL', status: 'open',
  })),
  infrastructure: {
    battery_reports: [{ quarter: 'Q4-2026', ups_id: 'UPS-03', block_no: 1, voltage_v: 13.6 }, { quarter: 'Q4-2026', ups_id: 'UPS-03', block_no: 2, voltage_v: 12.92 }],
    genset_tests: [{ genset_id: 'GEN-01', test_date: '2026-11-28', voltage_l1n: 230, voltage_l2n: 230, voltage_l3n: 230, frequency_hz: 50, starter_voltage_v: 27.1 }],
  },
  simulated: true, created_by: 'Budi', ...report,
} });

test('summary: compliance over all readings, hottest rack, time out of range, power use', () => {
  const { summary } = compose();
  assert.equal(summary.temp_compliance_pct, 99.5); // 1990 of 2000 readings
  assert.equal(summary.rh_compliance_pct, 100);
  assert.deepEqual([summary.max_temp_c, summary.max_temp_rack, summary.outside_minutes], [28.3, 'H2-A-02', 95]);
  assert.deepEqual([summary.incident_count, summary.critical_incident_count, summary.open_incident_count], [1, 1, 0]);
  assert.equal(summary.power_utilisation_pct, 85);
});

test('compliance is rounded down, never up to 100 %', () => {
  const { summary } = compose({ racks: [rack('H2-A-01', { samples: 46016, temp_ok: 46005, outside_minutes: 110 })] });
  assert.equal(summary.temp_compliance_pct, 99.9);
});

test('SLA: only measured indicators count; power availability is "not measured", never invented', () => {
  const { summary, html } = compose();
  assert.equal(summary.sla_measured, 3);  // temperature, humidity, incident response
  assert.equal(summary.sla_met, 2);       // temperature 99.5 % misses the 99.9 % target
  assert.match(html, /Ketersediaan daya<\/td>[\s\S]*?99,982 %[\s\S]*?Belum terukur/);
});

test('a calendar month is named by its month; another period by its dates', () => {
  assert.match(compose().subject, /^Laporan Layanan Pelanggan Bulanan November 2026 - PT Contoh <Uji>$/);
  assert.match(compose({ period_start: '2026-11-09T00:00:00Z', period_end: '2026-12-09T00:00:00Z' }).subject, /9 Nov 2026 - 9 Des 2026/);
});

test('the document has 8 A4 pages with the reference sections, cover photo credit and embedded Lato', () => {
  const { html } = compose();
  assert.equal(html.match(/<section class="page/g).length, 8);
  for (const title of ['Ringkasan eksekutif', 'SLA &amp; kapasitas', 'Daya &amp; lingkungan', 'Insiden', 'Pemeliharaan &amp; dukungan', 'Energi &amp; proyeksi kapasitas', 'Rencana tindak lanjut &amp; persetujuan']) {
    assert.match(html, new RegExp(`<h1>${title}</h1>`));
  }
  assert.match(html, /@page \{ size: A4/);
  assert.match(html, /08 \/ 08/);
  assert.match(html, /<image href="data:image\/jpeg;base64,/);           // cover photo, no network needed
  assert.match(html, /Foto ilustrasi: Laporan Tahunan Telkom 2025, hal\. 129/);
  assert.match(html, /font-family: "Lato"; font-weight: 900/);
  assert.match(html, /Prototipe EWS ALP-18, bukan laporan resmi NeutraDC/);
});

const SENT = (month, summary) => ({ period_start: `2026-${month}-01T00:00:00+07:00`, period_end: `2026-${month}-28T00:00:00+07:00`, sent_at: '2026-12-01T01:00:00Z', summary });

test('energy page: months without a sent report show "–", never a guessed value; MoM only with a previous month', () => {
  const alone = compose();
  assert.match(alone.html, /6\.120<small>kWh<\/small>/);                   // 8.5 kW × 720 h
  assert.match(alone.html, /Belum ada bulan pembanding/);
  assert.equal((alone.html.match(/font-weight="700" fill="#c6d7e6">–</g) || []).length, 5);
  assert.equal(alone.summary.energy_kwh, 6120);
  const withOctober = compose({ history: [SENT('10', { energy_kwh: 6000, it_load_kw: 8.3, sla_met: 3, sla_measured: 3 })] });
  assert.match(withOctober.html, /\+2,0 % MoM/);
  assert.match(withOctober.html, />6\.000<\/text>/);
});

test('load outlook: per-hall load until 3 months of history, then a linear trend against contracted power', () => {
  const early = compose({ power_by_hall: [{ hall: 'H2', racks: 2, contracted_kw: 10, it_load_kw: 8.5 }] });
  assert.match(early.html, /Proyeksi tren membutuhkan riwayat beban minimal 3 bulan \(tersedia 1\)/);
  assert.match(early.html, /H2 · 2 rak/);
  const later = compose({ history: [SENT('08', { it_load_kw: 7.6 }), SENT('09', { it_load_kw: 7.9 }), SENT('10', { it_load_kw: 8.2 })] });
  assert.match(later.html, /Tren linear \+0,3 kW per bulan/);
  assert.match(later.html, /daya kontrak berpotensi terlampaui Mei 2027/);   // 8.5 + 0.3 × 6 = 10.3 > 10 kW
});

test('year to date: sent reports and this period; months without a report stay grey', () => {
  const { html } = compose({ history: [SENT('09', { sla_met: 3, sla_measured: 3 }), SENT('10', { sla_met: 2, sla_measured: 3 })] });
  assert.match(html, /<b>1 \/ 3<\/b><span>bulan seluruh SLA terukur terpenuhi/);  // Sep met, Oct and Nov missed
  assert.equal((html.match(/<i class="none">/g) || []).length, 9);
  assert.equal((html.match(/<i class="missed">/g) || []).length, 2);
});

test('incidents in customer terms, with the response timeline; facility events grouped per system', () => {
  const { html } = compose();
  assert.match(html, /Suhu inlet mencapai 28,3 °C/);
  assert.match(html, /Prosedur penanganan dimulai/);
  assert.match(html, /Fasilitas: baterai UPS \(UPS-03\) <span[^>]*>\(3×\)/);
  assert.doesNotMatch(html, /UPS-03-S1-B2/);
});

test('cover letter follows the Service Delivery template with the measured figures', () => {
  const { email_html: email } = compose();
  assert.match(email, /Yth\. Pelanggan,/);
  assert.match(email, /Laporan Layanan Pelanggan Bulanan periode November 2026/);
  assert.match(email, /Suhu inlet dalam rentang kontrak: <b>99,5 %<\/b>/);
  assert.match(email, /1 indikator SLA belum memenuhi target/);
  assert.match(email, /<b>NeutraDC Serpong<\/b><br>PT Telkom Data Ekosistem/);
});

test('nothing internal reaches the customer, in the report or the email', () => {
  const { html, email_html: email } = compose();
  for (const text of [html.replace(/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g, ''), email]) { // embedded images and fonts are not text
    for (const internal of [/UMRO/, /Shift Leader/, /Claude/i, /\bAI\b/, /KHS/, /Rp\d/, /playbook/i, /PB-[A-Z]/, /SOP-/]) {
      assert.doesNotMatch(text, internal);
    }
  }
  assert.match(html, /PT Contoh &lt;Uji&gt;/); // names are escaped
});

test('simulated data is flagged; an empty period says so', () => {
  const report = compose();
  assert.match(report.html, /Data simulasi/);
  assert.match(report.email_html, /data simulasi uji sistem/);
  const empty = compose({ racks: [], incidents: [], facility_events: [], infrastructure: null, simulated: false });
  assert.match(empty.html, /Tidak ada insiden pada rak Anda/);
  assert.match(empty.html, /Belum ada laporan infrastruktur/);
  assert.equal(empty.summary.temp_compliance_pct, null);
  assert.doesNotMatch(empty.email_html, /data simulasi/);
});

test('English report on request', () => {
  const report = compose({ language: 'en' });
  assert.equal(report.language, 'en');
  assert.match(report.subject, /^Monthly Customer Service Report November 2026/);
  assert.match(report.email_html, /Dear Valued Customer,/);
  assert.match(report.html, /Inlet temperature reached 28\.3 °C/);
});

test('no data row (unknown customer) gives an empty item, so the caller answers 400', () => {
  assert.deepEqual(runItemNode('compose-customer-report.js', {}), {});
});

test('live reports use the NeutraDC logo and photo only after branding approval; test sends keep the reference design', () => {
  const run = (env) => runItemNode('compose-customer-report.js', { report: {
    customer: CUSTOMER, contract: {}, ...NOVEMBER, racks: [rack('H2-A-01')], power: { racks: 1, halls: ['H2'], contracted_kw: 5, it_load_kw: 3, capacity_kw: 8 },
    incidents: [], facility_events: [], infrastructure: null, simulated: false,
  } }, { env }).html;
  assert.match(run({}), /<image href="data:image\/jpeg/);
  assert.doesNotMatch(run({ CUSTOMER_REPORT_MODE: 'live' }), /data:image\/(jpeg|png)/);
  assert.match(run({ CUSTOMER_REPORT_MODE: 'live' }), /class="abs wordmark"/);
  assert.match(run({ CUSTOMER_REPORT_MODE: 'live', CUSTOMER_REPORT_BRANDING: 'approved' }), /<image href="data:image\/jpeg/);
  assert.match(run({ CUSTOMER_REPORT_MODE: 'live' }), /font-family: "Lato"/);   // the font (OFL) stays
});
