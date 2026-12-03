# Night Watch: what it does

> **Hero feature: Autopilot.** Run the whole Factory OS by voice from any page. See *Autopilot* under section 3.

Night Watch is station 7 of **The Office Line**: seven stations where AI does the routine and a person stands at every gate. It triages data-pipeline failures overnight. It fixes the safe ones itself, and for the rest it phones the
on-call engineer, who decides by voice (Hindi, English or a mix). Every job, host and log is **synthetic**.

## FactoryChat: real incidents, 24x7 (`/chat`, `backend/nightwatch/chat.py`)

The engineer describes a real problem in their own words and pastes the error. FactoryChat:
1. **Redacts secrets** before anything is stored, shown or sent to a model: passwords, AWS keys, bearer tokens, DB URLs with passwords, GitHub, Google and API keys, private keys.
2. **Opens an incident** (`source: chat`) on the same line. It appears at Office Line station 7, in the Control Room and in the briefing, and it's audited.
3. **Categorises and triages** it with the same Gemini triage and deterministic gate. Evidence must be quoted word for word from the user's own text. It also detects which systems are involved (EC2, Redshift, Ab Initio, IAM/S3, DB, scheduler, Spark).
4. **Suggests a fix:** numbered steps, Google Search-grounded, with sources. Without a key it falls back to the runbook answer.
5. **Talks it through:** text follow-ups with grounded answers, or voice (the gate voice session sees the report and the suggested fix).
6. **Never executes anything.** Nothing here can act on the user's systems. A person applies the fix and **marks it fixed** (by button, or by voice with a confirm phrase), or escalates it. Even a GREEN gate only means "routine, fix suggested".

Production basics:
- per-client rate limits (5 reports and 20 messages a minute)
- input limits (10–20,000 characters) and control-character stripping
- model output rendered as plain text (bold and code only, never HTML)
- every step in the audit chain

API: `GET /api/chat` · `POST /api/chat/report` · `POST /api/chat/{id}/suggest` · `POST /api/chat/{id}/message`.

## 0. The Office Line: stations 1–6 (`backend/nightwatch/line.py`, page `/line`)

These follow the explainer video. Every station uses the same contract as Night Watch: AI proposes (with a labelled rules fallback when there's no key), **code** sets the tier, and a person decides anything that isn't GREEN. Every step goes into the same audit chain.

| # | Station | AI does | Gate (deterministic) |
|---|---|---|---|
| 1 | Inbox Sorter | Labels a message URGENT / REPLY / FYI / NOISE, quoting evidence | Urgent keywords force URGENT → RED, to a person. Evidence must be word for word. REPLY → sent to Drafting. Low confidence → YELLOW |
| 2 | Drafting Press | Drafts the reply | **Always** YELLOW: a person stamps every draft. Flags numbers or dates the original message doesn't contain |
| 3 | Minutes Mill | Pulls action items (owner, task, due) from a transcript | GREEN only if every owner attended, every due date is a real date not before the meeting, and every item is quoted from the transcript |
| 4 | Number Loom | Reads invoices and receipts into fields | Each number must appear in the document; lines must add up to the total; flags duplicates and amounts over 3× the vendor's usual → "CHECK THIS". Clean ones go into the weekly report |
| 5 | Code Forge | Summarises a proposed change and rates its risk | Touches secrets or infra → RED. No tests → YELLOW. With tests → passed to the Test Gate |
| 6 | Test Gate | none: CI is the evidence | Any failing test → RED, and approval is refused. All tests pass → YELLOW: a human review is still required to ship. Never GREEN |

API: `GET /api/line` · `POST /api/line/{station}/trigger/{seed_id}` · `POST /api/line/items/{id}/decision` (approve / hold / escalate).
Data: `data/line/items.json` (6 messages, 3 meetings, 5 invoices, 4 change requests, all synthetic). Code changes and CI results are pre-written: the line never runs generated code.

## 1. Incident pipeline (`backend/nightwatch/pipeline.py`)

| Step | File | What it does |
|---|---|---|
| Intake | `intake.py` | Converts CloudWatch, Datadog or generic webhook alerts to one shape. Needs `job` + `log_ref`. |
| Collector | `collector.py` | Builds the context pack: last 200 log lines, last 7 runs, disk, DB connections, file arrivals, runbook. |
| Prefilter | `prefilter.py` | Logs over 200 lines: a small model picks the relevant lines. |
| Triage | `triage.py` | Gemini returns a `Decision` (class, scores, evidence, action, risk, English + Hinglish summary). Invalid output is retried once; without an API key a labelled keyword matcher is used instead. |
| Gate | `gate.py` | **Code, not the model**, picks the tier. Confidence drops to 0 if evidence isn't copied word for word from the log, the action doesn't match the class, or the wait is out of range. |
| Executor | `executor.py` | Runs one allowlisted action, only if the gate or a human released exactly that action, never twice. |
| Audit | `store.py` | Every step goes into a SHA-256 hash-chained log (`GET /api/audit` → `chain_valid`). |

### Tiers (thresholds in `config/gate.json`)

| Tier | Rule | Result |
|---|---|---|
| GREEN / AUTO | confidence ≥ 0.90, risk LOW, action auto-allowed | Runs immediately |
| YELLOW / GATE | in between | Push to phone → voice approval |
| RED / ESCALATE | confidence < 0.70, UNKNOWN or code bug, no action, or HIGH risk | Sent to job owner |
| TEAL / HELD | engineer said hold | Waits for a human |

### Failure classes → actions

| Class | Action | Default tier |
|---|---|---|
| LATE_UPSTREAM_FILE | EXTEND_FILE_WAIT (≤ 60 min) | AUTO |
| DISK_FULL | CLEAR_TEMP_SPACE | GATE |
| DB_TIMEOUT | RERUN_FROM_CHECKPOINT | GATE |
| DATA_QUALITY_REJECT, CODE_OR_CONFIG_BUG, UNKNOWN | none | ESCALATE |

## 2. Human decisions (`human_decision`)

- **Approve**: only the pending action. For voice approval, the engineer's latest words must contain a confirm phrase (`confirm rerun`, `confirm wait`, `confirm clear`, `haan confirm`, `confirm kar do`). Otherwise it's refused and logged in the audit trail.
- **Hold**: GATE or HELD → HELD until a given time.
- **Escalate**: anything not yet executed → job owner.

Buttons and voice follow the same rules.

## 3. Voice (`voice.py`, Gemini Live)

- The server issues a **single-use token** with the model, prompt and tools locked in, so the browser never sees the API key.
- **Gate session**: a spoken summary of 20 s or less, the engineer can interrupt at any time, and the model can call these tools:
  - read: `get_incident_details`, `get_disk_usage`, `get_recent_runs`, `get_db_connections`
  - decide: `approve_action`, `hold_incident`, `escalate_incident`
- **Briefing session** (09:00): a spoken summary of 2 min or less covering failed / auto-fixed / human-decided / open incidents and SLA status, then follow-up questions. It can only read, never approve.
- **Briefing tabs**: **Updates** is the 09:00 briefing as before. **Resolution** works through open incidents one at a time and gives numbered fix steps with exact commands. Its research tools are all read-only:
  - `read_manual`: AWS CLI help (`aws <service> <command> help`, or the official AWS CLI reference page) plus team notes in `data/manuals/<product>/` (Redshift notes included; Ab Initio docs are licensed, so add your own)
  - `search_web`
  - the incident read tools

  The tool takes only 1–2 plain words, so nothing the model writes is ever executed; the engineer runs every command. 10 manual reads per session, every read audited, 10-minute cap.
- **Web research in the briefing**: ask "how do I fix this?" and the model calls `search_web`. The server runs a Google Search-grounded Gemini call and returns a short answer with up to 5 source links. Limits:
  - briefing only, never in the gate session
  - 5 searches per session
  - every query and its sources are written to the audit log
  - the prompt tells the model to use generic queries (error code + product), not host names or people
- Every tool call goes back through the server (`/api/voice/tool`).

### Autopilot (every page, bottom-left)

One voice session that operates the whole Factory OS. It's mounted in the root layout, so it keeps running while it moves you between pages, for up to 15 minutes. It can:
- **See:** "what needs me?" lists waiting and stopped work across all 7 stations.
- **Show:** open the Office Line at any station, the Control Room, an incident at the gate, the briefing or metrics. This runs in the browser.
- **Feed:** put demo inputs into any station, or fire a Night Watch incident.
- **Decide:** approve, hold or escalate Office Line work orders and Night Watch incidents.
- **Research:** AWS CLI manuals, your notes and the web. It reads commands out; it never runs them.

**Approvals still need your own words, checked on the server:**
- `confirm approve` for Office Line items
- `confirm rerun` / `confirm wait` / `confirm clear` (matching the action) for incidents
- `haan confirm` / `confirm kar do` for either

Without the phrase the approval is refused and logged as `approval_refused`. Every action is in the audit chain as `human:voice`.

**WebMCP: every page is a toolbox.** Each page registers what it can do as [WebMCP](https://github.com/webmachinelearning/webmcp)
tools on `document.modelContext` (native where the browser has it, the `@w3c/webmcp-polyfill` elsewhere; see
`lib/webmcp.js`). Autopilot discovers them with `getTools()` whenever it opens a page and runs them with `executeTool()`,
so it gains new skills page by page. Any browser agent that speaks WebMCP can use the same tools.

| Page | WebMCP tools |
|---|---|
| every page | `read_screen` (see what's on screen), `highlight` (point at an id or station), `open_page`, `set_language` |
| Control Room | `list_incidents`, `list_demo_failures`, `fire_demo_failure` |
| Office Line | `show_station`, `where_is_everything` |
| FactoryChat | `report_incident` (open, triage and get a fix for a real error), `list_reported_incidents` |
| Metrics | `read_metrics` |

No page tool can approve anything. Approvals stay on the server, behind the confirm phrase above.

## 4. Notifications and schedule

- **Web Push** (`push.py`): sent to the engineer's phone for YELLOW incidents (VAPID keys from env). A failed push never blocks the gate.
- **Cron** (`vercel.json`): `/api/cron/briefing` runs at 03:30 UTC (09:00 IST), protected by `CRON_SECRET`.

## 5. Pages

| Path | What |
|---|---|
| `/line` Office Line | Stations 1–7 side by side: feed inputs, see each gate's reasons, approve / hold / escalate, weekly report total |
| `/` Home | Landing page: hero, product tour, live incident pipeline, stations, Autopilot, trust rules, film, FAQ |
| `/control` Control Room | Incident queue by tier, audit timeline, live triage latency, demo trigger buttons and seed picker |
| `/gate`, `/gate/NW-xxxx` | Mobile gate: push opt-in, voice session, Approve / Hold / Escalate buttons |
| `/briefing` | 09:00 briefing pack + spoken briefing |
| `/metrics` | Eval accuracy, confusion matrix, calibration, latency vs targets, manual vs Night Watch, ROI |

## 6. API (`/api/...`)

`POST webhooks/job-failure` · `POST demo/trigger/{INC-xxx}` · `POST demo/reset` (demo mode only) · `GET seed` ·
`GET incidents` · `GET incidents/{id}` · `POST incidents/{id}/decision` · `GET audit` · `GET simulator` ·
`GET push/key` · `POST push/subscribe` · `POST voice/token` · `POST voice/tool` · `POST voice/end` ·
`GET briefing` · `GET cron/briefing` · `GET metrics` · `GET metrics/live` · `GET health`

## 7. Data, simulator, eval

- **Seed** (`make seed`): 11 jobs with runbooks and 36 incidents:
  - 30 classic ETL incidents, 8 of them deliberately tricky
  - INC-031..036: AWS and Ab Initio (EC2 capacity, Redshift timeout and COPY rejects, Control>Center file trigger, Authorization Gateway denial, IAM AccessDenied)
- **Simulator** (`simulator.py`): a fake world (job status, disk, DB connections, file arrivals) that the three actions really change.
- **Eval** (`make eval`): accuracy, macro-F1, tier-routing accuracy, unsafe auto-run rate, calibration (`--calibrate` fits an isotonic map), latency and cost.
- **Voice eval** (`make voice-eval`): intent tests on Hinglish utterances.
- **Tests** (`make test`): 68 unit tests covering every Office Line gate, the gate, evidence check, confirm phrases, voice tools and audit chain.

## 8. Deploy

- Vercel: Next.js UI + FastAPI as a Python function + Postgres (Neon). A Postgres advisory lock keeps the audit chain linear across instances.
- Or Cloud Run + Firestore (`Dockerfile`).

**Known gap:** a HELD incident does not resume on its own when its hold time passes.
