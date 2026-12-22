// Turns raw audit facts into weighted AuditChecks and a 0..100 score.
import { L } from '../lib/lang.ts';
import { phraseTr } from '../lib/phrases-tr.ts';
import type { AuditCheck, CheckStatus, RobotsAgentRule } from '../../../shared/types.ts';
import type { PageAnalysis } from './page.ts';
import type { ParsedRobots } from './robots.ts';

export interface AuditFacts {
  url: string;
  finalUrl: string;
  homepage: { status: number | null; ms: number | null; bytes: number; truncated: boolean; error: string | null; xRobotsTag: string };
  page: PageAnalysis | null;
  robots: { status: number | null; error: string | null; found: boolean; servedHtml: boolean; parsed: ParsedRobots | null; agents: RobotsAgentRule[] };
  llms: { found: boolean; status: number | null; servedHtml: boolean; url: string; bytes: number; preview: string; hasTitle: boolean; hasSummary: boolean; links: number };
  llmsFull: { found: boolean; bytes: number };
  sitemap: { declared: string[]; url: string | null; reachable: boolean; urlCount: number | null };
}

const ORG_TYPES = ['Organization', 'Corporation', 'LocalBusiness', 'OnlineBusiness', 'OnlineStore', 'NGO', 'EducationalOrganization', 'NewsMediaOrganization', 'ProfessionalService', 'Store'];
const PRODUCT_TYPES = ['Product', 'SoftwareApplication', 'WebApplication', 'MobileApplication', 'Service', 'Offer', 'AggregateOffer', 'ProductGroup'];

/** A network error in Turkish. */
const why = (error: string | null) => (error ? phraseTr(error) : 'yanıt yok');
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const names = (rules: RobotsAgentRule[]) => rules.map((r) => r.agentName).join(', ');
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export function buildChecks(f: AuditFacts): AuditCheck[] {
  const checks: AuditCheck[] = [];
  const add = (c: Omit<AuditCheck, 'fix'> & { fix?: string }) => checks.push(c.status === 'pass' ? { ...c, fix: undefined } : c);
  const host = (() => {
    try {
      return new URL(f.finalUrl || f.url).hostname;
    } catch {
      return f.url;
    }
  })();
  const reachable = f.homepage.status !== null && f.homepage.status >= 200 && f.homepage.status < 300;
  const unreachableDetail = L(`Could not analyze — homepage ${f.homepage.status ? `returned HTTP ${f.homepage.status}` : `unreachable (${f.homepage.error ?? 'no response'})`}.`, `İncelenemedi. Ana sayfa ${f.homepage.status ? `HTTP ${f.homepage.status} döndürdü` : `açılmadı (${why(f.homepage.error)})`}.`);
  const p = f.page;

  // ---------- crawlability ----------
  add({
    id: 'homepage_reachable', group: 'crawlability', title: L('Homepage reachable', 'Ana sayfanın açılması'), weight: 10,
    status: reachable ? 'pass' : 'fail',
    detail: reachable
      ? L(`Homepage returned HTTP ${f.homepage.status} in ${f.homepage.ms} ms.`, `Ana sayfa ${f.homepage.ms} ms içinde HTTP ${f.homepage.status} döndürdü.`)
      : f.homepage.status ? L(`Homepage returned HTTP ${f.homepage.status}.`, `Ana sayfa HTTP ${f.homepage.status} döndürdü.`) : L(`Homepage unreachable: ${f.homepage.error ?? 'no response'}.`, `Ana sayfa açılmadı: ${why(f.homepage.error)}.`),
    fix: f.homepage.status
      ? L('Serve the homepage with HTTP 200 to crawlers; check WAF / bot-protection rules that challenge non-browser user agents.', 'Ana sayfayı botlara HTTP 200 ile sunun. Tarayıcı olmayan user agent’ları engelleyen WAF ya da bot koruması kurallarına bakın.')
      : L(`Make sure ${host} resolves and responds quickly over HTTPS — AI crawlers give up on sites that time out.`, `${host} adresinin çözümlendiğinden ve HTTPS üzerinden hızlı yanıt verdiğinden emin olun. Yapay zekâ botları zaman aşımına uğrayan siteleri bırakır.`),
  });
  const https = (f.finalUrl || f.url).startsWith('https://');
  add({
    id: 'https', group: 'crawlability', title: L('Served over HTTPS', 'HTTPS kullanımı'), weight: 4,
    status: reachable && https ? 'pass' : 'fail',
    detail: !reachable ? unreachableDetail : https ? L(`Final URL ${f.finalUrl} uses HTTPS.`, `Son adres ${f.finalUrl} HTTPS kullanıyor.`) : L(`Site is served over plain HTTP (${f.finalUrl}).`, `Site düz HTTP ile sunuluyor (${f.finalUrl}).`),
    fix: L('Serve every page over HTTPS and 301-redirect HTTP to HTTPS.', 'Bütün sayfaları HTTPS ile sunun ve HTTP’yi 301 ile HTTPS’e yönlendirin.'),
  });

  const r = f.robots;
  const rStatus: CheckStatus = r.found ? 'pass' : r.status !== null && r.status >= 500 ? 'fail' : r.error ? 'fail' : 'warn';
  add({
    id: 'robots_txt', group: 'crawlability', title: 'robots.txt', weight: 4, status: rStatus,
    detail: r.found
      ? L(`robots.txt found with ${plural(r.parsed?.groups.length ?? 0, 'user-agent group')} and ${plural(r.parsed?.sitemaps.length ?? 0, 'Sitemap line')}.`, `robots.txt bulundu: ${r.parsed?.groups.length ?? 0} user agent grubu, ${r.parsed?.sitemaps.length ?? 0} Sitemap satırı.`)
      : r.servedHtml ? L('robots.txt returns an HTML page (catch-all route), so crawlers ignore it.', 'robots.txt bir HTML sayfası döndürüyor (genel yönlendirme), bu yüzden botlar onu dikkate almaz.')
      : r.status !== null && r.status >= 500 ? L(`robots.txt returned HTTP ${r.status} — crawlers treat server errors as "disallow everything".`, `robots.txt HTTP ${r.status} döndürdü. Botlar sunucu hatasını “her şey yasak” olarak yorumlar.`)
      : r.error ? L(`robots.txt could not be fetched: ${r.error}.`, `robots.txt alınamadı: ${why(r.error)}.`)
      : L(`No robots.txt (HTTP ${r.status ?? '—'}). Everything is allowed by default, but you can't declare a sitemap or an AI-crawler policy.`, `robots.txt yok (HTTP ${r.status ?? '-'}). Varsayılan olarak her şeye izin var ama site haritası ya da yapay zekâ botu kuralı tanımlayamıyorsunuz.`),
    fix: L('Serve a plain-text /robots.txt that states your AI-crawler policy explicitly and lists your sitemap.', 'Yapay zekâ botlarına yönelik kurallarınızı açıkça yazan ve site haritanızı gösteren düz metin bir /robots.txt yayımlayın.'),
  });

  // Agent rules mean something only if robots.txt was read, or the site answered and has none (4xx / HTML catch-all).
  // Otherwise (site down, robots.txt timing out or 5xx/403 to us) the agent checks are "couldn't check", not a pass.
  const robotsKnown = r.found || (reachable && (r.servedHtml || (r.status !== null && r.status >= 400 && r.status < 500 && r.status !== 403)));
  const unknown = {
    status: 'info' as const,
    detail: !reachable
      ? L(`Couldn't check — site unreachable${f.homepage.error ? ` (${f.homepage.error})` : f.homepage.status ? ` (HTTP ${f.homepage.status})` : ''}.`, `Denetlenemedi, site açılmadı${f.homepage.error ? ` (${why(f.homepage.error)})` : f.homepage.status ? ` (HTTP ${f.homepage.status})` : ''}.`)
      : L(`Couldn't check — robots.txt ${r.error ? `could not be fetched (${r.error})` : `returned HTTP ${r.status}`}.`, `Denetlenemedi, robots.txt ${r.error ? `alınamadı (${why(r.error)})` : `HTTP ${r.status} döndürdü`}.`),
    fix: L('Make sure the site and /robots.txt respond to crawlers, then run the audit again.', 'Sitenin ve /robots.txt dosyasının botlara yanıt verdiğinden emin olup denetimi yeniden başlatın.'),
  };
  const searchAgents = r.agents.filter((a) => a.category === 'search' || a.category === 'user_fetch' || a.category === 'agent');
  const searchBlocked = searchAgents.filter((a) => a.allowed === 'blocked');
  const searchPartial = searchAgents.filter((a) => a.allowed === 'partial');
  add({
    id: 'robots_ai_search', group: 'crawlability', title: L('AI search & user agents allowed', 'Yapay zekâ arama ve kullanıcı botlarına izin'), weight: 12,
    status: searchBlocked.length ? 'fail' : searchPartial.length ? 'warn' : 'pass',
    detail: searchBlocked.length
      ? L(`Blocked in robots.txt: ${names(searchBlocked)}. These agents fetch pages to cite them in AI answers.`, `robots.txt’te engellenenler: ${names(searchBlocked)}. Bu botlar sayfaları yapay zekâ yanıtlarında kaynak göstermek için açar.`)
      : searchPartial.length ? L(`Partially restricted: ${names(searchPartial)} (some sections disallowed).`, `Kısmen kısıtlananlar: ${names(searchPartial)} (bazı bölümler yasak).`)
      : L(`All ${searchAgents.length} AI search & user-triggered agents can crawl the site (${searchAgents.filter((a) => a.allowed === 'allowed').length} explicitly allowed).`, `${searchAgents.length} yapay zekâ arama ve kullanıcı botunun tamamı siteyi tarayabiliyor (${searchAgents.filter((a) => a.allowed === 'allowed').length} tanesine açıkça izin verilmiş).`),
    fix: L('Allow AI search and user-fetch agents (OAI-SearchBot, ChatGPT-User, PerplexityBot, Perplexity-User, Claude-SearchBot, Claude-User) — blocking them removes you from AI answers that browse the web.', 'Yapay zekâ arama ve kullanıcı botlarına izin verin (OAI-SearchBot, ChatGPT-User, PerplexityBot, Perplexity-User, Claude-SearchBot, Claude-User). Engellenirlerse web’de arama yapan yapay zekâ yanıtlarında yer alamazsınız.'),
    ...(robotsKnown ? {} : unknown),
  });
  const trainBlocked = r.agents.filter((a) => a.category === 'training' && a.allowed === 'blocked');
  add({
    id: 'robots_ai_training', group: 'crawlability', title: L('AI training crawlers', 'Yapay zekâ eğitim botları'), weight: 3,
    status: trainBlocked.length ? 'warn' : 'pass',
    detail: trainBlocked.length
      ? L(`Training crawlers blocked: ${names(trainBlocked)}. A legitimate policy choice, but models then learn about ${host} only from third-party sites.`, `Engellenen eğitim botları: ${names(trainBlocked)}. Meşru bir tercih ama modeller ${host} hakkındaki bilgiyi yalnızca üçüncü taraf sitelerden öğrenir.`)
      : L('Training crawlers are not blocked, so model knowledge can include your own pages.', 'Eğitim botları engellenmiyor, modellerin bilgisi sizin sayfalarınızı da içerebilir.'),
    fix: L('Keep the block if it is intentional; otherwise allow these crawlers so models learn your positioning from first-party content.', 'Engel bilinçliyse kalsın. Değilse modellerin sizi kendi içeriğinizden öğrenmesi için bu botlara izin verin.'),
    ...(robotsKnown ? {} : unknown),
  });
  const seBlocked = r.agents.filter((a) => a.category === 'search_engine' && a.allowed === 'blocked');
  add({
    id: 'robots_search_engines', group: 'crawlability', title: L('Search engines allowed', 'Arama motorlarına izin'), weight: 6,
    status: seBlocked.length ? 'fail' : 'pass',
    detail: seBlocked.length
      ? L(`Blocked: ${names(seBlocked)}. Gemini/AI Overviews build on Google's index; ChatGPT search and Copilot draw on Bing.`, `Engellenenler: ${names(seBlocked)}. Gemini ve AI Overviews Google dizinine, ChatGPT araması ve Copilot Bing’e dayanır.`)
      : L('Googlebot and Bingbot can crawl the site — both indexes feed AI answers.', 'Googlebot ve Bingbot siteyi tarayabiliyor. İki dizin de yapay zekâ yanıtlarını besler.'),
    fix: L('Allow Googlebot and Bingbot; use Google-Extended / Applebot-Extended tokens if you only want to opt out of training.', 'Googlebot ve Bingbot’a izin verin. Yalnızca eğitimin dışında kalmak istiyorsanız Google-Extended ve Applebot-Extended adlarını kullanın.'),
    ...(robotsKnown ? {} : unknown),
  });

  const xr = f.homepage.xRobotsTag.toLowerCase();
  const noindex = !!p?.noindex || /\b(noindex|none)\b/.test(xr);
  const nosnippet = !!p?.nosnippet || /\bnosnippet\b|max-snippet\s*:\s*0\b/.test(xr);
  add({
    id: 'indexable', group: 'crawlability', title: L('Indexable & quotable', 'Dizine eklenme ve alıntılanma'), weight: 10,
    status: !reachable ? 'fail' : noindex ? 'fail' : nosnippet || p?.noai ? 'warn' : 'pass',
    detail: !reachable ? unreachableDetail
      : noindex ? L(`Homepage is marked noindex (${p?.robotsMeta || `X-Robots-Tag: ${f.homepage.xRobotsTag}`}).`, `Ana sayfa noindex olarak işaretli (${p?.robotsMeta || `X-Robots-Tag: ${f.homepage.xRobotsTag}`}).`)
      : nosnippet ? L('Snippets are disabled (nosnippet / max-snippet:0) — AI Overviews and Copilot cannot quote the page.', 'Alıntılar kapalı (nosnippet / max-snippet:0). AI Overviews ve Copilot sayfadan alıntı yapamaz.')
      : p?.noai ? L('Page sets a "noai" robots directive.', 'Sayfada “noai” yönergesi var.')
      : L('No noindex / nosnippet directives in meta tags or X-Robots-Tag.', 'Meta etiketlerinde ve X-Robots-Tag’de noindex ya da nosnippet yok.'),
    fix: L('Remove noindex/nosnippet from pages you want cited; restrict only private pages.', 'Kaynak gösterilmesini istediğiniz sayfalardan noindex ve nosnippet’i kaldırın. Yalnızca özel sayfaları kısıtlayın.'),
  });

  const sm = f.sitemap;
  add({
    id: 'sitemap', group: 'crawlability', title: L('XML sitemap', 'XML site haritası'), weight: 5,
    status: sm.reachable && sm.declared.length ? 'pass' : sm.reachable ? 'warn' : 'fail',
    detail: sm.reachable
      ? L(`Sitemap reachable at ${sm.url}${sm.urlCount !== null ? ` (${sm.urlCount} URLs)` : ''}${sm.declared.length ? '' : ', but not declared in robots.txt'}.`, `Site haritası açılıyor: ${sm.url}${sm.urlCount !== null ? ` (${sm.urlCount} adres)` : ''}${sm.declared.length ? '' : ', ama robots.txt’te tanımlı değil'}.`)
      : sm.declared.length ? L(`Sitemap declared in robots.txt (${sm.declared[0]}) but not reachable.`, `Site haritası robots.txt’te tanımlı (${sm.declared[0]}) ama açılmıyor.`) : L('No sitemap declared in robots.txt and /sitemap.xml not found.', 'robots.txt’te site haritası tanımlı değil, /sitemap.xml de bulunamadı.'),
    fix: L('Publish an XML sitemap of every public page and add a `Sitemap:` line to robots.txt.', 'Herkese açık bütün sayfaların XML site haritasını yayımlayın ve robots.txt’e bir `Sitemap:` satırı ekleyin.'),
  });

  // ---------- content ----------
  const wc = p?.wordCount ?? 0;
  add({
    id: 'ssr_content', group: 'content', title: L('Server-rendered content', 'Sunucuda oluşturulan içerik'), weight: 12,
    status: !p ? 'fail' : wc >= 200 ? 'pass' : wc >= 50 ? 'warn' : 'fail',
    detail: !p ? unreachableDetail
      : wc >= 200 ? L(`${wc} words of text in the server-rendered HTML.`, `Sunucudan gelen HTML’de ${wc} kelimelik metin var.`)
      : L(`Only ${wc} words in the server-rendered HTML${p.spaShell ? ' (empty app shell detected)' : ''} — content may require JavaScript, which most AI crawlers don't execute.`, `Sunucudan gelen HTML’de yalnızca ${wc} kelime var${p.spaShell ? ' (boş uygulama kabuğu görüldü)' : ''}. İçerik JavaScript gerektiriyor olabilir, yapay zekâ botlarının çoğu ise JavaScript çalıştırmaz.`),
    fix: L('Render key content on the server (SSR/SSG or pre-rendering) so crawlers that skip JavaScript see it.', 'Önemli içeriği sunucuda oluşturun (SSR/SSG ya da ön oluşturma), böylece JavaScript çalıştırmayan botlar da görür.'),
  });
  const tl = p?.title.length ?? 0;
  add({
    id: 'title', group: 'content', title: L('Title tag', 'Başlık etiketi'), weight: 4,
    status: !p || !tl ? 'fail' : tl < 10 || tl > 70 ? 'warn' : 'pass',
    detail: !p ? unreachableDetail : !tl ? L('No <title> tag.', '<title> etiketi yok.') : L(`"${p.title}" (${tl} chars${tl > 70 ? ', long' : tl < 10 ? ', short' : ''}).`, `“${p.title}” (${tl} karakter${tl > 70 ? ', uzun' : tl < 10 ? ', kısa' : ''}).`),
    fix: L('Use a 10–70 character title naming the brand and what it does.', 'Markayı ve ne yaptığını söyleyen, 10-70 karakterlik bir başlık kullanın.'),
  });
  const dl = p?.metaDescription.length ?? 0;
  add({
    id: 'meta_description', group: 'content', title: L('Meta description', 'Meta açıklaması'), weight: 4,
    status: !p || !dl ? 'fail' : dl < 50 || dl > 170 ? 'warn' : 'pass',
    detail: !p ? unreachableDetail : !dl ? L('No meta description.', 'Meta açıklaması yok.') : L(`${dl} characters: "${p.metaDescription.slice(0, 120)}${dl > 120 ? '…' : ''}"`, `${dl} karakter: “${p.metaDescription.slice(0, 120)}${dl > 120 ? '…' : ''}”`),
    fix: L('Write a 50–160 character description that states category, audience and key differentiator — AI systems reuse it verbatim.', 'Kategoriyi, hedef kitleyi ve temel farkınızı söyleyen 50-160 karakterlik bir açıklama yazın. Yapay zekâ sistemleri bunu olduğu gibi kullanır.'),
  });
  const h1n = p?.h1.length ?? 0;
  add({
    id: 'h1', group: 'content', title: L('H1 heading', 'H1 başlığı'), weight: 3,
    status: !p || h1n === 0 ? 'fail' : h1n > 1 ? 'warn' : 'pass',
    detail: !p ? unreachableDetail : h1n === 0 ? L('No <h1> in the server-rendered HTML.', 'Sunucudan gelen HTML’de <h1> yok.') : h1n > 1 ? L(`${h1n} H1 headings: ${p.h1.slice(0, 3).map((h) => `"${h}"`).join(', ')}.`, `${h1n} H1 başlığı var: ${p.h1.slice(0, 3).map((h) => `“${h}”`).join(', ')}.`) : `"${p.h1[0]}"`,
    fix: L('Use exactly one descriptive H1 per page.', 'Her sayfada açıklayıcı tek bir H1 kullanın.'),
  });
  add({
    id: 'lang', group: 'content', title: L('Language declared', 'Dil bilgisi'), weight: 2,
    status: p?.lang ? 'pass' : 'warn',
    detail: !p ? unreachableDetail : p.lang ? `<html lang="${p.lang}">` : L('No lang attribute on <html>.', '<html> etiketinde lang özniteliği yok.'),
    fix: L('Add a lang attribute (e.g. <html lang="en">).', 'lang özniteliği ekleyin (örneğin <html lang="tr">).'),
  });
  add({
    id: 'canonical', group: 'content', title: L('Canonical URL', 'Canonical adres'), weight: 2,
    status: p?.canonical ? 'pass' : 'warn',
    detail: !p ? unreachableDetail : p.canonical ? `Canonical: ${p.canonical}` : L('No <link rel="canonical">.', '<link rel="canonical"> yok.'),
    fix: L('Declare a canonical URL so crawlers consolidate duplicates.', 'Botların tekrar eden sayfaları birleştirmesi için canonical adres belirtin.'),
  });

  // ---------- structured data ----------
  const types = p?.schemaTypes ?? [];
  add({
    id: 'schema_present', group: 'structured_data', title: L('Structured data (JSON-LD)', 'Yapısal veri (JSON-LD)'), weight: 5,
    status: !p || !types.length ? 'fail' : p.jsonLdErrors ? 'warn' : 'pass',
    detail: !p ? unreachableDetail
      : !types.length ? L(`No schema.org markup found${p.jsonLdErrors ? ` (${plural(p.jsonLdErrors, 'JSON-LD block')} failed to parse)` : ''}.`, `schema.org işaretlemesi bulunamadı${p.jsonLdErrors ? ` (${p.jsonLdErrors} JSON-LD bloğu okunamadı)` : ''}.`)
      : L(`Types: ${types.slice(0, 10).join(', ')}${p.jsonLdErrors ? `; ${plural(p.jsonLdErrors, 'JSON-LD block')} failed to parse` : ''}.`, `Türler: ${types.slice(0, 10).join(', ')}${p.jsonLdErrors ? `. ${p.jsonLdErrors} JSON-LD bloğu okunamadı` : ''}.`),
    fix: L('Add JSON-LD describing your organization, product and FAQs.', 'Şirketinizi, ürününüzü ve SSS’lerinizi anlatan JSON-LD ekleyin.'),
  });
  const hasOrg = types.some((t) => ORG_TYPES.includes(t));
  add({
    id: 'schema_organization', group: 'structured_data', title: L('Organization schema', 'Organization schema’sı'), weight: 5,
    status: hasOrg ? 'pass' : 'fail',
    detail: !p ? unreachableDetail : hasOrg ? L('Organization markup present.', 'Organization işaretlemesi var.') : L('No Organization markup — AI systems use it to resolve your name, logo, and official profiles (sameAs).', 'Organization işaretlemesi yok. Yapay zekâ sistemleri adınızı, logonuzu ve resmî profillerinizi (sameAs) bununla eşleştirir.'),
    fix: L('Add Organization JSON-LD with name, url, logo, description and sameAs links.', 'name, url, logo, description ve sameAs bağlantılarını içeren Organization JSON-LD ekleyin.'),
  });
  const hasProduct = types.some((t) => PRODUCT_TYPES.includes(t));
  add({
    id: 'schema_product', group: 'structured_data', title: L('Product / SoftwareApplication schema', 'Product / SoftwareApplication schema’sı'), weight: 4,
    status: hasProduct ? 'pass' : 'warn',
    detail: !p ? unreachableDetail : hasProduct ? L(`Product markup present (${types.filter((t) => PRODUCT_TYPES.includes(t)).join(', ')}).`, `Ürün işaretlemesi var (${types.filter((t) => PRODUCT_TYPES.includes(t)).join(', ')}).`) : L('No Product/SoftwareApplication markup describing what you sell.', 'Ne sattığınızı anlatan Product ya da SoftwareApplication işaretlemesi yok.'),
    fix: L('Add Product or SoftwareApplication JSON-LD with category, offers/pricing and aggregateRating where applicable.', 'Kategori, teklif ve fiyat, varsa aggregateRating bilgisiyle Product ya da SoftwareApplication JSON-LD ekleyin.'),
  });
  const hasFaq = types.includes('FAQPage');
  add({
    id: 'schema_faq', group: 'structured_data', title: L('FAQPage schema', 'FAQPage schema’sı'), weight: 3,
    status: hasFaq ? 'pass' : 'warn',
    detail: !p ? unreachableDetail : hasFaq ? L('FAQPage markup present.', 'FAQPage işaretlemesi var.') : L('No FAQPage markup — question/answer content is among the formats AI answers quote most.', 'FAQPage işaretlemesi yok. Soru-yanıt içeriği, yapay zekâ yanıtlarının en çok alıntıladığı biçimlerden biri.'),
    fix: L('Publish an FAQ answering buyer questions and mark it up as FAQPage.', 'Alıcı sorularını yanıtlayan bir SSS yayımlayıp FAQPage olarak işaretleyin.'),
  });
  const og = p?.ogTags ?? {};
  const ogCore = ['og:title', 'og:description', 'og:image'].filter((k) => og[k]);
  add({
    id: 'opengraph', group: 'structured_data', title: L('OpenGraph tags', 'OpenGraph etiketleri'), weight: 2,
    status: ogCore.length === 3 ? 'pass' : ogCore.length ? 'warn' : 'fail',
    detail: !p ? unreachableDetail : ogCore.length === 3 ? L('og:title, og:description and og:image present.', 'og:title, og:description ve og:image var.') : L(`Missing: ${['og:title', 'og:description', 'og:image'].filter((k) => !og[k]).join(', ')}.`, `Eksik: ${['og:title', 'og:description', 'og:image'].filter((k) => !og[k]).join(', ')}.`),
    fix: L('Add og:title, og:description and og:image.', 'og:title, og:description ve og:image ekleyin.'),
  });

  // ---------- AI files ----------
  const l = f.llms;
  add({
    id: 'llms_txt', group: 'ai_files', title: 'llms.txt', weight: 8,
    status: l.found && l.hasTitle ? 'pass' : l.found ? 'warn' : 'fail',
    detail: l.found
      ? L(`${l.url} found (${kb(l.bytes)}, ${plural(l.links, 'link')})${l.hasTitle ? '' : ' but it does not start with a "# Title" line as llmstxt.org specifies'}.`, `${l.url} bulundu (${kb(l.bytes)}, ${l.links} bağlantı)${l.hasTitle ? '' : ' ama llmstxt.org’un istediği gibi “# Başlık” satırıyla başlamıyor'}.`)
      : l.servedHtml ? L(`${l.url} returns an HTML page instead of a markdown file.`, `${l.url} Markdown dosyası yerine HTML sayfası döndürüyor.`) : L(`No llms.txt at ${l.url} (HTTP ${l.status ?? '—'}).`, `${l.url} adresinde llms.txt yok (HTTP ${l.status ?? '-'}).`),
    fix: L('Publish /llms.txt (llmstxt.org): "# Site name", a "> one-line summary", then "## Sections" listing key pages as markdown links.', '/llms.txt yayımlayın (llmstxt.org): “# Site adı”, “> tek satırlık özet”, ardından önemli sayfaları Markdown bağlantısı olarak listeleyen “## Bölümler”.'),
  });
  add({
    id: 'llms_full_txt', group: 'ai_files', title: 'llms-full.txt', weight: 1,
    status: f.llmsFull.found ? 'pass' : 'info',
    detail: f.llmsFull.found ? L(`llms-full.txt found (${kb(f.llmsFull.bytes)}).`, `llms-full.txt bulundu (${kb(f.llmsFull.bytes)}).`) : L('No llms-full.txt (optional: full docs content in one markdown file).', 'llms-full.txt yok (isteğe bağlı: belgelerin tam metni tek bir Markdown dosyasında).'),
    fix: L('Optionally publish /llms-full.txt with the full text of your docs.', 'İsterseniz belgelerinizin tam metniyle /llms-full.txt yayımlayın.'),
  });

  // ---------- performance ----------
  const ms = f.homepage.ms ?? 0;
  add({
    id: 'response_time', group: 'performance', title: L('Response time', 'Yanıt süresi'), weight: 4,
    status: !reachable ? 'fail' : ms < 1000 ? 'pass' : ms < 3000 ? 'warn' : 'fail',
    detail: !reachable ? unreachableDetail : L(`Homepage HTML downloaded in ${ms} ms.`, `Ana sayfanın HTML’i ${ms} ms içinde indi.`),
    fix: L('Keep HTML responses under ~1 s (caching/CDN); AI user-fetchers work under tight time budgets.', 'HTML yanıtlarını yaklaşık 1 saniyenin altında tutun (önbellek/CDN). Kullanıcı isteğiyle gelen yapay zekâ botlarının zamanı kısıtlıdır.'),
  });
  add({
    id: 'html_size', group: 'performance', title: L('HTML size', 'HTML boyutu'), weight: 2,
    status: !reachable ? 'fail' : f.homepage.truncated || f.homepage.bytes > 3 * 1024 * 1024 ? 'fail' : f.homepage.bytes > 1024 * 1024 ? 'warn' : 'pass',
    detail: !reachable ? unreachableDetail : L(`HTML is ${kb(f.homepage.bytes)}${f.homepage.truncated ? ' (truncated at the audit limit)' : ''}.`, `HTML ${kb(f.homepage.bytes)}${f.homepage.truncated ? ' (denetim sınırında kesildi)' : ''}.`),
    fix: L('Keep HTML under 1 MB; inline data blobs push content past crawler size limits.', 'HTML’i 1 MB’nin altında tutun. Sayfaya gömülü veri blokları içeriği botların boyut sınırının dışına iter.'),
  });

  return checks;
}

const FACTOR: Record<CheckStatus, number | null> = { pass: 1, warn: 0.5, fail: 0, info: null };

/**
 * Gating caps: a site AI can't reach, index or fetch isn't "AI-ready" however polished the rest is.
 * Unreachable homepage ≤ 35, noindex ≤ 45, half or more of AI search/user agents blocked ≤ 55.
 */
export function scoreCap(f: AuditFacts): { cap: number; reason: string } | null {
  const caps: { cap: number; reason: string }[] = [];
  if (f.homepage.status === null || f.homepage.status >= 400) {
    caps.push({ cap: 35, reason: f.homepage.status ? L(`the homepage returns HTTP ${f.homepage.status} to crawlers`, `ana sayfa botlara HTTP ${f.homepage.status} döndürüyor`) : L('the homepage is unreachable', 'ana sayfa açılmıyor') });
  }
  if (f.page?.noindex || /\b(noindex|none)\b/i.test(f.homepage.xRobotsTag)) caps.push({ cap: 45, reason: L('the homepage is marked noindex', 'ana sayfa noindex olarak işaretli') });
  const search = f.robots.agents.filter((a) => a.category === 'search' || a.category === 'user_fetch' || a.category === 'agent');
  const blocked = search.filter((a) => a.allowed === 'blocked').length;
  if (search.length && blocked / search.length >= 0.5) caps.push({ cap: 55, reason: L(`robots.txt blocks ${blocked} of ${search.length} AI search & user agents`, `robots.txt ${search.length} yapay zekâ arama ve kullanıcı botundan ${blocked} tanesini engelliyor`) });
  return caps.sort((a, b) => a.cap - b.cap)[0] ?? null;
}

/** Weighted score 0..100 ('info' checks don't count), limited by `cap`. */
export function scoreChecks(checks: AuditCheck[], cap = 100): number {
  let total = 0;
  let got = 0;
  for (const c of checks) {
    const f = FACTOR[c.status];
    if (f === null) continue;
    total += c.weight;
    got += c.weight * f;
  }
  return Math.min(cap, total ? Math.round((got / total) * 100) : 0);
}
