import './setup.ts';
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { saveResponse } from '../src/analysis/persist.ts';
import { refineResponse, setAnalysisMode } from '../src/analysis/refine.ts';
import { all, dayOf, get, id, insert, nowIso, run, setSetting } from '../src/db/index.ts';
import { SentimentUnratedError, type SentimentLevel, type SentimentSubject } from '../src/engines/anthropic.ts';
import { EngineHttpError } from '../src/engines/http.ts';
import { PROVIDERS } from '../src/engines/providers.ts';
import { addCompetitors, createProject, getProject, listPrompts } from '../src/services/projects.ts';
import {
  processPendingSentiment, projectSentimentStatus, queueProjectSentiment, resumeSentiment, sentimentSettings, testClaudeSentiment, useSentimentRater,
} from '../src/services/sentiment.ts';

// A stand-in rates the answers, so nothing leaves the process: Acme is always the better option, Globex the worse one.
let rated: SentimentSubject[][] = [];
let fail: (() => Error) | null = null;
const usage = { inputTokens: 900, outputTokens: 200, cachedTokens: 0, searchCalls: 0 };
useSentimentRater(async (_answer, subjects, { model }) => {
  if (fail) throw fail();
  rated.push(subjects);
  const ratings = new Map<string, SentimentLevel>();
  for (const s of subjects) {
    if (s.name === 'Acme') ratings.set(s.id, 'very_positive');
    if (s.name === 'Globex') ratings.set(s.id, 'negative');
  }
  return { ratings, model, usage };
});
const realComplete = PROVIDERS.deepseek.complete;
after(() => {
  useSentimentRater(null);
  PROVIDERS.deepseek.complete = realComplete;
  for (const key of ['ANTHROPIC_API_KEY', 'DEEPSEEK_API_KEY', 'SENTIMENT_SCORER', 'MONTHLY_BUDGET_USD']) setSetting(key, null);
  setAnalysisMode('rules');
});
beforeEach(() => {
  rated = [];
  fail = null;
  resumeSentiment();
  // Tests share one database: answers an earlier test left waiting are not this test's business.
  run("UPDATE responses SET sentiment_state = NULL WHERE sentiment_state = 'pending'");
  setSetting('ANTHROPIC_API_KEY', 'test-key-not-real');
  setSetting('SENTIMENT_SCORER', 'claude');
  setSetting('MONTHLY_BUDGET_USD', '5');
});

// The word list reads "cheaper" as praise for whoever is in the sentence; the comparison actually favours Acme.
const ANSWER = "Globex'in tarifeleri pahalı; aynı paket Acme'de çok daha ucuza bulunabiliyor.";

function project() {
  const p = createProject({ name: 'Acme', domain: `acme-${id('t')}.example.com`.toLowerCase(), language: 'tr', engines: ['chatgpt'], prompts: [{ text: 'en iyi operatör?' }], competitors: [{ name: 'Globex' }] });
  return getProject(p.id)!;
}
function stored(p: ReturnType<typeof project>, mode: 'live' | 'simulated' = 'live', text = ANSWER): string {
  const runId = id('run');
  insert('runs', { id: runId, project_id: p.id, trigger: 'manual', status: 'completed', engines_json: '["chatgpt"]', total_jobs: 1, done_jobs: 1,
    failed_jobs: 0, error: null, day: dayOf(), started_at: nowIso(), finished_at: nowIso() });
  return saveResponse({ runId, project: getProject(p.id)!, promptId: listPrompts(p.id)[0]!.id, engine: 'chatgpt', day: dayOf(), createdAt: nowIso(),
    answer: { text, citations: [], model: 'gpt-test', mode, latencyMs: 1, error: null } });
}
const state = (rid: string) => get<{ s: string | null }>('SELECT sentiment_state s FROM responses WHERE id = ?', [rid])!.s;
const brandSentiment = (rid: string) => get<{ b: number | null }>('SELECT brand_sentiment b FROM responses WHERE id = ?', [rid])!.b;
const mentions = (rid: string) =>
  all<{ entity_name: string; sentiment: number; sentiment_source: string }>('SELECT entity_name, sentiment, sentiment_source FROM mentions WHERE response_id = ? ORDER BY position', [rid])
    .map((m) => `${m.entity_name}:${m.sentiment}:${m.sentiment_source}`);
const counts = (p: ReturnType<typeof project>) => {
  const s = projectSentimentStatus(p.id);
  return [s.scored, s.pending, s.unscored];
};

test('off, or on without an Anthropic key: answers keep their word-list score and nothing is queued', () => {
  const p = project();
  setSetting('SENTIMENT_SCORER', null);
  assert.equal(state(stored(p)), null);
  setSetting('SENTIMENT_SCORER', 'claude');
  setSetting('ANTHROPIC_API_KEY', null);
  assert.equal(state(stored(p)), null);
  assert.equal(sentimentSettings().available, false);
});

test('only live answers that name a tracked entity are queued', () => {
  const p = project();
  assert.equal(state(stored(p)), 'pending');
  assert.equal(state(stored(p, 'simulated')), null);
  assert.equal(state(stored(p, 'live', 'Bugün hava çok güzel.')), null);
});

test('the scorer replaces the word-list scores per entity and records its spend', async () => {
  const p = project();
  const rid = stored(p);
  assert.equal(await processPendingSentiment(), 1);
  assert.deepEqual(mentions(rid), ['Globex:-0.45:llm', 'Acme:0.8:llm']);
  assert.equal(brandSentiment(rid), 0.8);
  assert.equal(state(rid), 'done');
  assert.deepEqual(rated[0]!.map((s) => s.name), ['Globex', 'Acme']);
  assert.equal(rated[0]!.find((s) => s.name === 'Acme')!.id, 'brand');
  const spend = get<{ n: number; cost: number }>("SELECT COUNT(*) n, SUM(cost_usd) cost FROM llm_usage WHERE purpose = 'sentiment' AND project_id = ?", [p.id])!;
  assert.equal(spend.n, 1);
  assert.ok(spend.cost > 0 && spend.cost < 0.001);
});

test('past answers are rated only on request', async () => {
  const p = project();
  setSetting('SENTIMENT_SCORER', null);
  stored(p);
  stored(p);
  setSetting('SENTIMENT_SCORER', 'claude');
  assert.equal(await processPendingSentiment(), 0);
  assert.deepEqual(counts(p), [0, 0, 2]);
  assert.equal(queueProjectSentiment(p.id), 2);
  assert.deepEqual(counts(p), [0, 2, 0]);
  await processPendingSentiment();
  assert.deepEqual(counts(p), [2, 0, 0]);
});

test('an answer the model cannot rate keeps its word-list score; an outage leaves the queue alone and pauses the worker', async () => {
  const p = project();
  const first = stored(p);
  fail = () => new SentimentUnratedError('declined');
  await processPendingSentiment();
  assert.equal(state(first), 'failed');
  assert.ok(mentions(first).every((m) => m.endsWith(':lexicon')));

  const second = stored(p);
  fail = () => new EngineHttpError('529 overloaded', 529);
  await processPendingSentiment();
  assert.equal(state(second), 'pending');
  fail = null;
  assert.equal(await processPendingSentiment(), 0, 'paused after the outage');
  resumeSentiment();
  assert.equal(await processPendingSentiment(), 1);
});

test('over the monthly budget nothing is sent and the answer stays queued', async () => {
  const p = project();
  const rid = stored(p);
  setSetting('MONTHLY_BUDGET_USD', '0.00001');
  await processPendingSentiment();
  assert.equal(rated.length, 0);
  assert.equal(state(rid), 'pending');
});

test('re-analysis keeps the ratings and re-queues only an answer that names a newly tracked company', async () => {
  const p = project();
  const kept = stored(p);
  const widened = stored(p, 'live', 'Acme güvenilir. Initech ise çok pahalı.');
  await processPendingSentiment();
  addCompetitors(p.id, [{ name: 'Initech' }]);
  assert.deepEqual(mentions(kept), ['Globex:-0.45:llm', 'Acme:0.8:llm']);
  assert.equal(state(kept), 'done');
  assert.equal(brandSentiment(kept), 0.8);
  assert.equal(state(widened), 'pending');
  assert.equal(mentions(widened)[0], 'Acme:0.8:llm');
  assert.match(mentions(widened)[1]!, /^Initech:.*:lexicon$/);
});

test('with the model check also on, it still removes false matches but the scorer\'s rating wins, whichever ran first', async () => {
  setSetting('DEEPSEEK_API_KEY', 'test-key-not-real');
  setSetting('ANALYSIS_ENGINE', 'deepseek');
  setAnalysisMode('model');
  const p = project();
  const verdicts = (rid: string) => JSON.stringify({ entities: all<{ competitor_id: string | null }>('SELECT competitor_id FROM mentions WHERE response_id = ?', [rid])
    .map((m) => ({ key: m.competitor_id ?? 'brand', refers: true, sentiment: 0.1 })) });
  let current = '';
  PROVIDERS.deepseek.complete = async () => ({ text: verdicts(current), model: 'deepseek-flash', usage });

  // Model check first, scorer second.
  current = stored(p);
  assert.equal(await refineResponse(getProject(p.id)!, current), true);
  assert.deepEqual(mentions(current), ['Globex:0.1:lexicon', 'Acme:0.1:lexicon']);
  await processPendingSentiment();
  assert.deepEqual(mentions(current), ['Globex:-0.45:llm', 'Acme:0.8:llm']);

  // Scorer first, model check second.
  current = stored(p);
  await processPendingSentiment();
  assert.equal(await refineResponse(getProject(p.id)!, current), true);
  assert.deepEqual(mentions(current), ['Globex:-0.45:llm', 'Acme:0.8:llm']);
  assert.equal(brandSentiment(current), 0.8);
});

test('the test call reports the ratings and works while the scorer is switched off', async () => {
  setSetting('SENTIMENT_SCORER', null);
  const r = await testClaudeSentiment();
  assert.deepEqual(r.ratings, { acme: 'very_positive', globex: 'negative' });
  // The sample favours Globex over Acme; the stand-in rates it the other way round, and the check says so.
  assert.equal(r.ok, false);
  assert.equal(r.error, undefined);
  setSetting('ANTHROPIC_API_KEY', null);
  assert.deepEqual(await testClaudeSentiment(), { ok: false, model: 'claude-haiku-5-5', error: 'No Anthropic API key is set' });
});
