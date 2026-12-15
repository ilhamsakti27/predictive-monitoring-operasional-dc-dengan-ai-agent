// Two explainer slides for the prediction (ALP 18 deck theme): Theil-Sen and Mann-Kendall in plain words with a worked
// 5-day example, and where the "act by" date comes from. Facts: n8n/code/analyze-assets.js (Theil-Sen with Sen's 95 %
// slope interval, Mann-Kendall p < 0.05, earliest crossing = steepest plausible slope) and dashboard/src/views/
// PredictionsView.vue (ACTION_LEAD_DAYS temperature 1, genset 7, battery 59 = lead time 45 + buffer 14).
// Worked example (5 days: 24.0, 24.1, 24.2, 26.0, 24.4 °C): 10 pairwise slopes, median +0.10 °C/day; least-squares
// slope +0.27 °C/day; Mann-Kendall S = 9 - 1 = 8, var = 16.67, z = 1.71, p = 0.087.
// Usage: node docs/tools/figure-slide-prediksi-detail.js --icons <node_modules> --fonts <Poppins dir>
//        --slides <out dir for full slides> --assets <dir for content images + spec.json> [--logos <header logo png>]
const fs = require('fs');
const path = require('path');
const kit = require('./deck-kit');
const { C } = kit;

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const ICONS = arg('icons'), FONTS = arg('fonts'), SLIDES = arg('slides'), ASSETS = arg('assets'), LOGOS = arg('logos');
if (!ICONS || !SLIDES || !ASSETS) throw new Error('--icons, --slides and --assets are required');
[SLIDES, ASSETS].forEach((d) => fs.mkdirSync(d, { recursive: true }));

const steps = (k, x, y, items, max, gap) => items.forEach((s, i) => {
  k.num(x + 13, y + i * gap - 5, 13, i + 1);
  k.P(x + 36, y + i * gap, s, max, { size: 15 }, 19);
});

// ---------- 1 Theil-Sen and Mann-Kendall
function metode(k) {
  // Left: Theil-Sen
  k.label(59.4, 164.4, 'THEIL-SEN · SEBERAPA CEPAT NAIK?');
  k.R(60, 184, 640, 456);
  const days = [24.0, 24.1, 24.2, 26.0, 24.4];
  const px = (d) => 104 + (d - 1) * 66;
  const py = (v) => 392 - ((v - 23.8) / 2.4) * 178;
  k.b.push(`<line x1="84" y1="392" x2="388" y2="392" stroke="${C.line}" stroke-width="1.5"/>`);
  days.forEach((_, i) => k.T(px(i + 1), 414, `Hari ${i + 1}`, { size: 12.5, fill: C.body, anchor: 'middle' }));
  // least-squares line (pulled by the spike) and Theil-Sen line
  k.b.push(`<line x1="${px(0.8)}" y1="${py(23.73 + 0.27 * 0.8)}" x2="${px(5.2)}" y2="${py(23.73 + 0.27 * 5.2)}" stroke="${C.faint}" stroke-width="2.5" stroke-dasharray="7 6"/>`);
  k.b.push(`<line x1="${px(0.8)}" y1="${py(23.9 + 0.1 * 0.8)}" x2="${px(5.2)}" y2="${py(23.9 + 0.1 * 5.2)}" stroke="${C.red}" stroke-width="3"/>`);
  days.forEach((v, i) => k.b.push(`<circle cx="${px(i + 1)}" cy="${py(v)}" r="6.5" fill="${i === 3 ? C.white : C.text}" stroke="${C.text}" stroke-width="2"/>`));
  k.T(px(4) - 14, py(26.0) + 5, 'lonjakan sesaat 26,0 °C', { size: 13, fill: C.body, anchor: 'end', italic: true });
  steps(k, 410, 228, ['Hitung kemiringan untuk setiap pasang hari. 5 hari = 10 pasang.', 'Urutkan, lalu ambil nilai tengahnya (median).',
    'Nilai tengah itulah laju tren.'], 250, 62);
  // legend
  k.b.push(`<line x1="86" y1="446" x2="122" y2="446" stroke="${C.red}" stroke-width="3"/>`);
  k.T(134, 451, 'Theil-Sen: +0,10 °C/hari', { size: 15, weight: 700, font: 'head' });
  k.T(372, 451, 'tetap mengikuti data yang normal', { size: 14.5, fill: C.body });
  k.b.push(`<line x1="86" y1="474" x2="122" y2="474" stroke="${C.faint}" stroke-width="2.5" stroke-dasharray="7 6"/>`);
  k.T(134, 479, 'Garis rata-rata biasa: +0,27 °C/hari', { size: 15, weight: 700, font: 'head', fill: C.slate });
  k.T(458, 479, 'tertarik satu data aneh', { size: 14.5, fill: C.body });
  // sorted slopes
  k.T(86, 516, '10 kemiringan setelah diurutkan (°C per hari)', { size: 14, weight: 700, fill: C.text });
  ['−1,60', '0,10', '0,10', '0,10', '0,10', '0,10', '0,10', '0,67', '0,95', '1,80'].forEach((s, i) => {
    const x = 86 + i * 59, mid = i === 4 || i === 5;
    k.R(x, 528, 53, 32, { fill: mid ? C.red : C.gray, stroke: mid ? C.red : C.gray, rx: 8 });
    k.T(x + 26.5, 549.5, s, { size: 14, weight: 700, font: 'head', fill: mid ? C.white : C.body, anchor: 'middle' });
  });
  k.b.push(`<path d="M${86 + 5 * 59 - 3} 566 v10" stroke="${C.red}" stroke-width="2" marker-end="url(#ar)"/>`);
  k.T(86 + 5 * 59 - 3, 596, 'nilai tengah = +0,10 °C/hari', { size: 14.5, weight: 700, font: 'head', fill: C.red, anchor: 'middle' });
  k.T(86, 626, 'Seperti gaji median: satu orang bergaji miliaran tidak mengubah gaji tengah.', { size: 14.5, fill: C.body, italic: true });

  // Right: Mann-Kendall
  k.label(739.4, 164.4, 'MANN-KENDALL · APAKAH NAIKNYA NYATA?');
  k.R(740, 184, 640, 456);
  steps(k, 766, 220, ['Bandingkan setiap pasang hari: hari yang belakangan lebih tinggi (+1) atau lebih rendah (−1)?',
    'Jumlahkan. Makin banyak pasangan yang naik, makin kuat buktinya.',
    'Hitung p, yaitu peluang pola itu muncul karena kebetulan. Prediksi muncul bila p di bawah 0,05 (1 banding 20).'], 560, 54);
  k.R(766, 384, 588, 52, { fill: C.gray, stroke: C.gray, rx: 10 });
  k.lucide('coins', 794, 410, 26, C.red, 2.2);
  k.P(820, 405, 'Tanpa tren, naik-turun seperti lempar koin: kira-kira separuh naik, separuh turun.', 520, { size: 14.5, fill: C.text }, 18);
  [{ x: 766, head: 'Contoh 5 hari di kiri', big: 'p = 0,09', sub: '9 dari 10 pasangan naik, tetapi baru 5 titik', icon: 'clock',
    verdict: 'Belum cukup bukti. Sistem tidak menebak tanggal.', hot: false },
  { x: 1068, head: 'Hall H3 · 17 hari data', big: 'p < 0,0001', sub: '136 pasangan, sebagian besar naik', icon: 'circle-check',
    verdict: 'Tren nyata. Tanggal tembus ditampilkan.', hot: true }].forEach((t) => {
    const color = t.hot ? C.red : C.slate;
    k.R(t.x, 452, 286, 172, t.hot ? { fill: C.pink, stroke: C.red } : { fill: C.white, stroke: C.line });
    k.T(t.x + 18, 480, t.head, { size: 14.5, weight: 700, font: 'head', fill: color });
    k.T(t.x + 18, 524, t.big, { size: 32, weight: 700, font: 'head', fill: color });
    k.P(t.x + 18, 552, t.sub, 250, { size: 14, fill: C.body }, 18);
    k.lucide(t.icon, t.x + 30, 598, 22, color, 2.4);
    k.P(t.x + 48, 597, t.verdict, 226, { size: 14, weight: 700, fill: C.text }, 18);
  });

  // Summary
  k.R(60, 656, 1320, 56, { fill: C.pink, stroke: C.pink, rx: 12 });
  k.lucide('lightbulb', 92, 684, 28, C.red, 2.2);
  k.T(122, 690, 'Theil-Sen menjawab seberapa cepat. Mann-Kendall menjawab apakah sungguhan. Tanggal prediksi hanya muncul bila keduanya terpenuhi.',
    { size: 17, weight: 700, font: 'head', fill: C.maroon });
}

// ---------- 2 Where the act-by date comes from
function tanggal(k) {
  k.label(59.4, 164.4, 'RUMUSNYA SATU BARIS');
  const box = (x, w, title, sub, hot) => {
    k.R(x, 182, w, 74, hot ? { fill: C.red, stroke: C.red } : { fill: C.gray, stroke: C.gray });
    k.T(x + w / 2, 213, title, { size: 21, weight: 700, font: 'head', fill: hot ? C.white : C.text, anchor: 'middle' });
    k.T(x + w / 2, 239, sub, { size: 14.5, fill: hot ? '#FFE3E5' : C.body, anchor: 'middle' });
  };
  box(60, 420, 'Tanggal tembus paling cepat', 'ujung awal rentang 95 %', false);
  k.T(510, 231, '−', { size: 44, weight: 700, font: 'head', fill: C.red, anchor: 'middle' });
  box(540, 360, 'Waktu persiapan', 'suhu 1 · genset 7 · baterai 59 hari', false);
  k.T(930, 231, '=', { size: 44, weight: 700, font: 'head', fill: C.red, anchor: 'middle' });
  box(960, 420, 'Tindakan paling lambat', 'tanggal yang tertulis di dashboard', true);

  // Timeline, Hall H3 as seen on 14 Dec 2026: crossing in 15-19 days, centre 16 days
  k.label(59.4, 300.4, 'CONTOH HALL H3 · DILIHAT 14 DES 2026');
  const AX = 400;
  const tx = (d) => (d === 0 ? 110 : 330 + (d - 12) * 125);
  k.R(tx(15), AX - 20, tx(19) - tx(15), 40, { fill: C.pink, stroke: C.pinkLine, rx: 8 });
  k.T((tx(15) + tx(19)) / 2, AX - 30, 'Rentang 95 %: batas tersentuh antara 15 dan 19 hari lagi', { size: 14.5, weight: 700, fill: C.red, anchor: 'middle' });
  k.b.push(`<line x1="90" y1="${AX}" x2="190" y2="${AX}" stroke="${C.faint}" stroke-width="2"/>`);
  k.b.push(`<path d="M196 ${AX + 9} l8 -18 M208 ${AX + 9} l8 -18" stroke="${C.faint}" stroke-width="2"/>`);
  k.b.push(`<line x1="222" y1="${AX}" x2="1360" y2="${AX}" stroke="${C.faint}" stroke-width="2" marker-end="url(#ag)"/>`);
  // preparation bracket between act-by and earliest crossing
  k.b.push(`<path d="M${tx(14)} ${AX - 26} v-10 h${tx(15) - tx(14)} v10" fill="none" stroke="${C.red}" stroke-width="2"/>`);
  k.T((tx(14) + tx(15)) / 2, AX - 44, 'persiapan 1 hari', { size: 14, weight: 700, fill: C.red, anchor: 'middle' });
  k.b.push(`<line x1="${tx(16)}" y1="${AX - 20}" x2="${tx(16)}" y2="${AX + 20}" stroke="${C.red}" stroke-width="2" stroke-dasharray="4 4"/>`);
  [[0, '14 Des', ['Hari ini'], C.slate, 8], [14, '28 Des', ['Tindakan', 'paling lambat'], C.red, 13], [15, '29 Des', ['Tembus', 'paling cepat'], C.text, 8],
    [16, '30 Des', ['Perkiraan', 'tengah'], C.text, 6], [19, '2 Jan 2027', ['Tembus', 'paling lambat'], C.text, 8]].forEach(([d, date, words, color, r]) => {
    const x = tx(d);
    k.b.push(`<circle cx="${x}" cy="${AX}" r="${r}" fill="${color}" stroke="${C.white}" stroke-width="3"/>`);
    k.T(x, AX + 44, date, { size: d === 14 ? 19 : 16.5, weight: 700, font: 'head', fill: color, anchor: 'middle' });
    words.forEach((w, i) => k.T(x, AX + 66 + i * 18, w, { size: 14, fill: d === 14 ? C.red : C.body, anchor: 'middle', weight: d === 14 ? 700 : 400 }));
  });
  k.R(60, 500, 1320, 40, { fill: C.gray, stroke: C.gray, rx: 10 });
  k.lucide('shield-check', 86, 520, 22, C.red, 2.2);
  k.T(108, 526, 'Kenapa tanggal paling cepat? Kita merencanakan untuk kemungkinan terburuk yang masih wajar. Bila memakai perkiraan tengah, batas bisa tersentuh lebih dulu.',
    { size: 14.5, fill: C.text });

  // Preparation time per asset
  k.label(59.4, 572.4, 'WAKTU PERSIAPAN PER ASET');
  [{ icon: 'thermometer', title: 'Suhu rak', big: '1 hari', body: 'Cukup untuk memeriksa PAC: filter, kondensor, dan aliran udara ke rak. Dikerjakan tim shift.', src: 'Asumsi tim, dikalibrasi saat pilot' },
    { icon: 'zap', title: 'Genset', big: '7 hari', body: 'Waktu menjadwalkan pemeriksaan AVR dan sistem eksitasi, atau mengganti baterai starter.', src: 'Asumsi tim, dikalibrasi saat pilot' },
    { icon: 'battery-charging', title: 'Baterai UPS', big: '59 hari', body: '45 hari lead time pesan blok + 14 hari cadangan. Contoh: tembus paling cepat 1 Jun, pesan blok paling lambat 3 Apr.', src: 'Lead time dari registri aset (ESC 150-12)' }]
    .forEach((c, i) => {
      const x = 60 + i * 447, w = 426, y = 588;
      k.R(x, y, w, 126);
      k.badge(x + 34, y + 32, 19, c.icon);
      k.T(x + 62, y + 39, c.title, { size: 18, weight: 700, font: 'head' });
      k.T(x + w - 20, y + 41, c.big, { size: 26, weight: 700, font: 'head', fill: C.red, anchor: 'end' });
      k.P(x + 20, y + 74, c.body, w - 40, { size: 14 }, 18);
      k.T(x + 20, y + 115, c.src, { size: 12.5, fill: C.faint, italic: true });
    });
}

// ---------- slide metadata and speaker notes (Indonesian, read aloud in about 60-75 s)
const SPEC = [
  { key: 'metode-prediksi', draw: metode, page: '13', section: 2, title: 'Theil-Sen dan Mann-Kendall',
    subtitle: 'Satu mengukur laju kenaikan, satu memastikan kenaikan itu nyata',
    note: 'Contoh 5 hari adalah ilustrasi hitungan. Garis rata-rata biasa = regresi linear kuadrat terkecil. Hall H3 dari dashboard, data simulasi, 14 Des 2026.',
    notes: 'Dua istilah ini terdengar rumit, tetapi idenya sederhana. Theil-Sen menjawab: seberapa cepat suhu naik? Caranya, kemiringan dihitung untuk setiap pasang hari. Lima hari menghasilkan sepuluh pasang. Kemiringan itu diurutkan, lalu diambil nilai tengahnya. Lihat contoh di kiri: pada hari keempat ada lonjakan sesaat. Garis rata-rata biasa ikut tertarik dan mengira suhu naik 0,27 derajat per hari. Theil-Sen tetap 0,10, sesuai data yang normal.\n\nMann-Kendall menjawab: apakah kenaikan itu sungguhan atau kebetulan? Setiap pasang hari dibandingkan, naik atau turun. Kalau sebenarnya tidak ada tren, hasilnya seperti lempar koin, kira-kira separuh naik dan separuh turun. Nilai p adalah peluang pola itu muncul karena kebetulan. Pada contoh lima hari, p sama dengan 0,09, jadi belum cukup bukti dan sistem tidak menebak tanggal. Pada Hall H3 dengan 17 hari data, p di bawah 0,0001, jadi trennya nyata dan tanggal prediksi ditampilkan.' },
  { key: 'tanggal-tindakan', draw: tanggal, page: '14', section: 2, title: 'Dari Mana Tanggal Tindakan?',
    subtitle: 'Tanggal tembus paling cepat dikurangi waktu persiapan',
    note: 'Data simulasi. Tanggal dihitung ulang setiap kali data dashboard diperbarui, jadi tanggal bisa bergeser bila trennya berubah.',
    notes: 'Tanggal tindakan dihitung dengan satu rumus: tanggal tembus paling cepat dikurangi waktu persiapan. Tanggal tembus paling cepat adalah ujung awal rentang 95 persen.\n\nContohnya Hall H3. Pada 14 Desember, sistem memperkirakan suhu tembus 27 derajat antara 15 dan 19 hari lagi, dengan perkiraan tengah 30 Desember. Kami tidak memakai perkiraan tengah, tetapi tanggal paling cepat, yaitu 29 Desember, karena kita merencanakan untuk kemungkinan terburuk yang masih wajar. Dikurangi waktu persiapan satu hari, hasilnya 28 Desember.\n\nWaktu persiapan berbeda untuk tiap aset. Suhu satu hari, cukup untuk memeriksa PAC. Genset tujuh hari untuk menjadwalkan pemeriksaan. Baterai 59 hari, karena blok baru butuh 45 hari untuk datang, ditambah cadangan dua minggu. Angka satu dan tujuh hari adalah asumsi tim yang akan dikalibrasi bersama tim site saat pilot.' },
];

const logoHref = LOGOS ? `data:image/png;base64,${fs.readFileSync(LOGOS).toString('base64')}` : '';
const jobs = [];
const spec = [];
SPEC.forEach((s) => {
  const k = kit.canvas(ICONS);
  s.draw(k);
  const body = k.b.join('\n');
  const content = path.join(ASSETS, `konten-${s.key}.png`);
  jobs.push(kit.job(`konten-${s.key}`, kit.contentSvg(body), content, 1340, 580, FONTS));
  const file = `Slide-${s.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/-$/, '')}`;
  jobs.push(kit.job(file, kit.slideSvg(body, s, logoHref), path.join(SLIDES, `${file}.png`), 1440, 810, FONTS));
  spec.push({ key: s.key, title: s.title, subtitle: s.subtitle, note: s.note, section: s.section, page: s.page, image: content, notes: s.notes });
});
fs.writeFileSync(path.join(ASSETS, 'spec.json'), JSON.stringify(spec, null, 2));
console.log(JSON.stringify(jobs));
