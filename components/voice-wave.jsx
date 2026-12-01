"use client";
import { useEffect, useRef } from "react";

// Pixel-spectrum voice wave, ported from the "Voice Input Animation" design.
// Driven by real audio: the engineer's mic level while they talk, syllable-like bursts while Night Watch speaks,
// a quiet drifting baseline otherwise. Hover steers the wave; a tap throws a burst of sparks.

const STOPS = ["#ff3b3b", "#ff7a1a", "#ffb21a", "#ff4fa3", "#b65cff", "#5b8cff", "#2fd6ff", "#2fffc5"];

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const RGB = STOPS.map(hex);
function sampleColor(u) {
  u = Math.min(0.9999, Math.max(0, u));
  const f = u * (RGB.length - 1), i = Math.floor(f), t = f - i;
  return RGB[i].map((v, k) => Math.round(v + (RGB[i + 1][k] - v) * t));
}
function hash(x, y, z) {
  let h = x * 374761393 + y * 668265263 + z * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise1(x) {
  const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
  return hash(i, 7, 3) * (1 - s) + hash(i + 1, 7, 3) * s;
}

// Syllable bursts with pauses, for model speech (playback volume isn't measured).
class Syllables {
  v = 0; target = 0; next = 0; pauseUntil = 0;
  step(t, active) {
    if (!active) this.target = 0;
    else if (t > this.next) {
      if (t > this.pauseUntil && Math.random() < 0.07) { this.pauseUntil = t + 0.35 + Math.random() * 0.5; this.target = 0.05; }
      else if (t > this.pauseUntil) this.target = 0.35 + Math.random() * 0.65;
      this.next = t + 0.07 + Math.random() * 0.13;
    }
    this.v += (this.target - this.v) * (this.target > this.v ? 0.28 : 0.12);
    return this.v;
  }
}

class Spectrum {
  constructor(canvas, o) {
    Object.assign(this, { cell: 3.6, gap: 1, rows: 13, center: 0.5, spread: 0.25, drift: 0.1, heightPx: 110 }, o);
    this.c = canvas; this.ctx = canvas.getContext("2d"); this.parts = [];
    this.ptr = { x: 0.5, on: false, down: false, energy: 0 }; this.cur = this.center;
    this.resize();
  }
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = this.c.parentElement.clientWidth;
    this.w = w; this.h = this.heightPx;
    this.c.width = w * dpr; this.c.height = this.h * dpr; this.c.style.height = this.h + "px";
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cols = Math.floor(w / this.cell); this.smooth = new Float32Array(this.cols);
  }
  burst(x, n = 40) {
    for (let i = 0; i < n; i++) {
      const u = x + (Math.random() - 0.5) * 0.12;
      this.parts.push({ x: u * this.w, y: this.h - this.cell * (2 + Math.random() * 4), vy: -(30 + Math.random() * 90),
        vx: (Math.random() - 0.5) * 60, life: 1, col: sampleColor(u) });
    }
  }
  draw(t, level) {
    const { ctx, cell, gap, w, h, cols } = this, s = cell - gap, P = this.ptr;
    ctx.clearRect(0, 0, w, h);
    const auto = this.center + Math.sin(t * 0.6) * this.drift + (noise1(t * 0.8) - 0.5) * this.drift;
    this.cur += ((P.on ? P.x : auto) - this.cur) * (P.on ? 0.18 : 0.04);
    P.energy *= P.down ? 0.97 : 0.92;
    level = Math.min(1.35, level + P.energy + (P.down ? 0.55 : 0));
    const spread = this.spread * (1 + P.energy * 0.8 + (P.down ? 0.35 : 0));
    const frame = Math.floor(t * 18);
    for (let c = 0; c < cols; c++) {
      const u = c / cols, d = (u - this.cur) / spread, env = Math.exp(-d * d * 1.6);
      const n = 0.35 + 0.65 * noise1(c * 0.18 + t * 4.2) * (0.6 + 0.4 * noise1(c * 0.05 - t * 1.3 + 50));
      this.smooth[c] += (level * env * n - this.smooth[c]) * 0.35;
      const amp = this.smooth[c], rows = amp * this.rows;
      const col = sampleColor(((u + t * 0.015) % 1) * 0.999);
      const x = c * cell, tailEnv = Math.exp(-d * d * 0.35);
      if (hash(c, 0, frame >> 2) < 0.35 * 0.9 * tailEnv + 0.04) { // dotted baseline trail
        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${(0.18 + 0.5 * tailEnv) * (0.4 + 0.6 * Math.min(1, level * 2 + 0.3))})`;
        ctx.fillRect(x, h - cell, s, s);
      }
      for (let r = 1; r < rows + 1; r++) {
        const p = r / Math.max(1, rows);
        if (hash(c, r, frame) > 1.05 - p * 0.75) continue;
        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${Math.max(0, (1 - p * 0.75) * (0.55 + 0.45 * env))})`;
        ctx.fillRect(x, h - cell - r * cell, s, s);
      }
      if (amp > 0.45 && Math.random() < ((0.004 * amp * 60) / cols) * 4)
        this.parts.push({ x, y: h - cell - rows * cell, vy: -(12 + Math.random() * 28), vx: 0, life: 1, col });
    }
    const dt = 1 / 60;
    this.parts = this.parts.filter((p) => p.life > 0 && p.y > 0);
    for (const p of this.parts) {
      p.y += p.vy * dt; p.x += (p.vx || 0) * dt; p.vy *= 0.985; p.life -= dt * 0.9;
      ctx.fillStyle = `rgba(${p.col[0]},${p.col[1]},${p.col[2]},${p.life * 0.9})`;
      ctx.fillRect(Math.round(p.x / cell) * cell, Math.round(p.y / cell) * cell, s, s);
    }
  }
}

/**
 * `audio` is a ref to { live, speaking, userTalking, voice } kept current by the panel;
 * `voice.micLevel` is the raw mic RMS from lib/live.js.
 */
export function VoiceWave({ audio, className }) {
  const canvas = useRef(null);
  useEffect(() => {
    const c = canvas.current, host = c.parentElement;
    const spec = new Spectrum(c);
    const syl = new Syllables();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onResize = () => spec.resize();
    window.addEventListener("resize", onResize);

    const pos = (e) => { const r = host.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
    let lx = 0, lt = 0;
    const enter = () => { spec.ptr.on = true; };
    const move = (e) => {
      const now = performance.now();
      spec.ptr.on = true; spec.ptr.x = pos(e);
      spec.ptr.energy = Math.min(0.9, spec.ptr.energy + (Math.abs(e.clientX - lx) / Math.max(8, now - lt)) * 0.06);
      lx = e.clientX; lt = now;
    };
    const down = (e) => {
      if (e.target.closest("button")) return; // the mic / talk buttons keep working
      spec.ptr.on = true; spec.ptr.x = pos(e); spec.ptr.down = true; spec.ptr.energy = 0.6; spec.burst(spec.ptr.x, 46);
    };
    const up = (e) => { spec.ptr.down = false; if (e.pointerType !== "mouse") spec.ptr.on = false; };
    const leave = () => { if (!spec.ptr.down) spec.ptr.on = false; };
    host.addEventListener("pointerenter", enter);
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerdown", down);
    host.addEventListener("pointerup", up);
    host.addEventListener("pointercancel", up);
    host.addEventListener("pointerleave", leave);

    let raf;
    const loop = (ms) => {
      const t = ms / 1000, a = audio.current;
      const mic = a.live && a.userTalking ? Math.min(1, (a.voice?.micLevel ?? 0) * 7) : 0;
      const model = syl.step(t, a.live && a.speaking);
      spec.draw(t, (a.live ? 0.34 : 0.26) + Math.max(mic, model * 0.9)); // resting level keeps the wave visibly alive
      if (!reduce) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop); // with reduced motion: one still frame

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      host.removeEventListener("pointerenter", enter);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("pointerup", up);
      host.removeEventListener("pointercancel", up);
      host.removeEventListener("pointerleave", leave);
    };
  }, [audio]);
  return <canvas ref={canvas} aria-hidden className={className ?? "pointer-events-none absolute inset-x-0 bottom-0 w-full"} />;
}
