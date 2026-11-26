import statistics

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from . import config, intake
from .collector import load_seed
from .executor import NotReleased
from .pipeline import NightWatch
from .store import MemoryStore, verify_chain

app = FastAPI(title="Factory OS: Night Watch")
nw = NightWatch()


class HumanDecision(BaseModel):
    choice: str  # approve | hold | escalate
    action: str | None = None
    until: str | None = None
    note: str | None = None


@app.post("/webhooks/job-failure")
def job_failure(payload: dict):
    try:
        return nw.handle_alert(payload)
    except (intake.BadPayload, ValueError, KeyError) as e:
        raise HTTPException(422, str(e))


@app.post("/demo/trigger/{seed_ref}")
def demo_trigger(seed_ref: str):
    try:
        meta, _ = load_seed(seed_ref)
    except (ValueError, FileNotFoundError):
        raise HTTPException(404, seed_ref)
    return nw.handle_alert({"job": meta["job"], "step": meta["step"], "host": meta["host"], "failed_at": meta["failed_at"], "log_ref": seed_ref})


@app.get("/seed")
def seed_list():
    """Seeded incidents for the demo picker. `label` is the seeded ground truth, shown only so the demo can pick a scenario."""
    import json
    m = json.loads((config.DATA / "incidents" / "manifest.json").read_text())["incidents"]
    return [{"incident_id": x["incident_id"], "job": x["job"], "label": x["class"], "hard": bool(x["hard_case"])} for x in m]


@app.post("/demo/reset")
def demo_reset():
    global nw
    if not isinstance(nw.store, MemoryStore):
        raise HTTPException(409, "reset only clears the in-memory store")
    nw = NightWatch(store=MemoryStore())
    return {"ok": True}


@app.get("/incidents")
def incidents():
    return sorted(nw.store.list("incidents"), key=lambda i: i["timeline"]["alert_received"], reverse=True)


@app.get("/incidents/{incident_id}")
def incident(incident_id: str):
    inc = nw.store.get("incidents", incident_id)
    if not inc:
        raise HTTPException(404)
    return inc


@app.post("/incidents/{incident_id}/decision")
def decide(incident_id: str, body: HumanDecision):
    try:
        return nw.human_decision(incident_id, body.choice, "button", body.until, body.note, action=body.action)
    except KeyError:
        raise HTTPException(404)
    except (NotReleased, ValueError) as e:
        raise HTTPException(409, str(e))


@app.get("/audit")
def audit():
    entries = sorted(nw.store.list("audit"), key=lambda e: e["seq"])
    return {"chain_valid": verify_chain(entries), "entries": entries}


@app.get("/metrics/live")
def live_metrics():
    tri = [i["stations"]["triage"] for i in nw.store.list("incidents") if "triage" in i.get("stations", {})]
    lat = [t["latency_ms"] for t in tri]
    return {"triage_p50_ms": statistics.median(lat) if lat else None, "n": len(lat),
            "triage_model": tri[-1]["model"] if tri else config.TRIAGE_MODEL}


@app.get("/simulator")
def simulator():
    s = nw.sim
    return {"jobs": s.jobs, "disk_usage_pct": s.disk, "db_connections": s.db}
