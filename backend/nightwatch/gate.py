"""Deterministic gate. The ONLY code path that can release an action. No model free text is trusted here."""
import bisect
import re

from . import config
from .schema import Decision, GateResult

MIN_EVIDENCE_CHARS = 12  # stops trivial quotes like "ERROR" from passing the verbatim check


def evidence_ok(decision: Decision, context_lines: list[str]) -> bool:
    """Every evidence line must appear verbatim inside some line of the context pack."""
    if not decision.evidence:
        return False
    for ev in decision.evidence:
        t = ev.text.strip()
        if len(t) < MIN_EVIDENCE_CHARS or not any(t in line for line in context_lines):
            return False
    return True


def calibrate(score: float, cal=None) -> float:
    """Piecewise-linear isotonic map from config/calibration.json; identity if none fitted."""
    cal = cal if cal is not None else config.calibration()
    if not cal:
        return score
    xs, ys = cal["x"], cal["y"]
    if score <= xs[0]:
        return ys[0]
    if score >= xs[-1]:
        return ys[-1]
    i = bisect.bisect_right(xs, score)
    x0, x1, y0, y1 = xs[i - 1], xs[i], ys[i - 1], ys[i]
    return y0 if x1 == x0 else y0 + (y1 - y0) * (score - x0) / (x1 - x0)


def decide(decision: Decision, context_lines: list[str], gate_cfg=None, cal=None) -> GateResult:
    g = gate_cfg or config.GATE
    raw = getattr(decision.class_scores, decision.failure_class)
    conf = calibrate(raw, cal)
    reasons = []  # each entry zeroes confidence
    if not evidence_ok(decision, context_lines):
        reasons.append("evidence not found verbatim in context pack")
    if decision.proposed_action != g["action_map"][decision.failure_class]:
        reasons.append(f"action {decision.proposed_action} is not the mapped action for {decision.failure_class}")
    action_cfg = g["allowlist"].get(decision.proposed_action)
    if decision.proposed_action == "EXTEND_FILE_WAIT":
        mins = decision.action_params.extra_wait_minutes or 0
        if not 0 < mins <= action_cfg.get("max_extra_wait_minutes", 60):
            reasons.append(f"extra_wait_minutes={mins} outside allowed range")
    if reasons:
        conf = 0.0

    esc = []
    if conf < g["gate_threshold"]:
        esc.append(f"confidence {conf:.2f} < {g['gate_threshold']}")
    if decision.failure_class in g["always_escalate_classes"]:
        esc.append(f"class {decision.failure_class} always escalates")
    if decision.proposed_action == "NONE" or action_cfg is None:
        esc.append("no allowlisted action")
    if decision.risk == "HIGH":
        esc.append("risk HIGH")
    if esc:
        return GateResult(tier="ESCALATE", confidence=conf, raw_score=raw, reasons=reasons + esc)

    if conf >= g["auto_threshold"] and decision.risk == "LOW" and action_cfg.get("auto_allowed"):
        return GateResult(tier="AUTO", confidence=conf, raw_score=raw, reasons=reasons + ["auto-allowed, high confidence, low risk"])

    why = "confidence in gate band" if conf < g["auto_threshold"] else "action needs human approval"
    if conf >= g["auto_threshold"] and decision.risk != "LOW":
        why = f"risk {decision.risk} needs human approval"
    return GateResult(tier="GATE", confidence=conf, raw_score=raw, reasons=reasons + [why])


def confirm_phrase_ok(transcript: str, action: str, gate_cfg=None) -> bool:
    """Server-side check for voice approval: latest user transcript must contain an allowlisted phrase for this action."""
    g = gate_cfg or config.GATE
    words = " " + " ".join(re.sub(r"[^a-z ]", " ", transcript.lower()).split()) + " "
    phrases = g["confirm_phrases"].get("ANY", []) + g["confirm_phrases"].get(action, [])
    return any(f" {p} " in words for p in phrases)
