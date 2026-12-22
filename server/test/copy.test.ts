// Every English interface text has a Turkish one with the same placeholders.
import assert from 'node:assert/strict';
import { test } from 'node:test';

// Loaded by path: the web app's code is typed for the browser, which the server's type check doesn't know.
const load = (file: string) => import(new URL(`../../web/src/content/${file}`, import.meta.url).href);
const { en } = await load('copy.ts');
const { overlay } = await load('merge.ts');
const { tr } = await load('tr/index.ts');

type Leaf = [path: string, text: string];
function leaves(v: unknown, path = ''): Leaf[] {
  if (typeof v === 'string') return [[path, v]];
  if (!v || typeof v !== 'object') return [];
  return Object.entries(v).flatMap(([k, x]) => leaves(x, path ? `${path}.${k}` : k));
}
/** Links, ids and product names: the same in every language. */
const NOT_TEXT = /\.href$|^nav\.sections\.|^landing\.logos\.engines\./;
const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join(' ');
/** `{count}` in the singular may be written out as "1", as English does. */
const comparable = (path: string, s: string) => (path.endsWith('.one') ? holes(s.replaceAll('{count}', '')) : holes(s));

test('Turkish interface copy covers the English', () => {
  const english = leaves(en);
  const turkish = new Map(leaves(tr));
  const missing = english.filter(([p]) => !turkish.has(p) && !NOT_TEXT.test(p)).map(([p, s]) => `${p}: ${s}`);
  assert.deepEqual(missing, []);
  const lost = english.filter(([p, s]) => turkish.has(p) && comparable(p, s) !== comparable(p, turkish.get(p)!)).map(([p, s]) => `${p}: ${s} | ${turkish.get(p)}`);
  assert.deepEqual(lost, []);
  const known = new Set(english.map(([p]) => p));
  assert.deepEqual([...turkish.keys()].filter((p) => !known.has(p)), []);
});

test('Turkish copy keeps to its own punctuation: no long dashes, % before the number', () => {
  const bad = leaves(tr).filter(([, s]) => (s.length > 1 && /[—–]/.test(s)) || /\d%/.test(s)).map(([p]) => p);
  assert.deepEqual(bad, []);
});

test('Turkish is laid over English and keeps links', () => {
  const merged = overlay(en, tr);
  assert.equal(merged.landing.hero.primaryCta.href, en.landing.hero.primaryCta.href);
  assert.equal(merged.landing.hero.primaryCta.label, 'Demoyu aç');
});
