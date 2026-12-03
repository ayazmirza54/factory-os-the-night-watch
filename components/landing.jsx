"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

// Steps forward every `ms`, unless the visitor asked for less motion.
function useTicker(n, ms) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((v) => (v + 1) % n), ms);
    return () => clearInterval(t);
  }, [n, ms]);
  return [i, setI];
}

function Window({ title, children, className }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-black/10 bg-white shadow-[0_30px_80px_-30px_rgba(20,30,70,.45)]", className)}>
      <div className="flex h-8 items-center gap-1.5 border-b border-black/5 bg-zinc-50 px-3">
        {[0, 1, 2].map((k) => <span key={k} className="size-2 rounded-full bg-zinc-300" />)}
        <span className="mx-auto pr-8 text-[11px] text-zinc-500">{title}</span>
      </div>
      {children}
    </div>
  );
}

/* ---------- "Start with incidents, stations and voice" ---------- */

const SHOWCASE = [
  { word: "incidents", color: "text-[#3b5bdb]", tab: "Control Room", img: "control-queue", alt: "The Control Room: incidents sorted green, yellow and red by risk" },
  { word: "stations", color: "text-[#c2410c]", tab: "Office Line", img: "line-nightwatch", alt: "The Office Line: seven stations with a gate at each" },
  { word: "voice", color: "text-[#9333ea]", tab: "Autopilot", img: "autopilot-hero", alt: "Autopilot: run the factory by voice" },
  { word: "real errors", color: "text-[#0e7490]", tab: "FactoryChat", img: "chat-thread", alt: "FactoryChat: a pasted error, triaged with a suggested fix" },
];

export function Showcase() {
  const [i, setI] = useTicker(SHOWCASE.length, 4200);
  const s = SHOWCASE[i];
  return (
    <>
      <h2 className="mx-auto max-w-3xl text-center text-4xl font-medium tracking-tight text-balance text-zinc-900 sm:text-5xl">
        Start with ready-made{" "}
        {SHOWCASE.slice(0, 3).map((x, k) => (
          <span key={x.word}>
            <span className={cn("transition-colors duration-500", i === k ? x.color : "text-zinc-900")}>{x.word}</span>
            {k === 0 ? ", " : k === 1 ? " and " : ""}
          </span>
        ))}
        , or <span className={cn("transition-colors duration-500", i === 3 ? s.color : "text-zinc-900")}>paste your own error</span>
      </h2>
      <div className="mt-8 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Product tour">
        {SHOWCASE.map((x, k) => (
          <button key={x.tab} role="tab" aria-selected={i === k} onClick={() => setI(k)}
            className={cn("rounded-full px-4 py-1.5 text-sm transition",
              i === k ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 ring-1 ring-black/10 hover:text-zinc-900")}>
            {x.tab}
          </button>
        ))}
      </div>
      <div className="relative mx-auto mt-10 max-w-5xl">
        <Window title={s.tab} className="relative z-10">
          {/* every shot stays mounted so switching tabs never flashes */}
          <div className="relative aspect-video">
            {SHOWCASE.map((x, k) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={x.img} src={`/landing/${x.img}.webp`} alt={x.alt} loading={k ? "lazy" : "eager"}
                className={cn("absolute inset-0 size-full object-cover transition-opacity duration-700", i === k ? "opacity-100" : "opacity-0")} />
            ))}
          </div>
        </Window>
        <Window title="Gate" className="absolute -left-36 top-20 hidden w-64 -rotate-3 xl:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/gate.webp" alt="" loading="lazy" className="aspect-video w-full object-cover" />
        </Window>
        <Window title="Metrics" className="absolute -right-36 bottom-12 hidden w-64 rotate-3 xl:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/metrics-top.webp" alt="" loading="lazy" className="aspect-video w-full object-cover" />
        </Window>
      </div>
    </>
  );
}

/* ---------- the incident pipeline, playing on a loop ---------- */

const STEPS = [
  { name: "Reader", does: "Reads all 658 log lines" },
  { name: "Triager", does: "Quotes the evidence word for word" },
  { name: "Gate", does: "Scores the risk. Not AI." },
  { name: "You", does: "Approve by voice or button" },
];
const LOG = [
  "03:07:11 CDR_DAILY_LOAD start partition=2026-12-03",
  "03:07:42 WARN pool wait 9.8s (198/200 in use)",
  "03:07:58 ERROR could not acquire connection: pool exhausted 200/200",
  "03:07:58 FATAL job aborted after 3 retries",
];
const HANDOFFS = [
  { at: 1, where: "#oncall", what: "NW-0003 · DB timeout · YELLOW", side: "left-0 top-6" },
  { at: 2, where: "Owning team", what: "Diagnosis pack: pool exhausted 200/200", side: "right-0 top-6" },
  { at: 3, where: "Audit log", what: "Entry #148 · hash-chained", side: "left-0 bottom-10" },
  { at: 4, where: "Autopilot", what: "“Confirm rerun.” Done by voice.", side: "right-0 bottom-10" },
];

function Handoff({ h, done, className }) {
  return (
    <div className={cn("w-64 rounded-xl p-3 text-white shadow-lg transition-colors duration-500", done ? "bg-[#1e2a5a]" : "bg-[#1e2a5a]/70", className)}>
      <div className="flex items-center gap-2 text-xs font-medium">
        <span className="grid size-5 place-items-center rounded bg-white/15 text-[10px]">#</span>{h.where}
      </div>
      <p className={cn("mt-1.5 text-xs", done ? "text-white" : "text-white/60")}>
        {done ? h.what : <span className="inline-flex items-center gap-1.5"><span className="size-1.5 animate-pulse rounded-full bg-amber-300" />Waiting for Night Watch…</span>}
      </p>
    </div>
  );
}

export function Pipeline() {
  const [t] = useTicker(6, 1800); // 0 = idle, 1..4 = steps done, 5 = hold
  const step = Math.min(t, 4);
  return (
    <div className="relative mx-auto max-w-6xl lg:px-72 lg:py-4">
      {HANDOFFS.map((h) => <Handoff key={h.where} h={h} done={step >= h.at} className={cn("absolute hidden lg:block", h.side)} />)}
      <Window title="Night Watch">
        <div className="p-5 text-zinc-900">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">Incident triage</span>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium",
              step >= 4 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>
              {step >= 4 ? "Approved" : "Running"}
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">4 steps · CDR_DAILY_LOAD failed at 03:07 · {step} of 4 done</p>
          <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {STEPS.map((s, k) => (
              <li key={s.name} className={cn("rounded-lg border px-3 py-2 transition-colors duration-500",
                step > k ? "border-emerald-200 bg-emerald-50" : step === k ? "border-amber-300 bg-amber-50" : "border-zinc-200 bg-zinc-50")}>
                <div className="text-xs font-medium">{s.name}</div>
                <div className="mt-0.5 text-[11px] leading-snug text-zinc-500">{s.does}</div>
              </li>
            ))}
          </ol>
          <pre className="mt-4 overflow-x-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-400">
            {LOG.map((l, k) => (
              <div key={l} className={cn("transition-colors duration-500", k === 2 && step >= 2 && "rounded bg-amber-400/20 text-amber-200")}>{l}</div>
            ))}
          </pre>
          <div className="mt-4 rounded-lg border border-zinc-200 p-3 text-sm">
            {step < 2 ? <span className="text-zinc-400">Reading the failure…</span> : (
              <>
                <span className="font-medium">DB timeout</span> · risk <span className="font-medium text-amber-600">MEDIUM</span>
                {step >= 3 ? " · the gate holds it for a person: proposed fix is a rerun with a smaller pool." : " · scoring the risk…"}
              </>
            )}
          </div>
        </div>
      </Window>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:hidden">
        {HANDOFFS.map((h) => <Handoff key={h.where} h={h} done={step >= h.at} className="w-full" />)}
      </div>
    </div>
  );
}
