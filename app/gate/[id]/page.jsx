"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site-header";
import { IncidentCard } from "@/components/incident-card";
import { VoicePanel } from "@/components/voice-panel";

export default function GateScreen() {
  const { id } = useParams();
  const [inc, setInc] = useState(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => fetch(`/api/incidents/${id}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject())).then(setInc).catch(() => setMissing(true)), [id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [load]);

  // On-screen fallback: same server rules, audited as human:button.
  const decide = async (incId, body) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/incidents/${incId}/decision`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail);
      setInc(data);
      toast.success(`${incId} ${body.choice === "approve" ? "approved" : body.choice === "hold" ? "held" : "escalated"}`);
    } catch (e) {
      toast.error(e.message);
    }
    setBusy(false);
  };

  const waiting = inc && (inc.state === "GATE" || inc.state === "HELD");
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-md space-y-4 px-4 py-5">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/gate"><ArrowLeft /> All waiting</Link>
        </Button>
        {missing && <p className="text-sm text-muted-foreground">Incident {id} not found.</p>}
        {inc && (
          <>
            <VoicePanel mode="gate" incidentId={inc.id} disabled={!waiting} onDecided={load}
              idleTitle={waiting ? "Start voice gate" : `Incident is ${inc.state}`}
              idleHint={waiting ? "Night Watch summarises in ≤20 s. Interrupt any time. Approval needs the confirm phrase."
                : "Nothing to decide here."} />
            <IncidentCard inc={inc} onDecide={decide} busy={busy} showGateLink={false} />
          </>
        )}
      </main>
    </>
  );
}
