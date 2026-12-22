// Reads one cited page (HTML → facts): what kind of page it is, when it was updated and which tracked entities it names.
import * as cheerio from 'cheerio';
import type { CitedPageEntity, CitedPageType, Project } from '../../../shared/types.ts';
import { analyzeHtml } from '../audit/page.ts';
import { normalizeDomain } from './citations.ts';
import { detectMentions, trackedEntities } from './entities.ts';

export const REVIEW_SITES = ['g2.com', 'capterra.com', 'trustpilot.com', 'getapp.com', 'softwareadvice.com', 'trustradius.com', 'gartner.com', 'producthunt.com', 'doktortakvimi.com', 'doktorsitesi.com'];
/** Pages there are complaints about one company. */
export const COMPLAINT_SITES = ['sikayetvar.com'];
/** Shops and price comparison: pages there are product listings. */
export const MARKETPLACES = ['amazon.com', 'amazon.com.tr', 'trendyol.com', 'hepsiburada.com', 'n11.com', 'akakce.com', 'cimri.com', 'epey.com'];
export const COMMUNITY_SITES = ['reddit.com', 'quora.com', 'stackoverflow.com', 'news.ycombinator.com', 'stackexchange.com', 'eksisozluk.com', 'kizlarsoruyor.com', 'forum.donanimhaber.com', 'r10.net'];
export const VIDEO_SITES = ['youtube.com', 'vimeo.com'];
export const onSite = (domain: string, sites: string[]) => sites.some((s) => domain === s || domain.endsWith(`.${s}`));

export interface PageFacts {
  title: string;
  pageType: CitedPageType;
  wordCount: number;
  /** 'YYYY-MM-DD' the page says it was last updated (or published), when it says so. */
  updatedOn: string | null;
  entities: CitedPageEntity[];
  /** False when the text may be incomplete (script-rendered, very short, cut off): absence can't be concluded. */
  complete: boolean;
}

/** Below this many words a page is likely a consent wall, a captcha or a script-rendered shell. */
const MIN_WORDS = 120;
const MAX_TEXT = 300_000;

const COMPARISON_RE = /\bvs\b|\bversus\b|\bcompar(?:e|ed|ison|ing)\b|karşılaştır/iu;
const LIST_RE = /\b(?:best|top)\b|\balternatives?\b|^\s*\d{1,3}\s+\S|(?<!\p{L})en iyi(?!\p{L})|alternatif/iu;

export function pageTypeOf(url: string, title: string, schemaTypes: string[] = []): CitedPageType {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'other';
  }
  const domain = normalizeDomain(u.hostname);
  if (onSite(domain, VIDEO_SITES)) return 'video';
  if (onSite(domain, COMMUNITY_SITES) || schemaTypes.some((t) => /^(DiscussionForumPosting|QAPage)$/.test(t))) return 'forum';
  if (onSite(domain, COMPLAINT_SITES)) return 'review_profile';
  if (u.pathname.replace(/\/+$/, '') === '') return 'home';
  const words = `${title} ${decodeURIComponentSafe(u.pathname).replace(/[-_/]+/g, ' ')}`;
  if (COMPARISON_RE.test(words)) return 'comparison';
  if (LIST_RE.test(title) || LIST_RE.test(words)) return 'list';
  if (onSite(domain, REVIEW_SITES)) return 'review_profile';
  if (onSite(domain, MARKETPLACES)) return 'product';
  if (schemaTypes.some((t) => /Article$|^BlogPosting$/.test(t)) || /\/(?:blog|news|articles?|guides?|haber)\//i.test(u.pathname)) return 'article';
  if (schemaTypes.some((t) => /^(Product|SoftwareApplication|WebApplication)$/.test(t)) || /\/(?:pricing|products?|features?|fiyat\w*|urun\w*)(?:\/|$)/i.test(u.pathname)) return 'product';
  return 'other';
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** First value of any of `keys` in parsed JSON-LD (nested objects included). */
function findJsonLd(node: unknown, key: string, depth = 0): string | null {
  if (depth > 5 || node === null || typeof node !== 'object') return null;
  const own = Array.isArray(node) ? undefined : (node as Record<string, unknown>)[key];
  if (typeof own === 'string') return own;
  for (const v of Object.values(node)) {
    const hit = findJsonLd(v, key, depth + 1);
    if (hit) return hit;
  }
  return null;
}

/** A plausible page date as 'YYYY-MM-DD', else null. */
function toDay(raw: string | null | undefined): string | null {
  const t = raw ? Date.parse(raw) : NaN;
  if (!Number.isFinite(t) || t < Date.UTC(1995, 0, 1) || t > Date.now() + 2 * 86_400_000) return null;
  return new Date(t).toISOString().slice(0, 10);
}

function updatedOn($: cheerio.CheerioAPI): string | null {
  const meta = (name: string) => $(`meta[property="${name}"], meta[name="${name}"], meta[itemprop="${name}"]`).first().attr('content');
  const blocks: unknown[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      blocks.push(JSON.parse($(el).text()));
    } catch {
      // Malformed JSON-LD is common; the other signals still apply.
    }
  });
  return toDay(meta('article:modified_time')) ?? toDay(meta('og:updated_time')) ?? toDay(findJsonLd(blocks, 'dateModified'))
    ?? toDay(meta('article:published_time')) ?? toDay(findJsonLd(blocks, 'datePublished')) ?? toDay($('time[datetime]').first().attr('datetime'));
}

const BLOCKS = 'p,div,li,td,th,dt,dd,tr,h1,h2,h3,h4,h5,h6,section,article,blockquote,figcaption,pre,option,button';

/** Facts about a cited page. `url` is the address after redirects. */
export function readSourcePage(html: string, url: string, project: Project, truncated = false): PageFacts {
  const page = analyzeHtml(html, url);
  const $ = cheerio.load(html);
  const updated = updatedOn($);
  // Site chrome names companies the page itself doesn't talk about (menus, sponsor strips, related links).
  $('head, script, style, noscript, template, svg, iframe, nav, footer, aside, [role="navigation"], [role="contentinfo"]').remove();

  const tracked = trackedEntities(project);
  const linked = new Set<string>();
  $('a[href]').each((_, el) => {
    let host = '';
    try {
      host = normalizeDomain(new URL($(el).attr('href') ?? '', url).hostname);
    } catch {
      return;
    }
    for (const e of tracked) {
      const own = normalizeDomain(e.domain);
      if (own && (host === own || host.endsWith(`.${own}`))) linked.add(e.key);
    }
  });

  // Names are matched on word boundaries, so text of neighbouring elements must not run together. Logos count by alt text.
  $('br').replaceWith('\n');
  $('img[alt]').each((_, el) => void $(el).replaceWith($('<span>').text(` ${$(el).attr('alt')} `)));
  $(BLOCKS).append('\n');
  $('a, span').append(' ');
  const full = $('body').text().replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n');
  const text = full.slice(0, MAX_TEXT);
  const title = (page.title || page.h1[0] || '').replace(/\s+/g, ' ').trim().slice(0, 200);

  const found = new Map(detectMentions(`${title}\n${text}`, tracked).map((m) => [m.entity.key, m.count]));
  const entities = tracked
    .filter((e) => found.has(e.key) || linked.has(e.key))
    .map((e): CitedPageEntity => ({ key: e.key, name: e.name, count: found.get(e.key) ?? 0, linked: linked.has(e.key) }));
  return {
    title, pageType: pageTypeOf(url, title, page.schemaTypes), wordCount: page.wordCount, updatedOn: updated, entities,
    complete: !truncated && full.length <= MAX_TEXT && !page.spaShell && page.wordCount >= MIN_WORDS,
  };
}
