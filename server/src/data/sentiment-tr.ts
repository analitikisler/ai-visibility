// Turkish sentiment lexicon (see sentiment.ts for the scoring model).
// Turkish is agglutinative, so entries are matched as stems: "sorun" covers "sorunlar", "sorunlu", "sorunu".
// The longest matching stem wins, which is how "sorunsuz" (+) and "güvenlik" (neutral) override "sorun" (−) and
// "güven" (+). Negation mostly lives in suffixes ("kalitesiz", "önerilmez") or follows the word ("iyi değil",
// "sorun yok"), so both are handled here rather than with the preceding-word negators English uses.
import type { LexiconPack } from './sentiment.ts';

/** Matched as a whole word only: too short or too ambiguous to use as a stem ("zam" would hit "zaman"). */
const WORDS: Record<string, number> = {
  iyi: 1.8, iyisi: 1.8, iyidir: 1.8, hoş: 1.2, süper: 2.4, sade: 0.8, üstün: 2, önde: 1.2,
  artı: 1, artısı: 1, artıları: 1.2, öneririm: 1.5, öneririz: 1.5, bol: 1, çözdü: 1.2, çözüyor: 1.2,
  zor: -1.2, zordur: -1.2, fena: -1.6, kaba: -1.6, eksi: -1, eksisi: -1, eksileri: -1.2,
  zam: -1.2, zamlar: -1.2, zamları: -1.2, zamlı: -1.2, zammı: -1.2, zamlarla: -1.2,
  dava: -1.4, davası: -1.4, davalar: -1.4, geride: -1, gerisinde: -1,
  kopuyor: -1.5, aksıyor: -1.5, çekmiyor: -1.8, çekmez: -1.6, çekmeyen: -1.6,
};

/** Matched as a prefix. A 0 entry is a neutral word that would otherwise hit a shorter stem. */
const STEMS: Record<string, number> = {
  // positive
  mükemmel: 3, olağanüstü: 3, muhteşem: 2.8, harika: 2.8, müthiş: 2.6, kusursuz: 2.6, şahane: 2.4,
  rakipsiz: 2.2, eşsiz: 2, benzersiz: 1.8, üstünlü: 1.8, ideal: 1.8, güzel: 1.6,
  başarı: 1.8, güçlü: 1.6, güçlen: 1.2, güvenilir: 2, güvenli: 1.4, güven: 1.2, sağlam: 1.6, dayanıklı: 1.8,
  hızlı: 1.3, hızlan: 1, stabil: 1.4, istikrarlı: 1.4, tutarlı: 1.2, kesintisiz: 1.8, sorunsuz: 1.8,
  problemsiz: 1.6, sıkıntısız: 1.4, hatasız: 1.6, kaliteli: 1.6,
  uygun: 1, ekonomik: 1.4, ucuz: 1.2, hesaplı: 1.4, avantaj: 1.2, fırsat: 1, indirim: 1, ücretsiz: 1.2,
  bedava: 1.2, tasarruf: 1.2, hediye: 0.8, cazip: 1.5,
  kolay: 1.4, pratik: 1.2, basit: 0.8, rahat: 1.2, konfor: 1.4, keyif: 1.5, esnek: 1.6, kapsamlı: 1.6,
  geniş: 1, zengin: 1, yaygın: 0.8, yeterli: 1,
  kullanışlı: 1.6, verimli: 1.6, etkili: 1.6, yararlı: 1.4, faydalı: 1.4, değerli: 1.4, şeffaf: 1.4,
  yenilikçi: 1.8, gelişmiş: 1.4, modern: 0.8, profesyonel: 1.2, iyileş: 1,
  popüler: 1.3, lider: 1.8, öncü: 1.5, zirve: 1.4, birinci: 1, ödül: 1.6, kazan: 1,
  memnun: 1.8, hoşnut: 1.6, beğen: 1.8, sevil: 1.8, takdir: 1.6, övgü: 1.8, tatmin: 1.2, olumlu: 1.6,
  pozitif: 1.4, tercih: 0.8, tavsiye: 1.2, öneril: 1.5, öneriyor: 1.5, önereb: 1.5,
  makul: 1.2, etkileyici: 2.2, tatminkar: 1.6, iddialı: 1.2, akıcı: 1.4, pürüzsüz: 1.8, nazik: 1.6,
  yardımsever: 1.8, sevindirici: 1.6, umut: 1, parlak: 1.4, dengeli: 1.2, isabetli: 1.4, doyurucu: 1.5,
  cömert: 1.6, elverişli: 1.4, çözül: 1.2, gideril: 1.2,
  // negative
  berbat: -3, rezalet: -3, korkunç: -3, felaket: -2.6, kötü: -2.2, vasat: -1.6, zayıf: -1.6,
  pahalı: -1.6, maliyetli: -1.4, masraflı: -1.4,
  yavaş: -1.6, sorun: -1.2, problem: -1.2, sıkıntı: -1.4, şikayet: -1.5, arıza: -1.5, kesinti: -1.6,
  kopma: -1.5, kopuk: -1.5, gecikme: -1.4, hata: -1.2, kusur: -1.4, bozuk: -1.8, bozul: -1.5, yanlış: -1.2,
  eksik: -1.3, yetersiz: -1.8, sınırlı: -1.2, sınırlama: -1, kısıt: -1.2, dezavantaj: -1.4,
  karmaşık: -1.5, karışık: -1.2, belirsiz: -1, zorluk: -1.3, zorlan: -1.3, zorlaş: -1.3, zahmet: -1.4,
  güçlük: -1.4, güçsüz: -1.6,
  kalitesiz: -1.8, başarısız: -1.8, güvenilmez: -2.2, istikrarsız: -1.6, kararsız: -1.4, tutarsız: -1.5,
  kullanışsız: -1.6, verimsiz: -1.6, etkisiz: -1.6, yararsız: -1.4, faydasız: -1.4, dayanıksız: -1.6,
  memnuniyetsiz: -2, hoşnutsuz: -1.8, ilgisiz: -1.6, duyarsız: -1.6, olumsuz: -1.6, negatif: -1.4,
  önerm: -1.5, pişman: -2, mağdur: -2, haksız: -1.6, adaletsiz: -1.6,
  eleştir: -1.6, tepki: -1, tartışmalı: -1.2, skandal: -2.4, ceza: -1.6, soruşturma: -1.6,
  risk: -0.7, tehlike: -1.6, ihlal: -2, sızıntı: -2, dolandır: -3, sahte: -2, aldat: -2.4, yanılt: -2,
  zarar: -1.6, kayıp: -1.2, kaybı: -1.2, kaybet: -1.4, düşüş: -1, iflas: -2.4,
  yorucu: -1.4, bunaltıcı: -1.6, mutsuz: -1.8, aksaklık: -1.5, aksama: -1.5, tıkan: -1.4, donma: -1.4,
  dalgalan: -1.2, dengesiz: -1.4, hantal: -1.8, köhne: -1.8, eskimiş: -1.5, demode: -1.5, yıpran: -1.4,
  gerile: -1.2, bezdir: -2, bıktır: -2, çile: -2, eziyet: -2.2, işkence: -2.4, kabus: -2.4, rezil: -3,
  fahiş: -2.2, kazık: -2.4, tuzak: -1.8, tuzlu: -1.4, astronomik: -2, uçuk: -1.6, külfet: -1.6,
  ilgilenm: -1.6, umursam: -1.8, oyala: -1.8, geçiştir: -1.6, beklet: -1.2, cevapsız: -1.4, yanıtsız: -1.4,
  çözümsüz: -1.6, çaresiz: -1.6, isyan: -1.8, boykot: -1.8,
  // "can't": ulaşılamıyor, sağlayamıyor, çözemedi
  ulaşılam: -1.4, ulaşılm: -1.4, ulaşam: -1.4, sağlayam: -1.4, sunam: -1.4, veremi: -1.4, veremed: -1.4,
  çözem: -1.6, çözülem: -1.6,
  // neutral words that start with a stem above
  güvenlik: 0, hatay: 0,
};

/**
 * Multi-word phrases, matched before single words. Each part is a stem; a trailing `$` makes it a whole word.
 * "yüksek"/"düşük" carry no valence alone: it depends on what is high or low.
 */
const PHRASES: [string[], number][] = [
  [['en$', 'iyi'], 1.4], [['en$', 'kötü'], -2.4], [['bir$', 'numara'], 1.6],
  [['öne$', 'çık'], 1.4], [['ön$', 'plana', 'çık'], 1.4], [['önde$', 'gel'], 1.5], [['ilk$', 'sıra'], 1.2],
  [['kullanıcı', 'dostu'], 2], [['fiyat', 'performans'], 1],
  [['uygun', 'fiyat'], 1.6], [['fiyat', 'uygun'], 1.6], [['yüksek$', 'fiyat'], -1.5], [['fiyat', 'yüksek'], -1.5],
  [['düşük$', 'fiyat'], 1.3], [['fiyat', 'düşük'], 1.3],
  [['yüksek$', 'hız'], 1.4], [['hız', 'yüksek'], 1.4], [['düşük$', 'hız'], -1.5], [['hız', 'düşük'], -1.5],
  [['yüksek$', 'kalite'], 1.8], [['kalite', 'yüksek'], 1.8], [['düşük$', 'kalite'], -1.8], [['kalite', 'düşük'], -1.8],
  [['yüksek$', 'performans'], 1.6], [['düşük$', 'performans'], -1.6],
  [['düşük$', 'ping'], 1.2], [['ping', 'düşük'], 1.2], [['yüksek$', 'ping'], -1.4], [['ping', 'yüksek'], -1.4],
  [['düşük$', 'gecikme'], 1.2], [['yüksek$', 'gecikme'], -1.5],
  [['yüksek$', 'memnuniyet'], 2], [['düşük$', 'memnuniyet'], -2], [['memnuniyet', 'düşük'], -2],
  [['geniş$', 'kapsama'], 1.5], [['dar$', 'kapsama'], -1.2],
  [['hayal$', 'kırıklı'], -2.2], [['sinir$', 'bozucu'], -2], [['can$', 'sıkıcı'], -1.8],
  [['kafa$', 'karıştır'], -1.6], [['baş$', 'ağrı'], -1.6],
  [['cep$', 'yak'], -1.8], [['el$', 'yak'], -1.6], [['uzun$', 'bekleme'], -1.4], [['hız', 'düş'], -1.4],
  [['hak$', 'ed'], 1.4], [['adım$', 'önünde$'], 1.4], [['öne$', 'geç'], 1.4], [['çözüm$', 'odaklı'], 1.6], [['güler$', 'yüzlü'], 1.8],
  [['gizli$', 'ücret'], -1.8], [['ek$', 'ücret'], -0.8], [['ek$', 'maliyet'], -0.8], [['cayma$', 'bedel'], -0.8],
];

const BOOSTERS: Record<string, number> = {
  çok: 1.3, oldukça: 1.25, gayet: 1.2, epey: 1.2, hayli: 1.2, derece: 1.4, fazlasıyla: 1.3, aşırı: 1.4,
  gerçekten: 1.25, özellikle: 1.2, ciddi: 1.25, büyük: 1.2, önemli: 1.2, en: 1.15, daha: 1.1,
  biraz: 0.65, kısmen: 0.7, nispeten: 0.75, görece: 0.75, bazen: 0.75, nadiren: 0.6, bazı: 0.85,
  küçük: 0.6, ufak: 0.6, hafif: 0.6,
};

/** "X ama Y", "X olsa da Y", "X'e rağmen Y": the part before is down-weighted, the part after up-weighted. */
const CONTRAST = new Set(['ama', 'ancak', 'fakat', 'lakin', 'rağmen', 'karşın', 'olsa']);

const NEGATION_SUFFIX = '(?:m[ıiuü]yor|m[ae]z|m[ae]d[ıiuü]|m[ae]y[ae]n|m[ae]m[ıi]ş|m[ae]makta|m[ae]mekte|m[ae]y[ae]cak|m[ae]m$)';
const PASSIVE = '(?:[ıiuü]l|[ıiuü]n)?';
/** Privative "-sız" ("kalitesiz") or a negated verb ending ("beğenmedi", "önerilmez") right after the stem. */
const NEGATED_REST = new RegExp(`^(?:s[ıiuü]z|${PASSIVE}${NEGATION_SUFFIX})`);
/** Words after a sentiment word that negate it: "iyi değil", "sorun yok", "esneklikten yoksun", "sorun yaşamadım". */
const NEGATING_WORDS = new Set(['değil', 'değildir', 'değiller', 'yok', 'yoktur', 'olmadan', 'olmaksızın', 'yoksun', 'mahrum', 'uzak']);
const NEGATED_VERB = new RegExp(
  `^(?:ol|yaşan|yaşa|çık|bulun|görül|edil|et|ed|kal|sun|ver|sağla|yarat|oluştur|taşı)${PASSIVE}${NEGATION_SUFFIX}`,
);
const FLIP = -0.8;

const MIN_STEM = 3;
const MAX_STEM = Math.max(...Object.keys(STEMS).map((s) => s.length));
const CIRCUMFLEX: Record<string, string> = { â: 'a', î: 'i', û: 'u' };

function valence(word: string): number {
  const exact = WORDS[word];
  if (exact !== undefined) return exact;
  for (let n = Math.min(word.length, MAX_STEM); n >= MIN_STEM; n--) {
    const v = STEMS[word.slice(0, n)];
    if (v === undefined) continue;
    return v !== 0 && NEGATED_REST.test(word.slice(n)) ? v * FLIP : v;
  }
  return 0;
}

const partMatches = (part: string, word: string | undefined): boolean =>
  word !== undefined && (part.endsWith('$') ? word === part.slice(0, -1) : word.startsWith(part));

export const turkish: LexiconPack = {
  words: (sentence) =>
    sentence
      .toLocaleLowerCase('tr')
      .normalize('NFC')
      .replace(/[âîû]/g, (c) => CIRCUMFLEX[c] ?? c)
      .replace(/[’‘'`]/g, ' ') // "Türk Telekom'un" → the suffix becomes its own (neutral) word
      .replace(/[-–—/]/g, ' ')
      .replace(/[^\p{L}\p{N} ,]/gu, ' ')
      .replace(/,/g, ' , ')
      .split(/\s+/)
      .filter(Boolean),
  phrase(words, i) {
    let best: { score: number; span: number } | null = null;
    for (const [parts, score] of PHRASES) {
      if (best && parts.length <= best.span) continue;
      if (parts.every((part, j) => partMatches(part, words[i + j]))) best = { score, span: parts.length };
    }
    return best;
  },
  valence,
  negators: new Set(),
  negatesAfter: (word) => NEGATING_WORDS.has(word) || NEGATED_VERB.test(word),
  boosters: BOOSTERS,
  contrast: CONTRAST,
  concessiveLead: new Set(),
  concessiveMid: new Set(),
  // "4,5/5", "5 üzerinden 4,5"
  rating: /(\d(?:[.,]\d)?)\s*\/\s*5(?![\d.,])|5\s+üzerinden\s+(\d(?:[.,]\d)?)/gi,
};
