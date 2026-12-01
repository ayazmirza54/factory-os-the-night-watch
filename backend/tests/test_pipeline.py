import pytest

from nightwatch import executor, intake
from nightwatch.pipeline import NightWatch
from nightwatch.store import MemoryStore, verify_chain


@pytest.fixture
def nw(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    return NightWatch(store=MemoryStore())


def alert(ref, job):
    return {"job": job, "log_ref": ref}


def test_intake_generic_cloudwatch_datadog_same_shape():
    g = intake.normalize({"job": "CDR_DAILY_LOAD", "log_ref": "INC-001"})
    cw = intake.normalize({"AlarmName": "x", "StateChangeTime": "t", "Trigger": {"Dimensions": [
        {"name": "JobName", "value": "CDR_DAILY_LOAD"}, {"name": "LogRef", "value": "INC-001"}]}})
    dd = intake.normalize({"title": "x", "tags": ["job:CDR_DAILY_LOAD", "log_ref:INC-001"], "date": 1764126420})
    for a in (g, cw, dd):
        assert a["job"] == "CDR_DAILY_LOAD" and a["log_ref"] == "INC-001"
    assert dd["failed_at"].startswith("2025-")


def test_intake_rejects_missing_job():
    with pytest.raises(intake.BadPayload):
        intake.normalize({"log_ref": "INC-001"})


def test_log_ref_path_traversal_rejected(nw):
    with pytest.raises(ValueError):
        nw.handle_alert({"job": "CDR_DAILY_LOAD", "log_ref": "../../etc"})


def test_late_file_auto_executes(nw):
    inc = nw.handle_alert(alert("INC-001", "CDR_DAILY_LOAD"))
    assert inc["gate"]["tier"] == "AUTO" and inc["executed"]["by"] == "gate:AUTO"
    assert nw.sim.jobs["CDR_DAILY_LOAD"]["file_wait_extra_min"] == 30


def test_gate_incident_waits_then_button_approve(nw):
    inc = nw.handle_alert(alert("INC-011", "CDR_DAILY_LOAD"))  # DB_TIMEOUT
    assert inc["state"] == "GATE" and inc["executed"] is None
    inc = nw.human_decision(inc["id"], "approve", action="RERUN_FROM_CHECKPOINT")
    assert inc["state"] == "DONE" and nw.sim.jobs["CDR_DAILY_LOAD"]["status"] == "RUNNING"


def test_approve_wrong_action_refused(nw):
    inc = nw.handle_alert(alert("INC-011", "CDR_DAILY_LOAD"))
    with pytest.raises(executor.NotReleased):
        nw.human_decision(inc["id"], "approve", action="CLEAR_TEMP_SPACE")


def test_voice_approve_needs_confirm_phrase(nw):
    inc = nw.handle_alert(alert("INC-011", "CDR_DAILY_LOAD"))
    with pytest.raises(executor.NotReleased):
        nw.human_decision(inc["id"], "approve", channel="voice", transcript="haan rerun kar do")
    assert nw.store.get("incidents", inc["id"])["executed"] is None
    inc = nw.human_decision(inc["id"], "approve", channel="voice", transcript="confirm rerun")
    assert inc["executed"]["by"] == "human:voice"


def test_cannot_approve_escalated_or_twice(nw):
    red = nw.handle_alert(alert("INC-021", "USAGE_ROLLUP"))  # CODE_OR_CONFIG_BUG
    assert red["state"] == "HUMAN" and red["routed_to"].endswith("example.invalid")
    with pytest.raises(executor.NotReleased):
        nw.human_decision(red["id"], "approve")
    inc = nw.handle_alert(alert("INC-011", "CDR_DAILY_LOAD"))
    nw.human_decision(inc["id"], "approve")
    with pytest.raises(executor.NotReleased):
        nw.human_decision(inc["id"], "approve")


def test_hold_then_approve(nw):
    inc = nw.handle_alert(alert("INC-011", "CDR_DAILY_LOAD"))
    assert nw.human_decision(inc["id"], "hold", until="09:00")["state"] == "HELD"
    assert nw.human_decision(inc["id"], "approve")["state"] == "DONE"


def test_audit_chain_detects_tampering(nw):
    nw.handle_alert(alert("INC-001", "CDR_DAILY_LOAD"))
    nw.handle_alert(alert("INC-021", "USAGE_ROLLUP"))
    entries = nw.store.list("audit")
    assert len(entries) >= 4 and verify_chain(entries)
    entries = [dict(e) for e in entries]
    entries[1]["payload"] = {"tampered": True}
    assert not verify_chain(entries)


def test_job_must_match_log_ref(nw):
    with pytest.raises(ValueError):
        nw.handle_alert(alert("INC-021", "AML_SCREEN"))


def test_incident_killed_mid_triage_is_escalated_not_lost(nw):
    """A Vercel timeout leaves an incident TRIAGING with no gate; it must end up with its owner, once."""
    import time
    from nightwatch import pipeline
    stuck = {"id": "NW-0001", "job": "CDR_DAILY_LOAD", "state": "TRIAGING", "alert": {}, "stations": {}, "executed": None,
             "timeline": {"alert_received": time.time() - pipeline.STUCK_AFTER_S - 1}}
    fresh = {**stuck, "id": "NW-0002", "timeline": {"alert_received": time.time()}}
    nw.save(stuck)
    nw.save(fresh)
    nw.recover_stuck()
    nw.recover_stuck()  # idempotent
    s, f = nw.store.get("incidents", "NW-0001"), nw.store.get("incidents", "NW-0002")
    assert s["state"] == "HUMAN" and s["gate"]["tier"] == "ESCALATE" and s["routed_to"] == "cdr_daily_load-owner@example.invalid"
    assert f["state"] == "TRIAGING"  # still within the function's time limit
    assert sum(e["kind"] == "escalated" for e in nw.store.list("audit")) == 1


def test_prefilter_api_error_falls_back_to_regex(monkeypatch):
    from nightwatch import llm, prefilter
    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(llm, "json_call", lambda *a, **k: (_ for _ in ()).throw(TimeoutError("deadline")))
    log = [f"INFO line {i}" for i in range(300)]
    log[10] = "ERROR [load] OperationalError: connection timed out"
    pack = {"_full_log": log}
    meta = prefilter.run(pack)
    assert meta["model"] == "regex-fallback (prefilter failed)" and "TimeoutError" in meta["error"]
    assert pack["log_relevant"][0]["line_no"] == 11


def test_triage_attempts_share_one_time_budget(monkeypatch):
    """Each attempt is capped so a stuck call gets retried; a retry only runs if enough of the budget is left."""
    from nightwatch import llm, triage
    clock = {"now": 0.0}
    monkeypatch.setattr(triage.time, "perf_counter", lambda: clock["now"])
    monkeypatch.setattr(llm, "available", lambda: True)

    def run_with(call_s):
        timeouts = []

        def stuck(model, prompt, schema, system=None, timeout_ms=None, thinking=None):
            assert thinking == "low"  # schema classification doesn't need deep reasoning
            timeouts.append(timeout_ms)
            clock["now"] += min(call_s, timeout_ms / 1000)  # the client gives up at timeout_ms
            raise TimeoutError("deadline")

        clock["now"] = 0.0
        monkeypatch.setattr(llm, "json_call", stuck)
        decision, meta = triage.run("NW-0001", {"job": "J", "log_tail": [], "log_relevant": []})
        assert decision is None
        return timeouts, meta

    timeouts, meta = run_with(call_s=999)  # stuck: cut at 20 s, retried with the remaining 20 s
    assert timeouts == [triage.ATTEMPT_S * 1000, triage.ATTEMPT_S * 1000] and meta["attempts"] == 2
    monkeypatch.setattr(triage, "ATTEMPT_S", 35)  # a first attempt that eats 35 s leaves 5 s: no doomed retry
    timeouts, meta = run_with(call_s=999)
    assert timeouts == [35_000] and meta["attempts"] == 1 and "no time for another attempt" in meta["errors"][-1]



def test_eval_endpoint_stores_nothing(monkeypatch):
    from fastapi.testclient import TestClient
    from nightwatch import main
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(main, "nw", NightWatch(store=MemoryStore()))
    c = TestClient(main.app)
    r = c.post("/api/eval/INC-011")
    assert r.status_code == 200 and r.json()["gate"]["tier"] == "GATE"
    assert main.nw.store.list("incidents") == [] and main.nw.store.list("audit") == []  # live store untouched
    assert c.post("/api/eval/../../etc").status_code == 404
    assert c.post("/api/eval/INC-999").status_code == 404
