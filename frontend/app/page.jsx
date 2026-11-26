"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpRight, Check, CheckCircle2, CircleDot, Clock, Database, FileClock, Gauge, Hand, MoonStar, Pause,
  Play, RotateCcw, ShieldAlert, ShieldCheck, Siren, Bug, Zap,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BorderBeam } from "@/components/ui/border-beam";
import { NumberTicker } from "@/components/ui/number-ticker";
import { DotPattern } from "@/components/ui/dot-pattern";
import { AnimatedShinyText } from "@/components/ui/animated-shiny-text";
import SpotlightCard from "@/components/SpotlightCard";
import { cn } from "@/lib/utils";

const POLL_MS = 1500;

// Gate tier -> colour name and Tailwind token. HELD overrides the tier to teal.
const TIER = {
  ESCALATE: { name: "RED", label: "Needs owner", text: "text-tier-red", bg: "bg-tier-red", bar: "[&>[data-slot=progress-indicator]]:bg-tier-red", hex: "#f05252" },
  GATE: { name: "YELLOW", label: "Awaiting approval", text: "text-tier-yellow", bg: "bg-tier-yellow", bar: "[&>[data-slot=progress-indicator]]:bg-tier-yellow", hex: "#f5c542" },
  HELD: { name: "TEAL", label: "Held", text: "text-tier-teal", bg: "bg-tier-teal", bar: "[&>[data-slot=progress-indicator]]:bg-tier-teal", hex: "#2dd4bf" },
  AUTO: { name: "GREEN", label: "Auto-resolved", text: "text-tier-green", bg: "bg-tier-green", bar: "[&>[data-slot=progress-indicator]]:bg-tier-green", hex: "#34d399" },
};
const STATE = { AUTO: "AUTO", GATE: "GATE", HELD: "HELD", HUMAN: "HUMAN", DONE: "DONE" };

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

const tierOf = (inc) => (inc.state === "HELD" ? "HELD" : inc.gate?.tier || "ESCALATE");
const clock = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function describeResult(action, r) {
  if (!r) return "";
  if (action === "RERUN_FROM_CHECKPOINT") return `Rerun from checkpoint ${r.from_checkpoint} · ${r.status}`;
  if (action === "EXTEND_FILE_WAIT") return `File wait extended to +${r.file_wait_extra_min} min · ${r.status}`;
  if (action === "CLEAR_TEMP_SPACE") return `${r.host} /tmp ${r.disk_pct_before}% → ${r.disk_pct_after}%`;
  return JSON.stringify(r);
}

/* ---------- header ---------- */

function LiveBadge({ live }) {
  const p50 = live?.triage_p50_ms;
  const baseline = live?.triage_model?.includes("baseline");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="flex h-8 items-center gap-2 rounded-full border bg-card/60 px-3 text-xs">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-tier-green opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-tier-green" />
          </span>
          <AnimatedShinyText className="mx-0 text-xs font-medium">Live</AnimatedShinyText>
          <Separator orientation="vertical" className="h-3" />
          <span className="whitespace-nowrap text-muted-foreground"><span className="hidden sm:inline">triage </span>p50</span>
          <span className="whitespace-nowrap font-mono tabular-nums">
            {p50 == null ? "—" : p50 >= 1000
              ? <><NumberTicker value={p50 / 1000} decimalPlaces={1} className="text-foreground" /> s</>
              : <><NumberTicker value={Math.round(p50)} className="text-foreground" /> ms</>}
          </span>
          {baseline && <Badge variant="outline" className="h-5 px-1.5 text-[10px] text-tier-yellow">baseline</Badge>}
        </div>
      </TooltipTrigger>
      <TooltipContent className="font-mono text-xs">
        {live?.triage_model ?? "…"} · measured over {live?.n ?? 0} incidents
      </TooltipContent>
    </Tooltip>
  );
}

function Header({ live, onReset, busy }) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/70 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
        <div className="flex items-center gap-2">
          <div className="grid size-7 place-items-center rounded-md bg-foreground text-background">
            <MoonStar className="size-4" />
          </div>
          <span className="whitespace-nowrap text-sm font-semibold tracking-tight">Night Watch</span>
        </div>
        <span className="hidden text-muted-foreground/50 md:inline">/</span>
        <span className="hidden truncate font-mono md:inline text-xs uppercase tracking-[0.2em] text-muted-foreground">
          The Office Line · 09:00
        </span>
        <div className="ml-auto flex items-center gap-2">
          <LiveBadge live={live} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" onClick={onReset} disabled={busy} aria-label="Reset demo">
                <RotateCcw />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Reset demo</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </header>
  );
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

/* ---------- incident card ---------- */

function IncidentCard({ inc, onDecide, busy }) {
  const tierKey = tierOf(inc);
  const t = TIER[tierKey];
  const d = inc.decision;
  const tri = inc.stations?.triage;
  const waiting = inc.state === "GATE" || inc.state === "HELD";
  const conf = inc.gate.confidence;

  return (
    <SpotlightCard theme="dark" spotlightColor={t.hex} intensity={0.08} borderGlow={0.35}
      className="rounded-xl border p-0 [box-shadow:none]">
      {inc.state === "GATE" && <BorderBeam size={90} duration={7} colorFrom={t.hex} colorTo="#ffffff" />}
      <div className="p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className={cn("size-2 rounded-full", t.bg)} />
            <span className={cn("font-mono text-[11px] font-medium tracking-widest", t.text)}>{t.name}</span>
            <Badge variant="outline" className="h-5 font-mono text-[10px]">{STATE[inc.state] ?? inc.state}</Badge>
          </div>
          <span className="font-mono text-[11px] text-muted-foreground">{inc.id} · {clock(inc.timeline.alert_received)}</span>
        </div>

        <h3 className="mt-3 font-mono text-lg font-medium tracking-tight">{inc.job}</h3>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="font-mono text-[11px]">{d?.failure_class ?? "TRIAGE INVALID"}</Badge>
          {d && d.proposed_action !== "NONE" && (
            <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">
              <ArrowUpRight className="size-3" /> {d.proposed_action}
            </Badge>
          )}
          {d?.risk && <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">risk {d.risk}</Badge>}
        </div>

        <div className="mt-4 flex items-center gap-3">
          <Progress value={conf * 100}
            className={cn("h-1 flex-1", t.bar)} />
          <span className="font-mono text-xs tabular-nums">P={conf.toFixed(2)}</span>
        </div>

        {d && (
          <div className="mt-4 space-y-1">
            <p className="text-sm leading-relaxed">{d.summary_en}</p>
            <p className="text-sm leading-relaxed text-muted-foreground" lang="hi">{d.summary_hi}</p>
          </div>
        )}

        <ul className="mt-3 space-y-1">
          {inc.gate.reasons.map((r) => (
            <li key={r} className="flex items-start gap-2 text-xs text-muted-foreground">
              <CircleDot className="mt-0.5 size-3 shrink-0" /> {r}
            </li>
          ))}
        </ul>

        {inc.executed && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-tier-green/20 bg-tier-green/5 px-3 py-2 text-xs">
            <CheckCircle2 className="size-4 shrink-0 text-tier-green" />
            <span className="font-mono">{describeResult(d?.proposed_action, inc.executed.result)}</span>
            <span className="ml-auto shrink-0 text-muted-foreground">by {inc.executed.by}</span>
          </div>
        )}
        {inc.routed_to && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-tier-red/20 bg-tier-red/5 px-3 py-2 text-xs">
            <ShieldAlert className="size-4 shrink-0 text-tier-red" />
            <span>Escalated with diagnosis pack to</span>
            <span className="truncate font-mono">{inc.routed_to}</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
        <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
          <Gauge className="size-3" /> {tri ? `${tri.latency_ms.toFixed(0)} ms` : "—"} · {tri?.model}
        </span>
        {waiting && (
          <div className="ml-auto flex gap-1.5">
            <Button size="sm" disabled={busy} onClick={() => onDecide(inc.id, { choice: "approve", action: d.proposed_action })}>
              <Check /> Approve
            </Button>
            {inc.state !== "HELD" && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onDecide(inc.id, { choice: "hold", until: "09:00" })}>
                <Pause /> Hold
              </Button>
            )}
            <Button size="sm" variant="destructive" disabled={busy}
              onClick={() => onDecide(inc.id, { choice: "escalate", note: "escalated from Control Room" })}>
              <Siren /> Escalate
            </Button>
          </div>
        )}
      </div>
    </SpotlightCard>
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
  const [live, setLive] = useState(null);
  const [seed, setSeed] = useState([]);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [i, a, l] = await Promise.all([api("/incidents"), api("/audit"), api("/metrics/live")]);
      setIncidents(i); setAudit(a); setLive(l); setOffline(false);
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

  const counts = incidents.reduce((c, i) => ({ ...c, [tierOf(i)]: (c[tierOf(i)] ?? 0) + 1 }), {});
  const ordered = [...incidents].sort((a, b) => {
    const rank = { GATE: 0, HELD: 1, HUMAN: 2, DONE: 3, AUTO: 3 };
    return (rank[a.state] ?? 4) - (rank[b.state] ?? 4) || b.timeline.alert_received - a.timeline.alert_received;
  });

  return (
    <div className="relative isolate min-h-screen">
      <DotPattern className="fixed inset-0 -z-10 text-foreground/10 [mask-image:radial-gradient(700px_circle_at_top,white,transparent)]" />
      <Header live={live} onReset={reset} busy={busy} />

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
