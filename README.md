# Factory OS: Night Watch

Voice decision agent for overnight data-pipeline failure triage. Routine low-risk fixes flow through; anything uncertain
stops at a human who approves by voice (Hindi, English or both). All data is **synthetic**.

Status: milestones 1-3 (skeleton, verified docs, seed data, intake → collector → prefilter → triage → gate → executor → audit,
eval harness, unit tests, Control Room UI). Voice gate, briefing, metrics page and deploy steps come next.

## Run

```bash
pip install -r requirements.txt
make seed        # writes data/ (jobs, runbooks, 30 incidents, voice + baseline templates)
make test        # gate branches, evidence check, action map, confirm phrases, intake, audit chain
make eval        # 30-incident eval -> data/eval_results.json
make calibrate   # eval + fit isotonic map into config/calibration.json if ECE > 0.1
make api         # FastAPI on :8000  (POST /demo/trigger/INC-011, /webhooks/job-failure, GET /incidents, /audit)
cd frontend && npm install && cd ..
make ui          # Control Room on :3000; proxies /api/* to FastAPI (NIGHTWATCH_API, default localhost:8000)
```

Put `GEMINI_API_KEY` in `.env` (see `.env.example`; the Makefile loads it) to triage with Gemini. Without it, triage falls back to a **keyword baseline**
that is labelled as such everywhere and writes `data/eval_results_baseline.json` instead.

Model IDs come from env vars (`TRIAGE_MODEL`, `PREFILTER_MODEL`, `LIVE_MODEL`, `TRANSCRIBE_MODEL`); see `docs/VERIFIED.md`.

## Safety rules in code

- Only `nightwatch/gate.py` decides tiers; only `nightwatch/executor.py` runs actions, and it refuses anything the gate or a
  human didn't release for exactly the pending action.
- Confidence = class score (optionally calibrated), zeroed if any evidence line isn't verbatim in the context pack or the
  action isn't the mapped action for the class.
- Voice approval needs an allowlisted confirm phrase in the latest user transcript, checked server-side.
- Audit entries are SHA-256 hash-chained (`GET /audit` reports `chain_valid`).
