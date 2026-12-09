import { ref, watch } from 'vue';
import id from './locales/id.js';
import en from './locales/en.js';

// Interface language for the whole dashboard (Indonesian default, English for external readers).
// One shared ref, persisted per browser; `?lang=en` in a link also sets it (see router.js).
// Only interface text is translated: data written by the system (Claude recommendations, rule texts,
// SOP documents) stays in Indonesian, the language the technicians work in.
export const LOCALES = [
  { value: 'id', label: 'ID', name: 'Bahasa Indonesia', intl: 'id-ID' },
  { value: 'en', label: 'EN', name: 'English', intl: 'en-US' },
];
const MESSAGES = { id, en };
const STORAGE_KEY = 'ews-locale';
export const isSupportedLocale = (value) => LOCALES.some((locale) => locale.value === value);

function readStoredLocale() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isSupportedLocale(stored) ? stored : 'id';
  } catch {
    return 'id'; // storage blocked (private mode): fall back silently
  }
}

export const locale = ref(readStoredLocale());
watch(locale, (value) => {
  document.documentElement.lang = value;
  try { localStorage.setItem(STORAGE_KEY, value); } catch { /* not persisted, still applied */ }
}, { immediate: true });

/** BCP 47 tag for Intl formatting ("id-ID" or "en-US"). Reading it inside a render makes the render follow the locale. */
export const intlLocale = () => LOCALES.find((option) => option.value === locale.value).intl;

const lookup = (messages, key) => key.split('.').reduce((node, part) => (node == null ? undefined : node[part]), messages);

/**
 * Translated text for a dotted key, with `{name}` placeholders filled from `params`.
 * Falls back to Indonesian, then to the key itself, so a missing entry is visible but never breaks the page.
 * A message with plural forms ({ one, other }) is chosen by params.count with Intl.PluralRules.
 */
export function t(key, params = {}) {
  let template = lookup(MESSAGES[locale.value], key) ?? lookup(MESSAGES.id, key) ?? key;
  if (template && typeof template === 'object' && 'other' in template) {
    template = template[new Intl.PluralRules(intlLocale()).select(Number(params.count))] ?? template.other;
  }
  if (typeof template !== 'string') return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => (params[name] ?? match));
}

/** Field of a data object in the current language: `name_en` when English is selected and present, else `name`. */
export const localized = (object, field) => (object ? object[`${field}_${locale.value}`] ?? object[field] : '');

export const useLocale = () => locale;
