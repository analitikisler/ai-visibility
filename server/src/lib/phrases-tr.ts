// Turkish for short English texts that are stored or thrown (events, errors), matched by pattern where they are shown.
// A text without a pattern stays in English.
import { lang } from './lang.ts';

const THINGS: Record<string, string> = { Project: 'Proje', Prompt: 'Soru', Competitor: 'Rakip', Draft: 'Taslak', Run: 'Kontrol', Response: 'Yanıt' };

type Phrase = [pattern: RegExp, turkish: string | ((...groups: string[]) => string)];
const PHRASES: Phrase[] = [
  // ---- events (services/events.ts)
  [/^Engines changed: (.+)$/, 'Motorlar değişti: $1'],
  [/^Market changed to (.+)$/, 'Pazar değişti: $1'],
  [/^Competitor added: (.+)$/, 'Rakip eklendi: $1'],
  [/^(\d+) competitors added$/, '$1 rakip eklendi'],
  [/^Competitor removed: (.+)$/, 'Rakip kaldırıldı: $1'],
  [/^(\d+) prompts? added$/, '$1 soru eklendi'],
  [/^Prompt resumed$/, 'Soru yeniden izleniyor'],
  [/^Prompt paused$/, 'Soru duraklatıldı'],
  [/^Prompt removed$/, 'Soru silindi'],
  [/^Removed (\d+) simulated answers?$/, '$1 simülasyon yanıtı kaldırıldı'],
  [/^Published: (.+) vs (.+) comparison page$/, 'Yayımlandı: $1 ve $2 karşılaştırma sayfası'],
  [/^Published: (.+)$/, 'Yayımlandı: $1'],
  [/^Done: (.+)$/, 'Tamamlandı: $1'],
  [/^Citation counting changed: .+$/, 'Atıf sayımı değişti: yalnızca yanıtın kaynak gösterdiği sayfalar'],
  [/^AI readiness (\d+) → (\d+)$/, 'Yapay zekâ uyumu $1 → $2'],
  [/^First AI readiness audit: (.+)$/, 'İlk yapay zekâ uyum denetimi: $1'],
  // ---- network errors (audit/http.ts, lib/safe-fetch.ts, services/notify.ts)
  [/^Blocked: (.+)$/, (rest) => `Engellendi: ${phraseTr(rest)}`],
  [/^Timed out after (\d+)s$/, '$1 saniye sonra zaman aşımı'],
  [/^DNS lookup failed.*$/, 'alan adı çözümlenemedi'],
  [/^Connection refused by the server$/, 'sunucu bağlantıyı reddetti'],
  [/^Connection timed out$/, 'bağlantı zaman aşımına uğradı'],
  [/^Connection reset by the server$/, 'sunucu bağlantıyı kesti'],
  [/^TLS\/certificate error \((.+)\)$/, 'TLS ya da sertifika hatası ($1)'],
  [/^Response body could not be decompressed$/, 'yanıtın sıkıştırması açılamadı'],
  [/^Request failed$/, 'istek başarısız oldu'],
  [/^Too many redirects.*$/, 'çok fazla yönlendirme'],
  [/^Only http\(s\) URLs can be fetched.*$/, 'yalnızca http ve https adresleri açılabilir'],
  [/^URLs with credentials are not fetched$/, 'kullanıcı adı ya da parola içeren adresler açılmaz'],
  [/^(\S+) is a private or reserved address.*$/, '$1 özel ya da ayrılmış bir adres, yalnızca herkese açık siteler açılabilir'],
  [/^(\S+) is not a public hostname.*$/, '$1 herkese açık bir adres değil'],
  [/^(\S+) resolves to a private address.*$/, '$1 özel bir adrese yönleniyor'],
  [/^no answer within (\d+)s$/, '$1 saniye içinde yanıt gelmedi'],
  [/^the webhook's host name doesn't resolve$/, 'webhook adresinin alan adı çözümlenemedi'],
  [/^the webhook refused the connection$/, 'webhook bağlantıyı reddetti'],
  [/^The webhook answered HTTP (\d+)$/, 'webhook HTTP $1 yanıtı verdi'],
  [/^No webhook URL is set$/, 'webhook adresi ayarlanmamış'],
  // ---- request errors
  [/^(Project|Prompt|Competitor|Draft|Run|Response) not found$/, (what) => `${THINGS[what]} bulunamadı`],
  [/^Recommendation not found.*$/, 'Aksiyon bulunamadı (artık geçerli olmayabilir)'],
  [/^Not found$/, 'Bulunamadı'],
  [/^Internal server error$/, 'Sunucuda bir hata oluştu'],
  [/^Invalid URL: (.+)$/, 'Geçersiz adres: $1'],
  [/^Invalid URL$/i, 'geçersiz adres'],
  [/^Can't audit this URL: (.+)$/, (rest) => `Bu adres denetlenemez: ${phraseTr(rest)}`],
  [/^Can't use this webhook URL: (.+)$/, (rest) => `Bu webhook adresi kullanılamaz: ${phraseTr(rest)}`],
  // Validation (zod's own texts first; "Invalid input: field: reason; field: reason" lists several).
  [/^Invalid input: expected \w+, received (?:undefined|null)$/, 'zorunlu alan boş'],
  [/^Invalid input: expected \w+, received \w+$/, 'değerin türü yanlış'],
  [/^Invalid input$/, 'geçersiz değer'],
  [/^Invalid option: expected .+$/, 'geçersiz seçenek'],
  [/^Too small: expected string to have >=1 characters?$/, 'boş bırakılamaz'],
  [/^Too small: expected string to have >=?(\d+) characters?$/, 'en az $1 karakter olmalı'],
  [/^Too big: expected string to have <=?(\d+) characters?$/, 'en fazla $1 karakter olabilir'],
  [/^Too small: expected array to have >=?(\d+) items?$/, 'en az $1 öğe olmalı'],
  [/^Too big: expected array to have <=?(\d+) items?$/, 'en fazla $1 öğe olabilir'],
  [/^Too small: expected (?:number|int) to be >=?(\S+)$/, 'en az $1 olmalı'],
  [/^Too big: expected (?:number|int) to be <=?(\S+)$/, 'en fazla $1 olabilir'],
  [/^must be a domain like acme\.com$/, 'acme.com gibi bir alan adı olmalı'],
  [/^must be a hex color like (\S+)$/, '$1 gibi bir renk kodu olmalı'],
  [/^invalid model id$/, 'geçersiz model adı'],
  [/^Invalid (?:input|query): (.+)$/, (rest) => `Geçersiz veri: ${rest.split('; ').map((part) => {
    const m = /^([\w.]+): (.+)$/.exec(part);
    return m ? `${m[1]}: ${phraseTr(m[2]!)}` : phraseTr(part);
  }).join('; ')}`],
  [/^Invalid JSON body$/, 'Geçersiz JSON'],
  [/^The demo project is simulated by design$/, 'Demo projesi simülasyonla çalışır'],
  [/^A check is running\. Try again when it finishes$/, 'Bir kontrol sürüyor. Bitince yeniden deneyin'],
  [/^Nothing to update$/, 'Güncellenecek bir şey yok'],
  [/^Request body too large \(max (.+)\)$/, 'Gönderilen veri çok büyük (en fazla $1)'],
  [/^Payload exceeds (.+)$/, 'Gönderilen veri $1 sınırını aşıyor'],
  [/^Cross-site request refused$/, 'Başka bir siteden gelen istek reddedildi'],
  [/^API keys can only contain.*$/, 'API anahtarlarında boşluk ve özel karakter olamaz'],
  [/^Turn on Claude sentiment scoring.*$/, 'Önce Çalışma alanı ayarları’ndan Claude duygu puanlamasını açın (Anthropic API anahtarı gerekir)'],
  [/^No engines selected$/, 'Motor seçilmemiş'],
  [/^Project has no active prompts$/, 'Projede etkin soru yok'],
  [/^Monthly budget reached \((\S+) of (\S+) used\).*$/, 'Aylık bütçe doldu ($1 / $2). Canlı kontrole devam etmek için Çalışma alanı ayarları’ndan artırın.'],
  [/^This project has no competitors.*$/, 'Bu projede karşılaştırılacak rakip yok, önce bir rakip ekleyin.'],
  [/^No tracked prompts for this topic.*$/, 'Bu konuda izlenen soru yok. Brifin hedefleyebilmesi için soru ekleyin.'],
  [/^No source domain given.*$/, 'Kaynak site belirtilmedi ve henüz atıf toplanmadı.'],
  [/^Empty log.*$/, 'Günlük boş. Erişim günlüğü satırlarını yapıştırın.'],
  [/^No parseable lines.*$/, 'Okunabilir satır yok. Nginx/Apache combined biçimi ya da JSON satırları bekleniyor.'],
];

export function phraseTr(text: string): string {
  for (const [re, tr] of PHRASES) {
    const m = re.exec(text);
    if (m) return typeof tr === 'function' ? tr(...m.slice(1)) : tr.replace(/\$(\d)/g, (_, n: string) => m[Number(n)] ?? '');
  }
  // Several reasons in one text.
  return text.includes('; ') ? text.split('; ').map(phraseTr).join('; ') : text;
}

/** The text in the reader's language. */
export const translateIfTr = (text: string): string => (lang() === 'tr' ? phraseTr(text) : text);

/** An error response with its `error` (and any per-field messages) in Turkish; the rest is untouched. */
export async function translateError(res: Response): Promise<Response> {
  const body: unknown = await res.clone().json().catch(() => null);
  if (!body || typeof body !== 'object' || typeof (body as { error?: unknown }).error !== 'string') return res;
  const b = body as { error: string; issues?: unknown };
  const issues = Array.isArray(b.issues)
    ? b.issues.map((i: unknown) => (i && typeof i === 'object' && typeof (i as { message?: unknown }).message === 'string' ? { ...i, message: phraseTr((i as { message: string }).message) } : i))
    : b.issues;
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  return new Response(JSON.stringify({ ...b, error: phraseTr(b.error), ...(issues === undefined ? {} : { issues }) }), { status: res.status, headers });
}
