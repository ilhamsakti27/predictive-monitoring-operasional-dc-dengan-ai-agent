// Icon-based architecture in the style of the ALP 18 presentation deck (white, red #E4252F, Poppins + Arial):
// the current system (branch main) and the AI agent version (branch feat/ai-agent), as deployed on one Google Cloud VM.
// Usage:
//   node docs/tools/figure-arsitektur-ikon.js --icons <node_modules dir with simple-icons and lucide-static>
//        [--out <dir, default docs/images>] [--fonts <dir with Poppins-*.ttf>] [--slides <dir> --logos <header logo png>]
// Writes arsitektur-ikon-<version>.svg to --out and prints the render pages as JSON: content-only diagrams
// (for docs/images and the PowerPoint picture) and, with --slides, full 16:9 slides with the deck header and footer.
// Icons: Simple Icons (CC0, brand marks of the products used) and Lucide (ISC). The SVG files are read as data.
const fs = require('fs');
const os = require('os');
const path = require('path');

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const OUT = arg('out', path.join(__dirname, '..', 'images'));
const ICONS = arg('icons');
const FONTS = arg('fonts');
const SLIDES = arg('slides');
const LOGOS = arg('logos');
if (!ICONS) throw new Error('--icons <node_modules dir> is required');
fs.mkdirSync(OUT, { recursive: true });

// ---------- deck tokens (measured from the deck PDF, 1 pt = 2 px here; canvas 1440 x 810)
const C = {
  text: '#1F1F24', body: '#62626C', faint: '#A3A3AB', line: '#E3E3E8', red: '#E4252F', pink: '#FBF2F3', pinkLine: '#F3C9CD',
  gray: '#F5F5F7', white: '#FFFFFF', maroon: '#8C1C26',
};
const HEAD = `Poppins, 'Segoe UI', Arial, sans-serif`;
const BODY = `Arial, Helvetica, sans-serif`;
const BRAND = { // hex per brand guidelines (Simple Icons data; Docker and n8n use their current brand colors)
  docker: '#1D63ED', n8n: '#EA4B71', postgresql: '#4169E1', nginx: '#009639', vuedotjs: '#4FC08D', cloudflare: '#F38020',
  whatsapp: '#25D366', gmail: '#EA4335', claude: '#D97757', googlecloud: '#4285F4',
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const brandPath = (slug) => fs.readFileSync(path.join(ICONS, 'simple-icons', 'icons', `${slug}.svg`), 'utf8').match(/ d="([^"]+)"/)[1];
const lucideInner = (name) => fs.readFileSync(path.join(ICONS, 'lucide-static', 'icons', `${name}.svg`), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();

function width(s, size, font = 'head') { // approximate advance width, checked visually after rendering
  let em = 0;
  for (const ch of String(s)) {
    if (' .,:;\'|!()[]ijlI'.includes(ch)) em += font === 'head' ? 0.27 : 0.26;
    else if ('ftr'.includes(ch)) em += 0.36;
    else if (/[A-Z]/.test(ch) || 'mw'.includes(ch)) em += font === 'head' ? 0.72 : 0.68;
    else if (/[0-9]/.test(ch)) em += 0.58;
    else em += font === 'head' ? 0.58 : 0.53;
  }
  return em * size * (font === 'head' ? 1.12 : 1);
}
function wrap(s, max, size, font = 'body') {
  const rows = []; let row = '';
  for (const w of s.split(' ')) { const n = row ? `${row} ${w}` : w; if (row && width(n, size, font) > max) { rows.push(row); row = w; } else row = n; }
  if (row) rows.push(row);
  return rows;
}

function build(version) {
  const agent = version === 'ai-agent';
  const b = [];
  const T = (x, y, s, { size = 15, weight = 400, fill = C.text, anchor = 'start', font = 'body', italic = false, spacing = 0 } = {}) =>
    b.push(`<text x="${x}" y="${y}" font-family="${font === 'head' ? HEAD : BODY}" font-size="${size}" font-weight="${weight}"${italic ? ' font-style="italic"' : ''}${spacing ? ` letter-spacing="${spacing}"` : ''} fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`);
  const P = (x, y, s, max, opts = {}, step = Math.round((opts.size || 15) * 1.3)) => {
    const rows = wrap(s, max, opts.size || 15, opts.font || 'body');
    rows.forEach((r, i) => T(x, y + i * step, r, opts));
    return y + rows.length * step;
  };
  const R = (x, y, w, h, { fill = C.white, stroke = C.line, rx = 12, sw = 1.5, dash = '' } = {}) =>
    b.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
  const brand = (slug, cx, cy, size, color = BRAND[slug]) =>
    b.push(`<path transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${size / 24})" d="${brandPath(slug)}" fill="${color}"/>`);
  const lucide = (name, cx, cy, size, stroke = C.white, sw = 2) =>
    b.push(`<g transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${size / 24})" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${lucideInner(name)}</g>`);
  const roleBadge = (cx, cy, r, icon, fill = C.red) => { b.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`); lucide(icon, cx, cy, r * 1.05); };
  const brandBadge = (cx, cy, r, slug) => { b.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.white}" stroke="${C.line}" stroke-width="1.5"/>`); brand(slug, cx, cy, r * 1.15); };
  const line = (pts, { stroke = C.faint, sw = 2, dash = '', head = false, tail = false, halo = false } = {}) => {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' ');
    if (halo) b.push(`<path d="${d}" fill="none" stroke="${C.white}" stroke-width="${sw + 6}" stroke-linecap="round"/>`);
    const id = stroke === C.red ? 'r' : 'g';
    b.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}${head ? ` marker-end="url(#a${id})"` : ''}${tail ? ` marker-start="url(#a${id})"` : ''}/>`);
  };
  const tag = (cx, y, s, { fill = C.white, color = C.body, size = 12.5, weight = 700 } = {}) => {
    const w = width(s, size, 'head') + 14;
    R(cx - w / 2, y - size - 3, w, size + 9, { fill, stroke: fill === C.white ? C.line : fill, rx: (size + 9) / 2, sw: 1 });
    T(cx, y + 1, s, { size, weight, fill: color, anchor: 'middle', font: 'head' });
  };
  const label = (x, y, s) => T(x, y, s, { size: 15, weight: 700, fill: C.red, font: 'head', spacing: 3.6 });

  // ---------- left: sources and users
  label(60, 166, 'SUMBER & PENGGUNA');
  const LEFT = [
    ['activity', 'BMS NeutraDC', 'ekspor CSV / JSON', 'Suhu & RH rak, baterai UPS, uji genset, tiap 10 menit'],
    ['hard-hat', 'Teknisi & Shift Leader', 'browser atau HP', 'Pantau, tanggapi alarm, jalankan EOP, nilai saran'],
    ['users', 'Tim Service Delivery', 'browser', 'Periksa dan kirim laporan bulanan pelanggan'],
  ];
  LEFT.forEach(([icon, title, sub, body], i) => {
    const x = 60, y = 186 + i * 175, w = 214, h = 156;
    R(x, y, w, h);
    roleBadge(x + 38, y + 40, 22, icon);
    P(x + 70, y + 36, title, w - 80, { size: 15, weight: 700, font: 'head' }, 18);
    T(x + 70, y + (width(title, 15, 'head') > w - 80 ? 76 : 58), sub, { size: 13, fill: C.body });
    P(x + 18, y + 104, body, w - 36, { size: 14 }, 19);
  });
  // collector bar, like the "Sources" bar of a cloud diagram
  line([[274, 264], [292, 264]]); line([[274, 439], [292, 439]]); line([[274, 614], [292, 614]]);
  b.push(`<line x1="292" y1="264" x2="292" y2="614" stroke="${C.faint}" stroke-width="3" stroke-linecap="round"/>`);
  line([[292, 340], [314, 340]], { stroke: C.red, head: true });

  // ---------- Cloudflare edge
  R(318, 270, 140, 140);
  brandBadge(388, 306, 24, 'cloudflare');
  T(388, 354, 'Cloudflare', { size: 15, weight: 700, font: 'head', anchor: 'middle' });
  T(388, 374, 'Tunnel HTTPS', { size: 13, fill: C.body, anchor: 'middle' });
  T(388, 392, 'tanpa port terbuka', { size: 13, fill: C.body, anchor: 'middle' });
  T(388, 436, 'INTERNET', { size: 11, weight: 700, fill: C.faint, font: 'head', anchor: 'middle' });

  // ---------- Google Cloud VM and Docker Compose
  R(478, 146, 672, 554, { fill: C.gray, stroke: C.gray, rx: 16 });
  brand('googlecloud', 503, 170, 28);
  T(528, 177, 'Google Cloud · Compute Engine', { size: 16, weight: 700, font: 'head' });
  T(528, 198, 'VM ews-neutradc-vm · e2-standard-2 (2 vCPU, 8 GB) · Jakarta, asia-southeast2 · Ubuntu 24.04', { size: 12.5, fill: C.body });
  R(494, 216, 640, 470, { fill: C.white, stroke: BRAND.docker, rx: 14, sw: 1.5, dash: '7 5' });
  brand('docker', 520, 241, 26);
  T(544, 248, 'Docker Compose', { size: 15, weight: 700, font: 'head' });
  T(544 + width('Docker Compose', 15, 'head') + 14, 248, 'semua layanan berjalan sebagai container', { size: 13, fill: C.body });

  const tile = (x, y, w, h, { title, sub, body, badge, hot = false }) => {
    R(x, y, w, h, hot ? { fill: C.pink, stroke: C.red, sw: 2 } : {});
    badge(x + 32, y + 36);
    T(x + 62, y + 33, title, { size: 15, weight: 700, font: 'head', fill: hot ? C.red : C.text });
    T(x + 62, y + 52, sub, { size: 12.5, fill: C.body });
    P(x + 16, y + 82, body, w - 30, { size: 13.5 }, 18);
  };
  const ROW1 = 272, H1 = 118;
  const dash = agent ? { x: 514, w: 160 } : { x: 514, w: 232 };
  const n8n = agent ? { x: 712, w: 176 } : { x: 794, w: 318 };
  tile(dash.x, ROW1, dash.w, H1, {
    title: 'Dashboard', sub: 'Vue 3 + nginx', body: agent ? 'Tiket, prediksi, Copilot' : 'Login, tiket, prediksi, standar, dokumen',
    badge: (cx, cy) => { brandBadge(cx, cy, 20, 'vuedotjs'); brandBadge(cx + 16, cy + 15, 10, 'nginx'); },
  });
  tile(n8n.x, ROW1, n8n.w, H1, {
    title: 'n8n', sub: agent ? 'otak sistem' : 'workflow · otak sistem',
    body: agent ? 'Mesin aturan SOP, prediksi, eskalasi' : 'Mesin aturan SOP, prediksi statistik, eskalasi, laporan bulanan',
    badge: (cx, cy) => brandBadge(cx, cy, 20, 'n8n'),
  });
  line([[dash.x + dash.w, 330], [n8n.x - 4, 330]], { stroke: C.red, head: true });
  tag((dash.x + dash.w + n8n.x) / 2, 318, '/api');
  line([[458, 340], [dash.x - 4, 340]], { stroke: C.red, head: true });
  let ag;
  if (agent) {
    ag = { x: 930, w: 182 };
    tile(ag.x, ROW1, ag.w, H1, {
      title: 'ews-agent', sub: 'Claude + 9 tools', body: 'Investigasi alarm, maks 8 langkah, hanya-baca',
      badge: (cx, cy) => roleBadge(cx, cy, 20, 'bot'), hot: true,
    });
    tag(ag.x + ag.w - 30, ROW1 + 2, 'BARU', { fill: C.red, color: C.white, size: 11 });
    line([[n8n.x + n8n.w + 4, 330], [ag.x - 4, 330]], { stroke: C.red, head: true, tail: true });
  }

  // row 2: services n8n calls on the internal Docker network
  const ROW2 = 470, W2 = 139, xs = [514, 667, 820, 973];
  const SERV = [
    { title: 'Basis SOP', sub: 'SOP, playbook, EOP', sub2: 'file JSON', badge: (cx, cy) => roleBadge(cx, cy, 22, 'book-open') },
    { title: 'Gotenberg', sub: 'HTML → PDF', sub2: 'laporan pelanggan', badge: (cx, cy) => roleBadge(cx, cy, 22, 'file-text') },
    { title: 'PostgreSQL', sub: 'sensor, alarm, tiket', sub2: agent ? 'RCA, jejak agent' : 'RCA, laporan', badge: (cx, cy) => brandBadge(cx, cy, 22, 'postgresql') },
    { title: 'WAHA', sub: 'WhatsApp API', sub2: '1 nomor pengirim', badge: (cx, cy) => roleBadge(cx, cy, 22, 'message-circle') },
  ];
  const n8nMid = n8n.x + n8n.w / 2;
  line([[n8nMid, ROW1 + H1], [n8nMid, 432]]);
  line([[xs[0] + W2 / 2, 432], [xs[3] + W2 / 2, 432]]);
  xs.forEach((x) => line([[x + W2 / 2, 432], [x + W2 / 2, ROW2 - 4]], { head: true }));
  b.push(`<circle cx="${n8nMid}" cy="432" r="4" fill="${C.faint}"/>`);
  T(514, 422, 'jaringan internal Docker', { size: 12, fill: C.faint, italic: true });
  SERV.forEach((s, i) => {
    const x = xs[i];
    R(x, ROW2, W2, 132);
    s.badge(x + W2 / 2, ROW2 + 38);
    T(x + W2 / 2, ROW2 + 84, s.title, { size: 15, weight: 700, font: 'head', anchor: 'middle' });
    T(x + W2 / 2, ROW2 + 104, s.sub, { size: 12.5, fill: C.body, anchor: 'middle' });
    T(x + W2 / 2, ROW2 + 121, s.sub2, { size: 12.5, fill: C.body, anchor: 'middle' });
  });
  if (agent) { // read-only access of the agent to the database views
    line([[946, ROW1 + H1], [946, ROW2 - 4]], { stroke: C.red, dash: '5 4', head: true, halo: true });
    T(952, 456, 'hanya-baca', { size: 12, fill: C.red, weight: 700, font: 'head' });
  }
  T(514, 638, 'Alat admin: Mailpit (menangkap email saat uji) · Adminer (melihat isi database)', { size: 12.5, fill: C.body });
  T(514, 658, 'Port internal tidak dibuka ke internet. Sistem hanya membaca data dan tidak mengirim perintah ke BMS.', { size: 12.5, fill: C.body });

  // ---------- right: external services
  label(1180, 166, 'LAYANAN LUAR');
  const ext = (y, h, slug, title, sub, body) => {
    R(1180, y, 200, h);
    brandBadge(1214, y + 36, 20, slug);
    T(1244, y + 33, title, { size: 15, weight: 700, font: 'head' });
    T(1244, y + 52, sub, { size: 12.5, fill: C.body });
    P(1196, y + 82, body, 172, { size: 13.5 }, 18);
  };
  ext(200, 120, 'claude', 'Claude API', 'Anthropic', agent ? 'Menyelidiki alarm lewat tools, lalu memberi saran' : 'Satu panggilan per alarm, saran JSON');
  ext(340, 120, 'gmail', 'Gmail SMTP', 'email', 'Alarm Kritis & Darurat, laporan PDF bulanan');
  ext(480, 120, 'whatsapp', 'WhatsApp', 'teknisi & grup', 'Notifikasi alarm Waspada ke atas');
  R(1180, 620, 200, 72, { fill: C.pink, stroke: C.pink, rx: 12 });
  P(1196, 646, 'AI hanya memberi saran. Severity dan eskalasi tetap dari SOP.', 172, { size: 13, weight: 700, fill: C.maroon, font: 'head' }, 18);

  if (agent) line([[ag.x + ag.w + 4, 300], [1176, 300]], { stroke: C.red, head: true, tail: true });
  else line([[n8n.x + n8n.w + 4, 300], [1176, 300]], { stroke: C.red, head: true, tail: true });
  tag(1146, 290, 'saran');
  if (agent) line([[n8n.x + n8n.w - 20, ROW1 + H1], [n8n.x + n8n.w - 20, 412], [1176, 412]], { stroke: C.red, head: true, halo: true });
  else line([[n8n.x + n8n.w + 4, 372], [1176, 372]], { stroke: C.red, head: true });
  tag(1146, agent ? 402 : 362, 'email');
  line([[xs[3] + W2 + 4, 536], [1176, 536]], { stroke: C.red, head: true });
  tag(1146, 526, 'pesan WA');

  return b.join('\n');
}

// ---------- deck header and footer (full slide only)
const SLIDE = {
  'saat-ini': {
    title: 'Arsitektur Sistem', subtitle: 'Seluruh EWS berjalan di satu VM Google Cloud, dibungkus dalam container Docker', section: 2,
    note: 'Prototipe berjalan di Google Cloud dengan data sintetis. Untuk pilot, stack Docker yang sama dapat dipindah ke VM di jaringan NeutraDC.',
  },
  'ai-agent': {
    title: 'Arsitektur Fase 2: AI Agent', subtitle: 'AI agent menyelidiki setiap alarm dengan tools hanya-baca sebelum memberi saran', section: 3,
    note: 'Kode AI agent selesai dan lulus 26 tes dengan Claude tiruan, tetapi belum aktif di server GCP. Bila agent gagal, n8n memakai satu panggilan Claude, lalu templat SOP.',
  },
};
const NAV = ['PENDAHULUAN', 'LATAR BELAKANG', 'SOLUSI', 'IMPLEMENTASI', 'PENUTUP'];
function chrome(version, logoHref) {
  const s = SLIDE[version];
  return [
    `<text x="59.4" y="69.8" font-family="${HEAD}" font-size="40" font-weight="700" fill="${C.text}">${esc(s.title)}</text>`,
    `<text x="59.4" y="98" font-family="${HEAD}" font-size="20" font-weight="700" fill="${C.red}">${esc(s.subtitle)}</text>`,
    logoHref ? `<image x="952" y="12" width="460" height="78" href="${logoHref}"/>` : '',
    `<text x="60" y="736" font-family="${BODY}" font-size="14" font-style="italic" fill="${C.body}">${esc(s.note)}</text>`,
    `<line x1="60" y1="764" x2="1380" y2="764" stroke="${C.line}" stroke-width="1"/>`,
    ...NAV.map((n, i) => `<text x="${59.4 + i * 205.2}" y="789.4" font-family="${HEAD}" font-size="12" font-weight="${i === s.section ? 700 : 400}" letter-spacing="2.6" fill="${i === s.section ? C.red : C.faint}">${esc(n)}</text>`),
  ].join('\n');
}

const fontCss = FONTS ? [['Regular', 400], ['SemiBold', 600], ['Bold', 700]].map(([n, w]) =>
  `@font-face{font-family:Poppins;font-weight:${w};src:url("file:///${path.resolve(FONTS, `Poppins-${n}.ttf`).replace(/\\/g, '/')}")}`).join('') : '';
const defs = `<defs>${[['r', C.red], ['g', C.faint]].map(([id, col]) =>
  `<marker id="a${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${col}"/></marker>`).join('')}</defs>`;
const page = (svg, file) => {
  fs.writeFileSync(file, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${fontCss}html,body{margin:0;padding:0;background:#fff}svg{display:block}</style></head><body>${svg}</body></html>`);
  return file;
};
const logoHref = LOGOS ? `data:image/png;base64,${fs.readFileSync(LOGOS).toString('base64')}` : '';
const jobs = [];
for (const version of ['saat-ini', 'ai-agent']) {
  const body = build(version);
  const name = `arsitektur-ikon-${version}`;
  // content-only: slide area x 50..1390, y 140..720 (placed at 25 pt, 70 pt on the slide)
  const content = `<svg xmlns="http://www.w3.org/2000/svg" width="1340" height="580" viewBox="50 140 1340 580">${defs}<rect x="50" y="140" width="1340" height="580" fill="#fff"/>${body}</svg>`;
  fs.writeFileSync(path.join(OUT, `${name}.svg`), content);
  jobs.push({ name, png: path.join(OUT, `${name}.png`), render: page(content, path.join(os.tmpdir(), `${name}-render.html`)), width: 1340, height: 580 });
  if (SLIDES) {
    fs.mkdirSync(SLIDES, { recursive: true });
    const slide = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="810" viewBox="0 0 1440 810">${defs}<rect width="1440" height="810" fill="#fff"/>${chrome(version, logoHref)}${body}</svg>`;
    const file = `Slide-Arsitektur-${version === 'ai-agent' ? 'AI-Agent' : 'Saat-Ini'}`;
    jobs.push({ name: file, png: path.join(SLIDES, `${file}.png`), render: page(slide, path.join(os.tmpdir(), `${file}-render.html`)), width: 1440, height: 810 });
  }
}
console.log(JSON.stringify(jobs));
