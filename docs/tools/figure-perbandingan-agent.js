// Infographic: the current system (one Claude call per alarm, branch main) compared with the AI agent version
// (branch feat/ai-agent): what differs, strengths and weaknesses, and the value for the system goals.
// Writes docs/images/perbandingan-sistem-ai-agent.svg and a render page. Usage:
//   node docs/tools/figure-perbandingan-agent.js [output dir]   then render the printed page to PNG at 2x, e.g. headless Chrome:
//   chrome --headless=new --force-device-scale-factor=2 --window-size=1720,<printed height> --screenshot=<png> <render page>
// Facts come from n8n/workflows/ews-pipeline.json (both branches), agent/src (config.js, tools.js, investigate.js) and README §5, §14.
const fs = require('fs');
const os = require('os');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, '..', 'images');
fs.mkdirSync(out, { recursive: true });
const NAME = 'perbandingan-sistem-ai-agent';

const C = {
  text: '#1D1D1F', sub: '#6E6E73', faint: '#8E8E93', line: '#D2D2D7', hair: '#F2F2F5', card: '#FFFFFF', bg: '#FBFBFD',
  blue: '#0071E3', blueFill: '#DCEBFC', blueSoft: '#EEF5FF',
  ai: '#C8501E', aiFill: '#FBE3D6', aiSoft: '#FDF3EE',
  green: '#248A3D', greenFill: '#E8F5EC', red: '#C9342B', redFill: '#FCEDEC', amber: '#8F7400', amberFill: '#FBF3D5',
  gray: '#6E6E73', grayFill: '#EEEEF1',
};
const FONT = `'Segoe UI', -apple-system, BlinkMacSystemFont, Inter, Roboto, Arial, sans-serif`;
const W = 1720, M = 60, IW = W - 2 * M, GAP = 20, HW = (IW - GAP) / 2;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const b = [];
const text = (x, y, s, { size = 15.5, weight = 400, fill = C.text, anchor = 'start' } = {}) =>
  b.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`);
const rect = (x, y, w, h, { fill = C.card, stroke = 'none', rx = 14, sw = 1, dash = '' } = {}) =>
  b.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
const card = (x, y, w, h, fill = C.card, stroke = C.line) => rect(x, y, w, h, { fill, stroke });
const label = (y, s) => text(M, y, s, { size: 14, weight: 700, fill: C.sub });

// Approximate text width for Segoe UI, good enough to wrap lines; every figure is checked visually after rendering.
function width(s, size, weight = 400) {
  let em = 0;
  for (const ch of s) {
    if (' .,:;\'|!()[]ijlrtf'.includes(ch)) em += 0.29;
    else if (/[A-Z]/.test(ch) || 'mw'.includes(ch)) em += 0.66;
    else if (/[0-9]/.test(ch)) em += 0.55;
    else em += 0.52;
  }
  return em * size * (weight >= 600 ? 1.05 : 1);
}
function wrap(s, max, size, weight) {
  const rows = [];
  let row = '';
  for (const word of s.split(' ')) {
    const next = row ? `${row} ${word}` : word;
    if (row && width(next, size, weight) > max) { rows.push(row); row = word; } else row = next;
  }
  if (row) rows.push(row);
  return rows;
}
// Wrapped paragraph; returns the y below the last line.
function para(x, y, s, max, opts = {}, step = Math.round((opts.size || 15.5) * 1.45)) {
  const rows = wrap(s, max, opts.size || 15.5, opts.weight || 400);
  rows.forEach((r, i) => text(x, y + i * step, r, opts));
  return y + rows.length * step;
}
const paraHeight = (s, max, size = 15.5, weight = 400, step = Math.round(size * 1.45)) => wrap(s, max, size, weight).length * step;
function chip(x, y, s, { fill, color, size = 13.5, weight = 700, h = 26, pad = 14 } = {}) {
  const w = Math.ceil(width(s, size, weight) + 2 * pad);
  rect(x, y, w, h, { fill, rx: h / 2 });
  text(x + w / 2, y + h / 2 + size * 0.36, s, { size, weight, fill: color, anchor: 'middle' });
  return w;
}
const arrow = (x1, y1, x2, y2, color = C.text) =>
  b.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2" marker-end="url(#arr-${color.slice(1)})"/>`);
function box(x, y, w, h, title, sub, { fill = C.card, stroke = C.line, color = C.text } = {}) {
  rect(x, y, w, h, { fill, stroke, rx: 12 });
  text(x + w / 2, y + 32, title, { size: 16, weight: 700, fill: color, anchor: 'middle' });
  wrap(sub, w - 24, 13.5).forEach((r, i) => text(x + w / 2, y + 54 + i * 19, r, { size: 13.5, fill: C.sub, anchor: 'middle' }));
}

// ---------- header
text(M, 76, 'Sistem saat ini dibanding sistem dengan AI agent', { size: 38, weight: 700 });
text(M, 112, 'Apa bedanya, kelebihan dan kekurangan masing-masing, dan nilai yang ditawarkan agent untuk tujuan EWS.', { size: 19, fill: C.sub });
rect(M, 134, IW, 74, { fill: C.blueSoft, rx: 12 });
text(M + 20, 163, 'Intinya: agent menambah kedalaman analisis, bukan kemampuan deteksi.', { size: 18, weight: 700, fill: C.blue });
text(M + 20, 191, 'Mesin aturan SOP tetap mendeteksi alarm dan menentukan severity, batas waktu, dan eskalasi. AI hanya menyarankan, dan teknisi memverifikasi.', { size: 16, fill: C.text });

// ---------- 1 what differs
let Y = 256;
label(Y, '1 · APA BEDANYA: HANYA LANGKAH 5, CARA CLAUDE MENYUSUN SARAN');
const CY = Y + 14, CH = 404;
function system(x, { title, sub, status, color, soft, fill, flow, dataTitle, data, cols, note, analogy }) {
  card(x, CY, HW, CH);
  rect(x, CY, 8, CH, { fill: color, rx: 4 });
  text(x + 30, CY + 42, title, { size: 23, weight: 700, fill: color });
  text(x + 30, CY + 68, sub, { size: 15.5, fill: C.sub });
  const sw = width(status[0], 13, 700) + 28;
  chip(x + HW - 26 - sw, CY + 24, status[0], { fill: status[1], color: status[2], size: 13 });
  flow(x + 30, CY + 92);
  text(x + 30, CY + 246, dataTitle, { size: 15, weight: 700 });
  const cw = (HW - 60 - (cols - 1) * 10) / cols;
  data.forEach((d, i) => {
    const cx = x + 30 + (i % cols) * (cw + 10), cy = CY + 262 + Math.floor(i / cols) * 34;
    rect(cx, cy, cw, 26, { fill: soft, rx: 8 });
    text(cx + 12, cy + 18, d, { size: 13.5, weight: 600, fill: color });
  });
  if (note) para(x + 30, CY + 324, note, HW - 60, { size: 15 });
  text(x + 30, CY + CH - 22, analogy, { size: 14.5, fill: C.sub });
}
system(M, {
  title: 'Sistem saat ini', sub: 'Satu panggilan Claude per alarm. Branch main.', status: ['AKTIF DI GCP', C.greenFill, C.green],
  color: C.blue, soft: C.blueSoft, cols: 3,
  flow: (x, y) => {
    box(x, y, 222, 120, 'n8n menyiapkan', 'paket data tetap untuk setiap alarm');
    arrow(x + 226, y + 60, x + 262, y + 60);
    box(x + 266, y, 196, 120, 'Claude', '1 panggilan · maks 120 detik', { fill: C.aiSoft, stroke: C.aiFill, color: C.ai });
    arrow(x + 466, y + 60, x + 502, y + 60);
    box(x + 506, y, 224, 120, 'Saran', 'aksi segera, langkah, penyebab, biaya, rujukan SOP');
  },
  dataTitle: 'Data yang dibaca Claude: 3 sumber, dipilih oleh n8n',
  data: ['Detail alarm dan fakta', 'Profil aset', 'Dokumen SOP modul ini'],
  note: 'Claude tidak bisa meminta data lain, misalnya rak tetangga atau riwayat sensor. Teknisi memeriksanya sendiri di dashboard.',
  analogy: 'Analogi: dokter yang membaca hasil lab yang sudah disiapkan.',
});
system(M + HW + GAP, {
  title: 'Sistem dengan AI agent', sub: 'Investigasi bertahap dengan tools. Branch feat/ai-agent.', status: ['BELUM AKTIF', C.amberFill, C.amber],
  color: C.ai, soft: C.aiSoft, cols: 3,
  flow: (x, y) => {
    box(x, y, 150, 120, 'Alarm', 'dari mesin aturan SOP');
    arrow(x + 154, y + 60, x + 186, y + 60);
    rect(x + 190, y, 316, 120, { fill: C.aiSoft, stroke: C.ai, rx: 12, dash: '6 4' });
    text(x + 348, y + 26, 'LOOP · MAKS 8 LANGKAH · 150 DETIK', { size: 12, weight: 700, fill: C.ai, anchor: 'middle' });
    rect(x + 204, y + 42, 128, 62, { fill: C.card, stroke: C.aiFill, rx: 10 });
    text(x + 268, y + 68, 'Claude', { size: 15, weight: 700, fill: C.ai, anchor: 'middle' });
    text(x + 268, y + 89, 'memilih tool', { size: 13, fill: C.sub, anchor: 'middle' });
    rect(x + 364, y + 42, 128, 62, { fill: C.card, stroke: C.aiFill, rx: 10 });
    text(x + 428, y + 68, 'ews-agent', { size: 15, weight: 700, fill: C.ai, anchor: 'middle' });
    text(x + 428, y + 89, 'menjalankannya', { size: 13, fill: C.sub, anchor: 'middle' });
    arrow(x + 334, y + 64, x + 360, y + 64, C.ai);
    arrow(x + 362, y + 84, x + 336, y + 84, C.ai);
    arrow(x + 510, y + 60, x + 542, y + 60);
    box(x + 546, y, 184, 120, 'Saran + bukti', 'kesimpulan dan 2–5 bukti, masing-masing dengan sumber');
  },
  dataTitle: 'Data yang bisa dibaca Claude: 9 tools hanya-baca, dipilih oleh Claude sendiri',
  data: ['Riwayat sensor', 'Rak tetangga', 'Profil aset', 'Prediksi statistik', 'Cek redundansi', 'Kasus serupa', 'Cari SOP', 'Daftar alarm', 'Ringkasan risiko'],
  analogy: 'Analogi: dokter yang memesan pemeriksaan tambahan sampai yakin.',
});
// shared strip
Y = CY + CH + 16;
rect(M, Y, IW, 46, { fill: C.grayFill, rx: 12 });
text(M + 20, Y + 29, 'Sama di kedua sistem', { size: 15, weight: 700 });
let sx = M + 200;
['Mesin aturan dan severity', 'Batas waktu SOP', 'Eskalasi L1–L5', 'Statistika prediksi', 'WhatsApp dan email', 'Templat SOP bila AI gagal', 'Penilaian Tepat/Keliru']
  .forEach((s) => { sx += chip(sx, Y + 10, s, { fill: C.card, color: C.text, size: 13, weight: 600 }) + 8; });

// ---------- 2 comparison table
Y += 100;
label(Y, '2 · PERBANDINGAN PER ASPEK');
const TC = [300, 650, 650];
const ROWS = [
  ['Siapa memilih data', 'n8n. Paketnya selalu sama untuk setiap alarm.', 'Claude. Claude memilih tool sesuai kasus, lalu berhenti bila buktinya cukup.'],
  ['Isi saran', 'Aksi segera, langkah, penyebab, biaya, dan rujukan SOP.', 'Sama, ditambah kesimpulan investigasi dan 2–5 bukti. Setiap bukti menyebut tool sumbernya.'],
  ['Panggilan Claude per alarm', '1 panggilan.', 'Beberapa panggilan, paling banyak 8 langkah.'],
  ['Waktu tunggu AI sebelum notifikasi', 'Panggilan Claude paling lama 120 detik.', 'Investigasi paling lama 150 detik. Bila agent gagal, jalur cadangan menambah hingga 120 detik (kasus terburuk ± 4,5 menit).'],
  ['Biaya Claude per alarm', '± Rp1.400 (Opus 5.5, diukur dari 34 alarm).', 'Lebih tinggi karena ada beberapa panggilan. Angkanya belum diukur.'],
  ['Konsistensi', 'Data masuk selalu sama, jadi hasil relatif stabil.', 'Langkah investigasi bisa berbeda setiap kali dijalankan.'],
  ['Tanya-jawab', 'Tidak ada.', 'Ops Copilot di dashboard menjawab pertanyaan tim shift dengan tools yang sama.'],
  ['Jejak audit', 'Saran dan sumbernya tersimpan di tiket.', 'Sama, ditambah setiap langkah tool di tabel agent_traces.'],
  ['Komponen dan data keluar', 'Tanpa service tambahan. Detail alarm, profil aset, dan dokumen SOP dikirim ke Claude.', '+1 service (ews-agent) dan user database hanya-baca. Lebih banyak data dikirim: riwayat sensor dan rak tetangga.'],
  ['Status', 'Aktif di GCP dan sudah diuji.', 'Kode selesai dan lulus 26 tes dengan Claude tiruan. Belum diuji dengan Claude sungguhan.'],
];
let TY = Y + 14;
rect(M, TY, IW, 44, { fill: C.grayFill, rx: 10 });
text(M + 18, TY + 28, 'Aspek', { size: 15, weight: 700, fill: C.sub });
text(M + TC[0] + 18, TY + 28, 'Sistem saat ini', { size: 15, weight: 700, fill: C.blue });
text(M + TC[0] + TC[1] + 18, TY + 28, 'Sistem dengan AI agent', { size: 15, weight: 700, fill: C.ai });
TY += 44;
const tableTop = TY;
ROWS.forEach(([a, cur, agent], i) => {
  const hgt = Math.max(paraHeight(a, TC[0] - 36, 15, 600), paraHeight(cur, TC[1] - 36), paraHeight(agent, TC[2] - 36)) + 22;
  if (i % 2) rect(M, TY, IW, hgt, { fill: C.hair, rx: 0 });
  para(M + 18, TY + 27, a, TC[0] - 36, { size: 15, weight: 600 });
  para(M + TC[0] + 18, TY + 27, cur, TC[1] - 36);
  para(M + TC[0] + TC[1] + 18, TY + 27, agent, TC[2] - 36);
  TY += hgt;
});
rect(M, tableTop - 44, IW, TY - tableTop + 44, { fill: 'none', stroke: C.line, rx: 10 });

// ---------- 3 strengths and weaknesses
Y = TY + 56;
label(Y, '3 · KELEBIHAN DAN KEKURANGAN');
const PROS = {
  cur: {
    plus: [
      'Sederhana dan sudah berjalan di server GCP.',
      'Murah: ± Rp1.400 per alarm.',
      'Cepat dan mudah diaudit: satu panggilan, data masuk selalu sama.',
      'Tetap berjalan tanpa AI: templat kartu playbook mengambil alih.',
    ],
    minus: [
      'Claude tidak bisa meminta data di luar paket alarm.',
      'Penyebab belum dicek dengan data pembanding seperti rak tetangga atau kasus serupa, jadi saran lebih umum.',
      'Teknisi masih membuka dashboard untuk memeriksa rak tetangga dan riwayat.',
      'Tidak ada fitur tanya-jawab.',
    ],
  },
  agent: {
    plus: [
      'Menyelidiki penyebab dengan bukti: sensor rusak atau masalah nyata.',
      'Saran memakai redundansi saat ini, prediksi, dan kasus serupa beserta penilaian teknisi sebelumnya.',
      'Ops Copilot menjawab pertanyaan tim shift, mis. "rak mana paling berisiko?"',
      'Aman: tools hanya-baca, severity tidak bisa diubah, ada jalur cadangan.',
    ],
    minus: [
      'Notifikasi menunggu investigasi, hingga ± 4,5 menit pada kasus terburuk.',
      'Biaya per alarm lebih tinggi dan belum diukur.',
      'Hasil bisa berbeda setiap kali dan bisa salah tafsir.',
      'Lebih banyak komponen dirawat dan lebih banyak data dikirim ke Anthropic.',
    ],
  },
};
const PY = Y + 14;
const colW = (HW - 60 - 24) / 2;
const listHeight = (list) => list.reduce((h, s) => h + paraHeight(s, colW - 30, 15) + 12, 0);
const h3 = 98 + Math.max(...[PROS.cur, PROS.agent].flatMap(({ plus, minus }) => [listHeight(plus), listHeight(minus)]));
function prosCons(x, title, color, { plus, minus }) {
  const h = h3;
  card(x, PY, HW, h);
  rect(x, PY, 8, h, { fill: color, rx: 4 });
  text(x + 30, PY + 40, title, { size: 21, weight: 700, fill: color });
  [[plus, 'Kelebihan', C.green, C.greenFill, '+', x + 30], [minus, 'Kekurangan', C.red, C.redFill, '−', x + 30 + colW + 24]].forEach(([list, head, col, fill, sign, cx]) => {
    text(cx, PY + 74, head, { size: 15, weight: 700, fill: col });
    let yy = PY + 104;
    list.forEach((s) => {
      b.push(`<circle cx="${cx + 10}" cy="${yy - 5}" r="10" fill="${fill}"/>`);
      text(cx + 10, yy, sign, { size: 16, weight: 700, fill: col, anchor: 'middle' });
      yy = para(cx + 30, yy, s, colW - 30, { size: 15 }) + 12;
    });
  });
}
prosCons(M, 'Sistem saat ini', C.blue, PROS.cur);
prosCons(M + HW + GAP, 'Sistem dengan AI agent', C.ai, PROS.agent);

// ---------- 4 value for the goals
Y = PY + h3 + 56;
label(Y, '4 · NILAI UNTUK TUJUAN SISTEM (MASALAH DARI KUNJUNGAN DC SERPONG DAN TARGET KPI MVP)');
const VC = [390, 520, 530, 160];
const VALUE = [
  ['Alarm terlambat', 'KPI: deteksi dini ≥ 80 %',
    'Mesin aturan membaca durasi, laju, dan tren. Statistika memprediksi tanggal tembus batas.',
    'Deteksi tidak berubah. Agent hanya memasukkan hasil prediksi ke dalam saran.', ['TETAP', C.grayFill, C.gray]],
  ['Sensor bisa salah, alarm palsu', 'KPI: alarm palsu ≤ 5 per minggu per hall',
    'Aturan kualitas data (S-Q1 sampai S-Q3) menandai Cek sensor.',
    'Agent membandingkan rak tetangga dan riwayat, lalu menyimpulkan sensor rusak atau masalah nyata. Teknisi lebih cepat memutuskan. Jumlah alarm tetap ditentukan aturan.', ['MEMBANTU', C.blueFill, C.blue]],
  ['SOP tersebar', 'KPI: saran AI tepat ≥ 70 %',
    'Claude menyusun saran dari kartu playbook dan dokumen SOP yang disiapkan n8n.',
    'Agent menambah bukti dari data: rak tetangga, redundansi saat ini, dan kasus serupa beserta penilaian Tepat/Keliru sebelumnya. Ini nilai utama agent, tetapi harus dibuktikan dengan penilaian teknisi.', ['NILAI UTAMA', C.greenFill, C.green]],
  ['Data manual, tren sulit terlihat', 'Tanpa KPI khusus',
    'Dashboard, halaman Prediksi, dan ekspor CSV.',
    'Ops Copilot: tim shift bertanya dengan kalimat biasa, tanpa membuka banyak halaman.', ['MEMBANTU', C.blueFill, C.blue]],
  ['Respons tepat waktu', 'Matriks SOP: Darurat 5 menit, Kritis 15 menit',
    'Panggilan Claude dibatasi 120 detik, sehingga notifikasi tidak lama tertahan. Eskalasi berjalan setelahnya.',
    'Diagnosis lebih cepat setelah notifikasi diterima. Tetapi notifikasi bisa tertunda hingga ± 4,5 menit.', ['RISIKO', C.redFill, C.red]],
];
TY = Y + 14;
rect(M, TY, IW, 44, { fill: C.grayFill, rx: 10 });
text(M + 18, TY + 28, 'Masalah dan target', { size: 15, weight: 700, fill: C.sub });
text(M + VC[0] + 18, TY + 28, 'Yang sudah dicapai sistem saat ini', { size: 15, weight: 700, fill: C.blue });
text(M + VC[0] + VC[1] + 18, TY + 28, 'Tambahan dari AI agent', { size: 15, weight: 700, fill: C.ai });
text(M + VC[0] + VC[1] + VC[2] + 18, TY + 28, 'Dampak agent', { size: 15, weight: 700, fill: C.sub });
TY += 44;
const valueTop = TY;
VALUE.forEach(([problem, kpi, cur, agent, [badge, bf, bc]], i) => {
  const hLeft = paraHeight(problem, VC[0] - 36, 16, 700) + paraHeight(kpi, VC[0] - 36, 14);
  const hgt = Math.max(hLeft, paraHeight(cur, VC[1] - 36), paraHeight(agent, VC[2] - 36)) + 26;
  if (i % 2) rect(M, TY, IW, hgt, { fill: C.hair, rx: 0 });
  const yk = para(M + 18, TY + 29, problem, VC[0] - 36, { size: 16, weight: 700 });
  para(M + 18, yk, kpi, VC[0] - 36, { size: 14, fill: C.sub });
  para(M + VC[0] + 18, TY + 29, cur, VC[1] - 36);
  para(M + VC[0] + VC[1] + 18, TY + 29, agent, VC[2] - 36);
  chip(M + VC[0] + VC[1] + VC[2] + 18, TY + 12, badge, { fill: bf, color: bc, size: 12.5 });
  TY += hgt;
});
rect(M, valueTop - 44, IW, TY - valueTop + 44, { fill: 'none', stroke: C.line, rx: 10 });

// ---------- 5 recommendation
Y = TY + 56;
label(Y, '5 · REKOMENDASI: AKTIFKAN AGENT SETELAH TERBUKTI, BUKAN SEBELUMNYA');
const RC = (IW - 3 * GAP) / 4;
const STEPS = [
  ['Pertahankan sistem saat ini', 'Sistem saat ini sudah aktif dan mengikuti alur SOP. Jadikan sistem ini dasar perbandingan.'],
  ['Uji agent dengan Claude sungguhan', 'Jalankan 20–30 alarm simulasi. Ukur waktu, biaya per alarm, dan mutu bukti.'],
  ['Jalankan berdampingan 4 minggu', 'Teknisi menilai saran kedua sistem pada alarm yang sama dengan tombol Tepat/Keliru.'],
  ['Aktifkan bila lolos', 'Syarat: Tepat ≥ 70 % dan lebih baik dari sistem saat ini, biaya sesuai anggaran, dan notifikasi Darurat tidak tertunda.'],
];
const RY = Y + 14;
const RH = Math.max(...STEPS.map(([, body]) => paraHeight(body, RC - 48))) + 96;
STEPS.forEach(([title, body], i) => {
  const x = M + i * (RC + GAP);
  card(x, RY, RC, RH, i === 3 ? C.greenFill : C.card, i === 3 ? '#BFE3CA' : C.line);
  b.push(`<circle cx="${x + 38}" cy="${RY + 38}" r="17" fill="${i === 3 ? C.green : C.text}"/>`);
  text(x + 38, RY + 44, String(i + 1), { size: 16, weight: 700, fill: '#fff', anchor: 'middle' });
  para(x + 66, RY + 44, title, RC - 86, { size: 17, weight: 700 });
  para(x + 24, RY + 86, body, RC - 48);
  if (i < 3) arrow(x + RC + 3, RY + 38, x + RC + GAP - 3, RY + 38, C.faint);
});
Y = RY + RH + 18;
rect(M, Y, IW, 44, { fill: C.aiSoft, rx: 12 });
text(M + 20, Y + 28, 'Saran desain: untuk Darurat dan Kritis, kirim notifikasi dulu dengan saran templat, lalu kirim hasil investigasi agent sebagai pesan susulan.', { size: 15.5, weight: 600, fill: C.ai });

// ---------- footer
const FY = Y + 44 + 46;
b.push(`<line x1="${M}" y1="${FY - 22}" x2="${M + IW}" y2="${FY - 22}" stroke="${C.line}"/>`);
text(M, FY, 'Waktu: timeout node Claude 120 detik; batas agent 150 detik dan 8 langkah (AGENT_TIMEOUT_SECONDS, AGENT_MAX_STEPS). Biaya Rp1.400 per alarm: README bagian 14. Biaya agent belum diukur.', { size: 14, fill: C.sub });
text(M, FY + 24, 'Saran desain notifikasi susulan belum ada di kode. Target KPI: README bagian 5. Target ini usulan tim dan perlu disepakati dengan NeutraDC.', { size: 14, fill: C.sub });
text(M, FY + 52, 'Sumber: n8n/workflows/ews-pipeline.json (main dan feat/ai-agent), agent/src/config.js, tools.js, investigate.js, copilot.js, README bagian 2, 3, 5, 14.', { size: 13, fill: C.faint });
const H = FY + 80;

const markers = [C.text, C.ai, C.faint].map((col) =>
  `<marker id="arr-${col.slice(1)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${col}"/></marker>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
<defs>${markers}</defs>
<rect width="${W}" height="${H}" fill="${C.bg}"/>
${b.join('\n')}
</svg>`;
fs.writeFileSync(path.join(out, `${NAME}.svg`), svg);
const render = path.join(os.tmpdir(), `${NAME}-render.html`);
fs.writeFileSync(render, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:${C.bg}}svg{display:block}</style></head><body>${svg}</body></html>`);
console.log(JSON.stringify([{ name: NAME, svg: path.join(out, `${NAME}.svg`), render, width: W, height: H }]));
