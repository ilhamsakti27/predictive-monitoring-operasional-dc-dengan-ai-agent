// Figures for the development roadmap: target architecture (T0-T4) and the SMART plan.
// Loaded by make-infographics.js with its drawing helpers.
module.exports = function roadmapFigures({ fs, path, outDir, C, BRAND, MONO, icon, text, rect, card, arrow, header, svg }) {
  const NEW = '#7D3CBF';
  const NEW_FILL = '#F7F1FD';
  const badge = (x, y, label) => `<rect x="${x}" y="${y}" width="${label.length * 7.2 + 14}" height="20" rx="10" fill="${NEW}"/>`
    + text(x + 7, y + 14, label, { size: 11, weight: 700, color: '#fff' });
  const newCard = (opts) => card({ ...opts, fill: NEW_FILL, stroke: NEW }).replace('stroke-width="1"', 'stroke-width="1.5" stroke-dasharray="6 4"');
  const subBox = (x, y, w, h, title, lines, isNew, tag) => {
    let o = rect(x, y, w, h, { r: 10, fill: isNew ? NEW_FILL : '#FDF2F5', stroke: isNew ? NEW : '#F5C2CF', dash: isNew ? '6 4' : '' });
    o += text(x + 16, y + 26, title, { size: 14, weight: 650, family: MONO });
    if (tag) o += badge(x + w - tag.length * 7.2 - 26, y + 12, tag);
    lines.forEach((s, i) => { o += text(x + 16, y + 50 + i * 21, s, { size: 13, color: s.startsWith('Sudah') ? C.sub : C.text, italic: s.startsWith('Sudah') }); });
    return o;
  };

  // =================================================================================
  // Version 1 (previous): predictive and prescriptive only (T1-T4)
  {
    const W = 1500;
    const H = 1040;
    let b = header('Arsitektur pengembangan v1: prediktif dan preskriptif', 'Komponen ungu bergaris putus-putus adalah komponen baru. Label T1 sampai T4 menunjukkan tahap pengembangan.', W);
    b += text(145, 140, 'PENGGUNA & SUMBER DATA', { size: 12, weight: 700, color: C.sub, anchor: 'middle' });
    b += rect(290, 125, 870, 845, { r: 22, fill: C.group, stroke: C.faint, dash: '6 6' });
    b += icon('docker', 312, 141, 26) + text(348, 160, 'Docker Compose · satu host', { size: 14, weight: 650 });
    b += text(1335, 140, 'LAYANAN LUAR (INTERNET)', { size: 12, weight: 700, color: C.sub, anchor: 'middle' });
    b += card({ x: 40, y: 180, w: 210, h: 120, logos: ['browser'], title: 'Teknisi & supervisor', lines: ['Browser desktop / HP'] });
    b += card({ x: 40, y: 325, w: 210, h: 110, title: 'BMS NeutraDC', lines: ['Suhu/RH, baterai UPS', '+ arus & tekanan kompresor'] });
    b += badge(205, 412, 'T3');
    b += newCard({ x: 40, y: 455, w: 210, h: 105, title: 'Gateway sensor getaran', lines: ['Kipas & motor (sensor baru)'] });
    b += badge(205, 535, 'T4');
    b += newCard({ x: 40, y: 590, w: 210, h: 110, title: 'CMMS / daftar WO', lines: ['WO, kapasitas teknisi,', 'riwayat penggantian'] });
    b += badge(205, 675, 'T2');
    b += card({ x: 320, y: 180, w: 240, h: 150, logos: ['vuedotjs', 'nginx'], title: 'Dashboard', lines: ['Beranda, Monitoring, Dokumen', '+ halaman Prediksi (baru)'] });
    b += badge(465, 190, 'T1-T4');
    b += `<g filter="url(#sh)">${rect(620, 170, 290, 560, { fill: C.card, stroke: BRAND.n8n, sw: 1.5 })}</g>`;
    b += icon('n8n', 636, 186, 28) + text(674, 206, 'n8n', { size: 16, weight: 650 }) + text(674, 224, 'Orkestrasi workflow', { size: 12, color: C.sub });
    b += subBox(640, 248, 250, 66, 'ews-dashboard-api', ['+ API prediksi dan persetujuan'], false);
    b += subBox(640, 330, 250, 230, 'ews-pipeline', ['1  Ingest BMS dan getaran', '2  Mesin aturan SOP', '3  Analisis Claude', '4  Matriks severity', '5  Notifikasi WA dan email', '', 'Sudah berjalan sekarang'], false);
    b += subBox(640, 578, 250, 140, 'ews-predict', ['1  Jadwal harian 02.00 WIB', '2  Kirim riwayat ke model', '3  Simpan prediksi & opsi', '4  Claude: penjelasan + draf WO'], true, 'BARU');
    b += card({ x: 320, y: 790, w: 240, h: 160, logos: ['postgresql'], title: 'PostgreSQL', lines: ['Tabel baru: predictions,', 'recommendations,', 'work_orders, vibration_features'] });
    b += `<g filter="url(#sh)">${rect(620, 790, 290, 160, { fill: NEW_FILL, stroke: NEW, dash: '6 4', sw: 1.5 })}</g>`;
    ['python', 'fastapi', 'scikitlearn'].forEach((name, i) => { b += icon(name, 636 + i * 36, 806, 28); });
    b += badge(820, 808, 'BARU');
    b += text(636, 860, 'Model service (Python)', { size: 16, weight: 650 });
    [['T1', 'RUL baterai + optimasi batch (P1)'], ['T2', 'Penjadwalan WO berbasis risiko (P3)'], ['T3', 'Deteksi anomali kompresor'], ['T4', 'Analisis getaran (FFT, ISO 10816)']]
      .forEach(([t, s], i) => { b += text(636, 884 + i * 18, t, { size: 12, weight: 700, color: NEW }) + text(660, 884 + i * 18, s, { size: 12.5, color: C.sub }); });
    b += card({ x: 960, y: 380, w: 180, h: 120, logos: ['whatsapp'], title: 'WAHA', lines: ['WhatsApp API'] });
    b += card({ x: 960, y: 700, w: 180, h: 110, logos: ['mail'], title: 'Mailpit', lines: ['Email uji lokal'] });
    b += card({ x: 1210, y: 170, w: 250, h: 150, logos: ['claude'], title: 'Claude (Anthropic API)', lines: ['Saran preskriptif + sitasi SOP', 'Penjelasan prediksi, draf WO'] });
    b += card({ x: 1210, y: 380, w: 250, h: 120, logos: ['whatsapp'], title: 'WhatsApp', lines: ['Teknisi dan grup'] });
    b += card({ x: 1210, y: 530, w: 250, h: 120, logos: ['gmail'], title: 'Gmail SMTP', lines: ['Supervisor dan UMRO Lead'] });
    b += `<g filter="url(#sh)">${rect(1210, 700, 250, 250, { fill: C.card })}</g>` + icon('shield', 1226, 716, 24, C.text);
    b += text(1260, 734, 'Prinsip tetap berlaku', { size: 15, weight: 700 });
    ['Angka prediksi dan optimasi', 'berasal dari model, bukan', 'dari AI generatif.', '', 'Claude menjelaskan hasil', 'dan menyusun draf WO.', '', 'Teknisi menyetujui. Tidak ada', 'write-back ke BMS (L1/L2).']
      .forEach((s, i) => { b += text(1226, 770 + i * 19, s, { size: 13.5, color: C.sub }); });
    const D = C.blue; const AI = BRAND.claude; const N = C.green;
    b += arrow([[250, 240], [320, 240]], { color: D });
    b += arrow([[560, 281], [640, 281]], { color: D, both: true, label: '/api', lx: 600, ly: 269 });
    b += arrow([[250, 380], [640, 380]], { color: D, label: 'POST /ews/ingest', lx: 440, ly: 368 });
    b += arrow([[250, 507], [640, 507]], { color: NEW, label: 'POST /ews/ingest (getaran)', lx: 440, ly: 495 });
    b += arrow([[250, 645], [640, 645]], { color: NEW, label: 'Ekspor WO (CSV/API)', lx: 440, ly: 633 });
    b += arrow([[765, 730], [765, 790]], { color: NEW, both: true, label: 'REST /predict, /optimize', lx: 780, ly: 764, anchor: 'start' });
    b += arrow([[620, 700], [440, 700], [440, 790]], { color: D, both: true, label: 'SQL', lx: 520, ly: 688 });
    b += arrow([[910, 350], [935, 350], [935, 235], [1210, 235]], { color: AI, both: true, label: 'HTTPS · Messages API', lx: 1075, ly: 223 });
    b += arrow([[910, 440], [960, 440]], { color: N });
    b += arrow([[1140, 440], [1210, 440]], { color: N });
    b += arrow([[910, 590], [1210, 590]], { color: N, label: 'Email · SMTP', lx: 1180, ly: 578, anchor: 'end' });
    b += arrow([[1050, 590], [1050, 700]], { color: N, dash: '5 5', label: 'uji lokal', lx: 1060, ly: 650, anchor: 'start' });
    const ly = 1005;
    b += arrow([[40, ly], [90, ly]], { color: D }) + text(100, ly + 5, 'Data dan API', { size: 13, color: C.sub });
    b += arrow([[230, ly], [280, ly]], { color: NEW }) + text(290, ly + 5, 'Aliran baru (T1-T4)', { size: 13, color: C.sub });
    b += arrow([[450, ly], [500, ly]], { color: AI }) + text(510, ly + 5, 'Analisis AI', { size: 13, color: C.sub });
    b += arrow([[620, ly], [670, ly]], { color: N }) + text(680, ly + 5, 'Notifikasi', { size: 13, color: C.sub });
    b += text(W - 40, ly + 5, 'T1 baterai · T2 jadwal WO · T3 kompresor · T4 getaran', { size: 13, color: C.sub, anchor: 'end' });
    fs.writeFileSync(path.join(outDir, 'arsitektur-pengembangan-v1.svg'), svg(W, H, b, [D, AI, N, NEW]));
  }

  // Version 2 (current): data foundation (T0), predictive and prescriptive (T1-T4)
  {
    const W = 1500;
    const H = 1140;
    let b = header('Arsitektur pengembangan v2: fondasi data, prediktif, dan preskriptif',
      'Komponen ungu bergaris putus-putus adalah komponen baru. T0 = fondasi data (digitalisasi input). T1 sampai T4 = prediktif dan preskriptif.', W);
    b += text(145, 140, 'PENGGUNA & SUMBER DATA', { size: 12, weight: 700, color: C.sub, anchor: 'middle' });
    b += rect(290, 125, 870, 950, { r: 22, fill: C.group, stroke: C.faint, dash: '6 6' });
    b += icon('docker', 312, 141, 26) + text(348, 160, 'Docker Compose · satu host', { size: 14, weight: 650 });
    b += text(1335, 140, 'LAYANAN LUAR (INTERNET)', { size: 12, weight: 700, color: C.sub, anchor: 'middle' });

    // sources
    b += card({ x: 40, y: 175, w: 210, h: 110, logos: ['browser'], title: 'Supervisor & teknisi', lines: ['Dashboard di browser / HP'] });
    b += newCard({ x: 40, y: 300, w: 210, h: 150, logos: ['person'], title: 'Teknisi lapangan', lines: ['Excel service report', 'Foto report, pesan WA', 'Form & checklist QR'] });
    b += badge(205, 427, 'T0');
    b += card({ x: 40, y: 470, w: 210, h: 105, title: 'BMS NeutraDC', lines: ['Suhu/RH, baterai UPS', '+ data kompresor'] });
    b += badge(205, 552, 'T3');
    b += newCard({ x: 40, y: 590, w: 210, h: 95, title: 'Sensor getaran', lines: ['Kipas & motor (baru)'] });
    b += badge(205, 662, 'T4');
    b += card({ x: 40, y: 700, w: 210, h: 120, title: 'CMMS (sudah ada)', lines: ['Aset, SOP/EOP, jadwal,', 'WO, riwayat penggantian'] });
    b += badge(176, 797, 'T0/T2');

    // dashboard
    b += card({ x: 320, y: 170, w: 240, h: 155, logos: ['vuedotjs', 'nginx'], title: 'Dashboard', lines: ['Beranda, Monitoring, Dokumen', '+ Upload & form input (T0)', '+ Prediksi (T1-T4)'] });
    // n8n
    b += `<g filter="url(#sh)">${rect(620, 160, 290, 700, { fill: C.card, stroke: BRAND.n8n, sw: 1.5 })}</g>`;
    b += icon('n8n', 636, 176, 28) + text(674, 196, 'n8n', { size: 16, weight: 650 }) + text(674, 214, 'Orkestrasi workflow', { size: 12, color: C.sub });
    b += subBox(640, 236, 250, 62, 'ews-dashboard-api', ['+ upload, prediksi, persetujuan'].map((s) => s), false);
    b += subBox(640, 312, 250, 165, 'ews-capture', ['1  Terima Excel/foto/WA/form', '2  Baca foto (Claude vision)', '3  Validasi + cek silang sensor', '4  Konfirmasi teknisi', '5  Simpan data bersih'], true, 'T0');
    b += subBox(640, 490, 250, 170, 'ews-pipeline', ['1  Ingest BMS & getaran', '2  Mesin aturan SOP', '3  Analisis Claude', '4  Severity + notifikasi', '', 'Sudah berjalan sekarang'], false);
    b += subBox(640, 673, 250, 172, 'ews-predict', ['1  Jadwal harian 02.00 WIB', '2  Kirim riwayat ke model', '3  Simpan prediksi & opsi', '4  Claude: penjelasan', '5  Draf WO → CMMS'], true, 'T1-T4');

    // bottom row
    b += card({ x: 320, y: 905, w: 240, h: 150, logos: ['postgresql'], title: 'PostgreSQL', lines: ['+ service_reports, inspections,', 'predictions, recommendations,', 'work_orders'] });
    b += `<g filter="url(#sh)">${rect(620, 905, 290, 150, { fill: NEW_FILL, stroke: NEW, dash: '6 4', sw: 1.5 })}</g>`;
    ['python', 'fastapi', 'scikitlearn'].forEach((name, i) => { b += icon(name, 636 + i * 36, 919, 28); });
    b += badge(820, 921, 'BARU');
    b += text(636, 970, 'Model service (Python)', { size: 16, weight: 650 });
    [['T1', 'RUL baterai + optimasi batch'], ['T2', 'Penjadwalan WO berbasis risiko'], ['T3', 'Anomali kompresor'], ['T4', 'Getaran (FFT, ISO 10816)']]
      .forEach(([t, s], i) => { b += text(636, 992 + i * 17, t, { size: 12, weight: 700, color: NEW }) + text(660, 992 + i * 17, s, { size: 12.5, color: C.sub }); });
    b += card({ x: 960, y: 335, w: 180, h: 120, logos: ['whatsapp'], title: 'WAHA', lines: ['Kirim & terima WA'] });
    b += card({ x: 960, y: 640, w: 180, h: 110, logos: ['mail'], title: 'Mailpit', lines: ['Email uji lokal'] });
    // external
    b += card({ x: 1210, y: 160, w: 250, h: 160, logos: ['claude'], title: 'Claude (Anthropic API)', lines: ['Saran preskriptif + sitasi SOP', 'Baca foto service report (T0)', 'Penjelasan prediksi, draf WO'] });
    b += card({ x: 1210, y: 335, w: 250, h: 120, logos: ['whatsapp'], title: 'WhatsApp', lines: ['Notifikasi ke teknisi & grup', 'Input foto/temuan (T0)'] });
    b += card({ x: 1210, y: 500, w: 250, h: 110, logos: ['gmail'], title: 'Gmail SMTP', lines: ['Supervisor & UMRO Lead'] });
    b += `<g filter="url(#sh)">${rect(1210, 640, 250, 300, { fill: C.card })}</g>` + icon('shield', 1226, 656, 24, C.text);
    b += text(1260, 674, 'Prinsip tetap berlaku', { size: 15, weight: 700 });
    ['Teknisi mengonfirmasi setiap', 'angka yang dibaca dari foto.', '', 'Angka prediksi dan optimasi', 'berasal dari model, bukan', 'dari AI generatif.', '', 'Claude menjelaskan dan', 'menyusun draf WO.', '', 'Tidak ada write-back ke BMS', 'atau CMMS (otonomi L1/L2).']
      .forEach((s, i) => { b += text(1226, 706 + i * 18.5, s, { size: 13.5, color: C.sub }); });

    const D = C.blue; const AI = BRAND.claude; const N = C.green;
    b += arrow([[250, 230], [320, 230]], { color: D });
    b += arrow([[560, 268], [640, 268]], { color: D, both: true, label: '/api', lx: 600, ly: 256 });
    b += arrow([[250, 380], [640, 380]], { color: NEW, label: 'Upload Excel · foto · form', lx: 445, ly: 368 });
    b += arrow([[250, 522], [640, 522]], { color: D, label: 'POST /ews/ingest', lx: 445, ly: 510 });
    b += arrow([[250, 637], [640, 637]], { color: NEW, label: 'POST /ews/ingest (getaran)', lx: 445, ly: 625 });
    b += arrow([[250, 760], [640, 760]], { color: NEW, both: true, label: 'Ekspor WO · impor draf WO', lx: 445, ly: 748 });
    b += arrow([[765, 860], [765, 905]], { color: NEW, both: true, label: 'REST /predict, /optimize', lx: 780, ly: 887, anchor: 'start' });
    b += arrow([[620, 835], [440, 835], [440, 905]], { color: D, both: true, label: 'SQL', lx: 520, ly: 823 });
    b += arrow([[910, 285], [935, 285], [935, 230], [1210, 230]], { color: AI, both: true, label: 'HTTPS · Messages API', lx: 1075, ly: 218 });
    b += arrow([[910, 395], [960, 395]], { color: N, both: true });
    b += arrow([[1140, 395], [1210, 395]], { color: N, both: true });
    b += arrow([[910, 555], [1210, 555]], { color: N, label: 'Email · SMTP', lx: 1180, ly: 543, anchor: 'end' });
    b += arrow([[1050, 555], [1050, 640]], { color: N, dash: '5 5', label: 'uji lokal', lx: 1060, ly: 602, anchor: 'start' });
    const ly = 1110;
    b += arrow([[40, ly], [90, ly]], { color: D }) + text(100, ly + 5, 'Data dan API', { size: 13, color: C.sub });
    b += arrow([[230, ly], [280, ly]], { color: NEW }) + text(290, ly + 5, 'Aliran baru (T0-T4)', { size: 13, color: C.sub });
    b += arrow([[450, ly], [500, ly]], { color: AI }) + text(510, ly + 5, 'Analisis AI', { size: 13, color: C.sub });
    b += arrow([[620, ly], [670, ly]], { color: N }) + text(680, ly + 5, 'Notifikasi dan input WA', { size: 13, color: C.sub });
    b += text(W - 40, ly + 5, 'T0 data · T1 baterai · T2 jadwal WO · T3 kompresor · T4 getaran', { size: 13, color: C.sub, anchor: 'end' });
    fs.writeFileSync(path.join(outDir, 'arsitektur-pengembangan-v2.svg'), svg(W, H, b, [D, AI, N, NEW]));
  }

  // =================================================================================
  // SMART plan per stage
  {
    const W = 1500;
    const wrap = (s, max) => s.split(' ').reduce((lines, word) => {
      const last = lines[lines.length - 1];
      if (last && (last + ' ' + word).length <= max) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word);
      return lines;
    }, []);
    const cols = [
      { key: 'S', title: 'Specific', sub: 'Apa yang dibuat', x: 230, w: 270 },
      { key: 'M', title: 'Measurable', sub: 'Ukuran berhasil', x: 510, w: 270 },
      { key: 'A', title: 'Achievable', sub: 'Kenapa bisa dicapai', x: 790, w: 245 },
      { key: 'R', title: 'Relevant', sub: 'Masalah yang dijawab', x: 1045, w: 235 },
      { key: 'T', title: 'Time-bound', sub: 'Kapan', x: 1290, w: 170 },
    ];
    const rows = [
      { id: 'T0', name: 'Fondasi data', sub: 'Digitalisasi input', color: '#0d7480',
        S: 'Ganti ketik ulang Excel service report baterai dengan upload Excel dan foto report yang dibaca otomatis, divalidasi, lalu dikonfirmasi teknisi.',
        M: '100 % service report masuk ≤ 1 hari setelah ukur. ≥ 95 % salah ketik buatan tertangkap. Waktu input turun ≥ 50 %.',
        A: 'Memakai n8n, Claude, WAHA, dan dashboard yang sudah berjalan. Template Excel tetap sama. Tanpa alat baru.',
        R: 'Human error input manual (Pak Abdul, Pak Riki). Syarat data bersih untuk T1-T4.',
        T: 'Demo: 15 Des 2026. Pilot 1 UPS: Jan-Feb 2027.' },
      { id: 'T1', name: 'Baterai UPS', sub: 'RUL + batch (P1)', color: '#0a6cd6',
        S: 'Prediksi sisa umur setiap blok baterai satu UPS, dan rekomendasi batch penggantian dengan biaya terendah.',
        M: 'Galat prediksi ≤ ±30 hari (backtest). Peringatan ≥ 60 hari sebelum batas kritis. Hemat ≥ 30 % vs ganti per blok.',
        A: 'Data IR per kuartal sudah ada. Model regresi dan optimasi sederhana. Mulai dari 1 UPS.',
        R: 'Harapan NeutraDC: prediksi kapan sparepart diganti. Dasar estimasi biaya RKAP.',
        T: 'Prototipe: 15 Des 2026. Validasi data nyata: Mar 2027.' },
      { id: 'T2', name: 'Jadwal WO', sub: 'Berbasis risiko (P3)', color: '#8944c9',
        S: 'Usulan jadwal WO mingguan menurut skor risiko dan kapasitas teknisi, dikirim sebagai draf ke CMMS.',
        M: '0 WO terlambat. Delay berbobot risiko turun ≥ 25 %. ≥ 80 % usulan diterima Shift Leader.',
        A: 'Data WO dan jadwal diambil dari CMMS yang sudah ada. CMMS tidak diubah.',
        R: 'Teknisi < 10 orang per site. Manfaat: troubleshooting lebih cepat, MTTR turun.',
        T: 'Pilot 4 minggu setelah T0: Q2 2027.' },
      { id: 'T3', name: 'Kompresor CRAC', sub: 'Deteksi anomali', color: '#c93400',
        S: 'Skor anomali harian setiap unit CRAC di satu hall dari data arus dan tekanan kompresor.',
        M: '≥ 80 % kejadian terdeteksi sebelum alarm BMS. Alarm palsu ≤ 5 per minggu per hall. Lead time ≥ 30 menit.',
        A: 'Mulai 1 hall, bukan ±150 unit. Data ekspor BMS read-only. Isolation Forest.',
        R: 'Pendinginan adalah risiko downtime terbesar. Didukung paper #6 dan #8.',
        T: 'Shadow mode 3 bulan: Q3 2027.' },
      { id: 'T4', name: 'Getaran motor', sub: 'Kipas AHU/CRAC', color: '#6e6e73',
        S: 'Pantau getaran motor kipas yang kritis dan diagnosis kerusakan bearing.',
        M: 'Peringatan ≥ 14 hari sebelum zona D (ISO 10816-3). ≥ 1 kerusakan nyata tertangkap saat pilot.',
        A: 'Pilot 5 motor dengan sensor nirkabel. Perlu anggaran (investasi baru).',
        R: 'BMS tidak dapat mendeteksi getaran dan suara (temuan kunjungan).',
        T: 'Pilot 6 bulan setelah anggaran disetujui (usulan RKAP berikutnya).' },
    ];
    const lineH = 17.5;
    const rowHeights = rows.map((r) => Math.max(112, Math.max(...cols.map((c) => wrap(r[c.key], Math.floor(c.w / 7.1)).length)) * lineH + 34));
    const top = 190;
    const H = top + rowHeights.reduce((a, b2) => a + b2 + 12, 0) + 70;
    let b = header('Rencana pengembangan dengan kerangka SMART', 'Setiap tahap: Specific, Measurable, Achievable, Relevant, Time-bound. Angka target adalah usulan dan perlu disepakati dengan NeutraDC dan mentor.', W);
    cols.forEach((c) => {
      b += `<circle cx="${c.x + 14}" cy="142" r="14" fill="${C.text}"/>` + text(c.x + 14, 147.5, c.key, { size: 15, weight: 700, color: '#fff', anchor: 'middle' });
      b += text(c.x + 36, 140, c.title, { size: 15, weight: 700 }) + text(c.x + 36, 158, c.sub, { size: 12, color: C.sub });
    });
    let y = top;
    rows.forEach((r, i) => {
      const h = rowHeights[i];
      b += `<g filter="url(#sh)">${rect(30, y, W - 60, h, { r: 14 })}</g>`;
      b += `<rect x="30" y="${y}" width="6" height="${h}" rx="3" fill="${r.color}"/>`;
      b += `<rect x="52" y="${y + 18}" width="40" height="24" rx="12" fill="${r.color}"/>` + text(72, y + 35, r.id, { size: 13, weight: 700, color: '#fff', anchor: 'middle' });
      b += text(52, y + 66, r.name, { size: 16, weight: 700 }) + text(52, y + 86, r.sub, { size: 13, color: C.sub });
      cols.forEach((c) => {
        wrap(r[c.key], Math.floor(c.w / 7.1)).forEach((line, k) => {
          b += text(c.x, y + 28 + k * lineH, line, { size: 13, color: c.key === 'M' ? C.text : '#3a3a3c', weight: c.key === 'M' ? 500 : 400 });
        });
      });
      y += h + 12;
    });
    b += text(40, y + 22, 'KPI lintas tahap (deck mentoring): deteksi dini ≥ 80 %, alarm palsu ≤ 5 per minggu per hall, saran AI tepat ≥ 70 %, skor kegunaan ≥ 4/5, BCR ≥ 3.', { size: 13, color: C.sub });
    fs.writeFileSync(path.join(outDir, 'smart-pengembangan.svg'), svg(W, H, b));
  }
};
