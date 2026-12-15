// Architecture of the EWS in the infographic style: the current system (branch main, running on GCP) and the system
// with the AI agent (branch feat/ai-agent). Writes docs/images/arsitektur-sistem-saat-ini.svg and
// docs/images/arsitektur-sistem-ai-agent.svg, plus a render page per figure in the temp folder. Usage:
//   node docs/tools/figure-arsitektur-v2.js [output dir]   then render each printed render page to PNG at 2x, e.g.
//   chrome --headless=new --force-device-scale-factor=2 --window-size=1720,<height> --screenshot=<name>.png <render page>
// Sources: docker-compose.yml, n8n/workflows/ews-pipeline.json (both branches), agent/src (feat/ai-agent), README §4 and §6.
const fs = require('fs');
const os = require('os');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, '..', 'images');
fs.mkdirSync(out, { recursive: true });

const C = {
  text: '#1D1D1F', sub: '#6E6E73', faint: '#8E8E93', line: '#D2D2D7', card: '#FFFFFF', bg: '#FBFBFD', zone: '#F2F2F7',
  blue: '#0071E3', blueSoft: '#EEF5FF', ai: '#C8501E', aiSoft: '#FFF3EC', aiLine: '#F2C3A8',
  green: '#248A3D', purple: '#8944AB', gray: '#8E8E93', red: '#C9342B',
};
const FONT = `'Segoe UI', -apple-system, BlinkMacSystemFont, Inter, Roboto, Arial, sans-serif`;
const W = 1720, M = 60;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function figure(agent) {
  const b = [];
  const text = (x, y, s, { size = 14, weight = 400, fill = C.text, anchor = 'start' } = {}) =>
    b.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`);
  const lines = (x, y, list, opts = {}, step = 19) => list.forEach((s, i) => text(x, y + i * step, s, opts));
  const pill = (x, y, label, color, { fill = '#fff', size = 12, solid = false } = {}) => {
    const w = label.length * size * 0.56 + 16;
    b.push(`<rect x="${x - w / 2}" y="${y - 10}" width="${w}" height="20" rx="10" fill="${solid ? color : fill}" stroke="${color}"/>`);
    text(x, y + 4, label, { size, weight: 600, fill: solid ? '#fff' : color, anchor: 'middle' });
  };
  const baru = (x, y) => pill(x, y, 'BARU', C.ai, { solid: true, size: 11 });
  // card with a coloured accent strip on the left
  function card(x, y, w, h, title, sub, body, { accent = C.blue, fill = C.card, stroke = C.line, isNew = false, size = 13.5, step = 19, titleSize = 17 } = {}) {
    b.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${fill}" stroke="${isNew ? C.ai : stroke}"${isNew ? ' stroke-width="1.6"' : ''}/>`);
    b.push(`<rect x="${x}" y="${y + 10}" width="5" height="${h - 20}" rx="2.5" fill="${accent}"/>`);
    text(x + 20, y + 28, title, { size: titleSize, weight: 700 });
    if (isNew) baru(x + 20 + title.length * titleSize * 0.56 + 30, y + 23);
    if (sub) text(x + 20, y + 48, sub, { size: 13, fill: C.sub });
    lines(x + 20, y + (sub ? 72 : 52), body, { size }, step);
  }
  const markers = { [C.blue]: 'ab', [C.ai]: 'ao', [C.green]: 'ag', [C.purple]: 'ap', [C.gray]: 'ay' };
  function arrow(points, color, { dash = '', label = null, labelAt = null, start = false, halo = false, head = true } = {}) {
    const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
    if (halo) b.push(`<path d="${d}" fill="none" stroke="${C.bg}" stroke-width="9"/>`);
    b.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="2.2"${dash ? ` stroke-dasharray="${dash}"` : ''}${head ? ` marker-end="url(#${markers[color]})"` : ''}${start ? ` marker-start="url(#${markers[color]})"` : ''}/>`);
    if (label) pill(labelAt[0], labelAt[1], label, color);
  }

  // ---------- header
  text(M, 76, agent ? 'Arsitektur sistem EWS dengan AI agent' : 'Arsitektur sistem EWS saat ini', { size: 38, weight: 700 });
  text(M, 112, agent
    ? 'Branch feat/ai-agent. Komponen bertanda BARU: layanan ews-agent menyelidiki setiap alarm dengan tools hanya-baca, dan Ops Copilot menjawab tim shift.'
    : 'Versi main, yang berjalan di server Google Cloud: deteksi aturan SOP, prediksi statistik, satu panggilan Claude per alarm, notifikasi, laporan pelanggan.',
  { size: 18, fill: C.sub });
  b.push(`<rect x="${M}" y="132" width="${W - 2 * M}" height="40" rx="10" fill="${agent ? C.aiSoft : C.blueSoft}"/>`);
  text(M + 18, 158, agent
    ? 'Status: kode sudah ada dan lulus 26 tes dengan Claude tiruan. Belum diuji dengan Claude sungguhan dan belum aktif di server GCP.'
    : 'Prinsip: mesin aturan mendeteksi, Claude memberi saran, teknisi memutuskan. Sistem hanya membaca data; tidak ada perintah ke BMS atau peralatan.',
  { size: 16, weight: 600, fill: agent ? C.ai : C.blue });

  // ---------- zones
  const LX = M, LW = 240, SX = 330, SW = 1040, RX = 1400, RW = 260;
  text(LX, 214, 'PENGGUNA & SUMBER DATA', { size: 13.5, weight: 700, fill: C.sub });
  text(SX, 214, 'SERVER GOOGLE CLOUD · DOCKER COMPOSE (SATU HOST)', { size: 13.5, weight: 700, fill: C.sub });
  text(RX, 214, 'LAYANAN LUAR (INTERNET)', { size: 13.5, weight: 700, fill: C.sub });
  const ZB = 1048;
  b.push(`<rect x="${SX}" y="228" width="${SW}" height="${ZB - 228}" rx="16" fill="${C.zone}" stroke="${C.line}" stroke-dasharray="6 5"/>`);

  // ---------- left column
  card(LX, 250, LW, 122, 'Teknisi & supervisor', 'Browser komputer atau HP',
    agent ? ['Pantau, tanggapi alarm, EOP,', 'nilai saran, tanya Copilot'] : ['Pantau, tanggapi alarm,', 'jalankan EOP, nilai saran']);
  card(LX, 396, LW, 100, 'Tim Service Delivery', null, ['Periksa dan kirim laporan', 'bulanan pelanggan'], { accent: C.purple });
  card(LX, 520, LW, 122, 'BMS NeutraDC', 'Ekspor CSV / JSON', ['Suhu & RH rak, baterai UPS,', 'uji genset · tiap 10 menit']);

  // ---------- access row
  card(350, 250, 190, 120, 'Cloudflare', 'Tunnel HTTPS', ['Alamat publik', '→ dashboard :8088'], { accent: C.gray });
  card(560, 250, 790, 120, 'Dashboard · Vue 3 + nginx', 'Login untuk semua halaman dan API · bahasa ID / EN · /api diteruskan ke layanan internal', [
    agent ? 'Beranda · Monitoring · Prediksi · Standar · Dokumen · Pelanggan · Copilot (BARU)' : 'Beranda · Monitoring · Prediksi · Standar · Dokumen · Pelanggan',
    agent ? 'Tiket: tanggapi, EOP, RCA, penilaian, ekspor CSV, investigasi AI agent (BARU)' : 'Tiket: tanggapi alarm, EOP, RCA, penilaian saran, ekspor CSV',
  ], { size: 14, step: 21 });

  // ---------- orchestration row
  const NY = 420, NH = 340;
  const step = (x, y, n, s, color = C.blue, bold = false) => {
    b.push(`<circle cx="${x + 10}" cy="${y - 5}" r="10" fill="${color}"/>`);
    text(x + 10, y - 0.5, n, { size: 11.5, weight: 700, fill: '#fff', anchor: 'middle' });
    text(x + 30, y, s, { size: 14, fill: color === C.blue ? C.text : color, weight: bold ? 600 : 400 });
  };
  if (!agent) {
    b.push(`<rect x="350" y="${NY}" width="1000" height="${NH}" rx="12" fill="${C.card}" stroke="${C.line}"/>`);
    b.push(`<rect x="350" y="${NY + 10}" width="5" height="${NH - 20}" rx="2.5" fill="${C.ai}"/>`);
    text(370, NY + 30, 'n8n 2.50.6', { size: 18, weight: 700 });
    text(470, NY + 30, '· orkestrasi workflow · port 5678, hanya bisa dibuka dari server', { size: 14, fill: C.sub });
    // pipeline
    b.push(`<rect x="370" y="${NY + 48}" width="480" height="276" rx="10" fill="${C.bg}" stroke="${C.line}"/>`);
    text(388, NY + 74, 'ews-pipeline', { size: 15.5, weight: 700 });
    text(498, NY + 74, 'setiap run, dari data masuk sampai notifikasi', { size: 13, fill: C.sub });
    [['1', 'Terima data: /api/ingest (BMS) atau tombol Simulasi'], ['2', 'Normalisasi dan simpan run (bukti alarm dikunci)'], ['3', 'Mesin aturan SOP UMRO v2: severity (tanpa AI)'],
      ['4', 'Lampirkan data aset dan prosedur (playbook, EOP)'], ['5', 'Claude: satu panggilan per alarm · gagal → templat', C.ai, true],
      ['6', 'Matriks SOP: batas waktu, PIC, eskalasi'], ['7', 'Simpan alarm, saran, bukti, salinan aset'], ['8', 'Notifikasi: WhatsApp (Waspada+), email (Kritis+)', C.green, true]]
      .forEach(([n, s, color, bold], i) => step(390, NY + 106 + i * 28.5, n, s, color, bold));
    // dashboard api
    b.push(`<rect x="870" y="${NY + 48}" width="460" height="172" rx="10" fill="${C.bg}" stroke="${C.line}"/>`);
    text(888, NY + 74, 'ews-dashboard-api', { size: 15.5, weight: 700 });
    text(1036, NY + 74, 'API untuk dashboard', { size: 13, fill: C.sub });
    ['Data dashboard, riwayat sensor, dokumen', 'Prediksi dan rencana baterai (statistik, tanpa AI)', 'Tanggapi alarm, EOP, RCA, ekspor CSV',
      'Persetujuan revisi EOP', 'CRM pelanggan dan laporan PDF'].forEach((s, i) => {
      b.push(`<circle cx="${893}" cy="${NY + 100 + i * 23 - 5}" r="3.5" fill="${C.blue}"/>`);
      text(906, NY + 100 + i * 23, s, { size: 14 });
    });
    b.push(`<rect x="870" y="${NY + 232}" width="460" height="92" rx="10" fill="${C.bg}" stroke="${C.line}"/>`);
    text(888, NY + 258, 'Jadwal otomatis', { size: 15.5, weight: 700 });
    text(888, NY + 282, 'Tiap 5 menit: eskalasi alarm belum ditanggapi (L1–L5)', { size: 14 });
    text(888, NY + 304, 'Tanggal 1, 08.00 WIB: draf laporan pelanggan bulan lalu', { size: 14 });
  } else {
    // ews-agent (left)
    b.push(`<rect x="350" y="${NY}" width="460" height="${NH}" rx="12" fill="${C.aiSoft}" stroke="${C.ai}" stroke-width="1.6"/>`);
    b.push(`<rect x="350" y="${NY + 10}" width="5" height="${NH - 20}" rx="2.5" fill="${C.ai}"/>`);
    text(370, NY + 30, 'ews-agent', { size: 18, weight: 700 });
    baru(495, NY + 25);
    text(370, NY + 52, 'Node.js 24 + Anthropic SDK · port 8000, hanya internal', { size: 13, fill: C.sub });
    const sec = (y, title, list) => { text(370, y, title, { size: 15, weight: 700, fill: C.ai }); lines(370, y + 20, list, { size: 13.5 }, 18.5); };
    sec(NY + 82, 'Investigator Agent (setiap alarm)', ['Dipanggil n8n. Claude memilih tool, membaca hasilnya,', 'dan mengulang sampai bukti cukup.', 'Maksimal 8 langkah dan 150 detik per alarm.']);
    sec(NY + 164, 'Ops Copilot (menu Copilot)', ['Menjawab pertanyaan tim shift, dengan sumber data.']);
    sec(NY + 214, '9 tools hanya-baca', ['riwayat sensor · rak tetangga · profil aset · prediksi ·', 'redundansi · kasus serupa · cari SOP · alarm · risiko']);
    sec(NY + 278, 'Pagar keamanan', ['Hanya SELECT view agent.* · tidak bisa mengubah severity']);
    // n8n (right)
    b.push(`<rect x="850" y="${NY}" width="500" height="${NH}" rx="12" fill="${C.card}" stroke="${C.line}"/>`);
    b.push(`<rect x="850" y="${NY + 10}" width="5" height="${NH - 20}" rx="2.5" fill="${C.blue}"/>`);
    text(870, NY + 30, 'n8n 2.50.6', { size: 18, weight: 700 });
    text(970, NY + 30, '· ews-pipeline setiap run', { size: 14, fill: C.sub });
    [['1', 'Terima data: /api/ingest atau Simulasi'], ['2', 'Normalisasi dan simpan run'], ['3', 'Mesin aturan SOP UMRO v2 (tanpa AI)'],
      ['4', 'Lampirkan data aset dan prosedur'], ['5', 'AI agent menyelidiki → ews-agent', C.ai, true],
      ['5b', 'Agent gagal → satu panggilan Claude → templat', C.ai], ['6', 'Matriks SOP: batas waktu, PIC, eskalasi'],
      ['7', 'Simpan alarm, saran, jejak investigasi'], ['8', 'Notifikasi WhatsApp dan email', C.green, true]]
      .forEach(([n, s, color, bold], i) => step(870, NY + 66 + i * 28, n, s, color, bold));
    text(870, NY + NH - 14, 'Juga: API dashboard, prediksi, eskalasi tiap 5 menit, draf laporan tgl 1.', { size: 12.5, fill: C.sub });
  }

  // ---------- data row
  const DY = 810, DH = 200;
  if (!agent) {
    card(350, DY, 300, DH, 'PostgreSQL 17', 'DB ews · pembacaan sensor 30 hari', ['runs · racks · rack_readings', 'findings: alarm, saran, salinan aset', 'procedure_logs · finding_events (audit)', 'rca_reports · document_approvals', 'customers · customer_reports']);
    card(670, DY, 250, DH, 'Basis pengetahuan', 'file JSON di repo', ['documents.json: SOP,', '13 playbook, EOP, KHS', 'assets.json: registri aset', 'escalation.json: L1–L5', 'dimuat saat impor n8n'], { accent: C.gray });
    card(940, DY, 190, DH, 'Gotenberg 8', 'HTML → PDF', ['laporan pelanggan', 'A4, 8 halaman'], { accent: C.purple });
    card(1150, DY, 200, DH, 'WAHA', 'WhatsApp API', ['port 3000, lokal', '1 nomor pengirim', 'tertaut lewat QR'], { accent: C.green });
  } else {
    card(350, DY, 330, DH, 'Basis pengetahuan', 'file JSON di repo', ['documents.json: SOP, 13 playbook, EOP', 'assets.json: registri aset', 'escalation.json: tangga L1–L5', 'dibaca n8n dan ews-agent'], { accent: C.gray });
    card(700, DY, 300, DH, 'PostgreSQL 17', 'DB ews · pembacaan 30 hari', ['runs · racks · rack_readings', 'findings · procedure_logs · RCA', 'customers · customer_reports', 'agent_traces: jejak agent (BARU)', 'view agent.* + role ews_agent (BARU)']);
    card(1020, DY, 150, DH, 'Gotenberg', 'HTML → PDF', ['laporan', 'pelanggan', 'A4'], { accent: C.purple });
    card(1190, DY, 160, DH, 'WAHA', 'WhatsApp API', ['port 3000,', 'lokal', '1 nomor'], { accent: C.green });
  }
  text(350, ZB - 16, 'Alat bantu admin: Mailpit (menangkap email saat uji) · Adminer (melihat isi database). Port internal hanya dapat dibuka dari server.', { size: 13, fill: C.sub });

  // ---------- right column
  card(RX, 420, RW, 140, 'Claude', 'Anthropic API (cloud)', agent
    ? ['Agent: loop tool use, effort low,', 'fallback model, prompt cache', 'Cadangan: satu panggilan']
    : ['Messages API, JSON tetap', 'Saran wajib sitasi SOP', 'Gagal → templat playbook'], { accent: C.ai });
  card(RX, 588, RW, 104, 'Gmail SMTP', null, ['Email supervisor: Kritis, Darurat', 'Laporan bulanan + PDF'], { accent: C.green });
  card(RX, 722, RW, 82, 'Pelanggan colocation', null, ['Laporan, hanya mode live'], { accent: C.purple });
  card(RX, 850, RW, 112, 'WhatsApp', 'Teknisi on-shift dan grup', ['Waspada ke atas, Cek sensor'], { accent: C.green });

  // ---------- arrows
  arrow([[300, 300], [350, 300]], C.blue);
  arrow([[300, 446], [315, 446], [315, 345], [350, 345]], C.blue);
  arrow([[300, 581], [315, 581], [315, 446]], C.blue, { head: false });
  arrow([[540, 310], [560, 310]], C.blue);
  if (!agent) {
    arrow([[850, 370], [850, 420]], C.blue, { label: '/api', labelAt: [850, 395] });
    arrow([[1350, 490], [1400, 490]], C.ai);
    arrow([[1350, 640], [1400, 640]], C.green);
    arrow([[500, 760], [500, 810]], C.blue, { start: true, label: 'SQL', labelAt: [500, 785] });
    arrow([[795, 810], [795, 760]], C.gray, { dash: '5 4', label: 'impor', labelAt: [795, 785] });
    arrow([[1035, 760], [1035, 810]], C.purple, { label: 'HTML → PDF', labelAt: [1035, 785] });
    arrow([[1250, 760], [1250, 810]], C.green, { label: 'pesan WA', labelAt: [1250, 785] });
  } else {
    arrow([[1100, 370], [1100, 420]], C.blue, { label: '/api', labelAt: [1100, 385] });
    arrow([[600, 370], [600, 420]], C.ai, { label: 'Copilot · /api/agent', labelAt: [600, 395] });
    arrow([[760, 420], [760, 405], [1385, 405], [1385, 450], [1400, 450]], C.ai, { halo: true, label: 'loop tool use', labelAt: [1290, 405] });
    arrow([[850, 545], [810, 545]], C.ai);
    arrow([[810, 575], [850, 575]], C.ai);
    arrow([[1350, 515], [1400, 515]], C.ai, { dash: '6 4' });
    arrow([[1350, 640], [1400, 640]], C.green);
    arrow([[515, 810], [515, 760]], C.gray, { dash: '5 4', label: 'dibaca', labelAt: [515, 785] });
    arrow([[760, 760], [760, 810]], C.blue, { label: 'SELECT saja', labelAt: [760, 785] });
    arrow([[920, 760], [920, 810]], C.blue, { start: true, label: 'SQL', labelAt: [920, 785] });
    arrow([[1095, 760], [1095, 810]], C.purple);
    arrow([[1270, 760], [1270, 810]], C.green);
  }
  arrow([[1350, 905], [1400, 905]], C.green);
  arrow([[1530, 692], [1530, 722]], C.purple, { dash: '5 4' });

  // ---------- legend and footer
  const LY = ZB + 44;
  [[C.blue, '', 'Data dan API'], [C.ai, '', 'Analisis AI (Claude)'], [C.green, '', 'Notifikasi'], [C.purple, '', 'Laporan pelanggan'], [C.gray, '5 4', 'Dimuat dari repo']]
    .forEach(([color, dash, label], i) => {
      const x = M + i * 250;
      b.push(`<line x1="${x}" y1="${LY - 5}" x2="${x + 34}" y2="${LY - 5}" stroke="${color}" stroke-width="2.6"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
      text(x + 44, LY, label, { size: 14, fill: C.sub });
    });
  if (agent) { baru(M + 1290, LY - 5); text(M + 1320, LY, 'komponen AI agent', { size: 14, fill: C.sub }); }
  b.push(`<line x1="${M}" y1="${LY + 22}" x2="${W - M}" y2="${LY + 22}" stroke="${C.line}"/>`);
  text(M, LY + 50, agent
    ? 'Severity, batas waktu, dan eskalasi tetap dari matriks SOP: agent tidak bisa mengubahnya. Bila agent gagal atau AGENT_ENABLED=off, n8n memakai satu panggilan Claude, lalu templat SOP.'
    : 'Severity, batas waktu, dan eskalasi selalu dari matriks SOP, bukan dari AI. Bila Claude gagal atau internet putus, saran memakai templat kartu playbook dan notifikasi tetap terkirim.',
  { size: 14.5, fill: C.sub });
  text(M, LY + 76, 'Sumber: docker-compose.yml, n8n/workflows/ews-pipeline.json' + (agent ? ' dan agent/src (branch feat/ai-agent)' : ' (branch main)') + ', README bagian 4 dan 6.', { size: 13, fill: C.faint });
  const H = LY + 104;

  const defs = Object.entries(markers).map(([color, id]) =>
    `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${color}"/></marker>`).join('');
  return { H, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
<defs>${defs}</defs>
<rect width="${W}" height="${H}" fill="${C.bg}"/>
${b.join('\n')}
</svg>` };
}

const result = [];
for (const [name, agent] of [['arsitektur-sistem-saat-ini', false], ['arsitektur-sistem-ai-agent', true]]) {
  const { svg, H } = figure(agent);
  fs.writeFileSync(path.join(out, `${name}.svg`), svg);
  const render = path.join(os.tmpdir(), `${name}-render.html`);
  fs.writeFileSync(render, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:${C.bg}}svg{display:block}</style></head><body>${svg}</body></html>`);
  result.push({ name, render, width: W, height: H });
}
console.log(JSON.stringify(result));
