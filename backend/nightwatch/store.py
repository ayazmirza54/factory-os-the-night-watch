"""Document store + hash-chained audit.

Backends (first match wins):
  DATABASE_URL                                 -> Postgres (used on Vercel: functions are stateless)
  FIRESTORE_EMULATOR_HOST or GOOGLE_CLOUD_PROJECT -> Firestore (Cloud Run)
  otherwise                                    -> in-memory (tests, offline eval, local dev)

Every store offers `locked()`: a critical section across all instances (Postgres advisory lock) so the
audit hash chain, incident numbering and simulator state never fork.
"""
import hashlib
import json
import os
import threading
import time
from contextlib import contextmanager

GENESIS = "0" * 64


class MemoryStore:
    def __init__(self):
        self.cols = {}
        self._lock = threading.RLock()

    @contextmanager
    def locked(self):
        with self._lock:
            yield

    def set(self, col, doc_id, doc):
        with self._lock:
            self.cols.setdefault(col, {})[doc_id] = json.loads(json.dumps(doc, default=str))

    def get(self, col, doc_id):
        return self.cols.get(col, {}).get(doc_id)

    def list(self, col):
        return list(self.cols.get(col, {}).values())

    def count(self, col):
        return len(self.cols.get(col, {}))

    def last_audit(self):
        entries = self.list("audit")
        return max(entries, key=lambda e: e["seq"]) if entries else None

    def clear(self):
        with self._lock:
            self.cols = {}


class PostgresStore:
    SCHEMA = "CREATE TABLE IF NOT EXISTS nw_docs (col text NOT NULL, id text NOT NULL, doc jsonb NOT NULL, PRIMARY KEY (col, id))"

    def __init__(self, url):
        import psycopg
        self._psycopg = psycopg
        self.url = url
        self.conn = None
        self._lock = threading.RLock()  # one connection per warm instance; serialise threads on it
        self._q(self.SCHEMA)

    def _connect(self):
        if self.conn is None or self.conn.closed:
            self.conn = self._psycopg.connect(self.url, autocommit=True, connect_timeout=10)
        return self.conn

    def _q(self, sql, args=(), fetch=False, retry=True):
        with self._lock:
            try:
                cur = self._connect().execute(sql, args)
                return cur.fetchall() if fetch else None
            except self._psycopg.OperationalError:
                self.conn = None  # serverless DBs drop idle connections: reconnect once
                if not retry:
                    raise
                return self._q(sql, args, fetch, retry=False)

    @contextmanager
    def locked(self):
        with self._lock:
            conn = self._connect()
            with conn.transaction():
                conn.execute("SELECT pg_advisory_xact_lock(7106)")
                yield

    def set(self, col, doc_id, doc):
        self._q("INSERT INTO nw_docs (col, id, doc) VALUES (%s, %s, %s::jsonb) "
                "ON CONFLICT (col, id) DO UPDATE SET doc = EXCLUDED.doc", (col, doc_id, json.dumps(doc, default=str)))

    def get(self, col, doc_id):
        rows = self._q("SELECT doc FROM nw_docs WHERE col = %s AND id = %s", (col, doc_id), fetch=True)
        return rows[0][0] if rows else None

    def list(self, col):
        return [r[0] for r in self._q("SELECT doc FROM nw_docs WHERE col = %s", (col,), fetch=True)]

    def count(self, col):
        return self._q("SELECT count(*) FROM nw_docs WHERE col = %s", (col,), fetch=True)[0][0]

    def last_audit(self):
        rows = self._q("SELECT doc FROM nw_docs WHERE col = 'audit' ORDER BY (doc->>'seq')::int DESC LIMIT 1", fetch=True)
        return rows[0][0] if rows else None

    def clear(self):
        self._q("DELETE FROM nw_docs")


class FirestoreStore:
    def __init__(self):
        from google.cloud import firestore
        self.db = firestore.Client(project=os.getenv("GOOGLE_CLOUD_PROJECT") or "nightwatch-local")
        self._lock = threading.RLock()

    @contextmanager
    def locked(self):
        # shortcut: in-process lock only; run Cloud Run with max-instances=1, or move to a Firestore transaction
        with self._lock:
            yield

    def set(self, col, doc_id, doc):
        self.db.collection(col).document(doc_id).set(json.loads(json.dumps(doc, default=str)))

    def get(self, col, doc_id):
        snap = self.db.collection(col).document(doc_id).get()
        return snap.to_dict() if snap.exists else None

    def list(self, col):
        return [d.to_dict() for d in self.db.collection(col).stream()]

    def count(self, col):
        return len(self.list(col))

    def last_audit(self):
        from google.cloud import firestore
        docs = list(self.db.collection("audit").order_by("seq", direction=firestore.Query.DESCENDING).limit(1).stream())
        return docs[0].to_dict() if docs else None

    def clear(self):
        for col in ("incidents", "audit", "sim", "push", "voice"):
            for d in self.db.collection(col).stream():
                d.reference.delete()


def _hash(body):
    return hashlib.sha256(json.dumps(body, sort_keys=True, default=str).encode()).hexdigest()


class Audit:
    """Append-only log; each entry's hash covers the previous hash, so any edit breaks the chain."""

    def __init__(self, store):
        self.store = store

    def append(self, kind, incident_id, payload, actor="system"):
        with self.store.locked():
            last = self.store.last_audit()
            body = {"seq": (last["seq"] if last else 0) + 1, "ts": time.time(), "kind": kind, "incident_id": incident_id,
                    "actor": actor, "payload": json.loads(json.dumps(payload, default=str)),
                    "prev_hash": last["hash"] if last else GENESIS}
            body["hash"] = _hash(body)
            self.store.set("audit", f"{body['seq']:08d}", body)
            return body


def verify_chain(entries):
    prev = GENESIS
    for e in sorted(entries, key=lambda e: e["seq"]):
        if e["prev_hash"] != prev or _hash({k: v for k, v in e.items() if k != "hash"}) != e["hash"]:
            return False
        prev = e["hash"]
    return True


def make_store():
    if os.getenv("DATABASE_URL"):
        return PostgresStore(os.environ["DATABASE_URL"])
    if os.getenv("FIRESTORE_EMULATOR_HOST") or os.getenv("GOOGLE_CLOUD_PROJECT"):
        return FirestoreStore()
    return MemoryStore()
