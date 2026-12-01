"""Stations 1-8 wired together. Each station stamps incident['timeline'].

Stateless between requests: simulator state, incidents and audit live in the store, and every mutation runs
inside store.locked() so parallel serverless instances can't fork the hash chain or the simulated world.
The slow model calls (prefilter, triage) run outside the lock.
"""
import time
from contextlib import contextmanager

from . import collector, executor, gate, intake, prefilter, push, triage
from .simulator import Simulator
from .store import Audit, make_store

STUCK_AFTER_S = 90  # longer than Vercel's 60 s maxDuration: a TRIAGING incident this old was killed mid-triage
def owner_of(inc, sim):
    """Simulated jobs have owners; real incidents reported in FactoryChat go to the on-call engineer."""
    return sim.jobs.get(inc["job"], {}).get("owner") or "on-call engineer"


STATE = {"AUTO": "AUTO", "GATE": "GATE", "ESCALATE": "HUMAN", "HELD": "HELD"}


class NightWatch:
    def __init__(self, store=None):
        self.store = store or make_store()
        self.audit = Audit(self.store)

    @contextmanager
    def world(self):
        """Locked read-modify-write of the simulated world."""
        with self.store.locked():
            sim = Simulator.from_state(self.store.get("sim", "state"))
            yield sim
            self.store.set("sim", "state", sim.to_state())

    @property
    def sim(self):
        """Read-only snapshot of the simulated world."""
        return Simulator.from_state(self.store.get("sim", "state"))

    def save(self, inc):
        self.store.set("incidents", inc["id"], inc)

    def handle_alert(self, payload: dict) -> dict:
        t_alert = time.time()
        alert = intake.normalize(payload)
        with self.world() as sim:
            inc = {"id": f"NW-{self.store.count('incidents') + 1:04d}", "alert": alert, "job": alert["job"],
                   "seed_ref": alert["log_ref"], "timeline": {"alert_received": t_alert}, "state": "TRIAGING",
                   "executed": None, "stations": {}}
            pack = collector.build(alert, sim)
            inc["host"] = pack["host"]
            inc["timeline"]["context_ready"] = time.time()
            self.save(inc)  # reserves the id

        inc["stations"]["prefilter"] = prefilter.run(pack)
        inc["timeline"]["prefilter_done"] = time.time()
        decision, tmeta = triage.run(inc["id"], pack)
        inc["stations"]["triage"] = tmeta
        inc["timeline"]["triage_done"] = time.time()
        if decision is None:
            inc["decision"] = None
            inc["gate"] = {"tier": "ESCALATE", "confidence": 0.0, "raw_score": 0.0, "reasons": ["triage output invalid twice"]}
        else:
            inc["decision"] = decision.model_dump()
            inc["gate"] = gate.decide(decision, collector.context_lines(pack)).model_dump()
        inc["state"] = STATE[inc["gate"]["tier"]]
        inc["timeline"]["gate_decided"] = time.time()

        with self.world() as sim:
            self.audit.append("decision", inc["id"], {"decision": inc["decision"], "gate": inc["gate"], "triage": tmeta})
            if inc["gate"]["tier"] == "AUTO":
                self._execute(inc, sim, "gate:AUTO")
            elif inc["gate"]["tier"] == "ESCALATE":
                inc["routed_to"] = owner_of(inc, sim)
                self.audit.append("escalated", inc["id"], {"to": inc["routed_to"], "reasons": inc["gate"]["reasons"]})
            self.save(inc)

        if inc["gate"]["tier"] == "GATE":  # outside the lock: network call to push services
            inc["push"] = push.notify_gate(self.store, inc)
            if inc["push"].get("sent"):  # only real deliveries count toward alert -> push latency
                inc["timeline"]["push_sent"] = time.time()
            self.save(inc)
        return inc

    def _execute(self, inc, sim, released_by, transcript=None):
        result = executor.execute(inc, sim, released_by)
        inc["executed"] = {"by": released_by, "result": result}
        inc["state"] = "DONE"
        inc["timeline"]["action_executed"] = time.time()
        self.audit.append("action", inc["id"], {"action": inc["decision"]["proposed_action"], "result": result,
                                                "transcript": transcript}, actor=released_by)

    def human_decision(self, incident_id: str, choice: str, channel: str = "button", until: str | None = None,
                       note: str | None = None, transcript: str | None = None, action: str | None = None) -> dict:
        """Approve / hold / escalate from the on-screen buttons or the voice gate. Same rules for both."""
        with self.world() as sim:
            inc = self.store.get("incidents", incident_id)
            if not inc:
                raise KeyError(incident_id)
            actor = f"human:{channel}"
            if choice == "approve":
                pending = inc["decision"]["proposed_action"] if inc.get("decision") else None
                if action and action != pending:
                    raise executor.NotReleased(f"approved {action} but pending action is {pending}")
                if channel == "voice" and not gate.confirm_phrase_ok(transcript or "", pending):
                    self.audit.append("approval_refused", incident_id, {"action": pending, "transcript": transcript,
                                                                        "reason": "no confirm phrase"}, actor=actor)
                    raise executor.NotReleased("no allowlisted confirm phrase in latest transcript")
                if inc.get("source") == "chat":
                    # a real incident: nothing here can act on the user's systems, so approving means
                    # "a person applied the fix"; the simulator's executor is never called
                    if inc["state"] == "DONE":
                        raise executor.NotReleased("already marked fixed")
                    inc["state"], inc["executed"] = "DONE", {"by": actor, "result": {"marked_fixed": True, "note": note}}
                    inc["timeline"]["action_executed"] = time.time()
                    self.audit.append("marked_fixed", incident_id, {"note": note, "transcript": transcript}, actor=actor)
                else:
                    self._execute(inc, sim, actor, transcript)  # audited only if it actually runs
            elif choice == "hold":
                if inc["state"] not in ("GATE", "HELD"):
                    raise executor.NotReleased(f"incident state {inc['state']} cannot be held")
                inc["state"], inc["held_until"] = "HELD", until
                self.audit.append("held", incident_id, {"until": until, "transcript": transcript}, actor=actor)
            elif choice == "escalate":
                if inc["state"] == "DONE":
                    raise executor.NotReleased("already executed")
                inc["state"], inc["routed_to"] = "HUMAN", owner_of(inc, sim)
                self.audit.append("escalated", incident_id, {"note": note, "transcript": transcript}, actor=actor)
            else:
                raise ValueError(choice)
            self.save(inc)
            return inc

    def recover_stuck(self, now=None):
        """Escalate incidents whose triage never finished (function timeout or crash), so no alert is lost."""
        now = now or time.time()
        for inc in self.store.list("incidents"):
            if inc["state"] != "TRIAGING" or now - inc["timeline"]["alert_received"] < STUCK_AFTER_S:
                continue
            with self.store.locked():
                inc = self.store.get("incidents", inc["id"])
                if inc["state"] != "TRIAGING":  # another instance got there first
                    continue
                reason = "triage did not finish (function timed out or crashed)"
                inc.update(decision=None, state="HUMAN", routed_to=owner_of(inc, self.sim),
                           gate={"tier": "ESCALATE", "confidence": 0.0, "raw_score": 0.0, "reasons": [reason]})
                self.audit.append("escalated", inc["id"], {"to": inc["routed_to"], "reasons": [reason]})
                self.save(inc)

    def reset(self):
        self.store.clear()
