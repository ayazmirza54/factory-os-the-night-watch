"use client";
import { useCallback, useEffect, useState } from "react";

const POLL_MS = 1500;
// Card colour follows the gate tier; HELD overrides to teal.
const COLOR = { AUTO: "var(--green)", GATE: "var(--yellow)", HELD: "var(--teal)", ESCALATE: "var(--red)" };
const NAME = { AUTO: "GREEN", GATE: "YELLOW", HELD: "TEAL", ESCALATE: "RED" };
const STATE_LABEL = { AUTO: "AUTO", GATE: "GATE", HELD: "HELD", HUMAN: "HUMAN", DONE: "DONE" };
// The three scenarios from the demo script, then everything else in the picker.
const DEMO = [
  { ref: "INC-011", text: "DB_TIMEOUT on CDR_DAILY_LOAD at 03:07" },
  { ref: "INC-021", text: "CODE_OR_CONFIG_BUG" },
  { ref: "INC-002", text: "LATE_UPSTREAM_FILE" },
];

async function api(path, opts) {
  const r = await fetch(`/api${path}`, { cache: "no-store", ...opts });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
  return r.json();
}

const tierOf = (inc) => (inc.state === "HELD" ? "HELD" : inc.gate?.tier || "ESCALATE");
const fmtTime = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function LatencyBadge({ live }) {
  const p50 = live?.triage_p50_ms;
  return (
    <span className="mono inline-flex items-center gap-2 rounded-full border border-[var(--line)] px-3 py-1 text-xs">
      <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--green)]" aria-hidden />
      LIVE · triage p50 {p50 == null ? "–" : p50 >= 1000 ? `${(p50 / 1000).toFixed(1)} s` : `${p50.toFixed(0)} ms`}
      <span className="text-[var(--mute)]">({live?.triage_model ?? "…"}, n={live?.n ?? 0})</span>
    </span>
  );
}

function Card({ inc, onDecide, busy }) {
  const tier = tierOf(inc);
  const d = inc.decision;
  const tri = inc.stations?.triage;
  const canDecide = inc.state === "GATE" || inc.state === "HELD";
  return (
    <article className="min-w-0 break-words rounded-lg border border-[var(--line)] bg-[var(--panel)] p-4" style={{ borderLeft: `6px solid ${COLOR[tier]}` }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="mono text-base font-semibold">{inc.job}</h3>
        <div className="mono flex items-center gap-2 text-xs">
          <span style={{ color: COLOR[tier] }}>{NAME[tier]}</span>
          <span className="rounded px-2 py-0.5 font-semibold text-black" style={{ background: COLOR[tier] }}>
            {STATE_LABEL[inc.state] ?? inc.state}
          </span>
        </div>
      </div>
      <p className="mono mt-1 text-sm">
        {d?.failure_class ?? "TRIAGE INVALID"} · P={inc.gate.confidence.toFixed(2)}
        {d && d.proposed_action !== "NONE" && <span className="text-[var(--mute)]"> · {d.proposed_action}</span>}
      </p>
      {d && (
        <>
          <p className="mt-2 text-sm">{d.summary_en}</p>
          <p className="mt-1 text-sm text-[var(--mute)]" lang="hi">{d.summary_hi}</p>
        </>
      )}
      <ul className="mt-2 list-disc pl-5 text-xs text-[var(--mute)]">
        {inc.gate.reasons.map((r) => <li key={r}>{r}</li>)}
      </ul>
      {inc.executed && (
        <p className="mono mt-2 break-all text-xs" style={{ color: "var(--green)" }}>
          ✓ executed by {inc.executed.by}: {JSON.stringify(inc.executed.result)}
        </p>
      )}
      {inc.routed_to && <p className="mono mt-2 text-xs" style={{ color: "var(--red)" }}>→ escalated to {inc.routed_to}</p>}
      <p className="mono mt-2 text-xs text-[var(--mute)]">
        {inc.id} · {fmtTime(inc.timeline.alert_received)} · triage {tri ? `${tri.latency_ms.toFixed(0)} ms` : "–"} · {tri?.model}
      </p>
      {canDecide && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button disabled={busy} onClick={() => onDecide(inc.id, { choice: "approve", action: d.proposed_action })}
            className="rounded bg-[var(--green)] px-3 py-1.5 text-sm font-semibold text-black disabled:opacity-50">Approve</button>
          <button disabled={busy} onClick={() => onDecide(inc.id, { choice: "hold", until: "09:00" })}
            className="rounded bg-[var(--teal)] px-3 py-1.5 text-sm font-semibold text-black disabled:opacity-50">Hold till 09:00</button>
          <button disabled={busy} onClick={() => onDecide(inc.id, { choice: "escalate", note: "escalated from Control Room" })}
            className="rounded bg-[var(--red)] px-3 py-1.5 text-sm font-semibold text-black disabled:opacity-50">Escalate</button>
        </div>
      )}
    </article>
  );
}

function AuditTimeline({ audit }) {
  const entries = [...(audit?.entries ?? [])].reverse().slice(0, 40);
  return (
    <section aria-label="Audit timeline">
      <h2 className="mb-2 flex items-center justify-between text-sm font-semibold">
        Audit timeline
        <span className="mono text-xs" style={{ color: audit?.chain_valid === false ? "var(--red)" : "var(--green)" }}>
          {audit ? (audit.chain_valid ? "hash chain ✓" : "hash chain BROKEN") : ""}
        </span>
      </h2>
      {entries.length === 0 && <p className="text-xs text-[var(--mute)]">No entries yet.</p>}
      <ol className="space-y-2">
        {entries.map((e) => (
          <li key={e.seq} className="mono border-l-2 border-[var(--line)] pl-3 text-xs">
            <div>
              <span className="text-[var(--mute)]">{fmtTime(e.ts)}</span> #{e.seq} <b>{e.kind}</b> {e.incident_id}
            </div>
            <div className="text-[var(--mute)]">
              {e.actor} · {e.payload?.action ?? e.payload?.gate?.tier ?? e.payload?.until ?? e.payload?.to ?? ""} · {e.hash.slice(0, 10)}…
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function ControlRoom() {
  const [incidents, setIncidents] = useState([]);
  const [audit, setAudit] = useState(null);
  const [live, setLive] = useState(null);
  const [seed, setSeed] = useState([]);
  const [pick, setPick] = useState("INC-011");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const [i, a, l] = await Promise.all([api("/incidents"), api("/audit"), api("/metrics/live")]);
      setIncidents(i); setAudit(a); setLive(l); setError(null);
    } catch (e) {
      setError(`Backend unreachable: ${e.message}`);
    }
  }, []);

  useEffect(() => {
    api("/seed").then(setSeed).catch(() => {});
    refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  const run = async (fn) => {
    setBusy(true);
    try { await fn(); setError(null); } catch (e) { setError(e.message); }
    setBusy(false);
    refresh();
  };
  const trigger = (ref) => run(() => api(`/demo/trigger/${ref}`, { method: "POST" }));
  const decide = (id, body) => run(() => api(`/incidents/${id}/decision`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));

  const counts = incidents.reduce((c, i) => ({ ...c, [tierOf(i)]: (c[tierOf(i)] ?? 0) + 1 }), {});

  return (
    <main className="mx-auto max-w-7xl px-4 py-4">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
        <h1 className="mono text-lg font-bold tracking-widest">THE OFFICE LINE · 09:00</h1>
        <LatencyBadge live={live} />
      </header>

      <section aria-label="Demo controls" className="mt-4 flex flex-wrap items-center gap-2">
        {DEMO.map((d) => (
          <button key={d.ref} disabled={busy} onClick={() => trigger(d.ref)}
            className="rounded border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-sm hover:border-[var(--mute)] disabled:opacity-50">
            Trigger {d.text}
          </button>
        ))}
        <label className="sr-only" htmlFor="pick">Any seeded incident</label>
        <select id="pick" value={pick} onChange={(e) => setPick(e.target.value)}
          className="mono max-w-full rounded border border-[var(--line)] bg-[var(--panel)] px-2 py-1.5 text-sm">
          {seed.map((s) => (
            <option key={s.incident_id} value={s.incident_id}>
              {s.incident_id} {s.job} {s.label}{s.hard ? " (hard)" : ""}
            </option>
          ))}
        </select>
        <button disabled={busy} onClick={() => trigger(pick)}
          className="rounded border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-sm disabled:opacity-50">Trigger</button>
        <button disabled={busy} onClick={() => run(() => api("/demo/reset", { method: "POST" }))}
          className="ml-auto rounded px-3 py-1.5 text-sm text-[var(--mute)] hover:text-[var(--ink)] disabled:opacity-50">Reset demo</button>
      </section>

      {error && <p role="alert" className="mt-3 rounded border border-[var(--red)] px-3 py-2 text-sm">{error}</p>}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-label="Queue" className="min-w-0">
          <h2 className="mb-2 flex flex-wrap gap-3 text-sm font-semibold">
            Queue
            {["ESCALATE", "GATE", "HELD", "AUTO"].map((t) => (
              <span key={t} className="mono text-xs" style={{ color: COLOR[t] }}>{NAME[t]} {counts[t] ?? 0}</span>
            ))}
          </h2>
          {incidents.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[var(--line)] p-8 text-center text-sm text-[var(--mute)]">
              Quiet night. No incidents yet. Trigger one above.
            </p>
          ) : (
            <div className="space-y-3">
              {incidents.map((i) => <Card key={i.id} inc={i} onDecide={decide} busy={busy} />)}
            </div>
          )}
        </section>
        <aside className="min-w-0 break-words rounded-lg border border-[var(--line)] bg-[var(--panel)] p-4">
          <AuditTimeline audit={audit} />
        </aside>
      </div>
      <footer className="mt-6 text-xs text-[var(--mute)]">All jobs, hosts and logs are synthetic.</footer>
    </main>
  );
}
