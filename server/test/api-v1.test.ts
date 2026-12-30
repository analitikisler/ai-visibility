import './setup.ts';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { mayEnter } from '../../deploy/cloudflare/access.ts';
import { daysAgo, get, run, setSetting } from '../src/db/index.ts';
import v1 from '../src/routes/v1.ts';
import { getOverview } from '../src/services/monitor.ts';
import { createProject, getProject } from '../src/services/projects.ts';

const READ = 'r'.repeat(40);
const MANAGE = 'm'.repeat(40);
beforeEach(() => {
  process.env.API_READ_KEY = READ;
  process.env.API_MANAGE_KEY = MANAGE;
});

async function call(method: string, path: string, key: string | null = MANAGE, body?: unknown): Promise<{ status: number; body: any; headers: Headers }> {
  const res = await v1.request(path, {
    method, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), headers: res.headers };
}
const setup = { name: 'Acme', domain: 'acme.example.com', market: 'TR', language: 'tr', competitors: [{ name: 'Globex', domain: 'globex.example.com' }, { name: 'Initech' }], questions: ['en iyi kahve hangisi?', 'hangi kahve markası güvenilir?'] };

async function checked(projectId: string) {
  let check = (await call('POST', `/projects/${projectId}/checks`)).body;
  for (let i = 0; i < 300 && !['completed', 'failed'].includes(check.status); i++) {
    await new Promise((r) => setTimeout(r, 20));
    check = (await call('GET', `/checks/${check.id}`)).body;
  }
  return check;
}

test('no key, a wrong key, a short key and the read key', async () => {
  assert.deepEqual([(await call('GET', '/', null)).status, (await call('GET', '/', 'x'.repeat(40))).status], [401, 401]);
  assert.deepEqual((await call('GET', '/', READ)).body, { service: 'ai-visibility', version: 1, access: 'read' });
  assert.equal((await call('GET', '/')).body.access, 'manage');

  // The read key writes nothing, whatever the address.
  for (const [method, path] of [['PUT', '/projects/by-ref/a'], ['POST', '/projects/prj_x/checks'], ['DELETE', '/projects/prj_x']] as const) {
    const r = await call(method, path, READ, setup);
    assert.deepEqual([r.status, r.body.error.code], [403, 'read_only']);
  }
  // Settings and deletes are not part of this API, not even with the manage key.
  assert.equal((await call('DELETE', '/projects/prj_x')).status, 404);
  assert.equal((await call('GET', '/settings')).status, 404);

  process.env.API_READ_KEY = 'short';
  assert.equal((await call('GET', '/', 'short')).status, 401);
  delete process.env.API_READ_KEY;
  delete process.env.API_MANAGE_KEY;
  const off = await call('GET', '/', READ);
  assert.deepEqual([off.status, off.body.error.code, off.headers.get('cache-control')], [503, 'api_off', 'no-store']);
});

test('on Cloudflare a machine login opens /api/v1 and nothing else', () => {
  const machine = { common_name: 'abc.access', sub: '' };
  assert.deepEqual(['/api/v1', '/api/v1/projects', '/api/v10', '/api/settings', '/api/projects', '/'].map((p) => mayEnter(p, machine)), [true, true, false, false, false, false]);
  assert.equal(mayEnter('/api/settings', { email: 'someone@example.com' }), true);
  assert.equal(mayEnter('/api/settings', { email: '' }), false);
});

test('setting a project up twice makes one project, and the second time it matches the new list', async () => {
  const first = await call('PUT', '/projects/by-ref/room:1', MANAGE, setup);
  assert.equal(first.status, 201);
  assert.deepEqual([first.body.ref, first.body.questions, first.body.competitors.length], ['room:1', 2, 2]);
  assert.equal(get<{ s: string }>('SELECT schedule s FROM projects WHERE id = ?', [first.body.id])!.s, 'manual');

  const same = await call('PUT', '/projects/by-ref/room:1', MANAGE, setup);
  assert.deepEqual([same.status, same.body.id, same.body.questions], [200, first.body.id, 2]);

  const changed = await call('PUT', '/projects/by-ref/room:1', MANAGE, { ...setup, competitors: [{ name: 'globex' }, { name: 'Umbrella' }], questions: ['EN IYI kahve?', 'hangi kahve markası güvenilir?', 'hangi kahve markası güvenilir?'] });
  assert.deepEqual(changed.body.competitors.map((c: { name: string }) => c.name).sort(), ['Globex', 'Umbrella']);
  assert.equal(changed.body.questions, 2);
  // The dropped question is paused, not deleted.
  assert.equal(get<{ n: number }>('SELECT COUNT(*) n FROM prompts WHERE project_id = ?', [first.body.id])!.n, 3);

  const bad = await call('PUT', '/projects/by-ref/room:2', MANAGE, { ...setup, domain: 'not a domain', questions: [] });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error.message, /domain:.*questions:/);
});

test('a check, and the summary and answers it leaves', async () => {
  const p = (await call('PUT', '/projects/by-ref/sum', MANAGE, setup)).body;
  const before = (await call('GET', `/projects/${p.id}/summary`, READ)).body;
  // Nothing asked yet: null, not zero.
  assert.deepEqual([before.answers.total, before.metrics.visibility.value, before.metrics.mentions.value, before.brands[0].visibility], [0, null, null, null]);

  const check = await checked(p.id);
  assert.deepEqual([check.status, check.asks, check.done, check.costUsd], ['completed', 2 * p.assistants.length, 2 * p.assistants.length, 0]);
  assert.equal((await call('POST', `/projects/${p.id}/checks`)).body.reused, check.asks, 'the same day is not asked twice');

  const s = (await call('GET', `/projects/${p.id}/summary`, READ)).body;
  const own = getOverview(p.id, { days: 30 });
  assert.deepEqual([s.answers.total, s.answers.simulated], [check.asks, check.asks], 'samples are declared');
  assert.equal(s.metrics.visibility.value, own.kpis.visibilityScore.value, 'the same number the workspace shows');
  assert.equal(s.metrics.visibility.previous, null);
  assert.equal(s.brands.length, 3);
  assert.equal(s.questions.length, 2);
  assert.deepEqual(s.trend.length, 1);

  const a = (await call('GET', `/projects/${p.id}/answers?limit=3`, READ)).body;
  assert.deepEqual([a.total, a.answers.length, a.answers[0].simulated], [check.asks, 3, true]);
});

test('a period in the past, the one before it, and paused questions', async () => {
  const p = (await call('PUT', '/projects/by-ref/period', MANAGE, setup)).body;
  const check = await checked(p.id);
  // As if one question had been answered ten days ago and the other seventeen days ago.
  const [q1, q2] = (await call('GET', `/projects/${p.id}/summary`, READ)).body.questions.map((q: { id: string }) => q.id);
  for (const t of ['responses', 'mentions', 'citations']) {
    run(`UPDATE ${t} SET day = ? WHERE prompt_id = ?`, [daysAgo(10), q1]);
    run(`UPDATE ${t} SET day = ? WHERE prompt_id = ?`, [daysAgo(17), q2]);
  }
  const url = `/projects/${p.id}/summary?from=${daysAgo(13)}&to=${daysAgo(7)}`;
  const s = (await call('GET', url, READ)).body;
  assert.deepEqual([s.period, s.previous], [{ from: daysAgo(13), to: daysAgo(7) }, { from: daysAgo(20), to: daysAgo(14) }]);
  assert.deepEqual([s.answers.total, s.answers.previous], [check.asks / 2, check.asks / 2]);
  assert.notEqual(s.metrics.visibility.previous, null);
  assert.equal((await call('GET', `/projects/${p.id}/answers?from=${daysAgo(13)}&to=${daysAgo(7)}`, READ)).body.total, check.asks / 2);
  assert.equal((await call('GET', `/projects/${p.id}/summary?from=${daysAgo(3)}`, READ)).body.answers.total, 0);

  run('UPDATE prompts SET active = 0 WHERE id = ?', [q1]);
  assert.equal((await call('GET', url, READ)).body.answers.total, check.asks / 2);
  const active = (await call('GET', `${url}&questions=active`, READ)).body;
  assert.deepEqual([active.answers.total, active.questions.length], [0, 1]);
});

test('what is not valid is refused with a reason', async () => {
  const p = createProject({ name: 'Empty', domain: 'empty.example.com' });
  for (const q of ['from=2026-02-30', 'from=yesterday', 'from=2026-02-02&to=2026-02-01', 'from=2024-01-01&to=2026-01-01', 'questions=some']) {
    assert.deepEqual([q, (await call('GET', `/projects/${p.id}/summary?${q}`, READ)).status], [q, 400]);
  }
  assert.equal((await call('GET', `/projects/${p.id}/answers?limit=101`, READ)).status, 400);
  assert.equal((await call('GET', '/projects/prj_none/summary', READ)).status, 404);
  assert.equal((await call('GET', '/checks/run_none', READ)).status, 404);
  assert.deepEqual((await call('POST', `/projects/${p.id}/checks`)).body.error.code, 'nothing_to_ask');
  assert.equal((await call('PUT', '/projects/by-ref/big', MANAGE, { ...setup, note: 'x'.repeat(300_000) })).status, 413);
});

test('guessing keys is slowed down without locking a real caller out', async () => {
  let last = 0;
  for (let i = 0; i < 40; i++) last = (await call('GET', '/', 'y'.repeat(40))).status;
  assert.equal(last, 429);
  assert.equal((await call('GET', '/', READ)).status, 200);
});

test('a check over the limit sent with it asks nothing', async () => {
  const p = (await call('PUT', '/projects/by-ref/limit', MANAGE, setup)).body;
  const url = `/projects/${p.id}/checks`;
  setSetting('OPENAI_API_KEY', 'not-a-key');
  try {
    assert.ok(getProject(p.id)!.engines.includes('chatgpt'));
    const r = await call('POST', url, MANAGE, { maxUsd: 0 });
    assert.deepEqual([r.status, r.body.error.code], [409, 'too_expensive']);
    assert.equal(get<{ n: number }>('SELECT COUNT(*) n FROM runs WHERE project_id = ?', [p.id])!.n, 0);
  } finally {
    setSetting('OPENAI_API_KEY', null);
  }
  assert.equal((await call('POST', url, MANAGE, { maxUsd: -1 })).status, 400);
  // Simulated answers cost nothing.
  assert.equal((await call('POST', url, MANAGE, { maxUsd: 0 })).status, 202);
});
