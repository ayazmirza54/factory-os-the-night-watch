"""Stations 1-8 wired together. Each station stamps incident['timeline']."""
import itertools
import time

from . import collector, executor, gate, intake, prefilter, triage
from .store import Audit, make_store
from .simulator import Simulator

STATE = {"AUTO": "AUTO", "GATE": "GATE", "ESCALATE": "HUMAN", "HELD": "HELD"}


class NightWatch:
    def __init__(self, store=None):
        self.store = store or make_store()
        self.audit = Audit(self.store)
        self.sim = Simulator()
        self._ids = itertools.count(len(self.store.list("incidents")) + 1)

    def stamp(self, inc, key):
        inc["timeline"][key] = time.time()

    def save(self, inc):
        self.store.set("incidents", inc["id"], inc)

    def handle_alert(self, payload: dict) -> dict:
        t_alert = time.time()
        alert = intake.normalize(payload)
        inc = {"id": f"NW-{next(self._ids):04d}", "alert": alert, "job": alert["job"], "seed_ref": alert["log_ref"],
               "timeline": {"alert_received": t_alert}, "state": "TRIAGING", "executed": None, "stations": {}}
        pack = collector.build(alert, self.sim)
        inc["host"] = pack["host"]
        self.stamp(inc, "context_ready")
        inc["stations"]["prefilter"] = prefilter.run(pack)
        self.stamp(inc, "prefilter_done")
        decision, tmeta = triage.run(inc["id"], pack)
        inc["stations"]["triage"] = tmeta
        self.stamp(inc, "triage_done")
        if decision is None:
            inc["decision"] = None
            inc["gate"] = {"tier": "ESCALATE", "confidence": 0.0, "raw_score": 0.0, "reasons": ["triage output invalid twice"]}
        else:
            inc["decision"] = decision.model_dump()
            inc["gate"] = gate.decide(decision, collector.context_lines(pack)).model_dump()
        inc["state"] = STATE[inc["gate"]["tier"]]
        self.stamp(inc, "gate_decided")
        self.audit.append("decision", inc["id"], {"decision": inc["decision"], "gate": inc["gate"], "triage": tmeta})

        if inc["gate"]["tier"] == "AUTO":
            self._execute(inc, "gate:AUTO")
        elif inc["gate"]["tier"] == "GATE":
            # shortcut: push is recorded, not sent; Web Push lands with the voice gate (milestone 4)
            self.stamp(inc, "push_sent")
        else:
            inc["routed_to"] = self.sim.jobs[inc["job"]]["owner"]
            self.audit.append("escalated", inc["id"], {"to": inc["routed_to"], "reasons": inc["gate"]["reasons"]})
        self.save(inc)
        return inc

    def _execute(self, inc, released_by, transcript=None):
        result = executor.execute(inc, self.sim, released_by)
        inc["executed"] = {"by": released_by, "result": result}
        inc["state"] = "DONE"
        self.stamp(inc, "action_executed")
        self.audit.append("action", inc["id"], {"action": inc["decision"]["proposed_action"], "result": result, "transcript": transcript},
                          actor=released_by)

    def human_decision(self, incident_id: str, choice: str, channel: str = "button", until: str | None = None,
                       note: str | None = None, transcript: str | None = None, action: str | None = None) -> dict:
        """Approve / hold / escalate from the on-screen buttons (or, later, the voice gate)."""
        inc = self.store.get("incidents", incident_id)
        if not inc:
            raise KeyError(incident_id)
        actor = f"human:{channel}"
        if choice == "approve":
            pending = inc["decision"]["proposed_action"] if inc.get("decision") else None
            if action and action != pending:
                raise executor.NotReleased(f"approved {action} but pending action is {pending}")
            if channel == "voice" and not gate.confirm_phrase_ok(transcript or "", pending):
                raise executor.NotReleased("no allowlisted confirm phrase in latest transcript")
            self._execute(inc, actor, transcript)  # audited only if it actually runs
        elif choice == "hold":
            inc["state"], inc["held_until"] = "HELD", until
            self.audit.append("held", incident_id, {"until": until, "transcript": transcript}, actor=actor)
        elif choice == "escalate":
            inc["state"], inc["routed_to"] = "HUMAN", self.sim.jobs[inc["job"]]["owner"]
            self.audit.append("escalated", incident_id, {"note": note, "transcript": transcript}, actor=actor)
        else:
            raise ValueError(choice)
        self.save(inc)
        return inc
