// Architecture of the EWS with the AI agent (docs/images/arsitektur-ai-agent.svg + .png). Usage:
//   node docs/tools/figure-ai-agent.js [output dir]   then render the printed render page to PNG at 2x, e.g. headless Chrome:
//   chrome --headless=new --force-device-scale-factor=2 --window-size=1720,1290 --screenshot=arsitektur-ai-agent.png <render page>
const fs = require('fs');
const os = require('os');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, '..', 'images');
fs.mkdirSync(out, { recursive: true });

const C = {
  text: '#1D1D1F', sub: '#6E6E73', faint: '#8E8E93', line: '#D2D2D7', card: '#FFFFFF', group: '#F5F5F7', bg: '#FBFBFD',
  blue: '#0071E3', green: '#248A3D', purple: '#8E44AD', grey: '#8E8E93', ai: '#D97757', aiText: '#B4471B', aiFill: '#FFF5EF',
};
const FONT = `'Segoe UI', -apple-system, BlinkMacSystemFont, Inter, Roboto, Arial, sans-serif`;
const MONO = `Consolas, 'SF Mono', Menlo, monospace`;
const W = 1720, H = 1290;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const b = [];

// ---------- primitives
const text = (x, y, s, { size = 13.5, weight = 400, color = C.text, anchor = 'start', family = FONT } = {}) =>
  b.push(`<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${esc(s)}</text>`);
// Rich line: array of [text, {color, weight}] segments.
const rich = (x, y, segs, { size = 13.5, family = FONT } = {}) => {
  const spans = segs.map(([t, o = {}]) => `<tspan fill="${o.color || C.text}" font-weight="${o.weight || 400}">${esc(t)}</tspan>`).join('');
  b.push(`<text x="${x}" y="${y}" font-family="${family}" font-size="${size}">${spans}</text>`);
};
const rect = (x, y, w, h, { r = 14, fill = C.card, stroke = C.line, dash = '', sw = 1, filter = true } = {}) =>
  b.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}${filter ? ' filter="url(#sh)"' : ''}/>`);
const accent = (x, y, h, color) => b.push(`<rect x="${x}" y="${y + 12}" width="4" height="${h - 24}" rx="2" fill="${color}"/>`);
const badge = (x, y, label = 'BARU') => {
  const w = label.length * 7.4 + 16;
  b.push(`<rect x="${x - w}" y="${y}" width="${w}" height="20" rx="10" fill="${C.ai}"/>`);
  text(x - w / 2, y + 14, label, { size: 11, weight: 700, color: '#FFFFFF', anchor: 'middle' });
};
const pill = (cx, cy, label, color) => {
  const w = label.length * 6.6 + 16;
  b.push(`<rect x="${cx - w / 2}" y="${cy - 10}" width="${w}" height="20" rx="10" fill="${C.bg}" stroke="${color}" stroke-opacity=".45"/>`);
  text(cx, cy + 4.2, label, { size: 11.5, weight: 600, color, anchor: 'middle' });
};
const arrow = (pts, color, { dash = '', both = false, sw = 2 } = {}) => {
  const id = color.replace('#', '');
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' ');
  b.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''} marker-end="url(#a${id})"${both ? ` marker-start="url(#a${id})"` : ''}/>`);
};
const dot = (x, y, color) => b.push(`<circle cx="${x}" cy="${y}" r="3.2" fill="${color}"/>`);

/** Card: title, subtitle, body lines. A line is a string, or {segs, dot, mono}. */
function card({ x, y, w, h, color, title, sub, lines = [], isNew = false, fill, stroke, titleSize = 16.5, gap = 23, first = 82, sw = 1, dash = '' }) {
  rect(x, y, w, h, { fill: fill || C.card, stroke: stroke || C.line, sw, dash });
  accent(x, y, h, color);
  text(x + 24, y + 31, title, { size: titleSize, weight: 700 });
  if (sub) text(x + 24, y + 52, sub, { size: 12.5, color: C.sub });
  lines.forEach((l, i) => {
    const ly = y + first + i * gap;
    if (typeof l === 'string') return text(x + 24, ly, l);
    if (l.dot) dot(x + 27, ly - 4.5, C.ai);
    rich(x + (l.dot ? 36 : 24), ly, l.segs);
  });
  if (isNew) badge(x + w - 14, y + 14);
}
const NEW = (t) => [t, { color: C.aiText, weight: 600 }];

// ---------- header
text(40, 56, 'Arsitektur sistem EWS NeutraDC dengan AI Agent', { size: 29, weight: 700 });
text(40, 86, 'Investigator Agent menyelidiki setiap alarm memakai tools hanya-baca. Ops Copilot menjawab pertanyaan operator. Deteksi, severity, dan eskalasi tetap milik rule engine dan matriks SOP.', { size: 14.5, color: C.sub });
b.push(`<line x1="40" y1="106" x2="${W - 40}" y2="106" stroke="${C.line}"/>`);
text(40, 138, 'PENGGUNA, DATA & NOTIFIKASI', { size: 12.5, weight: 600, color: C.sub });
text(345, 138, 'DOCKER COMPOSE · SATU HOST (VM GCP ATAU LAPTOP)', { size: 12.5, weight: 600, color: C.sub });
text(1390, 138, 'LAYANAN LUAR (INTERNET)', { size: 12.5, weight: 600, color: C.sub });

// ---------- left column: users, data source, notification channels
card({ x: 40, y: 160, w: 270, h: 140, color: C.blue, title: 'Teknisi & supervisor', sub: 'Browser desktop / HP', first: 78, gap: 21,
  lines: ['Pantau, nilai saran AI, jalankan EOP', { dot: true, segs: [NEW('Lihat jejak investigasi agent')] }, { dot: true, segs: [NEW('Tanya Ops Copilot (chat)')] }] });
card({ x: 40, y: 320, w: 270, h: 120, color: C.purple, title: 'Tim Service Delivery', sub: 'Account manager & reviewer', first: 78, gap: 21,
  lines: ['Periksa draf laporan bulanan', 'sebelum dikirim ke pelanggan'] });
card({ x: 40, y: 470, w: 270, h: 120, color: C.blue, title: 'BMS NeutraDC', sub: 'Ekspor CSV / JSON', first: 78, gap: 21,
  lines: ['Suhu & RH rak, baterai UPS,', 'uji genset · tiap 10 menit'] });
card({ x: 40, y: 620, w: 270, h: 130, color: C.green, title: 'Gmail SMTP', sub: 'Inbox supervisor & tim', first: 78, gap: 21,
  lines: ['Alarm Kritis & Darurat', 'Laporan bulanan + lampiran PDF'] });
card({ x: 40, y: 790, w: 270, h: 120, color: C.purple, title: 'Pelanggan colocation', sub: 'Kontak di tabel customers', first: 78, gap: 21,
  lines: ['Laporan bulanan email + PDF', 'hanya bila mode live'] });
card({ x: 40, y: 950, w: 270, h: 140, color: C.green, title: 'WhatsApp', sub: 'Teknisi on-shift / grup', first: 78, gap: 21,
  lines: ['Waspada ke atas + Cek sensor', { dot: true, segs: [NEW('Hasil investigasi agent')] }] });

// ---------- host group
rect(345, 152, 1000, 1023, { r: 22, fill: 'none', stroke: '#C7C7CC', dash: '6 6', filter: false });

card({ x: 365, y: 170, w: 470, h: 150, color: C.blue, title: 'Dashboard', sub: 'Vue 3 + nginx · login · ID/EN',
  lines: ['Beranda · Monitoring · Prediksi · Tiket · Pelanggan', { dot: true, segs: [NEW('Halaman Ops Copilot (chat dengan agent)')] }, { dot: true, segs: [NEW('Panel investigasi + jejak di detail alarm')] }] });
card({ x: 855, y: 170, w: 470, h: 150, color: C.grey, title: 'Basis pengetahuan (repo)', sub: 'Diinline ke n8n (n8n-init) · dibaca ews-agent (read-only)',
  lines: ['documents.json · SOP, playbook, EOP, katalog harga', 'assets.json · escalation.json · report-assets.json', { dot: true, segs: [NEW('Logika aset & prediksi dipakai ulang oleh tools')] }] });

// n8n frame (left)
rect(365, 350, 440, 580, { r: 16 });
accent(365, 350, 580, C.blue);
text(389, 382, 'n8n 2.50.6', { size: 18, weight: 700 });
text(492, 382, 'Workflow · port 5678 (localhost)', { size: 12.5, color: C.sub });

rect(380, 398, 410, 377, { r: 12, filter: false });
text(400, 426, 'ews-pipeline', { size: 16, weight: 700 });
text(505, 426, 'POST /ews/ingest · /ews/simulate', { size: 12, color: C.sub });
const steps = [
  [['Normalisasi data (JSON / CSV BMS)']],
  [['Simpan run (bukti alarm dikunci)']],
  [['Mesin aturan SOP UMRO v2 (deteksi)']],
  [['Lampirkan aset & prosedur (ARP / EOP)']],
  [['Investigator Agent (ews-agent)', { color: C.aiText, weight: 700 }]],
  [['Matriks severity: batas waktu & eskalasi']],
  [['Simpan temuan'], NEW(' + jejak investigasi')],
  [['Notifikasi WA & email'], NEW(' + hasil investigasi')],
];
steps.forEach((segs, i) => {
  const cy = 456 + i * 33;
  const isAgent = i === 4;
  b.push(`<circle cx="412" cy="${cy}" r="11" fill="${isAgent ? C.ai : '#EAF2FD'}"/>`);
  text(412, cy + 4.5, String(i + 1), { size: 12, weight: 700, color: isAgent ? '#FFFFFF' : C.blue, anchor: 'middle' });
  rich(433, cy + 5, segs);
});
rect(398, 718, 374, 46, { r: 10, fill: C.aiFill, stroke: C.ai, dash: '5 4', filter: false });
rich(412, 737, [['Bila agent mati / gagal / timeout:', { color: C.aiText, weight: 600 }]], { size: 12.5 });
text(412, 755, '1x Claude (jalur lama) → templat playbook', { size: 12.5 });

rect(380, 792, 410, 118, { r: 12, filter: false });
text(400, 819, 'ews-dashboard-api', { size: 15.5, weight: 700 });
text(548, 819, 'GET/POST /ews/*', { size: 12, color: C.sub });
text(400, 845, 'Dashboard, prediksi, tiket, RCA, ekspor, laporan', { size: 13 });
text(400, 867, 'Jadwal: eskalasi L1–L5 tiap 5 mnt, laporan bulanan', { size: 13 });
dot(403, 884.5, C.ai);
rich(412, 889, [NEW('AGENT_ENABLED=off → kembali ke jalur lama')], { size: 13 });

// ews-agent frame (right)
rect(820, 350, 505, 580, { r: 16, fill: '#FFFBF8', stroke: C.ai, sw: 1.5 });
accent(820, 350, 580, C.ai);
text(844, 382, 'ews-agent', { size: 18, weight: 700 });
text(936, 382, 'Node.js + Claude SDK · port 8000 (internal)', { size: 12.5, color: C.sub });
badge(1311, 366);

card({ x: 835, y: 398, w: 475, h: 377, color: C.ai, title: 'Investigator Agent', sub: 'POST /investigate · Claude · maks 8 langkah · fallback model',
  fill: C.aiFill, stroke: C.ai, sw: 1.2 });
const loop = ['Tujuan', 'Pilih tool', 'Amati hasil', 'Simpulkan'];
loop.forEach((l, i) => {
  const x = 859 + i * 112;
  b.push(`<rect x="${x}" y="467" width="94" height="28" rx="14" fill="#FFFFFF" stroke="${C.ai}"/>`);
  text(x + 47, 485.5, l, { size: 12.5, weight: 600, color: C.aiText, anchor: 'middle' });
  if (i < 3) arrow([[x + 95, 481], [x + 111, 481]], C.ai, { sw: 1.6 });
});
arrow([[859 + 2 * 112 + 47, 496], [859 + 2 * 112 + 47, 510], [859 + 112 + 47, 510], [859 + 112 + 47, 497]], C.ai, { sw: 1.6 });
text(859 + 1.5 * 112 + 47, 526, 'ulangi sampai bukti cukup', { size: 11.5, color: C.aiText, anchor: 'middle' });
text(859, 552, 'TOOLS (HANYA BACA)', { size: 11.5, weight: 700, color: C.sub });
const tools = [
  ['get_sensor_history', 'riwayat sensor / IR baterai / uji genset'],
  ['get_zone_neighbors', 'rak tetangga, blok satu string'],
  ['get_asset_profile', 'umur, status PM, harga, lead time'],
  ['run_forecast', 'tren Theil-Sen / Mann-Kendall'],
  ['check_redundancy', 'status N+1 (poka-yoke)'],
  ['find_similar_cases', 'alarm & RCA serupa 180 hari'],
  ['search_sop', 'playbook, SOP, katalog harga'],
];
tools.forEach(([n, d], i) => {
  const y = 577 + i * 23;
  text(859, y, n, { size: 12.5, weight: 600, family: MONO, color: C.text });
  text(1018, y, d, { size: 12.5, color: C.sub });
});
rich(859, 760, [['Keluaran: ', { weight: 600 }], ['JSON format lama + investigasi + jejak']], { size: 13 });

card({ x: 835, y: 792, w: 475, h: 118, color: C.ai, title: 'Ops Copilot', sub: 'POST /copilot ← dashboard /api/agent/copilot · Claude',
  fill: C.aiFill, stroke: C.ai, sw: 1.2, first: 77, gap: 21,
  lines: ['Tanya jawab: alarm terbuka, aset paling berisiko,', '+ list_findings, get_risk_overview · hanya baca'] });

// step 5 <-> agent
arrow([[790, 588], [833, 588]], C.ai);
arrow([[835, 621], [792, 621]], C.ai);

// bottom row: services of n8n (left) and the database (right)
const small = (x, y, color, title, sub, line) => card({ x, y, w: 215, h: 92, color, title, sub, lines: [line], titleSize: 15.5, first: 76 });
small(365, 960, C.green, 'WAHA', 'WhatsApp API · 3000 (localhost)', 'Alarm + eskalasi');
small(590, 960, C.purple, 'Gotenberg 8', 'HTML → PDF (Chromium)', 'Laporan A4 pelanggan');
small(365, 1063, C.grey, 'Mailpit', 'Email uji · port 8025', 'Pengganti Gmail saat uji');
small(590, 1063, C.blue, 'Adminer', 'Lihat isi DB · port 8081', 'Audit data & jejak agent');
card({ x: 820, y: 960, w: 505, h: 195, color: C.blue, title: 'PostgreSQL 17', sub: 'DB ews · pembacaan 30 hari', gap: 22, first: 80,
  lines: ['runs · racks · rack_readings · findings', 'finding_events · rca_reports · procedure_logs · customers', 'customer_reports · document_approvals',
    { dot: true, segs: [NEW('agent_traces: langkah & tool tiap investigasi')] }, { dot: true, segs: [NEW('view agent.* + role ews_agent: hanya SELECT, read-only')] }] });

// ---------- right column
pill(1535, 410, 'HTTPS · Messages API (tool use)', C.ai);
card({ x: 1390, y: 430, w: 290, h: 170, color: C.ai, title: 'Claude (Anthropic API)', sub: 'Messages API · JSON terstruktur',
  lines: [{ dot: true, segs: [NEW('Agent: loop tool use')] }, 'Fallback: 1x panggilan (n8n)', 'Wajib sitasi dokumen SOP'] });
card({ x: 1390, y: 640, w: 290, h: 262, color: C.ai, title: 'Pagar AI agent', sub: 'Sesuai SOP-AI-01 · otonomi L1/L2', fill: C.aiFill, stroke: '#F1C9B5', gap: 22,
  lines: ['Tools hanya baca (SELECT)', 'Severity tetap dari matriks SOP', 'Tanpa perintah ke BMS / peralatan', 'Maks 8 langkah + batas waktu',
    'Gagal → jalur lama → templat SOP', 'Setiap langkah tercatat (audit)', 'AGENT_ENABLED=off: sistem lama', 'Keputusan akhir tetap di teknisi'] });

// ---------- connectors
arrow([[310, 232], [363, 232]], C.blue); pill(336, 232, 'HTTP', C.blue);
arrow([[310, 380], [328, 380], [328, 292], [363, 292]], C.purple);
arrow([[310, 530], [378, 530]], C.blue); pill(340, 530, 'ingest', C.blue);
arrow([[600, 320], [600, 348]], C.blue); pill(632, 334, '/api', C.blue);
arrow([[828, 320], [828, 348]], C.ai); pill(905, 334, '/api/agent/*', C.ai);
arrow([[1090, 320], [1090, 348]], C.grey, { dash: '5 4' }); pill(1170, 334, '@code · @json (ro)', C.grey);
arrow([[1312, 480], [1388, 480]], C.ai, { both: true });
arrow([[472, 930], [472, 958]], C.green); pill(500, 945, 'WA', C.green);
arrow([[697, 930], [697, 958]], C.purple); pill(645, 945, 'HTML → PDF', C.purple);
arrow([[795, 930], [795, 944], [850, 944], [850, 958]], C.blue, { both: true }); pill(890, 944, 'SQL', C.blue);
arrow([[1100, 930], [1100, 958]], C.ai); pill(1190, 944, 'SELECT · ews_agent', C.ai);
arrow([[365, 685], [312, 685]], C.green); pill(338, 685, 'SMTP', C.green);
arrow([[175, 750], [175, 788]], C.purple, { dash: '5 4' }); pill(232, 769, 'mode live', C.purple);
arrow([[365, 1006], [312, 1006]], C.green);

// ---------- legend & footer
const ly = 1212;
const leg = (x, color, label, dash = '') => {
  b.push(`<line x1="${x}" y1="${ly - 4}" x2="${x + 30}" y2="${ly - 4}" stroke="${color}" stroke-width="2.5"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
  text(x + 40, ly, label, { size: 13, color: C.sub });
};
leg(40, C.blue, 'Data & API');
leg(180, C.ai, 'Analisis AI (Claude / agent)');
leg(420, C.green, 'Notifikasi');
leg(555, C.purple, 'Laporan pelanggan');
leg(735, C.grey, 'Impor saat build', '5 4');
badge(960, ly - 18);
text(968, ly, 'Komponen baru', { size: 13, color: C.sub });
dot(1100, ly - 4.5, C.ai);
rich(1110, ly, [NEW('Teks oranye'), [' = baru / diubah untuk AI agent', { color: C.sub }]], { size: 13 });
rich(40, 1252, [['Sistem tetap hanya membaca data. ', { weight: 700 }], ['Agent menyelidiki dan memberi saran berbukti (L1/L2); rule engine menentukan alarm dan severity; keputusan tetap di teknisi.']], { size: 13.5 });

const markers = [C.blue, C.ai, C.green, C.purple, C.grey].map((c) =>
  `<marker id="a${c.replace('#', '')}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${c}"/></marker>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><filter id="sh" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#000" flood-opacity=".07"/></filter>${markers}</defs>
<rect width="${W}" height="${H}" fill="${C.bg}"/>
${b.join('\n')}
</svg>`;
fs.writeFileSync(path.join(out, 'arsitektur-ai-agent.svg'), svg);
// render.html (the SVG in a page, for the PNG screenshot) goes to the temp folder, not into docs/images.
fs.writeFileSync(path.join(os.tmpdir(), 'arsitektur-ai-agent-render.html'), `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:${C.bg}}svg{display:block}</style></head><body>${svg}</body></html>`);
console.log(`written ${path.join(out, 'arsitektur-ai-agent.svg')}; render ${path.join(os.tmpdir(), 'arsitektur-ai-agent-render.html')} to PNG`);
