import csv
import hmac
import json
import os
import statistics

from fastapi import APIRouter, FastAPI, Header, HTTPException, Request
from pydantic import BaseModel

from . import chat, config, intake, line, push, voice
from .collector import load_seed
from .executor import NotReleased
from .pipeline import NightWatch
from .store import MemoryStore, verify_chain

app = FastAPI(title="Factory OS: Night Watch", docs_url="/api/docs", openapi_url="/api/openapi.json")
api = APIRouter(prefix="/api")
nw = NightWatch()
office = line.OfficeLine(nw)


class HumanDecision(BaseModel):
    choice: str  # approve | hold | escalate
    action: str | None = None
    until: str | None = None
    note: str | None = None


class TokenReq(BaseModel):
    mode: str = "gate"  # gate | briefing | resolution | autopilot
    incident_id: str | None = None
    lang: str = "en"  # en | hi


class ToolReq(BaseModel):
    session_id: str
    name: str
    args: dict = {}
    transcript: str = ""  # engineer's latest utterance, as transcribed by the Live API


class EndReq(BaseModel):
    session_id: str
    transcript: list[dict] = []
    metrics: dict = {}


def pct(xs, q):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(q * (len(xs) - 1))))] if xs else None


def p50_p95(xs):
    return {"p50": pct(xs, 0.5), "p95": pct(xs, 0.95), "n": len(xs)}


@api.get("/health")
def health():
    return {"ok": True, "store": type(nw.store).__name__, "gemini": bool(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")),
            "push": bool(push.public_key()), "models": {"triage": config.TRIAGE_MODEL, "prefilter": config.PREFILTER_MODEL,
                                                       "live": config.LIVE_MODEL}}


@api.post("/webhooks/job-failure")
def job_failure(payload: dict):
    try:
        return nw.handle_alert(payload)
    except (intake.BadPayload, ValueError, KeyError) as e:
        raise HTTPException(422, str(e))


@api.post("/demo/trigger/{seed_ref}")
def demo_trigger(seed_ref: str):
    try:
        meta, _ = load_seed(seed_ref)
    except (ValueError, FileNotFoundError):
        raise HTTPException(404, seed_ref)
    return nw.handle_alert({"job": meta["job"], "step": meta["step"], "host": meta["host"], "failed_at": meta["failed_at"], "log_ref": seed_ref})


@api.post("/eval/{seed_ref}")
def eval_one(seed_ref: str):
    """Triage one seeded incident in a throwaway in-memory store: same pipeline as an alert, but no DB writes, no push.
    Lets `scripts/eval.py --remote` measure Gemini where the key lives. Demo deployments only, like /demo/reset."""
    if not (isinstance(nw.store, MemoryStore) or os.getenv("DEMO_MODE") == "1"):
        raise HTTPException(409, "eval is only allowed in demo mode")
    try:
        meta, _ = load_seed(seed_ref)
    except (ValueError, FileNotFoundError):
        raise HTTPException(404, seed_ref)
    return NightWatch(store=MemoryStore()).handle_alert({"job": meta["job"], "step": meta["step"], "log_ref": seed_ref})


@api.post("/demo/reset")
def demo_reset():
    if not (isinstance(nw.store, MemoryStore) or os.getenv("DEMO_MODE") == "1"):
        raise HTTPException(409, "reset is only allowed in demo mode")
    nw.reset()
    return {"ok": True}


@api.get("/seed")
def seed_list():
    """Seeded incidents for the demo picker. `label` is the seeded ground truth, shown only so the demo can pick a scenario."""
    m = json.loads((config.DATA / "incidents" / "manifest.json").read_text())["incidents"]
    return [{"incident_id": x["incident_id"], "job": x["job"], "label": x["class"], "hard": bool(x["hard_case"])} for x in m]


@api.get("/incidents")
def incidents():
    nw.recover_stuck()
    return sorted(nw.store.list("incidents"), key=lambda i: i["timeline"]["alert_received"], reverse=True)


@api.get("/incidents/{incident_id}")
def incident(incident_id: str):
    inc = nw.store.get("incidents", incident_id)
    if not inc:
        raise HTTPException(404)
    return inc


@api.post("/incidents/{incident_id}/decision")
def decide(incident_id: str, body: HumanDecision):
    try:
        return nw.human_decision(incident_id, body.choice, "button", body.until, body.note, action=body.action)
    except KeyError:
        raise HTTPException(404)
    except (NotReleased, ValueError) as e:
        raise HTTPException(409, str(e))


@api.get("/audit")
def audit():
    entries = sorted(nw.store.list("audit"), key=lambda e: e["seq"])
    return {"chain_valid": verify_chain(entries), "entries": entries}


@api.get("/simulator")
def simulator():
    s = nw.sim
    return {"jobs": s.jobs, "disk_usage_pct": s.disk, "db_connections": s.db}


# ---------- the office line: stations 1-6 ----------

@api.get("/line")
def line_state():
    return {"stations": line.STATIONS, "items": office.items(), "report": office.report(), "seed": office.seed_list()}


@api.post("/line/{station}/trigger/{seed_id}")
def line_trigger(station: str, seed_id: str):
    try:
        return office.trigger(station, seed_id)
    except KeyError:
        raise HTTPException(404, f"{station}/{seed_id}")


@api.post("/line/items/{item_id}/decision")
def line_decide(item_id: str, body: HumanDecision):
    try:
        return office.decide(item_id, body.choice, body.note)
    except KeyError:
        raise HTTPException(404)
    except (NotReleased, ValueError) as e:
        raise HTTPException(409, str(e))


# ---------- FactoryChat: real incidents from the engineer's own words ----------

class ChatReport(BaseModel):
    text: str
    job: str | None = None
    reporter: str | None = None


class ChatMessage(BaseModel):
    text: str


def _client(request: Request) -> str:
    return (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "?")).split(",")[0].strip()


@api.get("/chat")
def chat_list():
    incs = [i for i in nw.store.list("incidents") if i.get("source") == "chat"]
    return sorted(incs, key=lambda i: i["timeline"]["alert_received"], reverse=True)


@api.post("/chat/report")
def chat_report(body: ChatReport, request: Request):
    if chat.limited(nw.store, _client(request), "report"):
        raise HTTPException(429, "too many reports from you in the last minute; try again shortly")
    try:
        return chat.report(nw, body.text, body.job, body.reporter)
    except ValueError as e:
        raise HTTPException(422, str(e))


@api.post("/chat/{incident_id}/suggest")
def chat_suggest(incident_id: str):
    try:
        return chat.suggest(nw, incident_id)
    except KeyError:
        raise HTTPException(404, "no such FactoryChat incident")


@api.post("/chat/{incident_id}/message")
def chat_message(incident_id: str, body: ChatMessage, request: Request):
    if chat.limited(nw.store, _client(request), "message"):
        raise HTTPException(429, "too many messages in the last minute; try again shortly")
    try:
        return chat.message(nw, incident_id, body.text)
    except KeyError:
        raise HTTPException(404, "no such FactoryChat incident")
    except ValueError as e:
        raise HTTPException(422, str(e))


# ---------- push ----------

@api.get("/push/key")
def push_key():
    return {"public_key": push.public_key()}


@api.post("/push/subscribe")
def push_subscribe(sub: dict):
    try:
        push.subscribe(nw.store, sub)
    except ValueError as e:
        raise HTTPException(422, str(e))
    return {"ok": True}


# ---------- voice ----------

@api.post("/voice/token")
def voice_token(req: TokenReq):
    if req.mode not in voice.SESSION_CAP_S:
        raise HTTPException(422, "mode must be gate, briefing, resolution or autopilot")
    if req.lang not in voice.LANGS:
        raise HTTPException(422, "lang must be en or hi")
    try:
        return voice.mint_token(nw, req.mode, req.incident_id, req.lang)
    except KeyError:
        raise HTTPException(404, "no such incident")
    except ValueError as e:
        raise HTTPException(409, str(e))
    except RuntimeError as e:
        raise HTTPException(503, str(e))


@api.post("/voice/tool")
def voice_tool(req: ToolReq):
    return voice.run_tool(nw, req.session_id, req.name, req.args, req.transcript)


@api.post("/voice/end")
def voice_end(req: EndReq):
    try:
        return voice.end_session(nw, req.session_id, req.transcript, req.metrics)
    except KeyError:
        raise HTTPException(404)


# ---------- briefing ----------

@api.get("/briefing")
def briefing():
    return voice.briefing_pack(nw)


@api.get("/cron/briefing")
def cron_briefing(authorization: str | None = Header(None)):
    """Shift-start trigger (Vercel Cron here; Cloud Scheduler on GCP). Builds and audits the briefing pack."""
    secret = os.getenv("CRON_SECRET")
    if not secret or not hmac.compare_digest(authorization or "", f"Bearer {secret}"):
        raise HTTPException(401)
    pack = voice.briefing_pack(nw)
    nw.audit.append("briefing_built", None, {"totals": pack["totals"], "sla": pack["sla"]}, actor="scheduler")
    return pack


# ---------- metrics ----------

@api.get("/metrics/live")
def live_metrics():
    tri = [i["stations"]["triage"] for i in nw.store.list("incidents") if "triage" in i.get("stations", {})]
    lat = [t["latency_ms"] for t in tri]
    return {"triage_p50_ms": statistics.median(lat) if lat else None, "n": len(lat),
            "triage_model": tri[-1]["model"] if tri else config.TRIAGE_MODEL}


def _eval_results():
    for name in ("eval_results.json", "eval_results_baseline.json"):
        p = config.DATA / name
        if p.exists():
            return json.loads(p.read_text())
    return None


def _manual_baseline():
    rows = list(csv.DictReader((config.DATA / "baseline.csv").open()))
    timed = [r for r in rows if (r.get("seconds_to_diagnose") or "").strip()]
    secs = [float(r["seconds_to_diagnose"]) for r in timed]
    graded = [r for r in timed if (r.get("correct_yes_no") or "").strip().lower() in ("yes", "no")]
    return {"filled": len(timed), "total": len(rows),
            "minutes_per_incident_mean": statistics.mean(secs) / 60 if secs else None,
            "minutes_per_incident_p50": statistics.median(secs) / 60 if secs else None,
            "accuracy": sum(r["correct_yes_no"].strip().lower() == "yes" for r in graded) / len(graded) if graded else None}


@api.get("/metrics")
def metrics():
    incs = nw.store.list("incidents")
    tl = [i["timeline"] for i in incs]
    gated_done = [i["timeline"] for i in incs if i.get("executed") and str(i["executed"]["by"]).startswith("human")]
    sessions = [s for s in nw.store.list("voice") if s.get("metrics")]
    vm = lambda k: [x for s in sessions for x in s["metrics"].get(k, [])]
    tri = [i["stations"]["triage"] for i in incs if "triage" in i.get("stations", {})]
    return {
        "eval": _eval_results(),
        "manual_baseline": _manual_baseline(),
        "live": {
            "incidents": len(incs),
            "triage_ms": p50_p95([t["latency_ms"] for t in tri]),
            "alert_to_push_ms": p50_p95([(t["push_sent"] - t["alert_received"]) * 1000 for t in tl if "push_sent" in t]),
            "alert_to_gated_action_s": p50_p95([t["action_executed"] - t["alert_received"] for t in gated_done]),
            "eos_to_first_audio_ms": p50_p95(vm("eos_to_first_audio_ms")),
            "interrupt_to_stop_ms": p50_p95(vm("interrupt_to_stop_ms")),
            "onset_to_stop_ms": p50_p95(vm("onset_to_stop_ms")),
            "voice_sessions": len(sessions),
            "triage_cost_usd_mean": statistics.mean([t.get("cost_usd") or 0 for t in tri]) if tri else None,
            "triage_model": tri[-1]["model"] if tri else config.TRIAGE_MODEL,
        },
        "targets": {"triage_p95_ms": 10000, "alert_to_push_ms": 15000, "eos_to_first_audio_ms": 800,
                    "interrupt_to_stop_ms": 300, "alert_to_gated_action_s": 180},
        "prices": config.PRICES,
    }


app.include_router(api)
