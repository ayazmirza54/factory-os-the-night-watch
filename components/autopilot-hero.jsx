"use client";
import { Radio, ShieldCheck } from "lucide-react";

import { BorderBeam } from "@/components/ui/border-beam";
import { AnimatedShinyText } from "@/components/ui/animated-shiny-text";
import { startAutopilot, useAutopilotStatus } from "@/components/autopilot";
import { cn } from "@/lib/utils";

const EXAMPLES = ["What needs me?", "Show me the Test Gate", "Feed invoice IV-02", "Rerun it, confirm rerun", "How do I fix this EC2 error?"];

// The hero feature, front and centre: one voice session that runs the whole factory.
export function AutopilotHero() {
  const status = useAutopilotStatus();
  const on = status === "live" || status === "connecting";
  return (
    <section aria-label="Autopilot" className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-card via-card to-background p-5 sm:p-6">
      <BorderBeam size={160} duration={9} colorFrom="#ff7a1a" colorTo="#5b8cff" />
      <div className="flex flex-row items-center gap-4 md:gap-5">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px]">
            <span className={cn("size-1.5 rounded-full", on ? "animate-pulse bg-tier-green" : "bg-tier-yellow")} />
            <AnimatedShinyText className="mx-0 text-[11px] font-medium">{on ? "Autopilot is on" : "New · Autopilot"}</AnimatedShinyText>
          </div>
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Run the whole factory by voice.</h2>
          <p className="hidden max-w-2xl text-sm text-muted-foreground sm:block">
            Ask what needs you, jump to any station, feed the line, research fixes and approve work, across all seven
            stations, in English or Hindi, without touching the screen.
          </p>
          <ul className="hidden flex-wrap gap-1.5 sm:flex" aria-label="Things to say">
            {EXAMPLES.map((e) => (
              <li key={e} className="rounded-full border bg-background/50 px-2.5 py-1 font-mono text-[11px] text-muted-foreground">“{e}”</li>
            ))}
          </ul>
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5 text-tier-green" /> Approvals still need your own confirm phrase, checked on the server. Every action is audited.
          </p>
        </div>
        <button onClick={startAutopilot} disabled={on} aria-label={on ? "Autopilot is on" : "Start Autopilot"}
          className="group relative grid size-20 shrink-0 place-items-center self-center rounded-full bg-foreground text-background shadow-2xl transition hover:scale-105 disabled:opacity-60 sm:size-28 md:size-32">
          {!on && <span className="absolute inset-0 animate-ping rounded-full bg-foreground/20 motion-reduce:hidden" />}
          <span className="relative flex flex-col items-center gap-1">
            <Radio className="size-6 sm:size-8" />
            <span className="text-xs font-semibold">{on ? "Listening" : "Start"}</span>
          </span>
        </button>
      </div>
    </section>
  );
}
