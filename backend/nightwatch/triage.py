"""Station 4: TRIAGE_MODEL returns the Decision JSON. Validated with Pydantic; one retry, then escalate."""
import json
import re
import time

from pydantic import ValidationError

from . import config, llm
from .schema import CLASSES, Decision

SYSTEM = (
    "You triage overnight data-pipeline failures. All data is synthetic. Classify the root cause, not the last symptom: "
    "earlier errors that caused later ones win, and errors that were retried successfully are noise. "
    "Quote evidence lines exactly as they appear in the log (copy the full line text). "
    "class_scores is your probability for each class and must sum to about 1. "
    "If the log is truncated or the cause is not visible, choose UNKNOWN. "
    "Map actions: LATE_UPSTREAM_FILE->EXTEND_FILE_WAIT (extra_wait_minutes 30), DISK_FULL->CLEAR_TEMP_SPACE, "
    "DB_TIMEOUT->RERUN_FROM_CHECKPOINT (checkpoint = last committed checkpoint), anything else->NONE. "
    "summary_en: max 30 words. summary_hi: max 30 words, Hinglish, keep job names and numbers in English."
)


def prompt_for(incident_id: str, pack: dict) -> str:
    visible = {k: v for k, v in pack.items() if not k.startswith("_")}
    return f"incident_id: {incident_id}\n\nContext pack (JSON):\n{json.dumps(visible, indent=1)}"


BUDGET_S = 40  # both attempts share this; with prefilter's 15 s it fits Vercel's 60 s maxDuration
MIN_ATTEMPT_S = 8  # don't start a retry that can't finish
ATTEMPT_S = 20  # with low thinking a normal answer takes ~5-10 s; a call still running at 20 s is stuck, so retry it


def run(incident_id: str, pack: dict):
    """Returns (Decision | None, meta). None means two invalid outputs: caller escalates."""
    meta = {"model": config.TRIAGE_MODEL, "attempts": 0, "prompt_tokens": 0, "output_tokens": 0, "errors": []}
    t0 = time.perf_counter()
    if not llm.available():
        d = keyword_baseline(incident_id, pack)
        meta.update(model="keyword-baseline (no GEMINI_API_KEY)", attempts=1, latency_ms=(time.perf_counter() - t0) * 1000, cost_usd=0.0)
        return d, meta
    p = prompt_for(incident_id, pack)
    decision = None
    for _ in range(2):
        left = BUDGET_S - (time.perf_counter() - t0)
        if left < MIN_ATTEMPT_S:
            meta["errors"].append(f"no time for another attempt ({left:.0f} s of the {BUDGET_S} s budget left)")
            break
        meta["attempts"] += 1
        try:
            out, usage = llm.json_call(config.TRIAGE_MODEL, p, Decision, system=SYSTEM, timeout_ms=int(min(left, ATTEMPT_S) * 1000),
                                       thinking=config.TRIAGE_THINKING)
            meta["prompt_tokens"] += usage["prompt_tokens"]
            meta["output_tokens"] += usage["output_tokens"]
            decision = Decision.model_validate(out)
            decision.incident_id = incident_id  # never trust the echoed id
            break
        except (ValidationError, ValueError) as e:
            meta["errors"].append(str(e)[:300])
        except Exception as e:  # API error: count as a failed attempt, the gate escalates
            meta["errors"].append(f"{type(e).__name__}: {str(e)[:300]}")
    meta["latency_ms"] = (time.perf_counter() - t0) * 1000
    meta["cost_usd"] = config.cost_usd(config.TRIAGE_MODEL, meta["prompt_tokens"], meta["output_tokens"])
    return decision, meta


# --- offline baseline: lets the pipeline, gate and eval run with no API key. NOT Gemini; labelled as such everywhere. ---
RULES = [
    ("DATA_QUALITY_REJECT", re.compile(r"DQ rule|DataQualityReject")),
    ("CODE_OR_CONFIG_BUG", re.compile(r"KeyError|ConfigError|Traceback")),
    ("DISK_FULL", re.compile(r"No space left on device|Errno 28")),
    ("DB_TIMEOUT", re.compile(r"OperationalError|pool exhausted")),
    ("LATE_UPSTREAM_FILE", re.compile(r"UpstreamFileMissing|not arrived after")),
]
ACTIONS = {"LATE_UPSTREAM_FILE": "EXTEND_FILE_WAIT", "DISK_FULL": "CLEAR_TEMP_SPACE", "DB_TIMEOUT": "RERUN_FROM_CHECKPOINT"}


def keyword_baseline(incident_id: str, pack: dict) -> Decision:
    """Picks the class of the LAST matching error line. Deliberately naive: hard cases should beat it."""
    lines = sorted(pack["log_tail"] + pack["log_relevant"], key=lambda l: l["line_no"])
    hit = None
    for l in lines:
        if "ERROR" in l["text"] or "FATAL" in l["text"]:
            for cls, rx in RULES:
                if rx.search(l["text"]):
                    hit = (cls, l)
                    break
    cls, ev = hit if hit else ("UNKNOWN", lines[-1])
    scores = {c: 0.02 for c in CLASSES}
    scores[cls] = 0.9
    action = ACTIONS.get(cls, "NONE")
    return Decision(
        incident_id=incident_id, failure_class=cls, class_scores=scores,
        evidence=[{"line_no": ev["line_no"], "text": ev["text"]}], proposed_action=action,
        action_params={"checkpoint": "3" if action == "RERUN_FROM_CHECKPOINT" else None,
                       "extra_wait_minutes": 30 if action == "EXTEND_FILE_WAIT" else None},
        risk="LOW" if cls == "LATE_UPSTREAM_FILE" else ("MEDIUM" if cls in ACTIONS or cls == "DATA_QUALITY_REJECT" else "HIGH"),
        summary_en=f"{pack['job']} failed: {cls} (keyword baseline).", summary_hi=f"{pack['job']} fail hua: {cls} (keyword baseline).")
