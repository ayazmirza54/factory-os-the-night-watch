"""Mock scheduler over SYNTHETIC jobs. The three actions really change simulated state."""
import json

from .config import DATA


class Simulator:
    def __init__(self):
        jobs = json.loads((DATA / "jobs.json").read_text())
        self.jobs = {k: {**v, "status": "SUCCEEDED", "file_wait_extra_min": 0, "last_checkpoint": None}
                     for k, v in jobs.items() if not k.startswith("_")}
        self.disk = {f"sim-etl-0{i}": 55 for i in range(1, 5)}
        self.db = {d: {"in_use": 40, "max": 200} for d in ("sim-db-01", "sim-db-02")}
        self.arrivals = {}
        self.runs = {k: [] for k in self.jobs}

    FIELDS = ("jobs", "disk", "db", "arrivals", "runs")

    def to_state(self):
        return {f: getattr(self, f) for f in self.FIELDS}

    @classmethod
    def from_state(cls, state):
        sim = cls()
        for f in cls.FIELDS:
            if state and f in state:
                getattr(sim, f).update(state[f])
        return sim

    def load_incident(self, meta):
        """Put the simulated world into the state the incident describes."""
        c = meta["context"]
        self.disk.update(c["disk_usage_pct"])
        self.db.update(c["db_connections"])
        self.arrivals.update(c["upstream_arrivals"])
        self.runs[meta["job"]] = c["recent_runs"]
        self.jobs[meta["job"]]["status"] = "FAILED"

    # --- the three allowlisted actions ---
    def rerun_from_checkpoint(self, job, checkpoint):
        j = self.jobs[job]
        j.update(status="RUNNING", last_checkpoint=checkpoint)
        self.db[j["db"]]["in_use"] = min(self.db[j["db"]]["in_use"], 60)  # simulated: pool drained before rerun
        return {"job": job, "status": "RUNNING", "from_checkpoint": checkpoint}

    def extend_file_wait(self, job, minutes):
        j = self.jobs[job]
        j["file_wait_extra_min"] += minutes
        j["status"] = "WAITING_FOR_FILE"
        return {"job": job, "status": j["status"], "file_wait_extra_min": j["file_wait_extra_min"]}

    def clear_temp_space(self, host):
        before = self.disk[host]
        self.disk[host] = 35
        return {"host": host, "disk_pct_before": before, "disk_pct_after": 35}
