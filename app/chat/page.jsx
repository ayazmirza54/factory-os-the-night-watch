"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUpRight, Check, ChevronRight, Loader2, Lock, MessageSquarePlus, Mic, Send, Siren, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LogoMark } from "@/components/logo";
import { SiteHeader } from "@/components/site-header";
import { VoicePanel } from "@/components/voice-panel";
import { useLang } from "@/components/lang-toggle";
import { api } from "@/lib/live";
import { cn } from "@/lib/utils";
import { obj, usePageTools } from "@/lib/webmcp";

const EXAMPLES = [
  { label: "Redshift COPY rejected rows", job: "RS_DAILY_MART", text: "Nightly RS_DAILY_MART load failed at 02:10.\nERROR: Load into table 'daily_txn' failed. Check 'stl_load_errors' system table for details.\nstl_load_errors: 18234 rows, colname=txn_amount, err_reason='Invalid digit, Value 'N', Pos 0, Type: Decimal'" },
  { label: "EC2 won't start", job: "ABI_GL_LOAD", text: "Our Ab Initio host won't start this morning.\nERROR [provision] An error occurred (InsufficientInstanceCapacity) when calling the StartInstances operation: We currently do not have sufficient r5.4xlarge capacity in the Availability Zone you requested (ap-south-1a)." },
  { label: "DB connections exhausted", job: "CDR_DAILY_LOAD", text: "CDR load keeps failing on the last step.\nERROR [load] OperationalError: connection to server at \"db-prod\" port 5432 timed out after 30000 ms\nERROR [load] pool exhausted: 200/200 connections in use" },
  { label: "S3 AccessDenied", job: "ABI_CUSTOMER_360", text: "Extract step fails since yesterday evening.\nERROR [extract] An error occurred (AccessDenied) when calling the GetObject operation: User: arn:aws:sts::123456789012:assumed-role/batch-role/i-0abc is not authorized to perform: s3:GetObject" },
];
const TONE = { GATE: "text-tier-yellow", HELD: "text-tier-teal", HUMAN: "text-tier-red", DONE: "text-tier-green", TRIAGING: "text-muted-foreground" };
const ROUTE = (inc) => ({ GATE: "Waiting for you: apply the fix, then mark it fixed", HELD: `Held until ${inc.held_until ?? "?"}`,
  HUMAN: `Escalated to ${inc.routed_to ?? "the owner"}`, DONE: "Fixed", TRIAGING: "Triaging…" }[inc.state]);

// Model text -> safe React: **bold** and `code` only, never raw HTML.
function Rich({ text }) {
  return text.split("\n").map((line, i) => (
    <p key={i} className={cn(!line.trim() && "h-2")}>
      {line.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, k) =>
        part.startsWith("**") ? <strong key={k}>{part.slice(2, -2)}</strong>
          : part.startsWith("`") ? <code key={k} className="rounded bg-muted px-1 font-mono text-[12px]">{part.slice(1, -1)}</code>
            : part)}
    </p>
  ));
}

function Track({ inc }) {
  const steps = ["Reported", "Triage", "Gate", "Person", "Fixed"];
  const at = inc.state === "TRIAGING" ? 1 : inc.state === "DONE" ? 4 : 3;
  return (
    <ol className="flex flex-wrap items-center gap-y-1 font-mono text-[10px]" aria-label={`Now at ${steps[at]}`}>
      {steps.map((s, k) => (
        <li key={s} className="flex items-center">
          {k > 0 && <ChevronRight aria-hidden className="mx-0.5 size-3 text-muted-foreground/50" />}
          <span className={cn("rounded border px-1.5 py-0.5", k === at ? cn("font-semibold border-current", TONE[inc.state])
            : k < at ? "border-transparent bg-muted text-muted-foreground" : "border-dashed text-muted-foreground/40")}>
            {k === at ? "▶ " : k < at ? "✓ " : ""}{s}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Bot({ children }) {
  return (
    <div className="flex gap-3">
      <LogoMark className="mt-0.5 size-7 shrink-0" />
      <div className="min-w-0 flex-1 space-y-2 rounded-2xl rounded-tl-sm border bg-card px-4 py-3 text-sm">{children}</div>
    </div>
  );
}
function Me({ children, mono }) {
  return (
    <div className="flex justify-end">
      <div className={cn("max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-tr-sm bg-foreground px-4 py-3 text-sm text-background",
        mono && "font-mono text-[12px]")}>{children}</div>
    </div>
  );
}
const Sources = ({ list }) => list?.length ? (
  <div className="flex flex-wrap gap-1.5 pt-1">
    {list.map((s, i) => (
      <a key={i} href={s.uri} target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground">
        {s.title} <ArrowUpRight className="size-3" />
      </a>
    ))}
  </div>
) : null;

function Thread({ inc, onChange }) {
  const lang = useLang();
  const d = inc.decision;
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(null);
  const [voice, setVoice] = useState(false);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [inc.chat?.length, inc.suggestion]);

  const act = async (what, fn) => {
    setBusy(what);
    try { onChange(await fn()); } catch (e) { toast.error(e.message); }
    setBusy(null);
  };
  const ask = (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    const text = q; setQ("");
    act("ask", () => api(`/chat/${inc.id}/message`, { text }));
  };
  const decide = (choice) => act(choice, () => api(`/incidents/${inc.id}/decision`, { choice }));
  const open = inc.state !== "DONE";

  return (
    <div className="space-y-4">
      <Me mono>{inc.report.text}</Me>
      {inc.report.text.includes("[REDACTED") && (
        <p className="flex items-center justify-end gap-1 text-[11px] text-muted-foreground"><Lock className="size-3" /> secrets were removed before anything was stored or sent to a model</p>
      )}

      <Bot>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-semibold">{inc.id}</span>
          {d && <Badge variant="outline" className="font-mono text-[10px]">{d.failure_class}</Badge>}
          {d && <Badge variant="outline" className="font-mono text-[10px]">risk {d.risk}</Badge>}
          {inc.report.systems.map((s) => <Badge key={s} variant="secondary" className="text-[10px]">{s}</Badge>)}
          {inc.gate && <span className="ml-auto font-mono text-[10px] text-muted-foreground">P={inc.gate.confidence.toFixed(2)}</span>}
        </div>
        {d && <p lang={lang}>{lang === "hi" && d.summary_hi ? d.summary_hi : d.summary_en}</p>}
        {d?.evidence?.length > 0 && (
          <div className="space-y-1">
            <div className="text-[11px] text-muted-foreground">Evidence, quoted from your report:</div>
            {d.evidence.slice(0, 3).map((e, i) => <div key={i} className="truncate rounded bg-muted/60 px-2 py-1 font-mono text-[11px]">{e.text}</div>)}
          </div>
        )}
        <Track inc={inc} />
        <p className={cn("text-xs font-medium", TONE[inc.state])}>{ROUTE(inc)}</p>
        <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
          <Link href="/line?station=nightwatch" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">On the Office Line <ArrowUpRight className="size-3" /></Link>
          <Link href="/control" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">In the Control Room <ArrowUpRight className="size-3" /></Link>
        </div>
      </Bot>

      <Bot>
        <div className="flex items-center gap-1.5 text-xs font-medium"><Sparkles className="size-3.5 text-tier-yellow" /> Suggested fix</div>
        {inc.suggestion ? (
          <><div className="space-y-1 text-sm leading-relaxed"><Rich text={inc.suggestion.text} /></div><Sources list={inc.suggestion.sources} />
            <div className="font-mono text-[10px] text-muted-foreground/70">{inc.suggestion.model} · you run the commands, FactoryChat never does</div></>
        ) : <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Researching a fix…</p>}
      </Bot>

      {(inc.chat ?? []).map((m, i) => m.role === "engineer"
        ? <Me key={i}>{m.text}</Me>
        : <Bot key={i}><div className="space-y-1 leading-relaxed"><Rich text={m.text} /></div><Sources list={m.sources} /></Bot>)}
      {busy === "ask" && <Bot><p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Thinking…</p></Bot>}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={voice ? "secondary" : "outline"} onClick={() => setVoice(!voice)} disabled={!open}><Mic /> {voice ? "Hide voice" : "Talk it through"}</Button>
        {open && <Button size="sm" onClick={() => decide("approve")} disabled={!!busy}><Check /> Mark fixed</Button>}
        {open && inc.state !== "HUMAN" && <Button size="sm" variant="outline" onClick={() => decide("escalate")} disabled={!!busy}><Siren /> Escalate</Button>}
      </div>
      {voice && open && (
        <VoicePanel mode={inc.state === "GATE" || inc.state === "HELD" ? "gate" : "resolution"} incidentId={inc.id} wave
          idleTitle={`Talk through ${inc.id}`} idleHint="Night Watch walks you through the fix. Say “haan confirm” or the action's confirm phrase once it's fixed."
          onDecided={() => api(`/incidents/${inc.id}`).then(onChange)} />
      )}

      <form onSubmit={ask} className="flex gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask a follow-up: “Is it safe to raise MAXERROR?”" maxLength={2000} aria-label="Ask FactoryChat a follow-up" />
        <Button type="submit" disabled={!q.trim() || !!busy} aria-label="Send"><Send /></Button>
      </form>
      <div ref={end} />
    </div>
  );
}

export default function FactoryChat() {
  const [list, setList] = useState([]);
  const [sel, setSel] = useState(null);
  const [text, setText] = useState("");
  const [job, setJob] = useState("");
  const [stage, setStage] = useState(null); // null | triage | suggest

  const refresh = useCallback(() => api("/chat").then(setList).catch(() => {}), []);
  useEffect(() => { refresh(); const t = setInterval(refresh, 4000); return () => clearInterval(t); }, [refresh]);
  const current = list.find((i) => i.id === sel);
  const upsert = (inc) => setList((l) => [inc, ...l.filter((i) => i.id !== inc.id)]);

  // Report -> triage -> suggested fix, on screen. Used by the form and by the report_incident WebMCP tool.
  const report = async (body, jobName) => {
    setStage("triage");
    try {
      const inc = await api("/chat/report", { text: body, job: jobName || null });
      upsert(inc); setSel(inc.id);
      setStage("suggest");
      const done = await api(`/chat/${inc.id}/suggest`, {});
      upsert(done);
      return done;
    } finally {
      setStage(null);
    }
  };
  const submit = async (e) => {
    e.preventDefault();
    try { await report(text, job); setText(""); setJob(""); } catch (err) { toast.error(err.message); }
  };

  // WebMCP: FactoryChat as tools, for Autopilot and browser agents. Secrets are redacted server-side; nothing is executed.
  usePageTools([
    { name: "report_incident", description: "Open a real incident from a description and the pasted error. FactoryChat redacts "
        + "secrets, triages and categorises it, puts it on the Office Line and suggests a fix. Nothing is executed.",
      inputSchema: obj({ description: { type: "string", description: "What went wrong, with the error text" },
        job: { type: "string", description: "Job or system name, if known" } }, ["description"]),
      annotations: { consequentialHint: true },
      execute: async ({ description, job: j }) => {
        if (!String(description ?? "").trim()) return { error: "describe the problem first" };
        const inc = await report(String(description), j ? String(j) : null);
        return { ok: true, incident: { id: inc.id, class: inc.decision?.failure_class, summary: inc.decision?.summary_en, tier: inc.gate?.tier,
          suggested_fix: inc.suggestion?.text } };
      } },
    { name: "list_reported_incidents", description: "Incidents reported through FactoryChat, newest first.",
      annotations: { readOnlyHint: true },
      execute: () => ({ incidents: list.map((i) => ({ id: i.id, state: i.state, class: i.decision?.failure_class, summary: i.decision?.summary_en })) }) },
  ]);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            FactoryChat <Badge variant="outline" className="gap-1 font-normal"><span className="size-1.5 rounded-full bg-tier-green" /> 24x7</Badge>
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Describe a real problem in your own words and paste the error. FactoryChat opens an incident, categorises and triages it,
            puts it on the Office Line, researches a fix and talks it through with you, by text or voice.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
          <aside className="min-w-0 space-y-2">
            <Button variant={sel ? "outline" : "secondary"} className="w-full justify-start" onClick={() => setSel(null)}><MessageSquarePlus /> New issue</Button>
            {list.map((i) => (
              <button key={i.id} onClick={() => setSel(i.id)}
                className={cn("w-full rounded-lg border px-3 py-2 text-left transition hover:bg-muted/40", sel === i.id && "border-foreground/40 bg-muted/40")}>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="font-semibold">{i.id}</span><span className={TONE[i.state]}>● {i.state === "HUMAN" ? "ESCALATED" : i.state === "GATE" ? "OPEN" : i.state}</span>
                </div>
                <div className="truncate text-sm">{i.report.text.split("\n")[0]}</div>
                <div className="truncate font-mono text-[10px] text-muted-foreground">{i.decision?.failure_class ?? "…"} · {i.report.systems.join(", ")}</div>
              </button>
            ))}
            {list.length === 0 && <p className="px-1 text-xs text-muted-foreground">Your reported incidents appear here.</p>}
          </aside>

          <Card className="min-w-0 gap-0 p-4 sm:p-6">
            {current ? <Thread inc={current} onChange={upsert} /> : (
              <form onSubmit={submit} className="space-y-4">
                <Bot>
                  <p>Hi, I'm FactoryChat. What's broken? Tell me what you saw and paste the error lines. I'll open an incident,
                    triage it and suggest a fix. Passwords, keys and tokens are removed automatically.</p>
                </Bot>
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} maxLength={20000} required minLength={10}
                  placeholder={"e.g. Nightly load failed at 02:10.\nERROR: Load into table 'daily_txn' failed…"}
                  aria-label="Describe the issue and paste error lines"
                  className="w-full resize-y rounded-xl border bg-background/60 p-3 font-mono text-[13px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50" />
                <div className="flex flex-wrap items-center gap-2">
                  <Input value={job} onChange={(e) => setJob(e.target.value)} placeholder="Job or system name (optional)" maxLength={60}
                    className="max-w-xs font-mono text-xs" aria-label="Job or system name" />
                  <Button type="submit" disabled={text.trim().length < 10 || !!stage} className="ml-auto">
                    {stage ? <Loader2 className="animate-spin" /> : <Send />}
                    {stage === "triage" ? "Triaging…" : stage === "suggest" ? "Researching a fix…" : "Open incident"}
                  </Button>
                </div>
                <div>
                  <div className="mb-1.5 text-[11px] text-muted-foreground">Or try one:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {EXAMPLES.map((x) => (
                      <button type="button" key={x.label} onClick={() => { setText(x.text); setJob(x.job); }}
                        className="rounded-full border bg-background/50 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground">{x.label}</button>
                    ))}
                  </div>
                </div>
              </form>
            )}
          </Card>
        </div>
      </main>
    </>
  );
}
