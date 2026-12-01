"use client";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowUpRight, Check, ChevronRight, Pause, Siren, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TIER, tierOf, clock } from "@/components/incident-card";
import { useLang } from "@/components/lang-toggle";
import { SiteHeader } from "@/components/site-header";
import { AutopilotHero } from "@/components/autopilot-hero";
import { api } from "@/lib/live";
import { cn } from "@/lib/utils";
import { obj, usePageTools } from "@/lib/webmcp";

const POLL_MS = 1500;
const money = (n) => Number(n).toFixed(2);

// Station 7 lives in the Night Watch pipeline; it joins the line here with its real phases.
const NIGHT = { key: "nightwatch", n: 7, name: "Night Watch",
  gate: "Only low-risk fixes with word-for-word log evidence run alone. Everything else waits for your voice or button approval." };
const OUT = { inbox: "Routed", drafting: "Sent", minutes: "Assigned", numbers: "Reported", forge: "To tests", testgate: "Shipped" };
const HANDOFF = { inbox: "replies", forge: "with tests" }; // real hand-offs: the belt after this station carries work on

// Full class strings so Tailwind keeps them.
const TONE = {
  green: { chip: "border-tier-green bg-tier-green/15 text-tier-green", text: "text-tier-green", dot: "bg-tier-green" },
  yellow: { chip: "border-tier-yellow bg-tier-yellow/15 text-tier-yellow", text: "text-tier-yellow", dot: "bg-tier-yellow" },
  teal: { chip: "border-tier-teal bg-tier-teal/15 text-tier-teal", text: "text-tier-teal", dot: "bg-tier-teal" },
  red: { chip: "border-tier-red bg-tier-red/15 text-tier-red", text: "text-tier-red", dot: "bg-tier-red" },
  muted: { chip: "border-foreground/40 bg-muted text-foreground", text: "text-muted-foreground", dot: "bg-muted-foreground" },
};

/* ---------- where is each work order? ---------- */

function lineTrack(it) {
  const steps = ["Input", it.station === "testgate" ? "CI" : "AI", "Gate", "Person", OUT[it.station]];
  const auto = it.state === "AUTO" || it.outcome?.by === "gate:AUTO";
  if (it.state === "DONE" || it.state === "AUTO")
    return { steps, at: 4, tone: "green", skip: auto ? [3] : [], note: auto ? "passed the gate on its own" : "approved by a person" };
  if (it.state === "HELD") return { steps, at: 3, tone: "teal", skip: [], note: "held by a person" };
  if (it.state === "HUMAN")
    return { steps, at: 3, tone: "red", skip: [], note: it.station === "testgate" && it.input.ci?.failed ? "blocked: tests failing" : "stopped: sent to an owner" };
  return { steps, at: 3, tone: "yellow", skip: [], note: "waiting at the gate for you" };
}

function nwTrack(inc) {
  const steps = ["Alert", "Context", "Triage", "Gate", "Person", "Action"];
  const auto = inc.executed?.by === "gate:AUTO";
  if (inc.state === "TRIAGING") return { steps, at: inc.timeline?.context_ready ? 2 : 1, tone: "muted", skip: [], note: "being triaged…" };
  if (inc.state === "DONE") return { steps, at: 5, tone: "green", skip: auto ? [4] : [], note: auto ? "fixed on its own" : "approved and fixed" };
  if (inc.state === "HELD") return { steps, at: 4, tone: "teal", skip: [], note: `held until ${inc.held_until ?? "?"}` };
  if (inc.state === "HUMAN") return { steps, at: 4, tone: "red", skip: [], note: `escalated to ${inc.routed_to ?? "the owner"}` };
  return { steps, at: 4, tone: "yellow", skip: [], note: "waiting at the gate for you" };
}

const bucket = (t) => (t.tone === "muted" ? "working" : { green: "done", yellow: "waiting", teal: "held", red: "stopped" }[t.tone]);

/* ---------- phase track: the pointer shows where the work order is now ---------- */

function PhaseTrack({ track }) {
  const tone = TONE[track.tone];
  return (
    <div className="mt-2">
      <ol className="flex flex-wrap items-center gap-y-1 font-mono text-[10px]"
        aria-label={`Now at ${track.steps[track.at]}: ${track.note}`}>
        {track.steps.map((s, k) => {
          const here = k === track.at;
          const skipped = track.skip.includes(k);
          const passed = k < track.at && !skipped;
          return (
            <li key={s} className="flex items-center">
              {k > 0 && <ChevronRight aria-hidden className={cn("mx-0.5 size-3", k <= track.at ? "text-muted-foreground" : "text-muted-foreground/30")} />}
              <span title={skipped ? "skipped: the gate let it through" : undefined}
                className={cn("rounded border px-1.5 py-0.5",
                  here && [tone.chip, "font-semibold"],
                  passed && "border-transparent bg-muted text-muted-foreground",
                  skipped && "border-dashed text-muted-foreground/40 line-through",
                  !here && !passed && !skipped && "border-dashed text-muted-foreground/40")}>
                {here && <span aria-hidden>▶ </span>}{passed && "✓ "}{s}
              </span>
            </li>
          );
        })}
      </ol>
      <p className={cn("mt-1 text-[11px]", tone.text)}>{track.note}</p>
    </div>
  );
}

/* ---------- factory floor ---------- */

function Belt({ label }) {
  return (
    <div className="flex w-12 shrink-0 flex-col items-center justify-center gap-1 self-center" aria-hidden>
      <div className="flex w-full items-center">
        <div className="conveyor h-2.5 flex-1 rounded-l-sm border-y" />
        <ChevronRight className={cn("-ml-1 size-4", label ? "text-foreground" : "text-muted-foreground")} />
      </div>
      <span className="h-3 font-mono text-[9px] text-muted-foreground">{label}</span>
    </div>
  );
}

function StationNode({ st, count, selected, onSelect }) {
  const needs = (count.waiting ?? 0) + (count.held ?? 0);
  return (
    <button onClick={() => onSelect(st.key)} aria-pressed={selected}
      aria-label={`Station ${st.n}, ${st.name}: ${count.done ?? 0} done, ${needs} at the gate, ${count.stopped ?? 0} stopped`}
      className={cn("relative flex min-w-32 flex-1 flex-col justify-between gap-2 rounded-xl border bg-card p-3 text-left transition hover:border-foreground/30",
        selected && "border-foreground/50 ring-2 ring-foreground/15")}>
      {needs > 0 && (
        <span className="absolute -top-1.5 -right-1.5 flex size-3">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-tier-yellow opacity-60" />
          <span className="relative inline-flex size-3 rounded-full bg-tier-yellow" />
        </span>
      )}
      <div className="flex items-center gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-full border bg-tier-yellow/15 font-mono text-xs">{st.n}</span>
        <span className="text-sm leading-tight font-medium">{st.name}</span>
      </div>
      <div className="flex gap-1.5 font-mono text-[10px]">
        <span className="rounded bg-tier-green/15 px-1.5 py-0.5 text-tier-green" title="done">✓ {count.done ?? 0}</span>
        <span className="rounded bg-tier-yellow/15 px-1.5 py-0.5 text-tier-yellow" title="at the gate">⏸ {needs}</span>
        <span className="rounded bg-tier-red/15 px-1.5 py-0.5 text-tier-red" title="stopped / with owner">■ {count.stopped ?? 0}</span>
      </div>
    </button>
  );
}

/* ---------- work orders ---------- */

function Summary({ it }) {
  const { ai, input: inp } = it;
  const mono = "font-mono text-[11px] text-muted-foreground";
  switch (it.station) {
    case "inbox":
      return <><div className="truncate text-sm">{inp.subject}</div><div className={mono}>{ai.label} · P={ai.confidence.toFixed(2)} · {inp.from}</div></>;
    case "drafting":
      return <><div className="truncate text-sm">Re: {inp.subject}</div><p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs text-muted-foreground">{ai.reply}</p></>;
    case "minutes":
      return (
        <><div className="truncate text-sm">{inp.title}</div>
          <ul className={cn(mono, "mt-1 space-y-0.5")}>{ai.actions.map((a, k) => <li key={k} className="truncate">{a.owner}: {a.task} · due {a.due}</li>)}</ul></>
      );
    case "numbers":
      return <><div className="truncate text-sm">#{ai.invoice_no} · {ai.vendor}</div><div className={mono}>{ai.lines.length} lines · total {money(ai.total)}</div></>;
    case "forge":
      return <><div className="truncate text-sm">{inp.request}</div><div className={cn(mono, "truncate")}>{ai.summary} · {inp.patch.files.join(", ")}</div></>;
    default:
      return <><div className="truncate text-sm">{inp.request}</div><div className={mono}>{ai.ci.passed} passed · {ai.ci.failed} failed</div></>;
  }
}

function WorkOrder({ id, time, track, children, actions }) {
  return (
    <li className="min-w-0 rounded-lg border bg-background/40 p-3">
      <div className="flex items-start gap-2">
        <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", TONE[track.tone].dot)} aria-hidden />
        <div className="min-w-0 flex-1">
          {children}
          <PhaseTrack track={track} />
        </div>
        <div className="shrink-0 text-right font-mono text-[10px] text-muted-foreground">
          <div>{id}</div>
          <div>{clock(time)}</div>
        </div>
      </div>
      {actions && <div className="mt-2 flex flex-wrap gap-2 pl-4">{actions}</div>}
    </li>
  );
}

function LineOrder({ it, onDecide, busy }) {
  const waiting = it.state === "GATE" || it.state === "HELD";
  return (
    <WorkOrder id={it.id} time={it.created} track={lineTrack(it)} actions={waiting && (
      <>
        <Button size="sm" onClick={() => onDecide(it.id, "approve")} disabled={busy}><Check /> Approve</Button>
        {it.state === "GATE" && <Button size="sm" variant="outline" onClick={() => onDecide(it.id, "hold")} disabled={busy}><Pause /> Hold</Button>}
        <Button size="sm" variant="outline" onClick={() => onDecide(it.id, "escalate")} disabled={busy}><Siren /> Escalate</Button>
      </>
    )}>
      <Summary it={it} />
      <ul className="mt-1.5 space-y-0.5 text-[11px]">
        {it.gate.reasons.map((r, k) => <li key={k} className={r.startsWith("CHECK THIS") ? "text-tier-red" : "text-muted-foreground"}>· {r}</li>)}
      </ul>
      {it.outcome?.next_item && <p className="mt-1 font-mono text-[11px] text-muted-foreground">→ moved on as {it.outcome.next_item}</p>}
      <div className="mt-1 font-mono text-[10px] text-muted-foreground/60">{it.meta.model}</div>
    </WorkOrder>
  );
}

function NightOrder({ inc, lang }) {
  const d = inc.decision;
  const waiting = inc.state === "GATE" || inc.state === "HELD";
  return (
    <WorkOrder id={inc.id} time={inc.timeline.alert_received} track={nwTrack(inc)} actions={waiting && (
      <Button size="sm" asChild><Link href={`/gate/${inc.id}`}>Decide at the gate <ArrowUpRight /></Link></Button>
    )}>
      <div className="truncate font-mono text-sm">{inc.job}</div>
      {d && <div className="font-mono text-[11px] text-muted-foreground">{d.failure_class} · {d.proposed_action} · P={inc.gate.confidence.toFixed(2)}</div>}
      {d && <p className="mt-1 text-xs text-muted-foreground" lang={lang}>{lang === "hi" && d.summary_hi ? d.summary_hi : d.summary_en}</p>}
    </WorkOrder>
  );
}

/* ---------- page ---------- */

const ORDER = { waiting: 0, held: 1, working: 2, stopped: 3, done: 4 };

export default function OfficeLine() {
  const lang = useLang();
  const [line, setLine] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [nwSeed, setNwSeed] = useState([]);
  const [picked, setPicked] = useState(null);
  const [feed, setFeed] = useState({});
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    api("/line").then(setLine).catch(() => {});
    api("/incidents").then(setIncidents).catch(() => {});
  }, []);
  useEffect(() => {
    const show = (e) => {
      const st = e?.detail ?? new URLSearchParams(window.location.search).get("station");
      if (st) setPicked(st);
    };
    show();
    window.addEventListener("nw-station", show);
    return () => window.removeEventListener("nw-station", show);
  }, []);
  useEffect(() => {
    refresh();
    api("/seed").then(setNwSeed).catch(() => {});
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  const run = async (fn, ok) => {
    setBusy(true);
    try { toast.success(ok(await fn())); } catch (e) { toast.error(e.message); }
    setBusy(false);
    refresh();
  };
  const where = (t) => `${t.steps[t.at]}: ${t.note}`;
  const trigger = (key, id) => key === "nightwatch"
    ? run(() => api(`/demo/trigger/${id}`, {}), (inc) => `${inc.id} → ${where(nwTrack(inc))}`)
    : run(() => api(`/line/${key}/trigger/${id}`, {}), (it) => `${it.id} → ${where(lineTrack(it))}`);
  const decide = (id, choice) => run(() => api(`/line/items/${id}/decision`, { choice }), (it) => `${it.id} → ${where(lineTrack(it))}`);

  // WebMCP: what this page can do, for Autopilot and browser agents. Approving stays a click or a confirmed voice approval.
  usePageTools([
    { name: "show_station", description: "Show one station's bay on the Office Line.",
      inputSchema: obj({ station: { type: "string", enum: [...(line?.stations ?? []).map((s) => s.key), "nightwatch"] } }, ["station"]),
      execute: ({ station }) => { setPicked(station); return { ok: true, showing: station }; } },
    { name: "where_is_everything", description: "Every work order on the line and the phase its pointer is at right now.",
      annotations: { readOnlyHint: true },
      execute: () => ({
        work_orders: (line?.items ?? []).map((it) => ({ id: it.id, station: it.station, title: it.title, at: where(lineTrack(it)) })),
        incidents: incidents.map((inc) => ({ id: inc.id, station: "nightwatch", job: inc.job, at: where(nwTrack(inc)) })),
      }) },
  ]);

  if (!line) {
    return <><SiteHeader /><main className="mx-auto max-w-7xl px-4 py-8 text-sm text-muted-foreground">Starting the line…</main></>;
  }

  const stations = [...line.stations, NIGHT];
  const orders = Object.fromEntries(stations.map((s) => [s.key, s.key === "nightwatch"
    ? incidents.map((inc) => ({ track: nwTrack(inc), inc, time: inc.timeline.alert_received }))
    : line.items.filter((i) => i.station === s.key).map((it) => ({ track: lineTrack(it), it, time: it.created }))]));
  const counts = Object.fromEntries(Object.entries(orders).map(([k, os]) =>
    [k, os.reduce((c, o) => ({ ...c, [bucket(o.track)]: (c[bucket(o.track)] ?? 0) + 1 }), {})]));
  const total = (b) => Object.values(counts).reduce((n, c) => n + (c[b] ?? 0), 0);
  const firstWaiting = stations.find((s) => (counts[s.key].waiting ?? 0) + (counts[s.key].held ?? 0) > 0)?.key;
  const sel = stations.find((s) => s.key === (picked ?? firstWaiting ?? "inbox"));
  const seed = sel.key === "nightwatch"
    ? nwSeed.map((s) => ({ id: s.incident_id, label: `${s.job} · ${s.label}` }))
    : line.seed[sel.key];
  const pick = feed[sel.key] ?? seed?.[0]?.id ?? "";
  const bay = [...orders[sel.key]].sort((a, b) => ORDER[bucket(a.track)] - ORDER[bucket(b.track)] || b.time - a.time);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">The Office Line</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Work moves left to right. AI does each station's routine, the gate decides what may pass, and anything it stops waits for a person.
            </p>
          </div>
          <div className="flex gap-3 font-mono text-xs">
            <span className="text-tier-yellow">⏸ {total("waiting") + total("held")} waiting for you</span>
            <span className="text-tier-red">■ {total("stopped")} stopped</span>
            <span className="text-tier-green">✓ {total("done")} done</span>
          </div>
        </div>

        <AutopilotHero />

        <section aria-label="Factory floor" className="rounded-2xl border bg-card/40 p-3">
          <p className="px-1 text-[11px] text-muted-foreground sm:hidden">Swipe along the line →</p>
          <div className="flex items-stretch overflow-x-auto pb-1 pt-2 pr-2">
            {stations.map((st, k) => (
              <Fragment key={st.key}>
                {k > 0 && <Belt label={HANDOFF[stations[k - 1].key]} />}
                <StationNode st={st} count={counts[st.key]} selected={st.key === sel.key} onSelect={setPicked} />
              </Fragment>
            ))}
          </div>
        </section>

        <Card className="min-w-0 gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <span className="grid size-7 place-items-center rounded-full border bg-tier-yellow/15 font-mono text-xs">{sel.n}</span>
              {sel.name}
            </CardTitle>
            <CardDescription>Gate: {sel.gate}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {seed ? (
                <>
                  <Select value={pick} onValueChange={(v) => setFeed({ ...feed, [sel.key]: v })}>
                    <SelectTrigger className="min-w-0 flex-1 font-mono text-xs sm:max-w-md" aria-label={`${sel.name} input`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {seed.map((s) => <SelectItem key={s.id} value={s.id} className="font-mono text-xs">{s.id} · {s.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Button variant="outline" onClick={() => trigger(sel.key, pick)} disabled={busy || !pick}><Zap /> Feed the line</Button>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Fed by {sel.key === "drafting" ? "the Inbox Sorter: messages that need a reply arrive here" : "the Code Forge: changes that come with tests arrive here"}.
                </p>
              )}
              {sel.key === "numbers" && (
                <span className="ml-auto rounded-md border bg-muted/30 px-3 py-1.5 font-mono text-xs">
                  Weekly report · {line.report.rows.length} invoice(s) · {money(line.report.total)}
                </span>
              )}
            </div>
            {bay.length === 0 ? (
              <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">Nothing on this station yet. Feed it above.</p>
            ) : (
              <ul className="grid gap-2 lg:grid-cols-2">
                {bay.map((o) => o.inc
                  ? <NightOrder key={o.inc.id} inc={o.inc} lang={lang} />
                  : <LineOrder key={o.it.id} it={o.it} onDecide={decide} busy={busy} />)}
              </ul>
            )}
          </CardContent>
        </Card>
        <footer className="pt-2 text-center text-xs text-muted-foreground">All messages, meetings, invoices, changes and incidents are synthetic</footer>
      </main>
    </>
  );
}
