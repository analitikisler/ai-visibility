// /api/v1: the API for other tools. Contract: docs/api.md. It has its own keys and its own error shape, and offers
// nothing the workspace would not show; settings, engine keys and deletes are deliberately not here.
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { normalizeDomain } from '../analysis/citations.ts';
import { dayOf } from '../db/index.ts';
import { accessFor, apiIsOn, type ApiAccess } from '../lib/api-keys.ts';
import { RateLimiter } from '../lib/rate-limit.ts';
import { answersV1, checkV1, fullCheckUsd, hasActiveQuestions, projectsV1, projectV1, setUpProject, summaryV1 } from '../services/api-v1.ts';
import type { AggFilter } from '../services/monitor.ts';
import { getProject } from '../services/projects.ts';
import { getRun, startRun } from '../services/runs.ts';

const MAX_DAYS = 366;
const DAY_MS = 86_400_000;

class ApiError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503;
  readonly code: string;
  constructor(status: ApiError['status'], code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const notFound = (what: string) => new ApiError(404, 'not_found', `${what} not found`);

function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  throw new ApiError(400, 'bad_request', r.error.issues.map((i) => `${i.path.map(String).join('.') || 'body'}: ${i.message}`).join('; '));
}

const Day = z.string().refine((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'must be a day like 2026-01-31');
const Period = z.object({ from: Day.optional(), to: Day.optional(), questions: z.enum(['all', 'active']).default('all') });
const Paging = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20), offset: z.coerce.number().int().min(0).default(0) });
const isDomain = (d: string) => /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(normalizeDomain(d));
const Name = z.string().trim().min(1).max(120);
const Setup = z.object({
  name: Name,
  domain: z.string().trim().max(253).refine(isDomain, 'must be a domain like acme.com'),
  aliases: z.array(Name).max(20).optional(),
  market: z.string().trim().min(2).max(40).optional(),
  language: z.string().trim().min(2).max(10).optional(),
  competitors: z.array(z.object({ name: Name, domain: z.string().trim().max(253).refine((d) => d === '' || isDomain(d), 'must be a domain like acme.com').optional() })).max(20).default([]),
  questions: z.array(z.string().trim().min(3).max(500)).min(1).max(50),
});
const Ref = z.string().regex(/^[\w.:-]{1,80}$/, 'ref: letters, digits, . _ : - and at most 80 characters');

function filter(c: Context): AggFilter {
  const q = parse(Period, { from: c.req.query('from'), to: c.req.query('to'), questions: c.req.query('questions') });
  const to = q.to ?? dayOf();
  const from = q.from ?? dayOf(new Date(Date.parse(to) - 29 * DAY_MS));
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
  if (days < 1) throw new ApiError(400, 'bad_request', 'from: must not be after to');
  if (days > MAX_DAYS) throw new ApiError(400, 'bad_request', `from: at most ${MAX_DAYS} days`);
  return { days, to, activeOnly: q.questions === 'active' };
}

const project = (id: string) => {
  const p = getProject(id);
  if (!p) throw notFound('Project');
  return p;
};

type Env = { Variables: { access: ApiAccess } };
const app = new Hono<Env>();
const perKey = new RateLimiter(2, 120);
const strangers = new RateLimiter(1, 30);

app.use('*', async (c, next) => {
  c.header('cache-control', 'no-store');
  c.header('x-content-type-options', 'nosniff');
  if (!apiIsOn()) throw new ApiError(503, 'api_off', 'The API is off: no API_READ_KEY or API_MANAGE_KEY is set on the server');
  const access = accessFor(c.req.header('authorization'));
  // Wrong keys share one allowance, so guessing is slow and never uses up a real caller's.
  const wait = access ? perKey.take(access) : strangers.take('all');
  if (wait) {
    c.header('retry-after', String(wait));
    throw new ApiError(429, 'too_many_requests', `Too many requests: wait ${wait} s`);
  }
  if (!access) throw new ApiError(401, 'unauthorized', 'Send a valid key as "Authorization: Bearer <key>"');
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && access !== 'manage') throw new ApiError(403, 'read_only', 'This needs the manage key');
  c.set('access', access);
  await next();
});
app.use('*', bodyLimit({ maxSize: 256 * 1024, onError: () => { throw new ApiError(413, 'too_large', 'Request body too large (max 256 KB)'); } }));

app.get('/', (c) => c.json({ service: 'ai-visibility', version: 1, access: c.get('access') }));
app.get('/projects', (c) => c.json({ projects: projectsV1() }));
app.get('/projects/:id', (c) => c.json(projectV1(project(c.req.param('id')))));
app.get('/projects/:id/summary', (c) => c.json(summaryV1(project(c.req.param('id')), filter(c))));
app.get('/projects/:id/answers', (c) => {
  const { limit, offset } = parse(Paging, { limit: c.req.query('limit'), offset: c.req.query('offset') });
  return c.json(answersV1(project(c.req.param('id')), filter(c), limit, offset));
});
app.get('/checks/:id', (c) => {
  const r = getRun(c.req.param('id'));
  if (!r) throw notFound('Check');
  return c.json(checkV1(r));
});

app.put('/projects/by-ref/:ref', async (c) => {
  const ref = parse(Ref, c.req.param('ref'));
  const body = await c.req.json().catch(() => {
    throw new ApiError(400, 'bad_request', 'body: not valid JSON');
  });
  const { project: p, created } = setUpProject(ref, parse(Setup, body));
  return c.json(projectV1(p), created ? 201 : 200);
});

app.post('/projects/:id/checks', async (c) => {
  const p = project(c.req.param('id'));
  if (!hasActiveQuestions(p.id)) throw new ApiError(409, 'nothing_to_ask', 'The project has no active questions');
  const text = await c.req.text();
  let body: unknown = {};
  try {
    if (text) body = JSON.parse(text);
  } catch {
    throw new ApiError(400, 'bad_request', 'body: not valid JSON');
  }
  const { maxUsd } = parse(z.object({ maxUsd: z.number().min(0).optional() }), body);
  const estimate = fullCheckUsd(p);
  if (maxUsd !== undefined && estimate > maxUsd) throw new ApiError(409, 'too_expensive', `This check is estimated at $${estimate.toFixed(2)}, over the limit of $${maxUsd.toFixed(2)}`);
  return c.json(checkV1(startRun(p, { trigger: 'manual', mode: 'realtime' })), 202);
});

app.all('*', () => {
  throw notFound('Route');
});

app.onError((err, c) => {
  if (err instanceof ApiError) return c.json({ error: { code: err.code, message: err.message } }, err.status);
  if (err instanceof HTTPException && err.status < 500) return c.json({ error: { code: 'bad_request', message: err.message } }, err.status);
  console.error('[api v1]', c.req.method, c.req.path, err);
  return c.json({ error: { code: 'internal', message: 'Internal server error' } }, 500);
});

export default app;
