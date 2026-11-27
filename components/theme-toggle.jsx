"use client";
import { useEffect, useState } from "react";
import { Snowflake, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Particles } from "@/components/ui/particles";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const KEY = "nw-theme";
const EVENT = "nw-theme";
const isFrost = () => typeof document !== "undefined" && document.documentElement.dataset.theme === "frost";

// Runs in <head> before first paint (see app/layout.jsx), so frost mode never flashes the default theme.
export const THEME_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="frost")document.documentElement.dataset.theme="frost"}catch(e){}`;

export function ThemeToggle() {
  const [frost, setFrost] = useState(false);
  useEffect(() => setFrost(isFrost()), []);

  const toggle = () => {
    const next = !frost;
    if (next) document.documentElement.dataset.theme = "frost";
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(KEY, next ? "frost" : "default"); } catch {}
    setFrost(next);
    window.dispatchEvent(new Event(EVENT));
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" onClick={toggle} aria-pressed={frost}
          aria-label={frost ? "Switch to standard theme" : "Switch to frost theme"}>
          {frost ? <Sun /> : <Snowflake />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{frost ? "Standard theme" : "Frost theme: the watch at nightfall"}</TooltipContent>
    </Tooltip>
  );
}

// Falling snow behind everything, frost mode only, skipped for reduced-motion users.
export function Snow() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sync = () => setOn(isFrost() && !reduce);
    sync();
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  if (!on) return null;
  return <Particles className="pointer-events-none fixed inset-0 -z-10" quantity={140} size={0.9} staticity={80} ease={80} vy={0.35} vx={-0.08} color="#dbeafe" />;
}
