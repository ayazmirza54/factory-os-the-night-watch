"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Clock, Database, FileClock, Gauge, Hand, MoonStar, Pause, Play, RotateCcw, ShieldAlert, ShieldCheck, Siren, Bug, Zap } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NumberTicker } from "@/components/ui/number-ticker";
import { IncidentCard, TIER, tierOf, clock } from "@/components/incident-card";
import { SiteHeader } from "@/components/site-header";
import { AutopilotHero } from "@/components/autopilot-hero";
import { cn } from "@/lib/utils";
import { obj, usePageTools } from "@/lib/webmcp";

const POLL_MS = 1500;

const SCENARIOS = [
  { ref: "INC-011", title: "DB timeout", sub: "CDR_DAILY_LOAD · 03:07", icon: Database },
  { ref: "INC-021", title: "Code / config bug", sub: "USAGE_ROLLUP", icon: Bug },
  { ref: "INC-002", title: "Late upstream file", sub: "BILLING_AGG", icon: FileClock },
];

async function api(path, opts) {
  const r = await fetch(`/api${path}`, { cache: "no-store", ...opts });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
  return r.json();
}

/* ---------- stats ---------- */

function Stat({ tier, value, icon: Icon }) {
  const t = TIER[tier];
  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className={cn("size-1.5 rounded-full", t.bg)} />
            {t.label}
          </span>
          <Icon className="size-3.5" />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {value ? <NumberTicker value={value} /> : 0}
          </span>
          <span className={cn("font-mono text-[10px] tracking-widest", t.text)}>{t.name}</span>
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------- simulate ---------- */

function Simulate({ seed, onTrigger, busy }) {
  const [pick, setPick] = useState("INC-011");
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="text-sm">Simulate a failure</CardTitle>
        <CardDescription>Fires a synthetic job-failure webhook through the full assembly line.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="grid flex-1 gap-2 sm:grid-cols-3">
          {SCENARIOS.map(({ ref, title, sub, icon: Icon }) => (
            <button key={ref} disabled={busy} onClick={() => onTrigger(ref)}
              className="group flex items-center gap-3 rounded-lg border bg-background/40 p-3 text-left transition hover:border-foreground/20 hover:bg-muted/40 disabled:opacity-50">
              <div className="grid size-8 shrink-0 place-items-center rounded-md border bg-card">
                <Icon className="size-4 text-muted-foreground transition group-hover:text-foreground" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium">{title}</div>
                <div className="truncate font-mono text-[11px] text-muted-foreground">{sub}</div>
              </div>
              <Play className="ml-auto size-3.5 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
            </button>
          ))}
        </div>
        <Separator orientation="vertical" className="hidden h-12 lg:block" />
        <div className="flex min-w-0 gap-2">
          <Select value={pick} onValueChange={setPick}>
            <SelectTrigger className="min-w-0 flex-1 font-mono text-xs lg:w-64 lg:flex-none" aria-label="Any seeded incident">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {seed.map((s) => (
                <SelectItem key={s.incident_id} value={s.incident_id} className="font-mono text-xs">
                  {s.incident_id} · {s.job} · {s.label}{s.hard ? " · hard" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => onTrigger(pick)} disabled={busy}>
            <Zap /> Fire
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------- audit ---------- */

const KIND = {
  decision: { icon: Gauge, cls: "text-muted-foreground" },
  action: { icon: CheckCircle2, cls: "text-tier-green" },
  escalated: { icon: ShieldAlert, cls: "text-tier-red" },
  held: { icon: Hand, cls: "text-tier-teal" },
};

function AuditLog({ audit }) {
  const entries = [...(audit?.entries ?? [])].reverse();
  return (
    <Card className="gap-0 py-0 lg:sticky lg:top-20">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <div className="text-sm font-medium">Audit log</div>
          <div className="text-xs text-muted-foreground">SHA-256 chained, append-only</div>
        </div>
        {audit && (audit.chain_valid ? (
          <Badge variant="outline" className="gap-1 text-tier-green"><ShieldCheck className="size-3" /> verified</Badge>
        ) : (
          <Badge variant="destructive" className="gap-1"><ShieldAlert className="size-3" /> broken</Badge>
        ))}
      </div>
      <ScrollArea className="lg:h-[min(640px,70vh)]">
        {entries.length === 0 ? (
          <p className="p-6 text-center text-xs text-muted-foreground">No entries yet.</p>
        ) : (
          <ol className="relative p-4">
            <span className="absolute top-6 bottom-6 left-[27px] w-px bg-border" aria-hidden />
            {entries.map((e) => {
              const k = KIND[e.kind] ?? KIND.decision;
              const Icon = k.icon;
              const detail = e.payload?.action ?? e.payload?.gate?.tier ?? (e.payload?.until && `until ${e.payload.until}`) ?? e.payload?.to ?? "";
              return (
                <li key={e.seq} className="relative flex gap-3 pb-4 last:pb-0 animate-in fade-in slide-in-from-top-1 duration-300">
                  <div className="z-10 grid size-6 shrink-0 place-items-center rounded-full border bg-card">
                    <Icon className={cn("size-3", k.cls)} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium capitalize">{e.kind} <span className="font-mono text-muted-foreground">{e.incident_id}</span></span>
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{clock(e.ts)}</span>
                    </div>
                    <div className="truncate font-mono text-[11px] text-muted-foreground">{e.actor}{detail && ` · ${detail}`}</div>
                    <div className="font-mono text-[10px] text-muted-foreground/60">#{e.seq} {e.hash.slice(0, 12)}</div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </ScrollArea>
    </Card>
  );
}

/* ---------- page ---------- */

export default function ControlRoom() {
  const [incidents, setIncidents] = useState([]);
  const [audit, setAudit] = useState(null);
  const [seed, setSeed] = useState([]);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [i, a] = await Promise.all([api("/incidents"), api("/audit")]);
      setIncidents(i); setAudit(a); setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    api("/seed").then(setSeed).catch(() => {});
    refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  const run = async (fn, ok) => {
    setBusy(true);
    try {
      const r = await fn();
      if (ok) toast.success(ok(r));
    } catch (e) {
      toast.error(e.message);
    }
    setBusy(false);
    refresh();
  };
  const trigger = (ref) => run(() => api(`/demo/trigger/${ref}`, { method: "POST" }),
    (inc) => `${inc.job} → ${TIER[tierOf(inc)].name} (${inc.gate.tier}, P=${inc.gate.confidence.toFixed(2)})`);
  const decide = (id, body) => run(() => api(`/incidents/${id}/decision`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }), (inc) => `${inc.id} ${body.choice === "approve" ? "approved and executed" : body.choice === "hold" ? "held" : "escalated"}`);
  const reset = () => run(() => api("/demo/reset", { method: "POST" }), () => "Demo reset");

  // WebMCP: what this page can do, for Autopilot and browser agents. Deciding stays a human click or a confirmed voice approval.
  usePageTools([
    { name: "list_incidents", description: "The Night Watch queue on this page: each incident's id, job, class, risk tier and state.",
      annotations: { readOnlyHint: true },
      execute: () => ({ incidents: ordered.map((i) => ({ id: i.id, job: i.job, state: i.state, tier: TIER[tierOf(i)].name,
        class: i.decision?.failure_class, confidence: i.gate?.confidence, summary: i.decision?.summary_en })) }) },
    { name: "list_demo_failures", description: "Simulated pipeline failures that can be fired into Night Watch (seed ids and labels).",
      annotations: { readOnlyHint: true },
      execute: () => ({ failures: seed.map((x) => ({ id: x.incident_id, job: x.job, class: x.class })) }) },
    { name: "fire_demo_failure", description: "Fire one simulated pipeline failure (id from list_demo_failures). Night Watch triages it "
        + "and the gate decides; nothing is approved by this tool.",
      inputSchema: obj({ seed_id: { type: "string", description: "e.g. INC-011" } }, ["seed_id"]),
      annotations: { consequentialHint: true },
      execute: async ({ seed_id }) => {
        if (!seed.some((x) => x.incident_id === seed_id)) return { error: `unknown failure ${seed_id}; call list_demo_failures` };
        const inc = await api(`/demo/trigger/${seed_id}`, { method: "POST" });
        refresh();
        return { ok: true, incident: { id: inc.id, job: inc.job, state: inc.state, tier: TIER[tierOf(inc)].name, class: inc.decision?.failure_class } };
      } },
  ]);

  const counts = incidents.reduce((c, i) => ({ ...c, [tierOf(i)]: (c[tierOf(i)] ?? 0) + 1 }), {});
  const ordered = [...incidents].sort((a, b) => {
    const rank = { GATE: 0, HELD: 1, HUMAN: 2, DONE: 3, AUTO: 3 };
    return (rank[a.state] ?? 4) - (rank[b.state] ?? 4) || b.timeline.alert_received - a.timeline.alert_received;
  });

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" onClick={reset} disabled={busy} aria-label="Reset demo">
              <RotateCcw />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Reset demo</TooltipContent>
        </Tooltip>
      </SiteHeader>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Control Room</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Overnight pipeline failures, triaged by Gemini. Routine fixes flow through; anything uncertain stops at a human.
            </p>
          </div>
          {offline && (
            <Badge variant="destructive" className="gap-1"><ShieldAlert className="size-3" /> backend unreachable</Badge>
          )}
        </div>

        <AutopilotHero />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat tier="ESCALATE" value={counts.ESCALATE ?? 0} icon={Siren} />
          <Stat tier="GATE" value={counts.GATE ?? 0} icon={Clock} />
          <Stat tier="HELD" value={counts.HELD ?? 0} icon={Pause} />
          <Stat tier="AUTO" value={counts.AUTO ?? 0} icon={Zap} />
        </div>

        <Simulate seed={seed} onTrigger={trigger} busy={busy} />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section aria-label="Queue" className="min-w-0 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">Queue</h2>
              <span className="font-mono text-xs text-muted-foreground">{incidents.length} incidents</span>
            </div>
            {incidents.length === 0 ? (
              <div className="grid place-items-center rounded-xl border border-dashed py-20 text-center">
                <div className="grid size-10 place-items-center rounded-full border bg-card">
                  <MoonStar className="size-4 text-muted-foreground" />
                </div>
                <p className="mt-4 text-sm font-medium">Quiet night</p>
                <p className="mt-1 text-xs text-muted-foreground">No failures yet. Simulate one above.</p>
              </div>
            ) : (
              ordered.map((i) => <IncidentCard key={i.id} inc={i} onDecide={decide} busy={busy} />)
            )}
          </section>
          <aside className="min-w-0">
            <AuditLog audit={audit} />
          </aside>
        </div>

        <footer className="pt-4 text-center text-xs text-muted-foreground">
          All jobs, hosts and logs are synthetic · model IDs set by environment
        </footer>
      </main>
    </div>
  );
}
