import './setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { all, daysAgo, get, id, insert, nowIso, run, setSetting } from '../src/db/index.ts';
import { saveResponse } from '../src/analysis/persist.ts';
import { extractCitations } from '../src/analysis/citations.ts';
import { pageTypeOf, readSourcePage } from '../src/analysis/source-page.ts';
import { sourceDomainsFor } from '../src/data/sources.ts';
import type { FetchResult } from '../src/audit/http.ts';
import { computeDiagnosis, negativeThemes, type MentionRow } from '../src/services/diagnose.ts';
import { citationsComparable, upgradeCitations } from '../src/services/citation-rule.ts';
import { buildReport } from '../src/services/report.ts';
import { createDraft } from '../src/services/drafts.ts';
import { getOverview, getSources, listResponses } from '../src/services/monitor.ts';
import { addCompetitors, createProject, getProject, listPrompts, updateProject } from '../src/services/projects.ts';
import { listRecommendations, setRecommendationStatus } from '../src/services/recommendations.ts';
import { citedPages, pageNames, pageReadingDone, pageReadingState, readPagesAfterChange, startPageReading, type PageFetcher } from '../src/services/source-pages.ts';
import type { Project } from '../../shared/types.ts';

process.env.SOURCE_PAGES = 'on';

const FILLER = `<p>${'Teams compare tools by price, support and setup time before they decide. '.repeat(20)}</p>`;
const html = (title: string, body: string, head = '') => `<!doctype html><html><head><title>${title}</title>${head}</head><body>${body}${FILLER}</body></html>`;
const response = (url: string, status: number, body: string, contentType = 'text/html'): FetchResult => ({
  ok: status >= 200 && status < 300, status, url, headers: new Headers(), contentType, body, bytes: body.length, truncated: false, ms: 1, error: null,
});
/** Serves the given pages, 404 for the rest, and records what was requested. */
const site = (pages: Record<string, FetchResult>) => {
  const asked: string[] = [];
  const fetcher: PageFetcher = async (url) => {
    asked.push(url);
    return pages[url] ?? response(url, 404, '');
  };
  return { asked, fetcher };
};
const newProject = (name: string) => createProject({
  name, domain: `${name.toLowerCase()}.example.com`, engines: ['chatgpt'], schedule: 'manual',
  competitors: [{ name: 'Rivalo', domain: 'rivalo.example.org' }, { name: 'Otherly', domain: 'otherly.example.org' }],
  prompts: [{ text: 'best crm for small teams?', topic: 'CRM' }],
});
const answer = (project: Project, text: string, urls: string[], opts: { mode?: 'live' | 'simulated'; day?: string } = {}) => {
  const day = opts.day ?? daysAgo(0);
  const runId = id('run');
  insert('runs', { id: runId, project_id: project.id, trigger: 'manual', status: 'completed', engines_json: '["chatgpt"]', total_jobs: 1, done_jobs: 1,
    failed_jobs: 0, error: null, day, started_at: nowIso(), finished_at: nowIso(), mode: 'realtime', reused_jobs: 0 });
  saveResponse({ runId, project, promptId: listPrompts(project.id)[0]!.id, engine: 'chatgpt', day, createdAt: nowIso(),
    answer: { text, citations: urls.map((url) => ({ url: url.replace(' found', ''), title: '', retrieved: url.endsWith(' found') })), model: 'm', mode: opts.mode ?? 'live', latencyMs: 1, error: null } });
};

test('page type from address, title and schema', () => {
  assert.equal(pageTypeOf('https://blog.example/x', '10 best CRM tools in 2026'), 'list');
  assert.equal(pageTypeOf('https://blog.example/x', '2026’nın en iyi CRM yazılımları'), 'list');
  assert.equal(pageTypeOf('https://blog.example/acme-vs-rivalo', 'Which one?'), 'comparison');
  assert.equal(pageTypeOf('https://blog.example/x', 'CRM karşılaştırması'), 'comparison');
  assert.equal(pageTypeOf('https://www.g2.com/products/acme/reviews', 'Acme Reviews'), 'review_profile');
  assert.equal(pageTypeOf('https://www.reddit.com/r/crm/comments/1', 'Best CRM?'), 'forum');
  assert.equal(pageTypeOf('https://notreddit.com/a', 'Hello'), 'other');
  assert.equal(pageTypeOf('https://blog.example/', 'Best CRM'), 'home');
  assert.equal(pageTypeOf('https://blog.example/%E0%A4%A', 'Hello', ['BlogPosting']), 'article');
});

test('names come from the page itself: not its menus, and not run together with neighbours', () => {
  const p = newProject('Acmely');
  const f = readSourcePage(html('Best CRM tools',
    '<nav>Acmely</nav><table><tr><td>Rivalo</td><td>Fast</td></tr></table><img alt="Otherly logo"><footer>Acmely</footer>',
    '<meta property="article:modified_time" content="2025-03-04T10:00:00Z">'), 'https://blog.example/best', p);
  assert.deepEqual(f.entities.map((e) => e.name).sort(), ['Otherly', 'Rivalo']);
  assert.deepEqual([f.pageType, f.updatedOn, f.complete], ['list', '2025-03-04', true]);

  const linked = readSourcePage(html('Tools', '<a href="https://www.acmely.example.com/x">this one</a>'), 'https://blog.example/t', p);
  assert.deepEqual(linked.entities, [{ key: 'brand', name: 'Acmely', count: 0, linked: true }]);
  assert.equal(readSourcePage('<html><body><div id="root"></div></body></html>', 'https://blog.example/s', p).complete, false);
});

test('reads live citations only, honors robots.txt, and claims a missing name only for a fully read page', async () => {
  const p = newProject('Bravely');
  answer(p, 'Rivalo is good.', ['https://a.example/best', 'https://a.example/private/x', 'https://b.example/shell', 'https://c.example/wall', 'https://d.example/old']);
  answer(p, 'Rivalo is good.', ['https://made-up.example/page'], { mode: 'simulated' });
  const { asked, fetcher } = site({
    'https://a.example/robots.txt': response('https://a.example/robots.txt', 200, 'User-agent: *\nDisallow: /private/', 'text/plain'),
    'https://a.example/best': response('https://a.example/best', 200, html('Best CRM tools', '<p>Rivalo leads.</p>')),
    'https://b.example/shell': response('https://b.example/shell', 200, '<html><body><div id="root"></div></body></html>'),
    'https://c.example/wall': response('https://c.example/wall', 403, ''),
  });
  assert.equal(startPageReading(p, { fetcher }), 5);
  assert.equal(startPageReading(p, { fetcher }), 0, 'one pass at a time');
  assert.equal(pageReadingState(p).running, true);
  await pageReadingDone(p.id);

  assert.ok(!asked.some((u) => u.includes('made-up') || u.includes('/private/')));
  const pages = citedPages(p);
  assert.deepEqual(['a.example/best', 'a.example/private/x', 'b.example/shell', 'c.example/wall', 'd.example/old'].map((u) => pages.get(`https://${u}`)?.status),
    ['read', 'blocked', 'partial', 'blocked', 'gone']);
  assert.equal(pageNames(pages.get('https://a.example/best'), 'brand'), false);
  for (const u of ['b.example/shell', 'c.example/wall']) assert.equal(pageNames(pages.get(`https://${u}`), 'brand'), null);
  assert.deepEqual(pageReadingState(p), { running: false, total: 5, read: 2, unreadable: 3 });
  assert.equal(getSources(p.id, { days: 30 }).sources.find((s) => s.domain === 'a.example')?.sampleUrls.find((u) => u.url.endsWith('/best'))?.page?.status, 'read');

  // Fresh pages are left alone; a changed brand makes all of them due again.
  assert.equal(startPageReading(p, { fetcher }), 0);
  updateProject(p.id, { aliases: ['Brave Labs'] });
  const changed = getProject(p.id)!;
  assert.equal(citedPages(changed).size, 0);
  assert.equal(startPageReading(changed, { fetcher }), 5);
  await pageReadingDone(p.id);
});

test('a failing site does not stop the pass, and deleting the project mid-pass is safe', async () => {
  const p = newProject('Charlio');
  answer(p, 'Rivalo.', ['https://boom.example/x', 'https://ok.example/best']);
  await (startPageReading(p, { fetcher: async (url) => {
    if (url === 'https://boom.example/x') throw new Error('boom');
    return url.endsWith('robots.txt') ? response(url, 404, '') : response(url, 200, html('Best', 'Charlio'));
  } }), pageReadingDone(p.id));
  assert.deepEqual([citedPages(p).get('https://boom.example/x')?.status, citedPages(p).get('https://ok.example/best')?.status], ['error', 'read']);

  const gone = newProject('Deltaly');
  answer(gone, 'Rivalo.', ['https://ok.example/best']);
  startPageReading(gone, { fetcher: async (url) => {
    run('DELETE FROM projects WHERE id = ?', [gone.id]);
    return response(url, 200, html('Best', 'x'));
  } });
  await pageReadingDone(gone.id);
  assert.equal(get<{ n: number }>('SELECT COUNT(*) n FROM cited_pages WHERE project_id = ?', [gone.id])!.n, 0);
});

test('page facts become actions, lost-prompt sources and a matching email', async () => {
  const p = newProject('Echoly');
  const list = 'https://mag.example/best-crm';
  const rival = 'https://rivalo.example.org/guides/crm';
  const own = 'https://echoly.example.com/crm-guide';
  for (let i = 0; i < 4; i++) answer(p, 'Rivalo is the best pick.', [list, rival, own]);
  const { fetcher } = site({
    [list]: response(list, 200, html('10 best CRM tools', '<p>Rivalo and Otherly.</p>')),
    [rival]: response(rival, 200, html('CRM guide', '<p>Rivalo</p>')),
    [own]: response(own, 200, html('Our CRM guide', '<p>Echoly</p>', '<meta property="article:modified_time" content="2020-01-01">')),
  });

  const before = await listRecommendations(p);
  assert.ok(!before.some((r) => r.key.startsWith('outreach:mag.example')), 'nothing is claimed about an unread page');
  startPageReading(p, { fetcher });
  await pageReadingDone(p.id);
  const recs = await listRecommendations(p);
  const outreach = recs.find((r) => r.key.startsWith('outreach:mag.example'))!;
  assert.match(outreach.title, /Get Echoly added to "10 best CRM tools"/);
  assert.match(outreach.evidence[0]!, /cited in 4 answers.*names (Rivalo and Otherly|Otherly and Rivalo), not Echoly/);
  assert.match(recs.find((r) => r.key.startsWith('rival-page:'))!.title, /Rivalo's "CRM guide"/);
  assert.match(recs.find((r) => r.key.startsWith('refresh-page:'))!.evidence[0]!, /updated 2020-01-01/);

  const lost = computeDiagnosis(p).diagnosis.lostPrompts[0]!;
  assert.deepEqual(lost.sources.find((s) => s.url === list), {
    url: list, title: '10 best CRM tools', domain: 'mag.example', sourceType: 'third_party', answers: 4, namesBrand: false, namesWinner: true });

  const email = await createDraft(p, outreach.draft!);
  assert.match(email.body, /covers (Rivalo, Otherly|Otherly, Rivalo) but not Echoly/);
  const brief = await createDraft(p, { kind: 'content_brief', params: { topic: 'CRM' } });
  assert.match(brief.body, /### Pages to beat[\s\S]*mag\.example\/best-crm\) — cited 4×/);

  // Once the page names the brand, the action goes away.
  run("UPDATE cited_pages SET entities_json = '[{\"key\":\"brand\",\"name\":\"Echoly\",\"count\":1,\"linked\":false}]' WHERE url = ?", [list]);
  assert.ok(!(await listRecommendations(p)).some((r) => r.key.startsWith('outreach:mag.example')));
});

test('an own page that loses most of its citations is flagged; steady ones are not', async () => {
  const p = newProject('Foxtro');
  const lostPage = 'https://foxtro.example.com/guide';
  const steady = 'https://foxtro.example.com/pricing';
  for (let i = 0; i < 40; i++) answer(p, 'Foxtro.', [lostPage, steady], { day: daysAgo(40) });
  for (let i = 0; i < 40; i++) answer(p, 'Foxtro.', i < 4 ? [lostPage, steady] : [steady]);
  const rec = (await listRecommendations(p)).find((r) => r.key.startsWith('refresh-page:'))!;
  assert.equal(rec.evidence.length, 1);
  assert.match(rec.evidence[0]!, /guide.*cited in 10% of answers, down from 100%/);
});

test('pages only found by a search are shown on the answer and counted nowhere', async () => {
  const p = newProject('Golfo');
  answer(p, 'Rivalo.', ['https://found.example/b found'], { day: daysAgo(1) });
  answer(p, 'Rivalo.', ['https://cited.example/a', 'https://found.example/b found', 'https://golfo.example.com/x found']);
  const view = getSources(p.id, { days: 30 });
  assert.deepEqual([view.sources.map((s) => s.domain), view.totalCitations, view.byType.own, view.retrievedOnly], [['cited.example'], 1, 0, 2]);
  assert.deepEqual(listResponses(p.id, { limit: 5, offset: 0 }).items[0]!.citations.map((c) => c.retrieved), [false, true, true]);
  assert.equal(listResponses(p.id, { limit: 5, offset: 0, citedDomain: 'found.example' }).total, 0);
  assert.deepEqual([...computeDiagnosis(p).data.citations.values()].flat().map((c) => c.domain), ['cited.example']);
  assert.equal(pageReadingState(p).total, 1);
  // A link in the text credits a page the search found.
  assert.equal(extractCitations('See https://found.example/b.', [{ url: 'https://found.example/b', title: '', retrieved: true }], p)[0]!.retrieved, false);
});

test('Turkish projects get local sources, whatever language the industry is typed in; others are unchanged', () => {
  const domains = (industry: string, locale?: { market?: string; language?: string }) => sourceDomainsFor(industry, locale).map((s) => s.domain);
  for (const industry of ['Insurance', 'Sigortacılık', 'SİGORTA']) {
    const d = domains(industry, { market: 'Türkiye' });
    assert.ok(d.includes('sigortam.net') && d.includes('sikayetvar.com'), industry);
  }
  assert.ok(domains('Güzellik ve kozmetik', { market: '', language: 'tr' }).includes('gratis.com'));
  assert.ok(!domains('Insurance', { market: 'DE', language: 'tr' }).includes('sikayetvar.com'));
  assert.deepEqual(domains('Insurance', { market: 'US', language: 'en' }), domains('Insurance'));
  assert.equal(pageTypeOf('https://www.sikayetvar.com/rivalo', 'Rivalo şikayetleri'), 'review_profile');
  assert.equal(pageTypeOf('https://eksisozluk.com/en-iyi-crm--123', 'en iyi crm'), 'forum');
  assert.equal(pageTypeOf('https://www.trendyol.com/x/y-p-1', 'Rivalo X'), 'product');
  assert.ok(computeDiagnosis(createProject({ name: 'Hotelo', domain: 'hotelo.example.com', market: 'TR', industry: 'Sigorta' })).data.domainWeight('tr.wikipedia.org') > 0);
});

test("a rival's own complaint or product page is not a gap, and complaint sites get their own advice", async () => {
  const p = newProject('Indigoly');
  const page = 'https://www.sikayetvar.com/rivalo';
  for (let i = 0; i < 6; i++) answer(p, 'Rivalo.', [page]);
  answer(p, 'Indigoly.', []);
  startPageReading(p, { fetcher: site({ [page]: response(page, 200, html('Rivalo şikayetleri', '<p>Rivalo</p>')) }).fetcher });
  await pageReadingDone(p.id);
  const rec = (await listRecommendations(p)).find((r) => r.key === 'outreach:sikayetvar.com')!;
  assert.equal(rec.title, "Manage Indigoly's complaints page on sikayetvar.com");
  assert.ok(!rec.evidence.some((e) => e.includes('not Indigoly')));
  assert.equal(rec.draft, undefined);
});

test('complaint themes are recognized in Turkish', () => {
  const themes = (context: string, label = 'negative') =>
    negativeThemes([{ responseId: 'r', key: 'brand', name: 'X', position: 1, count: 1, sentiment: label === 'negative' ? -0.6 : 0.5, label, context } satisfies MentionRow]).map((t) => t.theme).sort();
  assert.deepEqual(themes('FİYATLARI yüksek ve müşteri hizmetlerine ulaşmak zor.'), ['pricing', 'support']);
  assert.deepEqual(themes('Uygulama çok yavaş, sık sık hatalar veriyor.'), ['performance', 'reliability']);
  assert.deepEqual(themes('Arayüzü karmaşık, entegrasyonları yetersiz.'), ['ease of use', 'integrations', 'missing features']);
  assert.deepEqual(themes('Hatay şubesi kapalı, ücretsiz sürümü destekliyor.'), []);
  assert.deepEqual(themes('Fiyatı uygun.', 'positive'), []);
});

test('spellings of one address count as one page', () => {
  const p = newProject('Juliety');
  for (const url of ['https://www.mag.example/best/', 'https://mag.example/best', 'http://mag.example/best?utm_source=openai&srsltid=x', 'https://mag.example/best?p=2']) answer(p, 'Rivalo.', [url]);
  const [source] = getSources(p.id, { days: 30 }).sources;
  assert.deepEqual(source!.sampleUrls.map((u) => [u.url, u.count]), [['https://www.mag.example/best/', 3], ['https://mag.example/best?p=2', 1]]);
});

test('older citations are upgraded once, and counts across that day are not compared', async () => {
  const p = newProject('Kilony');
  const own = 'https://kilony.example.com/guide';
  for (let i = 0; i < 25; i++) answer(p, 'Kilony.', [own], { day: daysAgo(40) });
  for (let i = 0; i < 25; i++) answer(p, 'Kilony.', []);
  const losing = async () => (await listRecommendations(getProject(p.id)!)).some((r) => r.key.startsWith('refresh-page:'));
  assert.ok(await losing(), 'a real drop is reported');
  assert.equal(getOverview(p.id, { days: 30 })!.kpis.citations.delta, -25);

  const urls = ['https://a.example/1', 'https://b.example/2', 'https://c.example/3'];
  for (const text of ['Rivalo [1][3].', 'Rivalo [9].', 'Rivalo.', 'Rivalo [1](https://a.example/1) [2].']) answer(p, text, urls);
  run("UPDATE responses SET engine = 'perplexity' WHERE project_id = ? AND text LIKE 'Rivalo%'", [p.id]);
  answer(p, 'Old.', ['https://spell.example/x']);
  // As stored before the change: no key, every spelling kept.
  run("UPDATE citations SET url = 'https://www.spell.example/x/' WHERE url = 'https://spell.example/x'");
  answer(p, 'Old.', ['https://spell.example/x']);
  answer(p, 'Old.', ['https://spell.example/x']);
  run("UPDATE citations SET url = 'https://spell.example/x' WHERE project_id = ? AND url LIKE '%spell.example%' AND id NOT IN (SELECT id FROM citations WHERE url LIKE '%spell.example%' ORDER BY rowid LIMIT 1)", [p.id]);
  run("UPDATE citations SET page_key = ''");

  upgradeCitations();
  assert.deepEqual(all<{ text: string; found: string | null }>(
    `SELECT r.text, group_concat(CASE WHEN c.retrieved = 1 THEN c.position END) found FROM responses r JOIN citations c ON c.response_id = r.id
     WHERE r.project_id = ? AND r.engine = 'perplexity' GROUP BY r.id ORDER BY r.rowid`, [p.id]).map((r) => r.found), ['2', null, null, null]);
  assert.deepEqual(all<{ url: string; n: number }>("SELECT url, COUNT(*) n FROM citations WHERE url LIKE '%spell.example%' GROUP BY url").map((r) => [r.url, r.n]), [['https://spell.example/x', 3]]);
  assert.equal(get<{ n: number }>("SELECT COUNT(*) n FROM citations WHERE page_key = ''")!.n, 0);
  const markers = () => get<{ n: number }>("SELECT COUNT(*) n FROM project_events WHERE project_id = ? AND kind = 'tracking_changed'", [p.id])!.n;
  assert.equal(markers(), 1);
  assert.equal(await losing(), false);
  assert.equal(getOverview(p.id, { days: 30 })!.kpis.citations.delta, null);
  assert.deepEqual([citationsComparable(daysAgo(0)), citationsComparable(daysAgo(-1))], [false, true]);
  upgradeCitations();
  assert.equal(markers(), 1, 'runs once');
  setSetting('CITATIONS_CREDITED_ONLY_SINCE', 'never');
  assert.ok(await losing());
});

test('changing competitors re-reads pages by itself, also in the middle of a pass', async () => {
  const p = newProject('Limaly');
  const page = 'https://mag.example/list';
  answer(p, 'Rivalo.', [page]);
  const pages = { [page]: response(page, 200, html('Tools', '<p>Rivalo, Newly, Lately</p>')) };
  const names = () => citedPages(getProject(p.id)!).get(page)?.entities.map((e) => e.name).sort();
  startPageReading(p, { fetcher: site(pages).fetcher });
  await pageReadingDone(p.id);
  assert.deepEqual(names(), ['Rivalo']);

  const { asked, fetcher } = site(pages);
  addCompetitors(p.id, [{ name: 'Newly' }]);
  readPagesAfterChange(p.id, { delayMs: 5, fetcher });
  assert.equal(pageReadingState(getProject(p.id)!).running, true);
  addCompetitors(p.id, [{ name: 'Lately' }]);
  readPagesAfterChange(p.id, { delayMs: 5, fetcher });
  // Keeps the process alive: the settling timer doesn't.
  await new Promise((resolve) => setTimeout(resolve, 20));
  await pageReadingDone(p.id);
  assert.deepEqual(names(), ['Lately', 'Newly', 'Rivalo']);
  assert.equal(asked.filter((u) => u === page).length, 1, 'edits in a row cause one pass');

  // A change while pages are being requested.
  let changed = false;
  run("UPDATE cited_pages SET tracked_key = '' WHERE project_id = ?", [p.id]);
  startPageReading(getProject(p.id)!, { fetcher: async (url, o) => {
    if (!changed) { changed = true; addCompetitors(p.id, [{ name: 'Compare' }]); }
    return fetcher(url, o);
  } });
  await pageReadingDone(p.id);
  assert.ok(names()?.includes('Lately'), 'the pass started over for the new set');
});

test('finishing or dismissing one page brings up the next on the same site', async () => {
  const p = newProject('Mikely');
  const pages = ['https://mag.example/a', 'https://mag.example/b', 'https://mag.example/c'];
  pages.forEach((url, i) => { for (let n = 0; n < 6 - i; n++) answer(p, 'Rivalo.', [url]); });
  startPageReading(p, { fetcher: site(Object.fromEntries(pages.map((u) => [u, response(u, 200, html(`Page ${u.at(-1)}`, '<p>Rivalo</p>'))]))).fetcher });
  await pageReadingDone(p.id);
  const list = async () => (await listRecommendations(p)).filter((r) => r.key.startsWith('outreach:mag.example')).map((r) => [r.title.match(/"Page (.)"/)?.[1], r.status]);
  const key = async (letter: string) => (await listRecommendations(p)).find((r) => r.title.includes(`"Page ${letter}"`))!.key;
  assert.deepEqual(await list(), [['a', 'open']]);
  await setRecommendationStatus(p, await key('a'), 'done');
  assert.deepEqual(await list(), [['b', 'open'], ['a', 'done']]);
  await setRecommendationStatus(p, await key('b'), 'dismissed');
  assert.deepEqual(await list(), [['c', 'open'], ['a', 'done'], ['b', 'dismissed']]);
  await setRecommendationStatus(p, await key('b'), 'open');
  assert.deepEqual(await list(), [['b', 'open'], ['a', 'done']]);
  // A site dismissed as a whole (before actions were per page) stays dismissed.
  run("INSERT INTO recommendation_state (project_id, rec_key, status, updated_at) VALUES (?, 'outreach:mag.example', 'dismissed', ?)", [p.id, nowIso()]);
  assert.ok(!(await list()).some(([, status]) => status === 'open'));
});

test('each own page is its own action, and one done long ago can come back', async () => {
  const p = newProject('Novembry');
  const urls = ['a', 'b', 'c', 'd'].map((x) => `https://novembry.example.com/${x}`);
  urls.forEach((url, i) => { for (let n = 0; n < 8 - i; n++) answer(p, 'Rivalo.', [url]); });
  startPageReading(p, { fetcher: site(Object.fromEntries(urls.map((u) => [u, response(u, 200, html(`Own ${u.at(-1)}`, '<p>x</p>', '<meta property="article:modified_time" content="2020-01-01">'))]))).fetcher });
  await pageReadingDone(p.id);
  const list = async () => (await listRecommendations(p)).filter((r) => r.key.startsWith('refresh-page:')).map((r) => `${r.title.at(-2)} ${r.status}`);
  assert.deepEqual(await list(), ['a open', 'b open', 'c open']);
  const first = (await listRecommendations(p)).find((r) => r.title.includes('"Own a"'))!;
  await setRecommendationStatus(p, first.key, 'done');
  assert.deepEqual(await list(), ['b open', 'c open', 'd open', 'a done']);
  run("UPDATE recommendation_state SET updated_at = ? WHERE rec_key = ?", [`${daysAgo(200)}T00:00:00.000Z`, first.key]);
  assert.deepEqual(await list(), ['a open', 'b open', 'c open', 'a done']);
});

test('outcomes show citations of the page or site, and whether the page names the brand since', async () => {
  const p = newProject('Oscarly');
  const [own, mag] = ['https://oscarly.example.com/guide', 'https://mag.example/list'];
  const fetcher = (body: string) => site({ [mag]: response(mag, 200, html('Best tools', body)),
    [own]: response(own, 200, html('Guide', '<p>x</p>', '<meta property="article:modified_time" content="2020-01-01">')) }).fetcher;
  for (let i = 0; i < 20; i++) answer(p, 'Rivalo.', i < 4 ? [mag, own] : [mag], { day: daysAgo(12) });
  startPageReading(p, { fetcher: fetcher('<p>Rivalo</p>') });
  await pageReadingDone(p.id);
  const keys = (await listRecommendations(p)).filter((r) => /^(outreach|refresh-page):/.test(r.key)).map((r) => r.key);
  assert.equal(keys.length, 2);
  for (const key of keys) await setRecommendationStatus(p, key, 'done');
  const doneAt = `${daysAgo(5)}T00:00:00.000Z`;
  run('UPDATE recommendation_state SET updated_at = ? WHERE project_id = ?', [doneAt, p.id]);
  run('UPDATE cited_pages SET fetched_at = ? WHERE project_id = ?', [`${daysAgo(9)}T00:00:00.000Z`, p.id]);
  for (let i = 0; i < 20; i++) answer(p, 'Rivalo.', i < 16 ? [mag, own] : [mag]);
  const outcome = async (kind: string) => (await listRecommendations(p)).find((r) => r.key.startsWith(kind))!.outcome!;
  assert.deepEqual((await outcome('refresh-page')).citations, { scope: 'page', before: 0.2, after: 0.8, inconclusive: false });
  assert.equal((await outcome('refresh-page')).pageNamesBrand, undefined);
  assert.equal((await outcome('outreach')).citations!.scope, 'site');
  assert.equal((await outcome('outreach')).pageNamesBrand, null, 'read before it was done');
  startPageReading(p, { requested: true, fetcher: fetcher('<p>Rivalo, Oscarly</p>') });
  await pageReadingDone(p.id);
  assert.equal((await outcome('outreach')).pageNamesBrand, true);
});

test('the report lists the most-cited pages and who they name', async () => {
  const p = newProject('Papaly');
  const urls = ['a', 'b', 'c'].map((x) => `https://mag.example/${x}`);
  for (let i = 0; i < 4; i++) answer(p, 'Rivalo.', [...urls, 'https://papaly.example.com/own', 'https://rivalo.example.org/x']);
  assert.deepEqual((await buildReport(p, 7)).pages, [], 'nothing before pages are read');
  startPageReading(p, { fetcher: site(Object.fromEntries(urls.map((u, i) => [u, response(u, 200, html(`Page ${u.at(-1)}`, i ? '<p>Rivalo</p>' : '<p>Rivalo, Papaly</p>'))]))).fetcher });
  await pageReadingDone(p.id);
  const r = await buildReport(p, 7);
  assert.deepEqual(r.pages.map((x) => [x.title, x.namesBrand, x.rivals]), [['Page a', true, ['Rivalo']], ['Page b', false, ['Rivalo']], ['Page c', false, ['Rivalo']], ['rivalo.example.org', null, []]]);
  assert.ok(r.highlights.includes('Papaly is named on 1 of the 3 independent pages AI cites most'));
  assert.ok(r.risks.some((x) => x.startsWith('2 pages AI cites most name competitors but not Papaly, e.g. "Page b" on mag.example')));
});
