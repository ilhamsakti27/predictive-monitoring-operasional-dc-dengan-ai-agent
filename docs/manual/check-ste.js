// Checks the ASD-STE100 length rules applied to the manual (Indonesian adaptation):
//   procedural sentence (ol.proc > li)      <= 20 words
//   descriptive sentence (p, li, messages)  <= 25 words
//   paragraph                               <= 6 sentences
// Usage: node docs/manual/check-ste.js docs/manual/manual-pengguna.html
const fs = require('fs');

const html = fs.readFileSync(process.argv[2] || `${__dirname}/manual-pengguna.html`, 'utf8')
  .replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/<svg[\s\S]*?<\/svg>/g, '')
  .replace(/<table[\s\S]*?<\/table>/g, '');            // table cells are fragments, not sentences

const text = (fragment) => fragment
  .replace(/<span class="t">[^<]*<\/span>/g, '')        // PERINGATAN / PERHATIAN / CATATAN label
  .replace(/<[^>]+>/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const sentences = (value) => value.split(/(?<=[.!?:;])\s+(?=[A-Z0-9"“(*▶])/).map((s) => s.trim()).filter(Boolean);
const words = (sentence) => sentence.split(' ').filter((token) => /[\p{L}\p{N}]/u.test(token)).length;

const blocks = [];
for (const [, body] of html.matchAll(/<ol class="proc">([\s\S]*?)<\/ol>/g)) {
  for (const [, item] of body.matchAll(/<li>([\s\S]*?)<\/li>/g)) blocks.push({ kind: 'prosedur', limit: 20, value: text(item) });
}
const descriptive = html.replace(/<ol class="proc">[\s\S]*?<\/ol>/g, '');
for (const [, tag, body] of descriptive.matchAll(/<(p|li)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)) blocks.push({ kind: tag === 'p' ? 'paragraf' : 'butir', limit: 25, value: text(body) });
for (const [, body] of descriptive.matchAll(/<div class="msg[^"]*">([\s\S]*?)<\/div>/g)) blocks.push({ kind: 'pesan', limit: 25, value: text(body) });

let sentenceCount = 0;
const problems = [];
for (const block of blocks) {
  const list = sentences(block.value);
  sentenceCount += list.length;
  if (block.kind === 'paragraf' && list.length > 6) problems.push(`[paragraf > 6 kalimat] ${block.value.slice(0, 90)}…`);
  for (const sentence of list) {
    const count = words(sentence);
    if (count > block.limit) problems.push(`[${block.kind} ${count}/${block.limit} kata] ${sentence}`);
  }
}
console.log(`${blocks.length} blok, ${sentenceCount} kalimat diperiksa, ${problems.length} pelanggaran`);
for (const problem of problems) console.log(problem);
process.exitCode = problems.length ? 1 : 0;
