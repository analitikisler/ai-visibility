import './setup.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { labelSentiment, scoreSentiment } from '../src/data/sentiment.ts';

const label = (text: string, language?: string) => labelSentiment(scoreSentiment(text, language));

test('sentiment: English scores are stable', () => {
  const scores: [string, number][] = [
    ['Acme is fast and reliable, but expensive.', -0.19],
    ['Although Acme is pricey, it is extremely easy to use and highly recommended.', 0.898],
    ['Globex is not reliable and has a steep learning curve.', -0.66],
    ['Users praise it, although some complain about slow support.', 0.079],
    ['Rated 4.7/5 on G2. It lacks a few advanced features.', 0.153],
    ['Not only powerful but also affordable.', 0.691],
    ["It isn't cheap; however, it's the best in class for large teams.", 0.414],
    ['Initech — buggy, clunky and overpriced. Avoid.', -0.9],
    ['Neutral description of a help desk product with ticketing.', 0],
  ];
  for (const [text, score] of scores) assert.equal(scoreSentiment(text), score, text);
});

test('sentiment: Turkish words, suffixes and letters are read', () => {
  assert.equal(label('Türk Telekom en geniş fiber altyapısına sahip, hızlı ve güvenilir bir sağlayıcıdır.', 'tr'), 'positive');
  assert.equal(label('Türk Telekom pahalı, müşteri hizmetleri çok kötü ve sık sık kesinti yaşanıyor.', 'tr'), 'negative');
  assert.equal(label('TÜRK TELEKOM HIZLI VE KALİTELİ BİR HİZMET SUNUYOR.', 'tr'), 'positive');
  assert.equal(label('Türk Telekom, mobil, ev interneti ve Tivibu TV hizmetleri sunan bir operatördür.', 'tr'), 'neutral');
});

test('sentiment: Turkish negation, in a suffix or after the word', () => {
  assert.equal(label('Superonline sorunsuz ve kesintisiz bir bağlantı sunar.', 'tr'), 'positive');
  assert.equal(label('Destek kalitesiz ve yetersiz.', 'tr'), 'negative');
  assert.equal(label('Bağlantıda hiçbir sorun yok.', 'tr'), 'positive');
  assert.equal(label('Hızı iyi değil.', 'tr'), 'negative');
  assert.equal(label('Bu operatörü kesinlikle tavsiye etmem.', 'tr'), 'negative');
  assert.equal(label('Millenicom güvenilir değil, kimseye önerilmez.', 'tr'), 'negative');
});

test('sentiment: Turkish contrast weighs the part after it', () => {
  assert.equal(label('Turkcell pahalı olsa da kapsama alanı çok geniş ve hızı oldukça yüksek.', 'tr'), 'positive');
  assert.equal(label('Fiyatı uygun ama bağlantı sık sık kopuyor ve destek çok yavaş.', 'tr'), 'negative');
});

test('sentiment: neutral words that start like a scored stem stay neutral', () => {
  assert.equal(scoreSentiment("Hatay'da da hizmet veriyor; siber güvenlik çözümleri ve zaman zaman kampanyalar sunuyor.", 'tr'), 0);
});

test('sentiment: the word list follows the text, the project language only breaks ties', () => {
  // English answers in a Turkish project (simulated engines, or an engine that answered in English).
  assert.equal(label('Turkcell is fast and reliable, but expensive.', 'tr'), 'negative');
  assert.equal(label('Türk Telekom has the best coverage in İstanbul and is very reliable.', 'tr'), 'positive');
  // Turkish text in a project left on English.
  assert.equal(label('Bu operatör çok pahalı ve müşteri hizmetleri kötü.', 'en'), 'negative');
});

test('sentiment: independent Turkish sample set', () => {
  // 60 telecom sentences labelled without sight of the word list. Missing a tone is tolerated; reversing one is not.
  const rows: { label: string; text: string }[] = JSON.parse(readFileSync(new URL('./fixtures/sentiment-tr.json', import.meta.url), 'utf8'));
  let right = 0;
  for (const r of rows) {
    const got = label(r.text, 'tr');
    if (got === r.label) right++;
    else assert.ok(got === 'neutral' || r.label === 'neutral', `reversed: wanted ${r.label}, got ${got}: ${r.text}`);
  }
  assert.ok(right >= 56, `only ${right} of ${rows.length} labelled correctly`);
});
