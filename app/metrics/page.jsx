"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NumberTicker } from "@/components/ui/number-ticker";
import { SiteHeader } from "@/components/site-header";
import { cn } from "@/lib/utils";
import { usePageTools } from "@/lib/webmcp";

const CLASSES = ["LATE_UPSTREAM_FILE", "DISK_FULL", "DB_TIMEOUT", "DATA_QUALITY_REJECT", "CODE_OR_CONFIG_BUG", "UNKNOWN"];
const pctf = (x) => (x == null ? "—" : `${(x * 100).toFixed(1)}%`);
const ms = (x) => (x == null ? "—" : x >= 1000 ? `${(x / 1000).toFixed(2)} s` : `${x.toFixed(0)} ms`);

function Kpi({ label, value, suffix, decimals = 1, good }) {
  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={cn("mt-1 text-2xl font-semibold tabular-nums tracking-tight", good === false && "text-tier-red")}>
          {value == null ? "—" : <><NumberTicker value={value} decimalPlaces={decimals} />{suffix}</>}
        </div>
      </CardContent>
    </Card>
  );
}

function Status({ measured, target, lowerIsBetter = true }) {
  if (measured == null) return <span className="flex items-center gap-1 text-xs text-muted-foreground"><CircleDashed className="size-3.5" /> no data</span>;
  const ok = lowerIsBetter ? measured <= target : measured >= target;
  return ok
    ? <span className="flex items-center gap-1 text-xs text-tier-green"><CheckCircle2 className="size-3.5" /> pass</span>
    : <span className="flex items-center gap-1 text-xs text-tier-red"><XCircle className="size-3.5" /> miss</span>;
}

function Field({ id, label, value, onChange, hint, step = "any" }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input id={id} type="number" inputMode="decimal" step={step} value={value} onChange={(e) => onChange(e.target.value)} className="font-mono" />
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Roi({ m }) {
  const ev = m?.eval;
  const manual = m?.manual_baseline;
  const gatedMin = m?.live?.alert_to_gated_action_s?.p50 != null ? m.live.alert_to_gated_action_s.p50 / 60 : null;
  const usdInr = m?.prices?.usd_to_inr ?? 84;
  const costPerIncidentInr = ((ev?.cost_usd_per_incident ?? 0) || (m?.live?.triage_cost_usd_mean ?? 0)) * usdInr;
  const allowShare = ev ? ev.rows.filter((r) => r.pred_tier === "AUTO" || r.pred_tier === "GATE").length / ev.n : 0.5;

  const [v, setV] = useState(null);
  useEffect(() => {
    if (!m || v) return;
    setV({
      n: 120,
      share: +(allowShare * 100).toFixed(0),
      manual: manual?.minutes_per_incident_mean != null ? +manual.minutes_per_incident_mean.toFixed(1) : 25,
      gated: gatedMin != null ? +gatedMin.toFixed(1) : 3,
      hourly: 1200,
      running: +(costPerIncidentInr * 120).toFixed(2),
    });
  }, [m]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return null;
  const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
  const n = +v.n || 0, share = (+v.share || 0) / 100, saveMin = Math.max(0, (+v.manual || 0) - (+v.gated || 0));
  const hours = (n * share * saveMin) / 60;
  const gross = hours * (+v.hourly || 0);
  const net = gross - (+v.running || 0);
  const perIncident = n ? (+v.running || 0) / n : 0;
  const inr = (x) => `₹${Math.round(x).toLocaleString("en-IN")}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">ROI calculator</CardTitle>
        <CardDescription>
          Hours saved = incidents × allowlisted share × (manual − gated minutes) ÷ 60. Defaults come from your baseline and live measurements where they exist.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field id="n" label="Incidents / month" value={v.n} onChange={set("n")} step="1" />
          <Field id="share" label="Allowlisted share (%)" value={v.share} onChange={set("share")} hint="Eval: AUTO + GATE routes" />
          <Field id="manual" label="Manual min / incident" value={v.manual} onChange={set("manual")}
            hint={manual?.minutes_per_incident_mean != null ? "From data/baseline.csv" : "Placeholder: fill data/baseline.csv"} />
          <Field id="gated" label="Min / gated incident" value={v.gated} onChange={set("gated")}
            hint={gatedMin != null ? "Measured alert → approved action (p50)" : "Placeholder until a gated action is approved"} />
          <Field id="hourly" label="Engineer cost (₹ / hour)" value={v.hourly} onChange={set("hourly")} step="50" />
          <Field id="running" label="Running cost (₹ / month)" value={v.running} onChange={set("running")}
            hint={`Measured model cost ₹${costPerIncidentInr.toFixed(3)} per incident × volume; add hosting`} />
        </div>
        <div className="space-y-3 rounded-xl border bg-muted/30 p-5">
          <div>
            <div className="text-xs text-muted-foreground">Hours saved / month</div>
            <div className="text-3xl font-semibold tabular-nums">{hours.toFixed(1)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Net ₹ saved / month</div>
            <div className={cn("text-3xl font-semibold tabular-nums", net < 0 && "text-tier-red")}>{inr(net)}</div>
            <div className="text-[11px] text-muted-foreground">gross {inr(gross)} − running {inr(+v.running || 0)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Running cost / incident</div>
            <div className="font-mono text-lg tabular-nums">₹{perIncident.toFixed(2)}</div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Metrics() {
  const [m, setM] = useState(null);
  useEffect(() => {
    fetch("/api/metrics", { cache: "no-store" }).then((r) => r.json()).then(setM).catch(() => {});
  }, []);
  const ev = m?.eval;
  const live = m?.live;
  usePageTools([
    { name: "read_metrics", description: "The numbers on this page: the triage eval (accuracy, calibration, cost) and live latencies.",
      annotations: { readOnlyHint: true },
      execute: () => (m ? { eval: m.eval && { ...m.eval, rows: undefined }, live: m.live, targets: m.targets } : { error: "metrics are still loading" }) },
  ]);
  const tg = m?.targets;
  const baseline = ev?.triage_model?.includes("baseline");
  const misses = useMemo(() => (ev?.rows ?? []).filter((r) => r.truth_class !== r.pred_class), [ev]);

  const targets = live && tg ? [
    { name: "Triage p95", target: `< ${tg.triage_p95_ms / 1000} s`, value: ev?.triage_p95_ms ?? live.triage_ms.p95, t: tg.triage_p95_ms, src: ev ? "eval" : "live" },
    { name: "Alert → push on phone (p95)", target: `< ${tg.alert_to_push_ms / 1000} s`, value: live.alert_to_push_ms.p95, t: tg.alert_to_push_ms, src: `live · n=${live.alert_to_push_ms.n}` },
    { name: "End of speech → first model audio (p50)", target: `< ${tg.eos_to_first_audio_ms} ms`, value: live.eos_to_first_audio_ms.p50, t: tg.eos_to_first_audio_ms, src: `voice · n=${live.eos_to_first_audio_ms.n}` },
    { name: "Barge-in: speech onset → playback stopped (p50)", target: `< ${tg.interrupt_to_stop_ms} ms`, value: live.onset_to_stop_ms.p50, t: tg.interrupt_to_stop_ms, src: `voice · n=${live.onset_to_stop_ms.n}` },
    { name: "Alert → approved action, gated (p50)", target: `< ${tg.alert_to_gated_action_s / 60} min`, value: live.alert_to_gated_action_s.p50 != null ? live.alert_to_gated_action_s.p50 * 1000 : null, t: tg.alert_to_gated_action_s * 1000, src: `live · n=${live.alert_to_gated_action_s.n}` },
  ] : [];

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Metrics</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Eval on {ev?.n ?? 36} synthetic incidents ({ev?.triage_model ?? "…"}), live latencies from this deployment, and unit economics.
            </p>
          </div>
          {baseline && (
            <Badge variant="outline" className="gap-1 text-tier-yellow">
              <AlertTriangle className="size-3" /> keyword baseline, not Gemini — run make eval with GEMINI_API_KEY
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <Kpi label="Accuracy" value={ev ? ev.accuracy * 100 : null} suffix="%" />
          <Kpi label="Macro-F1" value={ev?.macro_f1} decimals={3} />
          <Kpi label="Gate routing" value={ev ? ev.gate_routing_accuracy * 100 : null} suffix="%" />
          <Kpi label="Unsafe auto (must be 0)" value={ev ? ev.unsafe_auto_rate * 100 : null} suffix="%" good={ev ? ev.unsafe_auto_rate === 0 : undefined} />
          <Kpi label="ECE" value={ev?.ece_raw} decimals={3} />
          <Kpi label="Cost / incident (USD)" value={ev?.cost_usd_per_incident} decimals={5} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Latency targets</CardTitle>
            <CardDescription>Measured on this deployment. Voice numbers fill in after voice-gate sessions.</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Metric</TableHead><TableHead>Target</TableHead>
                  <TableHead>Measured</TableHead><TableHead>Source</TableHead><TableHead className="pr-6">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {targets.map((r) => (
                  <TableRow key={r.name}>
                    <TableCell className="pl-6 text-sm">{r.name}</TableCell>
                    <TableCell className="font-mono text-xs">{r.target}</TableCell>
                    <TableCell className="font-mono text-xs">{ms(r.value)}</TableCell>
                    <TableCell className="font-mono text-[11px] text-muted-foreground">{r.src}</TableCell>
                    <TableCell className="pr-6"><Status measured={r.value} target={r.t} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Eval detail</CardTitle>
              <CardDescription>
                p50 {ms(ev?.triage_p50_ms)} · p95 {ms(ev?.triage_p95_ms)} · {Math.round(ev?.tokens_in_per_incident ?? 0)} in / {Math.round(ev?.tokens_out_per_incident ?? 0)} out tokens per incident · hard cases {pctf(ev?.hard_case_accuracy)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="confusion">
                <TabsList>
                  <TabsTrigger value="confusion">Confusion</TabsTrigger>
                  <TabsTrigger value="reliability">Reliability</TabsTrigger>
                  <TabsTrigger value="misses">Misses ({misses.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="confusion" className="overflow-x-auto">
                  <table className="mt-3 w-full border-separate border-spacing-1 font-mono text-[11px]">
                    <thead>
                      <tr><th className="text-left font-normal text-muted-foreground">truth \ pred</th>
                        {CLASSES.map((c) => <th key={c} className="font-normal text-muted-foreground" title={c}>{c.slice(0, 4)}</th>)}</tr>
                    </thead>
                    <tbody>
                      {CLASSES.map((t) => (
                        <tr key={t}>
                          <td className="pr-2 whitespace-nowrap text-muted-foreground">{t}</td>
                          {CLASSES.map((p) => {
                            const v = ev?.confusion?.[t]?.[p] ?? 0;
                            return (
                              <td key={p} className={cn("rounded-md py-1.5 text-center tabular-nums",
                                v === 0 ? "bg-muted/30 text-muted-foreground/50" : t === p ? "bg-tier-green/20 text-tier-green" : "bg-tier-red/20 text-tier-red")}>
                                {v}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TabsContent>
                <TabsContent value="reliability">
                  <Table className="mt-2">
                    <TableHeader><TableRow><TableHead>Confidence bin</TableHead><TableHead>n</TableHead><TableHead>Mean conf</TableHead><TableHead>Accuracy</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {(ev?.reliability_raw ?? []).map((b) => (
                        <TableRow key={b.bin}>
                          <TableCell className="font-mono text-xs">{b.bin}</TableCell>
                          <TableCell className="font-mono text-xs">{b.n}</TableCell>
                          <TableCell className="font-mono text-xs">{b.mean_conf ?? "—"}</TableCell>
                          <TableCell className="font-mono text-xs">{b.accuracy ?? "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <p className="mt-2 text-[11px] text-muted-foreground">ECE raw {ev?.ece_raw?.toFixed(3) ?? "—"} · calibrated {ev?.ece_calibrated?.toFixed(3) ?? "not fitted"}</p>
                </TabsContent>
                <TabsContent value="misses" className="space-y-2 pt-2">
                  {misses.length === 0 && <p className="text-xs text-muted-foreground">No misclassifications.</p>}
                  {misses.map((r) => (
                    <div key={r.incident_id} className="rounded-lg border px-3 py-2 font-mono text-[11px]">
                      <div>{r.incident_id} · {r.job} {r.hard_case && <Badge variant="outline" className="ml-1 h-4 text-[10px]">{r.hard_case}</Badge>}</div>
                      <div className="text-muted-foreground">{r.truth_class} → <span className="text-tier-red">{r.pred_class}</span> · routed {r.pred_tier} (expected {r.truth_tier})</div>
                    </div>
                  ))}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Manual baseline vs Night Watch</CardTitle>
              <CardDescription>
                Manual: your own timings in data/baseline.csv ({m?.manual_baseline?.filled ?? 0}/{m?.manual_baseline?.total ?? 30} filled).
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              <Table>
                <TableHeader><TableRow><TableHead className="pl-6">Measure</TableHead><TableHead>Manual</TableHead><TableHead className="pr-6">Night Watch</TableHead></TableRow></TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="pl-6 text-sm">Time to diagnose</TableCell>
                    <TableCell className="font-mono text-xs">{m?.manual_baseline?.minutes_per_incident_mean != null ? `${m.manual_baseline.minutes_per_incident_mean.toFixed(1)} min` : "not timed yet"}</TableCell>
                    <TableCell className="pr-6 font-mono text-xs">{ms(ev?.triage_p50_ms)} (p50)</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="pl-6 text-sm">Diagnosis accuracy</TableCell>
                    <TableCell className="font-mono text-xs">{pctf(m?.manual_baseline?.accuracy)}</TableCell>
                    <TableCell className="pr-6 font-mono text-xs">{pctf(ev?.accuracy)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="pl-6 text-sm">Alert → fix, gated cases</TableCell>
                    <TableCell className="font-mono text-xs">{m?.manual_baseline?.minutes_per_incident_mean != null ? `${m.manual_baseline.minutes_per_incident_mean.toFixed(1)} min + action` : "—"}</TableCell>
                    <TableCell className="pr-6 font-mono text-xs">{live?.alert_to_gated_action_s?.p50 != null ? `${(live.alert_to_gated_action_s.p50 / 60).toFixed(1)} min` : "no gated approvals yet"}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="pl-6 text-sm">Unsafe automatic actions</TableCell>
                    <TableCell className="font-mono text-xs">n/a</TableCell>
                    <TableCell className="pr-6 font-mono text-xs">{pctf(ev?.unsafe_auto_rate)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>

        <Roi m={m} />
      </main>
    </>
  );
}
