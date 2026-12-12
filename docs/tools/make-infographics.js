// Generates the README infographics (SVG) with service logos from Simple Icons.
// Usage: node make-infographics.js <logos dir> <output dir>
const fs = require('fs');
const path = require('path');
const [logoDir, outDir] = process.argv.slice(2);
fs.mkdirSync(path.join(outDir, 'logos'), { recursive: true });

// ---------- palette (Apple HIG system colours)
const C = {
  text: '#1D1D1F', sub: '#6E6E73', faint: '#AEAEB2', line: '#D2D2D7', card: '#FFFFFF', group: '#F5F5F7', bg: '#FBFBFD',
  blue: '#0071E3', green: '#248A3D', orange: '#C9511F', red: '#D70015', crit: '#FF3B30', warn: '#FF9500', watch: '#A37B00', check: '#5856D6',
};
const BRAND = {
  n8n: '#EA4B71', postgresql: '#4169E1', vuedotjs: '#4FC08D', nginx: '#009639', docker: '#2496ED', claude: '#D97757',
  whatsapp: '#25D366', gmail: '#EA4335', vite: '#646CFF', adminer: '#34567C', anthropic: '#191919',
  python: '#3776AB', fastapi: '#009688', scikitlearn: '#F7931E',
};
const logoPath = (name) => fs.readFileSync(path.join(logoDir, `${name}.svg`), 'utf8').match(/ d="([^"]+)"/)[1];
// Generic icons (24x24, stroke) for things without a brand logo.
const GENERIC = {
  browser: '<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="M2.5 8.5h19"/><circle cx="5.5" cy="6.25" r=".6"/><circle cx="7.5" cy="6.25" r=".6"/>',
  server: '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01M11 6.5h6M11 17.5h6"/>',
  mail: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="m3 6.5 9 6.5 9-6.5"/>',
  shield: '<path d="M12 2.5 4 5.5v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10v-6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  life: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="m5.6 5.6 3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6"/>',
  doc: '<path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z"/><path d="M14 2.5V8h5.5M8.5 13h7M8.5 17h7"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 6-7"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 15h18M9 4v16"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  sop: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  loop: '<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12A8 8 0 0 1 18.3 7.1"/><path d="M18.5 3v4.5H14M5.5 21v-4.5H10"/>',
  terminal: '<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="m6.5 9 3 3-3 3M12 15h5"/>',
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FONT = `-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, Roboto, 'Helvetica Neue', Arial, sans-serif`;
const MONO = `'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace`;

function icon(name, x, y, size, color) {
  const scale = size / 24;
  if (BRAND[name]) return `<path transform="translate(${x} ${y}) scale(${scale})" fill="${color || BRAND[name]}" d="${logoPath(name)}"/>`;
  return `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="${color || C.sub}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${GENERIC[name]}</g>`;
}
const text = (x, y, s, { size = 14, weight = 400, color = C.text, anchor = 'start', family = FONT, italic = false } = {}) =>
  `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}"${italic ? ' font-style="italic"' : ''}>${esc(s)}</text>`;
const rect = (x, y, w, h, { r = 14, fill = C.card, stroke = C.line, dash = '', sw = 1 } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const shadow = `<filter id="sh" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#000" flood-opacity=".07"/></filter>`;

function svg(w, h, body, markerColors = []) {
  const markers = markerColors.map((c) => {
    const id = c.replace('#', '');
    return `<marker id="a${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${c}"/></marker>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs>${shadow}${markers}</defs>
<rect width="${w}" height="${h}" fill="${C.bg}"/>
${body}
</svg>
`;
}
/** Orthogonal arrow through points; optional label at {x,y}. */
function arrow(points, { color = C.sub, both = false, dash = '', label, lx, ly, anchor = 'middle', width = 2 } = {}) {
  const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
  const id = color.replace('#', '');
  let out = `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''} marker-end="url(#a${id})"${both ? ` marker-start="url(#a${id})"` : ''}/>`;
  if (label) {
    const lines = [].concat(label);
    const wMax = Math.max(...lines.map((l) => l.length)) * 6.6 + 12;
    const bx = anchor === 'middle' ? lx - wMax / 2 : anchor === 'end' ? lx - wMax + 6 : lx - 6;
    out += `<rect x="${bx}" y="${ly - 13}" width="${wMax}" height="${lines.length * 15 + 5}" rx="5" fill="${C.bg}" opacity=".92"/>`;
    lines.forEach((l, i) => { out += text(lx, ly + i * 15, l, { size: 12, weight: 500, color, anchor }); });
  }
  return out;
}
/** Service card: logos in a row, a bold title, then grey lines. */
function card({ x, y, w, h, logos = [], title, lines = [], fill = C.card, stroke = C.line, titleSize = 16 }) {
  let out = `<g filter="url(#sh)">${rect(x, y, w, h, { fill, stroke })}</g>`;
  logos.forEach((name, i) => { out += icon(name, x + 16 + i * 36, y + 16, 28); });
  const ty = y + (logos.length ? 70 : 30);
  out += text(x + 16, ty, title, { size: titleSize, weight: 650 });
  lines.forEach((l, i) => { out += text(x + 16, ty + 20 + i * 18, l, { size: 13, color: C.sub }); });
  return out;
}
const header = (title, subtitle, w) => text(40, 52, title, { size: 26, weight: 700 }) + text(40, 80, subtitle, { size: 15, color: C.sub })
  + `<path d="M40 100H${w - 40}" stroke="${C.line}"/>`;

// =====================================================================================
// 1. Architecture
{
  const W = 1500;
  const H = 930;
  let b = header('Arsitektur sistem EWS NeutraDC', 'Semua service berjalan di satu host dengan Docker Compose. Panah menunjukkan arah data.', W);
  // groups
  b += text(140, 140, 'PENGGUNA & SUMBER DATA', { size: 12, weight: 700, color: C.sub, anchor: 'middle' });
  b += rect(290, 125, 870, 710, { r: 22, fill: C.group, stroke: C.faint, dash: '6 6' });
  b += icon('docker', 312, 141, 26) + text(348, 160, 'Docker Compose · satu host (laptop atau server)', { size: 14, weight: 650 });
  b += text(1335, 140, 'LAYANAN LUAR (INTERNET)', { size: 12, weight: 700, color: C.sub, anchor: 'middle' });

  // left
  b += card({ x: 40, y: 200, w: 200, h: 130, logos: ['browser'], title: 'Teknisi & supervisor', lines: ['Browser desktop / HP'] });
  b += card({ x: 40, y: 450, w: 200, h: 140, logos: ['server'], title: 'BMS NeutraDC', lines: ['Ekspor CSV / JSON', 'tiap 10 menit'] });
  // inside docker
  b += card({ x: 320, y: 200, w: 240, h: 140, logos: ['vuedotjs', 'vite', 'nginx'], title: 'Dashboard', lines: ['Vue 3 + nginx · port 8080', 'Denah, monitoring, SOP'] });
  b += `<g filter="url(#sh)">${rect(620, 190, 290, 450, { fill: C.card, stroke: BRAND.n8n, sw: 1.5 })}</g>`;
  b += icon('n8n', 636, 206, 28) + text(674, 226, 'n8n 2.50.6', { size: 16, weight: 650 }) + text(674, 244, 'Orkestrasi workflow · port 5678', { size: 12, color: C.sub });
  b += rect(640, 270, 250, 84, { r: 10, fill: '#FDF2F5', stroke: '#F5C2CF' });
  b += text(656, 296, 'ews-dashboard-api', { size: 14, weight: 650, family: MONO });
  b += text(656, 316, 'Kirim data ke dashboard', { size: 12.5, color: C.sub }) + text(656, 334, 'Simpan penilaian teknisi', { size: 12.5, color: C.sub });
  b += rect(640, 372, 250, 248, { r: 10, fill: '#FDF2F5', stroke: '#F5C2CF' });
  b += text(656, 398, 'ews-pipeline', { size: 14, weight: 650, family: MONO });
  ['1  Normalisasi data', '2  Simpan run', '3  Mesin aturan SOP', '4  Analisis Claude', '5  Matriks severity', '6  Simpan temuan', '7  Kirim notifikasi']
    .forEach((s, i) => { b += text(656, 424 + i * 26, s, { size: 13, color: C.text }); });
  b += card({ x: 640, y: 690, w: 250, h: 125, logos: ['postgresql'], title: 'PostgreSQL 17', lines: ['DB ews: runs, racks,', 'rack_readings, findings'] });
  b += card({ x: 320, y: 690, w: 240, h: 125, logos: ['adminer'], title: 'Adminer', lines: ['Lihat isi DB · port 8081'] });
  b += card({ x: 960, y: 380, w: 180, h: 125, logos: ['whatsapp'], title: 'WAHA', lines: ['WhatsApp API · 3000'] });
  b += card({ x: 960, y: 690, w: 180, h: 125, logos: ['mail'], title: 'Mailpit', lines: ['Email uji · port 8025'] });
  // right
  b += card({ x: 1210, y: 185, w: 250, h: 140, logos: ['claude'], title: 'Claude (Anthropic API)', lines: ['Saran preskriptif', 'JSON terstruktur + sitasi SOP'] });
  b += card({ x: 1210, y: 380, w: 250, h: 125, logos: ['whatsapp'], title: 'WhatsApp', lines: ['Teknisi on-shift atau grup'] });
  b += card({ x: 1210, y: 540, w: 250, h: 125, logos: ['gmail'], title: 'Gmail SMTP', lines: ['Inbox supervisor'] });

  const D = C.blue; const AI = BRAND.claude; const N = C.green;
  b += arrow([[240, 270], [320, 270]], { color: D, label: 'HTTP', lx: 280, ly: 258 });
  b += arrow([[560, 300], [640, 300]], { color: D, both: true, label: '/api', lx: 600, ly: 288 });
  b += arrow([[440, 340], [440, 410], [640, 410]], { color: D, label: 'Simulasi', lx: 540, ly: 398 });
  b += arrow([[240, 520], [640, 520]], { color: D, label: 'POST /ews/ingest', lx: 440, ly: 508 });
  b += arrow([[765, 640], [765, 690]], { color: D, both: true, label: 'SQL', lx: 790, ly: 669, anchor: 'start' });
  b += arrow([[560, 752], [640, 752]], { color: D, both: true });
  b += arrow([[890, 400], [930, 400], [930, 255], [1210, 255]], { color: AI, both: true, label: 'HTTPS · Messages API', lx: 1070, ly: 243 });
  b += arrow([[890, 442], [960, 442]], { color: N });
  b += arrow([[1140, 442], [1210, 442]], { color: N, label: 'WA', lx: 1175, ly: 430 });
  b += arrow([[890, 600], [1210, 600]], { color: N, label: 'Email · SMTP', lx: 1180, ly: 588, anchor: 'end' });
  b += arrow([[1050, 600], [1050, 690]], { color: N, dash: '5 5', label: 'uji lokal', lx: 1060, ly: 650, anchor: 'start' });
  // legend
  const ly = 885;
  b += arrow([[40, ly], [90, ly]], { color: D }) + text(100, ly + 5, 'Data dan API', { size: 13, color: C.sub });
  b += arrow([[230, ly], [280, ly]], { color: AI }) + text(290, ly + 5, 'Permintaan analisis AI', { size: 13, color: C.sub });
  b += arrow([[470, ly], [520, ly]], { color: N }) + text(530, ly + 5, 'Notifikasi', { size: 13, color: C.sub });
  b += arrow([[640, ly], [690, ly]], { color: N, dash: '5 5' }) + text(700, ly + 5, 'Alternatif saat pengujian', { size: 13, color: C.sub });
  b += text(W - 40, ly + 5, 'Sistem hanya membaca data. Tidak ada perintah ke BMS atau peralatan.', { size: 13, color: C.sub, anchor: 'end' });
  fs.writeFileSync(path.join(outDir, 'arsitektur.svg'), svg(W, H, b, [D, AI, N]));
}

// =====================================================================================
// 2. Background and solution
{
  const W = 1500;
  const H = 640;
  let b = header('Latar belakang dan solusi', 'Temuan kunjungan ke DC Serpong (23 November 2026) dan jawaban sistem EWS.', W);
  const facts = [['7,5 MW', 'Beban IT'], ['8', 'Data hall'], ['14', 'Sistem UPS'], ['136', 'Rak dipantau (data dummy)']];
  facts.forEach(([v, l], i) => {
    const x = 40 + i * 360;
    b += `<g filter="url(#sh)">${rect(x, 125, 340, 92)}</g>` + text(x + 22, 175, v, { size: 34, weight: 700 }) + text(x + 22, 200, l, { size: 14, color: C.sub });
  });
  const problems = [
    ['Alarm terlambat', 'Alarm BMS muncul setelah nilai melewati ambang.'],
    ['Data manual', 'Data maintenance baterai dicatat manual di Excel.'],
    ['Sensor bisa salah', 'Alarm palsu membuat teknisi lelah dan lambat.'],
    ['SOP tersebar', 'Teknisi mencari prosedur dan biaya secara manual.'],
  ];
  const solutions = [
    ['Peringatan dini', 'Mesin aturan membaca tren sebelum ambang kritis.'],
    ['Data otomatis', 'Data BMS dan service report masuk lewat webhook.'],
    ['Cek kualitas data', 'Aturan memisahkan sensor rusak dari alarm nyata.'],
    ['Saran siap pakai', 'Claude memberi langkah, rujukan SOP, dan biaya.'],
  ];
  const col = (x, title, color, iconName, items) => {
    let o = `<g filter="url(#sh)">${rect(x, 245, 640, 360)}</g>`;
    o += `<rect x="${x}" y="245" width="640" height="6" rx="3" fill="${color}"/>`;
    o += icon(iconName, x + 24, 270, 24, color) + text(x + 58, 290, title, { size: 19, weight: 700, color });
    items.forEach(([t, d], i) => {
      const y = 330 + i * 70;
      o += `<circle cx="${x + 38}" cy="${y + 8}" r="14" fill="${color}" opacity=".12"/>` + text(x + 38, y + 13, String(i + 1), { size: 14, weight: 700, color, anchor: 'middle' });
      o += text(x + 66, y + 6, t, { size: 16, weight: 650 }) + text(x + 66, y + 28, d, { size: 14.5, color: C.sub });
    });
    return o;
  };
  b += col(40, 'Masalah sekarang', C.red, 'alert', problems);
  b += col(820, 'Solusi EWS', C.green, 'shield', solutions);
  for (let i = 0; i < 4; i += 1) b += arrow([[700, 338 + i * 70], [800, 338 + i * 70]], { color: C.faint, width: 2 });
  fs.writeFileSync(path.join(outDir, 'latar-belakang-solusi.svg'), svg(W, H, b, [C.faint]));
}

// =====================================================================================
// 3. Workflow steps (snake)
{
  const W = 1500;
  const H = 560;
  let b = header('Alur kerja satu run', 'Dari data masuk sampai penilaian teknisi. Langkah 1 sampai 3 tidak memakai AI.', W);
  const steps = [
    ['Terima data', ['Webhook ingest (BMS)', 'atau simulasi dashboard'], ['n8n']],
    ['Simpan run', ['Semua pembacaan masuk', 'ke database'], ['postgresql']],
    ['Deteksi anomali', ['Rule library SOP UMRO v2', 'tanpa AI, dapat diaudit'], ['chart']],
    ['Analisis AI', ['Claude ikuti kartu playbook', 'gagal: templat SOP'], ['claude']],
    ['Matriks severity', ['Batas waktu dan eskalasi', 'dari SOP, bukan dari AI'], ['sop']],
    ['Simpan temuan', ['Saran, bukti sensor,', 'batas waktu tindakan'], ['postgresql']],
    ['Kirim notifikasi', ['WhatsApp: Waspada ke atas', 'Email: Kritis dan Darurat'], ['whatsapp', 'gmail']],
    ['Penilaian teknisi', ['Tepat / Keliru di dashboard', 'untuk kalibrasi ambang'], ['person']],
  ];
  const w = 318; const h = 165; const gap = 42;
  const pos = (i) => (i < 4 ? [40 + i * (w + gap), 130] : [40 + (7 - i) * (w + gap), 350]);
  steps.forEach(([title, lines, logos], i) => {
    const [x, y] = pos(i);
    const ai = i === 3;
    b += `<g filter="url(#sh)">${rect(x, y, w, h, { stroke: ai ? BRAND.claude : C.line, sw: ai ? 1.5 : 1 })}</g>`;
    b += `<circle cx="${x + 34}" cy="${y + 34}" r="17" fill="${ai ? BRAND.claude : C.text}"/>` + text(x + 34, y + 40, String(i + 1), { size: 15, weight: 700, color: '#fff', anchor: 'middle' });
    logos.forEach((l, k) => { b += icon(l, x + w - 46 - k * 36, y + 18, 28); });
    b += text(x + 22, y + 88, title, { size: 18, weight: 700 });
    lines.forEach((l, k) => { b += text(x + 22, y + 114 + k * 20, l, { size: 14, color: C.sub }); });
  });
  for (let i = 0; i < 3; i += 1) { const [x, y] = pos(i); b += arrow([[x + w + 4, y + h / 2], [x + w + gap - 4, y + h / 2]], { color: C.blue }); }
  { const [x, y] = pos(3); b += arrow([[x + w / 2, y + h + 4], [x + w / 2, 346]], { color: C.blue }); }
  for (let i = 4; i < 7; i += 1) { const [x, y] = pos(i); b += arrow([[x - 4, y + h / 2], [x - gap + 4, y + h / 2]], { color: C.blue }); }
  b += text(40, 545, 'Notifikasi untuk aset dan severity yang sama tidak diulang dalam 60 menit.', { size: 13, color: C.sub });
  fs.writeFileSync(path.join(outDir, 'alur-kerja.svg'), svg(W, H, b, [C.blue]));
}

// =====================================================================================
// 4. Severity matrix and notification routing
{
  const W = 1500;
  const H = 560;
  let b = header('Matriks severity dan notifikasi', 'Sumber: SOP UMRO v2 bagian 3 + arahan mentor 7 Des (pre-alarm, severity berdasarkan dampak). Batas waktu = terdeteksi + waktu respons.', W);
  const cols = [[40, 'SEVERITY'], [250, 'CONTOH PEMICU'], [680, 'WAKTU RESPONS'], [870, 'ESKALASI'], [1200, 'DASHBOARD'], [1300, 'WHATSAPP'], [1410, 'EMAIL']];
  cols.forEach(([x, l]) => { b += text(x + (x >= 1200 ? 30 : 0), 140, l, { size: 12, weight: 700, color: C.sub, anchor: x >= 1200 ? 'middle' : 'start' }); });
  const rows = [
    ['DARURAT', C.red, 'Inlet > 32 °C, loss of cooling, baterai > 35 °C', '< 5 menit', 'UMRO Lead, vendor, pelanggan', [1, 1, 1]],
    ['KRITIS', C.crit, 'Alarm inlet ≥ 27 °C, alarm baterai (IR +50 %, > 28 °C)', '< 15 menit', 'Shift Leader, lalu UMRO Lead', [1, 1, 1]],
    ['WASPADA', C.warn, 'Pre-alarm inlet ≥ 26,5 °C, RH ≥ 60 %, IR +25 %', '< 4 jam', 'Shift Leader', [1, 1, 0]],
    ['PANTAU', C.watch, 'Pre-alarm RH ≥ 58 %, suhu ≥ 26 °C 2 jam, ≤ 17,5 °C', '< 24 jam', 'Teknisi shift (review tren)', [1, 0, 0]],
    ['CEK SENSOR', C.check, 'Flatline > 30 menit, nilai di luar rentang fisik', '< 4 jam', 'ITAS atau vendor BMS', [1, 1, 0]],
  ];
  rows.forEach(([sev, color, trig, time, esc2, ch], i) => {
    const y = 160 + i * 72;
    b += `<g filter="url(#sh)">${rect(30, y, W - 60, 60, { r: 12 })}</g>`;
    b += `<rect x="40" y="${y + 15}" width="150" height="30" rx="15" fill="${color}"/>` + text(115, y + 35, sev, { size: 13.5, weight: 700, color: '#fff', anchor: 'middle' });
    b += text(250, y + 36, trig, { size: 14.5 }) + text(680, y + 36, time, { size: 16, weight: 700, color }) + text(870, y + 36, esc2, { size: 14.5 });
    ch.forEach((on, k) => {
      const cx = [1230, 1330, 1440][k];
      b += on
        ? `<circle cx="${cx}" cy="${y + 30}" r="12" fill="${C.green}"/><path d="m${cx - 5} ${y + 30} 3.5 3.5 6.5-7" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<path d="M${cx - 7} ${y + 30}h14" stroke="${C.faint}" stroke-width="2.2" stroke-linecap="round"/>`;
    });
  });
  b += text(40, 540, 'Severity, batas waktu, dan eskalasi berasal dari matriks SOP. Claude tidak dapat mengubah nilai ini.', { size: 13, color: C.sub });
  fs.writeFileSync(path.join(outDir, 'matriks-severity.svg'), svg(W, H, b));
}

// =====================================================================================
// 5. Advantages and benefits
{
  const W = 1500;
  const H = 700;
  let b = header('Keunggulan dan manfaat', 'Apa yang membedakan sistem ini, dan siapa yang mendapat manfaat.', W);
  const adv = [
    ['bolt', C.orange, 'Peringatan dini', 'Sistem membaca tren sebelum', 'alarm BMS melewati ambang.'],
    ['doc', C.blue, 'Saran siap pakai', 'Langkah, keputusan, dan biaya', 'dengan rujukan dokumen SOP.'],
    ['life', C.green, 'Tetap jalan tanpa AI', 'Bila Claude gagal, sistem memakai', 'templat kartu playbook.'],
    ['shield', C.text, 'Aman (read-only)', 'Sistem tidak mengirim perintah', 'ke BMS atau peralatan.'],
    ['sop', C.check, 'Sesuai SOP UMRO v2', 'Ambang, severity, dan eskalasi', 'mengikuti dokumen SOP.'],
    ['loop', BRAND.n8n, 'Belajar dari teknisi', 'Penilaian Tepat / Keliru', 'membantu kalibrasi ambang.'],
  ];
  adv.forEach(([ic, color, t, l1, l2], i) => {
    const x = 40 + (i % 3) * 480; const y = 125 + Math.floor(i / 3) * 150;
    b += `<g filter="url(#sh)">${rect(x, y, 460, 130)}</g>`;
    b += `<rect x="${x + 22}" y="${y + 24}" width="48" height="48" rx="12" fill="${color}" opacity=".12"/>` + icon(ic, x + 34, y + 36, 24, color);
    b += text(x + 90, y + 46, t, { size: 18, weight: 700 }) + text(x + 90, y + 74, l1, { size: 14.5, color: C.sub }) + text(x + 90, y + 96, l2, { size: 14.5, color: C.sub });
  });
  b += text(40, 455, 'MANFAAT PER PERAN', { size: 12, weight: 700, color: C.sub });
  const ben = [
    ['person', 'Teknisi on-shift', ['Tahu masalah, lokasi rak, dan', 'langkah pertama dalam satu pesan.']],
    ['alert', 'Shift Leader dan supervisor', ['Dapat eskalasi tepat waktu lewat', 'WhatsApp dan email.']],
    ['chart', 'Manajemen UMRO', ['Risiko dan estimasi biaya terlihat', 'sebelum gangguan terjadi.']],
  ];
  ben.forEach(([ic, t, ls], i) => {
    const x = 40 + i * 480;
    b += `<g filter="url(#sh)">${rect(x, 470, 460, 130)}</g>` + icon(ic, x + 24, 494, 26, C.text);
    b += text(x + 62, 514, t, { size: 17, weight: 700 });
    ls.forEach((l, k) => { b += text(x + 24, 552 + k * 22, l, { size: 14.5, color: C.sub }); });
  });
  b += text(40, 660, 'Target KPI MVP: deteksi dini 80 % atau lebih, alarm palsu 5 atau kurang per minggu per hall, saran AI tepat 70 % atau lebih.', { size: 13, color: C.sub });
  fs.writeFileSync(path.join(outDir, 'keunggulan-manfaat.svg'), svg(W, H, b));
}

// =====================================================================================
// 6. How to run and simulate
{
  const W = 1500;
  const H = 640;
  let b = header('Cara menjalankan dan simulasi', 'Prasyarat: Docker Desktop. Waktu setup awal sekitar 10 menit.', W);
  const block = (x, title, color, steps) => {
    let o = `<g filter="url(#sh)">${rect(x, 125, 690, 470)}</g><rect x="${x}" y="125" width="690" height="6" rx="3" fill="${color}"/>`;
    o += text(x + 24, 168, title, { size: 19, weight: 700, color });
    steps.forEach(([t, code], i) => {
      const y = 200 + i * 78;
      o += `<circle cx="${x + 40}" cy="${y + 16}" r="16" fill="${color}"/>` + text(x + 40, y + 21, String(i + 1), { size: 14, weight: 700, color: '#fff', anchor: 'middle' });
      o += text(x + 70, y + 14, t, { size: 15.5, weight: 600 });
      if (code) o += `<rect x="${x + 70}" y="${y + 26}" width="${code.length * 8.4 + 20}" height="26" rx="6" fill="#F2F2F7"/>` + text(x + 80, y + 44, code, { size: 13.5, family: MONO, color: C.text });
    });
    return o;
  };
  b += block(40, 'A. Instalasi (satu kali)', C.blue, [
    ['Salin file konfigurasi.', 'cp .env.example .env'],
    ['Isi kunci di .env (Postgres, n8n, WAHA, Anthropic).', 'ANTHROPIC_API_KEY=...'],
    ['Jalankan semua service.', 'docker compose up -d --build'],
    ['Buat akun owner n8n.', 'http://localhost:5678'],
    ['Scan QR WhatsApp di WAHA (opsional).', 'http://localhost:3000/dashboard'],
  ]);
  b += block(770, 'B. Simulasi', C.green, [
    ['Buka halaman Monitoring.', 'http://localhost:8080/monitoring'],
    ['Pilih skenario per subsistem.', 'Normal · Waspada · Kritis'],
    ['Klik Jalankan. Tunggu hasil run.', null],
    ['Periksa alarm, WhatsApp, dan email.', 'http://localhost:8025'],
    ['Buka alarm. Nilai saran Tepat atau Keliru.', null],
  ]);
  b += text(40, 625, '4 subsistem x 3 kondisi = 81 kombinasi skenario. Aset yang rusak dipilih acak dari 136 rak.', { size: 13, color: C.sub });
  fs.writeFileSync(path.join(outDir, 'cara-menjalankan.svg'), svg(W, H, b));
}

// 7-8. Development roadmap: target architecture (T0-T4) and SMART plan
require('./figure-roadmap.js')({ fs, path, outDir, C, BRAND, MONO, icon, text, rect, card, arrow, header, svg });

// ---------- coloured logos for the technology table
for (const name of ['n8n', 'postgresql', 'vuedotjs', 'vite', 'nginx', 'docker', 'claude', 'whatsapp', 'gmail', 'adminer']) {
  fs.writeFileSync(path.join(outDir, 'logos', `${name}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="${BRAND[name]}" d="${logoPath(name)}"/></svg>\n`);
}
fs.writeFileSync(path.join(outDir, 'logos', 'mailpit.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#6E6E73" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${GENERIC.mail}</svg>\n`);
console.log('infographics written');
