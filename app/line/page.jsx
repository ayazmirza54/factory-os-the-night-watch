"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowUpRight, Check, Pause, Siren, Zap } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TIER, tierOf, clock } from "@/components/incident-card";
import { SiteHeader } from "@/components/site-header";
import { api } from "@/lib/live";
import { cn } from "@/lib/utils";

const POLL_MS = 1500;
const money = (n) => Number(n).toFixed(2);

// What each station produced, in one or two lines.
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

function Item({ it, onDecide, busy }) {
  const t = TIER[tierOf(it)];
  const waiting = it.state === "GATE" || it.state === "HELD";
  return (
    <li className="rounded-lg border bg-background/40 p-3">
      <div className="flex items-start gap-2">
        <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", t.bg)} aria-hidden />
        <div className="min-w-0 flex-1">
          <Summary it={it} />
          <ul className="mt-1.5 space-y-0.5 text-[11px]">
            {it.gate.reasons.map((r, k) => <li key={k} className={cn(r.startsWith("CHECK THIS") ? "text-tier-red" : "text-muted-foreground")}>· {r}</li>)}
          </ul>
          {it.outcome && (
            <div className="mt-1.5 font-mono text-[11px] text-tier-green">
              ✓ {Object.entries(it.outcome).filter(([k]) => !["by", "reply", "assigned"].includes(k)).map(([k, v]) => `${k.replaceAll("_", " ")} ${v === true ? "" : v}`).join(" · ")}
              {it.outcome.assigned && ` assigned ${it.outcome.assigned.length} task(s)`} · by {it.outcome.by}
            </div>
          )}
        </div>
        <div className="shrink-0 text-right font-mono text-[10px] text-muted-foreground">
          <div className={t.text}>{it.state}</div>
          <div>{it.id}</div>
          <div>{clock(it.created)}</div>
        </div>
      </div>
      {waiting && (
        <div className="mt-2 flex flex-wrap gap-2 pl-4">
          <Button size="sm" onClick={() => onDecide(it.id, "approve")} disabled={busy}><Check /> Approve</Button>
          {it.state === "GATE" && <Button size="sm" variant="outline" onClick={() => onDecide(it.id, "hold")} disabled={busy}><Pause /> Hold</Button>}
          <Button size="sm" variant="outline" onClick={() => onDecide(it.id, "escalate")} disabled={busy}><Siren /> Escalate</Button>
        </div>
      )}
      <div className="mt-1 pl-4 font-mono text-[10px] text-muted-foreground/60">{it.meta.model}</div>
    </li>
  );
}

function Station({ st, items, seed, report, onTrigger, onDecide, busy }) {
  const [pick, setPick] = useState(seed?.[0]?.id ?? "");
  const open = items.filter((i) => i.state === "GATE" || i.state === "HELD").length;
  return (
    <Card className="min-w-0 gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <span className="grid size-6 place-items-center rounded-full border bg-tier-yellow/15 font-mono text-xs">{st.n}</span>
          {st.name}
          {open > 0 && <Badge variant="outline" className="ml-auto border-tier-yellow/50 text-tier-yellow">{open} at the gate</Badge>}
        </CardTitle>
        <CardDescription className="text-xs">Gate: {st.gate}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {seed ? (
          <div className="flex min-w-0 gap-2">
            <Select value={pick} onValueChange={setPick}>
              <SelectTrigger className="min-w-0 flex-1 font-mono text-xs" aria-label={`${st.name} input`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {seed.map((s) => <SelectItem key={s.id} value={s.id} className="font-mono text-xs">{s.id} · {s.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={() => onTrigger(st.key, pick)} disabled={busy || !pick}><Zap /> Feed</Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Fed by {st.key === "drafting" ? "the Inbox Sorter (REPLY messages)" : "the Code Forge (changes with tests)"}.</p>
        )}
        {st.key === "numbers" && (
          <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 font-mono text-xs">
            <span>Weekly report · {report.rows.length} invoice(s)</span><span>{money(report.total)}</span>
          </div>
        )}
        {items.length > 0 && <ul className="space-y-2">{items.map((it) => <Item key={it.id} it={it} onDecide={onDecide} busy={busy} />)}</ul>}
      </CardContent>
    </Card>
  );
}

export default function OfficeLine() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => api("/line").then(setData).catch(() => {}), []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  const run = async (fn, ok) => {
    setBusy(true);
    try {
      toast.success(ok(await fn()));
    } catch (e) {
      toast.error(e.message);
    }
    setBusy(false);
    refresh();
  };
  const trigger = (station, id) => run(() => api(`/line/${station}/trigger/${id}`, {}),
    (it) => `${it.id} → ${TIER[tierOf(it)].name} (${it.state})`);
  const decide = (id, choice) => run(() => api(`/line/items/${id}/decision`, { choice }), (it) => `${it.id} ${it.state}`);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">The Office Line</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Seven stations. AI takes the routine; code decides what may pass; a person stands at every gate.
            Urgent and failing work goes red to a person, routine work goes green, everything in between waits for you.
          </p>
        </div>
        {!data ? (
          <p className="text-sm text-muted-foreground">Loading the line…</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.stations.map((st) => (
              <Station key={st.key} st={st} seed={data.seed[st.key]} report={data.report}
                items={data.items.filter((i) => i.station === st.key)} onTrigger={trigger} onDecide={decide} busy={busy} />
            ))}
            <Card className="min-w-0 gap-3">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <span className="grid size-6 place-items-center rounded-full border bg-tier-yellow/15 font-mono text-xs">7</span>
                  Night Watch
                </CardTitle>
                <CardDescription className="text-xs">
                  Gate: only low-risk fixes with verbatim log evidence run alone; everything else waits for a voice or button approval.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline"><Link href="/">Open the Control Room <ArrowUpRight /></Link></Button>
              </CardContent>
            </Card>
          </div>
        )}
        <footer className="pt-4 text-center text-xs text-muted-foreground">All messages, meetings, invoices and changes are synthetic</footer>
      </main>
    </>
  );
}
