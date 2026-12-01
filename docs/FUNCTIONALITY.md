# Night Watch: what it does

Night Watch triages data-pipeline failures overnight. It fixes the safe ones itself, and for the rest it phones the
on-call engineer, who decides by voice (Hindi, English or a mix). Every job, host and log is **synthetic**.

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
- Every tool call goes back through the server (`/api/voice/tool`).

## 4. Notifications and schedule

- **Web Push** (`push.py`): sent to the engineer's phone for YELLOW incidents (VAPID keys from env). A failed push never blocks the gate.
- **Cron** (`vercel.json`): `/api/cron/briefing` runs at 03:30 UTC (09:00 IST), protected by `CRON_SECRET`.

## 5. Pages

| Path | What |
|---|---|
| `/` Control Room | Incident queue by tier, audit timeline, live triage latency, demo trigger buttons and seed picker |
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
- **Tests** (`make test`): 56 unit tests covering the gate, evidence check, confirm phrases, voice tools and audit chain.

## 8. Deploy

- Vercel: Next.js UI + FastAPI as a Python function + Postgres (Neon). A Postgres advisory lock keeps the audit chain linear across instances.
- Or Cloud Run + Firestore (`Dockerfile`).

**Known gap:** a HELD incident does not resume on its own when its hold time passes.
