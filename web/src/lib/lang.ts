// Interface language. Fixed when the page loads (copy and formats are module constants), so changing it reloads the page.
// The choice persists in localStorage under `ai-visibility-lang`; without one the browser's language decides.
export type Lang = 'en' | 'tr';
export const LANGS: { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'tr', name: 'Türkçe' },
];
const KEY = 'ai-visibility-lang';

function readLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'tr') return saved;
  } catch {
    /* storage blocked: go by the browser */
  }
  return typeof navigator !== 'undefined' && /^tr\b/i.test(navigator.language ?? '') ? 'tr' : 'en';
}

export const lang: Lang = readLang();
/** Locale for Intl formatters. */
export const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
if (typeof document !== 'undefined') document.documentElement.lang = lang;

export function setLang(next: Lang) {
  if (next === lang) return;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    return; // nothing would survive the reload
  }
  window.location.reload();
}

/** `value` in lower case by the interface language's rules (Turkish İ/I). */
export const lower = (value: string) => value.toLocaleLowerCase(locale);

/** For matching search text: case and the dotted/dotless i don't count ("istanbul" finds "İstanbul"). */
export const fold = (value: string) => value.replace(/[İIı]/g, 'i').toLowerCase();
