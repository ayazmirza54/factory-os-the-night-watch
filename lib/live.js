"use client";
// Browser side of the voice gate. Talks to the Gemini Live API directly with a single-use ephemeral token minted
// by /api/voice/token (config, tools and VAD are locked into the token server-side; the API key never reaches here).
// Every tool call is executed by the server via /api/voice/tool. The model can never approve on its own.
import { GoogleGenAI, Modality } from "@google/genai";

const IN_RATE = 16000; // Live API input: 16-bit PCM, 16 kHz
const OUT_RATE = 24000; // Live API output: 16-bit PCM, 24 kHz
const VOICE_RMS = 0.02; // local speech detector, only used to MEASURE latencies (server VAD decides turns)
const SILENCE_MS = 350;
// What to tell the engineer when the browser refuses the mic (Safari/iOS words these errors for developers).
const MIC_HELP = {
  NotAllowedError: "Microphone is blocked. Allow it for this site (iPhone: Settings → Safari or Chrome → Microphone, " +
    "or the aA menu → Website Settings), then tap Start again.",
  NotFoundError: "No microphone found. Connect one and tap Start again.",
  NotReadableError: "The microphone is busy in another app. Close it and tap Start again.",
  unsupported: "Voice needs a secure browser with microphone access. Open the site in Safari or Chrome, not an in-app browser.",
};

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true; }
}
registerProcessor("tap", Tap);`;

function toBase64(int16) {
  const bytes = new Uint8Array(int16.buffer);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

// Linear-interpolation resampler, carries fractional position across chunks.
function makeResampler(fromRate, toRate) {
  const step = fromRate / toRate;
  let pos = 0;
  let last = 0;
  return (input) => {
    const out = [];
    while (pos < input.length) {
      const i = Math.floor(pos);
      const a = i === 0 ? last : input[i - 1];
      const b = input[i];
      const f = pos - i;
      out.push(a + (b - a) * f);
      pos += step;
    }
    pos -= input.length;
    last = input[input.length - 1];
    const pcm = new Int16Array(out.length);
    for (let k = 0; k < out.length; k++) pcm[k] = Math.max(-1, Math.min(1, out[k])) * 0x7fff;
    return pcm;
  };
}

export async function api(path, body) {
  const r = await fetch(`/api${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || r.statusText);
  return data;
}

export class LiveVoice {
  constructor({ mode, incidentId, lang = "en", onEvent, clientTools = {} }) {
    this.mode = mode;
    this.clientTools = clientTools; // tools that act in the browser (e.g. Autopilot's open_page); never reach the server
    this.lang = lang;
    this.incidentId = incidentId;
    this.emit = onEvent || (() => {});
    this.pushToTalk = false;
    this.talking = false; // PTT button held
    this.sources = new Set();
    this.transcript = [];
    this.userBuf = "";
    this.modelBuf = "";
    this.metrics = { eos_to_first_audio_ms: [], interrupt_to_stop_ms: [], onset_to_stop_ms: [] };
    this.speaking = false;
    this.lastVoiceAt = 0;
    this.eosAt = null;
    this.bargeOnsetAt = null;
    this.closed = false;
  }

  get playing() {
    return this.sources.size > 0;
  }

  async start() {
    this.emit({ type: "status", status: "connecting" });
    // iOS/Safari only allow the mic and audio inside the tap itself, so everything gesture-bound happens here,
    // synchronously, before the first network wait. Awaiting the token first loses the tap on iPhone.
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(MIC_HELP.unsupported);
    try { if (navigator.audioSession) navigator.audioSession.type = "play-and-record"; } catch {} // iOS: keep voice audible
    this.outCtx = new AudioContext({ sampleRate: OUT_RATE });
    this.inCtx = new AudioContext();
    this.outCtx.resume().catch(() => {});
    this.inCtx.resume().catch(() => {});
    const mic = navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    const token = api("/voice/token", { mode: this.mode, incident_id: this.incidentId, lang: this.lang });
    token.catch(() => {}); // a mic failure is reported first; don't leave this rejection unhandled
    try {
      this.stream = await mic;
    } catch (e) {
      throw new Error(MIC_HELP[e?.name] || e?.message || "Could not start the microphone.");
    }
    const tok = await token;
    this.sessionId = tok.session_id;
    this.playhead = this.outCtx.currentTime;

    const ai = new GoogleGenAI({ apiKey: tok.token, httpOptions: { apiVersion: "v1alpha" } });
    this.session = await ai.live.connect({
      model: tok.model,
      config: { responseModalities: [Modality.AUDIO] }, // everything else is locked into the token
      callbacks: {
        onopen: () => this.emit({ type: "status", status: "live" }),
        onmessage: (m) => this.onMessage(m),
        onerror: (e) => this.emit({ type: "error", message: e?.message || "voice connection error" }),
        onclose: () => this.stop("closed by server"),
      },
    });

    await this.startMic();
    const kick = { gate: "Start the gate summary now.", briefing: "Start the 09:00 briefing now.",
      resolution: "Start resolution mode now.", autopilot: "Autopilot is on. Start now." }[this.mode];
    this.session.sendClientContent({ turns: [{ role: "user", parts: [{ text: kick }] }], turnComplete: true });
    this.capTimer = setTimeout(() => this.stop("session cap reached"), tok.cap_s * 1000);
    this.startedAt = performance.now();
    this.emit({ type: "started", capS: tok.cap_s });
  }

  async startMic() {
    if (this.inCtx.state !== "running") await this.inCtx.resume().catch(() => {});
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    await this.inCtx.audioWorklet.addModule(url);
    const src = this.inCtx.createMediaStreamSource(this.stream);
    this.tap = new AudioWorkletNode(this.inCtx, "tap");
    const resample = makeResampler(this.inCtx.sampleRate, IN_RATE);
    let pending = [];
    let pendingLen = 0;
    this.tap.port.onmessage = ({ data }) => {
      if (this.closed) return;
      this.detectSpeech(data);
      if (this.pushToTalk && !this.talking) return; // PTT: nothing leaves the device unless the button is held
      const pcm = resample(data);
      pending.push(pcm);
      pendingLen += pcm.length;
      if (pendingLen >= 1600) { // ~100 ms chunks
        const merged = new Int16Array(pendingLen);
        let o = 0;
        for (const p of pending) { merged.set(p, o); o += p.length; }
        pending = []; pendingLen = 0;
        this.session.sendRealtimeInput({ audio: { data: toBase64(merged), mimeType: "audio/pcm;rate=16000" } });
      }
    };
    src.connect(this.tap);
  }

  // Local energy detector, used only for measurement: end-of-speech -> first audio, and speech onset -> playback stopped.
  detectSpeech(frame) {
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    this.micLevel = rms; // read every animation frame by the voice wave (no React state)
    const now = performance.now();
    if (rms > VOICE_RMS && (!this.pushToTalk || this.talking)) {
      if (!this.speaking) {
        this.speaking = true;
        if (this.playing) this.bargeOnsetAt = now;
        this.emit({ type: "vad", speaking: true });
      }
      this.lastVoiceAt = now;
    } else if (this.speaking && now - this.lastVoiceAt > SILENCE_MS) {
      this.speaking = false;
      this.eosAt = this.lastVoiceAt;
      this.emit({ type: "vad", speaking: false });
    }
  }

  setPushToTalk(on) {
    this.pushToTalk = on;
  }

  setTalking(on) {
    this.talking = on;
    if (!on && this.session && !this.closed) this.session.sendRealtimeInput({ audioStreamEnd: true });
  }

  flushPlayback() {
    for (const s of this.sources) {
      try { s.stop(); } catch {}
    }
    this.sources.clear();
    this.playhead = this.outCtx.currentTime;
  }

  play(b64) {
    const pcm = fromBase64(b64);
    const buf = this.outCtx.createBuffer(1, pcm.length, OUT_RATE);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 0x8000;
    const src = this.outCtx.createBufferSource();
    src.buffer = buf;
    src.connect(this.outCtx.destination);
    const at = Math.max(this.playhead, this.outCtx.currentTime);
    src.start(at);
    this.playhead = at + buf.duration;
    this.sources.add(src);
    src.onended = () => {
      this.sources.delete(src);
      if (!this.playing) this.emit({ type: "speaking", on: false });
    };
    this.emit({ type: "speaking", on: true });
  }

  async onMessage(msg) {
    const sc = msg.serverContent;
    if (sc?.interrupted) {
      const t0 = performance.now();
      this.flushPlayback(); // barge-in: drop everything queued, immediately
      const t1 = performance.now();
      this.metrics.interrupt_to_stop_ms.push(t1 - t0);
      if (this.bargeOnsetAt) this.metrics.onset_to_stop_ms.push(t1 - this.bargeOnsetAt);
      this.bargeOnsetAt = null;
      this.emit({ type: "interrupted", ms: this.metrics.onset_to_stop_ms.at(-1) });
    }
    for (const p of sc?.modelTurn?.parts ?? []) {
      if (p.inlineData?.data) {
        if (this.eosAt) {
          this.metrics.eos_to_first_audio_ms.push(performance.now() - this.eosAt);
          this.emit({ type: "latency", ms: this.metrics.eos_to_first_audio_ms.at(-1) });
          this.eosAt = null;
        }
        this.play(p.inlineData.data);
      }
    }
    if (sc?.inputTranscription?.text) {
      this.userBuf += sc.inputTranscription.text;
      this.emit({ type: "partial", role: "user", text: this.userBuf });
    }
    if (sc?.outputTranscription?.text) {
      this.modelBuf += sc.outputTranscription.text;
      this.emit({ type: "partial", role: "model", text: this.modelBuf });
    }
    if (sc?.turnComplete) this.commitTurn();
    for (const fc of msg.toolCall?.functionCalls ?? []) await this.runTool(fc);
  }

  commitTurn() {
    if (this.userBuf.trim()) this.transcript.push({ role: "user", text: this.userBuf.trim(), t: Date.now() });
    if (this.modelBuf.trim()) this.transcript.push({ role: "model", text: this.modelBuf.trim(), t: Date.now() });
    this.userBuf = "";
    this.modelBuf = "";
    this.emit({ type: "transcript", transcript: [...this.transcript] });
  }

  async runTool(fc) {
    // The server checks confirm phrases against the engineer's CURRENT utterance only, not anything said earlier.
    const said = this.userBuf.trim();
    this.emit({ type: "tool", name: fc.name, args: fc.args, status: "running" });
    let response;
    try {
      response = this.clientTools[fc.name]
        ? await this.clientTools[fc.name](fc.args || {})
        : await api("/voice/tool", { session_id: this.sessionId, name: fc.name, args: fc.args || {}, transcript: said });
    } catch (e) {
      response = { error: e.message };
    }
    this.transcript.push({ role: "tool", text: `${fc.name}(${JSON.stringify(fc.args || {})}) → ${JSON.stringify(response)}`, t: Date.now() });
    this.emit({ type: "tool", name: fc.name, args: fc.args, response, status: "done" });
    if (this.closed) return;
    this.session.sendToolResponse({ functionResponses: [{ id: fc.id, name: fc.name, response }] });
    if (response.ok && ["approve_action", "hold_incident", "escalate_incident"].includes(fc.name)) {
      this.emit({ type: "decided", name: fc.name, response });
      setTimeout(() => this.stop("decision made"), 7000); // let the closing line play, then close
    }
  }

  async stop(reason = "stopped") {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.capTimer);
    this.commitTurn();
    try { this.session?.close(); } catch {}
    this.stream?.getTracks().forEach((t) => t.stop());
    try { this.flushPlayback(); } catch {}
    this.inCtx?.close().catch(() => {});
    this.outCtx?.close().catch(() => {});
    this.emit({ type: "status", status: "ended", reason });
    if (this.sessionId) {
      await api("/voice/end", { session_id: this.sessionId, transcript: this.transcript, metrics: this.metrics }).catch(() => {});
    }
  }
}
