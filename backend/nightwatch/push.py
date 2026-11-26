"""Web Push to the on-call engineer's PWA. Keys from env: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (base64url)."""
import hashlib
import json
import os


def public_key():
    return os.getenv("VAPID_PUBLIC_KEY")


def subscribe(store, sub: dict):
    if not isinstance(sub, dict) or not str(sub.get("endpoint", "")).startswith("https://") or "keys" not in sub:
        raise ValueError("invalid push subscription")
    store.set("push", hashlib.sha256(sub["endpoint"].encode()).hexdigest()[:32], sub)


def notify_gate(store, inc) -> dict:
    """Returns a summary for the incident record. Never raises: a failed push must not block the gate."""
    priv = os.getenv("VAPID_PRIVATE_KEY")
    subs = store.list("push")
    if not priv or not subs:
        return {"sent": 0, "skipped": "no VAPID key" if not priv else "no subscribers"}
    from pywebpush import WebPushException, webpush
    d = inc.get("decision") or {}
    payload = json.dumps({
        "title": f"GATE · {inc['job']}",
        "body": f"{d.get('failure_class', '')} · P={inc['gate']['confidence']:.2f} · {d.get('proposed_action', '')}",
        "url": f"/gate/{inc['id']}",
        "tag": inc["id"],
    })
    sent, errors = 0, []
    for sub in subs:
        try:
            webpush(sub, payload, vapid_private_key=priv, vapid_claims={"sub": "mailto:nightwatch@example.invalid"}, ttl=600)
            sent += 1
        except WebPushException as e:
            errors.append(str(e)[:120])
            if e.response is not None and e.response.status_code in (404, 410):  # subscription gone
                store.set("push", hashlib.sha256(sub["endpoint"].encode()).hexdigest()[:32], {**sub, "dead": True})
    return {"sent": sent, "errors": errors}
