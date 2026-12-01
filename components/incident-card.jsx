"use client";
import Link from "next/link";
import { ArrowUpRight, Check, CheckCircle2, CircleDot, Gauge, Mic, Pause, ShieldAlert, Siren } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { BorderBeam } from "@/components/ui/border-beam";
import SpotlightCard from "@/components/SpotlightCard";
import { cn } from "@/lib/utils";
import { useLang } from "@/components/lang-toggle";

// Gate tier -> colour name and Tailwind token. HELD overrides the tier to teal.
export const TIER = {
  ESCALATE: { name: "RED", label: "Needs owner", text: "text-tier-red", bg: "bg-tier-red", bar: "[&>[data-slot=progress-indicator]]:bg-tier-red", hex: "#f05252" },
  GATE: { name: "YELLOW", label: "Awaiting approval", text: "text-tier-yellow", bg: "bg-tier-yellow", bar: "[&>[data-slot=progress-indicator]]:bg-tier-yellow", hex: "#f5c542" },
  HELD: { name: "TEAL", label: "Held", text: "text-tier-teal", bg: "bg-tier-teal", bar: "[&>[data-slot=progress-indicator]]:bg-tier-teal", hex: "#2dd4bf" },
  AUTO: { name: "GREEN", label: "Auto-resolved", text: "text-tier-green", bg: "bg-tier-green", bar: "[&>[data-slot=progress-indicator]]:bg-tier-green", hex: "#34d399" },
};
export const STATE = { AUTO: "AUTO", GATE: "GATE", HELD: "HELD", HUMAN: "HUMAN", DONE: "DONE" };

export const tierOf = (inc) => (inc.state === "HELD" ? "HELD" : inc.gate?.tier || "ESCALATE");
export const clock = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function describeResult(action, r) {
  if (!r) return "";
  if (action === "RERUN_FROM_CHECKPOINT") return `Rerun from checkpoint ${r.from_checkpoint} · ${r.status}`;
  if (action === "EXTEND_FILE_WAIT") return `File wait extended to +${r.file_wait_extra_min} min · ${r.status}`;
  if (action === "CLEAR_TEMP_SPACE") return `${r.host} /tmp ${r.disk_pct_before}% → ${r.disk_pct_after}%`;
  return JSON.stringify(r);
}


export function IncidentCard({ inc, onDecide, busy, showGateLink = true }) {
  const lang = useLang(); // before the early return: hooks must run on every render
  if (!inc.gate) {
    return (
      <Card className="flex-row items-center gap-3 px-4 py-3">
        <CircleDot className="size-4 shrink-0 animate-pulse text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-mono text-sm font-medium">{inc.job}</div>
          <div className="font-mono text-[11px] text-muted-foreground">{inc.id} · triaging…</div>
        </div>
      </Card>
    );
  }
  const tierKey = tierOf(inc);
  const t = TIER[tierKey];
  const d = inc.decision;
  const tri = inc.stations?.triage;
  const waiting = inc.state === "GATE" || inc.state === "HELD";
  const conf = inc.gate.confidence;

  return (
    <SpotlightCard theme="dark" spotlightColor={t.hex} intensity={0.08} borderGlow={0.35}
      className="nw-incident rounded-xl border p-0 [box-shadow:none]">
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
            {lang === "hi" && d.summary_hi
              ? <p className="text-sm leading-relaxed" lang="hi">{d.summary_hi}</p>
              : <p className="text-sm leading-relaxed">{d.summary_en}</p>}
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
          <div className="ml-auto flex flex-wrap gap-1.5">
            {showGateLink && (
              <Button size="sm" variant="secondary" asChild>
                <Link href={`/gate/${inc.id}`}><Mic /> Voice gate</Link>
              </Button>
            )}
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

