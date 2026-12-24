<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/src/cini/logos/lockups/ai-visibility-dark.svg">
    <img src="web/src/cini/logos/lockups/ai-visibility-light.svg" alt="ai visibility" height="48">
  </picture>
</h1>

Be the answer.

Open source · AGPL-3.0 · Alpha

ai visibility shows how AI assistants talk about your brand, why they pick competitors instead, and what to fix — plus which AI crawlers read your site and which visitors arrive from AI.

| Module | Answers |
|---|---|
| **Monitor** | How often ChatGPT, Claude, Gemini, Perplexity, Grok and DeepSeek name you: visibility score, share of voice, position, sentiment, per prompt / engine / competitor, cited sources, every answer |
| **Diagnose** | Why competitors win — five driver scores (content coverage, content quality, source authority, technical readiness, sentiment) with evidence, and the prompts you lose |
| **Act** | Prioritized recommendations; an agent drafts the fix (llms.txt, comparison page, FAQ, JSON-LD, robots.txt, outreach email) and you approve it. A recommendation marked done shows visibility before and since, and what changed in a project (drafts published, competitors or prompts changed, audit scores) is marked on the trend chart |
| **Report** | Weekly / monthly brief, printable, CSV exports |
| **AI crawlers** | Which AI agents fetch your pages (61 catalogued: GPTBot, ClaudeBot, PerplexityBot, OAI-SearchBot, ChatGPT-User…), operator, category (training / AI search / user fetch / agent), pages read and missed, new agents, event log |
| **AI traffic** | Human visits referred by ChatGPT, Perplexity, Gemini, Copilot, Claude and more |
| **AI readiness** | Audit of robots.txt AI rules, llms.txt, structured data, server-rendered content, meta |

## Quick start

Requires **Node 22.13+** (uses the built-in `node:sqlite`). Every change is checked on Node 22 and 24.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5180 → **Open demo project**. The demo is a fictional help desk brand (Relaydesk) with 60 days of history, five competitors, crawler and referral traffic. The API runs on :4400.

Production build (one process serves API + app on :4400):

```bash
npm run build && npm start
```

## Live vs simulated engines

Without API keys every engine runs in **simulated** mode: deterministic, realistic answers so the whole product works offline. Add keys in **Workspace settings** (stored in the local database) or in a `.env` file at the repo root (see `.env.example`) and that engine goes **live** — real answers with web search and citations:

| Engine | Key | Default model |
|---|---|---|
| ChatGPT | `OPENAI_API_KEY` | `gpt-5-mini` (Responses API + web search) |
| Claude | `ANTHROPIC_API_KEY` | `claude-sonnet-5-5` (Messages API + web search) |
| Gemini | `GEMINI_API_KEY` | `gemini-3.8-flash` (Google Search grounding) |
| Perplexity | `PERPLEXITY_API_KEY` | `perplexity/sonar` (Agent API + web search) |
| Grok | `XAI_API_KEY` | `grok-4.3` (Responses API + web search) |
| DeepSeek | `DEEPSEEK_API_KEY` | `deepseek-flash` (no web search) |

Models are overridable per engine (`OPENAI_MODEL`, …) in settings or `.env`. After adding keys, run `npm run check:live` — one real prompt per keyed engine, showing model, latency, citations and detected mentions (keys are never printed; exits non-zero if an engine fails). With any live engine, onboarding suggestions and agent drafts also use an LLM; otherwise they use templates.

Live checks are billed to your own provider accounts. Workspace settings track spend per engine against a monthly budget (default $20).

Each project has a **market** (a country name or code) and a **language**. Every live engine is told which market the question comes from, and ChatGPT and Claude also search from that country; a United States project sends nothing extra. Engines answer in the language each prompt is written in, and the project language is used for suggested prompts and for drafts.

The **interface** is in English and Turkish. It follows your browser until you pick a language from the menu at the top of the page; this is separate from the project language.

Brands are found in answers by matching their names, and sentiment comes from a word list. That works offline but counts an ordinary word that happens to be a brand name ("the notion that…"). Turn on **Check brands and sentiment in answers** in Workspace settings and each live answer that names a tracked brand is also sent to the analysis engine, which drops matches that aren't about the company and scores sentiment. It costs one extra model call per answer, counted in spend; simulated answers and the demo are never sent. If the call fails, the name-matched result stays.

AI answers vary from one ask to the next, so a score is an estimate: the visibility score shows its margin of error, and a change smaller than that margin is reported as steady. To narrow the margin, raise **Answers per prompt** in Workspace settings (1–5, default 1); each prompt is then asked that many times per engine in a check, and live cost multiplies by the same number.

Checks run on each project's schedule (daily / weekly / manual) via an in-process scheduler, or on demand with **Run check**. Scheduled checks only run in production (`npm start`); under `npm run dev` they are off unless `SCHEDULER=on`, so a dev copy with the same keys never pays for them twice.

## Notifications

Set a webhook URL in **Workspace settings** (or `NOTIFY_WEBHOOK_URL`) and ai visibility posts a JSON message to it when:

- visibility over the last 7 days is at least 5 points below the 7 days before, outside the margin of error and on at least 10 answers a week (once a week per project at most)
- a check fails
- an AI agent fetches your site for the first time, after the first two days of tracking
- the monthly budget is reached (once a month)

```json
{ "event": "visibility_drop", "title": "Acme: visibility down 8 points", "text": "Visibility over the last 7 days is 34, down from 42 in the 7 days before.", "project": { "id": "prj_…", "name": "Acme", "domain": "acme.com" }, "at": "2026-11-11T09:00:00.000Z", "data": { "visibility": 34, "previous": 42 } }
```

The URL must be a public http(s) address; the message is sent once, without retries, and a redirect is not followed. Each kind can be switched off, **Send test** posts a `test` event, and the settings page shows how the last delivery went. Demo projects never notify.

## Connecting your site (crawlers & AI traffic)

Each project has a public **site key** and a secret **ingest token** (Integrations page, where the token can be rotated):

- **Server-side (recommended)** — AI crawlers don't run JavaScript, so forward bot hits from your server/edge: copy-paste snippets for Express, Next.js middleware, Cloudflare Workers, Vercel Edge. They fire-and-forget to `POST /api/ingest/:siteKey` with `Authorization: Bearer <ingest token>` and never delay your response.
- **Log upload** — Nginx/Apache combined logs or JSON lines, in the app or via cron to `POST /api/ingest/:siteKey/logs` (same token).
- **Referral pixel** — `<script async src="https://<host>/px.js" data-key="<siteKey>"></script>` records visits arriving from AI assistants (no cookies, no visitor IPs stored). The site key in it can only report referral visits.
- **IP verification** — send the client IP with each hit and it is checked against the IP ranges the agent's operator publishes (OpenAI, Anthropic, Google, Perplexity, Bing, Apple, …; fetched daily and cached in the database so restarts work offline): **verified**, **unverified** (no IP or no published list) or **spoofed** (the UA claims a bot its IP doesn't belong to). Spoofed hits stay in the visit log but count in no totals.

## Connecting other tools (API)

`/api/v1` lets another tool read a project's numbers and answers for any period, and, with a second key, set a project up and start a check. It is off until `API_READ_KEY` or `API_MANAGE_KEY` is set. The contract is in [docs/api.md](docs/api.md).

## Deploying

Set `APP_USER` and `APP_PASSWORD` to protect the workspace with basic auth (health, ingestion and the pixel stay public). Without them the workspace only answers on loopback host names (localhost, 127.0.0.1) — to expose it on another host name without auth, list it in `ALLOWED_HOSTS=ai-visibility.internal.example.com` (comma-separated). Cross-site write requests are always refused (CSRF), and server-side fetches (audits, sitemap, onboarding suggestions) only reach public addresses. Data lives in `server/data/app.db` (`DATA_DIR` / `DB_PATH` to move it). `PORT` defaults to 4400. Set `SECRETS_KEY` (any long random string, e.g. `openssl rand -base64 32`) to encrypt the API keys and webhook URL saved in Workspace settings, so the database and its backups don't hold them in plain text; keys saved earlier are encrypted at the next start. Keep it outside the database: without it those keys read as unset and have to be entered again. Pages are served with a Content-Security-Policy that only runs the app's own scripts.

To run it on Cloudflare (Worker + Container, SQLite backed up to R2, Cloudflare Access sign-in), follow [deploy/cloudflare/README.md](deploy/cloudflare/README.md). Anywhere else (a VPS, a container platform, your own machine), run `npm run build && npm start` on Node 22.13+ with `DATA_DIR` on persistent storage, or use Docker.

### Docker

A ready-made image for amd64 and arm64 is published from every change on `main`:

```bash
docker run -d --name ai-visibility -p 8080:8080 -v ai-visibility-data:/data -e BACKUPS=off ghcr.io/analitikisler/ai-visibility:latest
```

Then open http://localhost:8080. To build the image yourself instead, run `docker build -t ai-visibility .` in the repo root and use `ai-visibility` as the image name. The database lives in the `ai-visibility-data` volume; back it up yourself. `BACKUPS=off` turns off the R2 backups the Cloudflare setup uses: without it, the container only starts with `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID` and `R2_BUCKET` set. To serve it on a domain, add `-e APP_USER=… -e APP_PASSWORD=…` (see above). Add `-e SECRETS_KEY=…` to encrypt keys saved in the app. Engine keys go in **Workspace settings** or as `-e OPENAI_API_KEY=…` and the other variables listed under [Live vs simulated engines](#live-vs-simulated-engines).

## Project layout

```
shared/types.ts        API contract shared by server and web
server/src/
  engines/             live adapters + deterministic simulator
  analysis/            entity, position, sentiment, citation extraction
  services/            runs, scheduler, monitor aggregates, diagnose, recommendations, drafts, report, seed
  audit/  crawlers/    AI-readiness audit · crawler/referral ingestion, logs, pixel, integration snippets
  data/                AI agent & referrer catalogs, source domains, prompt templates, sentiment lexicon
  routes/  db/         Hono routes · node:sqlite schema + helpers
web/src/               React 19 + Tailwind 4 app (pages, UI kit, charts, copy, art); cini/ = the design kit
brand/                 pointer to the brand guide and the design kit (web/src/cini), COPY.md
docs/ARCHITECTURE.md   architecture, code map, API, metric definitions
```

Metric definitions (visibility, share of voice, position, sentiment, deltas) are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#metric-definitions).

## Hosted version

ai visibility is free and open source, and you can run it anywhere Node runs. Analitik İşler plans to run it as a hosted service for teams that would rather not run it themselves: no engine API keys, server or backups of your own. It isn't open yet. To join the waitlist, email hello@analitikisler.com with the subject "ai visibility waitlist".

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), including the contribution terms.

## Security

Please report vulnerabilities privately, not in public issues. See [SECURITY.md](SECURITY.md).

## License

Copyright (c) 2026 Analitik İşler. ai visibility is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). You may use, modify and self-host it. If you run a modified version as a network service, you must offer its source code to the people who use it.

The ai visibility name and logo are trademarks of Analitik İşler and are not covered by the code license. A fork you distribute or host for others needs its own name and logo.

Built by [Analitik İşler](https://analitikisler.com).
