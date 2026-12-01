"use client";
import { useEffect, useRef } from "react";

// WebMCP: every page registers what it can do as tools on document.modelContext. Autopilot finds them with
// getTools() and runs them with executeTool(); any browser agent that speaks WebMCP can use the same tools.
// Approvals are never page tools: they stay on the server, behind the engineer's own confirm phrase.

export const obj = (properties = {}, required = []) => ({ type: "object", properties, required });

// Registers `tools` while the component is mounted. execute() always runs the latest render's version, so tools
// see current state without re-registering (the spec's "dynamic implementation" pattern).
export function usePageTools(tools) {
  const live = useRef(tools);
  live.current = tools;
  const names = tools.map((t) => t.name).join();
  useEffect(() => {
    const mc = document.modelContext;
    if (!mc) return;
    const ctl = new AbortController();
    for (const { execute, ...meta } of live.current) {
      mc.registerTool({ ...meta, execute: (input) => live.current.find((t) => t.name === meta.name).execute(input ?? {}) },
        { signal: ctl.signal }).catch((e) => e.name !== "AbortError" && console.warn(`WebMCP: ${meta.name} not registered`, e));
    }
    return () => ctl.abort();
  }, [names]);
}

// ---- the agent side (Autopilot) ----

export async function listPageTools() {
  const tools = (await document.modelContext?.getTools()) ?? [];
  return tools.map((t) => ({ name: t.name, description: t.description, input: t.inputSchema ?? {},
    changes_things: !!t.annotations?.consequentialHint }));
}

export async function runPageTool(name, input = {}) {
  const mc = document.modelContext;
  const tool = ((await mc?.getTools()) ?? []).find((t) => t.name === name);
  if (!tool) return { error: `this page has no tool '${name}'`, page_tools: (await listPageTools()).map((t) => t.name) };
  const out = JSON.parse(await mc.executeTool(tool, input));
  return out && typeof out === "object" && !Array.isArray(out) ? out : { result: out }; // Live API wants an object
}

// Resolves once the page's tool set changes (a new page registered its tools), or after `ms`.
export const toolsSettled = (ms = 1500) => new Promise((done) => {
  const mc = document.modelContext;
  if (!mc) return done();
  let t;
  const fin = () => { clearTimeout(t); mc.removeEventListener("toolchange", on); done(); };
  const on = () => { clearTimeout(t); t = setTimeout(fin, 150); }; // a page registers several tools in a burst
  mc.addEventListener("toolchange", on);
  t = setTimeout(fin, ms);
});
