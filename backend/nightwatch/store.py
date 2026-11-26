"""Firestore when GOOGLE_CLOUD_PROJECT or FIRESTORE_EMULATOR_HOST is set, else in-memory (tests, offline eval)."""
import hashlib
import json
import os
import threading
import time


class MemoryStore:
    def __init__(self):
        self.cols = {}

    def set(self, col, doc_id, doc):
        self.cols.setdefault(col, {})[doc_id] = doc

    def get(self, col, doc_id):
        return self.cols.get(col, {}).get(doc_id)

    def list(self, col):
        return list(self.cols.get(col, {}).values())


class FirestoreStore:
    def __init__(self):
        from google.cloud import firestore
        self.db = firestore.Client(project=os.getenv("GOOGLE_CLOUD_PROJECT") or "nightwatch-local")

    def set(self, col, doc_id, doc):
        self.db.collection(col).document(doc_id).set(doc)

    def get(self, col, doc_id):
        snap = self.db.collection(col).document(doc_id).get()
        return snap.to_dict() if snap.exists else None

    def list(self, col):
        return [d.to_dict() for d in self.db.collection(col).stream()]


class Audit:
    """Append-only log; each entry's hash covers the previous hash, so any edit breaks the chain."""

    def __init__(self, store):
        self.store = store
        self.lock = threading.Lock()  # shortcut: in-process lock, one Cloud Run instance (max-instances=1); use a Firestore transaction for more
        entries = sorted(store.list("audit"), key=lambda e: e["seq"])
        self.seq = entries[-1]["seq"] if entries else 0
        self.prev = entries[-1]["hash"] if entries else "0" * 64

    def append(self, kind, incident_id, payload, actor="system"):
        with self.lock:
            self.seq += 1
            body = {"seq": self.seq, "ts": time.time(), "kind": kind, "incident_id": incident_id,
                    "actor": actor, "payload": payload, "prev_hash": self.prev}
            body["hash"] = hashlib.sha256(json.dumps(body, sort_keys=True, default=str).encode()).hexdigest()
            self.store.set("audit", f"{self.seq:08d}", body)
            self.prev = body["hash"]
            return body


def verify_chain(entries):
    prev = "0" * 64
    for e in sorted(entries, key=lambda e: e["seq"]):
        body = {k: v for k, v in e.items() if k != "hash"}
        if e["prev_hash"] != prev or hashlib.sha256(json.dumps(body, sort_keys=True, default=str).encode()).hexdigest() != e["hash"]:
            return False
        prev = e["hash"]
    return True


def make_store():
    if os.getenv("FIRESTORE_EMULATOR_HOST") or os.getenv("GOOGLE_CLOUD_PROJECT"):
        return FirestoreStore()
    return MemoryStore()
