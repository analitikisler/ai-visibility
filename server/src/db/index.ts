// Database access layer. Import from here; don't fork it.
// Uses Node's built-in SQLite (node:sqlite, Node >= 22.13) so there are zero native deps.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { decryptSetting, encryptionEnabled, encryptSetting, isEncrypted, isSecretSetting } from '../lib/secrets.ts';

const here = dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = resolve(process.env.DATA_DIR ?? join(here, '../../data'));
const DB_PATH = process.env.DB_PATH ?? join(DATA_DIR, 'app.db');

mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
// Wait (instead of failing with SQLITE_BUSY) while a replicator such as Litestream briefly holds a checkpoint lock.
db.exec('PRAGMA busy_timeout = 5000');
db.exec(readFileSync(join(here, 'schema.sql'), 'utf8'));

/** Additive migrations for databases created before a column existed (CREATE TABLE IF NOT EXISTS won't add it). */
function ensureColumns(table: string, columns: Record<string, string>): void {
  const have = new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
  for (const [name, def] of Object.entries(columns)) {
    if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
  }
}
// Usage & cost of live answers (NULL for simulated ones).
ensureColumns('responses', {
  input_tokens: 'INTEGER',
  output_tokens: 'INTEGER',
  cached_tokens: 'INTEGER',
  search_calls: 'INTEGER',
  cost_usd: 'REAL',
  batch: 'INTEGER NOT NULL DEFAULT 0',
  // 'rules' (name matching + sentiment word list) or 'model' (checked by the analysis engine, analysis/refine.ts).
  analysis: "TEXT NOT NULL DEFAULT 'rules'",
});
// Older citations are filled in at startup (services/citation-rule.ts).
ensureColumns('citations', { retrieved: 'INTEGER NOT NULL DEFAULT 0', page_key: "TEXT NOT NULL DEFAULT ''" });
db.exec('CREATE INDEX IF NOT EXISTS idx_citations_page ON citations(project_id, page_key)');
// Secret token for server-side ingestion (snippets, log shipping); the site key alone only admits referral beacons.
ensureColumns('projects', { ingest_token: 'TEXT' });
// The caller's own key for a project set up through /api/v1 (docs/api.md); NULL for the ones made in the workspace.
ensureColumns('projects', { external_ref: 'TEXT' });
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_ref ON projects(external_ref) WHERE external_ref IS NOT NULL');
// The recommendation as it read when it was marked done, so it stays listed (with its outcome) after its rule stops firing.
ensureColumns('recommendation_state', { snapshot_json: 'TEXT' });
ensureColumns('runs', {
  mode: "TEXT NOT NULL DEFAULT 'realtime'",
  reused_jobs: 'INTEGER NOT NULL DEFAULT 0',
  // Prompt ids a check was limited to (JSON array); NULL = every active prompt. Used when a restart resumes it.
  prompt_ids_json: 'TEXT',
  // Answers per prompt × engine this check set out to collect.
  samples: 'INTEGER NOT NULL DEFAULT 1',
});
// Claude-scored sentiment (services/sentiment.ts): who scored each mention, and where each answer is in the queue
// (NULL = word list only, 'pending' = waiting for Claude, 'done' = scored by Claude, 'failed' = Claude could not rate it).
ensureColumns('mentions', { sentiment_source: "TEXT NOT NULL DEFAULT 'lexicon'" });
ensureColumns('responses', { sentiment_state: 'TEXT' });
db.exec("CREATE INDEX IF NOT EXISTS idx_responses_sentiment_pending ON responses(created_at) WHERE sentiment_state = 'pending'");

// ---------- helpers ----------

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
/** Short random id, e.g. id('prj') -> "prj_k3j2h1g9f8d7". */
export function id(prefix: string, len = 12): string {
  const bytes = randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i]! % ALPHABET.length];
  return `${prefix}_${out}`;
}

export const nowIso = (): string => new Date().toISOString();
/** 'YYYY-MM-DD' in UTC for a Date (default now). */
export const dayOf = (d: Date = new Date()): string => d.toISOString().slice(0, 10);
/** 'YYYY-MM-DD' n days before today (UTC). daysAgo(0) === today. */
export const daysAgo = (n: number): string => dayOf(new Date(Date.now() - n * 86_400_000));

export function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || raw === '') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

type Params = Record<string, SQLInputValue> | SQLInputValue[];

function bind(stmt: ReturnType<DatabaseSync['prepare']>, params?: Params) {
  return { stmt, args: params === undefined ? [] : Array.isArray(params) ? params : [params] };
}

/** SELECT many rows. Named params use `:name` / `$name` / `@name`. */
export function all<T = Record<string, unknown>>(sql: string, params?: Params): T[] {
  const { stmt, args } = bind(db.prepare(sql), params);
  return stmt.all(...(args as SQLInputValue[])) as T[];
}

/** SELECT one row (or undefined). */
export function get<T = Record<string, unknown>>(sql: string, params?: Params): T | undefined {
  const { stmt, args } = bind(db.prepare(sql), params);
  return stmt.get(...(args as SQLInputValue[])) as T | undefined;
}

/** INSERT / UPDATE / DELETE. */
export function run(sql: string, params?: Params) {
  const { stmt, args } = bind(db.prepare(sql), params);
  return stmt.run(...(args as SQLInputValue[]));
}

/** Run fn inside a transaction (BEGIN/COMMIT, ROLLBACK on throw). Not re-entrant. */
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Insert a plain object into a table. Keys must match column names. */
export function insert(table: string, row: Record<string, SQLInputValue | boolean>): void {
  const keys = Object.keys(row);
  const values = keys.map((k) => {
    const v = row[k];
    return typeof v === 'boolean' ? (v ? 1 : 0) : (v as SQLInputValue);
  });
  db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(
    ...values,
  );
}

// ---------- settings (API keys, model overrides) ----------

const unreadable = new Set<string>();

/** A setting's value. Secret settings are decrypted (lib/secrets.ts); one that can't be decrypted reads as unset. */
export function getSetting(key: string): string | undefined {
  const value = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key])?.value;
  if (value === undefined || !isEncrypted(value)) return value;
  const plain = decryptSetting(key, value);
  if (plain === null && !unreadable.has(key)) {
    unreadable.add(key);
    console.warn(`[settings] ${key} is stored encrypted, but ${encryptionEnabled() ? 'SECRETS_KEY is not the key it was saved with' : 'SECRETS_KEY is not set'}; treating it as unset. Restore the key, or save the value again.`);
  }
  return plain ?? undefined;
}

/** Saves a setting (null or '' deletes it). Secret settings are encrypted when SECRETS_KEY is set. */
export function setSetting(key: string, value: string | null): void {
  if (value === null || value === '') run('DELETE FROM settings WHERE key = ?', [key]);
  else {
    const stored = isSecretSetting(key) && encryptionEnabled() ? encryptSetting(key, value) : value;
    run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, stored]);
    unreadable.delete(key);
  }
}

/**
 * At startup: with SECRETS_KEY set, encrypts secret settings still stored in plain text (databases from before it was
 * set); without it, says which secrets are stored in plain text. Values are never logged.
 */
export function sealSecretSettings(): void {
  const rows = all<{ key: string; value: string }>('SELECT key, value FROM settings').filter((r) => isSecretSetting(r.key));
  const plain = rows.filter((r) => !isEncrypted(r.value));
  if (!encryptionEnabled()) {
    if (plain.length) console.warn(`[settings] ${plain.length} API key(s) are stored unencrypted. Set SECRETS_KEY to encrypt them at rest.`);
    return;
  }
  if (!plain.length) return;
  tx(() => {
    for (const r of plain) run('UPDATE settings SET value = ? WHERE key = ?', [encryptSetting(r.key, r.value), r.key]);
  });
  console.log(`[settings] encrypted ${plain.length} stored secret(s) with SECRETS_KEY`);
}

/** Setting with env fallback, e.g. secret('OPENAI_API_KEY'). DB value wins over env. */
export function secret(key: string): string | undefined {
  return getSetting(key) || process.env[key] || undefined;
}
