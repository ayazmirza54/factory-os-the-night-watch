"use client";
import { useEffect, useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Per-browser choice of voice + summary language. English unless the user picks Hindi.
const KEY = "nw-lang";
const EVENT = "nw-lang";
const read = () => {
  try { return localStorage.getItem(KEY) === "hi" ? "hi" : "en"; } catch { return "en"; }
};

export function useLang() {
  const [lang, setLang] = useState("en"); // server render and first paint: English
  useEffect(() => {
    const sync = () => setLang(read());
    sync();
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return lang;
}

export function LangToggle() {
  const lang = useLang();
  const choose = (next) => {
    try { localStorage.setItem(KEY, next); } catch {}
    window.dispatchEvent(new Event(EVENT));
  };
  return (
    <Select value={lang} onValueChange={choose}>
      <SelectTrigger className="w-[104px] text-xs" aria-label="Voice and summary language">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        <SelectItem value="en" className="text-xs">English</SelectItem>
        <SelectItem value="hi" className="text-xs" lang="hi">हिन्दी</SelectItem>
      </SelectContent>
    </Select>
  );
}
