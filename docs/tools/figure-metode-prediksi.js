// Infographic: how the Predictions page forecasts when an asset reaches its limit
// (docs/images/metode-prediksi.svg + .png). Same method as n8n/code/analyze-assets.js. Usage:
//   node docs/tools/figure-metode-prediksi.js [output dir]   then render the printed render page to PNG at 2x, e.g. headless Chrome:
//   chrome --headless=new --force-device-scale-factor=2 --window-size=1720,<printed height> --screenshot=metode-prediksi.png <render page>
// The example series is illustrative (daily maximum inlet of one hall); the backtest error is computed from it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, '..', 'images');
fs.mkdirSync(out, { recursive: true });

const C = {
  text: '#1D1D1F', sub: '#6E6E73', faint: '#8E8E93', line: '#D2D2D7', hair: '#EBEBF0', card: '#FFFFFF', bg: '#FBFBFD',
  blue: '#0071E3', blueFill: '#DCEBFC', blueSoft: '#EEF5FF', red: '#C9342B', redFill: '#FCEDEC',
  green: '#248A3D', greenFill: '#E8F5EC', orange: '#C25E00', amber: '#8F7400', ring: '#D97757',
};
const FONT = `'Segoe UI', -apple-system, BlinkMacSystemFont, Inter, Roboto, Arial, sans-serif`;
const W = 1720, M = 60, IW = W - 2 * M, GAP = 20, CW = (IW - 2 * GAP) / 3;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const b = [];
const text = (x, y, s, { size = 15.5, weight = 400, fill = C.text, anchor = 'start' } = {}) =>
  b.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`);
const lines = (x, y, list, opts = {}, step = 22) => list.forEach((s, i) => text(x, y + i * step, s, opts));
const card = (x, y, w, h, fill = C.card, stroke = C.line) =>
  b.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${fill}" stroke="${stroke}"/>`);

// ---------- example data (illustrative): daily maximum inlet of one hall, 14 days, true trend 24.1 + 0.10 °C/day
const NOISE = [0.05, -0.1, 0.12, -0.05, 0.08, -0.12, 0.03, 0.1, -0.08, 0.06, -0.04, 0.09, -0.06, 0.02];
const DAYS = NOISE.map((n, d) => ({ d, y: 24.1 + 0.1 * d + n }));
const LIMIT = 27, NOW = 13, SLOPE = 0.1, LOW = 0.08, HIGH = 0.13, FIT_NOW = 25.4;
const median = (v) => { const s = [...v].sort((a, c) => a - c), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function theilSen(points) {
  const slopes = [];
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) slopes.push((points[j].y - points[i].y) / (points[j].d - points[i].d));
  const slope = median(slopes);
  return { slope, intercept: median(points.map((p) => p.y - slope * p.d)) };
}
const train = DAYS.slice(0, 11), hidden = DAYS.slice(11);
const fit = theilSen(train);
const mae = hidden.reduce((sum, p) => sum + Math.abs(fit.intercept + fit.slope * p.d - p.y), 0) / hidden.length;
const dec = (v, n = 2) => v.toFixed(n).replace('.', ',');

// ---------- plot helper
function plot(x, y, w, h, xd, yd) {
  const sx = (v) => x + ((v - xd[0]) / (xd[1] - xd[0])) * w;
  const sy = (v) => y + h - ((v - yd[0]) / (yd[1] - yd[0])) * h;
  b.push(`<line x1="${x}" y1="${y + h}" x2="${x + w}" y2="${y + h}" stroke="${C.line}"/>`);
  return { sx, sy };
}
const dot = (cx, cy, { r = 4.5, fill = C.text, stroke = 'none', sw = 0 } = {}) =>
  b.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
const seg = (x1, y1, x2, y2, { stroke = C.blue, sw = 2.5, dash = '', op = 1 } = {}) =>
  b.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''} opacity="${op}" stroke-linecap="round"/>`);

// ---------- header
text(M, 76, 'Bagaimana sistem memprediksi kapan aset mencapai batasnya', { size: 38, weight: 700 });
text(M, 112, 'Halaman Prediksi memakai statistik tren yang bisa dihitung ulang dengan kalkulator. Bukan AI, bukan machine learning.', { size: 19, fill: C.sub });
b.push(`<rect x="${M}" y="132" width="${IW}" height="40" rx="10" fill="${C.blueSoft}"/>`);
text(M + 18, 158, 'Contoh di setiap langkah: suhu inlet tertinggi harian satu hall (angka ilustrasi). Sekarang 25,4 °C, naik 0,10 °C per hari, batas alarm 27 °C.', { size: 16, fill: C.blue, weight: 600 });

// ---------- what is predicted
text(M, 214, 'APA YANG DIPREDIKSI', { size: 14, weight: 700, fill: C.sub });
const TARGETS = [
  ['Suhu inlet rak', 'Suhu tertinggi per hari, per rak dan per hall', 'Batas 27 °C (alarm Kritis)', 'Jangkauan 90 hari · minimal 7 hari data'],
  ['Baterai UPS', 'Tahanan dalam (IR) setiap blok, per kuartal', 'Batas +50 % dari baseline blok', 'Jangkauan 3 tahun'],
  ['Genset', 'Tegangan saat uji beban dan baterai starter', 'Batas 207 V dan 25,2 V', 'Jangkauan 2 tahun · uji bulanan'],
];
TARGETS.forEach(([title, data, limit, reach], i) => {
  const x = M + i * (CW + GAP), y = 226;
  card(x, y, CW, 112);
  text(x + 22, y + 34, title, { size: 19, weight: 700 });
  text(x + 22, y + 60, data, { size: 15, fill: C.sub });
  text(x + 22, y + 84, limit, { size: 15, weight: 600, fill: C.red });
  text(x + 22, y + 102, reach, { size: 13.5, fill: C.faint });
});

// ---------- six steps
text(M, 384, 'ENAM LANGKAH, OTOMATIS SETIAP 5 MENIT', { size: 14, weight: 700, fill: C.sub });
const CH = 400, ROW1 = 396, ROW2 = ROW1 + CH + GAP;
function step(i, title, body, caption, draw) {
  const col = i % 3, x = M + col * (CW + GAP), y = i < 3 ? ROW1 : ROW2;
  card(x, y, CW, CH);
  b.push(`<circle cx="${x + 36}" cy="${y + 38}" r="18" fill="${C.blue}"/>`);
  text(x + 36, y + 44, String(i + 1), { size: 17, weight: 700, fill: '#fff', anchor: 'middle' });
  text(x + 66, y + 45, title, { size: 21, weight: 700 });
  lines(x + 24, y + 82, body, { size: 15.5, fill: C.text });
  draw(x + 30, y + 156, CW - 60, 150);
  lines(x + 24, y + CH - 26 - (caption.length - 1) * 20, caption, { size: 14, fill: C.sub }, 20);
}

// 1 collect
step(0, 'Kumpulkan data', ['Satu titik untuk setiap hari: suhu tertinggi hari itu.', 'Hari yang datanya kurang dari separuh dibuang.'],
  ['Baterai: satu titik per laporan kuartal. Genset: per uji bulanan.'], (x, y, w, h) => {
    const { sx, sy } = plot(x, y, w, h, [-0.5, 13.5], [23.6, 25.8]);
    DAYS.forEach((p) => {
      if (p.d === 5) {
        dot(sx(p.d), sy(p.y - 0.5), { fill: '#fff', stroke: C.faint, sw: 2 });
        seg(sx(p.d) - 8, sy(p.y - 0.5) - 8, sx(p.d) + 8, sy(p.y - 0.5) + 8, { stroke: C.red, sw: 2.5 });
        text(sx(p.d) + 14, sy(p.y - 0.5) + 26, 'data tidak lengkap → dibuang', { size: 13, fill: C.red });
      } else dot(sx(p.d), sy(p.y));
    });
    text(x, y + h + 20, 'hari ke-1', { size: 13, fill: C.faint });
    text(x + w, y + h + 20, 'hari ini', { size: 13, fill: C.faint, anchor: 'end' });
  });

// 2 Theil-Sen
step(1, 'Tarik garis tren (Theil-Sen)', ['Hitung kemiringan antara setiap pasangan titik,', 'lalu ambil nilai tengahnya (median).'],
  ['Satu data aneh tidak membelokkan garis, karena', 'garis memakai median, bukan rata-rata.'], (x, y, w, h) => {
    const { sx, sy } = plot(x, y, w, h, [-0.5, 13.5], [23.6, 26.8]);
    const pts = DAYS.map((p) => (p.d === 8 ? { ...p, y: p.y + 1.0 } : p));
    [[0, 6], [1, 9], [2, 12], [3, 7], [4, 13], [0, 11], [5, 10], [6, 13], [1, 4], [8, 12]].forEach(([i, j]) =>
      seg(sx(pts[i].d), sy(pts[i].y), sx(pts[j].d), sy(pts[j].y), { stroke: C.faint, sw: 1.2, op: 0.55 }));
    seg(sx(-0.3), sy(24.1 - 0.03), sx(13.3), sy(24.1 + 1.33), { stroke: C.blue, sw: 3.5 });
    pts.forEach((p) => (p.d === 8 ? dot(sx(p.d), sy(p.y), { r: 6, fill: '#fff', stroke: C.ring, sw: 3 }) : dot(sx(p.d), sy(p.y))));
    text(sx(8) - 12, sy(pts[8].y) + 5, 'data aneh', { size: 13, fill: C.ring, weight: 600, anchor: 'end' });
    text(x + w, y + h - 30, 'biru = garis tren (median kemiringan)', { size: 13, fill: C.blue, weight: 600, anchor: 'end' });
    text(x + w, y + h - 12, 'abu-abu = kemiringan antarpasangan', { size: 13, fill: C.faint, anchor: 'end' });
  });

// 3 Mann-Kendall
step(2, 'Uji: tren nyata atau kebetulan?', ['Uji Mann-Kendall membandingkan jumlah pasangan', 'titik yang naik dengan yang turun. Hasilnya nilai p.'],
  ['Hasil "Tidak ada tren menuju batas" adalah hasil normal,', 'bukan error. Sistem tidak menebak tanggal.'], (x, y, w, h) => {
    const half = (w - 24) / 2;
    const a = plot(x, y + 26, half, h - 56, [-0.5, 13.5], [23.6, 25.8]);
    DAYS.forEach((p) => dot(a.sx(p.d), a.sy(p.y), { r: 3.8 }));
    const RAND = [24.6, 24.9, 24.4, 24.8, 24.5, 25.0, 24.6, 24.3, 24.9, 24.5, 24.8, 24.4, 24.7, 24.6];
    const bx = x + half + 24, bb = plot(bx, y + 26, half, h - 56, [-0.5, 13.5], [23.6, 25.8]);
    RAND.forEach((v, d) => dot(bb.sx(d), bb.sy(v), { r: 3.8 }));
    text(x, y + 12, 'Cenderung naik', { size: 14, weight: 700 });
    text(bx, y + 12, 'Naik-turun acak', { size: 14, weight: 700 });
    b.push(`<rect x="${x}" y="${y + h - 18}" width="${half}" height="34" rx="8" fill="${C.greenFill}"/>`);
    text(x + 10, y + h + 4, '✓ p < 0,05 → prediksi dibuat', { size: 13.5, weight: 600, fill: C.green });
    b.push(`<rect x="${bx}" y="${y + h - 18}" width="${half}" height="34" rx="8" fill="${C.redFill}"/>`);
    text(bx + 10, y + h + 4, '✗ p ≥ 0,05 → tidak ada tanggal', { size: 13.5, weight: 600, fill: C.red });
  });

// 4 time to limit
step(3, 'Hitung kapan menyentuh batas', ['Perpanjang garis tren sampai menyentuh batas.', 'Waktu = (batas − nilai sekarang) ÷ laju.'],
  ['(27,0 − 25,4) ÷ 0,10 °C per hari = 16 hari'], (x, y, w, h) => {
    const { sx, sy } = plot(x, y, w, h, [-0.5, 40], [23.6, 27.8]);
    seg(sx(-0.5), sy(LIMIT), sx(40), sy(LIMIT), { stroke: C.red, sw: 2, dash: '7 5' });
    text(sx(40), sy(LIMIT) - 8, 'batas 27 °C', { size: 13, fill: C.red, weight: 600, anchor: 'end' });
    DAYS.forEach((p) => dot(sx(p.d), sy(p.y), { r: 3.6 }));
    seg(sx(0), sy(24.1), sx(NOW), sy(FIT_NOW), { stroke: C.blue, sw: 3 });
    seg(sx(NOW), sy(FIT_NOW), sx(NOW + 16), sy(LIMIT), { stroke: C.blue, sw: 3, dash: '2 6' });
    seg(sx(NOW), y + 6, sx(NOW), y + h, { stroke: C.faint, sw: 1.2, dash: '3 3' });
    text(sx(NOW), y + h + 20, 'hari ini', { size: 13, fill: C.faint, anchor: 'middle' });
    dot(sx(NOW + 16), sy(LIMIT), { r: 6.5, fill: '#fff', stroke: C.blue, sw: 3 });
    seg(sx(NOW + 16), sy(LIMIT) + 7, sx(NOW + 16), y + h, { stroke: C.blue, sw: 1.2, dash: '3 3' });
    const ay = y + h - 22;
    b.push(`<line x1="${sx(NOW) + 4}" y1="${ay}" x2="${sx(NOW + 16) - 4}" y2="${ay}" stroke="${C.text}" stroke-width="1.6" marker-start="url(#arr)" marker-end="url(#arr)"/>`);
    text((sx(NOW) + sx(NOW + 16)) / 2, ay - 8, '16 hari', { size: 15, weight: 700, anchor: 'middle' });
  });

// 5 95 % range
step(4, 'Hitung rentang 95 %', ['Hitung laju tercepat dan terlambat yang masih', 'masuk akal dengan keyakinan 95 %.'],
  ['Laju 0,08–0,13 °C/hari → tembus antara 12 dan 20 hari.', 'Halaman Prediksi: "Dalam 16 hari · 12–20 hari".'], (x, y, w, h) => {
    const { sx, sy } = plot(x, y, w, h, [-0.5, 40], [23.6, 27.8]);
    const gap = LIMIT - FIT_NOW, early = gap / HIGH, late = gap / LOW;
    b.push(`<polygon points="${sx(NOW)},${sy(FIT_NOW)} ${sx(NOW + early)},${sy(LIMIT)} ${sx(NOW + late)},${sy(LIMIT)}" fill="${C.blueFill}"/>`);
    seg(sx(-0.5), sy(LIMIT), sx(40), sy(LIMIT), { stroke: C.red, sw: 2, dash: '7 5' });
    DAYS.forEach((p) => dot(sx(p.d), sy(p.y), { r: 3.6 }));
    seg(sx(0), sy(24.1), sx(NOW), sy(FIT_NOW), { stroke: C.blue, sw: 3 });
    seg(sx(NOW), sy(FIT_NOW), sx(NOW + early), sy(LIMIT), { stroke: C.orange, sw: 2 });
    seg(sx(NOW), sy(FIT_NOW), sx(NOW + late), sy(LIMIT), { stroke: C.orange, sw: 2 });
    seg(sx(NOW), sy(FIT_NOW), sx(NOW + 16), sy(LIMIT), { stroke: C.blue, sw: 2.5, dash: '2 6' });
    [[early, 'paling awal', '12 hari', 'end'], [16, 'perkiraan', '16 hari', 'middle'], [late, 'paling lambat', '20 hari', 'start']].forEach(([d, label, value, anchor]) => {
      const px = sx(NOW + d);
      seg(px, sy(LIMIT), px, y + h, { stroke: d === 16 ? C.blue : C.orange, sw: 1.2, dash: '3 3' });
      const dx = anchor === 'end' ? 6 : anchor === 'start' ? -6 : 0;
      text(px + dx, sy(LIMIT) - 30, value, { size: 14, weight: 700, fill: d === 16 ? C.blue : C.orange, anchor });
      text(px + dx, sy(LIMIT) - 14, label, { size: 12.5, fill: d === 16 ? C.blue : C.orange, anchor });
    });
    text(sx(NOW), y + h + 20, 'hari ini', { size: 13, fill: C.faint, anchor: 'middle' });
  });

// 6 backtest
step(5, 'Uji ketepatan (backtest)', ['Sembunyikan 3 titik terbaru, prediksi dari data lama,', 'lalu bandingkan dengan nilai sebenarnya.'],
  [`Contoh ini: galat rata-rata ${dec(mae)} °C. Makin kecil galat,`, 'makin bisa dipercaya prediksinya. Baterai: 2 titik.'], (x, y, w, h) => {
    const { sx, sy } = plot(x, y, w, h, [-0.5, 13.5], [23.6, 25.8]);
    b.push(`<rect x="${sx(10.5)}" y="${y}" width="${sx(13.5) - sx(10.5)}" height="${h}" fill="${C.hair}"/>`);
    text((sx(10.5) + sx(13.5)) / 2, y + 16, 'disembunyikan', { size: 12.5, fill: C.sub, anchor: 'middle' });
    seg(sx(0), sy(fit.intercept), sx(13.3), sy(fit.intercept + fit.slope * 13.3), { stroke: C.blue, sw: 3 });
    train.forEach((p) => dot(sx(p.d), sy(p.y)));
    hidden.forEach((p) => {
      const pred = fit.intercept + fit.slope * p.d;
      seg(sx(p.d), sy(p.y), sx(p.d), sy(pred), { stroke: C.red, sw: 2.5 });
      dot(sx(p.d), sy(p.y), { r: 5, fill: '#fff', stroke: C.text, sw: 2 });
    });
    text(x, y + 14, 'garis dilatih dari 11 titik lama', { size: 13, fill: C.blue, weight: 600 });
    text(x, y + 32, 'merah = selisih prediksi vs nyata', { size: 13, fill: C.red });
  });

// ---------- results
const RY = ROW2 + CH + 44;
text(M, RY, 'HASIL YANG TAMPIL DI HALAMAN PREDIKSI', { size: 14, weight: 700, fill: C.sub });
const PY = RY + 12, PH = 250;
// A urgency
let x = M;
card(x, PY, CW, PH);
text(x + 22, PY + 36, 'Urgensi: kapan tembus batas', { size: 19, weight: 700 });
[['Sudah melewati batas', 'ditangani tiket alarm', C.red], ['Tembus ≤ 7 hari', 'bertindak minggu ini', C.red], ['Tembus ≤ 30 hari', 'jadwalkan tindakan', C.orange],
  ['Tembus ≤ 90 hari', 'rencanakan dan anggarkan', C.amber], ['Di luar jangkauan / tanpa tren', 'tidak perlu tindakan', C.faint]].forEach(([label, note, color], i) => {
  const yy = PY + 64 + i * 36;
  b.push(`<rect x="${x + 22}" y="${yy}" width="244" height="26" rx="13" fill="${color}"/>`);
  text(x + 144, yy + 18, label, { size: 13.5, weight: 700, fill: '#fff', anchor: 'middle' });
  text(x + 282, yy + 18, note, { size: 14.5, fill: C.sub });
});
// B confidence
x = M + CW + GAP;
card(x, PY, CW, PH);
text(x + 22, PY + 36, 'Tingkat keyakinan', { size: 19, weight: 700 });
[['Tinggi', 'p < 0,01 dan minimal 10 titik data', 'tanggal bisa dipakai untuk jadwal kerja'],
  ['Sedang', 'p < 0,05', 'pakai rentang tanggal, cek ulang tiap minggu'],
  ['Rendah', 'tren tidak nyata', 'tidak ada tanggal']].forEach(([level, rule, use], i) => {
  const yy = PY + 76 + i * 56;
  text(x + 22, yy, level, { size: 16, weight: 700, fill: [C.green, C.blue, C.faint][i] });
  text(x + 100, yy, rule, { size: 15, weight: 600 });
  text(x + 100, yy + 22, use, { size: 14, fill: C.sub });
});
// C action date
x = M + 2 * (CW + GAP);
card(x, PY, CW, PH, C.blueSoft, C.blueFill);
text(x + 22, PY + 36, 'Tindakan paling lambat', { size: 19, weight: 700 });
text(x + 22, PY + 62, 'Tanggal tembus paling awal − waktu persiapan', { size: 15, weight: 600, fill: C.blue });
[['Suhu', '1 hari', 'periksa PAC: filter, kondensor, aliran udara'], ['Baterai', '59 hari', 'pesan blok (lead time 45 + cadangan 14 hari)'],
  ['Genset', '7 hari', 'periksa AVR atau ganti baterai starter']].forEach(([sys, lead, act], i) => {
  const yy = PY + 96 + i * 34;
  text(x + 22, yy, sys, { size: 15, weight: 700 });
  text(x + 100, yy, lead, { size: 15, weight: 700, fill: C.blue });
  text(x + 166, yy, act, { size: 14, fill: C.sub });
});
text(x + 22, PY + PH - 22, 'Contoh: 12 − 1 = hari ke-11 → periksa PAC hall itu', { size: 14.5, weight: 600 });

// ---------- footer
const FY = PY + PH + 46;
b.push(`<line x1="${M}" y1="${FY - 22}" x2="${M + IW}" y2="${FY - 22}" stroke="${C.line}"/>`);
lines(M, FY, [
  'Batas metode: tren dianggap lurus. Jika kerusakan tiba-tiba memburuk, tanggal bisa meleset; karena itu alarm aturan SOP tetap berjalan sebagai pengaman.',
  'Prediksi tidak mengirim WhatsApp. Data saat ini simulasi. Model machine learning (RUL, Isolation Forest) direncanakan di tahap T1–T3.',
], { size: 14.5, fill: C.sub });
text(M, FY + 52, 'Sumber: n8n/code/analyze-assets.js (Theil-Sen dengan interval Sen 95 %, uji Mann-Kendall dua sisi, backtest galat absolut rata-rata). Manual pengguna EWS-MAN-01 Bab 9.', { size: 13, fill: C.faint });
const H = FY + 80;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${C.text}"/></marker></defs>
<rect width="${W}" height="${H}" fill="${C.bg}"/>
${b.join('\n')}
</svg>`;
fs.writeFileSync(path.join(out, 'metode-prediksi.svg'), svg);
const render = path.join(os.tmpdir(), 'metode-prediksi-render.html');
fs.writeFileSync(render, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:${C.bg}}svg{display:block}</style></head><body>${svg}</body></html>`);
console.log(JSON.stringify({ svg: path.join(out, 'metode-prediksi.svg'), render, width: W, height: H, slope: Number(fit.slope.toFixed(4)), mae: Number(mae.toFixed(3)) }));
