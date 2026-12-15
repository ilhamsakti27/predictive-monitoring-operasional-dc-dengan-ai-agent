// Slides for the SOLUSI section of the ALP 18 deck: revised solution design, how the EWS works, how the prediction works,
// the dashboard (screenshots) and the test evidence. Facts come from n8n/code (detect-anomalies.js, merge-ai-result.js,
// analyze-assets.js), README section 13 and the test run (node --test "tests/*.test.js" on branch feat/ai-agent: 184 pass).
// Usage:
//   node docs/tools/figure-slide-solusi.js --icons <node_modules> --fonts <Poppins dir> --shots <screenshot dir>
//        --slides <out dir for full slides> --assets <dir for content images + spec.json> [--logos <header logo png>]
// Screenshots (2x, 1440 CSS px wide) expected in --shots: beranda.png, monitoring.png, tiket-tall.png, pred-h3.png.
const fs = require('fs');
const path = require('path');
const kit = require('./deck-kit');
const { C } = kit;

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const ICONS = arg('icons'), FONTS = arg('fonts'), SHOTS = arg('shots'), SLIDES = arg('slides'), ASSETS = arg('assets'), LOGOS = arg('logos');
if (!ICONS || !SHOTS || !SLIDES || !ASSETS) throw new Error('--icons, --shots, --slides and --assets are required');
[SLIDES, ASSETS].forEach((d) => fs.mkdirSync(d, { recursive: true }));
const shot = (name) => path.join(SHOTS, name);

// ---------- 1 Rancangan solusi (slide 8, detection text aligned with the code)
function rancangan(k) {
  k.label(59.4, 164.4, 'KOMPONEN 1 · SISTEM PEMBACA TREN');
  [['database', 'Input data', 'CSV BMS, laporan baterai'], ['layers', 'Standardisasi', 'ID aset dan waktu'],
    ['search', 'Deteksi', 'ambang SOP + laju naik'], ['chart-line', 'Proyeksi', 'waktu menuju batas'], ['clipboard-check', 'Tiket', 'lokasi, SOP, PIC']]
    .forEach(([icon, title, body], i) => {
      const x = 60 + i * 270, y = 188, hot = i === 4;
      k.R(x, y, 242, 114, hot ? { fill: C.red, stroke: C.red } : {});
      k.lucide(icon, x + 36, y + 38, 30, hot ? C.white : C.red, 2.4);
      k.T(x + 62, y + 46, title, { size: 20, weight: 700, font: 'head', fill: hot ? C.white : C.text });
      k.T(x + 19, y + 80, body, { size: 16, fill: hot ? '#FFE3E5' : C.body });
      if (i < 4) k.tri(x + 250, 245);
    });
  k.label(59.4, 368.4, 'KOMPONEN 2 · PEMBAGIAN PERAN');
  [['hard-hat', 'Teknisi shift', 'verifikasi lapangan dalam satu shift'], ['user-cog', 'Shift leader', 'memutuskan tindakan sesuai SOP/MOP'],
    ['boxes', 'Tim Operation', 'menyiapkan suku cadang dan anggaran'], ['handshake', 'Pelanggan', 'menerima rencana lebih awal']]
    .forEach(([icon, title, body], i) => {
      const x = 60 + i * 337.4, y = 394;
      k.R(x, y, 310, 112, { fill: C.pink, stroke: C.red, sw: 1.5 });
      k.badge(x + 48, y + 56, 29, icon);
      k.T(x + 94, y + 42, title, { size: 20, weight: 700, font: 'head', fill: C.red });
      k.P(x + 94, y + 70, body, 200, { size: 16 }, 19);
      if (i < 3) k.tri(x + 314, 450);
    });
  k.R(60, 526, 1322, 54, { fill: C.gray, stroke: C.gray, rx: 27 });
  k.b.push(`<text x="720" y="560" font-family="${kit.HEAD}" font-size="20" font-weight="700" text-anchor="middle" fill="${C.text}">AI memberi rekomendasi, manusia mengambil keputusan. <tspan fill="${C.red}">Sistem tidak mengirim perintah ke perangkat.</tspan></text>`);
  [['Ambang berbasis standar', 'ASHRAE TC 9.9 untuk suhu dan RH; IEEE 1188 dan datasheet untuk baterai'],
    ['Satu tiket, bukan puluhan alarm', 'Semua aturan yang terpicu pada satu aset digabung dalam satu tiket'],
    ['AI sebagai penasihat', 'AI menyusun rekomendasi; PIC, batas waktu, dan eskalasi dari matriks SOP; manusia memutuskan']]
    .forEach(([title, body], i) => {
      const x = 60 + i * 450;
      k.R(x, 600, 422, 116);
      k.T(x + 23, 636, title, { size: 20, weight: 700, font: 'head', fill: C.red });
      k.P(x + 23, 667, body, 380, { size: 16 }, 20);
    });
}

// ---------- 2 Cara kerja EWS: the flow and the SOP severity matrix
function caraKerja(k) {
  k.label(59.4, 164.4, 'ALUR OTOMATIS SETIAP DATA MASUK');
  const STEPS = [
    ['download', 'Data masuk', 'Ekspor BMS (CSV atau JSON) tiap 10 menit, atau tombol Simulasi'],
    ['search', 'Mesin aturan SOP', 'Cek nilai, durasi, dan laju naik. Terpicu bila bertahan 2 sampel berturut-turut'],
    ['gauge', 'Severity', 'Tingkat terberat dari aturan yang terpicu. Paling banyak 5 alarm per run'],
    ['sparkles', 'Saran AI', 'Claude membaca alarm dan SOP: aksi, langkah, penyebab, biaya. Gagal: templat SOP'],
    ['bell-ring', 'Notifikasi', 'WhatsApp dan email sesuai severity. Batas waktu dan PIC dari matriks SOP'],
    ['clipboard-check', 'Tindak lanjut', 'Tanggapi tiket, jalankan EOP, nilai saran, susun RCA. Belum ditanggapi: eskalasi'],
  ];
  STEPS.forEach(([icon, title, body], i) => {
    const x = 60 + i * 222, y = 184, w = 200, hot = i === 5;
    k.R(x, y, w, 186, hot ? { fill: C.pink, stroke: C.red } : {});
    k.badge(x + 34, y + 36, 20, icon);
    k.T(x + w - 18, y + 30, String(i + 1), { size: 14, weight: 700, font: 'head', fill: C.faint, anchor: 'end' });
    k.T(x + 18, y + 86, title, { size: 17, weight: 700, font: 'head', fill: hot ? C.red : C.text });
    k.P(x + 18, y + 114, body, w - 34, { size: 14 }, 18);
    if (i < 5) k.tri(x + w + 5, y + 93);
  });
  k.label(59.4, 404, 'TINGKAT SEVERITY DAN TINDAKAN (MATRIKS SOP)');
  const COLS = [[60, 'Tingkat'], [240, 'Contoh pemicu'], [690, 'Respons maks'], [840, 'WhatsApp'], [960, 'Email'], [1060, 'Eskalasi bila belum ditanggapi']];
  k.R(60, 420, 1320, 40, { fill: C.text, stroke: C.text, rx: 10 });
  COLS.forEach(([x, t]) => k.T(x + 18, 446, t, { size: 14, weight: 700, font: 'head', fill: C.white }));
  const ROWS = [
    ['Pantau', C.amber, 'suhu inlet ≥ 26 °C selama 2 jam · IR baterai +15 %', '24 jam', '—', '—', 'tidak ada, ditinjau di dashboard'],
    ['Waspada', C.orange, 'suhu inlet ≥ 26,5 °C (pra-alarm) · IR baterai +25 %', '4 jam', 'Ya', '—', 'L1 → L3, naik tiap 4 jam'],
    ['Kritis', C.red, 'suhu inlet ≥ 27 °C · IR baterai +50 % · genset di luar 207–253 V', '15 menit', 'Ya', 'Ya', 'L1 → L4, naik tiap 15 menit'],
    ['Darurat', C.maroon, 'suhu inlet > 32 °C · naik > 5 °C per 15 menit di ≥ 3 sensor', '5 menit', 'Ya', 'Ya', 'mulai L2 (Shift Leader) → L5, tiap 5 menit'],
    ['Cek sensor', C.slate, 'nilai datar > 30 menit · di luar rentang fisik sensor', '4 jam', 'Ya', '—', 'L1 → L2, naik tiap 4 jam'],
  ];
  const RH = 51;
  ROWS.forEach(([level, color, trig, resp, wa, mail, esc], i) => {
    const y = 460 + i * RH;
    if (i) k.b.push(`<line x1="60" y1="${y}" x2="1380" y2="${y}" stroke="${C.line}" stroke-width="1"/>`);
    k.b.push(`<circle cx="84" cy="${y + RH / 2}" r="7" fill="${color}"/>`);
    k.T(100, y + RH / 2 + 6, level, { size: 16, weight: 700, font: 'head', fill: color });
    const n = k.lines(trig, 430, 14.5);
    k.P(258, y + RH / 2 + 5 - (n - 1) * 9, trig, 430, { size: 14.5 }, 18);
    k.T(708, y + RH / 2 + 5, resp, { size: 15, weight: 700 });
    [[858, wa], [978, mail]].forEach(([x, v]) => k.T(x, y + RH / 2 + 5, v, { size: 15, weight: v === 'Ya' ? 700 : 400, fill: v === 'Ya' ? C.text : C.faint }));
    k.P(1078, y + RH / 2 + 5 - (k.lines(esc, 290, 14.5) - 1) * 9, esc, 290, { size: 14.5 }, 18);
  });
  k.R(60, 420, 1320, 40 + ROWS.length * RH, { fill: 'none', stroke: C.line, rx: 10 });
}

// ---------- 3 Cara kerja prediksi: six steps + the real Hall H3 forecast from the dashboard
function prediksi(k) {
  k.label(59.4, 164.4, 'ENAM LANGKAH, DIHITUNG ULANG TIAP 5 MENIT');
  const STEPS = [
    ['Kumpulkan data', 'Suhu: inlet tertinggi per hari. Baterai: IR per laporan kuartal. Genset: per uji bulanan. Hari dengan data kurang dari separuh dibuang.'],
    ['Tarik garis tren (Theil-Sen)', 'Kemiringan dihitung untuk setiap pasang titik, lalu diambil nilai tengahnya. Satu data aneh tidak membelokkan garis.'],
    ['Uji tren nyata (Mann-Kendall)', 'Prediksi hanya muncul bila tren signifikan (p < 0,05). Tanpa tren nyata, sistem tidak menebak tanggal.'],
    ['Proyeksikan ke batas SOP', 'Garis diperpanjang sampai batas, lengkap dengan rentang tanggal 95 %.'],
    ['Uji ke data lama (backtest)', 'Titik terakhir disembunyikan lalu ditebak. Selisihnya menjadi galat rata-rata.'],
    ['Tetapkan tindakan paling lambat', 'Tanggal tembus dikurangi waktu persiapan: suhu 1 hari, genset 7 hari, baterai 59 hari (lead time 45 + cadangan 14).'],
  ];
  STEPS.forEach(([title, body], i) => {
    const y = 182 + i * 76;
    k.num(78, y + 22, 17, i + 1);
    k.T(108, y + 28, title, { size: 17, weight: 700, font: 'head' });
    k.P(108, y + 50, body, 660, { size: 14.5 }, 18);
  });
  [['Suhu inlet rak', 'batas 27 °C · 90 hari'], ['IR baterai UPS', '+50 % dari baseline · 3 tahun'], ['Genset', '207 V dan 25,2 V · 2 tahun']].forEach(([t, s], i) => {
    const x = 60 + i * 246;
    k.R(x, 652, 230, 62, { fill: C.gray, stroke: C.gray, rx: 10 });
    k.T(x + 16, 677, t, { size: 15, weight: 700, font: 'head' });
    k.T(x + 16, 699, s, { size: 13.5, fill: C.body });
  });
  k.label(850, 164.4, 'BUKTI DARI DASHBOARD · HALL H3');
  const X = 850, Y = 182, W = 530, S = W / 1440; // crop: the prediction sheet, CSS 720..1440 x 0..724 at 2x
  k.shot(shot('pred-h3.png'), 2880, 2200, [1440, 0, 1440, 1448], X, Y, W, 1448 * S);
  const mark = (n, cssX, cssY) => k.num(X + (cssX - 720) * 2 * S, Y + cssY * 2 * S, 12, n, C.red, true);
  mark(2, 1150, 205); mark(4, 1312, 160); mark(6, 742, 470); mark(3, 1070, 628); mark(5, 1070, 676);
}

// ---------- 4 Dashboard EWS: four screenshots
function dashboard(k) {
  const CELLS = [
    ['beranda.png', 2880, 1800, [40, 120, 2760, 1680], 'Beranda', 'Status site per subsistem dan denah lantai 3D. Warna rak mengikuti severity.'],
    ['monitoring.png', 2880, 1800, [40, 120, 2760, 1680], 'Monitoring', 'Simulasi, ringkasan alarm, suhu dan kelembapan setiap rak per hall, dan alarm terkini.'],
    ['tiket-tall.png', 2880, 6400, [1440, 0, 1440, 878], 'Tiket alarm', 'Batas waktu dan PIC dari matriks SOP, tombol Tanggapi, dan jejak eskalasi L1–L4.'],
    ['tiket-tall.png', 2880, 6400, [1440, 2670, 1440, 878], 'Saran AI di tiket', 'Pilihan keputusan dan rekomendasinya, langkah penanganan, dan rujukan SOP.'],
  ];
  CELLS.forEach(([file, iw, ih, crop, title, body], i) => {
    const x = 60 + (i % 2) * 670, y = 150 + Math.floor(i / 2) * 288, w = 420, h = Math.round(w * crop[3] / crop[2]);
    k.shot(shot(file), iw, ih, crop, x, y, w, h);
    k.num(x + w + 34, y + 26, 17, i + 1);
    k.T(x + w + 60, y + 33, title, { size: 19, weight: 700, font: 'head' });
    k.P(x + w + 24, y + 70, body, 196, { size: 15 }, 20);
  });
}

// ---------- 5 Bukti pengujian
function bukti(k) {
  [['184/184', 'tes otomatis lulus (158 sistem inti + 26 AI agent)'], ['81', 'kombinasi skenario simulasi memberi tingkat yang diharapkan'],
    ['34/37', 'fitur MVP selesai; 3 menunggu uji akhir'], ['1 VM', 'Google Cloud berjalan, dibuka lewat Cloudflare']]
    .forEach(([big, cap], i) => {
      const x = 60 + i * 335;
      k.R(x, 150, 315, 118);
      k.T(x + 24, 206, big, { size: 40, weight: 700, font: 'head', fill: C.red });
      k.P(x + 24, 236, cap, 270, { size: 15 }, 19);
    });
  k.label(59.4, 312, 'TES OTOMATIS PER KELOMPOK');
  const TESTS = [
    ['Skenario simulasi', '4 subsistem × 3 tingkat; aset normal tanpa alarm', 81],
    ['Ambang dan severity', 'pra-alarm, alarm, severity per dampak', 30],
    ['AI agent (Claude tiruan)', 'tools, batas langkah, jalur cadangan', 26],
    ['Laporan pelanggan', 'angka SLA, PDF 8 halaman, tanpa info internal', 15],
    ['Aset, EOP, dan pesan', 'prosedur per severity, isi WhatsApp dan email', 11],
    ['Prediksi', 'tren signifikan, rentang 95 %, backtest', 9],
    ['Eskalasi dan ekspor', 'jatuh tempo per level, CSV, persetujuan', 9],
    ['Bahasa', 'teks Indonesia dan Inggris lengkap', 3],
  ];
  k.R(60, 328, 690, 36, { fill: C.text, stroke: C.text, rx: 10 });
  [[78, 'Kelompok'], [300, 'Yang diuji'], [732, 'Tes']].forEach(([x, t], i) => k.T(x, 352, t, { size: 14, weight: 700, font: 'head', fill: C.white, anchor: i === 2 ? 'end' : 'start' }));
  TESTS.forEach(([g, what, n], i) => {
    const y = 364 + i * 44;
    if (i) k.b.push(`<line x1="60" y1="${y}" x2="750" y2="${y}" stroke="${C.line}"/>`);
    k.T(78, y + 28, g, { size: 15, weight: 700, font: 'head' });
    k.T(300, y + 28, what, { size: 14.5, fill: C.body });
    k.T(732, y + 28, String(n), { size: 16, weight: 700, font: 'head', fill: C.red, anchor: 'end' });
  });
  k.R(60, 328, 690, 36 + TESTS.length * 44, { fill: 'none', stroke: C.line, rx: 10 });

  k.label(790, 312, 'STATUS FITUR MVP (README BAGIAN 13)');
  const AREAS = [['Data masuk dan deteksi', 7, 7], ['Analisis AI dan notifikasi', 5, 5], ['Respons insiden', 6, 6],
    ['Prediksi dan preskripsi', 5, 5], ['Dokumen dan pelanggan', 4, 7], ['Platform dan keamanan', 7, 7]];
  AREAS.forEach(([name, done, total], i) => {
    const y = 334 + i * 48;
    k.T(790, y + 18, name, { size: 15, weight: 700, font: 'head' });
    k.T(1380, y + 18, `${done}/${total}`, { size: 15, weight: 700, font: 'head', fill: done === total ? C.red : C.orange, anchor: 'end' });
    k.R(790, y + 28, 590, 9, { fill: C.gray, stroke: C.gray, rx: 4.5 });
    k.R(790, y + 28, 590 * done / total, 9, { fill: done === total ? C.red : C.orange, stroke: 'none', rx: 4.5 });
  });
  k.T(790, 648, 'Target pilot berikutnya', { size: 15, weight: 700, font: 'head' });
  let cx = 790;
  ['Data BMS nyata', 'Login SSO', 'Backup harian', 'Heartbeat', 'WhatsApp resmi'].forEach((t) => {
    const w = kit.width(t, 12.5, 'head') + 20;
    k.R(cx, 662, w, 30, { fill: C.pink, stroke: C.pink, rx: 15 });
    k.T(cx + w / 2, 682, t, { size: 12.5, weight: 700, font: 'head', fill: C.maroon, anchor: 'middle' });
    cx += w + 8;
  });
}

// ---------- slide metadata and speaker notes (Indonesian, read aloud in 60-90 s)
const SPEC = [
  { key: 'rancangan', draw: rancangan, page: '8', section: 2, title: 'Rancangan Solusi', subtitle: 'Dua komponen utama: sistem pembaca tren dan pembagian peran yang jelas', note: '',
    notes: 'Solusi kami punya dua komponen. Komponen pertama adalah sistem pembaca tren. Data ekspor BMS dan laporan baterai masuk, lalu ID aset dan waktunya diseragamkan. Mesin aturan memeriksa ambang dari SOP UMRO, berapa lama nilai bertahan, dan seberapa cepat nilainya naik. Dari tren itu sistem memproyeksikan kapan aset mencapai batas, lalu membuat satu tiket berisi lokasi, SOP, dan PIC.\n\nKomponen kedua adalah pembagian peran. Teknisi shift memverifikasi di lapangan, shift leader memutuskan tindakan sesuai SOP, tim operation menyiapkan suku cadang dan anggaran, dan pelanggan menerima rencana lebih awal.\n\nPrinsipnya: AI hanya memberi rekomendasi, manusia yang memutuskan, dan sistem tidak pernah mengirim perintah ke perangkat. Ambang diambil dari standar tertulis seperti ASHRAE dan IEEE 1188, jadi setiap alarm bisa ditelusuri ke sumbernya.' },
  { key: 'cara-kerja', draw: caraKerja, page: '10', section: 2, title: 'Cara Kerja EWS', subtitle: 'Dari data sensor sampai tiket dan notifikasi, dalam satu alur otomatis',
    note: 'Normal: tidak ada aturan terpicu. Alarm BMS yang sama tidak dikirim ulang dalam 60 menit. Eskalasi dicatat di tiket; pesan eskalasi bisa diaktifkan.',
    notes: 'Begini alur EWS setiap kali data masuk. Data BMS dibaca setiap 10 menit. Mesin aturan memeriksa nilai, durasi, dan laju kenaikan. Aturan baru terpicu bila kondisinya bertahan dua sampel berturut-turut, supaya lonjakan sesaat tidak memicu alarm palsu. Severity diambil dari aturan yang paling berat.\n\nLalu Claude membaca alarm dan SOP terkait, dan menulis aksi segera, langkah, penyebab, dan biaya. Bila Claude gagal atau internet putus, sistem memakai templat SOP, jadi notifikasi tetap terkirim.\n\nTabel di bawah adalah matriks SOP. Pantau cukup ditinjau di dashboard dalam 24 jam. Waspada dikirim lewat WhatsApp dan diverifikasi dalam 4 jam. Kritis lewat WhatsApp dan email, respons 15 menit. Darurat 5 menit dan langsung ke shift leader. Bila tiket belum ditanggapi, eskalasi naik ke level berikutnya. Semua batas waktu ini berasal dari SOP, bukan dari AI.' },
  { key: 'prediksi', draw: prediksi, page: '11', section: 2, title: 'Cara Kerja Prediksi', subtitle: 'Statistik tren yang bisa dihitung ulang: prediksi muncul hanya bila tren terbukti nyata',
    note: 'Contoh nyata dari dashboard (data simulasi): tren +0,10 °C per hari, tembus 27 °C sekitar 30 Des 2026, galat backtest ±0,1 °C, periksa PAC paling lambat 28 Des 2026.',
    notes: 'Prediksi kami memakai statistik yang bisa dihitung ulang, bukan kotak hitam. Pertama, sistem mengambil satu titik per hari, yaitu suhu inlet tertinggi. Untuk baterai dipakai hasil ukur per kuartal. Kedua, garis tren dihitung dengan metode Theil-Sen: kemiringan antara setiap pasang titik, lalu diambil nilai tengahnya, jadi satu data aneh tidak membelokkan garis. Ketiga, uji Mann-Kendall memastikan trennya nyata. Bila tidak signifikan, sistem tidak menebak tanggal. Keempat, garis diperpanjang sampai batas SOP, lengkap dengan rentang 95 persen. Kelima, backtest: titik terakhir disembunyikan lalu ditebak, untuk mengukur galatnya. Keenam, sistem menghitung tindakan paling lambat.\n\nContoh di kanan adalah hasil nyata dari dashboard dengan data simulasi. Suhu Hall H3 naik 0,10 derajat per hari dan diperkirakan tembus 27 derajat sekitar 30 Desember, dengan galat backtest 0,1 derajat. Jadi teknisi diminta memeriksa PAC paling lambat 28 Desember, sebelum alarm BMS berbunyi.' },
  { key: 'dashboard', draw: dashboard, page: '12', section: 2, title: 'Dashboard EWS', subtitle: 'Satu tempat untuk memantau, menanggapi alarm, dan merencanakan perawatan',
    note: 'Tangkapan layar dashboard lokal, 14 Des 2026, data simulasi. Versi yang sama berjalan di Google Cloud dan bisa dibuka dari browser atau HP.',
    notes: 'Ini tampilan dashboard yang dipakai teknisi. Beranda menunjukkan status site per subsistem dan denah lantai, sehingga lokasi masalah langsung terlihat. Monitoring menampilkan suhu dan kelembapan setiap rak per hall, ringkasan alarm, dan panel simulasi untuk demo.\n\nSetiap alarm menjadi satu tiket. Di tiket, batas waktu dan penanggung jawab diambil dari matriks SOP, ada tombol untuk menanggapi, dan ada jejak eskalasi. Tiket di gambar ini memang belum ditanggapi, jadi terlihat eskalasi sudah naik sampai L4.\n\nBagian bawah tiket berisi saran AI: pilihan keputusan beserta rekomendasinya, langkah penanganan dengan peran pelaksananya, dan rujukan SOP di setiap langkah. Teknisi lalu menilai saran itu tepat atau keliru, sehingga kualitas saran bisa diukur selama pilot. Dashboard tersedia dalam bahasa Indonesia dan Inggris.' },
  { key: 'bukti', draw: bukti, page: '14', section: 2, title: 'Bukti Pengujian', subtitle: '184 tes otomatis lulus, fitur inti selesai, dan sistem berjalan di Google Cloud',
    note: 'Tes memakai data sintetis dan Claude tiruan, tanpa memanggil API berbayar. Validasi dengan data BMS nyata adalah tujuan pilot 90 hari.',
    notes: 'Untuk membuktikan sistem bekerja sesuai rancangan, kami menulis 184 tes otomatis dan semuanya lulus. Tes terbesar adalah 81 kombinasi skenario simulasi: empat subsistem, masing-masing normal, waspada, dan kritis. Setiap kombinasi harus menghasilkan tingkat yang diharapkan, dan aset normal tidak boleh memicu alarm. Ada juga 30 tes ambang severity, 26 tes AI agent, serta tes laporan pelanggan, prediksi, dan eskalasi. Tes memakai data sintetis dan Claude tiruan, jadi bisa diulang kapan saja tanpa biaya.\n\nDari 37 fitur MVP, 34 sudah selesai. Tiga sisanya sudah ada tetapi menunggu uji akhir, misalnya persetujuan revisi EOP oleh UMRO Lead. Sistemnya juga sudah berjalan di Google Cloud.\n\nYang belum, dan menjadi target pilot, adalah validasi dengan data BMS nyata, login SSO, backup harian, heartbeat, dan WhatsApp resmi.' },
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
  const file = `Slide-${s.title.replace(/[^A-Za-z0-9]+/g, '-')}`;
  jobs.push(kit.job(file, kit.slideSvg(body, s, logoHref), path.join(SLIDES, `${file}.png`), 1440, 810, FONTS));
  spec.push({ key: s.key, title: s.title, subtitle: s.subtitle, note: s.note, section: s.section, page: s.page, image: content, notes: s.notes });
});
fs.writeFileSync(path.join(ASSETS, 'spec.json'), JSON.stringify(spec, null, 2));
console.log(JSON.stringify(jobs));
