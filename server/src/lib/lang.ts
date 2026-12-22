// Language of the text the server writes for the interface (findings, actions, audit results, reports, errors).
// The web app sends it with each request (X-Lang); work outside a request, such as a scheduled check, uses English
// unless it names a language with withLang().
import { AsyncLocalStorage } from 'node:async_hooks';

export type Lang = 'en' | 'tr';
const store = new AsyncLocalStorage<Lang>();

export const lang = (): Lang => store.getStore() ?? 'en';
export const locale = (): string => (lang() === 'tr' ? 'tr-TR' : 'en-US');
export const withLang = <T>(l: Lang, fn: () => T): T => store.run(l, fn);
/** Any language code or header value as one the interface has. */
export const toLang = (value: string | null | undefined): Lang => (/^tr\b/i.test(value ?? '') ? 'tr' : 'en');
/** The text in the reader's language. */
export const L = (en: string, tr: string): string => (lang() === 'tr' ? tr : en);
