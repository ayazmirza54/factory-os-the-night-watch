"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Mic, PhoneOff, Radio, Wrench } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useLang } from "@/components/lang-toggle";
import { VoiceWave } from "@/components/voice-wave";
import { LiveVoice } from "@/lib/live";
import { cn } from "@/lib/utils";

// Autopilot: one voice session that operates the whole Factory OS. Lives in the root layout, so it keeps
// running while it moves you between pages. Approvals still need your own confirm phrase (checked on the server).

const STATIONS = ["inbox", "drafting", "minutes", "numbers", "forge", "testgate", "nightwatch"];
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const TOOL_LABEL = {
  list_open_work: "checking open work", get_line_item: "reading a work order", get_incident_details: "reading an incident",
  list_inputs: "listing inputs", feed_station: "feeding the line", decide_line_item: "deciding a work order",
  decide_incident: "deciding an incident", open_page: "opening a page", search_web: "searching the web",
  read_manual: "reading a manual",
};

export function Autopilot() {
  const router = useRouter();
  const lang = useLang();
  const voice = useRef(null);
  const audio = useRef({});
  const [status, setStatus] = useState("idle"); // idle | connecting | live | ended
  const [speaking, setSpeaking] = useState(false);
  const [userTalking, setUserTalking] = useState(false);
  const [said, setSaid] = useState({ user: "", model: "" });
  const [doing, setDoing] = useState(null);
  const [left, setLeft] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => () => { voice.current?.stop("left the app"); }, []);
  useEffect(() => {
    if (status !== "live" || left == null) return;
    const t = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => clearInterval(t);
  }, [status, left == null]); // eslint-disable-line react-hooks/exhaustive-deps

  const openPage = async ({ page, station, incident_id: id }) => {
    const st = STATIONS.includes(station) ? station : null;
    const inc = /^NW-\d{4}$/.test(id || "") ? id : null;
    const path = { office_line: st ? `/line?station=${st}` : "/line", control_room: "/", gate: inc ? `/gate/${inc}` : "/gate",
      briefing: "/briefing", metrics: "/metrics" }[page];
    if (!path) return { error: `unknown page ${page}` };
    router.push(path);
    if (st) window.dispatchEvent(new CustomEvent("nw-station", { detail: st })); // already on /line: switch the bay
    return { ok: true, showing: path };
  };

  const start = async () => {
    setError(null);
    setSaid({ user: "", model: "" });
    const v = new LiveVoice({
      mode: "autopilot", lang, clientTools: { open_page: openPage },
      onEvent: (e) => {
        if (e.type === "status") setStatus(e.status);
        if (e.type === "started") setLeft(e.capS);
        if (e.type === "speaking") setSpeaking(e.on);
        if (e.type === "vad") setUserTalking(e.speaking);
        if (e.type === "partial") setSaid((s) => ({ ...s, [e.role]: e.text }));
        if (e.type === "tool") setDoing(e.status === "running" ? TOOL_LABEL[e.name] ?? e.name : null);
        if (e.type === "tool" && e.status === "done" && e.response?.refused) toast.warning(`Not approved: ${e.response.refused}`);
        if (e.type === "tool" && e.status === "done" && e.response?.ok && e.name.startsWith("decide_")) toast.success("Done by voice");
        if (e.type === "error") setError(e.message);
      },
    });
    voice.current = v;
    try {
      await v.start();
    } catch (e) {
      await v.stop("failed to start");
      setError(e.message);
      setStatus("idle");
    }
  };
  const stop = () => voice.current?.stop("ended by engineer");

  const live = status === "live";
  const open = live || status === "connecting";
  audio.current = { live, speaking, userTalking, voice: voice.current };

  if (!open) {
    return (
      <div className="fixed bottom-4 left-4 z-50 flex flex-col items-start gap-2">
        {error && <p role="alert" className="max-w-72 rounded-md border bg-card px-3 py-2 text-xs text-destructive">{error}</p>}
        <Button onClick={start} className="h-11 gap-2 rounded-full px-4 shadow-lg" aria-label="Start Autopilot: run Factory OS by voice">
          <Radio /> Autopilot
        </Button>
      </div>
    );
  }

  return (
    <section aria-label="Autopilot" aria-live="polite"
      className="fixed bottom-4 left-4 z-50 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-2xl border bg-card shadow-2xl">
      <div className="relative h-28 touch-none bg-gradient-to-b from-card to-background">
        <VoiceWave audio={audio} />
        <div className="relative z-10 flex items-center gap-2 px-4 pt-3">
          <span className={cn("grid size-7 place-items-center rounded-full border",
            speaking ? "border-tier-yellow" : userTalking ? "border-tier-green" : "border-border")}>
            {status === "connecting" ? <Loader2 className="size-3.5 animate-spin" /> : <Mic className="size-3.5" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">Autopilot</div>
            <div className="truncate text-[11px] text-muted-foreground">
              {status === "connecting" ? "Connecting…" : speaking ? "Speaking: talk to interrupt" : userTalking ? "Listening…" : "Listening"}
            </div>
          </div>
          {left != null && <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{fmt(left)}</span>}
          <Button size="icon-sm" variant="ghost" onClick={stop} aria-label="End Autopilot"><PhoneOff /></Button>
        </div>
      </div>
      <div className="space-y-1.5 border-t px-4 py-3 text-xs">
        {doing && <p className="flex items-center gap-1.5 font-mono text-[11px] text-tier-yellow"><Wrench className="size-3" /> {doing}…</p>}
        {said.user && <p className="line-clamp-2 text-right text-muted-foreground">“{said.user}”</p>}
        {said.model && <p className="line-clamp-3">{said.model}</p>}
        {!said.user && !said.model && !doing && (
          <p className="text-muted-foreground">Try: “What needs me?” · “Open the Test Gate” · “Feed invoice IV-02” · “Approve it, confirm approve”</p>
        )}
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
    </section>
  );
}
