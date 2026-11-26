"""Station 1: map generic / CloudWatch-alarm / Datadog-monitor payloads to one internal alert shape."""
from datetime import datetime, timezone


class BadPayload(ValueError):
    pass


def _tags(tags):
    return dict(t.split(":", 1) for t in tags if ":" in t)


def normalize(p: dict) -> dict:
    if "AlarmName" in p:  # CloudWatch alarm (SNS message body)
        dims = {d.get("name") or d.get("Name"): d.get("value") or d.get("Value")
                for d in p.get("Trigger", {}).get("Dimensions", [])}
        out = dict(source="cloudwatch", job=dims.get("JobName"), step=dims.get("Step"), host=dims.get("Host"),
                   failed_at=p.get("StateChangeTime"), log_ref=dims.get("LogRef"), detail=p.get("NewStateReason", ""))
    elif "alert_type" in p or ("title" in p and "tags" in p):  # Datadog monitor webhook
        t = _tags(p.get("tags", []))
        out = dict(source="datadog", job=t.get("job"), step=t.get("step"), host=t.get("host"),
                   failed_at=p.get("date") or p.get("last_updated"), log_ref=t.get("log_ref"), detail=p.get("title", ""))
    else:
        out = dict(source="generic", job=p.get("job"), step=p.get("step"), host=p.get("host"),
                   failed_at=p.get("failed_at"), log_ref=p.get("log_ref"), detail=p.get("detail", ""))
    if not out["job"] or not out["log_ref"]:
        raise BadPayload("payload needs a job name and a log_ref")
    if isinstance(out["failed_at"], (int, float)):  # Datadog sends epoch seconds
        out["failed_at"] = datetime.fromtimestamp(out["failed_at"], timezone.utc).isoformat()
    return out
