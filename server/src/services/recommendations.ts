// Plan: rule-based, prioritized recommendations with stable keys. User status lives in recommendation_state.
import { createHash } from 'node:crypto';
import { pageKey } from '../analysis/citations.ts';
import { all, daysAgo, get, nowIso, parseJson, run } from '../db/index.ts';
import { missedPages, rangeFor } from '../crawlers/overview.ts';
import { COMMUNITY_SITES, COMPLAINT_SITES, MARKETPLACES, onSite, REVIEW_SITES, VIDEO_SITES } from '../analysis/source-page.ts';
import type { CitedPage, EngineId, Project, Recommendation, RecommendationOutcome, RecStatus, ReportPage, SourceType } from '../../../shared/types.ts';
import { citationsComparable } from './citation-rule.ts';
import { recordEvent } from './events.ts';
import { pageNames } from './source-pages.ts';
import { marginPoints } from './stats.ts';
import { computeDiagnosis, ENGINE_NAMES, entityStats, negativeThemes, num, pct, plural, type DiagnosisContext, type InsightData } from './diagnose.ts';

type Rec = Omit<Recommendation, 'status'>;

const ENGINE_ADVICE: Record<EngineId, { category: Rec['category']; advice: string }> = {
  chatgpt: { category: 'technical', advice: 'ChatGPT search pulls web results largely from Bing. Verify the site in Bing Webmaster Tools, submit your sitemap, enable IndexNow so new pages are picked up fast, and keep OAI-SearchBot and ChatGPT-User allowed in robots.txt.' },
  gemini: { category: 'technical', advice: 'Gemini and Google AI Overviews build on Google Search. Check index coverage in Google Search Console, fix excluded pages, add structured data, and earn mentions on the sources Google ranks for your category. (Google-Extended only controls training, not Search.)' },
  perplexity: { category: 'content', advice: 'Perplexity favors fresh, well-cited pages. Update key pages with dates, concrete numbers and outbound citations, publish comparison and "best X" content, keep PerplexityBot/Perplexity-User allowed, and get covered by the sources Perplexity cites.' },
  claude: { category: 'technical', advice: "Claude's web search relies on Brave Search. Make sure your key pages appear in Brave (search.brave.com), allow Claude-SearchBot and Claude-User in robots.txt, and publish clear, factual pages Claude can quote." },
  grok: { category: 'sources', advice: 'Grok leans on X (Twitter) posts and live web results. Publish product news, comparisons and customer proof on X from the company and team accounts, and keep pages crawlable.' },
  deepseek: { category: 'sources', advice: 'DeepSeek answers mostly from training data. Make sure your positioning is repeated consistently on widely crawled third-party sites (reviews, wikis, forums) and that training crawlers like CCBot can read your own pages.' },
};

const SKIP_OUTREACH = ['wikipedia.org', 'wikidata.org'];

const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'general';
const quote = (s: string, n = 90) => `"${s.length > n ? `${s.slice(0, n - 1)}…` : s}"`;
const capPriority = (x: number, max = 99) => Math.max(1, Math.min(max, Math.round(x)));

/** Fewer answers than this citing a page is too little to act on it. */
const PAGE_MIN_ANSWERS = 3;
const STALE_DAYS = 365;

interface CitedUrl { url: string; domain: string; title: string; competitorId: string | null; responses: number; withoutBrand: number; prompts: string[]; page: CitedPage | undefined }

/** Cited URLs of one owner type, most cited first; `prompts` are the ones they are cited for, most often first. */
function citedUrls(data: InsightData, sourceType: SourceType): CitedUrl[] {
  const byUrl = new Map<string, CitedUrl & { byPrompt: Map<string, number> }>();
  for (const r of data.responses) {
    const named = (data.mentions.get(r.id) ?? []).some((m) => m.key === 'brand');
    for (const c of data.citations.get(r.id) ?? []) {
      if (c.sourceType !== sourceType) continue;
      let u = byUrl.get(c.url);
      if (!u) {
        const page = data.pages.get(c.url);
        u = { url: c.url, domain: c.domain, title: page?.title || c.title || c.domain, competitorId: c.competitorId, responses: 0, withoutBrand: 0, prompts: [], page, byPrompt: new Map() };
        byUrl.set(c.url, u);
      }
      u.responses++;
      if (!named) u.withoutBrand++;
      u.byPrompt.set(r.promptId, (u.byPrompt.get(r.promptId) ?? 0) + 1);
    }
  }
  return [...byUrl.values()]
    .map(({ byPrompt, ...u }) => ({ ...u, prompts: [...byPrompt.entries()].sort((a, b) => b[1] - a[1]).map(([pid]) => pid) }))
    .sort((a, b) => b.responses - a.responses || a.url.localeCompare(b.url));
}

/** Competitors a page names in its text. */
const rivalsOn = (page: CitedPage | undefined) => (page?.entities ?? []).filter((e) => e.key !== 'brand' && e.count > 0).sort((a, b) => b.count - a.count).map((e) => e.name);
const nameList = (names: string[]) => (names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(names.length === 2 ? ' and ' : ', '));
const pageLine = (p: CitedUrl) => `${quote(p.title)} (${p.url}) — cited in ${plural(p.responses, 'answer')}${p.page?.updatedOn ? `, updated ${p.page.updatedOn}` : ''}`;
const isHome = (url: string) => new URL(url).pathname.replace(/\/+$/, '') === '';

interface State { rec_key: string; status: RecStatus; updated_at: string; snapshot_json: string | null }
type Statuses = Map<string, RecStatus>;
const isHandled = (s: RecStatus | undefined) => s === 'done' || s === 'dismissed';
/** Key of an action about one page: "outreach:site.com:1a2b3c4d5e". */
const pageRecKey = (group: string, url: string) => `${group}:${createHash('sha256').update(pageKey(url)).digest('hex').slice(0, 10)}`;
/**
 * The pages of a group to list actions for: the most-cited one nobody has dealt with, plus those done or dismissed
 * (listed so that can be undone). Dealing with one page brings up the next.
 */
function pagesToList(group: string, pages: CitedUrl[], statuses: Statuses): CitedUrl[] {
  const handled = pages.filter((p) => isHandled(statuses.get(pageRecKey(group, p.url))));
  const next = pages.find((p) => !handled.includes(p));
  return next ? [next, ...handled] : handled;
}

/** Pages on competitors' sites that carry answers without the brand → publish something better. */
function rivalPageRules({ data }: DiagnosisContext, statuses: Statuses, out: Rec[]): void {
  const B = data.project.name;
  const best = new Map<string, CitedUrl[]>();
  for (const p of citedUrls(data, 'competitor')) {
    if (!p.competitorId || p.withoutBrand < PAGE_MIN_ANSWERS || isHome(p.url)) continue;
    best.set(p.competitorId, [...(best.get(p.competitorId) ?? []), p]);
  }
  const top = [...best.entries()].sort((a, b) => b[1][0]!.withoutBrand - a[1][0]!.withoutBrand).slice(0, 3);
  for (const p of top.flatMap(([competitorId, pages]) => pagesToList(`rival-page:${competitorId}`, pages, statuses))) {
    const name = data.entities.find((e) => e.key === p.competitorId)?.name;
    if (!name) continue;
    const topic = data.prompts.get(p.prompts[0] ?? '')?.topic;
    out.push({
      key: pageRecKey(`rival-page:${p.competitorId}`, p.url),
      title: `Publish a better page than ${name}'s ${quote(p.title, 70)}`,
      description: `AI answers cite this ${name} page for questions where ${B} isn't named. Publish a page that answers the same questions more completely: a direct answer first, current numbers, a fair comparison and a visible date.`,
      category: 'content', impact: p.withoutBrand >= 10 ? 'high' : 'medium', effort: 'medium',
      priority: capPriority(54 + 2 * Math.min(p.withoutBrand, 15), 84),
      driver: 'content_coverage',
      evidence: [
        `${pageLine(p)}, ${num(p.withoutBrand)} without ${B}${p.page?.wordCount ? `; ${num(p.page.wordCount)} words` : ''}`,
        `Cited for: ${p.prompts.slice(0, 3).map((pid) => quote(data.prompts.get(pid)?.text ?? '', 60)).join(', ')}`,
      ],
      relatedPromptIds: p.prompts.slice(0, 10),
      ...(topic ? { draft: { kind: 'content_brief' as const, params: { topic } } } : {}),
    });
  }
}

const MAX_OPEN_REFRESH = 3;
/** A page refreshed this long ago can need it again; a new key brings it back as a new action. */
const REFRESH_AGAIN_DAYS = 180;
function refreshKey(url: string, states: Map<string, State>): string {
  const base = pageRecKey('refresh-page', url);
  const again = daysAgo(REFRESH_AGAIN_DAYS);
  let key = base;
  for (let n = 2; states.get(key)?.status === 'done' && states.get(key)!.updated_at < again; n++) key = `${base}:${n}`;
  return key;
}

/** Own pages AI already cites that are out of date or losing citations → refresh them. */
function ownPageRules({ data }: DiagnosisContext, states: Map<string, State>, out: Rec[]): void {
  const now = new Map(citedUrls(data, 'own').map((p) => [p.url, p]));
  const prevFrom = daysAgo(2 * data.days - 1);
  // The same active prompts as the current window, so a removed prompt doesn't read as a lost citation.
  const prevAnswers = get<{ n: number }>(
    `SELECT COUNT(*) n FROM responses r JOIN prompts p ON p.id = r.prompt_id AND p.active = 1
     WHERE r.project_id = ? AND r.day >= ? AND r.day < ? AND r.error IS NULL`, [data.project.id, prevFrom, data.from])?.n ?? 0;
  const prev = !citationsComparable(prevFrom) || prevAnswers < 20 || data.responses.length < 20 ? [] : all<{ url: string; title: string; n: number }>(
    `SELECT c.url, MAX(c.title) title, COUNT(DISTINCT c.response_id) n FROM citations c JOIN prompts p ON p.id = c.prompt_id AND p.active = 1
     WHERE c.project_id = ? AND c.source_type = 'own' AND c.retrieved = 0 AND c.day >= ? AND c.day < ? GROUP BY c.url HAVING n >= 5`, [data.project.id, prevFrom, data.from]);

  type Issue = { url: string; title: string; weight: number; line: string; losing: boolean; prompts: string[] };
  const issues = new Map<string, Issue>();
  for (const p of prev) {
    const cur = now.get(p.url);
    const before = p.n / prevAnswers;
    const after = (cur?.responses ?? 0) / data.responses.length;
    // Halved, and by more than the two periods' margins of error.
    const margin = Math.hypot(marginPoints(p.n, prevAnswers) ?? 100, marginPoints(cur?.responses ?? 0, data.responses.length) ?? 100);
    if (after > before / 2 || (before - after) * 100 < margin) continue;
    const title = cur?.title || p.title || p.url;
    issues.set(p.url, {
      url: p.url, title, weight: p.n, losing: true, prompts: cur?.prompts ?? [],
      line: `${quote(title)} (${p.url}) — cited in ${pct(after)} of answers, down from ${pct(before)} in the ${data.days} days before`,
    });
  }
  const staleBefore = daysAgo(STALE_DAYS);
  for (const p of now.values()) {
    if (issues.has(p.url) || p.responses < PAGE_MIN_ANSWERS || !p.page?.updatedOn || p.page.updatedOn >= staleBefore) continue;
    issues.set(p.url, { url: p.url, title: p.title, weight: p.responses, line: pageLine(p), losing: false, prompts: p.prompts });
  }
  let open = 0;
  for (const i of [...issues.values()].sort((x, y) => Number(y.losing) - Number(x.losing) || y.weight - x.weight)) {
    const key = refreshKey(i.url, states);
    if (!isHandled(states.get(key)?.status) && ++open > MAX_OPEN_REFRESH) continue;
    out.push({
      key,
      title: `Refresh ${quote(i.title, 70)}`,
      description: `AI answers cite this page on your site, but ${i.losing ? 'less often than before' : "it hasn't been updated in over a year"}. Update the facts, numbers and examples, show the new date on the page, and set dateModified and the sitemap's lastmod.`,
      category: 'content', impact: i.losing ? 'high' : 'medium', effort: 'low',
      priority: capPriority((i.losing ? 66 : 58) + Math.min(i.weight, 16), 84),
      driver: 'source_authority',
      evidence: [i.line],
      relatedPromptIds: i.prompts.slice(0, 10),
      page: { url: i.url, own: true },
    });
  }
}

/** The pages outside the brand's site that AI answers cite most, and who they name (for reports). */
export function mostCitedPages(data: InsightData, limit: number): ReportPage[] {
  return [...citedUrls(data, 'third_party'), ...citedUrls(data, 'competitor')]
    .sort((a, b) => b.responses - a.responses || a.url.localeCompare(b.url)).slice(0, limit)
    .map((p) => ({
      url: p.url, title: p.title, domain: p.domain, competitorId: p.competitorId, answers: p.responses,
      namesBrand: pageNames(p.page, 'brand'), rivals: rivalsOn(p.page),
    }));
}

function contentRules(ctx: DiagnosisContext, statuses: Statuses, out: Rec[]): void {
  const { data, brand, competitors, diagnosis } = ctx;
  const B = data.project.name;
  const respById = new Map(data.responses.map((r) => [r.id, r]));

  // 1) Lost prompts → comparison page per winning competitor.
  const byWinner = new Map<string, typeof diagnosis.lostPrompts>();
  for (const lp of diagnosis.lostPrompts) byWinner.set(lp.winner, [...(byWinner.get(lp.winner) ?? []), lp]);
  for (const [winner, lost] of byWinner) {
    const comp = data.project.competitors.find((c) => c.name === winner);
    const cStats = competitors.find((c) => c.stats.entity.name === winner);
    if (!comp) continue;
    const mustWin = lost.some((l) => data.prompts.get(l.promptId)?.tier === 'must_win');
    out.push({
      key: `compare:${comp.id}`,
      title: `Publish a ${B} vs ${winner} comparison page`,
      description: `${winner} wins ${plural(lost.length, 'prompt')} where ${B} is barely mentioned. A fair, specific comparison page (ideal customer, pricing, features, migration) gives AI assistants a first-party source to cite when people compare the two.`,
      category: 'content', impact: 'high', effort: 'medium',
      priority: capPriority(62 + 6 * Math.min(lost.length, 4) + (mustWin ? 10 : 0), 95),
      driver: 'content_coverage',
      evidence: [
        ...lost.slice(0, 3).map((l) => `${quote(l.text)} — ${winner} ${pct(l.winnerVisibility)} vs ${B} ${pct(l.brandVisibility)}`),
        ...(cStats ? [`Overall visibility (last ${data.days} days): ${winner} ${pct(cStats.stats.visibility)} vs ${B} ${pct(brand.stats.visibility)}`] : []),
      ],
      relatedPromptIds: lost.map((l) => l.promptId),
      draft: { kind: 'comparison_page', params: { competitorId: comp.id, promptIds: lost.map((l) => l.promptId).join(',') } },
    });
  }

  // 2) High-share third-party domains that cite competitors but rarely the brand → get featured.
  const dom = new Map<string, { resp: number; brand: number; comp: Map<string, number>; prompts: Map<string, number>; cites: number }>();
  let totalCites = 0;
  for (const r of data.responses) {
    const cites = data.citations.get(r.id) ?? [];
    totalCites += cites.length;
    const mentionedKeys = new Set((data.mentions.get(r.id) ?? []).map((m) => m.key));
    for (const c of cites) {
      if (c.sourceType !== 'third_party') continue;
      const d = dom.get(c.domain) ?? { resp: 0, brand: 0, comp: new Map(), prompts: new Map(), cites: 0 };
      d.cites++;
      dom.set(c.domain, d);
    }
    for (const domain of new Set(cites.filter((c) => c.sourceType === 'third_party').map((c) => c.domain))) {
      const d = dom.get(domain)!;
      d.resp++;
      d.prompts.set(r.promptId, (d.prompts.get(r.promptId) ?? 0) + 1);
      if (mentionedKeys.has('brand')) d.brand++;
      for (const k of mentionedKeys) if (k !== 'brand') d.comp.set(k, (d.comp.get(k) ?? 0) + 1);
    }
  }
  // Page test: a page that was read, names a competitor and not the brand. A profile or product page is about one
  // company, so leaving the brand out is no gap there.
  const pageGaps = new Map<string, CitedUrl[]>();
  for (const p of citedUrls(data, 'third_party')) {
    if (p.responses < PAGE_MIN_ANSWERS || pageNames(p.page, 'brand') !== false || !rivalsOn(p.page).length || onSite(p.domain, [...SKIP_OUTREACH, ...VIDEO_SITES])) continue;
    if (p.page?.pageType === 'review_profile' || p.page?.pageType === 'product') continue;
    pageGaps.set(p.domain, [...(pageGaps.get(p.domain) ?? []), p]);
  }
  // Relative test: the domain under-indexes for the brand and a competitor clearly out-appears it there.
  const outreach = [...dom.entries()]
    .filter(([domain]) => !onSite(domain, SKIP_OUTREACH))
    .map(([domain, d]) => {
      const [bestKey, bestN] = [...d.comp.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
      const brandRate = d.resp ? d.brand / d.resp : 0;
      const bestRate = d.resp ? bestN / d.resp : 0;
      return { domain, d, share: totalCites ? d.cites / totalCites : 0, brandRate, bestKey, bestRate, gap: bestRate - brandRate, pages: pageGaps.get(domain) ?? [] };
    })
    .map((x) => ({ ...x, underIndexed: x.share >= 0.03 && x.d.resp >= 5 && x.brandRate < brand.stats.visibility && x.gap >= 0.05 }))
    .filter((x) => x.pages.length > 0 || x.underIndexed)
    // A page known to leave the brand out is a surer target than a domain that merely under-indexes.
    .sort((a, b) => Number(b.pages.length > 0) - Number(a.pages.length > 0) || (b.pages[0]?.responses ?? 0) - (a.pages[0]?.responses ?? 0) || b.share * b.gap - a.share * a.gap)
    // One action per page known to leave the brand out, else one for the site. A site someone is already working on,
    // or dismissed, stays one action.
    .flatMap((o) => {
      const group = `outreach:${o.domain}`;
      const site = statuses.get(group);
      if (site === 'dismissed' && !o.underIndexed) return [];
      const perPage = o.pages.length > 0 && !(o.underIndexed && (site === 'in_progress' || site === 'dismissed'));
      const targets: (CitedUrl | undefined)[] = perPage ? pagesToList(group, o.pages, statuses) : [undefined];
      return targets.map((target) => ({ ...o, target, key: target ? pageRecKey(group, target.url) : group }));
    });
  // Five open ones at a time; those done or dismissed don't use up a place.
  const open = new Set(outreach.filter((o) => !isHandled(statuses.get(o.key))).slice(0, 5));
  for (const o of outreach.filter((x) => open.has(x) || isHandled(statuses.get(x.key)))) {
    const cName = data.entities.find((e) => e.key === o.bestKey)?.name ?? 'competitors';
    const topPrompts = [...o.d.prompts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([pid]) => pid);
    const review = onSite(o.domain, REVIEW_SITES);
    const community = onSite(o.domain, COMMUNITY_SITES);
    const video = onSite(o.domain, VIDEO_SITES);
    const complaints = onSite(o.domain, COMPLAINT_SITES);
    const shop = onSite(o.domain, MARKETPLACES);
    const { target } = o;
    const listed = target ? [] : citedUrls(data, 'third_party').filter((p) => p.domain === o.domain && pageNames(p.page, 'brand') === true);
    const how = review ? `Claim and complete your profile, refresh screenshots and pricing, and run a review campaign so AI answers that lean on ${o.domain} include ${B}.`
      : community ? `Have team members answer relevant threads transparently (disclosing affiliation) — AI assistants quote these discussions directly.`
      : complaints ? `Claim ${B}'s verified brand page, answer every open complaint and mark the resolved ones. Response and resolution rates are public there, and AI assistants repeat them.`
      : shop ? `If ${B} sells products there, complete the listings (attributes, photos, current price and stock) and invite buyers to review them.`
      : video ? `Publish or sponsor walkthroughs and comparison videos — transcripts are cited in AI answers.`
      : target ? `Ask the editor to add ${B}: AI assistants already rely on this page, so an update can reach answers sooner than a new article.`
      : listed.length ? `${B} is already named on ${plural(listed.length, 'page')} cited there, so ask for a stronger entry (current features, pricing, who it suits) rather than an inclusion.`
      : `Pitch an inclusion in their roundups/comparisons or an update to existing articles so answers that rely on it mention ${B}.`;
    out.push({
      key: o.key,
      title: review ? `Strengthen ${B}'s presence on ${o.domain}` : community ? `Join the conversations on ${o.domain}` : video ? `Get ${B} covered in ${o.domain} reviews`
        : complaints ? `Manage ${B}'s complaints page on ${o.domain}` : shop ? `Improve ${B}'s listings on ${o.domain}`
        : target ? `Get ${B} added to ${quote(target.title, 70)} on ${o.domain}`
        : listed.length ? `Improve how ${o.domain} covers ${B}` : `Get ${B} featured on ${o.domain}`,
      description: target
        ? `A page on ${o.domain} that AI answers cite names ${nameList(rivalsOn(target.page))} but not ${B}. ${how}`
        : `${o.domain} accounts for ${pct(o.share)} of all citations in AI answers, and those answers mention ${cName} more often than ${B} (${pct(o.bestRate)} vs ${pct(o.brandRate)}). ${how}`,
      category: 'sources', impact: o.share >= 0.06 || (target?.responses ?? 0) >= 10 ? 'high' : 'medium', effort: 'medium',
      priority: capPriority((target ? 60 : 50) + o.share * 300 + Math.max(0, o.gap) * 60, target ? 92 : 88),
      driver: 'source_authority',
      evidence: [
        ...(target ? [`${pageLine(target)}; names ${nameList(rivalsOn(target.page))}, not ${B}`] : []),
        ...(target && o.pages.length > 1 ? [`${plural(o.pages.length, 'cited page')} on ${o.domain} name competitors but not ${B}`] : []),
        ...listed.slice(0, 2).map((p) => `${pageLine(p)}; already names ${B}`),
        `Cited in ${plural(o.d.resp, 'answer')} (${pct(o.share)} of all citations)`,
        `${B} appears in ${pct(o.brandRate)} of those answers (${pct(brand.stats.visibility)} across all answers); ${cName} in ${pct(o.bestRate)}`,
        `Cited for: ${topPrompts.map((pid) => quote(data.prompts.get(pid)?.text ?? '', 60)).join(', ')}`,
      ],
      relatedPromptIds: target ? target.prompts.slice(0, 10) : topPrompts,
      ...(target ? { page: { url: target.url, own: false } } : {}),
      draft: community || video || complaints || shop ? undefined : { kind: 'outreach_email', params: { domain: o.domain, ...(target ? { url: target.url } : {}) } },
    });
  }

  // 3) Weakest engine with engine-specific advice.
  const engines = [...new Set(data.responses.map((r) => r.engine))]
    .map((e) => ({ e, s: entityStats(data, data.entities[0]!, data.responses.filter((r) => r.engine === e)) }))
    .filter((x) => x.s.responses >= 8)
    .sort((a, b) => a.s.visibility - b.s.visibility);
  const weakest = engines[0];
  const best = engines[engines.length - 1];
  if (weakest && best && best.s.visibility - weakest.s.visibility >= 0.1) {
    const advice = ENGINE_ADVICE[weakest.e];
    const neverOn = [...weakest.s.promptVis.entries()].filter(([, v]) => v.n > 0 && v.m === 0).map(([pid]) => pid);
    out.push({
      key: `engine:${weakest.e}`,
      title: `Improve visibility on ${ENGINE_NAMES[weakest.e]}`,
      description: advice.advice,
      category: advice.category, impact: 'medium', effort: 'medium',
      priority: capPriority(50 + (best.s.visibility - weakest.s.visibility) * 60, 80),
      driver: 'content_coverage',
      evidence: [
        `${ENGINE_NAMES[weakest.e]} mentions ${B} in ${pct(weakest.s.visibility)} of answers vs ${pct(best.s.visibility)} on ${ENGINE_NAMES[best.e]}`,
        ...(neverOn.length ? [`${plural(neverOn.length, 'prompt')} where ${ENGINE_NAMES[weakest.e]} never mentions ${B}, e.g. ${quote(data.prompts.get(neverOn[0]!)?.text ?? '', 70)}`] : []),
      ],
      relatedPromptIds: neverOn.slice(0, 10),
    });
  }

  // 4) Negative sentiment themes → reputation work.
  const s = brand.sent;
  const negShare = s.mentions ? s.negative / s.mentions : 0;
  if (s.mentions >= 5 && s.negative >= 3 && (negShare >= 0.12 || s.score < 50)) {
    const themes = negativeThemes(brand.stats.rows).slice(0, 3);
    const negRows = brand.stats.rows.filter((r) => r.label === 'negative' || r.sentiment <= -0.25);
    const negIds = negRows.map((r) => respById.get(r.responseId)?.promptId).filter((x): x is string => !!x);
    out.push({
      key: 'reputation',
      title: themes.length ? `Address what AI answers criticize: ${themes.map((t) => t.theme).join(', ')}` : `Reduce negative mentions of ${B}`,
      description: `${pct(negShare)} of ${B}'s mentions are negative. AI assistants repeat what reviews and forums say — fix the underlying issue where you can, publish clear first-party answers (pricing page, changelog, support SLAs), and respond to reviews on the sites being cited.`,
      category: 'reputation', impact: negShare >= 0.2 ? 'high' : 'medium', effort: 'high',
      priority: capPriority(45 + negShare * 150, 82),
      driver: 'sentiment',
      evidence: [
        `${num(s.negative)} of ${plural(s.mentions, 'mention')} negative (${pct(negShare)}); sentiment ${s.score}/100`,
        ...(themes.length ? [`Themes: ${themes.map((t) => `${t.theme} (${num(t.count)})`).join(', ')}`] : []),
        ...negRows.slice(0, 2).map((r) => `Example: ${quote(r.context, 140)}`),
      ],
      relatedPromptIds: [...new Set(negIds)].slice(0, 10),
    });
  }

  // 5) How-to prompts with low visibility → FAQ page.
  const howTo = [...brand.stats.promptVis.entries()]
    .filter(([pid, v]) => data.prompts.get(pid)?.intent === 'how_to' && v.n > 0 && v.m / v.n < 0.3)
    .sort((a, b) => a[1].m / a[1].n - b[1].m / b[1].n);
  if (howTo.length) {
    out.push({
      key: 'faq-how-to',
      title: 'Publish an FAQ that answers how-to questions',
      description: `${B} is rarely part of answers to practical "how do I…" questions. A server-rendered FAQ with direct 2–4 sentence answers (and FAQPage schema) is one of the formats AI assistants quote most.`,
      category: 'content', impact: 'medium', effort: 'low',
      priority: capPriority(55 + 3 * howTo.length, 75),
      driver: 'content_coverage',
      evidence: howTo.slice(0, 3).map(([pid, v]) => `${quote(data.prompts.get(pid)?.text ?? '')} — ${B} visible in ${pct(v.m / v.n)}`),
      relatedPromptIds: howTo.map(([pid]) => pid),
      draft: { kind: 'faq_page', params: { promptIds: howTo.map(([pid]) => pid).join(',') } },
    });
  }

  // 6) Lowest-visibility topic → content brief.
  const topics = new Map<string, { n: number; m: number; prompts: string[] }>();
  for (const [pid, v] of brand.stats.promptVis) {
    const t = data.prompts.get(pid)?.topic || 'General';
    const cur = topics.get(t) ?? { n: 0, m: 0, prompts: [] };
    topics.set(t, { n: cur.n + v.n, m: cur.m + v.m, prompts: [...cur.prompts, pid] });
  }
  const weakTopic = [...topics.entries()].filter(([, v]) => v.n >= 4).sort((a, b) => a[1].m / a[1].n - b[1].m / b[1].n)[0];
  if (weakTopic && weakTopic[1].m / weakTopic[1].n < 0.5) {
    const [topic, v] = weakTopic;
    const vis = v.m / v.n;
    const leader = competitors
      .map((c) => {
        let n = 0;
        let m = 0;
        for (const pid of v.prompts) {
          const cv = c.stats.promptVis.get(pid);
          if (cv) (n += cv.n), (m += cv.m);
        }
        return { name: c.stats.entity.name, vis: n ? m / n : 0 };
      })
      .sort((a, b) => b.vis - a.vis)[0];
    out.push({
      key: `brief:${slug(topic)}`,
      title: `Create content for "${topic}"`,
      description: `"${topic}" is ${B}'s weakest topic in AI answers. A focused guide with a clear definition, comparison table, concrete numbers and an FAQ gives assistants something specific to cite.`,
      category: 'content', impact: vis < 0.2 ? 'high' : 'medium', effort: 'medium',
      priority: capPriority(52 + (0.5 - vis) * 40, 78),
      driver: 'content_coverage',
      evidence: [
        `${B} visible in ${pct(vis)} of "${topic}" answers (${plural(v.prompts.length, 'prompt')})${leader ? ` vs ${leader.name} ${pct(leader.vis)}` : ''}`,
        ...v.prompts.slice(0, 2).map((pid) => `Prompt: ${quote(data.prompts.get(pid)?.text ?? '')}`),
      ],
      relatedPromptIds: v.prompts,
      draft: { kind: 'content_brief', params: { topic } },
    });
  }
}

function technicalRules(ctx: DiagnosisContext, project: Project, out: Rec[]): void {
  const audit = ctx.tech.audit;
  const B = project.name;
  if (!audit) {
    out.push({
      key: 'run-audit', title: 'Run an AI-readiness audit',
      description: `Check ${project.domain}'s robots.txt AI rules, llms.txt, structured data and server-rendered content to see what AI crawlers can actually read.`,
      category: 'technical', impact: 'medium', effort: 'low', priority: 72, driver: 'technical_readiness',
      evidence: ['No audit has been run for this site yet'], relatedPromptIds: [],
    });
    return;
  }
  const check = (id: string) => audit.checks.find((c) => c.id === id);
  const failing = (id: string) => {
    const c = check(id);
    return c && (c.status === 'fail' || c.status === 'warn') ? c : null;
  };

  const indexable = check('indexable');
  if (indexable?.status === 'fail' && audit.page.statusCode) {
    out.push({
      key: 'indexable', title: 'Remove noindex from pages you want cited',
      description: 'The homepage tells crawlers not to index it. Search engines and AI search indexes drop noindexed pages, so they can never be cited.',
      category: 'technical', impact: 'high', effort: 'low', priority: 97, driver: 'technical_readiness',
      evidence: [indexable.detail], relatedPromptIds: [],
    });
  }

  const search = audit.robots.agents.filter((a) => a.category === 'search' || a.category === 'user_fetch' || a.category === 'agent');
  const blocked = search.filter((a) => a.allowed === 'blocked');
  const partial = search.filter((a) => a.allowed === 'partial');
  if (blocked.length || partial.length) {
    const list = (blocked.length ? blocked : partial).map((a) => a.agentName);
    out.push({
      key: 'robots-ai-access',
      title: blocked.length ? `Unblock ${list.slice(0, 3).join(', ')}${list.length > 3 ? ` +${list.length - 3}` : ''} in robots.txt` : 'Open your content to AI search agents',
      description: 'These agents fetch pages to cite and link them in AI answers (they are not training crawlers). Blocking them removes your pages from those answers. Allow them explicitly and keep training crawlers as a separate, deliberate choice.',
      category: 'crawlers', impact: 'high', effort: 'low', priority: blocked.length ? 92 : 70, driver: 'technical_readiness',
      evidence: [
        ...(blocked.length ? [`Blocked: ${blocked.map((a) => `${a.agentName} (${a.operator})`).join(', ')}`] : []),
        ...(partial.length ? [`Partially restricted: ${partial.map((a) => a.agentName).join(', ')}`] : []),
      ],
      relatedPromptIds: [],
      draft: { kind: 'robots_txt', params: {} },
    });
  }

  const llms = failing('llms_txt');
  if (llms) {
    out.push({
      key: 'llms-txt', title: llms.status === 'fail' ? 'Publish an llms.txt file' : 'Fix your llms.txt format',
      description: `An llms.txt (llmstxt.org) gives AI agents a curated, markdown map of ${B}'s most important pages — product, pricing, docs and comparisons — so they don't have to guess from navigation.`,
      category: 'technical', impact: 'medium', effort: 'low', priority: 64, driver: 'technical_readiness',
      evidence: [llms.detail], relatedPromptIds: [],
      draft: { kind: 'llms_txt', params: {} },
    });
  }

  const missingSchema = [
    ['schema_organization', 'Organization'],
    ['schema_product', 'SoftwareApplication'],
    ['schema_faq', 'FAQPage'],
  ].filter(([id]) => failing(id!)).map(([, t]) => t!);
  if (missingSchema.length) {
    out.push({
      key: 'schema-jsonld', title: `Add ${missingSchema.join(', ')} structured data`,
      description: 'JSON-LD tells AI systems unambiguously who you are, what you sell and which questions you answer — it is used for entity resolution and quoted in answers.',
      category: 'technical', impact: 'medium', effort: 'low', priority: capPriority(52 + 6 * missingSchema.length), driver: 'technical_readiness',
      evidence: [`Found: ${audit.page.schemaTypes.join(', ') || 'no schema.org types'}`, `Missing: ${missingSchema.join(', ')}`],
      relatedPromptIds: [],
      draft: { kind: 'schema_jsonld', params: { types: ['Organization', 'WebSite', ...missingSchema].filter((t, i, a) => a.indexOf(t) === i).join(',') } },
    });
  }

  const ssr = failing('ssr_content');
  if (ssr && audit.page.statusCode) {
    out.push({
      key: 'ssr-content', title: 'Server-render your key content',
      description: 'Most AI crawlers (GPTBot, ClaudeBot, PerplexityBot) do not execute JavaScript. Content that only appears after client-side rendering is invisible to them — use SSR/SSG or pre-rendering for marketing, pricing and docs pages.',
      category: 'technical', impact: 'high', effort: 'high', priority: ssr.status === 'fail' ? 80 : 60, driver: 'technical_readiness',
      evidence: [ssr.detail], relatedPromptIds: [],
    });
  }

  const sitemap = failing('sitemap');
  if (sitemap) {
    out.push({
      key: 'sitemap', title: sitemap.status === 'fail' ? 'Publish an XML sitemap' : 'Declare your sitemap in robots.txt',
      description: 'A complete sitemap with lastmod dates helps AI search indexes discover new and updated pages quickly.',
      category: 'technical', impact: 'medium', effort: 'low', priority: 46, driver: 'technical_readiness',
      evidence: [sitemap.detail], relatedPromptIds: [],
    });
  }

  const meta = [failing('title'), failing('meta_description')].filter((c) => !!c);
  if (meta.length && audit.page.statusCode) {
    out.push({
      key: 'meta-tags', title: 'Tighten title and meta description',
      description: `AI systems often reuse the title and meta description verbatim to describe ${B}. State the category, audience and key differentiator plainly.`,
      category: 'content', impact: 'low', effort: 'low', priority: 38, driver: 'content_quality',
      evidence: meta.map((c) => `${c.title}: ${c.detail}`), relatedPromptIds: [],
    });
  }
}

async function crawlerRules(ctx: DiagnosisContext, project: Project, out: Rec[]): Promise<void> {
  if (!ctx.tech.tracking) {
    if (!project.isDemo) {
      out.push({
        key: 'install-tracking', title: 'Install AI crawler tracking',
        description: 'See which AI agents (GPTBot, ClaudeBot, PerplexityBot, ChatGPT-User…) read which pages, and which important pages they miss. Add the middleware, Worker or log-shipping snippet from Integrations.',
        category: 'crawlers', impact: 'medium', effort: 'low', priority: 42, driver: 'technical_readiness',
        evidence: ['No crawler events received yet'], relatedPromptIds: [],
      });
    }
    return;
  }
  // Deliberately fixed at 30 days (labelled so in the copy): a week is too short to call a page "never read".
  const missed = await missedPages(project, rangeFor(30));
  if (missed.length >= 3) {
    out.push({
      key: 'crawl-missed-pages', title: `Get ${num(missed.length)}${missed.length >= 50 ? '+' : ''} important ${missed.length === 1 ? 'page' : 'pages'} read by AI crawlers`,
      description: `These pages ${missed[0]?.source === 'sitemap' ? 'are in your sitemap' : 'exist (search engines fetch them)'} but no AI agent requested them in the last 30 days. Link to them from high-traffic pages (home, pricing, docs navigation), keep them in sitemap.xml with lastmod dates, and list them in llms.txt.`,
      category: 'crawlers', impact: 'medium', effort: 'low', priority: capPriority(48 + Math.min(20, missed.length * 2)), driver: 'technical_readiness',
      evidence: [`Not fetched by any AI agent in the last 30 days: ${missed.slice(0, 5).map((m) => m.path).join(', ')}${missed.length > 5 ? ` and ${num(missed.length - 5)} more` : ''}`],
      relatedPromptIds: [],
      draft: { kind: 'llms_txt', params: {} },
    });
  }
}

const STATUS_ORDER: Record<RecStatus, number> = { in_progress: 0, open: 1, done: 2, dismissed: 3 };

const OUTCOME_BEFORE_DAYS = 14;
/** Fewer answers than this since it was marked done is too early to judge. */
const OUTCOME_MIN_ANSWERS = 8;

/**
 * What followed a recommendation marked done: brand visibility on its related prompts (every prompt when it has
 * none) over the 14 days before, and from that day on. Not proof of cause: other changes land in the same weeks.
 */
function outcomeOf(project: Project, rec: Rec, doneAt: string, pages: Map<string, CitedPage>): RecommendationOutcome {
  const doneDay = doneAt.slice(0, 10);
  const beforeFrom = new Date(Date.parse(`${doneDay}T00:00:00Z`) - OUTCOME_BEFORE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const scoped = rec.relatedPromptIds.length > 0;
  const inPrompts = scoped ? ` AND prompt_id IN (${rec.relatedPromptIds.map(() => '?').join(',')})` : '';
  const window = (where: string, days: string[]) =>
    get<{ n: number; b: number | null }>(
      `SELECT COUNT(*) n, SUM(brand_mentioned) b FROM responses WHERE project_id = ? AND error IS NULL AND ${where}${inPrompts}`,
      [project.id, ...days, ...(scoped ? rec.relatedPromptIds : [])],
    ) ?? { n: 0, b: 0 };
  const before = window('day >= ? AND day < ?', [beforeFrom, doneDay]);
  const after = window('day >= ?', [doneDay]);
  const rate = (w: { n: number; b: number | null }) => (w.n ? Math.round(((w.b ?? 0) / w.n) * 10000) / 10000 : null);
  // Citations: of the action's own page, else of the whole site. Only for work that can earn them.
  const ownPage = rec.page?.own ? pageKey(rec.page.url) : null;
  const cited = (where: string, days: string[]) =>
    get<{ n: number }>(
      `SELECT COUNT(DISTINCT response_id) n FROM citations WHERE project_id = ? AND retrieved = 0 AND ${where}${inPrompts}
       AND ${ownPage === null ? "source_type = 'own'" : 'page_key = ?'}`,
      [project.id, ...days, ...(scoped ? rec.relatedPromptIds : []), ...(ownPage === null ? [] : [ownPage])],
    )?.n ?? 0;
  let citations: RecommendationOutcome['citations'];
  if ((rec.category === 'content' || rec.category === 'sources') && before.n && after.n && citationsComparable(beforeFrom)) {
    const cb = cited('day >= ? AND day < ?', [beforeFrom, doneDay]);
    const ca = cited('day >= ?', [doneDay]);
    const margin = Math.hypot(marginPoints(cb, before.n) ?? 100, marginPoints(ca, after.n) ?? 100);
    citations = {
      scope: ownPage === null ? 'site' : 'page', before: cb / before.n, after: ca / after.n,
      inconclusive: after.n < OUTCOME_MIN_ANSWERS || Math.abs(ca / after.n - cb / before.n) * 100 < margin,
    };
  }
  const page = rec.page && !rec.page.own ? pages.get(rec.page.url) : undefined;
  const b = rate(before);
  const a = rate(after);
  const marginB = marginPoints(before.b ?? 0, before.n);
  const marginA = marginPoints(after.b ?? 0, after.n);
  const inconclusive = a === null || b === null || after.n < OUTCOME_MIN_ANSWERS || marginA === null || marginB === null
    || Math.abs(a - b) * 100 < Math.hypot(marginA, marginB);
  return { doneAt, scope: scoped ? 'prompts' : 'all', before: b, after: a, answersBefore: before.n, answersAfter: after.n, inconclusive,
    ...(citations ? { citations } : {}), ...(rec.page && !rec.page.own ? { pageNamesBrand: page && page.readAt > doneAt ? pageNames(page, 'brand') : null } : {}) };
}

/** All recommendations for a project, with stored statuses, sorted (active first, then by priority). */
export async function listRecommendations(project: Project, ctx: DiagnosisContext = computeDiagnosis(project)): Promise<Recommendation[]> {
  const recs: Rec[] = [];
  if (!ctx.data.responses.length) {
    recs.push({
      key: 'run-monitoring', title: 'Run your first check',
      description: 'Collect AI answers for your tracked prompts so visibility, competitors and sources can be measured.',
      category: 'content', impact: 'high', effort: 'low', priority: 90, driver: 'content_coverage',
      evidence: [`No AI answers collected in the last ${ctx.data.days} days`], relatedPromptIds: [],
    });
  }
  const states = new Map(
    all<State>(
      'SELECT rec_key, status, updated_at, snapshot_json FROM recommendation_state WHERE project_id = ?', [project.id]).map((s) => [s.rec_key, s]),
  );
  const statuses: Statuses = new Map([...states].map(([key, s]) => [key, s.status]));
  contentRules(ctx, statuses, recs);
  rivalPageRules(ctx, statuses, recs);
  ownPageRules(ctx, states, recs);
  technicalRules(ctx, project, recs);
  await crawlerRules(ctx, project, recs);

  // A recommendation that worked stops being suggested (its rule no longer fires). Keep it listed as done, as it read
  // when it was marked done, so its outcome can be seen.
  const current = new Set(recs.map((r) => r.key));
  for (const [key, s] of states) {
    const snapshot = s.status === 'done' && !current.has(key) ? parseJson<Rec | null>(s.snapshot_json, null) : null;
    if (snapshot?.key === key) recs.push(snapshot);
  }
  return recs
    .map((r): Recommendation => {
      const s = states.get(r.key);
      return s?.status === 'done' ? { ...r, status: 'done', outcome: outcomeOf(project, r, s.updated_at, ctx.data.pages) } : { ...r, status: s?.status ?? 'open' };
    })
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.priority - a.priority || a.key.localeCompare(b.key));
}

/** Sets a recommendation's status; returns the updated recommendation or null if the key doesn't exist. */
export async function setRecommendationStatus(project: Project, key: string, status: RecStatus, days = 30): Promise<Recommendation | null> {
  const rec = (await listRecommendations(project, computeDiagnosis(project, days))).find((r) => r.key === key);
  if (!rec) return null;
  const { status: was, outcome: _outcome, ...snapshot } = rec;
  if (was === status) return rec;
  const now = nowIso();
  run(
    `INSERT INTO recommendation_state (project_id, rec_key, status, updated_at, snapshot_json) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(project_id, rec_key) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at, snapshot_json = excluded.snapshot_json`,
    [project.id, key, status, now, status === 'done' ? JSON.stringify(snapshot) : null],
  );
  if (status === 'done') recordEvent(project.id, 'recommendation_done', `Done: ${rec.title}`);
  return status === 'done' ? { ...snapshot, status, outcome: outcomeOf(project, snapshot, now, new Map()) } : { ...snapshot, status };
}

/** Moves an open (or never-touched) recommendation to in_progress — called when its draft is generated. */
export function markRecommendationInProgress(projectId: string, key: string): void {
  run(
    `INSERT INTO recommendation_state (project_id, rec_key, status, updated_at) VALUES (?, ?, 'in_progress', ?)
     ON CONFLICT(project_id, rec_key) DO UPDATE SET status = 'in_progress', updated_at = excluded.updated_at
     WHERE recommendation_state.status = 'open'`,
    [projectId, key, nowIso()],
  );
}
