# ai visibility — Architecture

> Product name: **ai visibility** (formerly Overt), one of the Analitik İşler ai tools; tagline "Be the answer." Brand system: BRAND.md v1.1 (ai tool family; see `brand/README.md`) + the Çini design kit in `web/src/cini/` (colour, type, logos).

## Product in one paragraph
A tool that shows a company **how AI assistants talk about its brand** (prompt-based tracking) and **how AI agents consume its website** (first-party crawler analytics). Loop: **Monitor → Diagnose → Plan → Act → Report**, plus **Crawlers** and **AI Readiness**.

| Module | What it answers |
|---|---|
| Monitor | Where do we appear? Visibility score, share of voice, position, sentiment, per-engine, per-prompt, competitor leaderboard, cited sources |
| Diagnose | Why do competitors win? 5 driver scores (0–100) traced to real answers & sources; "lost prompts" |
| Plan / Act | Prioritized recommendations; one-click agent drafts (llms.txt, comparison page, FAQ, schema, outreach) that a human approves |
| Report | Weekly brief / exec summary, printable, CSV export |
| Crawlers | Which AI agents hit the site, which operator, category (training/search/user-fetch/agent), which pages read/missed, trends, new-agent alerts, event log |
| AI Traffic | Humans arriving from ChatGPT/Perplexity/Gemini/Claude/Copilot (referrals) |
| AI Readiness | Audit of robots.txt AI rules, llms.txt, schema.org, meta, SSR content |

## Stack
- **Runtime**: Node 22.13+ (checked on Node 22 and 24 in CI; the Docker image uses Node 24), TypeScript run via `tsx` (no build step for server). ESM, imports use explicit `.ts` extensions.
- **Server**: Hono + `@hono/node-server`, port **4400**. DB: built-in **`node:sqlite`** (no native deps) at `server/data/app.db`. Validation: `zod` (v4). HTML parsing: `cheerio`.
- **Web**: Vite + React 19 + TypeScript + Tailwind CSS v4 + React Router + TanStack Query + Recharts + lucide-react. Dev port **5180**, proxies `/api` and `/px.js` to 4400. Prod: server serves `web/dist`.
- **Shared contract**: `shared/types.ts` (import with `import type`). Server imports it as `../../shared/types.ts` (relative, with extension); web uses alias `@shared/types`.
- **Package manager**: npm workspaces (`server`, `web`). Install from repo root: `npm i -w server <pkg>` / `npm i -w web <pkg>`.

## Web routes
`/` landing · `/app` projects · `/app/new` onboarding · `/app/settings` workspace (API keys) · `/app/p/:projectId/{overview,prompts,competitors,sources,responses,diagnose,actions,crawlers,traffic,readiness,reports,integrations,settings}`. Global filters live in URL search params: `?days=30&engine=chatgpt`.

## Engines: live vs simulated
Every feature works end-to-end in **simulated mode** and switches to **live mode** automatically when a key is set (Settings page or env).
- Engines: `chatgpt` (OpenAI, key `OPENAI_API_KEY`), `claude` (Anthropic, `ANTHROPIC_API_KEY`), `gemini` (Google, `GEMINI_API_KEY`), `perplexity` (`PERPLEXITY_API_KEY`), `grok` (xAI, `XAI_API_KEY`), `deepseek` (`DEEPSEEK_API_KEY`).
- Read keys only via `secret(key)` from `server/src/db/index.ts` (DB setting wins over env). With `SECRETS_KEY` set, secret settings (`*_API_KEY`, `NOTIFY_WEBHOOK_URL`) are stored AES-256-GCM encrypted (`lib/secrets.ts`); `getSetting`/`setSetting` encrypt and decrypt, and `sealSecretSettings()` encrypts plain ones at startup. A value that can't be decrypted reads as unset. The product's own calls read no other ambient env, such as `ANTHROPIC_BASE_URL`.
- Simulated engine = deterministic (seeded by prompt+engine+day) realistic answers that mention the brand/competitors with engine-specific bias and plausible citations, so the demo dashboards look believable: trends, variance between engines, some prompts lost to competitors.
- Every response row stores `mode` ('live'|'simulated'); UI shows a "Simulated" badge.
- Market and language: `project.market` is free text; `countryOf()` (`engines/shared.ts`) resolves a code or country name to an ISO code. Every live engine gets one neutral sentence naming the market (`marketInstruction()`), and OpenAI and Anthropic also get it as the web search's `user_location`. A United States market adds nothing, so default projects are unchanged. Engines answer in the language of the prompt; `project.language` sets the language of LLM-written setup suggestions and drafts. The simulator ignores both.

## Code map
| Path | What lives there |
|---|---|
| `shared/types.ts` | API contract shared by server and web |
| `server/src/index.ts`, `server/src/db/*` | Server entry, middleware, `node:sqlite` schema and helpers |
| `server/src/data/**` | AI agent & referrer catalogs, industry source domains, prompt templates, sentiment lexicon |
| `server/src/engines/**`, `server/src/analysis/**`, `server/src/lib/llm.ts` | Live adapters and the simulator; entity, position, sentiment and citation extraction; LLM helper for suggestions and drafts |
| `server/src/services/{runs,scheduler,seed,projects,monitor}.ts`, `server/src/routes/{settings,projects,runs,monitor}.ts` | Checks, scheduling, demo seed, projects and monitor aggregates |
| `server/src/routes/v1.ts`, `server/src/services/api-v1.ts`, `server/src/lib/api-keys.ts`, `docs/api.md` | `/api/v1`: the stable API for other tools, with its own keys. Change the contract first |
| `server/src/audit/**`, `server/src/crawlers/**`, `server/src/services/{diagnose,recommendations,drafts,report}.ts`, `server/src/routes/{insights,audit,crawlers,ingest}.ts` | AI-readiness audit, crawler/referral ingestion, diagnosis, recommendations, drafts, reports |
| `brand/**` | pointer to the ai brand guide (BRAND.md v1.1) and the design kit, copy deck |
| `web/src/content/**` | Typed UI copy (`copy.ts`) |
| `web/src/components/art/**`, `web/public/**` | Logo, favicon, OG image, theme-aware SVG illustrations |
| `web/**` | The React app |

## Interface language (English and Turkish)
- Web: `web/src/content/copy.ts` holds the English text (`en`) and `web/src/content/tr/*` the Turkish, laid over it by `overlay()`. New text goes in both; `server/test/copy.test.ts` fails on a missing translation, a lost placeholder or wrong punctuation. The language is fixed at page load (`web/src/lib/lang.ts`): the reader's saved choice, else the browser's language, else English. Switching reloads the page. Numbers and dates follow it through `lib/format.ts`.
- Server: the web app sends `X-Lang`; text written for a request uses `L(en, tr)` from `server/src/lib/lang.ts`. Work outside a request uses English unless wrapped in `withLang()`; notifications use the project's language.
- Stored text: events and errors are stored in English and translated when shown (`lib/phrases-tr.ts`), so a new event or error text needs a pattern there. Audits store their checks in both languages; audits made before this have English only. Actions saved as done keep the language they were saved in.
- Drafts follow `project.language`, not the interface: `createDraft()` runs the templates in `withLang()` (Turkish for Turkish projects, English for every other language), and a model writes in any project language.
- Engine errors are stored in English; `describeEngineError()` (`web/src/lib/engines.ts`) explains them in the reader's language. A provider's own wording is quoted as is.
- Not translated: agents' ids, code snippets and engine answers.

## Module interfaces
- `server/src/lib/llm.ts` → `hasLlm()`, `llmComplete({system,prompt,json,maxTokens,engine}) → Promise<LlmResult|null>` (null ⇒ caller falls back to templates).
- `server/src/services/scheduler.ts` → `startScheduler()`.
- `server/src/analysis/refine.ts` → `refineResponse(project, responseId)`: when `analysisMode` is `'model'` and an engine is live, asks the analysis engine whether each name-matched entity in a live answer really is that company and how the answer speaks about it, then removes false matches, re-ranks positions and replaces sentiment (`responses.analysis` = `'model'`). Runs after each answer is stored, before its job counts as done. Any failure keeps the rule-based result; re-analysis after tracked names change goes back to rules.
- `server/src/services/notify.ts` → `notify(kind, { project?, title, text, data?, once?, cooldown? })` queues a JSON POST to the workspace webhook (returns at once; never throws; public addresses only via `lib/safe-fetch.ts`). `notifyAfterRun(runId)` reports a failed check or a real visibility drop; the budget gate and crawler ingestion call `notify` for `budget_reached` and `new_agent`.
- `server/src/services/source-pages.ts` → after each completed check (and on request) reads up to 60 of the pages **live** answers cited most in the last 30 days and stores in `cited_pages` what each says: page type, date, word count, and which tracked entities it names (`analysis/source-page.ts`, no model call). Simulated answers cite made-up URLs, so those are never requested. Honors robots.txt (`AIVisibilityAudit`), one request at a time per site, public addresses only; pages are re-read after 14 days, failed ones after 3, and all of them when the brand or competitors change (`readPagesAfterChange`, a few seconds after the last edit). `pageNames(page, key)` is null unless the whole page was readable, so a missing name is only claimed when it was checked. `SOURCE_PAGES=off` disables it.
- `server/src/services/events.ts` → `recordEvent(projectId, kind, title)`, `listEvents(projectId, days)`. Call `recordEvent` wherever something changes that a score should be read against: a draft published, a recommendation done, an own-site audit score change, competitors or prompts added or removed, engines or market changed.
- `server/src/crawlers/seed.ts` → `seedCrawlerData(projectId, opts?: { days?: number; siteDomain?: string })` — called by the demo seed.
- `server/src/data/ai-agents.ts` → `AI_AGENTS: AiAgent[]`, `matchAgent(userAgent) → AiAgent | null`. `server/src/data/ai-referrers.ts` → `AI_REFERRERS: AiReferrer[]`, `matchReferrer(referrer, url?) → AiReferrer | null`.
- `server/src/data/sources.ts` → `sourceDomainsFor(industry, { market, language }?) → { domain, title, weight }[]` (plausible 3rd-party domains cited by AI for an industry: review sites, publications, forums), used by the simulator and as authority weights in diagnose. Projects in Turkey (or in Turkish without a country) get `sources-tr.ts` on top, and industries may be typed in Turkish.
- `server/src/services/projects.ts` → `getProject(id)`, `listProjects()`, `listCompetitors(projectId)`.
- `server/src/services/monitor.ts` → `getOverview(projectId, {days, engine?, tier?})`, `getPromptStats(...)`, `getSources(...)` — also used by diagnose and the report.
- `server/src/data/prompt-templates.ts` → `promptTemplatesFor({ brand, industry, description?, competitors, market? }) → PromptInput[]` (20–30 realistic buyer prompts with topic/tier/intent), used for heuristic suggestions and the demo seed.
- `server/src/data/sentiment.ts` → `scoreSentiment(text, language?) → number` (−1..1, lexicon-based with negation handling, tuned for product-review language). Lexicons exist for English and Turkish (`sentiment-tr.ts`); answers in any other language score 0, so their sentiment reads neutral. A new language is a `LexiconPack` plus an entry in `SENTIMENT_LANGUAGES`.
- `server/src/services/sentiment.ts` → optional Claude-scored sentiment (Workspace settings → Sentiment scoring; setting `SENTIMENT_SCORER=claude`, model `SENTIMENT_MODEL`, default `claude-haiku-5-5`). Live answers that name a tracked entity are saved with their lexicon score and `responses.sentiment_state = 'pending'`; a background worker makes one Claude call per answer (`rateSentiment` in `engines/anthropic.ts`, structured output, five levels mapped to −0.8…0.8) and overwrites the mention scores (`mentions.sentiment_source = 'llm'`). Spend is logged in `llm_usage` (purpose `sentiment`) and passes the monthly budget gate. The lexicon score stays whenever Claude is off, over budget or cannot rate an answer. Past answers are queued per project (`POST /api/projects/:id/sentiment/rescore`); re-analysis after a competitor edit keeps Claude's ratings. Where the model check (`refine.ts`) is also on, it still removes false matches, but a rating from this scorer outranks its sentiment whichever ran first. `npm run check:live -- --sentiment` and `POST /api/settings/sentiment-test` each make one real rating call on a built-in sample, to prove the key and model before switching it on.
- DB helpers: `db, all, get, run, insert, tx, id, nowIso, dayOf, daysAgo, parseJson, getSetting, setSetting, secret` from `server/src/db/index.ts`.

## API (all under `/api`, JSON; types in `shared/types.ts`)
Common aggregate query params: `days` (default 30), `engine` (optional EngineId), `tier` (optional).

**Monitoring**
- `GET /settings` → SettingsView · `PUT /settings` (SettingsUpdate, incl. `analysisMode`: 'rules' | 'model'; `cost`: monthly budget, scheduled mode, same-day reuse, samples per prompt; `notifications`: webhook URL and which kinds are sent) · `POST /settings/notifications/test` → NotificationDelivery → SettingsView · `GET /engines` → EngineInfo[]
- `GET /usage?days=30` → UsageView (estimated live spend, savings, by engine / project / day)
- `GET /projects` → Project[] · `POST /projects` (ProjectInput) → Project · `GET|PUT|DELETE /projects/:id`
- `POST /projects/suggest` ({name, domain, description?}) → ProjectSuggestion
- `GET|POST /projects/:id/competitors` · `PUT|DELETE /competitors/:cid`
- `GET /projects/:id/prompts` → Prompt[] · `POST /projects/:id/prompts` (PromptInput | PromptInput[]) → Prompt[] · `PUT|DELETE /prompts/:pid`
- `POST /projects/:id/runs` ({engines?, promptIds?, mode?: 'realtime'|'batch', force?: boolean}) → Run (async; poll). `mode: 'batch'` submits provider batch APIs (~50% cheaper, results within hours); `force` skips same-day reuse · `GET /projects/:id/runs` → Run[] · `GET /runs/:rid` → Run
- `GET /projects/:id/overview` → Overview (incl. `events`: what changed in the project during the period) · `GET /projects/:id/prompt-stats` → PromptStat[] · `GET /projects/:id/sources` → SourcesView (`sampleUrls[].page`: what the page says) · `POST /projects/:id/source-pages/read` → {queued} (async; poll `pageReading` in SourcesView)
- `GET /projects/:id/responses?promptId&engine&runId&mentioned=0|1&failed=0|1&days&tier&q&citedDomain&limit&offset` → Paged<AiResponse> · `GET /responses/:rid` → AiResponse
- `POST /demo/seed` → Project (creates a demo project with 60 days of history, five competitors, ~24 prompts, and calls seedCrawlerData)

**Insights, crawlers and reports**
- `GET /projects/:id/diagnose` → Diagnosis
- `GET /projects/:id/recommendations` → Recommendation[] (a done one carries `outcome`: brand visibility on its prompts over the 14 days before and since; it stays listed after its rule stops firing; actions about one page have a key per page, so finishing one brings up the next; `outcome.citations` compares citations of the page or site, `outcome.pageNamesBrand` says whether the page names the brand since) · `PUT /projects/:id/recommendations/:key` ({status}) → Recommendation
- `GET /projects/:id/drafts` → Draft[] · `POST /projects/:id/drafts` (DraftRequest) → Draft · `PUT|DELETE /drafts/:did`
- `POST /projects/:id/audit` ({url?}) → AuditResult · `GET /projects/:id/audits/latest` → AuditResult | null · `GET /projects/:id/audits` → AuditResult[]
- `GET /projects/:id/crawlers/overview` → CrawlerOverview · `GET /projects/:id/crawlers/events?limit&offset&agent&category&operator&path&days&verification` → Paged<BotEvent>
- `GET /projects/:id/referrals/overview` → ReferralOverview
- `POST /projects/:id/logs` (text/plain body or {log}) → { parsed, botEvents, referralEvents, skipped }
- `GET /projects/:id/integration` → IntegrationInfo · `POST /projects/:id/integration/token` (rotate the ingest token) · `GET /agents` → AiAgent[] (catalog)
- `GET /projects/:id/report?days=7` → Report · `GET /projects/:id/export/:kind.csv` (kind = responses|mentions|citations|bot_events|prompts)
- Public (no workspace auth, open CORS): `POST /api/ingest/:siteKey` (IngestEvent | IngestEvent[], `Authorization: Bearer <ingest token>`) → {accepted, bots, referrals} · `POST /api/ingest/:siteKey/logs` (same token) · `GET /px.js` (referral tracking script) · `POST /api/collect/:siteKey` (beacon from px.js, referral visits only)

## Cost controls (live engines)
- Every live answer stores tokens, cached tokens, search calls and an estimated USD cost (`server/src/engines/pricing.ts`, list prices with an as-of date). Simulated answers (and the demo project, always) cost nothing.
- A monthly budget (`cost.monthlyBudgetUsd`) is enforced before every live call and batch submission.
- Scheduled checks default to provider batch APIs where they support web search; answers already collected today are reused unless `force`.
- `cost.samplesPerPrompt` (1–5, default 1) asks each prompt that many times per engine in a check; answers already collected today count toward it. Cost scales with it.
- When developing, start the server with blank `*_API_KEY` env vars to force simulation, so tests never spend money.

## Metric definitions
- **Visibility** (entity) = responses mentioning entity ÷ responses (in filter). **Visibility score** = brand visibility × 100.
- **Share of voice** = entity mention rows ÷ all tracked-entity mention rows.
- **Citation** = a page the answer credits: an annotation, an inline marker or a link. Pages an engine only found while searching are stored with `citations.retrieved = 1`, shown on the answer as "Found, not cited", and left out of every count, score and action. A page keeps the address it was first stored with in a project (`citations.page_key` ignores www., trailing slash and tracking parameters). `services/citation-rule.ts` upgrades older citations once at startup; citation comparisons that span that day are left out (`citationsComparable`).
- **Position** = 1-based order of first appearance among tracked entities in a response; avg over responses where mentioned.
- **Sentiment** −1..1 per mention; KPI maps to 0..100 via `(s+1)*50`.
- **Delta** = value(current period) − value(previous equal-length period); null when previous has no data.
- **Margin** (visibility score) = half-width of the 95% Wilson interval for brand-mentioning answers ÷ answers, in points. A delta smaller than the two periods' combined margin is flagged `deltaInNoise`: the UI shows it without a good/bad colour and the report calls it steady. It is a floor, since answers to the same prompt are not independent.
- Trends are daily; days with no data → `null` (charts show gaps), never fabricated.

## Quality bar
- `npm run typecheck` passes (server: `cd server && npx tsc --noEmit`), and so does `npm test` (`server/test/`).
- No unhandled promise rejections; external fetches have timeouts (8–20s) and never crash the server.
- Content-Security-Policy: built in `shared/csp.ts`; the server sends it with the hash of each inline script in `web/dist/index.html`, and the build writes the same to `web/dist/_headers` for Cloudflare's static assets. A new inline script needs no change; a script from another origin does.
- Endpoints validate input with zod and return `{error}` with 400 on bad input.
- Keep code readable: small modules, named exports, short doc comments on non-obvious logic. No dead code or TODO stubs.
