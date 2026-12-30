# API v1

A small, stable API for other tools: read a project's numbers and answers, and (with a second key) set a project up and start a check. The workspace's own `/api/*` routes serve the web app and change with it; `/api/v1/*` does not.

## Turning it on

The API is off until a key is set in the environment. There are two keys, so that a tool that only reads cannot spend money.

| Variable | Opens |
|---|---|
| `API_READ_KEY` | Every `GET` below |
| `API_MANAGE_KEY` | The same, plus creating a project and starting a check (checks cost money on live engines) |

Each key needs at least 32 characters (`openssl rand -hex 32`). A shorter one is ignored, with a warning in the log. Neither key opens anything outside `/api/v1`: not the settings, not the engine keys, not deleting.

Send the key as `Authorization: Bearer <key>`. On Cloudflare, Access is in front as well: create a service token, add a *Service Auth* policy for it to the **ai visibility** application, and send its `CF-Access-Client-Id` and `CF-Access-Client-Secret` headers too. A service token is only let through to `/api/v1`.

## Conventions

| Topic | Rule |
|---|---|
| Format | JSON, UTF-8. `Cache-Control: no-store` |
| Changes | New fields may be added to v1. Removing or renaming one means v2 |
| Days | `YYYY-MM-DD`, in UTC. `from` and `to` are both included |
| Percentages and scores | 0 to 100 |
| No data | `null`, never 0 |
| Simulated answers | Engines without an API key answer with generated samples, and those count in every number. `answers.simulated` says how many. If it is not 0, do not present the numbers as real |
| Limits | 120 requests a minute per key; request bodies up to 256 KB |

Errors are `{ "error": { "code", "message" } }`:

| Status | Code | When |
|---|---|---|
| 400 | `bad_request` | A parameter or the body is not valid; `message` says which |
| 401 | `unauthorized` | No key, or a wrong one |
| 403 | `read_only` | The read key was used for something that needs the manage key |
| 404 | `not_found` | No such project, check or route |
| 409 | `nothing_to_ask` | The project has no active questions |
| 409 | `too_expensive` | The check is estimated to cost more than the `maxUsd` sent with it; nothing was asked |
| 413 | `too_large` | The body is over 256 KB |
| 429 | `too_many_requests` | Wait for `Retry-After` seconds |
| 503 | `api_off` | No key is set on the server |

## Routes

| Route | Key | Answer |
|---|---|---|
| `GET /api/v1` | read | `{ service, version, access }`; `access` is `read` or `manage`. Use it to test a connection |
| `GET /api/v1/projects` | read | `{ projects: [Project] }` |
| `GET /api/v1/projects/{id}` | read | `Project` |
| `GET /api/v1/projects/{id}/summary?from&to&questions` | read | `Summary` |
| `GET /api/v1/projects/{id}/answers?from&to&questions&limit&offset` | read | `{ total, answers: [Answer] }`, newest first; `limit` up to 100, default 20 |
| `GET /api/v1/checks/{id}` | read | `Check` |
| `PUT /api/v1/projects/by-ref/{ref}` | manage | `Project`; 201 when created, 200 when it was there |
| `POST /api/v1/projects/{id}/checks` | manage | 202 and `Check` |

`from` and `to` cover at most 366 days. Without them, the last 30 days. `questions=active` counts only the questions that are being asked now; by default answers to paused questions count too, as in the workspace.

### Project

```jsonc
{ "id": "prj_…", "ref": "crm-42",            // null when it was made in the workspace
  "name": "Acme", "domain": "acme.com", "market": "US", "language": "en", "demo": false,
  "competitors": [{ "name": "Globex", "domain": "globex.com" }],
  "questions": 12,                            // active ones
  "assistants": [{ "id": "chatgpt", "name": "ChatGPT", "simulated": false }],
  "lastCheckAt": "2026-12-01T06:00:00.000Z" }
```

### Summary

```jsonc
{ "project": Project,
  "period": { "from": "2026-11-01", "to": "2026-11-30" },
  "previous": { "from": "2026-10-02", "to": "2026-10-31" },     // same length, just before
  "answers": { "total": 240, "simulated": 0, "previous": 236 }, // failed answers are not counted
  "metrics": {
    // previous: null without earlier answers. margin: half-width of the 95 % interval, in points.
    // noise: the change is smaller than both periods' margins together, so it is not a real change.
    "visibility": { "value": 42.5, "previous": 39.4, "margin": 6.2, "noise": true },   // % of answers naming the brand
    "shareOfVoice": { "value": 28.4, "previous": 29.6 },        // % of all tracked mentions
    "averagePosition": { "value": 2.1, "previous": 2.4 },       // 1 = named first
    "sentiment": { "value": 71, "previous": 68 },               // 50 = neutral
    "mentions": { "value": 102, "previous": 93 },
    "citations": { "value": 35, "previous": null } },           // links to the brand's own site
  "brands": [{ "name": "Acme", "domain": "acme.com", "own": true, "visibility": 42.5, "shareOfVoice": 28.4, "averagePosition": 2.1, "mentions": 102 }],
  "assistants": [{ "id": "chatgpt", "name": "ChatGPT", "simulated": false, "answers": 60, "visibility": 48.3 }],
  "questions": [{ "id": "prm_…", "text": "best crm for startups?", "active": true, "answers": 20, "visibility": 10, "leader": { "name": "Globex", "visibility": 85 } }],
  "sources": [{ "domain": "g2.com", "type": "third_party", "citations": 41, "share": 12.3, "namesBrand": 63.4, "url": "https://…", "title": "…" }],  // top 15
  "trend": [{ "day": "2026-11-01", "visibility": 40 }] }        // only days with answers
```

`leader` is the competitor named most often in answers to that question, leaving out competitors the question itself names.

### Answer

```jsonc
{ "id": "rsp_…", "question": "best crm for startups?", "assistant": "chatgpt", "model": "…", "simulated": false,
  "at": "2026-11-30T06:00:12.000Z", "text": "…", "namesBrand": true, "position": 2,
  "brands": ["Globex", "Acme"], "sources": [{ "url": "https://…", "title": "…", "domain": "g2.com" }] }
```

### Setting a project up

`PUT /projects/by-ref/{ref}` makes the project match the body. `ref` is the caller's own key (letters, digits, `.`, `_`, `:`, `-`; up to 80), so sending the same request twice never makes two projects.

```jsonc
{ "name": "Acme", "domain": "acme.com", "aliases": ["Acme Inc"], "market": "US", "language": "en",
  "competitors": [{ "name": "Globex", "domain": "globex.com" }],   // up to 20
  "questions": ["best crm for startups?"] }                        // 1 to 50
```

Competitors that are not in the list are removed; questions that are not in it are paused and keep their history. A new project is never checked on a schedule: a check starts only when it is asked for. It tracks the engines that have an API key, or the default ones (simulated) when none has. Everyone who can open the workspace sees the project.

### Starting a check

`POST /projects/{id}/checks` asks every active question on every engine of the project, once a day at most: answers already collected today are reused. If a check is running, that one is returned. Live answers count towards the workspace's monthly budget, and stop when it is reached.

Send `{ "maxUsd": 2 }` to refuse a check whose estimate is higher. The estimate uses list prices and typical answers, and does not subtract answers that will be reused, so the real cost can still differ. A check that is already running is refused by the same rule.

```jsonc
{ "id": "run_…", "projectId": "prj_…", "status": "running",      // queued | running | completed | failed
  "asks": 40, "done": 12, "failed": 0, "reused": 0,
  "estimatedUsd": 0.61, "costUsd": 0.18, "error": null,          // estimates at list prices
  "startedAt": "…", "finishedAt": null }
```

Poll `GET /checks/{id}` until the status is `completed` or `failed`.
