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


def test_web_search_briefing_only_capped_and_audited(nw, monkeypatch):
    calls = []
    monkeypatch.setattr(voice.llm, "web_search", lambda model, q: calls.append(q) or
                        ("Retry in another AZ.", [{"title": "aws.amazon.com", "uri": "https://example.invalid/r"}]))
    inc = gated(nw)
    assert "error" in voice.run_tool(nw, open_session(nw, inc["id"]), "search_web", {"query": "x"}, "")  # gate session
    s = open_session(nw, None, mode="briefing")
    r = voice.run_tool(nw, s, "search_web", {"query": "  EC2   InsufficientInstanceCapacity fix "}, "")
    assert r["answer"] == "Retry in another AZ." and r["sources"][0]["title"] == "aws.amazon.com"
    assert calls[0].endswith("EC2 InsufficientInstanceCapacity fix")  # whitespace collapsed
    assert "error" in voice.run_tool(nw, s, "search_web", {"query": "  "}, "")
    for _ in range(voice.MAX_SEARCHES - 1):
        voice.run_tool(nw, s, "search_web", {"query": "q"}, "")
    assert "limit" in voice.run_tool(nw, s, "search_web", {"query": "q"}, "")["error"]
    assert len(calls) == voice.MAX_SEARCHES
    logged = [e for e in nw.store.list("audit") if e["kind"] == "web_search"]
    assert len(logged) == voice.MAX_SEARCHES and logged[0]["payload"]["query"] == "EC2 InsufficientInstanceCapacity fix"
    assert verify_chain(nw.store.list("audit"))


def test_web_search_failure_does_not_break_session(nw, monkeypatch):
    def boom(model, q):
        raise ConnectionError("offline")
    monkeypatch.setattr(voice.llm, "web_search", boom)
    s = open_session(nw, None, mode="briefing")
    assert voice.run_tool(nw, s, "search_web", {"query": "redshift connection limit"}, "") == {"error": "web search failed: ConnectionError"}


def test_search_tool_declared_only_in_briefing():
    names = lambda mode: [f.name for f in voice.live_config(mode, {}).tools[0].function_declarations]
    assert "search_web" in names("briefing") and "search_web" not in names("gate")
    assert "approve_action" not in names("briefing")


def test_resolution_mode_tools():
    names = lambda mode: [f.name for f in voice.live_config(mode, {}).tools[0].function_declarations]
    res = names("resolution")
    assert {"search_web", "read_manual", "get_incident_details"} <= set(res)
    assert not voice.DECIDING & set(res)  # resolution can research, never approve/hold/escalate
    assert "read_manual" not in names("briefing") and "read_manual" not in names("gate")


def test_read_manual_local_notes_and_validation(nw):
    s = open_session(nw, None, mode="resolution")
    r = voice.run_tool(nw, s, "read_manual", {"product": "redshift", "topic": "load errors"}, "")
    assert r["source"] == "data/manuals/redshift/load-errors.md" and "stl_load_errors" in r["text"]
    assert "available" in voice.run_tool(nw, s, "read_manual", {"product": "redshift", "topic": "nope"}, "")
    for bad in ("ec2; rm -rf /", "../../etc/passwd", "a b c", "$(id)", ""):
        assert "error" in voice.run_tool(nw, s, "read_manual", {"product": "aws", "topic": bad}, "")
    assert "products" in voice.run_tool(nw, s, "read_manual", {"product": "oracle", "topic": "x"}, "")
    assert "only available in resolution" in voice.run_tool(nw, open_session(nw, None, mode="briefing"), "read_manual",
                                                            {"product": "redshift", "topic": "load-errors"}, "")["error"]
    assert any(e["kind"] == "manual_read" for e in nw.store.list("audit"))


def test_read_manual_aws_uses_fixed_docs_url(nw, monkeypatch):
    from nightwatch import manuals
    seen = []
    monkeypatch.setattr(manuals.shutil, "which", lambda _: None)  # no AWS CLI installed (as on Vercel)
    monkeypatch.setattr(manuals, "_fetch", lambda url: seen.append(url) or
                        "<html><nav>menu</nav><h1>start-instances</h1><p>Starts an Amazon EBS-backed instance.</p>"
                        "<script>x()</script><pre>start-instances --instance-ids &lt;value&gt;</pre></html>")
    s = open_session(nw, None, mode="resolution")
    r = voice.run_tool(nw, s, "read_manual", {"product": "AWS", "topic": "EC2 start-instances"}, "")
    assert seen == ["https://docs.aws.amazon.com/cli/latest/reference/ec2/start-instances.html"]
    assert "Starts an Amazon EBS-backed instance." in r["text"] and "--instance-ids <value>" in r["text"]
    assert "menu" not in r["text"] and "x()" not in r["text"]
    voice.run_tool(nw, s, "read_manual", {"product": "aws", "topic": "redshift"}, "")
    assert seen[-1].endswith("/reference/redshift/index.html")


def test_read_manual_capped(nw):
    s = open_session(nw, None, mode="resolution")
    for _ in range(voice.MAX_MANUAL_READS):
        voice.run_tool(nw, s, "read_manual", {"product": "redshift", "topic": "load-errors"}, "")
    assert "limit" in voice.run_tool(nw, s, "read_manual", {"product": "redshift", "topic": "load-errors"}, "")["error"]


def test_search_web_allowed_in_resolution(nw, monkeypatch):
    monkeypatch.setattr(voice.llm, "web_search", lambda m, q: ("ok", []))
    s = open_session(nw, None, mode="resolution")
    assert voice.run_tool(nw, s, "search_web", {"query": "redshift connection limit exceeded"}, "")["answer"] == "ok"


def test_voice_language_follows_the_ui_choice():
    sys_text = lambda lang: voice.live_config("briefing", {}, lang).system_instruction
    assert "Speak English only" in sys_text("en") and "Speak Hindi" not in sys_text("en")
    assert "Speak Hindi" in sys_text("hi") and "Speak English only" not in sys_text("hi")
    assert sys_text("en") == voice.live_config("briefing", {}).system_instruction  # English is the default


def test_token_rejects_unknown_language():
    from fastapi.testclient import TestClient
    from nightwatch import main
    assert TestClient(main.app).post("/api/voice/token", json={"mode": "briefing", "lang": "fr"}).status_code == 422


# ---------- Autopilot ----------

def test_autopilot_tools_only_in_autopilot(nw):
    names = lambda mode: {f.name for f in voice.live_config(mode, {}).tools[0].function_declarations}
    assert voice.AUTOPILOT_ONLY <= names("autopilot") and {"search_web", "read_manual"} <= names("autopilot")
    for mode in ("gate", "briefing", "resolution"):
        assert not voice.AUTOPILOT_ONLY & names(mode)
    s = open_session(nw, None, mode="briefing")
    assert "only available in Autopilot" in voice.run_tool(nw, s, "list_open_work", {}, "")["error"]


def test_autopilot_feed_then_approve_needs_the_phrase(nw):
    s = open_session(nw, None, mode="autopilot")
    fed = voice.run_tool(nw, s, "feed_station", {"station": "inbox", "input_id": "IN-02"}, "")  # routine reply -> Drafting
    assert fed["ok"] and fed["work_order"]["outcome"]["routed_to"] == "Drafting Press"
    draft = fed["work_order"]["outcome"]["next_item"]
    work = voice.run_tool(nw, s, "list_open_work", {}, "")
    assert draft in [w["item_id"] for w in work["office_line_waiting"]] and work["counts"]["waiting_for_you"] == 1

    r = voice.run_tool(nw, s, "decide_line_item", {"item_id": draft, "choice": "approve"}, "haan theek hai, bhej do")
    assert r["ok"] is False and "confirm phrase" in r["refused"]
    assert nw.store.get("line", draft)["state"] == "GATE"  # nothing sent
    r = voice.run_tool(nw, s, "decide_line_item", {"item_id": draft, "choice": "approve"}, "yes, confirm approve")
    assert r["ok"] and r["work_order"]["state"] == "DONE" and r["work_order"]["outcome"]["by"] == "human:voice"
    kinds = [e["kind"] for e in sorted(nw.store.list("audit"), key=lambda e: e["seq"])]
    assert "approval_refused" in kinds and kinds[-1] == "line_action"
    assert verify_chain(nw.store.list("audit"))


def test_autopilot_incident_decisions(nw):
    s = open_session(nw, None, mode="autopilot")
    inc = voice.run_tool(nw, s, "feed_station", {"station": "nightwatch", "input_id": "INC-011"}, "")["incident"]
    assert inc["state"] == "GATE" and inc["proposed_action"] == "RERUN_FROM_CHECKPOINT"
    assert voice.run_tool(nw, s, "decide_incident", {"incident_id": inc["incident_id"], "choice": "approve"}, "go ahead")["ok"] is False
    assert voice.run_tool(nw, s, "decide_incident", {"incident_id": inc["incident_id"], "choice": "approve"},
                          "confirm wait")["ok"] is False  # phrase for a different action
    r = voice.run_tool(nw, s, "decide_incident", {"incident_id": inc["incident_id"], "choice": "approve"}, "confirm rerun")
    assert r["ok"] and r["incident"]["executed"]["by"] == "human:voice"
    held = voice.run_tool(nw, s, "feed_station", {"station": "nightwatch", "input_id": "INC-006"}, "")["incident"]
    assert voice.run_tool(nw, s, "decide_incident", {"incident_id": held["incident_id"], "choice": "hold", "until": "09:00"},
                          "hold it till nine")["incident"]["state"] == "HELD"


def test_autopilot_bad_inputs_are_errors_not_crashes(nw):
    s = open_session(nw, None, mode="autopilot")
    assert "error" in voice.run_tool(nw, s, "feed_station", {"station": "nightwatch", "input_id": "../../etc"}, "")
    assert "error" in voice.run_tool(nw, s, "feed_station", {"station": "inbox", "input_id": "IN-99"}, "")
    assert "error" in voice.run_tool(nw, s, "decide_incident", {"incident_id": "NW-9999", "choice": "approve"}, "confirm rerun")
    assert "error" in voice.run_tool(nw, s, "get_line_item", {"item_id": "OL-9999"}, "")
    assert len(voice.run_tool(nw, s, "list_inputs", {"station": "nightwatch"}, "")["inputs"]) == 36


def test_autopilot_page_tools_run_only_in_the_browser(nw):
    # WebMCP page tools are declared to the model but executed by the page; the server never runs them.
    names = {f.name for f in voice.live_config("autopilot", {}).tools[0].function_declarations}
    assert voice.BROWSER_ONLY <= names
    s = open_session(nw, None, mode="autopilot")
    for name in voice.BROWSER_ONLY:
        assert "runs in the browser" in voice.run_tool(nw, s, name, {"name": "decide_incident"}, "confirm rerun")["error"]
