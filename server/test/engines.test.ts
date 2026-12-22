import './setup.ts';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { EngineId } from '../../shared/types.ts';
import { PROVIDERS } from '../src/engines/providers.ts';
import { countryOf, languageName, marketInstruction } from '../src/engines/shared.ts';

test('market: codes and country names resolve; regions and "global" do not', () => {
  assert.equal(countryOf('TR'), 'TR');
  assert.equal(countryOf('tr'), 'TR');
  assert.equal(countryOf('Turkey'), 'TR');
  assert.equal(countryOf(' Türkiye '), 'TR');
  assert.equal(countryOf('United States'), 'US');
  assert.equal(countryOf('UK'), 'GB');
  assert.equal(countryOf('germany'), 'DE');
  assert.equal(countryOf('DACH'), undefined);
  assert.equal(countryOf('ZZ'), undefined);
  assert.equal(countryOf('EU'), undefined, 'a union is not a country an API location accepts');
  assert.equal(countryOf('Netherlands'), 'NL');
  assert.equal(countryOf('Japan'), 'JP');
  assert.equal(countryOf(''), undefined);
});

test('market instruction: none for the US or "global", a country by name, free text as written', () => {
  assert.equal(marketInstruction('US'), '');
  assert.equal(marketInstruction('United States'), '');
  assert.equal(marketInstruction('Global'), '');
  assert.equal(marketInstruction(undefined), '');
  assert.match(marketInstruction('tr'), /this market: T[uü]rk/);
  assert.equal(marketInstruction('Germany'), 'The person asking is in this market: Germany. Answer for that market, in the language of the question.');
  assert.match(marketInstruction('Latin\nAmerica "x"'), /this market: Latin America x\./);
});

test('language names', () => {
  assert.equal(languageName('tr'), 'Turkish');
  assert.equal(languageName('en'), 'English');
  assert.equal(languageName('zz'), undefined);
  assert.equal(languageName(''), undefined);
  assert.equal(languageName('not a code'), undefined);
});

// ---- what each provider is actually sent, with fetch replaced by a recorder

const REPLIES: Record<string, unknown> = {
  'api.openai.com': { model: 'm', output: [{ type: 'message', content: [{ type: 'output_text', text: 'ok' }] }], usage: {} },
  'api.x.ai': { model: 'm', output: [{ type: 'message', content: [{ type: 'output_text', text: 'ok' }] }], usage: {} },
  'api.perplexity.ai': { model: 'm', output: [{ type: 'message', content: [{ type: 'output_text', text: 'ok' }] }], usage: {} },
  'generativelanguage.googleapis.com': { candidates: [{ content: { parts: [{ text: 'ok' }] } }], usageMetadata: {} },
  'api.deepseek.com': { model: 'm', choices: [{ message: { content: 'ok' } }], usage: {} },
  'api.anthropic.com': { id: 'msg_1', type: 'message', role: 'assistant', model: 'm', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } },
};

// One recorder for the whole file: the Anthropic client keeps the fetch it was created with.
const realFetch = globalThis.fetch;
let lastBody = '';
before(() => {
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    lastBody = typeof init?.body === 'string' ? init.body : input instanceof Request ? await input.clone().text() : '';
    return new Response(JSON.stringify(REPLIES[url.hostname]), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});

async function sentBody(engine: EngineId, market: string): Promise<string> {
  lastBody = '';
  const r = await PROVIDERS[engine].search('best help desk for a small team?', { apiKey: 'test-key-not-real', model: 'm', market });
  assert.equal(r.text, 'ok');
  assert.notEqual(lastBody, '', `${engine}: request body was recorded`);
  return lastBody;
}

const ENGINES: EngineId[] = ['chatgpt', 'claude', 'gemini', 'perplexity', 'grok', 'deepseek'];

test('every engine is told the market', async () => {
  for (const engine of ENGINES) {
    const body = await sentBody(engine, 'Turkey');
    assert.match(body, /The person asking is in this market: T[uü]rk/, engine);
    assert.match(body, /best help desk for a small team\?/, engine);
  }
});

test('a United States project sends what it sent before: no market sentence', async () => {
  for (const engine of ENGINES) assert.doesNotMatch(await sentBody(engine, 'US'), /The person asking/, engine);
});

test('a market typed as a country name also sets the structured location where the API has one', async () => {
  for (const engine of ['chatgpt', 'claude'] as const) assert.match(await sentBody(engine, 'Germany'), /"country":"DE"/, engine);
});

// ---- cited vs merely found sources

async function citationsOf(engine: EngineId, host: string, reply: unknown) {
  const saved = REPLIES[host];
  REPLIES[host] = reply;
  try {
    const r = await PROVIDERS[engine].search('q?', { apiKey: 'test-key-not-real', model: 'm', market: 'US' });
    return r.citations.map((c) => `${c.url}${c.retrieved ? ' found' : ''}`);
  } finally {
    REPLIES[host] = saved;
  }
}

test('Perplexity: results named by an inline marker are cited, the others only found', async () => {
  const reply = (text: string, annotations: unknown[] = []) => ({ model: 'm', usage: {}, output: [
    { type: 'search_results', results: [1, 2, 3, 4].map((id) => ({ id, url: `https://s${id}.example/`, title: '' })) },
    { type: 'message', content: [{ type: 'output_text', text, annotations }] }] });
  const from = (text: string, annotations?: unknown[]) => citationsOf('perplexity', 'api.perplexity.ai', reply(text, annotations));
  assert.deepEqual(await from('Acme[1] or Beta [3, 4].'), ['https://s1.example/', 'https://s2.example/ found', 'https://s3.example/', 'https://s4.example/']);
  assert.deepEqual(await from('Acme [web:2]. See [1](https://other.example).'), ['https://s1.example/ found', 'https://s2.example/', 'https://s3.example/ found', 'https://s4.example/ found']);
  assert.deepEqual(await from('Acme.', [{ type: 'url_citation', url: 'https://s2.example/' }]), ['https://s2.example/']);
});

test('Gemini: chunks backing the answer are cited; without supports all are', async () => {
  const reply = (supports?: unknown[]) => ({ usageMetadata: {}, candidates: [{ content: { parts: [{ text: 'ok' }] }, groundingMetadata: {
    groundingChunks: ['a', 'b', 'c'].map((x) => ({ web: { uri: `https://${x}.example/`, title: x } })), ...(supports ? { groundingSupports: supports } : {}) } }] });
  const host = 'generativelanguage.googleapis.com';
  assert.deepEqual(await citationsOf('gemini', host, reply([{ groundingChunkIndices: [1] }, { groundingChunkIndices: [1, 2] }])),
    ['https://b.example/', 'https://c.example/', 'https://a.example/ found']);
  assert.deepEqual(await citationsOf('gemini', host, reply()), ['https://a.example/', 'https://b.example/', 'https://c.example/']);
});

test('Claude: search results stand in as found only when the answer cites nothing', async () => {
  const reply = (citations?: unknown[]) => ({ ...(REPLIES['api.anthropic.com'] as object), content: [
    { type: 'web_search_tool_result', tool_use_id: 't', content: [{ type: 'web_search_result', url: 'https://a.example/', title: 'A' }, { type: 'web_search_result', url: 'https://b.example/', title: 'B' }] },
    { type: 'text', text: 'ok', ...(citations ? { citations } : {}) }] });
  assert.deepEqual(await citationsOf('claude', 'api.anthropic.com', reply()), ['https://a.example/ found', 'https://b.example/ found']);
  assert.deepEqual(await citationsOf('claude', 'api.anthropic.com', reply([{ type: 'web_search_result_location', url: 'https://b.example/', title: 'B' }])), ['https://b.example/']);
});
