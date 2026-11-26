"""Station 7: runs ONE allowlisted action. Refuses unless the gate or a human released exactly the pending action."""
from . import config


class NotReleased(Exception):
    pass


def execute(incident: dict, sim, released_by: str) -> dict:
    d, g = incident.get("decision"), incident.get("gate")
    if not d or not g:
        raise NotReleased("no decision")
    action = d["proposed_action"]
    if action not in config.GATE["allowlist"]:
        raise NotReleased(f"{action} not allowlisted")
    if released_by == "gate:AUTO" and g["tier"] != "AUTO":
        raise NotReleased("gate did not auto-release")
    if released_by.startswith("human:") and incident["state"] not in ("GATE", "HELD"):
        raise NotReleased(f"incident state {incident['state']} cannot be approved")
    if incident.get("executed"):
        raise NotReleased("already executed")
    p = d["action_params"]
    if action == "RERUN_FROM_CHECKPOINT":
        return sim.rerun_from_checkpoint(incident["job"], p.get("checkpoint") or "last")
    if action == "EXTEND_FILE_WAIT":
        return sim.extend_file_wait(incident["job"], p["extra_wait_minutes"])
    return sim.clear_temp_space(incident["host"])
