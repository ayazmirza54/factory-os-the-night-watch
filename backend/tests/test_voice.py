import pytest

from nightwatch import voice
from nightwatch.pipeline import NightWatch
from nightwatch.store import MemoryStore, verify_chain


@pytest.fixture
def nw(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    return NightWatch(store=MemoryStore())


def open_session(nw, inc_id, mode="gate"):
    nw.store.set("voice", "VS-1", {"id": "VS-1", "mode": mode, "incident_id": inc_id, "status": "open", "started": 0})
    return "VS-1"


def gated(nw):
    return nw.handle_alert({"job": "CDR_DAILY_LOAD", "log_ref": "INC-011"})  # DB_TIMEOUT -> GATE


def test_read_tools_use_simulator_state(nw):
    inc = gated(nw)
    s = open_session(nw, inc["id"])
    assert voice.run_tool(nw, s, "get_db_connections", {"host": "sim-db-02"}, "")["in_use"] == 200
    assert "disk_used_pct" in voice.run_tool(nw, s, "get_disk_usage", {"host": "sim-etl-01"}, "")
    assert len(voice.run_tool(nw, s, "get_recent_runs", {"job": "CDR_DAILY_LOAD"}, "")["runs"]) == 7
    assert "error" in voice.run_tool(nw, s, "get_disk_usage", {"host": "../etc"}, "")
    assert voice.run_tool(nw, s, "get_incident_details", {"incident_id": inc["id"]}, "")["proposed_action"] == "RERUN_FROM_CHECKPOINT"


def test_model_cannot_approve_without_confirm_phrase(nw):
    inc = gated(nw)
    s = open_session(nw, inc["id"])
    r = voice.run_tool(nw, s, "approve_action", {"incident_id": inc["id"], "action": "RERUN_FROM_CHECKPOINT"}, "theek hai, rerun kar do")
    assert r["ok"] is False and "confirm" in r["refused"]
    assert nw.store.get("incidents", inc["id"])["executed"] is None
    assert any(e["kind"] == "approval_refused" for e in nw.store.list("audit"))
    r = voice.run_tool(nw, s, "approve_action", {"incident_id": inc["id"], "action": "RERUN_FROM_CHECKPOINT"}, "confirm rerun")
    assert r["ok"] and r["executed"]["by"] == "human:voice"
    assert nw.sim.jobs["CDR_DAILY_LOAD"]["status"] == "RUNNING"


def test_voice_wrong_action_refused(nw):
    inc = gated(nw)
    s = open_session(nw, inc["id"])
    r = voice.run_tool(nw, s, "approve_action", {"incident_id": inc["id"], "action": "CLEAR_TEMP_SPACE"}, "haan confirm")
    assert r["ok"] is False


def test_session_cannot_decide_other_incident(nw):
    a, b = gated(nw), gated(nw)
    s = open_session(nw, a["id"])
    assert "error" in voice.run_tool(nw, s, "hold_incident", {"incident_id": b["id"], "until": "09:00"}, "")


def test_briefing_session_cannot_decide(nw):
    inc = gated(nw)
    s = open_session(nw, inc["id"], mode="briefing")
    assert "error" in voice.run_tool(nw, s, "approve_action", {"incident_id": inc["id"], "action": "RERUN_FROM_CHECKPOINT"}, "confirm rerun")


def test_closed_session_rejects_tools_and_end_audits_transcript(nw):
    inc = gated(nw)
    s = open_session(nw, inc["id"])
    voice.end_session(nw, s, [{"role": "user", "text": "hold karo"}], {"onset_to_stop_ms": [120.0], "bogus": [1]})
    assert "error" in voice.run_tool(nw, s, "get_disk_usage", {"host": "sim-etl-01"}, "")
    e = [e for e in nw.store.list("audit") if e["kind"] == "voice_session"][0]
    assert e["payload"]["metrics"] == {"onset_to_stop_ms": [120.0]}
    assert verify_chain(nw.store.list("audit"))


def test_briefing_pack(nw):
    nw.handle_alert({"job": "CDR_DAILY_LOAD", "log_ref": "INC-001"})  # AUTO
    inc = gated(nw)
    nw.human_decision(inc["id"], "hold", until="09:00")
    p = voice.briefing_pack(nw)
    assert p["totals"]["incidents"] == 2 and p["still_open"] == [inc["id"]] and p["sla"]["status"] == "AT_RISK"


def test_token_needs_key(nw):
    inc = gated(nw)
    with pytest.raises(RuntimeError):
        voice.mint_token(nw, "gate", inc["id"])


def test_state_shared_across_instances():
    store = MemoryStore()
    NightWatch(store=store).handle_alert({"job": "CDR_DAILY_LOAD", "log_ref": "INC-001"})
    other = NightWatch(store=store)  # a second serverless instance
    assert other.sim.jobs["CDR_DAILY_LOAD"]["file_wait_extra_min"] == 30
    assert other.handle_alert({"job": "CDR_DAILY_LOAD", "log_ref": "INC-011"})["id"] == "NW-0002"
