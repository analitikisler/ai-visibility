// Cited pages: reads the pages live AI answers cite most and stores what each one says about the brand and competitors.
// Runs in the background after a check (or on request); never blocks or fails the check that caused it.
import { all, daysAgo, nowIso, parseJson, run } from '../db/index.ts';
import type { CitedPage, CitedPageEntity, CitedPageStatus, CitedPageType, Project, SourcesView } from '../../../shared/types.ts';
import { readSourcePage } from '../analysis/source-page.ts';
import { fetchText, looksLikeHtml, type FetchResult } from '../audit/http.ts';
import { isAllowed, parseRobots, rulesFor, type RobotsRule } from '../audit/robots.ts';
import { getProject } from './projects.ts';

const WINDOW_DAYS = 30;
/** Pages read per pass: the most-cited ones carry nearly all citations. */
const MAX_PAGES = 60;
const CONCURRENCY = 4;
const PAGE_TIMEOUT_MS = 12_000;
const MAX_BYTES = 3 * 1024 * 1024;
const DAY_MS = 86_400_000;
const REFRESH_MS = 14 * DAY_MS;
const RETRY_FAILED_MS = 3 * DAY_MS;
/** On request, anything read within the hour is still fresh. */
const REQUESTED_REFRESH_MS = 3600_000;
const ROBOTS_TOKEN = 'AIVisibilityAudit';

export type PageFetcher = (url: string, opts: { timeoutMs: number; maxBytes: number; accept?: string }) => Promise<FetchResult>;

interface PageRow {
  url: string; status: CitedPageStatus; title: string; page_type: CitedPageType; word_count: number; updated_on: string | null;
  entities_json: string; tracked_key: string; fetched_at: string;
}

/** Identifies the names and domains pages were checked for; a page checked for another set has to be read again. */
const trackedKey = (p: Project) =>
  JSON.stringify([[p.name, p.domain, p.aliases], ...p.competitors.map((c) => [c.id, c.name, c.domain, c.aliases]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))]);

const pageRows = (projectId: string) => all<PageRow>('SELECT * FROM cited_pages WHERE project_id = ?', [projectId]);

/** What is known about each cited page, by URL. Pages checked for a different set of competitors are left out. */
export function citedPages(project: Project): Map<string, CitedPage> {
  const key = trackedKey(project);
  return new Map(pageRows(project.id).filter((r) => r.tracked_key === key).map((r) => [r.url, {
    status: r.status, title: r.title, pageType: r.page_type, wordCount: r.word_count, updatedOn: r.updated_on,
    entities: parseJson<CitedPageEntity[]>(r.entities_json, []), readAt: r.fetched_at,
  }]));
}

/** Does the page name (or link to) an entity? null = unknown: unread, unreadable, or only part of its text was readable. */
export function pageNames(page: CitedPage | undefined, key: string): boolean | null {
  if (!page || (page.status !== 'read' && page.status !== 'partial')) return null;
  if (page.entities.some((e) => e.key === key)) return true;
  return page.status === 'read' ? false : null;
}

/** Most-cited URLs of live answers. Simulated answers cite made-up URLs, which must never be requested. */
function topCitedUrls(project: Project): string[] {
  if (project.isDemo) return [];
  return all<{ url: string }>(
    `SELECT c.url FROM citations c JOIN responses r ON r.id = c.response_id AND r.mode = 'live'
     WHERE c.project_id = ? AND c.day >= ? AND c.retrieved = 0 GROUP BY c.url ORDER BY COUNT(*) DESC, c.url LIMIT ?`,
    [project.id, daysAgo(WINDOW_DAYS - 1), MAX_PAGES]).map((r) => r.url);
}

function dueUrls(project: Project, urls: string[], requested: boolean): string[] {
  const key = trackedKey(project);
  const known = new Map(pageRows(project.id).map((r) => [r.url, r]));
  return urls.filter((url) => {
    const r = known.get(url);
    if (!r || r.tracked_key !== key) return true;
    const maxAge = requested ? REQUESTED_REFRESH_MS : r.status === 'read' || r.status === 'partial' ? REFRESH_MS : RETRY_FAILED_MS;
    return Date.now() - Date.parse(r.fetched_at) >= maxAge;
  });
}

const running = new Map<string, Promise<void>>();
const enabled = () => process.env.SOURCE_PAGES !== 'off';

/** Progress over the most-cited pages. `unreadable` = tried, but blocked, gone or failed. */
export function pageReadingState(project: Project): SourcesView['pageReading'] {
  const urls = enabled() ? topCitedUrls(project) : [];
  const pages = citedPages(project);
  const tried = urls.flatMap((u) => pages.get(u) ?? []);
  const read = tried.filter((p) => p.status === 'read' || p.status === 'partial').length;
  return { running: running.has(project.id), total: urls.length, read, unreadable: tried.length - read };
}

async function robotsRules(origin: string, fetcher: PageFetcher): Promise<RobotsRule[]> {
  const r = await fetcher(`${origin}/robots.txt`, { timeoutMs: 8000, maxBytes: 512 * 1024, accept: 'text/plain,*/*;q=0.5' });
  return r.ok && !looksLikeHtml(r) ? rulesFor(parseRobots(r.body), [ROBOTS_TOKEN]).rules : [];
}

function failedStatus(r: FetchResult): CitedPageStatus {
  if (r.status === 404 || r.status === 410) return 'gone';
  return r.status !== null && [401, 403, 429, 451, 503].includes(r.status) ? 'blocked' : 'error';
}

type Outcome = Pick<CitedPage, 'status'> & Partial<Pick<CitedPage, 'title' | 'pageType' | 'wordCount' | 'updatedOn' | 'entities'>>;

async function readOne(url: string, rules: RobotsRule[], project: Project, fetcher: PageFetcher): Promise<Outcome> {
  const u = new URL(url);
  if (!isAllowed(rules, `${u.pathname}${u.search}`)) return { status: 'blocked' };
  const r = await fetcher(url, { timeoutMs: PAGE_TIMEOUT_MS, maxBytes: MAX_BYTES });
  if (!r.ok) return { status: failedStatus(r) };
  if (!looksLikeHtml(r)) return { status: 'error' };
  const { complete, ...facts } = readSourcePage(r.body, r.url, project, r.truncated);
  return { status: complete ? 'read' : 'partial', ...facts };
}

function savePage(project: Project, url: string, o: Outcome): void {
  run(
    `INSERT INTO cited_pages (project_id, url, status, title, page_type, word_count, updated_on, entities_json, tracked_key, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(project_id, url) DO UPDATE SET status = excluded.status, title = excluded.title, page_type = excluded.page_type,
       word_count = excluded.word_count, updated_on = excluded.updated_on, entities_json = excluded.entities_json,
       tracked_key = excluded.tracked_key, fetched_at = excluded.fetched_at`,
    [project.id, url, o.status, o.title ?? '', o.pageType ?? 'other', o.wordCount ?? 0, o.updatedOn ?? null,
      JSON.stringify(o.entities ?? []), trackedKey(project), nowIso()],
  );
}

async function readPages(project: Project, urls: string[], fetcher: PageFetcher): Promise<void> {
  // One worker per site at a time, so no site gets parallel requests.
  const byOrigin = new Map<string, string[]>();
  for (const url of urls) {
    const { origin } = new URL(url);
    byOrigin.set(origin, [...(byOrigin.get(origin) ?? []), url]);
  }
  const queue = [...byOrigin];
  const key = trackedKey(project);
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [origin, pages] = next;
      const rules = await robotsRules(origin, fetcher);
      for (const url of pages) {
        let outcome: Outcome;
        try {
          outcome = await readOne(url, rules, project, fetcher);
        } catch (err) {
          console.error('[source-pages] could not read', url, err);
          outcome = { status: 'error' };
        }
        // Deleted, or its brand or competitors changed, while its pages were being read: what this pass finds is no use.
        const latest = getProject(project.id);
        if (!latest || trackedKey(latest) !== key) return;
        savePage(project, url, outcome);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  run('DELETE FROM cited_pages WHERE project_id = ? AND url NOT IN (SELECT url FROM citations WHERE project_id = ?)', [project.id, project.id]);
}

/**
 * Starts reading the project's most-cited pages that are new or due again; returns how many were queued (0 when
 * nothing is due or a pass is already running). `requested` re-reads everything older than an hour.
 */
export function startPageReading(project: Project, opts: { requested?: boolean; fetcher?: PageFetcher } = {}): number {
  if (!enabled() || running.has(project.id)) return 0;
  const urls = dueUrls(project, topCitedUrls(project), !!opts.requested);
  if (!urls.length) return 0;
  track(project, readPages(project, urls, opts.fetcher ?? fetchText), opts.fetcher);
  return urls.length;
}

/** Holds the project's pass until it is over; one that a brand or competitor change made useless is followed by another. */
function track(project: Project, work: Promise<void>, fetcher?: PageFetcher): void {
  const pass: Promise<void> = work
    .catch((err) => console.error('[source-pages] pass failed', project.id, err))
    .then(() => {
      running.delete(project.id);
      const latest = getProject(project.id);
      if (latest && trackedKey(latest) !== trackedKey(project)) startPageReading(latest, { fetcher });
      return running.get(project.id);
    });
  running.set(project.id, pass);
}

/** People edit several competitors in a row; wait for that to settle before requesting pages again. */
const SETTLE_MS = 8000;

/**
 * After the brand or competitors change: re-reads the cited pages for the new names. Does nothing when no page needs
 * it, or when a pass is running (that one starts over by itself).
 */
export function readPagesAfterChange(projectId: string, opts: { delayMs?: number; fetcher?: PageFetcher } = {}): void {
  const project = getProject(projectId);
  if (!project || !enabled() || running.has(projectId) || !dueUrls(project, topCitedUrls(project), false).length) return;
  const settled = new Promise<void>((resolve) => {
    setTimeout(resolve, opts.delayMs ?? SETTLE_MS).unref();
  });
  track(project, settled.then(() => {
    const latest = getProject(projectId);
    // Changed again while waiting: `track` starts the pass for the latest names.
    if (!latest || trackedKey(latest) !== trackedKey(project)) return;
    return readPages(latest, dueUrls(latest, topCitedUrls(latest), false), opts.fetcher ?? fetchText);
  }), opts.fetcher);
}

/** Resolves when the project's current pass (if any) is over. */
export const pageReadingDone = (projectId: string): Promise<void> => running.get(projectId) ?? Promise.resolve();

/** After a check: reads newly cited pages. Never throws. */
export function readPagesAfterRun(projectId: string): void {
  try {
    const project = getProject(projectId);
    if (project) startPageReading(project);
  } catch (err) {
    console.error('[source-pages] could not start', projectId, err);
  }
}
