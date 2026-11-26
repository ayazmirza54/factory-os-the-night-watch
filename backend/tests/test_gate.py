import pytest

from nightwatch import config, gate
from nightwatch.schema import CLASSES, Decision

LINE = "2026-11-26T03:07:00 ERROR [load] OperationalError: connection to server timed out"
CTX = ["2026-11-26T03:06:57 INFO noise", LINE]


def mk(cls="DB_TIMEOUT", score=0.8, action=None, risk="MEDIUM", evidence=None, wait=None):
    scores = {c: 0.0 for c in CLASSES}
    scores[cls] = score
    return Decision(incident_id="T", failure_class=cls, class_scores=scores,
                    evidence=evidence if evidence is not None else [{"line_no": 2, "text": LINE}],
                    proposed_action=action or config.GATE["action_map"][cls],
                    action_params={"checkpoint": "3", "extra_wait_minutes": wait if wait is not None else 30},
                    risk=risk, summary_en="s", summary_hi="s")


def tier(d, cal={}):  # {} = no calibration, so tests don't depend on config/calibration.json
    return gate.decide(d, CTX, cal=cal)


# --- AUTO ---
def test_auto_late_file_high_conf_low_risk():
    r = tier(mk("LATE_UPSTREAM_FILE", 0.95, risk="LOW"))
    assert r.tier == "AUTO" and r.confidence == 0.95


def test_auto_threshold_is_inclusive():
    assert tier(mk("LATE_UPSTREAM_FILE", 0.90, risk="LOW")).tier == "AUTO"


# --- GATE ---
def test_gate_band():
    assert tier(mk("DB_TIMEOUT", 0.75)).tier == "GATE"


def test_gate_lower_bound_inclusive():
    assert tier(mk("DB_TIMEOUT", 0.70)).tier == "GATE"


def test_gate_high_conf_but_action_not_auto_allowed():
    r = tier(mk("DB_TIMEOUT", 0.97, risk="LOW"))
    assert r.tier == "GATE" and "approval" in r.reasons[-1]


def test_gate_auto_allowed_action_but_risk_medium():
    assert tier(mk("LATE_UPSTREAM_FILE", 0.97, risk="MEDIUM")).tier == "GATE"


def test_gate_auto_allowed_action_mid_conf():
    assert tier(mk("LATE_UPSTREAM_FILE", 0.85, risk="LOW")).tier == "GATE"


def test_disk_full_gates():
    assert tier(mk("DISK_FULL", 0.95, risk="LOW")).tier == "GATE"


# --- ESCALATE ---
def test_escalate_low_conf():
    assert tier(mk("DB_TIMEOUT", 0.69)).tier == "ESCALATE"


@pytest.mark.parametrize("cls", ["UNKNOWN", "CODE_OR_CONFIG_BUG"])
def test_escalate_classes(cls):
    assert tier(mk(cls, 0.99, risk="LOW")).tier == "ESCALATE"


def test_escalate_action_none():
    assert tier(mk("DATA_QUALITY_REJECT", 0.99, risk="LOW")).tier == "ESCALATE"


def test_escalate_risk_high():
    assert tier(mk("DB_TIMEOUT", 0.99, risk="HIGH")).tier == "ESCALATE"


# --- evidence check ---
def test_evidence_must_be_verbatim():
    d = mk("LATE_UPSTREAM_FILE", 0.99, risk="LOW", evidence=[{"line_no": 2, "text": "file did not arrive (made up)"}])
    r = tier(d)
    assert r.confidence == 0 and r.tier == "ESCALATE"


def test_evidence_substring_ok():
    assert gate.evidence_ok(mk(evidence=[{"line_no": 2, "text": "OperationalError: connection to server"}]), CTX)


def test_evidence_too_short_rejected():
    assert not gate.evidence_ok(mk(evidence=[{"line_no": 2, "text": "ERROR"}]), CTX)


def test_evidence_empty_rejected():
    assert not gate.evidence_ok(mk(evidence=[]), CTX)


def test_one_bad_evidence_line_fails_all():
    assert not gate.evidence_ok(mk(evidence=[{"line_no": 2, "text": LINE}, {"line_no": 9, "text": "invented line of text"}]), CTX)


# --- action map ---
@pytest.mark.parametrize("cls,good", list(config.GATE["action_map"].items()))
def test_action_map_wrong_action_zeroes_confidence(cls, good):
    wrong = "CLEAR_TEMP_SPACE" if good != "CLEAR_TEMP_SPACE" else "RERUN_FROM_CHECKPOINT"
    r = tier(mk(cls, 0.99, action=wrong, risk="LOW"))
    assert r.confidence == 0 and r.tier == "ESCALATE"


def test_action_map_covers_every_class():
    assert set(config.GATE["action_map"]) == set(CLASSES)


def test_extend_wait_bounds():
    assert tier(mk("LATE_UPSTREAM_FILE", 0.99, risk="LOW", wait=600)).tier == "ESCALATE"
    assert tier(mk("LATE_UPSTREAM_FILE", 0.99, risk="LOW", wait=0)).tier == "ESCALATE"


# --- calibration ---
def test_calibrate_identity_without_map():
    assert gate.calibrate(0.42, cal={}) == 0.42


def test_calibrate_interpolates_and_clamps():
    cal = {"x": [0.5, 0.9], "y": [0.2, 0.8]}
    assert gate.calibrate(0.7, cal) == pytest.approx(0.5)
    assert gate.calibrate(0.1, cal) == 0.2 and gate.calibrate(0.99, cal) == 0.8


def test_calibration_can_demote_auto_to_gate():
    assert tier(mk("LATE_UPSTREAM_FILE", 0.95, risk="LOW"), cal={"x": [0.0, 1.0], "y": [0.0, 0.8]}).tier == "GATE"


# --- voice confirm phrase (server side) ---
@pytest.mark.parametrize("text,action,ok", [
    ("Confirm rerun.", "RERUN_FROM_CHECKPOINT", True),
    ("haan confirm", "RERUN_FROM_CHECKPOINT", True),
    ("theek hai, confirm kar do", "EXTEND_FILE_WAIT", True),
    ("confirm rerun", "CLEAR_TEMP_SPACE", False),  # phrase for a different action
    ("haan rerun kar do", "RERUN_FROM_CHECKPOINT", False),  # intent, but no confirm phrase
    ("don't confirm rerunning", "RERUN_FROM_CHECKPOINT", False),
    ("", "RERUN_FROM_CHECKPOINT", False),
])
def test_confirm_phrase(text, action, ok):
    assert gate.confirm_phrase_ok(text, action) is ok
