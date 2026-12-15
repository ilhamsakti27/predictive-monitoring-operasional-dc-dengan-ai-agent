// Drawing kit for slides in the ALP 18 deck theme (white, red #E4252F, Poppins + Arial), on a 1440 x 810 canvas
// (2 px per deck point). Used by figure-slide-solusi.js. Icons: Lucide (ISC) and Simple Icons (CC0), read as SVG data.
const fs = require('fs');
const os = require('os');
const path = require('path');

const C = {
  text: '#1F1F24', body: '#62626C', faint: '#A3A3AB', line: '#E3E3E8', red: '#E4252F', pink: '#FBF2F3', pinkLine: '#F3C9CD',
  gray: '#F5F5F7', white: '#FFFFFF', maroon: '#8C1C26', amber: '#8F7400', orange: '#D97706', slate: '#6E6E73',
};
const HEAD = `Poppins, 'Segoe UI', Arial, sans-serif`;
const BODY = `Arial, Helvetica, sans-serif`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function width(s, size, font = 'body') { // approximate advance width; every slide is checked visually after rendering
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
  for (const w of String(s).split(' ')) { const n = row ? `${row} ${w}` : w; if (row && width(n, size, font) > max) { rows.push(row); row = w; } else row = n; }
  if (row) rows.push(row);
  return rows;
}

function canvas(iconsDir) {
  const b = [];
  const lucideInner = (name) => fs.readFileSync(path.join(iconsDir, 'lucide-static', 'icons', `${name}.svg`), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();
  const k = {
    b,
    T: (x, y, s, { size = 16, weight = 400, fill = C.text, anchor = 'start', font = 'body', italic = false, spacing = 0 } = {}) =>
      b.push(`<text x="${x}" y="${y}" font-family="${font === 'head' ? HEAD : BODY}" font-size="${size}" font-weight="${weight}"${italic ? ' font-style="italic"' : ''}${spacing ? ` letter-spacing="${spacing}"` : ''} fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`),
    P(x, y, s, max, opts = {}, step = Math.round((opts.size || 16) * 1.25)) {
      const rows = wrap(s, max, opts.size || 16, opts.font || 'body');
      rows.forEach((r, i) => k.T(x, y + i * step, r, opts));
      return y + rows.length * step;
    },
    lines: (s, max, size = 16, font = 'body') => wrap(s, max, size, font).length,
    R: (x, y, w, h, { fill = C.white, stroke = C.line, rx = 12, sw = 1.5, dash = '' } = {}) =>
      b.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`),
    lucide: (name, cx, cy, size, stroke = C.white, sw = 2) =>
      b.push(`<g transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${size / 24})" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${lucideInner(name)}</g>`),
    badge(cx, cy, r, icon, fill = C.red) { b.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`); k.lucide(icon, cx, cy, r * 1.05); },
    num(cx, cy, r, n, fill = C.red, ring = false) {
      b.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${ring ? ` stroke="${C.white}" stroke-width="3"` : ''}/>`);
      k.T(cx, cy + r * 0.38, String(n), { size: r * 1.05, weight: 700, fill: C.white, anchor: 'middle', font: 'head' });
    },
    tri: (x, y, color = C.red) => b.push(`<path d="M${x} ${y - 6} L${x + 11} ${y} L${x} ${y + 6} Z" fill="${color}"/>`), // deck flow arrow
    label: (x, y, s, fill = C.red) => k.T(x, y, s, { size: 16, weight: 700, fill, font: 'head', spacing: 4.2 }),
    // screenshot crop: src px rect (sx, sy, sw, sh) of a PNG of size (iw, ih) drawn into (x, y, w, h) with a frame
    shot(file, iw, ih, [sx, sy, sw, sh], x, y, w, h) {
      const id = `c${b.length}`;
      const href = `file:///${path.resolve(file).replace(/\\/g, '/')}`;
      b.push(`<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/></clipPath>`);
      b.push(`<g clip-path="url(#${id})"><svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${sx} ${sy} ${sw} ${sh}" preserveAspectRatio="xMidYMin slice"><image href="${href}" width="${iw}" height="${ih}"/></svg></g>`);
      b.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="none" stroke="${C.line}" stroke-width="1.5"/>`);
    },
  };
  return k;
}

const NAV = ['PENDAHULUAN', 'LATAR BELAKANG', 'SOLUSI', 'IMPLEMENTASI', 'PENUTUP'];
function chrome({ title, subtitle, note, section }, logoHref) {
  return [
    `<text x="59.4" y="69.8" font-family="${HEAD}" font-size="40" font-weight="700" fill="${C.text}">${esc(title)}</text>`,
    `<text x="59.4" y="98" font-family="${HEAD}" font-size="20" font-weight="700" fill="${C.red}">${esc(subtitle)}</text>`,
    logoHref ? `<image x="952" y="12" width="460" height="78" href="${logoHref}"/>` : '',
    note ? `<text x="60" y="736" font-family="${BODY}" font-size="14" font-style="italic" fill="${C.body}">${esc(note)}</text>` : '',
    `<line x1="60" y1="764" x2="1380" y2="764" stroke="${C.line}" stroke-width="1"/>`,
    ...NAV.map((n, i) => `<text x="${59.4 + i * 205.2}" y="789.4" font-family="${HEAD}" font-size="12" font-weight="${i === section ? 700 : 400}" letter-spacing="2.6" fill="${i === section ? C.red : C.faint}">${esc(n)}</text>`),
  ].join('\n');
}

const fontCss = (fontsDir) => (fontsDir ? [['Regular', 400], ['SemiBold', 600], ['Bold', 700]].map(([n, w]) =>
  `@font-face{font-family:Poppins;font-weight:${w};src:url("file:///${path.resolve(fontsDir, `Poppins-${n}.ttf`).replace(/\\/g, '/')}")}`).join('') : '');
const DEFS = `<defs>${[['r', C.red], ['g', C.faint]].map(([id, col]) =>
  `<marker id="a${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${col}"/></marker>`).join('')}</defs>`;

/** Writes a render page (HTML) for an SVG and returns the job for render2.js. */
function job(name, svg, png, width, height, fontsDir) {
  const render = path.join(os.tmpdir(), `${name}-render.html`);
  fs.writeFileSync(render, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${fontCss(fontsDir)}html,body{margin:0;padding:0;background:#fff}svg{display:block}</style></head><body>${svg}</body></html>`);
  return { name, png, render, width, height };
}
// Content area of a slide (placed at 25 pt, 70 pt in PowerPoint) and the full slide.
const contentSvg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="1340" height="580" viewBox="50 140 1340 580">${DEFS}<rect x="50" y="140" width="1340" height="580" fill="#fff"/>${body}</svg>`;
const slideSvg = (body, meta, logoHref) => `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="810" viewBox="0 0 1440 810">${DEFS}<rect width="1440" height="810" fill="#fff"/>${chrome(meta, logoHref)}${body}</svg>`;

module.exports = { C, HEAD, BODY, esc, width, wrap, canvas, chrome, job, contentSvg, slideSvg };
