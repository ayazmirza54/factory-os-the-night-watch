"""Station 2: build the context pack the triage model sees."""
import json

from .config import DATA

TAIL = 200


def load_seed(ref: str):
    if not ref.startswith("INC-") or not ref[4:].isdigit():  # log_ref comes from a webhook: no path tricks
        raise ValueError(f"unknown log_ref {ref!r}")
    d = DATA / "incidents" / ref
    return json.loads((d / "meta.json").read_text()), (d / "log.txt").read_text().splitlines()


def build(alert: dict, sim) -> dict:
    meta, log = load_seed(alert["log_ref"])
    if meta["job"] != alert["job"]:
        raise ValueError(f"log_ref {alert['log_ref']} belongs to {meta['job']}, not {alert['job']}")
    sim.load_incident(meta, log)
    job = sim.jobs[alert["job"]]
    tail_start = max(0, len(log) - TAIL)
    return {
        "job": alert["job"],
        "step": alert.get("step") or meta["step"],
        "host": job["host"],
        "db": job["db"],
        "log_total_lines": len(log),
        "log_tail": [{"line_no": i + 1, "text": log[i]} for i in range(tail_start, len(log))],
        "log_relevant": [],  # filled by prefilter when the log is long
        "recent_runs": sim.runs[alert["job"]],
        "disk_usage_pct": dict(sim.disk),
        "db_connections": dict(sim.db),
        "upstream_arrivals": dict(sim.arrivals),
        "runbook": (DATA / job["runbook"]).read_text(),
        "_full_log": log,  # never sent to the model
    }


def context_lines(pack: dict) -> list[str]:
    """Every line the model was shown; the gate's verbatim evidence check runs against this."""
    return [l["text"] for l in pack["log_tail"] + pack["log_relevant"]]
