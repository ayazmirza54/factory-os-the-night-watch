"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, MicOff, PhoneOff, Wrench } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Ripple } from "@/components/ui/ripple";
import { LiveVoice } from "@/lib/live";
import { useLang } from "@/components/lang-toggle";
import { VoiceWave } from "@/components/voice-wave";
import { cn } from "@/lib/utils";

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function VoicePanel({ mode, incidentId, disabled, idleTitle, idleHint, onDecided, wave = false }) {
  const voice = useRef(null);
  const lang = useLang();
  const [status, setStatus] = useState("idle"); // idle | connecting | live | ended
  const [speaking, setSpeaking] = useState(false); // model audio playing
  const [userTalking, setUserTalking] = useState(false);
  const [ptt, setPtt] = useState(false);
  const [held, setHeld] = useState(false);
  const [feed, setFeed] = useState([]);
  const [partial, setPartial] = useState({ user: "", model: "" });
  const [lat, setLat] = useState({ eos: null, barge: null });
  const [left, setLeft] = useState(null);
  const [error, setError] = useState(null);
  const bottom = useRef(null);
  const audio = useRef({}); // read by the voice wave every animation frame

  useEffect(() => () => { voice.current?.stop("left page"); }, []);
  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [feed, partial]);
  useEffect(() => {
    if (status !== "live" || left == null) return;
    const t = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => clearInterval(t);
  }, [status, left == null]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    setError(null);
    setFeed([]);
    const v = new LiveVoice({
      mode, incidentId, lang,
      onEvent: (e) => {
        if (e.type === "status") setStatus(e.status);
        if (e.type === "started") setLeft(e.capS);
        if (e.type === "speaking") setSpeaking(e.on);
        if (e.type === "vad") setUserTalking(e.speaking);
        if (e.type === "partial") setPartial((p) => ({ ...p, [e.role]: e.text }));
        if (e.type === "transcript") { setFeed(e.transcript); setPartial({ user: "", model: "" }); }
        if (e.type === "latency") setLat((l) => ({ ...l, eos: e.ms }));
        if (e.type === "interrupted" && e.ms != null) setLat((l) => ({ ...l, barge: e.ms }));
        if (e.type === "tool" && e.status === "done" && e.response?.refused) toast.warning(`Approval refused: ${e.response.refused}`);
        if (e.type === "decided") { toast.success(`${e.name.replace("_", " ")} done by voice`); onDecided?.(); }
        if (e.type === "error") setError(e.message);
      },
    });
    voice.current = v;
    v.setPushToTalk(ptt);
    try {
      await v.start();
    } catch (e) {
      await v.stop("failed to start");
      setError(e.message);
      setStatus("idle");
    }
  };

  const stop = () => voice.current?.stop("ended by engineer");
  const togglePtt = (on) => { setPtt(on); voice.current?.setPushToTalk(on); };
  const talk = (on) => { setHeld(on); voice.current?.setTalking(on); };

  const live = status === "live";
  audio.current = { live, speaking, userTalking, voice: voice.current };
  const items = [...feed, ...(partial.user ? [{ role: "user", text: partial.user, partial: true }] : []),
    ...(partial.model ? [{ role: "model", text: partial.model, partial: true }] : [])];

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className={cn("relative grid place-items-center overflow-hidden border-b", wave ? "h-72 touch-none bg-gradient-to-b from-card to-background" : "h-64")}>
        {wave ? <VoiceWave audio={audio} />
          : (live && (speaking || userTalking)) && <Ripple mainCircleSize={110} numCircles={6} className="[mask-image:none]" />}
        <div className={cn("relative z-10 flex flex-col items-center gap-3", wave && "-mt-16")}>
          {live ? (
            ptt ? (
              <button onPointerDown={() => talk(true)} onPointerUp={() => talk(false)} onPointerLeave={() => held && talk(false)}
                aria-label="Hold to talk"
                className={cn("grid size-24 place-items-center rounded-full border-2 transition",
                  held ? "scale-95 border-tier-green bg-tier-green/15" : "border-border bg-card")}>
                <Mic className={cn("size-8", held ? "text-tier-green" : "text-muted-foreground")} />
              </button>
            ) : (
              <div className={cn("grid size-24 place-items-center rounded-full border-2 bg-card transition",
                speaking ? "border-tier-yellow" : userTalking ? "border-tier-green" : "border-border")}>
                <Mic className={cn("size-8", userTalking ? "text-tier-green" : "text-foreground")} />
              </div>
            )
          ) : (
            <button onClick={start} disabled={disabled || status === "connecting"}
              className="grid size-24 place-items-center rounded-full bg-foreground text-background transition hover:scale-105 disabled:opacity-40">
              {status === "connecting" ? <Loader2 className="size-8 animate-spin" /> : <Mic className="size-8" />}
            </button>
          )}
          <div className="text-center">
            <div className="text-sm font-medium">
              {live ? (ptt ? (held ? "Listening…" : "Hold to talk") : speaking ? "Night Watch is speaking — just talk to interrupt" : userTalking ? "Listening…" : "Listening")
                : status === "connecting" ? "Connecting…" : status === "ended" ? "Session ended" : idleTitle}
            </div>
            {!live && status !== "connecting" && <div className="mt-0.5 text-xs text-muted-foreground">{idleHint}</div>}
          </div>
        </div>
        {live && left != null && (
          <Badge variant="outline" className="absolute top-3 right-3 font-mono tabular-nums">{fmt(left)}</Badge>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Switch id={`ptt-${mode}`} checked={ptt} onCheckedChange={togglePtt} />
          <Label htmlFor={`ptt-${mode}`} className="text-xs">Push-to-talk (loud room)</Label>
        </div>
        <div className="ml-auto flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
          <span title="End of your speech to first model audio">EoS→audio {lat.eos == null ? "—" : `${lat.eos.toFixed(0)} ms`}</span>
          <span>·</span>
          <span title="Your interruption to playback stopped">barge-in {lat.barge == null ? "—" : `${lat.barge.toFixed(0)} ms`}</span>
        </div>
        {live && (
          <Button size="sm" variant="ghost" onClick={stop}><PhoneOff /> End</Button>
        )}
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2 border-b bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
          <MicOff className="mt-0.5 size-3.5 shrink-0" /> {error}
        </div>
      )}

      <ScrollArea className="h-64">
        <div className="space-y-2 p-4">
          {items.length === 0 && (
            <p className="py-8 text-center text-xs text-muted-foreground">Transcript appears here. {lang === "hi" ? "Speaking Hindi (Hinglish is fine)" : "Speaking English"}: change it in the header.</p>
          )}
          {items.map((m, i) => m.role === "tool" ? (
            <div key={i} className="flex items-start gap-2 font-mono text-[11px] text-muted-foreground">
              <Wrench className="mt-0.5 size-3 shrink-0" /> <span className="break-all">{m.text}</span>
            </div>
          ) : (
            <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm",
                m.role === "user" ? "bg-foreground text-background" : "bg-muted", m.partial && "opacity-60")}>
                {m.text}
              </div>
            </div>
          ))}
          <div ref={bottom} />
        </div>
      </ScrollArea>
    </Card>
  );
}
