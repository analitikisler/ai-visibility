import './setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saveResponse } from '../src/analysis/persist.ts';
import { all, dayOf, get, id, insert, nowIso } from '../src/db/index.ts';
import type { EngineAnswer } from '../src/engines/types.ts';
import { countSimulatedAnswers, createProject, listPrompts, removeSimulatedAnswers } from '../src/services/projects.ts';

const answer = (mode: EngineAnswer['mode']): EngineAnswer =>
  ({ text: 'Acme Paint is a solid pick. Source: https://example.com/a', citations: [{ url: 'https://example.com/a', title: 'A' }], model: mode === 'live' ? 'gemini-3.8-flash' : 'simulated', mode, latencyMs: 10, error: null });

function newRun(projectId: string, jobs: number): string {
  const runId = id('run');
  insert('runs', { id: runId, project_id: projectId, trigger: 'manual', status: 'completed', engines_json: '["gemini","perplexity"]', total_jobs: jobs,
    done_jobs: jobs, failed_jobs: 0, error: null, day: dayOf(), started_at: nowIso(), finished_at: nowIso(), mode: 'realtime', reused_jobs: 0 });
  return runId;
}

test('simulated answers: removed with their mentions and citations, live answers kept', () => {
  const project = createProject({ name: 'Acme Paint', domain: 'acmepaint.test', prompts: [{ text: 'best wall paint' }, { text: 'best primer' }] });
  const other = createProject({ name: 'Other Brand', domain: 'other.test', prompts: [{ text: 'best wall paint' }] });
  const [p1, p2] = listPrompts(project.id);
  const save = (runId: string, proj: typeof project, promptId: string, engine: 'gemini' | 'perplexity', mode: EngineAnswer['mode']) =>
    saveResponse({ runId, project: proj, promptId, engine, answer: answer(mode), day: dayOf(), createdAt: nowIso() });

  const mixed = newRun(project.id, 4);
  const liveIds = [save(mixed, project, p1!.id, 'gemini', 'live'), save(mixed, project, p2!.id, 'gemini', 'live')];
  save(mixed, project, p1!.id, 'perplexity', 'simulated');
  save(mixed, project, p2!.id, 'perplexity', 'simulated');
  const onlySimulated = newRun(project.id, 1);
  save(onlySimulated, project, p1!.id, 'perplexity', 'simulated');
  const otherRun = newRun(other.id, 1);
  save(otherRun, other, listPrompts(other.id)[0]!.id, 'perplexity', 'simulated');

  assert.equal(countSimulatedAnswers(project.id), 3);
  assert.equal(removeSimulatedAnswers(project.id), 3);

  assert.equal(countSimulatedAnswers(project.id), 0);
  assert.deepEqual(all<{ id: string }>('SELECT id FROM responses WHERE project_id = ? ORDER BY id', [project.id]).map((r) => r.id), [...liveIds].sort());
  const orphans = (table: string) => get<{ n: number }>(`SELECT COUNT(*) n FROM ${table} WHERE response_id NOT IN (SELECT id FROM responses)`)!.n;
  assert.equal(orphans('mentions'), 0);
  assert.equal(orphans('citations'), 0);
  assert.ok(get<{ n: number }>('SELECT COUNT(*) n FROM mentions WHERE project_id = ?', [project.id])!.n > 0, 'live mentions stay');

  // The mixed check keeps its live half; the check that was all simulated is gone.
  assert.deepEqual({ ...get<{ total_jobs: number; done_jobs: number }>('SELECT total_jobs, done_jobs FROM runs WHERE id = ?', [mixed]) }, { total_jobs: 2, done_jobs: 2 });
  assert.equal(get('SELECT 1 FROM runs WHERE id = ?', [onlySimulated]), undefined);
  assert.equal(get<{ n: number }>("SELECT COUNT(*) n FROM project_events WHERE project_id = ? AND title = 'Removed 3 simulated answers'", [project.id])!.n, 1);

  // Other projects are untouched, and a second call has nothing to do.
  assert.equal(countSimulatedAnswers(other.id), 1);
  assert.equal(removeSimulatedAnswers(project.id), 0);
});
