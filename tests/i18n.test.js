// The Indonesian and English interface dictionaries must have the same keys and the same {placeholders},
// so switching the language never shows a raw key or drops a value. Run: node --test "tests/*.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const LOCALES_DIR = path.join(__dirname, '..', 'dashboard', 'src', 'locales');
const load = async (name) => (await import(pathToFileURL(path.join(LOCALES_DIR, `${name}.js`)).href)).default;

/** Flat map of dotted key -> text. */
function flatten(node, prefix = '', entries = {}) {
  for (const [key, value] of Object.entries(node)) {
    const dottedKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') flatten(value, dottedKey, entries);
    else entries[dottedKey] = value;
  }
  return entries;
}
const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

test('Indonesian and English dictionaries have the same keys', async () => {
  const [indonesian, english] = await Promise.all([load('id'), load('en')]).then((dictionaries) => dictionaries.map((dictionary) => flatten(dictionary)));
  assert.deepEqual(Object.keys(english).sort(), Object.keys(indonesian).sort());
});

test('every text uses the same placeholders in both languages', async () => {
  const [indonesian, english] = await Promise.all([load('id'), load('en')]).then((dictionaries) => dictionaries.map((dictionary) => flatten(dictionary)));
  const mismatched = Object.keys(indonesian).filter((key) => placeholders(indonesian[key]).join() !== placeholders(english[key]).join());
  assert.deepEqual(mismatched, []);
});

test('no English text is left empty, except the Indonesian-only content notes', async () => {
  const english = flatten(await load('en'));
  assert.deepEqual(Object.keys(english).filter((key) => english[key] === ''), []);
});
