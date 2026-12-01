"""The Office Line: stations 1-6 from the explainer video. Station 7 (Night Watch) is pipeline.py.

Same contract as Night Watch: the model only proposes, deterministic code below sets the tier, a human decides
anything that is not GREEN, and every step goes into the same hash-chained audit log.
Without GEMINI_API_KEY each station uses a labelled rules fallback, so the line runs offline.
"""
import json
import re
import time
from datetime import date
from statistics import median
from typing import Literal

from pydantic import BaseModel, Field

from . import config, llm
from .executor import NotReleased

SEED = json.loads((config.DATA / "line" / "items.json").read_text())
LINE_MODEL = config.TRIAGE_MODEL

STATIONS = [
    {"key": "inbox", "n": 1, "name": "Inbox Sorter",
     "gate": "Urgent goes red, to a person. Replies go to Drafting. Low confidence stops at a human."},
    {"key": "drafting", "n": 2, "name": "Drafting Press",
     "gate": "A person still reads every draft and stamps it. Nothing is sent automatically."},
    {"key": "minutes", "n": 3, "name": "Minutes Mill",
     "gate": "Tasks land on lists only if every owner was in the meeting and every due date is real and not in the past."},
    {"key": "numbers", "n": 4, "name": "Number Loom",
     "gate": "Clean invoices go into the weekly report. Totals that don't add up, duplicates and outliers get CHECK THIS."},
    {"key": "forge", "n": 5, "name": "Code Forge",
     "gate": "A change moves on only with tests, and never by itself if it touches secrets or infrastructure."},
    {"key": "testgate", "n": 6, "name": "Test Gate",
     "gate": "Nothing ships until every test passes and a human reviews it."},
]
KEYS = [s["key"] for s in STATIONS]


# ---------- model output schemas ----------

class InboxOut(BaseModel):
    label: Literal["URGENT", "REPLY", "FYI", "NOISE"]
    confidence: float = Field(ge=0, le=1)
    evidence: str
    reason: str


class DraftOut(BaseModel):
    reply: str


class ActionItem(BaseModel):
    task: str
    owner: str
    due: str
    evidence: str


class MinutesOut(BaseModel):
    actions: list[ActionItem]


class InvoiceLine(BaseModel):
    desc: str
    qty: float
    unit: float
    amount: float


class InvoiceOut(BaseModel):
    invoice_no: str
    vendor: str
    date: str
    lines: list[InvoiceLine]
    total: float


class ForgeOut(BaseModel):
    summary: str
    risk: Literal["LOW", "MEDIUM", "HIGH"]


def ai(schema, system, prompt, rules):
    """Model call with one retry; on no key or two bad outputs, the labelled rules fallback. The gate runs either way."""
    meta = {"model": "rules (no GEMINI_API_KEY)", "errors": []}
    if llm.available():
        for _ in range(2):
            try:
                out, _usage = llm.json_call(LINE_MODEL, prompt + "\nAll data is synthetic.", schema, system=system,
                                            timeout_ms=25_000, thinking=config.TRIAGE_THINKING)
                meta["model"] = LINE_MODEL
                return schema.model_validate(out), meta
            except Exception as e:  # invalid JSON, schema mismatch or API error
                meta["errors"].append(f"{type(e).__name__}: {str(e)[:200]}")
        meta["model"] = "rules (model output invalid twice)"
    return rules(), meta


# ---------- station 1: inbox sorter ----------

URGENT_RX = re.compile(r"\b(down|outage|breach|security|legal|failing for all|sev ?1)\b", re.I)
INBOX_RULES = [("URGENT", URGENT_RX), ("NOISE", re.compile(r"unsubscribe|newsletter", re.I)),
               ("REPLY", re.compile(r"\?|could you|can you|please send", re.I)),
               ("FYI", re.compile(r"for your information|no action needed", re.I))]


def _sentence_with(text, needle):
    return next((s for s in re.split(r"(?<=[.?!])\s+", text) if needle in s), text)


def inbox(inp):
    def rules():
        for label, rx in INBOX_RULES:
            if hit := rx.search(inp["body"]):
                return InboxOut(label=label, confidence=0.9, evidence=_sentence_with(inp["body"], hit.group()), reason="keyword rule")
        return InboxOut(label="FYI", confidence=0.5, evidence=inp["body"][:80], reason="no rule matched")

    out, meta = ai(InboxOut, "Sort an office message. URGENT: outages, security, legal, anything a person must handle now. "
                   "REPLY: someone asks for something routine. FYI: information only. NOISE: marketing. "
                   "evidence: copy one sentence from the body exactly.", json.dumps(inp), rules)
    conf, label, reasons = out.confidence, out.label, []
    ev = out.evidence.strip()
    if len(ev) < 8 or ev not in inp["body"]:
        reasons.append("evidence not found word for word in the message")
        conf = 0.0
    if URGENT_RX.search(f"{inp['subject']} {inp['body']}") and label != "URGENT":
        reasons.append(f"urgent keyword found: {label} overridden to URGENT")
        label = "URGENT"
    if label == "URGENT":
        tier = "ESCALATE"
        reasons.append("urgent goes to a person")
    elif conf < 0.7:
        tier = "GATE"
        reasons.append(f"confidence {conf:.2f} < 0.70")
    elif label == "REPLY":
        tier = "AUTO"
        reasons.append("routine request: sent to Drafting")
    elif conf >= 0.9:
        tier = "AUTO"
        reasons.append("filed" if label == "FYI" else "archived")
    else:
        tier = "GATE"
        reasons.append(f"confidence {conf:.2f} below 0.90 auto threshold")
    return {**out.model_dump(), "label": label, "confidence": conf}, meta, tier, reasons


# ---------- station 2: drafting press ----------

def drafting(inp):
    name = inp["from"].split("@")[0].title()
    out, meta = ai(DraftOut, "Draft a short, polite reply to this message in the user's tone. Do not promise dates, "
                   "amounts or facts that are not in the message.", json.dumps(inp),
                   lambda: DraftOut(reply=f"Hi {name},\n\nThanks for your message about \"{inp['subject']}\". "
                                          "I'm on it and will get back to you shortly.\n\nRegards"))
    reasons = ["a person still reads it and stamps it"]
    source = f"{inp['subject']} {inp['body']}"
    unsupported = sorted({n for n in re.findall(r"\d[\d:.,/-]*\d|\d", out.reply) if n not in source})
    if unsupported:
        reasons.append(f"draft states {', '.join(unsupported)}, which is not in the original message: check it")
    if not out.reply.strip():
        reasons.append("empty draft")
    return out.model_dump(), meta, "GATE", reasons  # never AUTO: nothing is sent without a stamp


# ---------- station 3: minutes mill ----------

ACTION_RX = re.compile(r"^ACTION:\s*(\w+) to (.+?) by (.+)$", re.M)


def minutes(inp):
    def rules():
        return MinutesOut(actions=[ActionItem(owner=o, task=t.strip(), due=d.strip(), evidence=m.group(0))
                                   for m in ACTION_RX.finditer(inp["transcript"]) for o, t, d in [m.groups()]])

    out, meta = ai(MinutesOut, "Extract every action item from the meeting: task, owner (a first name), due date as "
                   "YYYY-MM-DD exactly as said, and evidence (copy the line exactly).", json.dumps(inp), rules)
    reasons, meeting = [], date.fromisoformat(inp["date"])
    if not out.actions:
        reasons.append("no action items found")
    for a in out.actions:
        if a.owner not in inp["attendees"]:
            reasons.append(f"{a.owner} owns '{a.task}' but was not in the meeting")
        try:
            if date.fromisoformat(a.due) < meeting:
                reasons.append(f"'{a.task}' is due {a.due}, before the meeting")
        except ValueError:
            reasons.append(f"'{a.task}' has no real due date ('{a.due}')")
        if a.evidence.strip() not in inp["transcript"]:
            reasons.append(f"'{a.task}' is not in the transcript word for word")
    tier = "GATE" if reasons else "AUTO"
    return out.model_dump(), meta, tier, reasons or ["every task has an attendee owner and a due date"]


# ---------- station 4: number loom ----------

def _find(rx, text, default=""):
    m = re.search(rx, text, re.M)
    return m.group(1).strip() if m else default


def numbers(inp, seen_invoices):
    raw = inp["raw"]

    def rules():
        lines = [InvoiceLine(desc=d.strip(), qty=float(q), unit=float(u), amount=float(a))
                 for d, q, u, a in re.findall(r"^(.+?) (\d+(?:\.\d+)?) x (\d+\.\d{2}) = (\d+\.\d{2})$", raw, re.M)]
        return InvoiceOut(invoice_no=_find(r"#(\S+)", raw), vendor=_find(r"^Vendor: (.+)$", raw), date=_find(r"^Date: (\S+)", raw),
                          lines=lines, total=float(_find(r"^TOTAL (\d+\.\d{2})", raw, "0")))

    out, meta = ai(InvoiceOut, "Read this invoice or receipt into fields. Copy numbers exactly; do not fix arithmetic.",
                   raw, rules)
    reasons = []
    for x in [out.total] + [v for ln in out.lines for v in (ln.unit, ln.amount)]:
        if f"{x:.2f}" not in raw:
            reasons.append(f"{x:.2f} is not in the document")
    for ln in out.lines:
        if abs(ln.qty * ln.unit - ln.amount) > 0.01:
            reasons.append(f"{ln.desc}: {ln.qty:g} x {ln.unit:.2f} is not {ln.amount:.2f}")
    if abs(sum(ln.amount for ln in out.lines) - out.total) > 0.01:
        reasons.append(f"lines add up to {sum(ln.amount for ln in out.lines):.2f} but TOTAL says {out.total:.2f}")
    if out.invoice_no in seen_invoices:
        reasons.append(f"duplicate of invoice #{out.invoice_no} already in {seen_invoices[out.invoice_no]}")
    hist = SEED["numbers"]["history"].get(out.vendor)
    if not hist:
        reasons.append(f"new vendor {out.vendor!r}: no history")
    elif out.total > 3 * median(hist):
        reasons.append(f"{out.total:.2f} is over 3x the usual {median(hist):.2f} for {out.vendor}")
    tier = "GATE" if reasons else "AUTO"
    return out.model_dump(), meta, tier, [f"CHECK THIS: {r}" for r in reasons] or ["adds up, known vendor, usual amount"]


# ---------- station 5: code forge ----------

TEST_RX = re.compile(r"\.test\.|_test\.|(^|/)tests?/")
SENSITIVE_RX = re.compile(r"(^|/)\.env|secret|credential|\.tf$|(^|/)infra/", re.I)


def forge(inp):
    patch = inp["patch"]
    out, meta = ai(ForgeOut, "Summarise this proposed code change for a reviewer in one sentence and rate its risk.",
                   json.dumps({"request": inp["request"], "patch": patch}),
                   lambda: ForgeOut(summary=patch["summary"], risk="HIGH" if any(SENSITIVE_RX.search(f) for f in patch["files"]) else "LOW"))
    sensitive = [f for f in patch["files"] if SENSITIVE_RX.search(f)]
    if sensitive:
        return out.model_dump(), meta, "ESCALATE", [f"touches secrets or infrastructure ({', '.join(sensitive)}): a person must own this"]
    if not any(TEST_RX.search(f) for f in patch["files"]):
        return out.model_dump(), meta, "GATE", ["no tests in the change: add tests, or a person accepts it without"]
    return out.model_dump(), meta, "AUTO", ["comes with tests: sent to the Test Gate"]


# ---------- station 6: test gate (no model: CI is the evidence) ----------

def testgate(inp):
    ci = inp["ci"]
    if ci["failed"]:
        return {"ci": ci}, {"model": "none (CI result)"}, "ESCALATE", \
            [f"{ci['failed']} test(s) failing: blocked, back to the author"] + [f"failing: {t}" for t in ci["failing"]]
    return {"ci": ci}, {"model": "none (CI result)"}, "GATE", [f"all {ci['passed']} tests pass: needs a human review before it ships"]


STEPS = {"inbox": inbox, "drafting": drafting, "minutes": minutes, "forge": forge, "testgate": testgate}


# ---------- the line ----------

class OfficeLine:
    def __init__(self, nw):
        self.store, self.audit = nw.store, nw.audit

    def seed_list(self):
        return {"inbox": [{"id": m["id"], "label": m["subject"]} for m in SEED["inbox"]],
                "minutes": [{"id": m["id"], "label": m["title"]} for m in SEED["minutes"]],
                "numbers": [{"id": m["id"], "label": m["raw"].splitlines()[0] + " · " + _find(r"^Vendor: (.+)$", m["raw"])}
                            for m in SEED["numbers"]["items"]],
                "forge": [{"id": m["id"], "label": m["request"]} for m in SEED["forge"]]}

    def trigger(self, station, seed_id):
        pool = SEED["numbers"]["items"] if station == "numbers" else SEED.get(station) if station in ("inbox", "minutes", "forge") else None
        inp = next((x for x in pool or [] if x["id"] == seed_id), None)
        if inp is None:
            raise KeyError(f"{station}/{seed_id}")
        return self.run(station, inp, source=seed_id)

    def items(self):
        return sorted(self.store.list("line"), key=lambda i: i["created"], reverse=True)

    def report(self):
        """Station 4's weekly report: every invoice released by the gate or a person."""
        rows = [{"item": i["id"], "invoice_no": i["ai"]["invoice_no"], "vendor": i["ai"]["vendor"], "total": i["ai"]["total"]}
                for i in self.store.list("line") if i["station"] == "numbers" and i["state"] == "DONE"]
        return {"rows": rows, "total": round(sum(r["total"] for r in rows), 2)}

    def run(self, station, inp, source):
        t0 = time.time()
        if station == "numbers":
            seen = {i["ai"]["invoice_no"]: i["id"] for i in self.store.list("line") if i["station"] == "numbers" and i["state"] == "DONE"}
            ai_out, meta, tier, reasons = numbers(inp, seen)
        else:
            ai_out, meta, tier, reasons = STEPS[station](inp)
        meta["latency_ms"] = (time.time() - t0) * 1000
        with self.store.locked():
            item = {"id": f"OL-{self.store.count('line') + 1:04d}", "station": station, "source": source, "input": inp,
                    "ai": ai_out, "meta": meta, "gate": {"tier": tier, "reasons": reasons},
                    "state": {"AUTO": "AUTO", "GATE": "GATE", "ESCALATE": "HUMAN"}[tier], "outcome": None, "created": t0}
            self.store.set("line", item["id"], item)
            self.audit.append("line_decision", item["id"], {"station": station, "source": source, "gate": item["gate"],
                                                            "ai": ai_out, "model": meta["model"]})
        if tier == "AUTO":
            return self._release(item["id"], "gate:AUTO")
        return item

    def decide(self, item_id, choice, note=None, channel="button"):
        actor = f"human:{channel}"
        with self.store.locked():
            item = self.store.get("line", item_id)
            if not item:
                raise KeyError(item_id)
            if choice == "hold":
                if item["state"] not in ("GATE", "HELD"):
                    raise NotReleased(f"state {item['state']} cannot be held")
                item["state"] = "HELD"
                self.audit.append("line_held", item_id, {"note": note}, actor=actor)
            elif choice == "escalate":
                if item["state"] == "DONE":
                    raise NotReleased("already released")
                item["state"] = "HUMAN"
                self.audit.append("line_escalated", item_id, {"note": note}, actor=actor)
            elif choice != "approve":
                raise ValueError(choice)
            self.store.set("line", item_id, item)
        return self._release(item_id, actor) if choice == "approve" else item

    def _release(self, item_id, actor):
        """The only place a station's output takes effect. Re-checks state under the lock so nothing runs twice."""
        with self.store.locked():
            item = self.store.get("line", item_id)
            allowed = ("AUTO",) if actor == "gate:AUTO" else ("GATE", "HELD")
            if item["state"] not in allowed:
                raise NotReleased(f"state {item['state']} cannot be released by {actor}")
            st, ai_out, inp = item["station"], item["ai"], item["input"]
            if st == "testgate" and inp["ci"]["failed"]:
                raise NotReleased("tests are failing: nothing ships")
            downstream = None
            if st == "inbox":
                downstream = "drafting" if ai_out["label"] == "REPLY" else None
                outcome = {"routed_to": "Drafting Press"} if downstream else {"filed" if ai_out["label"] == "FYI" else "archived": True}
            elif st == "drafting":
                outcome = {"sent_to": inp["from"], "reply": ai_out["reply"]}
            elif st == "minutes":
                outcome = {"assigned": [{"owner": a["owner"], "task": a["task"], "due": a["due"]} for a in ai_out["actions"]]}
            elif st == "numbers":
                outcome = {"added_to_weekly_report": ai_out["total"]}
            elif st == "forge":
                downstream, outcome = "testgate", {"sent_to": "Test Gate"}
            else:
                outcome = {"shipped": True}
            item.update(state="DONE", outcome={**outcome, "by": actor})
            self.store.set("line", item_id, item)
            self.audit.append("line_action", item_id, {"station": st, "outcome": outcome}, actor=actor)
        if downstream:  # outside the lock: the next station may call the model
            nxt = self.run(downstream, inp, source=item_id)
            item["outcome"]["next_item"] = nxt["id"]
            self.store.set("line", item_id, item)
        return item
