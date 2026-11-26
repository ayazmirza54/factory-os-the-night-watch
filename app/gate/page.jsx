"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, ShieldCheck } from "lucide-react";

import { Card } from "@/components/ui/card";
import { SiteHeader } from "@/components/site-header";
import { PushToggle } from "@/components/push-toggle";
import { TIER, tierOf, clock } from "@/components/incident-card";
import { cn } from "@/lib/utils";

export default function GateInbox() {
  const [items, setItems] = useState(null);
  useEffect(() => {
    const load = () => fetch("/api/incidents", { cache: "no-store" }).then((r) => r.json())
      .then((all) => setItems(all.filter((i) => i.state === "GATE" || i.state === "HELD"))).catch(() => setItems([]));
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-md space-y-5 px-4 py-6">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Gate</h1>
            <p className="mt-1 text-sm text-muted-foreground">Incidents waiting for your decision.</p>
          </div>
          <PushToggle />
        </div>
        {items === null ? null : items.length === 0 ? (
          <div className="grid place-items-center rounded-xl border border-dashed py-16 text-center">
            <ShieldCheck className="size-5 text-tier-green" />
            <p className="mt-3 text-sm font-medium">Nothing waiting</p>
            <p className="mt-1 text-xs text-muted-foreground">Enable alerts and you'll get a push when something needs you.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((i) => {
              const t = TIER[tierOf(i)];
              return (
                <Link key={i.id} href={`/gate/${i.id}`}>
                  <Card className="flex-row items-center gap-3 px-4 py-3 transition hover:bg-muted/40">
                    <span className={cn("size-2 shrink-0 rounded-full", t.bg)} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-sm font-medium">{i.job}</div>
                      <div className="truncate font-mono text-[11px] text-muted-foreground">
                        {i.decision?.failure_class} · P={i.gate.confidence.toFixed(2)} · {i.decision?.proposed_action}
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px] text-muted-foreground">
                      <div className={t.text}>{i.state}</div>
                      <div>{clock(i.timeline.alert_received)}</div>
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}
