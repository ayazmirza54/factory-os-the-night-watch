"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MoonStar } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AnimatedShinyText } from "@/components/ui/animated-shiny-text";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ThemeToggle } from "@/components/theme-toggle";
import { LangToggle } from "@/components/lang-toggle";
import { startAutopilot, useAutopilotStatus } from "@/components/autopilot";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/line", label: "Office Line" },
  { href: "/", label: "Control Room" },
  { href: "/gate", label: "Gate" },
  { href: "/briefing", label: "Briefing" },
  { href: "/metrics", label: "Metrics" },
];

function LiveBadge() {
  const [live, setLive] = useState(null);
  useEffect(() => {
    const load = () => fetch("/api/metrics/live", { cache: "no-store" }).then((r) => r.json()).then(setLive).catch(() => {});
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);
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

function AutopilotButton() {
  const status = useAutopilotStatus();
  const on = status === "live" || status === "connecting";
  return (
    <button onClick={startAutopilot} disabled={on} aria-label={on ? "Autopilot is on" : "Start Autopilot"}
      className="flex h-8 items-center gap-1.5 rounded-full bg-foreground px-3 text-xs font-semibold text-background transition hover:opacity-90 disabled:opacity-80">
      <span className={cn("size-1.5 rounded-full", on ? "animate-pulse bg-tier-green" : "bg-background/60")} />
      {on ? "Autopilot on" : "Autopilot"}
    </button>
  );
}

export function SiteHeader({ children }) {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b bg-background/70 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
        <Link href="/" className="flex items-center gap-2">
          <div className="grid size-7 place-items-center rounded-md bg-foreground text-background">
            <MoonStar className="size-4" />
          </div>
          <span className="hidden whitespace-nowrap text-sm font-semibold tracking-tight sm:inline frost:[font-family:var(--font-heading)] frost:tracking-widest frost:uppercase">Night Watch</span>
        </Link>
        <span className="hidden text-muted-foreground/50 lg:inline">/</span>
        <span className="hidden truncate font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground lg:inline">
          <span className="frost:hidden">The Office Line · 09:00</span>
          <span className="hidden frost:inline">The Watch · Nightfall</span>
        </span>
        <div className="ml-auto flex items-center gap-2">
          <AutopilotButton />
          <span className="hidden md:contents"><LiveBadge /></span>
          <LangToggle />
          <ThemeToggle />
          {children}
        </div>
      </div>
      <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-3 pb-2" aria-label="Main">
        {NAV.map((n) => {
          const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
              className={cn("whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition",
                active ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {n.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
