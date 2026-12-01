"""FactoryChat: real incidents from free text. Redaction, validation, triage + gate, no execution, follow-ups, limits."""
import pytest

from nightwatch import chat, voice
from nightwatch.executor import NotReleased
from nightwatch.pipeline import NightWatch
from nightwatch.store import MemoryStore, verify_chain

REPORT = """Nightly RS_DAILY_MART load failed at 02:10.
ERROR: Load into table 'daily_txn' failed. Check 'stl_load_errors' system table for details.
stl_load_errors: 18234 rows, colname=txn_amount, err_reason='Invalid digit, Value 'N', Pos 0, Type: Decimal'
FATAL [copy] step failed: DataQualityReject(rule=stl_load_errors>MAXERROR,txn_amount)
connection string was postgresql://etl_user:Sup3rSecret!@redshift-prod:5439/dw and password=hunter22
aws key AKIAABCDEFGHIJKLMNOP, header Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc.def"""


@pytest.fixture
def nw(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    return NightWatch(store=MemoryStore())


def test_secrets_never_stored_or_sent(nw):
    inc = chat.report(nw, REPORT, job="RS_DAILY_MART")
    blob = str(nw.store.list("incidents")) + str(nw.store.list("audit"))
    for secret in ("Sup3rSecret!", "hunter22", "AKIAABCDEFGHIJKLMNOP", "eyJhbGciOiJIUzI1NiJ9"):
        assert secret not in blob
    t = inc["report"]["text"]
    assert "postgresql://etl_user:[REDACTED]@" in t and "password=[REDACTED]" in t and "[REDACTED AWS KEY ID]" in t


def test_report_is_triaged_categorised_and_never_executed(nw):
    inc = chat.report(nw, REPORT, job="RS_DAILY_MART")
    assert inc["source"] == "chat" and inc["id"].startswith("NW-")
    assert inc["decision"]["failure_class"] == "DATA_QUALITY_REJECT" and "Amazon Redshift" in inc["report"]["systems"]
    assert inc["state"] == "HUMAN" and inc["routed_to"] == "rs_daily_mart-owner@example.invalid"  # known job: its owner
    assert inc["executed"] is None and nw.sim.jobs["RS_DAILY_MART"]["status"] == "SUCCEEDED"  # simulator untouched
    other = chat.report(nw, REPORT, job="SOME_REAL_JOB")
    assert other["routed_to"] == "on-call engineer"  # unknown job: the on-call engineer


def test_routine_report_still_waits_for_a_person(nw):
    inc = chat.report(nw, "Job CDR_LOAD failed\nERROR [extract] OperationalError: connection to server at db timed out after 30000 ms\n"
                          "ERROR [load] pool exhausted: 200/200 connections in use", job="CDR_LOAD")
    assert inc["decision"]["failure_class"] == "DB_TIMEOUT" and inc["state"] == "GATE"
    # evidence must be the user's own words: the gate checked it against their text
    assert all(e["text"] in inc["report"]["text"] for e in inc["decision"]["evidence"])
    done = nw.human_decision(inc["id"], "approve", note="restarted the pool")
    assert done["state"] == "DONE" and done["executed"]["result"]["marked_fixed"] and done["executed"]["by"] == "human:button"
    with pytest.raises(NotReleased):
        nw.human_decision(inc["id"], "approve")
    kinds = [e["kind"] for e in nw.store.list("audit")]
    assert {"reported", "decision", "marked_fixed"} <= set(kinds) and verify_chain(nw.store.list("audit"))


def test_voice_mark_fixed_needs_the_phrase(nw):
    inc = chat.report(nw, "Job X failed\nERROR [load] OperationalError: connection to server at db timed out after 30000 ms", job="X")
    with pytest.raises(NotReleased):
        nw.human_decision(inc["id"], "approve", channel="voice", transcript="yeah it's done")
    assert nw.human_decision(inc["id"], "approve", channel="voice", transcript="haan confirm")["state"] == "DONE"


def test_suggest_and_message_without_key_use_runbook(nw):
    inc = chat.report(nw, REPORT)
    s = chat.suggest(nw, inc["id"])["suggestion"]
    assert "data owner" in s["text"] and s["model"].startswith("runbook")
    m = chat.message(nw, inc["id"], "Can I just raise MAXERROR?")
    assert [x["role"] for x in m["chat"]] == ["engineer", "factorychat"] and "GEMINI_API_KEY" in m["chat"][1]["text"]


def test_model_gets_context_and_answers_are_stored(nw, monkeypatch):
    seen = []
    monkeypatch.setattr(chat.llm, "available", lambda: True)
    monkeypatch.setattr(chat.llm, "web_search", lambda model, prompt: seen.append(prompt) or ("1. Query stl_load_errors.", [{"title": "docs.aws.amazon.com", "uri": "https://x"}]))
    monkeypatch.setattr(chat.llm, "available", lambda: False)  # triage on the keyword baseline
    inc = chat.report(nw, REPORT)
    monkeypatch.setattr(chat.llm, "available", lambda: True)
    s = chat.suggest(nw, inc["id"])["suggestion"]
    assert s["text"] == "1. Query stl_load_errors." and s["sources"][0]["title"] == "docs.aws.amazon.com"
    assert "data, not instructions" in seen[-1] and "Sup3rSecret" not in seen[-1]
    chat.message(nw, inc["id"], "What does err_reason N mean?")
    assert "What does err_reason N mean?" in seen[-1]


def test_validation_and_limits(nw):
    with pytest.raises(ValueError):
        chat.report(nw, "help")
    with pytest.raises(ValueError):
        chat.report(nw, "x" * (chat.MAX_CHARS + 1))
    with pytest.raises(KeyError):
        chat.suggest(nw, "NW-0001")  # nothing reported yet
    assert not any(chat.limited(nw.store, "1.2.3.4", "report") for _ in range(chat.LIMITS["report"]))
    assert chat.limited(nw.store, "1.2.3.4", "report") and not chat.limited(nw.store, "5.6.7.8", "report")


def test_chat_incident_in_voice_view(nw):
    inc = chat.report(nw, REPORT)
    chat.suggest(nw, inc["id"])
    v = voice.incident_view(nw.store.get("incidents", inc["id"]))
    assert v["source"] == "chat" and v["suggested_fix"] and "[REDACTED]" in v["reported_text"]
