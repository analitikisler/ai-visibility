// What /api/v1 answers (contract: docs/api.md). Built from the same aggregates the workspace shows, in shapes that stay
// put when the workspace's own types change.
import { all, get, run } from '../db/index.ts';
import type { Competitor, EngineId, Kpi, NullableKpi, Project, Run } from '../../../shared/types.ts';
import { engineDef, engineMode, engineModel, liveEngines } from '../engines/catalog.ts';
import { typicalCostUsd } from '../engines/pricing.ts';
import { costSettings } from './cost.ts';
import { getOverview, getPromptStats, getSources, listResponses, windows, type AggFilter } from './monitor.ts';
import {
  addCompetitors, createProject, createPrompts, deleteCompetitor, getProject, listProjects, listPrompts, updateCompetitor, updateProject, updatePrompt,
} from './projects.ts';

export interface ProjectSetup {
  name: string;
  domain: string;
  aliases?: string[];
  market?: string;
  language?: string;
  competitors: { name: string; domain?: string }[];
  questions: string[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (ratio: number) => r2(ratio * 100);
const fold = (s: string) => s.trim().toLocaleLowerCase();

const simulated = (p: Project, e: EngineId) => p.isDemo || engineMode(e) === 'simulated';
const refOf = (projectId: string) => get<{ r: string | null }>('SELECT external_ref r FROM projects WHERE id = ?', [projectId])?.r ?? null;

export function projectV1(p: Project) {
  return {
    id: p.id, ref: refOf(p.id), name: p.name, domain: p.domain, market: p.market, language: p.language, demo: p.isDemo,
    competitors: p.competitors.map(({ name, domain }) => ({ name, domain })),
    questions: p.promptCount,
    assistants: p.engines.map((id) => ({ id, name: engineDef(id).name, simulated: simulated(p, id) })),
    lastCheckAt: p.lastRunAt,
  };
}

export const projectsV1 = () => listProjects().map(projectV1);

/** Value and the period before. Without answers there is nothing to report, so null and not 0. */
const metric = (k: Kpi | NullableKpi, any: boolean) =>
  !any || k.value === null ? { value: null, previous: null } : { value: k.value, previous: k.delta === null ? null : r2(k.value - k.delta) };

export function summaryV1(p: Project, f: AggFilter) {
  const o = getOverview(p.id, f);
  const { cur, prev } = windows(f.days, f.to);
  const active = f.activeOnly ? ' AND prompt_id IN (SELECT id FROM prompts WHERE project_id = ? AND active = 1)' : '';
  const count = (from: string, to: string) =>
    get<{ n: number; s: number | null }>(
      `SELECT COUNT(*) n, SUM(mode = 'simulated') s FROM responses WHERE project_id = ? AND day BETWEEN ? AND ? AND error IS NULL${active}`,
      active ? [p.id, from, to, p.id] : [p.id, from, to],
    )!;
  const now = count(cur.from, cur.to);
  const any = now.n > 0;
  const domains = new Map(p.competitors.map((c) => [c.id, c.domain]));
  const { visibilityScore, avgPosition } = o.kpis;
  return {
    project: projectV1(p),
    period: cur,
    previous: prev,
    answers: { total: now.n, simulated: now.s ?? 0, previous: count(prev.from, prev.to).n },
    metrics: {
      visibility: { ...metric(visibilityScore, any), margin: any ? (visibilityScore.margin ?? null) : null, noise: visibilityScore.deltaInNoise ?? false },
      shareOfVoice: metric(o.kpis.shareOfVoice, any),
      // The workspace shows 0 for "never named"; here that is no position at all.
      averagePosition: metric(avgPosition, avgPosition.value > 0),
      sentiment: metric(o.kpis.sentiment, any),
      mentions: metric(o.kpis.mentions, any),
      citations: metric(o.kpis.citations, any),
    },
    brands: o.leaderboard.map((e) => ({
      name: e.name, domain: e.isBrand ? p.domain : (domains.get(e.key) ?? ''), own: e.isBrand,
      visibility: any ? pct(e.visibility) : null, shareOfVoice: any ? pct(e.shareOfVoice) : null, averagePosition: e.avgPosition, mentions: e.mentions,
    })),
    assistants: o.engines.map((e) => ({ id: e.engine, name: e.name, simulated: e.mode === 'simulated', answers: e.responses, visibility: e.responses ? pct(e.visibility) : null })),
    questions: getPromptStats(p.id, f)
      .filter((s) => s.prompt.active || (!f.activeOnly && s.responses > 0))
      .map((s) => ({
        id: s.prompt.id, text: s.prompt.text, active: s.prompt.active, answers: s.responses, visibility: s.responses ? pct(s.visibility) : null,
        leader: s.topCompetitor ? { name: s.topCompetitor.name, visibility: pct(s.topCompetitor.visibility) } : null,
      })),
    sources: getSources(p.id, f).sources.slice(0, 15).map((s) => ({
      domain: s.domain, type: s.sourceType, citations: s.citations, share: pct(s.share), namesBrand: pct(s.brandMentionedRate),
      url: s.sampleUrls[0]?.url ?? '', title: s.sampleUrls[0]?.title ?? '',
    })),
    trend: o.visibilityTrend.filter((d) => typeof d.brand === 'number').map((d) => ({ day: d.day, visibility: pct(d.brand as number) })),
  };
}

export function answersV1(p: Project, f: AggFilter, limit: number, offset: number) {
  const { cur } = windows(f.days, f.to);
  const page = listResponses(p.id, { failed: false, from: cur.from, to: cur.to, activeOnly: f.activeOnly, limit, offset });
  return {
    total: page.total,
    answers: page.items.map((a) => ({
      id: a.id, question: a.promptText, assistant: a.engine, model: a.model, simulated: a.mode === 'simulated', at: a.createdAt, text: a.text,
      namesBrand: a.brandMentioned, position: a.brandPosition, brands: a.mentions.map((m) => m.entityName),
      sources: a.citations.filter((c) => !c.retrieved).map(({ url, title, domain }) => ({ url, title, domain })),
    })),
  };
}

/** What asking every active question once more would cost at list prices, before today's answers are reused. */
export function fullCheckUsd(p: Project): number {
  const questions = listPrompts(p.id).filter((q) => q.active).length;
  const live = p.engines.filter((e) => !simulated(p, e));
  return live.reduce((sum, e) => sum + questions * costSettings().samplesPerPrompt * typicalCostUsd(e, engineModel(e), { batch: false }), 0);
}

export function checkV1(r: Run) {
  const project = getProject(r.projectId);
  const live = r.engines.filter((e) => project && !simulated(project, e));
  // Every engine is asked the same number of times, unless today's answers were reused.
  const each = r.engines.length ? r.totalJobs / r.engines.length : 0;
  const estimate = live.reduce((sum, e) => sum + each * typicalCostUsd(e, engineModel(e), { batch: r.mode === 'batch' }), 0);
  return {
    id: r.id, projectId: r.projectId, status: r.status, asks: r.totalJobs, done: r.doneJobs, failed: r.failedJobs, reused: r.reusedJobs ?? 0,
    estimatedUsd: Math.round(estimate * 1e4) / 1e4, costUsd: Math.round((r.costUsd ?? 0) * 1e4) / 1e4, error: r.error, startedAt: r.startedAt, finishedAt: r.finishedAt,
  };
}

function syncCompetitors(p: Project, wanted: ProjectSetup['competitors']): void {
  const have = new Map(p.competitors.map((c): [string, Competitor] => [fold(c.name), c]));
  const names = new Set(wanted.map((c) => fold(c.name)));
  for (const c of p.competitors) if (!names.has(fold(c.name))) deleteCompetitor(c.id);
  for (const c of wanted) {
    const old = have.get(fold(c.name));
    if (old && c.domain !== undefined) updateCompetitor(old.id, { domain: c.domain });
  }
  const missing = wanted.filter((c) => !have.has(fold(c.name)));
  if (missing.length) addCompetitors(p.id, missing);
}

function syncQuestions(projectId: string, wanted: string[]): void {
  const texts = new Set(wanted.map(fold));
  const have = listPrompts(projectId);
  for (const q of have) if (q.active !== texts.has(fold(q.text))) updatePrompt(q.id, { active: texts.has(fold(q.text)) });
  const known = new Set(have.map((q) => fold(q.text)));
  const missing = wanted.filter((q) => !known.has(fold(q)));
  if (missing.length) createPrompts(projectId, missing.map((text) => ({ text })));
}

/** Makes the caller's project match `s`, creating it the first time. */
export function setUpProject(ref: string, s: ProjectSetup): { project: Project; created: boolean } {
  const unique = <T>(list: T[], key: (t: T) => string) => [...new Map(list.map((x) => [fold(key(x)), x])).values()];
  const competitors = unique(s.competitors, (c) => c.name);
  const questions = unique(s.questions, (q) => q);
  const fields = { name: s.name, domain: s.domain, aliases: s.aliases, market: s.market, language: s.language };
  const id = get<{ id: string }>('SELECT id FROM projects WHERE external_ref = ?', [ref])?.id;
  if (!id) {
    // Never on a schedule: nobody in the workspace asked for it, and a check costs money.
    const live = liveEngines();
    const p = createProject({ ...fields, schedule: 'manual', engines: live.length ? live : undefined, competitors, prompts: questions.map((text) => ({ text })) });
    run('UPDATE projects SET external_ref = ? WHERE id = ?', [ref, p.id]);
    return { project: getProject(p.id)!, created: true };
  }
  syncCompetitors(updateProject(id, fields)!, competitors);
  syncQuestions(id, questions);
  return { project: getProject(id)!, created: false };
}

export const hasActiveQuestions = (projectId: string) => all('SELECT 1 FROM prompts WHERE project_id = ? AND active = 1 LIMIT 1', [projectId]).length > 0;
