// UML activity diagrams (swimlanes) of the EWS: the current system (branch main) and the system with the AI agent
// (branch feat/ai-agent). Writes docs/images/activity-sistem-saat-ini.svg and docs/images/activity-sistem-ai-agent.svg,
// plus a render page per figure in the temp folder. Usage:
//   node docs/tools/figure-activity.js [output dir]   then render each printed render page to PNG at 2x (headless Chrome).
// Flow follows n8n/workflows/ews-pipeline.json (both branches), n8n/code/detect-anomalies.js (60-minute filter for BMS
// data, at most 5 findings per run), merge-ai-result.js, escalate-findings.js and agent/src (feat/ai-agent).
const fs = require('fs');
const os = require('os');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, '..', 'images');
fs.mkdirSync(out, { recursive: true });

const C = {
  text: '#1D1D1F', sub: '#6E6E73', faint: '#8E8E93', line: '#D2D2D7', card: '#FFFFFF', bg: '#FBFBFD', lane: '#F4F4F7',
  blue: '#0071E3', blueSoft: '#EEF5FF', blueLine: '#A9CBF3', ai: '#C8501E', aiSoft: '#FFF3EC', aiLine: '#F0B896',
  green: '#248A3D', greenSoft: '#EAF6ED', greenLine: '#9FD0AE', edge: '#48484A', purple: '#8944AB',
};
const FONT = `'Segoe UI', -apple-system, BlinkMacSystemFont, Inter, Roboto, Arial, sans-serif`;
const W = 1720, M = 60, IW = W - 2 * M;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const STYLE = {
  plain: { fill: C.card, stroke: '#B8B8BE' }, ai: { fill: C.aiSoft, stroke: C.aiLine }, agent: { fill: C.aiSoft, stroke: C.ai },
  notify: { fill: C.greenSoft, stroke: C.greenLine }, people: { fill: C.blueSoft, stroke: C.blueLine },
};

function diagram(spec) {
  const b = [];
  const text = (x, y, s, { size = 13.5, weight = 400, fill = C.text, anchor = 'start', halo = false } = {}) =>
    b.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${halo ? ' paint-order="stroke" stroke="#FFFFFF" stroke-width="5" stroke-linejoin="round"' : ''}>${esc(s)}</text>`);
  const LW = IW / spec.lanes.length;
  const cx = (lane) => M + LW * lane + LW / 2;
  const AW = spec.actionWidth || LW - 34;

  // ---------- header
  text(M, 76, spec.title, { size: 38, weight: 700 });
  text(M, 112, spec.subtitle, { size: 18, fill: C.sub });
  b.push(`<rect x="${M}" y="132" width="${IW}" height="40" rx="10" fill="${spec.bandSoft}"/>`);
  text(M + 18, 158, spec.band, { size: 16, weight: 600, fill: spec.bandColor });

  // ---------- lanes
  const LT = 200, LB = spec.laneBottom;
  spec.lanes.forEach((lane, i) => {
    const x = M + LW * i;
    b.push(`<rect x="${x}" y="${LT}" width="${LW}" height="${LB - LT}" fill="${lane.isNew ? '#FFF8F3' : i % 2 ? C.card : C.lane}" stroke="${C.line}"/>`);
    b.push(`<rect x="${x}" y="${LT}" width="${LW}" height="56" fill="${lane.isNew ? C.aiSoft : '#EBEBF0'}" stroke="${C.line}"/>`);
    b.push(`<circle cx="${x + 20}" cy="${LT + 22}" r="6" fill="${lane.color}"/>`);
    text(x + 34, LT + 27, lane.name, { size: 15.5, weight: 700 });
    text(x + 34, LT + 46, lane.sub, { size: 12.5, fill: C.sub });
    if (lane.isNew) {
      const px = x + LW - 46;
      b.push(`<rect x="${px - 24}" y="${LT + 13}" width="48" height="19" rx="9.5" fill="${C.ai}"/>`);
      text(px, LT + 27, 'BARU', { size: 11, weight: 700, fill: '#fff', anchor: 'middle' });
    }
  });

  // ---------- regions (drawn under nodes)
  for (const r of spec.regions || []) {
    b.push(`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="14" fill="${r.fill || 'none'}" stroke="${r.color}" stroke-width="1.6" stroke-dasharray="7 5"/>`);
    text(r.x + 14, r.y + 22, r.label, { size: 13.5, weight: 700, fill: r.color });
  }

  // ---------- nodes
  const nodes = {};
  for (const n of spec.nodes) {
    const x = n.x ?? cx(n.lane) + (n.dx || 0), y = n.y;
    let w = 0, h = 0;
    if (n.type === 'action') { w = n.w || AW; h = 24 + n.text.length * 18; }
    else if (n.type === 'decision') { w = n.w || 156; h = 70; }
    else if (n.type === 'merge') { w = 32; h = 32; }
    else if (n.type === 'fork') { w = n.w || 150; h = 8; }
    else if (['start', 'end', 'flowEnd'].includes(n.type)) { w = 26; h = 26; }
    else if (n.type === 'time') { w = 22; h = 28; }
    else if (n.type === 'note') { w = n.w || AW; h = 18 + n.text.length * 17; }
    nodes[n.id] = { ...n, x, y, w, h };
  }
  const anchor = (n, side, off = 0) => {
    if (side === 't') return [n.x + off, n.y - n.h / 2];
    if (side === 'b') return [n.x + off, n.y + n.h / 2];
    if (side === 'l') return [n.x - n.w / 2, n.y + off];
    return [n.x + n.w / 2, n.y + off];
  };

  // ---------- edges (under nodes so arrows end at shape borders)
  for (const e of spec.edges) {
    const f = nodes[e.from], t = nodes[e.to];
    const fs = e.fs || 'b', ts = e.ts || 't';
    const p0 = anchor(f, fs, e.fo || 0), p1 = anchor(t, ts, e.to_o || 0);
    let pts = [p0, ...(e.via || []), p1];
    if (!e.via) {
      const hor = (s) => s === 'l' || s === 'r';
      if (hor(fs) && !hor(ts)) pts = [p0, [p1[0], p0[1]], p1];
      else if (!hor(fs) && hor(ts)) pts = [p0, [p0[0], p1[1]], p1];
      else if (!hor(fs) && !hor(ts) && p0[0] !== p1[0]) { const my = e.my ?? (p0[1] + p1[1]) / 2; pts = [p0, [p0[0], my], [p1[0], my], p1]; }
      else if (hor(fs) && hor(ts) && p0[1] !== p1[1]) { const mx = e.mx ?? (p0[0] + p1[0]) / 2; pts = [p0, [mx, p0[1]], [mx, p1[1]], p1]; }
    }
    const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
    const color = e.color || C.edge;
    if (e.halo) b.push(`<path d="${d}" fill="none" stroke="#FFFFFF" stroke-width="8"/>`);
    b.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="1.8"${e.dash ? ` stroke-dasharray="${e.dash}"` : ''}${e.noHead ? '' : ` marker-end="url(#${color === C.edge ? 'ae' : color === C.ai ? 'ao' : 'ab'})"`}/>`);
    if (e.label) {
      const [lx, ly] = e.at || (fs === 'b' ? [p0[0] + 8, p0[1] + 17] : fs === 'r' ? [p0[0] + 6, p0[1] - 17] : fs === 'l' ? [p0[0] - 6, p0[1] - 17] : [p0[0] + 8, p0[1] - 8]);
      text(lx, ly, e.label, { size: 12.5, weight: 600, fill: e.labelColor || color, anchor: e.anchor || (fs === 'l' ? 'end' : 'start'), halo: true });
    }
  }

  // ---------- shapes
  for (const n of Object.values(nodes)) {
    const { x, y, w, h } = n;
    if (n.type === 'action') {
      const s = STYLE[n.style || 'plain'];
      b.push(`<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="11" fill="${s.fill}" stroke="${s.stroke}" stroke-width="${n.style === 'agent' ? 1.6 : 1.2}"/>`);
      n.text.forEach((line, i) => text(x, y - h / 2 + 30 + i * 18, line, { size: 13.5, anchor: 'middle', weight: n.bold && i === 0 ? 700 : 400 }));
    } else if (n.type === 'decision') {
      b.push(`<path d="M${x} ${y - h / 2} L${x + w / 2} ${y} L${x} ${y + h / 2} L${x - w / 2} ${y} Z" fill="#FFFFFF" stroke="#8E8E93" stroke-width="1.4"/>`);
      const ty = y + 5 - (n.text.length - 1) * 8;
      n.text.forEach((line, i) => text(x, ty + i * 16, line, { size: 12.5, weight: 600, anchor: 'middle' }));
    } else if (n.type === 'merge') {
      b.push(`<path d="M${x} ${y - 16} L${x + 16} ${y} L${x} ${y + 16} L${x - 16} ${y} Z" fill="#FFFFFF" stroke="#8E8E93" stroke-width="1.4"/>`);
    } else if (n.type === 'fork') {
      b.push(`<rect x="${x - w / 2}" y="${y - 4}" width="${w}" height="8" rx="3" fill="${C.text}"/>`);
    } else if (n.type === 'start') {
      b.push(`<circle cx="${x}" cy="${y}" r="11" fill="${C.text}"/>`);
    } else if (n.type === 'end') {
      b.push(`<circle cx="${x}" cy="${y}" r="13" fill="#fff" stroke="${C.text}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="7.5" fill="${C.text}"/>`);
    } else if (n.type === 'flowEnd') {
      b.push(`<circle cx="${x}" cy="${y}" r="12" fill="#fff" stroke="${C.text}" stroke-width="2"/><path d="M${x - 8} ${y - 8} L${x + 8} ${y + 8} M${x + 8} ${y - 8} L${x - 8} ${y + 8}" stroke="${C.text}" stroke-width="2"/>`);
    } else if (n.type === 'time') {
      b.push(`<path d="M${x - 11} ${y - 14} L${x + 11} ${y - 14} L${x - 11} ${y + 14} L${x + 11} ${y + 14} Z" fill="#fff" stroke="${C.text}" stroke-width="2" stroke-linejoin="round"/>`);
    } else if (n.type === 'note') {
      const x0 = x - w / 2, y0 = y - h / 2;
      b.push(`<path d="M${x0} ${y0} H${x0 + w - 14} L${x0 + w} ${y0 + 14} V${y0 + h} H${x0} Z" fill="#FFFBEA" stroke="#D8C27A"/>`);
      n.text.forEach((line, i) => text(x0 + 12, y0 + 22 + i * 17, line, { size: 12.5, fill: '#5E5223' }));
    }
    if (n.caption) text(x + (n.capDx || 0), y + (n.capDy ?? 30), n.caption, { size: 12.5, fill: C.sub, anchor: n.capAnchor || 'middle', halo: true });
  }

  // ---------- legend and footer
  const LY = LB + 40;
  text(M, LY, 'Simbol UML:', { size: 14, weight: 700, fill: C.sub });
  const sym = [['start', 'mulai'], ['end', 'selesai'], ['flowEnd', 'akhir satu alur'], ['decision', 'keputusan [kondisi]'], ['merge', 'penggabungan'], ['fork', 'jalur paralel'], ['time', 'kejadian waktu'], ['note', 'catatan']];
  let lx = M + 110;
  for (const [type, label] of sym) {
    const y = LY - 5;
    if (type === 'start') b.push(`<circle cx="${lx}" cy="${y}" r="8" fill="${C.text}"/>`);
    if (type === 'end') b.push(`<circle cx="${lx}" cy="${y}" r="9" fill="#fff" stroke="${C.text}" stroke-width="2"/><circle cx="${lx}" cy="${y}" r="5" fill="${C.text}"/>`);
    if (type === 'flowEnd') b.push(`<circle cx="${lx}" cy="${y}" r="9" fill="#fff" stroke="${C.text}" stroke-width="2"/><path d="M${lx - 6} ${y - 6} L${lx + 6} ${y + 6} M${lx + 6} ${y - 6} L${lx - 6} ${y + 6}" stroke="${C.text}" stroke-width="2"/>`);
    if (type === 'decision' || type === 'merge') b.push(`<path d="M${lx} ${y - 10} L${lx + 12} ${y} L${lx} ${y + 10} L${lx - 12} ${y} Z" fill="#fff" stroke="#8E8E93" stroke-width="1.4"/>`);
    if (type === 'fork') b.push(`<rect x="${lx - 14}" y="${y - 3}" width="28" height="6" rx="2" fill="${C.text}"/>`);
    if (type === 'time') b.push(`<path d="M${lx - 8} ${y - 10} L${lx + 8} ${y - 10} L${lx - 8} ${y + 10} L${lx + 8} ${y + 10} Z" fill="#fff" stroke="${C.text}" stroke-width="1.8"/>`);
    if (type === 'note') b.push(`<path d="M${lx - 12} ${y - 9} H${lx + 6} L${lx + 12} ${y - 3} V${y + 9} H${lx - 12} Z" fill="#FFFBEA" stroke="#D8C27A"/>`);
    text(lx + 20, LY, label, { size: 13.5, fill: C.sub });
    lx += 40 + label.length * 7.6;
  }
  b.push(`<line x1="${M}" y1="${LY + 22}" x2="${W - M}" y2="${LY + 22}" stroke="${C.line}"/>`);
  spec.footer.forEach((line, i) => text(M, LY + 50 + i * 24, line, { size: i === spec.footer.length - 1 ? 13 : 14.5, fill: i === spec.footer.length - 1 ? C.faint : C.sub }));
  const H = LY + 50 + spec.footer.length * 24 + 10;
  const defs = [['ae', C.edge], ['ao', C.ai], ['ab', C.blue]].map(([id, color]) =>
    `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${color}"/></marker>`).join('');
  return { H, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
<defs>${defs}</defs>
<rect width="${W}" height="${H}" fill="${C.bg}"/>
${b.join('\n')}
</svg>` };
}

// =====================================================================================================================
// 1. Current system (main): 5 lanes
const L5 = (i) => M + (IW / 5) * i + IW / 10;
const main = {
  title: 'Activity diagram: sistem EWS saat ini',
  subtitle: 'Versi main di server GCP. Satu run dari data masuk sampai RCA, ditambah eskalasi otomatis yang berjalan paralel setiap 5 menit.',
  band: 'Severity, batas waktu, dan eskalasi berasal dari mesin aturan dan matriks SOP. Claude hanya menyusun saran.',
  bandSoft: C.blueSoft, bandColor: C.blue,
  lanes: [
    { name: 'BMS / dashboard', sub: 'sumber data dan tampilan', color: C.blue },
    { name: 'n8n · mesin aturan', sub: 'tanpa AI', color: '#3A3A3C' },
    { name: 'Claude', sub: 'Anthropic API', color: C.ai },
    { name: 'WhatsApp & email', sub: 'WAHA dan SMTP', color: C.green },
    { name: 'Teknisi & tim shift', sub: 'L1–L5', color: C.blue },
  ],
  laneBottom: 2250,
  regions: [{ x: L5(1) - 150, y: 1792, w: L5(3) + 150 - (L5(1) - 150), h: 400, color: '#6E6E73', label: 'Paralel: eskalasi otomatis (jadwal n8n)' }],
  nodes: [
    { id: 's0', type: 'start', lane: 0, y: 300 },
    { id: 'a1', type: 'action', lane: 0, y: 370, text: ['Kirim data BMS tiap 10 menit,', 'atau klik Jalankan (simulasi)'] },
    { id: 'a2', type: 'action', lane: 1, y: 460, text: ['Normalisasi data, simpan run', '(data bukti alarm dikunci)'] },
    { id: 'a3', type: 'action', lane: 1, y: 550, text: ['Mesin aturan SOP menilai', '6 jam terakhir setiap sensor'] },
    { id: 'd1', type: 'decision', lane: 1, y: 645, text: ['Ada alarm?'] },
    { id: 'e1', type: 'end', lane: 1, dx: 130, y: 645, caption: 'run selesai', capDy: 32 },
    { id: 'd2', type: 'decision', lane: 1, y: 745, text: ['Sama dengan alarm', '< 60 menit lalu?'] },
    { id: 'x1', type: 'flowEnd', lane: 1, dx: 130, y: 745, caption: 'dilewati', capDy: 30 },
    { id: 'n1', type: 'note', lane: 0, y: 745, text: ['Aset dan severity sama.', 'Hanya untuk data BMS;', 'simulasi selalu diproses.'] },
    { id: 'a4', type: 'action', lane: 1, y: 845, text: ['Ambil maks. 5 alarm terberat;', 'lampirkan data aset dan prosedur'] },
    { id: 'a5', type: 'action', lane: 2, y: 935, style: 'ai', text: ['Susun saran dari kartu playbook:', 'JSON tetap, wajib sitasi SOP'] },
    { id: 'd3', type: 'decision', lane: 1, y: 1030, text: ['Saran valid?'] },
    { id: 'a6', type: 'action', lane: 1, y: 1120, text: ['Pakai templat kartu playbook'] },
    { id: 'm1', type: 'merge', lane: 1, y: 1195 },
    { id: 'a7', type: 'action', lane: 1, y: 1270, text: ['Matriks SOP: severity, batas', 'waktu, PIC, dan eskalasi'] },
    { id: 'a8', type: 'action', lane: 1, y: 1360, text: ['Simpan alarm, saran, bukti,', 'dan salinan data aset'] },
    { id: 'd4', type: 'decision', lane: 1, y: 1455, text: ['Severity', 'Pantau?'] },
    { id: 't0', type: 'action', lane: 4, y: 1455, style: 'people', text: ['Tinjau tren di dashboard', 'dalam 24 jam (tanpa pesan)'] },
    { id: 'f1', type: 'fork', lane: 1, y: 1545, w: 170 },
    { id: 'a10', type: 'action', lane: 3, y: 1545, style: 'notify', text: ['Kirim WhatsApp ke setiap tujuan', '(satu pesan, jeda 2 detik)'] },
    { id: 'd5', type: 'decision', lane: 1, y: 1635, text: ['Kritis atau', 'Darurat?'] },
    { id: 'x2', type: 'flowEnd', lane: 1, y: 1715, caption: 'tanpa email', capDx: 20, capDy: 5, capAnchor: 'start' },
    { id: 'a11', type: 'action', lane: 3, y: 1635, style: 'notify', text: ['Kirim email supervisor'] },
    { id: 't1', type: 'action', lane: 4, y: 1590, style: 'people', text: ['Terima notifikasi,', 'buka tiket di dashboard'] },
    { id: 't2', type: 'action', lane: 4, y: 1690, style: 'people', text: ['Tanggapi alarm', '(eskalasi berikutnya berhenti)'] },
    { id: 't3', type: 'action', lane: 4, y: 1790, style: 'people', text: ['Verifikasi di lapangan; jalankan', 'langkah SOP atau checklist EOP'] },
    { id: 't4', type: 'action', lane: 4, y: 1885, style: 'people', text: ['Nilai saran: Tepat atau Keliru'] },
    { id: 'd6', type: 'decision', lane: 4, y: 1975, text: ['Kritis, Darurat,', 'atau berulang?'] },
    { id: 'e2', type: 'end', lane: 4, dx: 130, y: 1975, caption: 'selesai', capDy: 32 },
    { id: 't5', type: 'action', lane: 4, y: 2075, style: 'people', text: ['Susun RCA: 5-Why, tindakan', 'korektif dan preventif'] },
    { id: 'e3', type: 'end', lane: 4, y: 2165 },
    // escalation (parallel)
    { id: 'tm', type: 'time', lane: 1, y: 1850, caption: 'tiap 5 menit', capDx: 22, capDy: 5, capAnchor: 'start' },
    { id: 'd7', type: 'decision', lane: 1, y: 1935, text: ['Belum ditanggapi', 'dan jatuh tempo?'] },
    { id: 'x3', type: 'flowEnd', lane: 1, dx: -130, y: 1935, caption: 'tunggu', capDy: 30 },
    { id: 'a12', type: 'action', lane: 1, y: 2030, text: ['Naikkan ke level berikutnya', '(L2–L5), catat di tiket'] },
    { id: 'd8', type: 'decision', lane: 1, y: 2125, text: ['ESCALATION_', 'NOTIFY = on?'] },
    { id: 'x4', type: 'flowEnd', lane: 1, dx: -130, y: 2125, caption: 'hanya dicatat', capDy: 30 },
    { id: 'a13', type: 'action', lane: 3, y: 2125, style: 'notify', text: ['Kirim pesan ke penerima', 'level itu (WA dan email)'] },
  ],
  edges: [
    { from: 's0', to: 'a1' },
    { from: 'a1', to: 'a2', fs: 'r', ts: 't', label: 'webhook ingest / simulate' },
    { from: 'a2', to: 'a3' },
    { from: 'a3', to: 'd1' },
    { from: 'd1', to: 'e1', fs: 'r', ts: 'l', label: '[tidak]' },
    { from: 'd1', to: 'd2', label: '[ya]' },
    { from: 'd2', to: 'x1', fs: 'r', ts: 'l', label: '[ya]' },
    { from: 'n1', to: 'd2', fs: 'r', ts: 'l', dash: '4 4', noHead: true },
    { from: 'd2', to: 'a4', label: '[tidak]' },
    { from: 'a4', to: 'a5', fs: 'r', ts: 't', label: 'setiap alarm' },
    { from: 'a5', to: 'd3', fs: 'b', ts: 't', my: 978 },
    { from: 'd3', to: 'a6', label: '[tidak / gagal]' },
    { from: 'd3', to: 'm1', fs: 'r', ts: 'r', via: [[L5(1) + 132, 1030], [L5(1) + 132, 1195]], label: '[ya]', at: [L5(1) + 86, 1017] },
    { from: 'a6', to: 'm1' },
    { from: 'm1', to: 'a7' },
    { from: 'a7', to: 'a8' },
    { from: 'a8', to: 'd4' },
    { from: 'd4', to: 't0', fs: 'r', ts: 'l', label: '[ya]' },
    { from: 'd4', to: 'f1', label: '[tidak: Waspada ke atas, Cek sensor]' },
    { from: 'f1', to: 'a10', fs: 'r', ts: 'l', fo: 0 },
    { from: 'f1', to: 'd5' },
    { from: 'd5', to: 'a11', fs: 'r', ts: 'l', label: '[ya]' },
    { from: 'd5', to: 'x2', label: '[tidak]' },
    { from: 'a10', to: 't1', fs: 'r', ts: 'l', mx: L5(4) - 160 },
    { from: 'a11', to: 't1', fs: 'r', ts: 'l', mx: L5(4) - 160 },
    { from: 't0', to: 't1' },
    { from: 't1', to: 't2' },
    { from: 't2', to: 't3' },
    { from: 't3', to: 't4' },
    { from: 't4', to: 'd6' },
    { from: 'd6', to: 'e2', fs: 'r', ts: 'l', label: '[tidak]' },
    { from: 'd6', to: 't5', label: '[ya]' },
    { from: 't5', to: 'e3' },
    { from: 'tm', to: 'd7' },
    { from: 'd7', to: 'x3', fs: 'l', ts: 'r', label: '[tidak]' },
    { from: 'd7', to: 'a12', label: '[ya]' },
    { from: 'a12', to: 'd8' },
    { from: 'd8', to: 'x4', fs: 'l', ts: 'r', label: '[tidak]' },
    { from: 'd8', to: 'a13', fs: 'r', ts: 'l', label: '[ya]' },
    { from: 't2', to: 'd7', fs: 'l', ts: 'r', dash: '6 4', color: C.blue, via: [[L5(2) + 40, 1690], [L5(2) + 40, 1935]],
      label: 'tanggapan menghentikan eskalasi', at: [L5(2) + 52, 1760], anchor: 'start', labelColor: C.blue },
  ],
  footer: [
    'Penilaian teknisi dan EOP yang dimulai juga dihitung sebagai tanggapan. Pantau tidak dieskalasi. Darurat mulai di L2 dan naik tiap 5 menit; Kritis tiap 15 menit; Waspada tiap 4 jam.',
    'Sumber: n8n/workflows/ews-pipeline.json (branch main), n8n/code/detect-anomalies.js, merge-ai-result.js, escalate-findings.js, n8n/knowledge/escalation.json.',
  ],
};

// =====================================================================================================================
// 2. System with the AI agent (feat/ai-agent): 6 lanes, the lane order keeps every n8n-Claude-agent edge short
const L6 = (i) => M + (IW / 6) * i + IW / 12;
const agentSpec = {
  title: 'Activity diagram: sistem EWS dengan AI agent',
  subtitle: 'Branch feat/ai-agent. Bagian baru: investigasi agent untuk setiap alarm (aktivitas 1) dan Ops Copilot (aktivitas 2).',
  band: 'Belum aktif di server GCP. Agent hanya membaca data dan tidak bisa mengubah severity; bila gagal, n8n memakai satu panggilan Claude, lalu templat.',
  bandSoft: C.aiSoft, bandColor: C.ai,
  actionWidth: 238,
  lanes: [
    { name: 'BMS / dashboard', sub: 'data, tampilan, nginx', color: C.blue },
    { name: 'n8n · aturan', sub: 'tanpa AI', color: '#3A3A3C' },
    { name: 'Claude', sub: 'Anthropic API', color: C.ai },
    { name: 'ews-agent', sub: 'tools hanya-baca', color: C.ai, isNew: true },
    { name: 'WhatsApp & email', sub: 'WAHA dan SMTP', color: C.green },
    { name: 'Teknisi', sub: 'tim shift L1–L5', color: C.blue },
  ],
  laneBottom: 3230,
  regions: [
    { x: L6(2) - 128, y: 1012, w: L6(3) + 128 - (L6(2) - 128), h: 254, color: C.ai, fill: 'rgba(255,243,236,0.55)', label: 'Loop tool use · maks. 8 langkah dan 150 detik' },
    { x: L6(1) - 128, y: 2232, w: L6(4) + 128 - (L6(1) - 128), h: 400, color: '#6E6E73', label: 'Paralel: eskalasi otomatis (jadwal n8n)' },
    { x: M + 10, y: 2690, w: IW - 20, h: 520, color: C.ai, label: 'Aktivitas 2 · Ops Copilot (BARU): tanya jawab tim shift' },
  ],
  nodes: [
    { id: 's0', type: 'start', lane: 0, y: 300 },
    { id: 'a1', type: 'action', lane: 0, y: 370, text: ['Kirim data BMS tiap 10 menit,', 'atau klik Jalankan (simulasi)'] },
    { id: 'a2', type: 'action', lane: 1, y: 460, text: ['Normalisasi data,', 'simpan run'] },
    { id: 'a3', type: 'action', lane: 1, y: 550, text: ['Mesin aturan menilai', '6 jam terakhir'] },
    { id: 'd1', type: 'decision', lane: 1, y: 645, w: 146, text: ['Ada alarm?'] },
    { id: 'e1', type: 'end', lane: 1, dx: 112, y: 645, caption: 'selesai', capDy: 32 },
    { id: 'd2', type: 'decision', lane: 1, y: 745, w: 146, text: ['Sama dengan', '< 60 menit?'] },
    { id: 'x1', type: 'flowEnd', lane: 1, dx: 112, y: 745, caption: 'dilewati', capDy: 30 },
    { id: 'n1', type: 'note', lane: 0, y: 745, text: ['Aset dan severity sama.', 'Hanya data BMS; simulasi', 'selalu diproses.'] },
    { id: 'a4', type: 'action', lane: 1, y: 845, text: ['Ambil maks. 5 alarm; lampirkan', 'data aset dan prosedur'] },
    { id: 'd9', type: 'decision', lane: 1, y: 950, w: 146, text: ['AGENT_ENABLED', '= on?'] },
    { id: 'g1', type: 'action', lane: 3, y: 950, style: 'agent', text: ['Terima /investigate: alarm', '+ daftar 9 tools hanya-baca'] },
    { id: 'c1', type: 'action', lane: 2, y: 1120, style: 'ai', text: ['Pilih tool berikutnya,', 'atau tulis kesimpulan'] },
    { id: 'g2', type: 'action', lane: 3, y: 1200, style: 'agent', text: ['Jalankan tool (SELECT agent.*),', 'catat langkah di jejak'] },
    { id: 'd10', type: 'decision', lane: 3, y: 1320, w: 150, text: ['Kesimpulan valid', 'dalam batas?'] },
    { id: 'b1', type: 'action', lane: 1, y: 1320, text: ['Siapkan satu panggilan', 'Claude (jalur cadangan)'] },
    { id: 'c2', type: 'action', lane: 2, y: 1410, style: 'ai', text: ['Susun saran dari kartu', 'playbook (satu panggilan)'] },
    { id: 'd3', type: 'decision', lane: 1, y: 1500, w: 146, text: ['Saran valid?'] },
    { id: 'a6', type: 'action', lane: 1, y: 1590, text: ['Pakai templat', 'kartu playbook'] },
    { id: 'm1', type: 'merge', lane: 1, y: 1675 },
    { id: 'a7', type: 'action', lane: 1, y: 1755, text: ['Matriks SOP: severity, batas', 'waktu, PIC, eskalasi'] },
    { id: 'a8', type: 'action', lane: 1, y: 1845, text: ['Simpan alarm, saran, bukti,', 'jejak investigasi agent'] },
    { id: 'd4', type: 'decision', lane: 1, y: 1940, w: 146, text: ['Severity', 'Pantau?'] },
    { id: 't0', type: 'action', lane: 5, y: 1940, style: 'people', text: ['Tinjau tren di dashboard', 'dalam 24 jam'] },
    { id: 'f1', type: 'fork', lane: 1, y: 2030, w: 160 },
    { id: 'a10', type: 'action', lane: 4, y: 2030, style: 'notify', text: ['Kirim WhatsApp + bagian', 'HASIL INVESTIGASI AGENT'] },
    { id: 'd5', type: 'decision', lane: 1, y: 2120, w: 146, text: ['Kritis atau', 'Darurat?'] },
    { id: 'x2', type: 'flowEnd', lane: 1, y: 2195, caption: 'tanpa email', capDx: 20, capDy: 5, capAnchor: 'start' },
    { id: 'a11', type: 'action', lane: 4, y: 2120, style: 'notify', text: ['Kirim email supervisor'] },
    { id: 't1', type: 'action', lane: 5, y: 2075, style: 'people', text: ['Terima notifikasi,', 'buka tiket'] },
    { id: 't2', type: 'action', lane: 5, y: 2175, style: 'people', text: ['Tanggapi alarm', '(eskalasi berhenti)'] },
    { id: 't3', type: 'action', lane: 5, y: 2275, style: 'people', text: ['Baca bukti investigasi;', 'verifikasi di lapangan'] },
    { id: 't4', type: 'action', lane: 5, y: 2370, style: 'people', text: ['Nilai saran:', 'Tepat atau Keliru'] },
    { id: 'd6', type: 'decision', lane: 5, y: 2465, w: 150, text: ['Kritis, Darurat,', 'atau berulang?'] },
    { id: 'e2', type: 'end', lane: 5, dx: 112, y: 2465, caption: 'selesai', capDy: 32 },
    { id: 't5', type: 'action', lane: 5, y: 2560, style: 'people', text: ['Susun RCA (5-Why,', 'korektif, preventif)'] },
    { id: 'e3', type: 'end', lane: 5, y: 2640 },
    { id: 'tm', type: 'time', lane: 1, y: 2292, caption: 'tiap 5 menit', capDx: 22, capDy: 5, capAnchor: 'start' },
    { id: 'd7', type: 'decision', lane: 1, y: 2377, w: 150, text: ['Belum ditanggapi', 'dan jatuh tempo?'] },
    { id: 'x3', type: 'flowEnd', lane: 1, dx: -112, y: 2377, caption: 'tunggu', capDy: 30 },
    { id: 'a12', type: 'action', lane: 1, y: 2472, text: ['Naikkan level (L2–L5),', 'catat di tiket'] },
    { id: 'd8', type: 'decision', lane: 1, y: 2567, w: 150, text: ['ESCALATION_', 'NOTIFY = on?'] },
    { id: 'x4', type: 'flowEnd', lane: 1, dx: -112, y: 2567, caption: 'dicatat', capDy: 30 },
    { id: 'a13', type: 'action', lane: 4, y: 2567, style: 'notify', text: ['Kirim pesan ke', 'penerima level itu'] },
    // activity 2: Ops Copilot
    { id: 'q0', type: 'start', lane: 5, y: 2760 },
    { id: 'q1', type: 'action', lane: 5, y: 2830, style: 'people', text: ['Tanya kondisi site', 'di menu Copilot'] },
    { id: 'q2', type: 'action', lane: 0, y: 2920, text: ['nginx meneruskan ke /api/', 'agent/copilot (maks. 10/menit)'] },
    { id: 'q3', type: 'action', lane: 3, y: 3010, style: 'agent', text: ['Loop tool hanya-baca', '(alarm, risiko, + 7 tools)'] },
    { id: 'q4', type: 'action', lane: 2, y: 3010, style: 'ai', text: ['Pilih tool, lalu tulis', 'jawaban dengan sumber'] },
    { id: 'q5', type: 'action', lane: 3, y: 3100, style: 'agent', text: ['Kirim jawaban + daftar', 'data yang diperiksa'] },
    { id: 'q6', type: 'action', lane: 5, y: 3100, style: 'people', text: ['Baca jawaban', 'dan sumbernya'] },
    { id: 'q7', type: 'end', lane: 5, y: 3180 },
  ],
  edges: [
    { from: 's0', to: 'a1' },
    { from: 'a1', to: 'a2', fs: 'r', ts: 't', label: 'webhook ingest / simulate' },
    { from: 'a2', to: 'a3' },
    { from: 'a3', to: 'd1' },
    { from: 'd1', to: 'e1', fs: 'r', ts: 'l', label: '[tidak]' },
    { from: 'd1', to: 'd2', label: '[ya]' },
    { from: 'd2', to: 'x1', fs: 'r', ts: 'l', label: '[ya]' },
    { from: 'n1', to: 'd2', fs: 'r', ts: 'l', dash: '4 4', noHead: true },
    { from: 'd2', to: 'a4', label: '[tidak]' },
    { from: 'a4', to: 'd9' },
    { from: 'd9', to: 'g1', fs: 'r', ts: 'l', label: '[ya]', color: C.ai },
    { from: 'g1', to: 'c1', fs: 'b', ts: 't', my: 1062, color: C.ai },
    { from: 'c1', to: 'g2', fs: 'r', ts: 't', to_o: -60, color: C.ai, label: '[minta tool]', at: [L6(2) + 124, 1110] },
    { from: 'g2', to: 'c1', fs: 'l', ts: 'b', to_o: 60, color: C.ai, label: 'hasil tool', at: [L6(2) + 70, 1222], anchor: 'start' },
    { from: 'g2', to: 'd10', color: C.ai, label: '[kesimpulan, atau batas habis]', at: [L6(3) - 8, 1254], anchor: 'end' },
    { from: 'd10', to: 'b1', fs: 'l', ts: 'r', label: '[tidak: timeout, batas, ditolak]', at: [L6(3) - 82, 1312], anchor: 'end' },
    { from: 'd9', to: 'b1', label: '[off]' },
    { from: 'b1', to: 'c2', fs: 'b', ts: 't', my: 1365 },
    { from: 'c2', to: 'd3', fs: 'l', ts: 't' },
    { from: 'd3', to: 'a6', label: '[tidak]' },
    { from: 'd3', to: 'm1', fs: 'r', ts: 'r', via: [[L6(1) + 112, 1500], [L6(1) + 112, 1675]], label: '[ya]', at: [L6(1) + 80, 1492] },
    { from: 'd10', to: 'm1', fs: 'b', ts: 'r', via: [[L6(3), 1675]], color: C.ai, label: '[ya]', at: [L6(3) + 8, 1376] },
    { from: 'a6', to: 'm1' },
    { from: 'm1', to: 'a7' },
    { from: 'a7', to: 'a8' },
    { from: 'a8', to: 'd4' },
    { from: 'd4', to: 't0', fs: 'r', ts: 'l', label: '[ya]' },
    { from: 'd4', to: 'f1', label: '[tidak]' },
    { from: 'f1', to: 'a10', fs: 'r', ts: 'l' },
    { from: 'f1', to: 'd5' },
    { from: 'd5', to: 'a11', fs: 'r', ts: 'l', label: '[ya]' },
    { from: 'd5', to: 'x2', label: '[tidak]' },
    { from: 'a10', to: 't1', fs: 'r', ts: 'l', mx: L6(5) - 132 },
    { from: 'a11', to: 't1', fs: 'r', ts: 'l', mx: L6(5) - 132 },
    { from: 't0', to: 't1' },
    { from: 't1', to: 't2' },
    { from: 't2', to: 't3' },
    { from: 't3', to: 't4' },
    { from: 't4', to: 'd6' },
    { from: 'd6', to: 'e2', fs: 'r', ts: 'l', label: '[tidak]' },
    { from: 'd6', to: 't5', label: '[ya]' },
    { from: 't5', to: 'e3' },
    { from: 'tm', to: 'd7' },
    { from: 'd7', to: 'x3', fs: 'l', ts: 'r', label: '[tidak]' },
    { from: 'd7', to: 'a12', label: '[ya]' },
    { from: 'a12', to: 'd8' },
    { from: 'd8', to: 'x4', fs: 'l', ts: 'r', label: '[tidak]' },
    { from: 'd8', to: 'a13', fs: 'r', ts: 'l', label: '[ya]' },
    { from: 't2', to: 'd7', fs: 'l', ts: 'r', dash: '6 4', color: C.blue, via: [[L6(2) + 20, 2175], [L6(2) + 20, 2377]],
      label: 'tanggapan menghentikan eskalasi', at: [L6(2) + 30, 2340], anchor: 'start', labelColor: C.blue },
    { from: 'q0', to: 'q1' },
    { from: 'q1', to: 'q2', fs: 'b', ts: 't', my: 2875 },
    { from: 'q2', to: 'q3', fs: 'b', ts: 't', my: 2965, color: C.ai },
    { from: 'q3', to: 'q4', fs: 'l', ts: 'r', fo: -8, to_o: -8, color: C.ai },
    { from: 'q4', to: 'q3', fs: 'r', ts: 'l', fo: 8, to_o: 8, color: C.ai },
    { from: 'q3', to: 'q5', color: C.ai },
    { from: 'q5', to: 'q6', fs: 'r', ts: 'l' },
    { from: 'q6', to: 'q7' },
  ],
  footer: [
    'Bila AGENT_DB_PASSWORD kosong, API key tidak ada, atau agent gagal, setiap alarm otomatis memakai satu panggilan Claude seperti versi main. Notifikasi tetap terkirim.',
    'Sumber: n8n/workflows/ews-pipeline.json dan agent/src/agent-loop.js, investigate.js, copilot.js (branch feat/ai-agent), n8n/code/escalate-findings.js.',
  ],
};

const result = [];
for (const [name, spec] of [['activity-sistem-saat-ini', main], ['activity-sistem-ai-agent', agentSpec]]) {
  const { svg, H } = diagram(spec);
  fs.writeFileSync(path.join(out, `${name}.svg`), svg);
  const render = path.join(os.tmpdir(), `${name}-render.html`);
  fs.writeFileSync(render, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:${C.bg}}svg{display:block}</style></head><body>${svg}</body></html>`);
  result.push({ name, render, width: W, height: H });
}
console.log(JSON.stringify(result));
