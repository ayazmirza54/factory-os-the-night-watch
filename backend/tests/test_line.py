"""Office Line stations 1-6: every gate branch, the human-only paths, and the line's hand-offs."""
import pytest

from nightwatch import line
from nightwatch.executor import NotReleased
from nightwatch.pipeline import NightWatch
from nightwatch.store import MemoryStore, verify_chain


@pytest.fixture
def ol(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    return line.OfficeLine(NightWatch(store=MemoryStore()))


def by_station(ol, st):
    return [i for i in ol.items() if i["station"] == st]


def test_inbox_urgent_goes_to_a_person(ol):
    for ref in ("IN-01", "IN-05"):  # outage, security breach
        i = ol.trigger("inbox", ref)
        assert i["gate"]["tier"] == "ESCALATE" and i["state"] == "HUMAN"
    with pytest.raises(NotReleased):
        ol.decide(i["id"], "approve")


def test_urgent_keyword_overrides_the_model(monkeypatch):
    out = line.InboxOut(label="FYI", confidence=0.99, evidence="The payments API is down since 08:52 IST.", reason="model")
    monkeypatch.setattr(line, "ai", lambda *a: (out, {"model": "fake"}))
    ai_out, _, tier, reasons = line.inbox(line.SEED["inbox"][0])
    assert tier == "ESCALATE" and ai_out["label"] == "URGENT" and any("overridden" in r for r in reasons)


def test_inbox_invented_evidence_stops_at_gate(monkeypatch):
    out = line.InboxOut(label="FYI", confidence=0.99, evidence="This sentence is not in the message.", reason="model")
    monkeypatch.setattr(line, "ai", lambda *a: (out, {"model": "fake"}))
    _, _, tier, reasons = line.inbox(line.SEED["inbox"][3])
    assert tier == "GATE" and "evidence not found word for word in the message" in reasons


def test_reply_flows_to_drafting_and_needs_a_stamp(ol):
    i = ol.trigger("inbox", "IN-02")
    assert i["state"] == "DONE" and i["outcome"]["routed_to"] == "Drafting Press"
    d = ol.store.get("line", i["outcome"]["next_item"])
    assert d["station"] == "drafting" and d["state"] == "GATE"  # never auto-sent
    sent = ol.decide(d["id"], "approve")
    assert sent["state"] == "DONE" and sent["outcome"]["sent_to"] == "priya@example.invalid"
    with pytest.raises(NotReleased):
        ol.decide(d["id"], "approve")  # never sent twice


def test_noise_and_fyi_are_filed_automatically(ol):
    assert ol.trigger("inbox", "IN-03")["outcome"]["archived"]
    assert ol.trigger("inbox", "IN-04")["outcome"]["filed"]


def test_draft_with_unsupported_number_is_flagged(monkeypatch):
    monkeypatch.setattr(line, "ai", lambda *a: (line.DraftOut(reply="Sure, I'll send it by 15:00 on 2026-12-09."), {"model": "fake"}))
    _, _, tier, reasons = line.drafting(line.SEED["inbox"][1])
    assert tier == "GATE" and any("not in the original message" in r for r in reasons)


def test_minutes(ol):
    clean = ol.trigger("minutes", "MT-01")
    assert clean["state"] == "DONE" and [a["owner"] for a in clean["outcome"]["assigned"]] == ["Priya", "Rahul"]
    outsider = ol.trigger("minutes", "MT-02")
    assert outsider["state"] == "GATE" and any("Vikram" in r and "not in the meeting" in r for r in outsider["gate"]["reasons"])
    dates = ol.trigger("minutes", "MT-03")
    rs = " | ".join(dates["gate"]["reasons"])
    assert dates["state"] == "GATE" and "no real due date" in rs and "before the meeting" in rs


def test_number_loom(ol):
    ok = ol.trigger("numbers", "IV-01")
    assert ok["state"] == "DONE"
    bad_sum = ol.trigger("numbers", "IV-02")
    assert bad_sum["state"] == "GATE" and any("add up to 87.00" in r for r in bad_sum["gate"]["reasons"])
    dup = ol.trigger("numbers", "IV-03")
    assert dup["state"] == "GATE" and any("duplicate" in r for r in dup["gate"]["reasons"])
    outlier = ol.trigger("numbers", "IV-04")
    assert outlier["state"] == "GATE" and any("over 3x" in r for r in outlier["gate"]["reasons"])
    assert ol.trigger("numbers", "IV-05")["state"] == "DONE"
    assert ol.report()["total"] == 1291.00  # only clean invoices: 1210 + 81
    ol.decide(bad_sum["id"], "approve")  # a person checked it and accepts it
    assert ol.report()["total"] == 1388.00


def test_model_number_not_in_document_is_caught(monkeypatch):
    """A model that 'fixes' the total to match the lines must not slip a wrong number into the report."""
    fake = line.InvoiceOut(invoice_no="PC-0331", vendor="Paper Co", date="2026-11-27",
                           lines=[line.InvoiceLine(desc="A4 reams", qty=10, unit=4.5, amount=45),
                                  line.InvoiceLine(desc="Toner", qty=2, unit=21, amount=42)], total=87.0)
    monkeypatch.setattr(line, "ai", lambda *a: (fake, {"model": "fake"}))
    _, _, tier, reasons = line.numbers(line.SEED["numbers"]["items"][1], {})
    assert tier == "GATE" and "CHECK THIS: 87.00 is not in the document" in reasons


def test_forge_and_test_gate(ol):
    ok = ol.trigger("forge", "CR-01")
    tg = ol.store.get("line", ok["outcome"]["next_item"])
    assert ok["state"] == "DONE" and tg["station"] == "testgate" and tg["state"] == "GATE"  # green tests still need a human
    assert ol.decide(tg["id"], "approve")["outcome"]["shipped"]

    no_tests = ol.trigger("forge", "CR-02")
    assert no_tests["state"] == "GATE"

    failing = ol.trigger("forge", "CR-03")
    blocked = ol.store.get("line", failing["outcome"]["next_item"])
    assert blocked["state"] == "HUMAN" and blocked["gate"]["tier"] == "ESCALATE"
    with pytest.raises(NotReleased):
        ol.decide(blocked["id"], "approve")  # nothing ships with failing tests

    secrets = ol.trigger("forge", "CR-04")
    assert secrets["state"] == "HUMAN" and "secrets or infrastructure" in secrets["gate"]["reasons"][0]


def test_hold_then_approve_and_audit_chain(ol):
    i = ol.trigger("minutes", "MT-02")
    assert ol.decide(i["id"], "hold")["state"] == "HELD"
    assert ol.decide(i["id"], "approve")["state"] == "DONE"
    entries = ol.store.list("audit")
    assert verify_chain(entries) and {"line_decision", "line_held", "line_action"} <= {e["kind"] for e in entries}


def test_unknown_seed(ol):
    with pytest.raises(KeyError):
        ol.trigger("drafting", "IN-02")  # drafting is fed by the inbox only
