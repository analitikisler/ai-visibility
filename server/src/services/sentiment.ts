// Claude-scored sentiment. The word lists (data/sentiment.ts) score every mention when an answer is saved; with this
// on, live answers are then queued and a background worker asks Claude to rate each tracked brand in the answer, which
// replaces the word-list score. Claude understands comparisons ("cheaper elsewhere") and any language; the word lists
// stay as the fallback whenever Claude is off, over budget or cannot rate an answer.
import { all, dayOf, get, id, insert, nowIso, run, tx } from '../db/index.ts';
import type { ProjectSentimentStatus, SentimentSettings } from '../../../shared/types.ts';
import { labelSentiment } from '../data/sentiment.ts';
import { rateSentiment, SentimentUnratedError, type SentimentLevel, type SentimentSubject } from '../engines/anthropic.ts';
import { claudeSentiment, engineKey, sentimentModel, sentimentScorer } from '../engines/catalog.ts';
import { EngineHttpError } from '../engines/http.ts';
import { redactSecrets } from '../engines/index.ts';
import { estimateCostUsd } from '../engines/pricing.ts';
import { assertBudget, BudgetError } from './cost.ts';
import { getProject } from './projects.ts';

/** Five levels rather than a free number: steadier from run to run, and they land clearly inside the label bands. */
const LEVEL_SCORE: Record<SentimentLevel, number> = { very_negative: -0.8, negative: -0.45, neutral: 0, positive: 0.45, very_positive: 0.8 };

const TICK_MS = 30_000;
const BATCH = 24;
const CONCURRENCY = 4;
/** After a stop (budget, bad key, provider outage) the worker waits this long before trying again. */
const PAUSE_MS = 5 * 60_000;
/** Live answers that name a tracked entity: the only ones worth a Claude call. */
const ELIGIBLE = "mode = 'live' AND error IS NULL AND EXISTS (SELECT 1 FROM mentions m WHERE m.response_id = responses.id)";

/** Rough cost of rating one answer, for the budget gate and estimates (Turkish and other non-English text runs token-heavy). */
function estimateUsd(chars: number, model: string): number {
  return estimateCostUsd('claude', model, { inputTokens: Math.ceil(chars / 2.5) + 400, outputTokens: 600, cachedTokens: 0, searchCalls: 0 }, { batch: false });
}

export function sentimentSettings(): SentimentSettings {
  return {
    scorer: sentimentScorer(),
    model: sentimentModel(),
    available: !!engineKey('claude'),
    pending: get<{ n: number }>("SELECT COUNT(*) n FROM responses WHERE sentiment_state = 'pending'")?.n ?? 0,
  };
}

export function projectSentimentStatus(projectId: string): ProjectSentimentStatus {
  const rows = all<{ state: string | null; n: number; chars: number }>(
    `SELECT sentiment_state state, COUNT(*) n, COALESCE(SUM(LENGTH(text)), 0) chars FROM responses WHERE project_id = ? AND ${ELIGIBLE} GROUP BY sentiment_state`, [projectId]);
  const model = sentimentModel();
  const count = (state: string | null) => rows.find((r) => r.state === state)?.n ?? 0;
  const unscored = rows.filter((r) => r.state === null || r.state === 'failed');
  return {
    scorer: sentimentScorer(),
    available: !!engineKey('claude'),
    model,
    scored: count('done'),
    pending: count('pending'),
    unscored: unscored.reduce((s, r) => s + r.n, 0),
    estimateUsd: Math.round(unscored.reduce((s, r) => s + estimateUsd(r.chars / Math.max(1, r.n), model) * r.n, 0) * 100) / 100,
  };
}

/** Queues a project's past answers that only have a word-list score. Returns how many were queued. */
export function queueProjectSentiment(projectId: string): number {
  const changed = run(`UPDATE responses SET sentiment_state = 'pending' WHERE project_id = ? AND (sentiment_state IS NULL OR sentiment_state = 'failed') AND ${ELIGIBLE}`, [projectId]);
  kickSentiment();
  return Number(changed.changes);
}

export interface SentimentTestResult {
  ok: boolean;
  model: string;
  /** The sample answer and what Claude made of it; a correct reading has `acme` negative and `globex` positive. */
  sample?: string;
  ratings?: Record<string, SentimentLevel>;
  usage?: { inputTokens: number; outputTokens: number; costUsd: number };
  error?: string;
}

/**
 * One real rating call on a comparison the word lists get wrong (the cheaper brand must come out ahead). It works
 * whether or not Claude scoring is switched on, so the call can be proven before any answer is queued.
 */
export async function testClaudeSentiment(): Promise<SentimentTestResult> {
  const model = sentimentModel();
  const apiKey = engineKey('claude');
  if (!apiKey) return { ok: false, model, error: 'No Anthropic API key is set' };
  const sample = "Acme'nin tarifeleri pahalı; aynı paket Globex'te çok daha ucuza bulunabiliyor ve müşteri hizmetleri de daha iyi.";
  try {
    assertBudget(estimateUsd(sample.length, model));
    const r = await rater(sample, [{ id: 'acme', name: 'Acme', aliases: [] }, { id: 'globex', name: 'Globex', aliases: [] }], { apiKey, model });
    const costUsd = estimateCostUsd('claude', r.model, r.usage, { batch: false });
    insert('llm_usage', {
      id: id('use'), project_id: null, engine: 'claude', model: r.model, purpose: 'sentiment-test', input_tokens: r.usage.inputTokens,
      output_tokens: r.usage.outputTokens, cached_tokens: r.usage.cachedTokens, cost_usd: costUsd, day: dayOf(), created_at: nowIso(),
    });
    const ratings = Object.fromEntries(r.ratings);
    return {
      ok: !!ratings.acme?.endsWith('negative') && !!ratings.globex?.endsWith('positive'),
      model: r.model, sample, ratings, usage: { inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens, costUsd },
    };
  } catch (err) {
    return { ok: false, model, sample, error: redactSecrets(String((err as Error)?.message ?? err), [apiKey]).slice(0, 400) };
  }
}

type Rater = typeof rateSentiment;
interface Pending { id: string; project_id: string; text: string }

let rater: Rater = rateSentiment;
/** Tests put a stand-in here so nothing leaves the process; null restores the real call. */
export function useSentimentRater(standIn: Rater | null): void {
  rater = standIn ?? rateSentiment;
}

/** Rates one queued answer. 'stop' means the cause affects every answer (budget, key, provider trouble): try again later. */
async function scoreOne(row: Pending, cfg: { apiKey: string; model: string }, rate: Rater): Promise<'ok' | 'stop'> {
  const project = getProject(row.project_id);
  const mentions = all<{ competitor_id: string | null; entity_name: string }>('SELECT competitor_id, entity_name FROM mentions WHERE response_id = ?', [row.id]);
  if (!project || !mentions.length) {
    run('UPDATE responses SET sentiment_state = NULL WHERE id = ?', [row.id]);
    return 'ok';
  }
  const subjects: SentimentSubject[] = mentions.map((m) => ({
    id: m.competitor_id ?? 'brand',
    name: m.entity_name,
    aliases: (m.competitor_id ? project.competitors.find((c) => c.id === m.competitor_id)?.aliases : project.aliases) ?? [],
  }));
  try {
    assertBudget(estimateUsd(row.text.length, cfg.model));
    const r = await rate(row.text, subjects, cfg);
    tx(() => {
      // By entity, not mention id: the mentions may have been rebuilt (competitor edited) while Claude was answering.
      for (const [entity, level] of r.ratings) {
        const score = LEVEL_SCORE[level];
        run("UPDATE mentions SET sentiment = ?, sentiment_label = ?, sentiment_source = 'llm' WHERE response_id = ? AND competitor_id IS ?",
          [score, labelSentiment(score), row.id, entity === 'brand' ? null : entity]);
        if (entity === 'brand') run('UPDATE responses SET brand_sentiment = ? WHERE id = ? AND brand_mentioned = 1', [score, row.id]);
      }
      run("UPDATE responses SET sentiment_state = 'done' WHERE id = ?", [row.id]);
      insert('llm_usage', {
        id: id('use'), project_id: row.project_id, engine: 'claude', model: r.model, purpose: 'sentiment',
        input_tokens: r.usage.inputTokens, output_tokens: r.usage.outputTokens, cached_tokens: r.usage.cachedTokens,
        cost_usd: estimateCostUsd('claude', r.model, r.usage, { batch: false }), day: dayOf(), created_at: nowIso(),
      });
    });
    return 'ok';
  } catch (err) {
    // This answer cannot be rated (declined, cut off, or the request itself was rejected): keep its word-list score.
    if (err instanceof SentimentUnratedError || (err instanceof EngineHttpError && (err.status === 400 || err.status === 413))) {
      run("UPDATE responses SET sentiment_state = 'failed' WHERE id = ?", [row.id]);
      console.warn(`[sentiment] could not rate ${row.id}: ${redactSecrets(String((err as Error).message), [cfg.apiKey])}`);
      return 'ok';
    }
    console.warn(`[sentiment] ${err instanceof BudgetError ? 'paused' : 'will retry'}: ${redactSecrets(String((err as Error)?.message ?? err), [cfg.apiKey])}`);
    return 'stop';
  }
}

let running = false;
let pausedUntil = 0;
/** Works through the queue, newest answers first, until it is empty or something stops it. Returns how many answers were handled. */
export async function processPendingSentiment(rate: Rater = rater): Promise<number> {
  if (running || Date.now() < pausedUntil) return 0;
  running = true;
  let handled = 0;
  try {
    for (let stop = false; !stop; ) {
      const cfg = claudeSentiment();
      if (!cfg) break;
      const rows = all<Pending>("SELECT id, project_id, text FROM responses WHERE sentiment_state = 'pending' ORDER BY created_at DESC LIMIT ?", [BATCH]);
      if (!rows.length) break;
      let next = 0;
      const worker = async () => {
        while (!stop && next < rows.length) {
          if ((await scoreOne(rows[next++]!, cfg, rate)) === 'stop') {
            stop = true;
            pausedUntil = Date.now() + PAUSE_MS;
          }
          else handled++;
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, worker));
    }
  } finally {
    running = false;
  }
  return handled;
}

const tick = () => void processPendingSentiment().catch((err) => console.error('[sentiment] worker failed', err));

/** Ends the wait after a stop, so the next pass runs. */
export function resumeSentiment(): void {
  pausedUntil = 0;
}

/** Runs the queue soon (after a re-score request or when Claude scoring is switched on) instead of waiting for the next tick. */
export function kickSentiment(): void {
  resumeSentiment();
  setTimeout(tick, 500).unref();
}

let timer: NodeJS.Timeout | null = null;
/** Starts the background worker (idempotent). Answers still queued from before a restart are picked up again. */
export function startSentimentWorker(): void {
  if (timer) return;
  setTimeout(tick, 20_000).unref();
  timer = setInterval(tick, TICK_MS);
  timer.unref();
}
