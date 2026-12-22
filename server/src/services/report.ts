// Report: weekly brief (headline, highlights, risks) built from monitor aggregates, diagnosis, recommendations and
// crawler/referral trends — plus CSV exports.
import { L } from '../lib/lang.ts';
import { all, daysAgo, get, nowIso } from '../db/index.ts';
import { getCrawlerOverview, getReferralOverview, rangeFor } from '../crawlers/overview.ts';
import type { Project, Report } from '../../../shared/types.ts';
import { getOverview } from './monitor.ts';
import { computeDiagnosis, num, pct, plural, shortDate, signed } from './diagnose.ts';
import { listRecommendations, mostCitedPages } from './recommendations.ts';

const round = (x: number) => Math.round(x);
/** Whole points (integer points); changes under half a point count as flat. */
const pts = (d: number) => {
  const n = Math.round(Math.abs(d));
  return L(`${n} ${n === 1 ? 'pt' : 'pts'}`, `${n} puan`);
};
const isFlat = (d: number | null): d is null => d === null || Math.abs(d) < 0.5;
/** Relative change in percent (`cur` vs `cur - delta`), or null without a usable previous value. */
const changePct = (cur: number, delta: number | null) => (delta === null || cur - delta <= 0 ? null : (delta / (cur - delta)) * 100);
/** `+8.0%` / `−6.3%` / `+12%` (true minus, BRAND percent precision). */
const rel = (ch: number) => `${ch > 0 ? '+' : ''}${pct(ch / 100)}`;
const clip = (t: string, n = 80) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** Visibility (0..1) per entity key ('brand' or competitor id) for a day window — used for leaderboard movement. */
function visibilityBetween(projectId: string, from: string, to: string): Map<string, number> {
  const total = get<{ n: number }>('SELECT COUNT(*) n FROM responses WHERE project_id = ? AND day BETWEEN ? AND ? AND error IS NULL', [projectId, from, to])?.n ?? 0;
  const out = new Map<string, number>();
  if (!total) return out;
  for (const r of all<{ k: string; m: number }>(
    `SELECT CASE WHEN entity_type = 'brand' THEN 'brand' ELSE competitor_id END k, COUNT(DISTINCT response_id) m
     FROM mentions WHERE project_id = ? AND day BETWEEN ? AND ? GROUP BY k`,
    [projectId, from, to],
  )) out.set(r.k, r.m / total);
  return out;
}

export async function buildReport(project: Project, days: number): Promise<Report> {
  const B = project.name;
  const overview = getOverview(project.id, { days });
  // Diagnosis, lost prompts and recommendations use the report's own window, so every number in the brief agrees.
  const ctx = computeDiagnosis(project, days);
  const recs = await listRecommendations(project, ctx);
  const hasBots = !!get('SELECT 1 FROM bot_events WHERE project_id = ? LIMIT 1', [project.id]);
  const crawler = hasBots ? await getCrawlerOverview(project, days, { missedPages: false }) : null;
  const referrals = getReferralOverview(project.id, days);
  const period = days === 7 ? L('this week', 'bu hafta') : L(`over the last ${days} days`, `son ${days} günde`);
  const r = rangeFor(days);

  const k = overview.kpis;
  const lb = overview.leaderboard;
  const me = lb.find((e) => e.isBrand);
  const leader = lb[0];
  const runnerUp = lb.find((e) => !e.isBrand);
  const prevVis = visibilityBetween(project.id, r.prevFrom, r.prevTo);
  const hasPrev = prevVis.size > 0;
  const prevRank = hasPrev
    ? [...lb].sort((a, b) => (prevVis.get(b.key) ?? 0) - (prevVis.get(a.key) ?? 0)).findIndex((e) => e.isBrand) + 1
    : null;

  // ---- headline
  let headline: string;
  if (!overview.totals.responses) {
    headline = L(`No AI answers were collected for ${B} ${period} — run a check to start tracking visibility.`, `${B} için ${period} yapay zekâ yanıtı toplanmadı. Görünürlüğü izlemek için bir kontrol başlatın.`);
  } else {
    const v = k.visibilityScore;
    // A change inside the margin of error is reported as steady, not as a rise or fall.
    const trend = v.delta === null ? L(`stands at ${round(v.value)}`, `${round(v.value)} düzeyinde`) : isFlat(v.delta) || v.deltaInNoise ? L(`held steady at ${round(v.value)}`, `${round(v.value)} düzeyinde sabit kaldı`) : L(`${v.delta > 0 ? 'rose' : 'fell'} ${pts(v.delta)} to ${round(v.value)}`, `${pts(v.delta)} ${v.delta > 0 ? 'artarak' : 'düşerek'} ${round(v.value)} oldu`);
    const standing = !me || !leader ? '' : me.rank === 1
      ? L(`${B} leads the category${runnerUp ? `, ahead of ${runnerUp.name} (${round(runnerUp.visibility * 100)})` : ''}`, `${B} kategoride lider${runnerUp ? `. En yakını ${runnerUp.name} (${round(runnerUp.visibility * 100)})` : ''}`)
      : L(`${leader.name} still leads at ${round(leader.visibility * 100)} and ${B} ranks #${me.rank} of ${lb.length}`, `Lider hâlâ ${leader.name} (${round(leader.visibility * 100)}). ${B}, ${lb.length} marka içinde #${me.rank}`);
    headline = L(`${B}'s AI visibility ${trend} ${period}${standing ? `; ${standing}` : ''}.`, `${B} için yapay zekâ görünürlüğü ${period} ${trend}.${standing ? ` ${standing}.` : ''}`);
  }

  // Bullets carry a rank (lower = more important) so the cap keeps the most decision-relevant ones.
  // Highlights hold improvements and neutral facts only; declines always go to risks.
  const wins: [number, string][] = [];
  const losses: [number, string][] = [];
  const bullet = (good: boolean, rank: number, text: string) => (good ? wins : losses).push([rank, text]);

  // ---- visibility & voice
  const vd = k.visibilityScore.delta;
  if (!isFlat(vd) && !k.visibilityScore.deltaInNoise) bullet(vd > 0, 1, L(`Visibility ${vd > 0 ? 'up' : 'down'} ${pts(vd)} to ${round(k.visibilityScore.value)}`, `Görünürlük ${pts(vd)} ${vd > 0 ? 'artarak' : 'düşerek'} ${round(k.visibilityScore.value)} oldu`));
  const sd = k.shareOfVoice.delta;
  if (!isFlat(sd)) bullet(sd > 0, 6, L(`Share of voice ${sd > 0 ? 'up' : 'down'} ${pts(sd)} to ${round(k.shareOfVoice.value)}%`, `Ses payı ${pts(sd)} ${sd > 0 ? 'artarak' : 'düşerek'} %${round(k.shareOfVoice.value)} oldu`));
  if (k.sentiment.delta !== null && Math.abs(k.sentiment.delta) >= 2) {
    bullet(k.sentiment.delta > 0, 7, L(`Sentiment ${k.sentiment.delta > 0 ? 'up' : 'down'} ${pts(k.sentiment.delta)} to ${round(k.sentiment.value)}`, `Duygu ${pts(k.sentiment.delta)} ${k.sentiment.delta > 0 ? 'artarak' : 'düşerek'} ${round(k.sentiment.value)} oldu`));
  }
  const mentionChange = changePct(k.mentions.value, k.mentions.delta);
  if (mentionChange !== null && Math.abs(mentionChange) >= 5) {
    bullet(mentionChange > 0, 8, L(`${plural(k.mentions.value, 'brand mention')} (${rel(mentionChange)} vs previous period)`, `Marka ${num(k.mentions.value)} yanıtta anıldı (önceki döneme göre ${rel(mentionChange)})`));
  }
  if (k.citations.delta !== null && k.citations.delta > 0) {
    bullet(true, 9, L(`${project.domain} cited ${plural(k.citations.value, 'time')} in AI answers (${signed(k.citations.delta)})`, `${project.domain} yapay zekâ yanıtlarında ${num(k.citations.value)} kez kaynak gösterildi (${signed(k.citations.delta)})`));
  }
  if (me && prevRank !== null && prevRank !== me.rank) {
    bullet(me.rank < prevRank, 1, L(`${B} moved from #${prevRank} to #${me.rank} on the leaderboard`, `${B} sıralamada #${prevRank} iken #${me.rank} oldu`));
  }

  // ---- competitors
  if (hasPrev) {
    const movers = lb
      .filter((e) => !e.isBrand && prevVis.has(e.key))
      .map((e) => ({ e, d: (e.visibility - (prevVis.get(e.key) ?? 0)) * 100 }))
      .sort((a, b) => b.d - a.d);
    const gainer = movers[0];
    if (gainer && gainer.d >= 3) bullet(false, 2, L(`${gainer.e.name} gained ${pts(gainer.d)} of visibility (now ${round(gainer.e.visibility * 100)})`, `${gainer.e.name} görünürlükte ${pts(gainer.d)} kazandı (şimdi ${round(gainer.e.visibility * 100)})`));
    const loser = movers[movers.length - 1];
    if (loser && loser.d <= -3) bullet(true, 3, L(`${loser.e.name} lost ${pts(loser.d)} of visibility (now ${round(loser.e.visibility * 100)})`, `${loser.e.name} görünürlükte ${pts(loser.d)} kaybetti (şimdi ${round(loser.e.visibility * 100)})`));
  }

  // ---- engines
  const engines = overview.engines.filter((e) => e.responses > 0).sort((a, b) => b.visibility - a.visibility);
  if (engines.length > 1) {
    const best = engines[0]!;
    const worst = engines[engines.length - 1]!;
    bullet(true, 10, L(`Strongest engine: ${best.name} (${pct(best.visibility)} visibility)`, `En güçlü motor: ${best.name} (görünürlük ${pct(best.visibility)})`));
    if (best.visibility - worst.visibility >= 0.1) bullet(false, 5, L(`Weakest engine: ${worst.name} (${pct(worst.visibility)} vs ${pct(best.visibility)} on ${best.name})`, `En zayıf motor: ${worst.name} (${pct(worst.visibility)}, ${best.name} ${pct(best.visibility)})`));
  }

  // ---- prompts
  const lost = ctx.diagnosis.lostPrompts;
  if (lost.length) {
    const top = lost[0]!;
    const example = L(`"${clip(top.text)}" (${top.winner} ${pct(top.winnerVisibility)} vs ${B} ${pct(top.brandVisibility)})`, `“${clip(top.text)}” (${top.winner} ${pct(top.winnerVisibility)}, ${B} ${pct(top.brandVisibility)})`);
    bullet(false, 1, lost.length === 1 ? L(`1 prompt lost to a competitor: ${example}`, `1 soru rakibe kaptırıldı: ${example}`) : L(`${plural(lost.length, 'prompt')} lost to competitors, e.g. ${example}`, `${num(lost.length)} soru rakiplere kaptırıldı. Örnek: ${example}`));
  }
  const won = [...ctx.brand.stats.promptVis.values()].filter((v) => v.n > 0 && v.m / v.n >= 0.5).length;
  if (won) bullet(true, 4, L(`${B} appears in at least half of the answers for ${num(won)} of ${plural(ctx.brand.cov.prompts, 'prompt')}`, `${B}, ${num(ctx.brand.cov.prompts)} sorudan ${num(won)} tanesinde yanıtların en az yarısında geçiyor`));
  const s = ctx.brand.sent;
  if (s.mentions >= 5 && s.negative / s.mentions >= 0.15) bullet(false, 4, L(`${pct(s.negative / s.mentions)} of mentions are negative`, `Anılmaların ${pct(s.negative / s.mentions)} kadarı olumsuz`));

  // ---- cited pages: third-party ones that were read. A competitor's own site never names the brand, so it says nothing.
  const cited = mostCitedPages(ctx.data, 40);
  const read = cited.filter((p) => p.namesBrand !== null && !p.competitorId);
  if (read.length >= 3) {
    const naming = read.filter((p) => p.namesBrand).length;
    const missing = read.filter((p) => !p.namesBrand && p.rivals.length);
    if (naming) bullet(true, 7, L(`${B} is named on ${num(naming)} of the ${num(read.length)} independent pages AI cites most`, `${B}, yapay zekânın en çok kaynak gösterdiği ${num(read.length)} bağımsız sayfadan ${num(naming)} tanesinde geçiyor`));
    if (missing.length) bullet(false, 3, L(`${plural(missing.length, 'page')} AI cites most ${missing.length === 1 ? 'names' : 'name'} competitors but not ${B}, e.g. "${clip(missing[0]!.title)}" on ${missing[0]!.domain}`, `En çok kaynak gösterilen sayfalardan ${num(missing.length)} tanesinde rakipler geçiyor, ${B} geçmiyor. Örnek: “${clip(missing[0]!.title)}”, ${missing[0]!.domain}`));
  }

  // ---- crawlers (AI agents only, same definition as the Crawlers page and Diagnose), referrals, technical
  if (crawler) {
    const t = crawler.totals.visits;
    const ch = changePct(t.value, t.delta);
    if (ch !== null && Math.abs(ch) >= 5) bullet(ch > 0, 5, L(`AI crawler visits ${ch > 0 ? 'up' : 'down'} ${pct(Math.abs(ch) / 100)} to ${num(t.value)}`, `Yapay zekâ botu ziyaretleri ${pct(Math.abs(ch) / 100)} ${ch > 0 ? 'artarak' : 'azalarak'} ${num(t.value)} oldu`));
    for (const a of crawler.newAgents.slice(0, 2)) bullet(true, 5, L(`New agent: ${a.name} first seen ${shortDate(a.firstSeen)}`, `Yeni bot: ${a.name}, ilk görülme ${shortDate(a.firstSeen)}`));
  }
  const rv = referrals.totals.visits;
  if (rv.value) {
    const ch = changePct(rv.value, rv.delta);
    const top = referrals.bySource[0];
    const source = top ? L(` — ${top.name} sends ${pct(top.share)}`, `. ${top.name} payı ${pct(top.share)}`) : '';
    if (ch === null) bullet(true, 3, L(`${plural(rv.value, 'visit')} from AI assistants${source}`, `Yapay zekâ asistanlarından ${num(rv.value)} ziyaret geldi${source}`));
    else if (ch >= 1) bullet(true, 3, L(`${plural(rv.value, 'visit')} from AI assistants (${rel(ch)})${source}`, `Yapay zekâ asistanlarından ${num(rv.value)} ziyaret geldi (${rel(ch)})${source}`));
    else if (ch <= -5) bullet(false, 3, L(`Visits from AI assistants down ${pct(Math.abs(ch) / 100)} to ${num(rv.value)}${source}`, `Yapay zekâ asistanlarından gelen ziyaretler ${pct(Math.abs(ch) / 100)} azalarak ${num(rv.value)} oldu${source}`));
  }
  if (ctx.tech.blocked.length) bullet(false, 3, L(`robots.txt blocks AI search agents: ${ctx.tech.blocked.slice(0, 4).join(', ')}`, `robots.txt yapay zekâ arama botlarını engelliyor: ${ctx.tech.blocked.slice(0, 4).join(', ')}`));
  if (ctx.tech.audit && ctx.tech.audit.score < 60) bullet(false, 6, L(`AI-readiness score is ${ctx.tech.audit.score}/100`, `Yapay zekâ uyum skoru ${ctx.tech.audit.score}/100`));
  const ranked = (list: [number, string][]) => [...list].sort((a, b) => a[0] - b[0]).slice(0, 8).map((x) => x[1]); // stable sort

  return {
    project: { id: project.id, name: project.name, domain: project.domain },
    generatedAt: nowIso(),
    range: { from: daysAgo(days - 1), to: daysAgo(0), days },
    headline,
    highlights: ranked(wins),
    risks: ranked(losses),
    overview,
    diagnosis: ctx.diagnosis,
    topRecommendations: recs.filter((x) => x.status === 'open' || x.status === 'in_progress').slice(0, 5),
    pages: cited.some((p) => p.namesBrand !== null) ? cited.slice(0, 8) : [],
    crawlers: crawler ? { totals: crawler.totals, byOperator: crawler.byOperator } : null,
  };
}

// ---------- CSV export ----------

export const EXPORT_KINDS = ['responses', 'mentions', 'citations', 'bot_events', 'prompts'] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/** RFC 4180 cell; strings that spreadsheets would execute as formulas are prefixed with a quote. */
function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
  return `﻿${[columns.join(','), ...rows.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\r\n')}\r\n`;
}

export function exportCsv(project: Project, kind: ExportKind, days: number): string {
  const from = daysAgo(days - 1);
  const P = [project.id, from];
  switch (kind) {
    case 'responses':
      return toCsv(
        ['id', 'created_at', 'day', 'engine', 'model', 'mode', 'prompt_id', 'prompt', 'brand_mentioned', 'brand_position', 'brand_sentiment', 'latency_ms', 'error', 'text'],
        all(`SELECT r.id, r.created_at, r.day, r.engine, r.model, r.mode, r.prompt_id, p.text prompt, r.brand_mentioned, r.brand_position,
                    r.brand_sentiment, r.latency_ms, r.error, r.text
             FROM responses r LEFT JOIN prompts p ON p.id = r.prompt_id WHERE r.project_id = ? AND r.day >= ? ORDER BY r.created_at DESC`, P),
      );
    case 'mentions':
      return toCsv(
        ['id', 'day', 'engine', 'prompt_id', 'prompt', 'entity_type', 'entity_name', 'competitor_id', 'position', 'count', 'sentiment', 'sentiment_label', 'context', 'response_id'],
        all(`SELECT m.id, m.day, m.engine, m.prompt_id, p.text prompt, m.entity_type, m.entity_name, m.competitor_id, m.position, m.count,
                    m.sentiment, m.sentiment_label, m.context, m.response_id
             FROM mentions m LEFT JOIN prompts p ON p.id = m.prompt_id WHERE m.project_id = ? AND m.day >= ? ORDER BY m.day DESC, m.response_id, m.position`, P),
      );
    case 'citations':
      return toCsv(
        ['id', 'day', 'engine', 'prompt_id', 'prompt', 'url', 'domain', 'title', 'position', 'source_type', 'competitor_id', 'response_id', 'retrieved_only'],
        all(`SELECT c.id, c.day, c.engine, c.prompt_id, p.text prompt, c.url, c.domain, c.title, c.position, c.source_type, c.competitor_id, c.response_id, c.retrieved retrieved_only
             FROM citations c LEFT JOIN prompts p ON p.id = c.prompt_id WHERE c.project_id = ? AND c.day >= ? ORDER BY c.day DESC, c.response_id, c.position`, P),
      );
    case 'bot_events':
      return toCsv(
        ['id', 'ts', 'agent_id', 'agent_name', 'operator', 'category', 'path', 'status', 'user_agent', 'ip', 'verified', 'source'],
        all('SELECT id, ts, agent_id, agent_name, operator, category, path, status, user_agent, ip, verified, source FROM bot_events WHERE project_id = ? AND day >= ? ORDER BY ts DESC', P),
      );
    case 'prompts':
      return toCsv(
        ['id', 'text', 'topic', 'tier', 'intent', 'active', 'created_at', 'responses', 'brand_mentions', 'visibility'],
        all(`SELECT p.id, p.text, p.topic, p.tier, p.intent, p.active, p.created_at, COUNT(r.id) responses, COALESCE(SUM(r.brand_mentioned), 0) brand_mentions,
                    ROUND(CASE WHEN COUNT(r.id) > 0 THEN 1.0 * SUM(r.brand_mentioned) / COUNT(r.id) ELSE 0 END, 4) visibility
             FROM prompts p LEFT JOIN responses r ON r.prompt_id = p.id AND r.day >= ? AND r.error IS NULL
             WHERE p.project_id = ? GROUP BY p.id ORDER BY p.created_at, p.text`, [from, project.id]),
      );
  }
}
