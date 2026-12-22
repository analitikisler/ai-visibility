// The interface's language decides the language of findings, actions, audits, reports and errors.
import './setup.ts';
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { z } from 'zod';
import { listAudits } from '../src/audit/index.ts';
import { AI_AGENTS } from '../src/data/ai-agents.ts';
import { AGENT_DESCRIPTIONS_TR } from '../src/data/ai-agents-tr.ts';
import { withLang } from '../src/lib/lang.ts';
import { phraseTr, translateError } from '../src/lib/phrases-tr.ts';
import { computeDiagnosis } from '../src/services/diagnose.ts';
import { listEvents, recordEvent } from '../src/services/events.ts';
import { getProject } from '../src/services/projects.ts';
import { listRecommendations } from '../src/services/recommendations.ts';
import { buildReport } from '../src/services/report.ts';
import { seedDemo } from '../src/services/seed.ts';
import type { Project } from '../../shared/types.ts';

let project: Project;
before(() => {
  project = getProject(seedDemo().id)!;
});

/** English that only the app would write; brand names, prompts and page titles may contain any English. */
const ENGLISH = /\b(?:answers?|mentions?|prompts?|visibility|cited|competitors|pages? AI|audit|robots rules|website|publish|get|improve|missing|found|returned)\b/i;
/** Text with quoted prompts and page titles, addresses, paths, tags and schema names taken out. */
const own = (s: string) => s.replace(/“[^”]*”/g, '').replace(/"[^"]*"/g, '').replace(/\(?https?:\S+/g, '').replace(/<[^>]*>/g, '').replace(/\/[\w/-]+/g, '').replaceAll('WebSite', '');

test('diagnosis, actions, audits and reports are written in Turkish', async () => {
  const texts = await withLang('tr', async () => {
    const ctx = computeDiagnosis(project, 30);
    const recs = await listRecommendations(project, ctx);
    const report = await buildReport(project, 7);
    return [
      ...ctx.diagnosis.drivers.flatMap((d) => [d.name, d.explanation, ...d.evidence]),
      ...recs.flatMap((r) => [r.title, r.description, ...r.evidence]),
      ...listAudits(project.id).flatMap((a) => a.checks.flatMap((c) => [c.title, c.detail, c.fix ?? ''])),
      report.headline, ...report.highlights, ...report.risks,
    ];
  });
  assert.ok(texts.length > 100);
  assert.deepEqual(texts.filter((t) => ENGLISH.test(own(t))), []);
  assert.deepEqual(texts.filter((t) => /\d%|—/.test(own(t))), []);
});

test('English stays the default, with the same actions and numbers', async () => {
  const en = await listRecommendations(project);
  const tr = await withLang('tr', () => listRecommendations(project));
  assert.deepEqual(tr.map((r) => [r.key, r.priority, r.draft]), en.map((r) => [r.key, r.priority, r.draft]));
  assert.ok(en.every((r) => !/[ğşıİ]/.test(own(r.title + r.description))));
});

test('one stored audit reads in either language', () => {
  const title = () => listAudits(project.id)[0]!.checks.find((c) => c.id === 'homepage_reachable')!.title;
  assert.equal(title(), 'Homepage reachable');
  assert.equal(withLang('tr', title), 'Ana sayfanın açılması');
  assert.equal('checksTr' in listAudits(project.id)[0]!, false);
});

test('events and errors are translated where shown; unknown ones are left alone', async () => {
  recordEvent(project.id, 'competitor_added', 'Competitor added: Test Marka');
  assert.ok(listEvents(project.id, 1).some((e) => e.title === 'Competitor added: Test Marka'));
  assert.ok(withLang('tr', () => listEvents(project.id, 1)).some((e) => e.title === 'Rakip eklendi: Test Marka'));
  assert.equal(phraseTr('Something new'), 'Something new');
  assert.equal(phraseTr('Removed 12 simulated answers'), '12 simülasyon yanıtı kaldırıldı');
  assert.equal(phraseTr('A check is running. Try again when it finishes'), 'Bir kontrol sürüyor. Bitince yeniden deneyin');
  assert.equal(phraseTr("Can't audit this URL: 10.0.0.1 is a private or reserved address — only public websites can be fetched"), 'Bu adres denetlenemez: 10.0.0.1 özel ya da ayrılmış bir adres, yalnızca herkese açık siteler açılabilir');
  const res = await translateError(Response.json({ error: 'Project not found' }, { status: 404 }));
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'Proje bulunamadı' });
});

test('every known agent has a Turkish description', () => {
  assert.deepEqual(AI_AGENTS.map((a) => a.id).filter((id) => !AGENT_DESCRIPTIONS_TR[id]), []);
});

test('validation reasons are translated, one by one', () => {
  const Schema = z.object({ name: z.string().min(1), color: z.string().max(3), tier: z.enum(['a', 'b']), n: z.number().max(5) });
  const messages = [...Schema.safeParse({ name: '', color: 'long', tier: 'c', n: 9 }).error!.issues, ...Schema.safeParse({}).error!.issues].map((i) => i.message);
  assert.equal(messages.length, 8);
  for (const m of messages) assert.notEqual(phraseTr(m), m, m);
  assert.equal(phraseTr(messages.slice(0, 2).join('; ')), 'boş bırakılamaz; en fazla 3 karakter olabilir');
  assert.equal(phraseTr(`Invalid input: name: ${messages[0]}; n: ${messages[3]}`), 'Geçersiz veri: name: boş bırakılamaz; n: en fazla 5 olabilir');
});
