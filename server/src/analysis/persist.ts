// Persists an analyzed answer (response + mentions + citations) and re-analyzes stored answers when tracked entities change.
// Sentiment here comes from the word lists; with Claude scoring on, live answers are also queued for it (services/sentiment.ts).
import type { StatementSync } from 'node:sqlite';
import { all, db, id, tx } from '../db/index.ts';
import type { EngineId, Project } from '../../../shared/types.ts';
import { claudeSentiment } from '../engines/catalog.ts';
import type { EngineAnswer } from '../engines/types.ts';
import { analyzeAnswer, type Analysis } from './analyze.ts';
import { classifySource, pageKey } from './citations.ts';
import { trackedEntities, type TrackedEntity } from './entities.ts';

const cache = new Map<string, StatementSync>();
/** Prepared-statement cache: seeding inserts tens of thousands of rows. */
function stmt(sql: string): StatementSync {
  let s = cache.get(sql);
  if (!s) cache.set(sql, (s = db.prepare(sql)));
  return s;
}

const INSERT_RESPONSE = `INSERT INTO responses (id, run_id, project_id, prompt_id, engine, model, mode, text, brand_mentioned, brand_position,
  brand_sentiment, latency_ms, error, day, created_at, input_tokens, output_tokens, cached_tokens, search_calls, cost_usd, batch,
  sentiment_state) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
const INSERT_MENTION = `INSERT INTO mentions (id, response_id, project_id, prompt_id, engine, entity_type, competitor_id, entity_name, position,
  count, sentiment, sentiment_label, context, day, sentiment_source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
const INSERT_CITATION = `INSERT INTO citations (id, response_id, project_id, prompt_id, engine, url, domain, title, position, source_type,
  competitor_id, day, retrieved, page_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

export interface ResponseInput {
  runId: string;
  project: Project;
  promptId: string;
  engine: EngineId;
  answer: EngineAnswer;
  day: string;
  createdAt: string;
}

/** A sentiment Claude already gave an entity in an answer; kept when the answer is re-analyzed. */
interface KeptSentiment { sentiment: number; sentiment_label: string }
const entityKey = (competitorId: string | null) => competitorId ?? 'brand';

function insertMentions(
  responseId: string, r: { projectId: string; promptId: string; engine: string; day: string }, a: Analysis, kept?: Map<string, KeptSentiment>,
): void {
  for (const m of a.mentions) {
    const k = kept?.get(entityKey(m.entity.competitorId));
    stmt(INSERT_MENTION).run(id('men'), responseId, r.projectId, r.promptId, r.engine, m.entity.type, m.entity.competitorId,
      m.entity.name, m.position, m.count, k?.sentiment ?? m.sentiment, k?.sentiment_label ?? m.sentimentLabel, m.context, r.day, k ? 'llm' : 'lexicon');
  }
}

/** Inserts one response with its mentions and citations. Caller owns the transaction (see saveResponse). */
export function persistResponse(input: ResponseInput, entities: TrackedEntity[] = trackedEntities(input.project)): string {
  const { answer, project } = input;
  const a: Analysis = answer.error && !answer.text
    ? { mentions: [], citations: [], brand: { mentioned: false, position: null, sentiment: null } }
    : analyzeAnswer(answer.text, answer.citations, project, entities);
  const rid = id('rsp');
  // Only real answers that name a tracked entity are worth a Claude call (the demo and simulated engines never are).
  const sentimentState = answer.mode === 'live' && a.mentions.length && claudeSentiment() ? 'pending' : null;
  stmt(INSERT_RESPONSE).run(rid, input.runId, project.id, input.promptId, input.engine, answer.model, answer.mode, answer.text,
    a.brand.mentioned ? 1 : 0, a.brand.position, a.brand.sentiment, answer.latencyMs, answer.error, input.day, input.createdAt,
    answer.usage?.inputTokens ?? null, answer.usage?.outputTokens ?? null, answer.usage?.cachedTokens ?? null,
    answer.usage?.searchCalls ?? null, answer.costUsd ?? null, answer.batch ? 1 : 0, sentimentState);
  const ctx = { projectId: project.id, promptId: input.promptId, engine: input.engine, day: input.day };
  insertMentions(rid, ctx, a);
  for (const c of a.citations) {
    // A page keeps the address it was first stored with, so other spellings of it (www., trailing slash) count together.
    const key = pageKey(c.url);
    const known = stmt('SELECT url FROM citations WHERE project_id = ? AND page_key = ? LIMIT 1').get(project.id, key) as { url: string } | undefined;
    stmt(INSERT_CITATION).run(id('cit'), rid, project.id, input.promptId, input.engine, known?.url ?? c.url, c.domain, c.title, c.position,
      c.sourceType, c.competitorId, input.day, c.retrieved ? 1 : 0, key);
  }
  return rid;
}

/** Persist one response atomically. */
export function saveResponse(input: ResponseInput): string {
  return tx(() => persistResponse(input));
}

/**
 * Recomputes mentions and citation classes for every stored answer of a project.
 * Called after the brand or competitor set changes so history reflects the current tracked entities.
 * Sentiment Claude already gave an entity is kept; an answer Claude had scored that now names an entity it has not
 * rated (a competitor added since) goes back in the queue.
 */
export function reanalyzeProject(project: Project): void {
  const entities = trackedEntities(project);
  const rows = all<{ id: string; prompt_id: string; engine: string; text: string; day: string; sentiment_state: string | null }>(
    'SELECT id, prompt_id, engine, text, day, sentiment_state FROM responses WHERE project_id = ? AND error IS NULL', [project.id]);
  const kept = new Map<string, Map<string, KeptSentiment>>();
  for (const m of all<KeptSentiment & { response_id: string; competitor_id: string | null }>(
    "SELECT response_id, competitor_id, sentiment, sentiment_label FROM mentions WHERE project_id = ? AND sentiment_source = 'llm'", [project.id])) {
    let byEntity = kept.get(m.response_id);
    if (!byEntity) kept.set(m.response_id, (byEntity = new Map()));
    byEntity.set(entityKey(m.competitor_id), { sentiment: m.sentiment, sentiment_label: m.sentiment_label });
  }
  const requeue = !!claudeSentiment();
  tx(() => {
    stmt('DELETE FROM mentions WHERE project_id = ?').run(project.id);
    for (const r of rows) {
      const a = analyzeAnswer(r.text, [], project, entities);
      const mine = kept.get(r.id);
      insertMentions(r.id, { projectId: project.id, promptId: r.prompt_id, engine: r.engine, day: r.day }, a, mine);
      const unrated = a.mentions.some((m) => !mine?.has(entityKey(m.entity.competitorId)));
      const state = r.sentiment_state === 'done' && unrated ? (requeue ? 'pending' : null) : r.sentiment_state;
      stmt("UPDATE responses SET brand_mentioned = ?, brand_position = ?, brand_sentiment = ?, analysis = 'rules', sentiment_state = ? WHERE id = ?")
        .run(a.brand.mentioned ? 1 : 0, a.brand.position, a.brand.mentioned ? mine?.get('brand')?.sentiment ?? a.brand.sentiment : null, state, r.id);
    }
    // Per URL, so URL-prefix aliases (a repo or package page on a shared domain) classify correctly.
    for (const { id: cid, domain, url } of stmt('SELECT id, domain, url FROM citations WHERE project_id = ?').all(project.id) as { id: string; domain: string; url: string }[]) {
      const c = classifySource(domain, project, url);
      stmt('UPDATE citations SET source_type = ?, competitor_id = ? WHERE id = ?').run(c.sourceType, c.competitorId, cid);
    }
  });
}
