"use client";
import { useEffect, useState } from "react";
import { AlarmClock, CheckCircle2, Pause, ShieldAlert, Zap } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SiteHeader } from "@/components/site-header";
import { VoicePanel } from "@/components/voice-panel";
import { TIER } from "@/components/incident-card";
import { cn } from "@/lib/utils";

const TIER_OF_STATE = { HELD: "HELD", HUMAN: "ESCALATE", GATE: "GATE" };
const SLA_COLOR = { MET: "text-tier-green", AT_RISK: "text-tier-yellow", BREACHED: "text-tier-red" };

function outcome(r) {
  if (r.executed) return `${r.proposed_action} by ${r.executed.by}`;
  if (r.state === "HELD") return `held until ${r.held_until ?? "?"}`;
  if (r.state === "HUMAN") return `escalated → ${r.routed_to ?? "owner"}`;
  return "waiting at gate";
}

export default function Briefing() {
  const [pack, setPack] = useState(null);
  useEffect(() => {
    const load = () => fetch("/api/briefing", { cache: "no-store" }).then((r) => r.json()).then(setPack).catch(() => {});
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, []);
  const t = pack?.totals ?? {};
  const tiles = [
    { label: "Auto / fixed", value: t.DONE ?? 0, icon: Zap, cls: "text-tier-green" },
    { label: "Waiting at gate", value: t.GATE ?? 0, icon: AlarmClock, cls: "text-tier-yellow" },
    { label: "Held", value: t.HELD ?? 0, icon: Pause, cls: "text-tier-teal" },
    { label: "Escalated", value: t.HUMAN ?? 0, icon: ShieldAlert, cls: "text-tier-red" },
  ];

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">09:00 shift briefing</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Built from the store at shift start (scheduled daily, or on demand here). Spoken in ≤2 minutes, then ask follow-ups — “Teal wala kya hua?”
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
          <div className="min-w-0 space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {tiles.map(({ label, value, icon: Icon, cls }) => (
                <Card key={label} className="gap-1 py-4">
                  <CardContent className="px-4">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">{label}<Icon className={cn("size-3.5", cls)} /></div>
                    <div className="mt-1 text-3xl font-semibold tabular-nums">{value}</div>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-sm">Overnight incidents</CardTitle>
                  <CardDescription>{pack?.window} · {t.incidents ?? 0} total</CardDescription>
                </div>
                {pack && (
                  <Badge variant="outline" className={cn("gap-1 font-mono", SLA_COLOR[pack.sla.status])}>
                    {pack.sla.status === "MET" ? <CheckCircle2 className="size-3" /> : <AlarmClock className="size-3" />}
                    SLA 06:00 · {pack.sla.status}
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="px-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-6">Incident</TableHead>
                      <TableHead>Job</TableHead>
                      <TableHead>Class</TableHead>
                      <TableHead className="pr-6">Outcome</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(pack?.incidents ?? []).map((r) => {
                      const tier = TIER[TIER_OF_STATE[r.state] ?? r.gate_tier];
                      return (
                        <TableRow key={r.incident_id}>
                          <TableCell className="pl-6 font-mono text-xs">
                            <span className={cn("mr-2 inline-block size-1.5 rounded-full align-middle", tier?.bg)} />{r.incident_id}
                          </TableCell>
                          <TableCell className="font-mono text-xs">{r.job}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{r.failure_class ?? "—"}</TableCell>
                          <TableCell className="pr-6 text-xs">{outcome(r)}</TableCell>
                        </TableRow>
                      );
                    })}
                    {pack && pack.incidents.length === 0 && (
                      <TableRow><TableCell colSpan={4} className="py-10 text-center text-xs text-muted-foreground">Quiet night. Nothing to brief.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>

          <aside className="min-w-0 lg:sticky lg:top-28 lg:self-start">
            <Tabs defaultValue="updates" className="gap-3">
              <TabsList className="w-full">
                <TabsTrigger value="updates">Updates</TabsTrigger>
                <TabsTrigger value="resolution">Resolution{pack?.still_open?.length ? ` · ${pack.still_open.length} open` : ""}</TabsTrigger>
              </TabsList>
              <TabsContent value="updates">
                <VoicePanel mode="briefing" wave idleTitle="Play the 09:00 briefing"
                  idleHint="Everything that happened overnight, then your questions. Read-only: it cannot approve actions." />
              </TabsContent>
              <TabsContent value="resolution">
                <VoicePanel mode="resolution" wave idleTitle="Work through open issues"
                  disabled={pack && pack.still_open.length === 0}
                  idleHint={pack && pack.still_open.length === 0 ? "Nothing open. No issues to resolve."
                    : "Researches fixes for open incidents in AWS CLI manuals, your Ab Initio / Redshift notes and the web, then gives you the commands. You run them: it cannot execute anything."} />
              </TabsContent>
            </Tabs>
          </aside>
        </div>
      </main>
    </>
  );
}
