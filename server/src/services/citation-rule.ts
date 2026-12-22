// Since citations count only pages an answer credits (`citations.retrieved`), periods before and after that change don't
// compare. This upgrades citations stored earlier, once, and remembers the day it happened.
import { linksInText, pageKey } from '../analysis/citations.ts';
import { all, daysAgo, getSetting, run, setSetting, tx } from '../db/index.ts';
import { markedIds } from '../engines/providers.ts';
import { recordEvent } from './events.ts';

const CHANGED_ON = 'CITATIONS_CREDITED_ONLY_SINCE';
/** Stored instead of a day when there was nothing to upgrade. */
const NEVER = 'never';

/** Can citations from `from` (YYYY-MM-DD) until today be compared? Not when the counting changed in between. */
export function citationsComparable(from: string): boolean {
  const changed = getSetting(CHANGED_ON);
  return !changed || changed === NEVER || from > changed;
}

/** Gives every spelling of a page's address (www., trailing slash, tracking parameters) the most cited one. */
function unifyAddresses(projectId: string): void {
  const rows = all<{ id: string; url: string }>('SELECT id, url FROM citations WHERE project_id = ?', [projectId]);
  const spellings = new Map<string, Map<string, number>>();
  for (const { url } of rows) {
    const key = pageKey(url);
    const counts = spellings.get(key) ?? new Map<string, number>();
    spellings.set(key, counts.set(url, (counts.get(url) ?? 0) + 1));
  }
  const best = new Map([...spellings].map(([key, counts]) => [key, [...counts].sort((a, b) =>
    b[1] - a[1] || Number(b[0].startsWith('https:')) - Number(a[0].startsWith('https:')) || a[0].length - b[0].length)[0]![0]]));
  for (const { id, url } of rows) run('UPDATE citations SET url = ?, page_key = ? WHERE id = ?', [best.get(pageKey(url))!, pageKey(url), id]);
}

/**
 * Perplexity answers name their sources by number, in the order they were stored, so older ones can still be sorted
 * into cited and only found. Answers where the numbers can't be trusted to match are left as they were.
 */
function sortPerplexity(projectId: string): void {
  const answers = all<{ id: string; text: string }>(
    `SELECT id, text FROM responses r WHERE project_id = ? AND engine = 'perplexity' AND mode = 'live'
     AND NOT EXISTS (SELECT 1 FROM citations c WHERE c.response_id = r.id AND c.retrieved = 1)`, [projectId]);
  for (const { id, text } of answers) {
    const marked = markedIds(text);
    if (!marked.size || linksInText(text).length) continue;
    const rows = all<{ id: string; position: number }>('SELECT id, position FROM citations WHERE response_id = ?', [id]);
    // A number beyond the list means some results were merged or left out, which shifts the rest.
    if ([...marked].some((n) => Number(n) < 1 || Number(n) > rows.length)) continue;
    for (const c of rows) if (!marked.has(String(c.position))) run('UPDATE citations SET retrieved = 1 WHERE id = ?', [c.id]);
  }
}

/** Runs once per database, at startup. */
export function upgradeCitations(): void {
  if (getSetting(CHANGED_ON)) return;
  tx(() => {
    for (const { id } of all<{ id: string }>('SELECT DISTINCT project_id id FROM citations')) {
      unifyAddresses(id);
      sortPerplexity(id);
    }
    const live = all<{ id: string }>("SELECT DISTINCT c.project_id id FROM citations c JOIN responses r ON r.id = c.response_id AND r.mode = 'live'");
    for (const { id } of live) recordEvent(id, 'tracking_changed', 'Citation counting changed: only pages the answer credits');
    setSetting(CHANGED_ON, live.length ? daysAgo(0) : NEVER);
  });
}
