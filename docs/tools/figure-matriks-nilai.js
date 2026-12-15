// Status matrix of the EWS against the 4-aspect rubric of the ALP-18 final presentation
// (docs/images/matriks-status-nilai.svg + .png). Usage:
//   node docs/tools/figure-matriks-nilai.js [output dir]   then render the printed render page to PNG at 2x, e.g. headless Chrome:
//   chrome --headless=new --force-device-scale-factor=2 --window-size=1720,<printed height> --screenshot=matriks-status-nilai.png <render page>
// Update ITEMS and STEPS when a status changes; the counts and bars follow.
const fs = require('fs');
const os = require('os');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, '..', 'images');
fs.mkdirSync(out, { recursive: true });

const C = {
  text: '#1D1D1F', sub: '#6E6E73', faint: '#8E8E93', line: '#D2D2D7', hair: '#EBEBF0', card: '#FFFFFF', bg: '#FBFBFD',
  blue: '#0071E3', blueFill: '#EEF5FF', ai: '#D97757', aiFill: '#FFF5EF',
  done: '#248A3D', part: '#B67300', todo: '#C9342B',
};
const FONT = `'Segoe UI', -apple-system, BlinkMacSystemFont, Inter, Roboto, Arial, sans-serif`;
const W = 1720, M = 60, IW = W - 2 * M;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const b = [];

// ---------- content
// status: done | part | todo. tag: step number (done before 15 Dec) or 'pilot' (needs NeutraDC data or approval).
const ASPECTS = [
  {
    n: 1, title: 'Ketajaman masalah', q: 'Apakah setiap masalah dari kunjungan 23 Nov punya jawaban di sistem?',
    items: [
      ['done', 'Alarm terlambat → pre-alarm dan prediksi', ['Waspada pada 26,5 °C, sebelum batas 27 °C. Halaman Prediksi membaca tren data.']],
      ['done', 'Sensor salah → alarm Cek sensor', ['Nilai datar lebih dari 30 menit atau di luar rentang fisik memicu Cek sensor.']],
      ['done', 'SOP di kertas → SOP, EOP, dan playbook digital', ['13 kartu playbook. Setiap saran menyebut dokumen sumbernya.']],
      ['done', 'Alarm fatigue → notifikasi bertingkat', ['Pantau hanya di dashboard. Pesan yang sama tidak dikirim ulang dalam 60 menit.']],
      ['todo', 'Data manual di Excel → input digital (Tahap 0)', ['Upload Excel atau foto service report belum dibuat.', 'README masih menulis target "demo 15 Des 2026"; perbaiki di langkah 4.'], 'pilot'],
    ],
  },
  {
    n: 2, title: 'Kualitas analisis', q: 'Apakah analisisnya benar, berdasar standar, dan bisa dijelaskan?',
    items: [
      ['done', 'Mesin aturan SOP UMRO v2', ['7 aturan aktif. Severity menurut dampak, sesuai arahan mentor 7 Des.']],
      ['done', 'Prediksi kapan aset tembus batas', ['Theil-Sen, uji Mann-Kendall, rentang 95 %, dan backtest. Tanpa AI.']],
      ['done', 'Rencana ganti baterai, umur aset, kinerja PAC', ['Rencana ganti baterai memilih jadwal dengan biaya terendah.']],
      ['part', 'AI agent menyelidiki setiap alarm', ['9 tools hanya-baca, setiap langkah tercatat. Baru diuji dengan Claude tiruan.'], 1],
      ['todo', '7 aturan SOP lain', ['C2, C4, H3, H4, U3 Darurat, U4, U5. Butuh data sensor tambahan.'], 'pilot'],
      ['todo', 'Model machine learning (Isolation Forest, RUL)', ['Tahap T1–T3. Butuh data kerusakan nyata dari CMMS.'], 'pilot'],
    ],
  },
  {
    n: 3, title: 'Bukti hasil', q: 'Apakah ada bukti bahwa sistem bekerja?',
    items: [
      ['done', '184 tes otomatis lulus', ['Termasuk 26 tes AI agent (12 Des 2026).']],
      ['done', 'Simulasi 81 skenario dan degradasi 14 hari', ['Level alarm sesuai harapan. Pada degradasi, prediksi muncul sebelum alarm.']],
      ['done', 'Dashboard online di GCP', ['Versi main, tanpa AI agent. Alamat quick tunnel berubah bila tunnel restart.']],
      ['todo', 'Uji AI agent dengan Claude sungguhan', ['Belum dijalankan. Biaya uji ± Rp5–10 rb.'], 1],
      ['todo', 'AI agent aktif di server GCP', ['Kode masih di branch feat/ai-agent, belum di main.'], 2],
      ['part', 'Kirim laporan pelanggan lewat Gmail', ['Isi PDF sudah diuji. Pengiriman ujung-ke-ujung belum.'], 3],
      ['todo', 'Data nyata dan KPI MVP', ['Semua angka masih data sintetis. KPI belum terukur: deteksi dini ≥ 80 %,', 'alarm palsu ≤ 5 per minggu per hall, saran AI tepat ≥ 70 %.'], 'pilot'],
    ],
  },
  {
    n: 4, title: 'Kelayakan rekomendasi', q: 'Apakah NeutraDC bisa memakainya dengan aman dan murah?',
    items: [
      ['done', 'Pagar keamanan', ['Hanya membaca data. Tidak ada perintah ke BMS. AI hanya memberi saran.', 'Bila AI gagal, sistem memakai templat SOP.']],
      ['done', 'Respons insiden lengkap', ['EOP sebagai checklist, eskalasi L1–L5, RCA 5-Why, dan ekspor CSV.']],
      ['part', 'Biaya dan roadmap', ['Roadmap SMART T0–T4 siap. Total biaya pilot (± Rp420 rb/bulan) belum memuat', 'AI agent: ± Rp0,75–1,5 jt per 300 alarm. Hitung ulang BCR.'], 4],
      ['part', 'Persetujuan pihak NeutraDC', ['Revisi EOP belum disetujui UMRO Lead. Izin keamanan informasi untuk Claude belum ada.'], 'pilot'],
      ['todo', 'Backup harian dan heartbeat (G7, G8)', ['Bila server mati, belum ada pesan ke Shift Leader.'], 6],
      ['todo', 'SSO dan WhatsApp resmi (G1, G9)', ['Nama pelaksana masih diketik. Nomor WAHA bisa diblokir.'], 'pilot'],
    ],
  },
];

const TITLE_PROMISE = [
  ['done', 'Predictive', ['Prediksi dari tren statistik.', 'Model ML di tahap lanjut.']],
  ['done', 'Monitoring', ['136 sensor rak, baterai UPS,', 'dan genset.']],
  ['done', 'Operasional DC', ['EOP, eskalasi L1–L5, RCA,', 'laporan pelanggan.']],
  ['part', 'AI Agent', ['Sudah dibuat. Belum diuji dengan', 'Claude sungguhan, belum aktif di GCP.']],
];

const STEPS = [
  { day: 'Sab–Min, 12–13 Des', title: 'Uji AI agent dengan Claude sungguhan', body: 'Jalankan 1 investigasi dan 1 pertanyaan Copilot di database uji. Tanpa kirim WhatsApp atau email. Biaya ± Rp5–10 rb.', closes: ['2.4', '3.4'] },
  { day: 'Min, 13 Des', title: 'Gabungkan dan aktifkan AI agent di GCP', body: 'Buka PR feat/ai-agent ke main. Di VM: isi AGENT_DB_PASSWORD, lalu build ulang dengan docker compose.', closes: ['3.5'] },
  { day: 'Min, 13 Des', title: 'Uji kirim laporan pelanggan', body: 'Kirim uji ke email tim lewat Gmail. Bila gagal, keluarkan fitur ini dari demo.', closes: ['3.6'] },
  { day: 'Min, 13 Des', title: 'Samakan angka di slide dan README', body: 'Tulis "data sintetis". Tahap 0 adalah rencana, bukan demo. Perbarui biaya pilot dengan AI agent dan BCR.', closes: ['4.3'] },
  { day: 'Sen, 14 Des (gladi)', title: 'Latih demo langsung', body: 'CRAC-02 bocor → pre-alarm → investigasi agent → WhatsApp → tanya Copilot. Siapkan rekaman layar cadangan. Matikan stack di laptop.', closes: [] },
  { day: 'Opsional, ± ½ hari', title: 'Backup harian dan heartbeat', body: 'Menjawab pertanyaan panelis: "Bagaimana bila server mati?"', closes: ['4.5'] },
];

// ---------- primitives
const text = (x, y, s, { size = 14, weight = 400, color = C.text, anchor = 'start', spacing = 0 } = {}) =>
  b.push(`<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}"${spacing ? ` letter-spacing="${spacing}"` : ''}>${esc(s)}</text>`);
const rect = (x, y, w, h, { r = 14, fill = C.card, stroke = C.line, sw = 1, shadow = true } = {}) =>
  b.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${shadow ? ' filter="url(#sh)"' : ''}/>`);
const hline = (x1, x2, y, color = C.hair) => b.push(`<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${color}" stroke-width="1"/>`);
// Approximate text width for Segoe UI; used for wrapping and pill sizes, then checked on the rendered PNG.
const tw = (s, size, bold = false) => String(s).length * size * (bold ? 0.56 : 0.52);
function wrap(s, maxW, size, bold = false) {
  const lines = [];
  let cur = '';
  for (const word of s.split(' ')) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && tw(next, size, bold) > maxW) { lines.push(cur); cur = word; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Status icon: done = filled circle with a tick, part = half-filled ring, todo = empty ring. Shape carries the state, not colour alone. */
function icon(cx, cy, status, r = 11) {
  if (status === 'done') {
    b.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.done}"/>`);
    const k = r / 11;
    b.push(`<path d="M${cx - 5 * k} ${cy + 0.2 * k} L${cx - 1.5 * k} ${cy + 3.8 * k} L${cx + 5.2 * k} ${cy - 3.8 * k}" fill="none" stroke="#FFFFFF" stroke-width="${2.4 * k}" stroke-linecap="round" stroke-linejoin="round"/>`);
  } else if (status === 'part') {
    b.push(`<circle cx="${cx}" cy="${cy}" r="${r - 1.1}" fill="#FFFFFF" stroke="${C.part}" stroke-width="2.2"/>`);
    const ri = r - 4;
    b.push(`<path d="M${cx} ${cy - ri} A${ri} ${ri} 0 0 0 ${cx} ${cy + ri} Z" fill="${C.part}"/>`);
  } else {
    b.push(`<circle cx="${cx}" cy="${cy}" r="${r - 1.1}" fill="#FFFFFF" stroke="${C.todo}" stroke-width="2.2"/>`);
  }
}

/** Tag pill, right-aligned at rx. A number = step before 15 Dec (blue), 'pilot' = needs NeutraDC (grey). */
function tag(rx, cy, t) {
  const label = t === 'pilot' ? 'Pilot' : `Langkah ${t}`;
  const color = t === 'pilot' ? C.sub : C.blue;
  const fill = t === 'pilot' ? '#F2F2F5' : C.blueFill;
  const w = tw(label, 12, true) + 20;
  b.push(`<rect x="${rx - w}" y="${cy - 11}" width="${w}" height="22" rx="11" fill="${fill}" stroke="${color}" stroke-opacity=".35"/>`);
  text(rx - w / 2, cy + 4.3, label, { size: 12, weight: 600, color, anchor: 'middle' });
}

/** Horizontal segmented bar (2 px surface gaps between segments) plus a count line under it. */
function statusBar(x, y, w, counts, caption) {
  text(x, y, caption, { size: 14, weight: 600 });
  const total = counts.done + counts.part + counts.todo;
  const keys = ['done', 'part', 'todo'].filter((k) => counts[k] > 0);
  const gap = 2, h = 20, by = y + 12;
  const usable = w - gap * (keys.length - 1);
  let cx = x;
  keys.forEach((k) => {
    const sw = (usable * counts[k]) / total;
    b.push(`<rect x="${cx}" y="${by}" width="${sw}" height="${h}" rx="4" fill="${C[k]}"/>`);
    cx += sw + gap;
  });
  const words = { done: 'selesai', part: 'sebagian', todo: 'belum' };
  let lx = x;
  ['done', 'part', 'todo'].forEach((k) => {
    icon(lx + 8, by + h + 24, k, 8);
    const s = `${counts[k]} ${words[k]}`;
    text(lx + 22, by + h + 29, s, { size: 14, weight: 600 });
    lx += 22 + tw(s, 14, true) + 26;
  });
}

// ---------- counts (now, and after steps 1–4 if the tests pass). An item is closed only by a step that lists its id.
const all = ASPECTS.flatMap((a) => a.items.map((it, i) => ({ id: `${a.n}.${i + 1}`, s: it[0] })));
const count = (list) => list.reduce((o, it) => ((o[it.s] += 1), o), { done: 0, part: 0, todo: 0 });
const closedBy4 = new Set(STEPS.slice(0, 4).flatMap((s) => s.closes));
const closedByAny = new Set(STEPS.flatMap((s) => s.closes));
const now = count(all);
const after = count(all.map((it) => ({ ...it, s: closedBy4.has(it.id) ? 'done' : it.s })));
// Left after every step: these need NeutraDC data, approval, or pilot time.
const pilotIds = all.filter((it) => it.s !== 'done' && !closedByAny.has(it.id)).map((it) => it.id);

// ---------- header
let y = 64;
text(M, y, 'EWS NEUTRADC · PRESENTASI FINAL ALP-18 · SELASA, 15 DESEMBER 2026', { size: 12.5, weight: 600, color: C.sub, spacing: 0.8 });
text(M, y + 46, 'Apa yang sudah dan belum dikerjakan sistem', { size: 36, weight: 700 });
text(M, y + 80, 'Status per 12 Desember 2026, dipetakan ke 4 aspek rubrik presentasi final ALP.', { size: 17, color: C.sub });

// legend
let lx = M;
const ly = y + 132;
[['done', 'Selesai: berjalan dan teruji'], ['part', 'Sebagian: sudah dibuat, uji atau persetujuan belum'], ['todo', 'Belum: belum dibuat atau belum dijalankan']].forEach(([s, l]) => {
  icon(lx + 9, ly - 5, s, 9);
  text(lx + 25, ly, l, { size: 13.5, color: C.text });
  lx += 25 + tw(l, 13.5) + 30;
});
lx = M;
const ly2 = ly + 30;
tag(lx + 86, ly2 - 5, 1);
text(lx + 98, ly2, 'dikerjakan sebelum 15 Des (lihat bawah)', { size: 13.5 });
lx += 98 + tw('dikerjakan sebelum 15 Des (lihat bawah)', 13.5) + 30;
tag(lx + 50, ly2 - 5, 'pilot');
text(lx + 62, ly2, 'butuh data atau izin NeutraDC, ditulis sebagai rencana pilot', { size: 13.5 });

// bars (right)
const bx = 1130, bw = W - M - bx;
statusBar(bx, 62, bw, now, `Sekarang (${all.length} item)`);
statusBar(bx, 160, bw, after, 'Setelah langkah 1–4, bila uji berhasil');

// ---------- title promise strip
y = 262;
const th = 132;
rect(M, y, IW, th);
text(M + 28, y + 36, 'JANJI JUDUL', { size: 12, weight: 700, color: C.sub, spacing: 1 });
text(M + 28, y + 70, 'Predictive Monitoring', { size: 22, weight: 700 });
text(M + 28, y + 98, 'Operasional DC dengan AI Agent', { size: 22, weight: 700 });
const px0 = M + 410, pw = (IW - 410 - 24) / 4;
TITLE_PROMISE.forEach(([s, word, note], i) => {
  const x = px0 + i * pw;
  const isAgent = word === 'AI Agent';
  if (isAgent) b.push(`<rect x="${x - 4}" y="${y + 14}" width="${pw - 6}" height="${th - 28}" rx="12" fill="${C.aiFill}" stroke="${C.ai}" stroke-width="1.4"/>`);
  else b.push(`<line x1="${x - 10}" y1="${y + 24}" x2="${x - 10}" y2="${y + th - 24}" stroke="${C.hair}"/>`);
  icon(x + 20, y + 44, s, 12);
  text(x + 42, y + 50, word, { size: 19, weight: 700 });
  note.forEach((l, j) => text(x + 16, y + 80 + j * 20, l, { size: 13.5, color: isAgent ? C.text : C.sub }));
});

// ---------- aspect cards (2 x 2)
const CW = (IW - 40) / 2;
const ROW_TOP = 92, NOTE_H = 19;
const rowH = (it) => 36 + NOTE_H * it[2].length + 12;
const cardH = (a) => ROW_TOP + a.items.reduce((h, it) => h + rowH(it), 0) + 8;

function aspectCard(a, x, y0, h) {
  rect(x, y0, CW, h);
  b.push(`<circle cx="${x + 38}" cy="${y0 + 40}" r="17" fill="${C.text}"/>`);
  text(x + 38, y0 + 46.5, String(a.n), { size: 17, weight: 700, color: '#FFFFFF', anchor: 'middle' });
  text(x + 66, y0 + 39, a.title, { size: 21, weight: 700 });
  text(x + 66, y0 + 63, a.q, { size: 14, color: C.sub });
  const c = count(a.items.map(([s]) => ({ s })));
  const summary = ['done', 'part', 'todo'].filter((k) => c[k]).map((k) => [k, c[k]]);
  let sx = x + CW - 24;
  for (let i = summary.length - 1; i >= 0; i -= 1) {
    const [k, v] = summary[i];
    text(sx, y0 + 40, String(v), { size: 16, weight: 700, anchor: 'end' });
    sx -= tw(String(v), 16, true) + 6;
    icon(sx - 8, y0 + 34, k, 8);
    sx -= 30;
  }
  hline(x + 20, x + CW - 20, y0 + ROW_TOP - 8, C.line);
  let ry = y0 + ROW_TOP;
  a.items.forEach((it, i) => {
    const [s, title, notes, g] = it;
    const id = `${a.n}.${i + 1}`;
    icon(x + 38, ry + 17, s, 11);
    text(x + 62, ry + 23, `${id}  ${title}`, { size: 15.5, weight: 600 });
    notes.forEach((l, j) => text(x + 62, ry + 45 + j * NOTE_H, l, { size: 13.5, color: C.sub }));
    if (g !== undefined) tag(x + CW - 22, ry + 17, g);
    ry += rowH(it);
    if (i < a.items.length - 1) hline(x + 62, x + CW - 20, ry - 6);
  });
}

y += th + 32;
for (let r = 0; r < 2; r += 1) {
  const pair = ASPECTS.slice(r * 2, r * 2 + 2);
  const h = Math.max(...pair.map(cardH));
  pair.forEach((a, i) => aspectCard(a, M + i * (CW + 40), y, h));
  y += h + 28;
}

// ---------- steps before 15 Dec
y += 14;
text(M, y + 8, 'Agar nilai maksimal: langkah sebelum presentasi', { size: 26, weight: 700 });
text(M, y + 38, 'Urut menurut dampak. Langkah 1–2 menutup celah terbesar: kata "AI Agent" di judul belum terbukti di demo.', { size: 15.5, color: C.sub });
y += 62;
const SG = 16, SW = (IW - SG * 5) / 6;
const stepLines = STEPS.map((s) => ({ t: wrap(s.title, SW - 40, 16, true), body: wrap(s.body, SW - 40, 13.5) }));
const SH = 122 + Math.max(...stepLines.map((l) => l.t.length * 21 + l.body.length * 19)) + 44;
STEPS.forEach((s, i) => {
  const x = M + i * (SW + SG);
  const optional = s.day.startsWith('Opsional');
  rect(x, y, SW, SH, { fill: optional ? '#F7F7F9' : C.card });
  text(x + 20, y + 30, s.day.toUpperCase(), { size: 11.5, weight: 700, color: optional ? C.sub : C.blue, spacing: 0.5 });
  b.push(`<circle cx="${x + 38}" cy="${y + 70}" r="19" fill="${optional ? C.faint : C.blue}"/>`);
  text(x + 38, y + 77, String(i + 1), { size: 19, weight: 700, color: '#FFFFFF', anchor: 'middle' });
  let ty = y + 120;
  stepLines[i].t.forEach((l) => { text(x + 20, ty, l, { size: 16, weight: 700 }); ty += 21; });
  ty += 6;
  stepLines[i].body.forEach((l) => { text(x + 20, ty, l, { size: 13.5, color: C.text }); ty += 19; });
  hline(x + 20, x + SW - 20, y + SH - 42);
  const closes = s.closes.length ? `Menutup: ${s.closes.join(', ')}` : 'Bukti langsung untuk panelis';
  text(x + 20, y + SH - 18, closes, { size: 13, weight: 600, color: optional ? C.sub : C.blue });
});
y += SH + 30;

// ---------- remaining pilot items and footer
rect(M, y, IW, 78, { fill: '#F7F7F9', shadow: false, stroke: C.hair });
icon(M + 34, y + 39, 'todo', 11);
text(M + 60, y + 33, `Sisa ${pilotIds.length} item (${pilotIds.join(', ')}) butuh data nyata, izin, atau waktu pilot dari NeutraDC.`, { size: 15.5, weight: 600 });
text(M + 60, y + 57, 'Tulis sebagai rencana pilot di slide. DCU meminta setiap kelompok menyatakan batas hasil proyek di awal paparan.', { size: 14, color: C.sub });
y += 78 + 34;
text(M, y, 'Sumber: rubrik bersama dari rapat koordinasi 2 Des 2026 (4 aspek: ketajaman masalah, kualitas analisis, bukti hasil, kelayakan rekomendasi), README bagian 13 dan 14, branch feat/ai-agent.', { size: 12.5, color: C.sub });
text(M, y + 20, 'DCU tidak membagikan bobot nilai, dan panelis juga menilai perkembangan kompetensi tim. Matriks ini menunjukkan celah sistem; matriks ini tidak menjamin nilai sempurna.', { size: 12.5, color: C.sub });
const H = Math.ceil(y + 52);

// ---------- write
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Matriks status EWS NeutraDC terhadap 4 aspek rubrik presentasi final ALP-18">
<defs><filter id="sh" x="-5%" y="-5%" width="110%" height="120%"><feDropShadow dx="0" dy="1.5" stdDeviation="3" flood-color="#000" flood-opacity=".06"/></filter></defs>
<rect width="${W}" height="${H}" fill="${C.bg}"/>
${b.join('\n')}
</svg>
`;
fs.writeFileSync(path.join(out, 'matriks-status-nilai.svg'), svg);
// render.html (the SVG in a page, for the PNG screenshot) goes to the temp folder, not into docs/images.
const render = path.join(os.tmpdir(), 'matriks-status-nilai-render.html');
fs.writeFileSync(render, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:${C.bg}}svg{display:block}</style></head><body>${svg}</body></html>`);
console.log(JSON.stringify({ svg: path.join(out, 'matriks-status-nilai.svg'), render, width: W, height: H, now, after }));
