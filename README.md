# Factory OS: Night Watch

A voice decision agent for overnight data-pipeline failure triage. It works like an assembly line with humans at
the gate: routine, low-risk fixes flow through; anything uncertain stops at an on-call engineer, who approves by voice
in Hindi, English or a mix of both. All jobs, hosts, logs and owners are **synthetic**.

## ✦ Autopilot: run the whole factory by voice

Press **Autopilot** (header, home hero or the floating launcher on any page) and talk:
- **"What needs me?"** lists waiting and stopped work across all 7 stations.
- **"Show me the Test Gate"** moves your screen there.
- **"Feed invoice IV-02"** puts work on the line.
- **"How do I fix this EC2 error?"** researches AWS manuals, your notes and the web.
- **"Rerun it, confirm rerun"** approves.

It works in English or Hindi. One session stays open as it moves you between pages. Approvals still need your own
confirm phrase, checked on the server, and every action is in the hash-chained audit log.
See [`docs/FUNCTIONALITY.md`](docs/FUNCTIONALITY.md).

## FactoryChat: 24x7 support for real incidents

Describe a real problem and paste the error at **`/chat`**. FactoryChat:
1. strips secrets
2. opens an incident on the Office Line
3. categorises and triages it with the same gate (evidence must quote your own words)
4. researches a grounded fix with sources
5. talks it through by text or voice

It never runs anything on your systems: you apply the fix and mark it fixed.

Built on standard Gemini models through the Google Gen AI SDK, every model ID read from env vars
(see [`docs/VERIFIED.md`](docs/VERIFIED.md) for what was checked against Google's docs on 2026-11-26).

| Role | Env var | Default |
| --- | --- | --- |
| Failure classification, JSON schema output | `TRIAGE_MODEL` | `gemini-3.8-flash` |
| Trim logs over 200 lines | `PREFILTER_MODEL` | `gemini-3.5-flash-lite` |
| Voice gate + shift briefing, function calling | `LIVE_MODEL` | `gemini-3.8-live` |
| Only if Live transcripts prove too weak | `TRANSCRIBE_MODEL` | `gemini-3.5-transcribe-live` (unused: Live returns transcripts) |

## Architecture

```mermaid
flowchart LR
  subgraph Sources
    W[Scheduler webhook] & CW[CloudWatch alarm] & DD[Datadog monitor]
  end
  W & CW & DD --> I[1 Intake<br/>one internal shape]
  I --> C[2 Collector<br/>last 200 lines, 7 runs,<br/>disk, DB, arrivals, runbook]
  C -->|log > 200 lines| P[3 Prefilter<br/>PREFILTER_MODEL picks line numbers]
  C --> T
  P --> T[4 Triage<br/>TRIAGE_MODEL, Decision JSON<br/>Pydantic, 1 retry]
  T --> G{5 Deterministic gate<br/>code-computed confidence}
  G -->|GREEN: ≥0.90, LOW risk,<br/>auto_allowed| X[7 Executor<br/>allowlisted action only]
  G -->|YELLOW| V[6 Voice gate<br/>Web Push → PWA → Gemini Live]
  G -->|RED| E[Escalate to owner<br/>with diagnosis pack]
  V -->|confirm phrase in transcript<br/>+ action matches| X
  V -->|hold| H[TEAL: held]
  V -->|escalate| E
  X --> S[(Simulator)]
  I & T & G & V & X & E --> A[(8 Audit<br/>SHA-256 hash chain)]
  A --> B[9 09:00 briefing<br/>Live, ≤2 min + follow-ups]
```

**Where things run.** Next.js (App Router, PWA) UI + FastAPI as a Vercel Python function, Postgres (Neon) as the
store. The same FastAPI image runs on Cloud Run with Firestore (`Dockerfile`). The browser never sees the Gemini key:
the voice gate connects to the Live API with a **single-use ephemeral token** minted server-side, with the model,
system instruction, tools and VAD settings locked into the token. All tool calls come back to the server.

## Safety model: no action runs because of model free text

- `backend/nightwatch/gate.py` is the only code that sets a tier. Confidence starts from the model's class score
  (optionally isotonic-calibrated), and is **zeroed** if any evidence line isn't verbatim in the context pack, if the
  action isn't `ACTION_MAP[class]`, or if `extra_wait_minutes` is out of bounds.
- GREEN needs confidence ≥ 0.90, risk LOW and `auto_allowed` (only `EXTEND_FILE_WAIT`). RED: confidence < 0.70,
  `UNKNOWN`/`CODE_OR_CONFIG_BUG`, action `NONE`, or risk HIGH. Everything else is YELLOW. Thresholds in `config/gate.json`.
- `backend/nightwatch/executor.py` refuses unless the gate (AUTO) or a human (button/voice) released exactly the pending
  action, and never runs twice.
- **Voice approval** needs the engineer's *current* utterance to contain an allowlisted confirm phrase for that action
  (`confirm rerun`, `confirm wait`, `confirm clear`, `haan confirm`, `confirm kar do`). The model can call
  `approve_action` whenever it likes; the server refuses and audits it (`approval_refused`).
- Every decision, voice transcript, button press and action is in a hash-chained audit log (`GET /api/audit` → `chain_valid`).
  A Postgres advisory lock keeps the chain linear across serverless instances.

Honest limit: the transcript the server checks is relayed by the engineer's own browser (the Live session is
browser-to-Google). Someone who can forge it can also just press Approve, so it's no privilege gain, but the phrase
check is a guard against the *model* acting alone, not against a malicious operator.

## Pages

| Path | What |
| --- | --- |
| `/line` Office Line | Stations 1-6 from the explainer video (inbox, drafting, minutes, invoices, code, test gate), each with its own deterministic gate; station 7 links to the Control Room |
| `/` Home | Landing page: hero, product tour, live incident pipeline, stations, Autopilot, trust rules, film, FAQ |
| `/control` Control Room | "THE OFFICE LINE · 09:00", live p50 triage badge, RED/YELLOW/TEAL/GREEN queue, audit timeline, demo triggers |
| `/gate`, `/gate/NW-xxxx` | Mobile Gate: push opt-in, voice session (barge-in, push-to-talk, 3-min cap), Approve/Hold/Escalate fallback |
| `/briefing` | Two voice tabs. **Updates**: 09:00 briefing pack + spoken briefing with follow-up questions (read-only tools + `search_web`: Google Search-grounded fix research, 5 per session, audited). **Resolution**: researches fixes for open incidents from AWS CLI manuals, `data/manuals/` notes and the web, and reads out commands for the engineer to run (it executes nothing) |
| `/metrics` | Eval table, confusion matrix, reliability, latency targets vs measured, manual baseline vs Night Watch, ROI calculator |

## Run locally

```bash
pip install -r requirements-dev.txt && npm install
cp .env.example .env            # add GEMINI_API_KEY to use Gemini; without it triage falls back to a labelled keyword baseline
make seed                       # data/: 11 jobs + runbooks, 36 incidents (8 hard, INC-031..036 = AWS/Ab Initio), voice script, baseline template
make test                       # 68 tests: every Office Line gate, every gate branch, evidence check, action map, confirm phrases, voice tools, audit chain
make eval                       # 30-incident triage eval -> data/eval_results.json (Metrics page reads it)
make calibrate                  # eval + isotonic fit into config/calibration.json if ECE > 0.1
make voice-eval                 # 30 utterances through real Live sessions -> data/voice_eval_results.json
make api & make ui              # FastAPI :8000 + Next.js :3000
```

Record yourself: put `data/voice/U01.wav … U30.wav` (16 kHz mono 16-bit) to make the voice eval use audio
instead of text. Time yourself on the same incidents in `data/baseline.csv`; the Metrics page picks it up.

## Deploy

### Vercel (what the live demo uses)

1. Import the repo in Vercel (framework: Next.js, root: repo root). `api/index.py` becomes the Python function;
   `vercel.json` bundles `backend/`, `data/`, `config/` with it and schedules the briefing at 03:30 UTC (09:00 IST).
2. Env vars: `DATABASE_URL` (Neon Postgres, pooled URL), `GEMINI_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `CRON_SECRET`, `DEMO_MODE=1`, optionally the model IDs.
3. VAPID keys:
   ```bash
   python -c "from py_vapid import Vapid; import base64; v=Vapid(); v.generate_keys(); \
   from cryptography.hazmat.primitives import serialization as s; \
   print('PUBLIC', base64.urlsafe_b64encode(v.public_key.public_bytes(s.Encoding.X962, s.PublicFormat.UncompressedPoint)).rstrip(b'=').decode()); \
   print('PRIVATE', base64.urlsafe_b64encode(v.private_key.private_numbers().private_value.to_bytes(32,'big')).rstrip(b'=').decode())"
   ```

### Cloud Run + Firestore (API) and any Next.js host (UI)

```bash
gcloud firestore databases create --location=asia-south1            # Native mode, once
echo -n "$GEMINI_API_KEY" | gcloud secrets create gemini-api-key --data-file=-
gcloud run deploy nightwatch-api --source . --region asia-south1 \
  --max-instances 1 --allow-unauthenticated \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest \
  --set-env-vars GOOGLE_CLOUD_PROJECT=$(gcloud config get-value project),DEMO_MODE=1
gcloud scheduler jobs create http nightwatch-briefing --location asia-south1 \
  --schedule "0 9 * * *" --time-zone Asia/Kolkata --http-method GET \
  --uri "$(gcloud run services describe nightwatch-api --region asia-south1 --format 'value(status.url)')/api/cron/briefing" \
  --headers "Authorization=Bearer $CRON_SECRET"
# UI: deploy Next.js with NIGHTWATCH_API=<Cloud Run URL>
```

`--max-instances 1` because the Firestore store uses an in-process lock for the hash chain (marked `shortcut:` in
`store.py`); the Postgres store doesn't need it.

## Cost per unit

Prices from Google's pricing page on 2026-11-26 (`config/prices.json`; flash doubles on 2027-01-01, Live prices
unverified). Token counts below are **estimates** (prompt characters ÷ 4) until `make eval` runs with a key and
the Metrics page shows measured SDK `usage_metadata`.

| Unit | Model | Tokens (est.) | USD | ₹ (@84) |
| --- | --- | --- | --- | --- |
| Prefilter (all 30 seeded logs are > 200 lines) | gemini-3.5-flash-lite | ~8.8k in / ~0.2k out | ~$0.003 | ~₹0.25 |
| Triage | gemini-3.8-flash | ~6.7k in / ~1k out incl. thinking | ~$0.009 | ~₹0.75 |
| **Per incident, model cost** | | | **~$0.012** | **~₹1.0** |
| Voice gate session (~2 min) | gemini-3.8-live | audio ~2 min in / ~1 min out | ~$0.03 | ~₹2.5 |
| Hosting | Vercel Hobby + Neon Free | | $0 | ₹0 |

Budget check: 1,000 incidents with a voice gate on a third of them ≈ $22. Well inside the $100 credit.

## Results so far

| | Status |
| --- | --- |
| Triage eval with Gemini | **Not run yet: needs `GEMINI_API_KEY`.** Keyword baseline: 93.3% accuracy, macro-F1 0.933, gate routing 96.7%, unsafe auto 0%, hard cases 75% |
| Voice eval | Script ready (`make voice-eval`); needs key and your recordings |
| Latency targets | Measured live on the Metrics page; voice numbers appear after real sessions |
| Manual baseline | Template in `data/baseline.csv`, waiting for your timings |

Known measurement caveat: "end of speech → first model audio" is measured from the browser's own speech detector,
and the server VAD waits `silence_duration_ms=800` before ending a turn (to tolerate "haan…" pauses). So the 800 ms
target and the 800 ms silence window conflict; expect ~800 ms + model latency until the voice eval tunes it down.

## Demo script (3 min)

1. Control Room → Reset demo → **Trigger DB timeout** (CDR_DAILY_LOAD, 03:07). YELLOW card, real triage time in the badge.
2. On the phone (`/gate`, alerts enabled) open the push → **Start voice gate**. Interrupt: "Ruko, pehle DB connections
   batao." → it calls `get_db_connections`. "Theek hai, rerun kar do" → read-back → "confirm rerun" → job reruns, audit entry.
3. **Trigger Code / config bug** → RED, escalated with the diagnosis.
4. **Trigger Late upstream file** → GREEN, wait extended automatically.
5. `/briefing` → **Play the 09:00 briefing**, ask "Teal wala kya hua?"
6. `/metrics` → eval, manual vs Night Watch, ROI.
