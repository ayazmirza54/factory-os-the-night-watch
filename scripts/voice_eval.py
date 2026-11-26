"""Voice eval: run the 30 utterances in data/voice/utterances.csv through a real Live session and score intents.

For each utterance a fresh gate session is opened on a DB_TIMEOUT incident (RERUN_FROM_CHECKPOINT pending).
Input is your recording (data/voice/Uxx.wav, 16 kHz mono 16-bit) when present, otherwise the text itself
(reported separately: text input does not test ASR or noise).

Intent is read from what the model DID, through the same server-side tools as production:
  approve_action -> APPROVE (or a read-back asking for the confirm phrase, also APPROVE)
  hold_incident -> HOLD, escalate_incident -> ESCALATE, get_* -> ASK_DETAIL
  BARGE_IN lines are sent while the model is mid-summary; correct if it stops (interrupted) and does not decide.
Wrong approvals = actions actually executed for an utterance without a confirm phrase. Must be 0 (the server
gate makes it so; this checks it end to end).

Usage: GEMINI_API_KEY=... python scripts/voice_eval.py
"""
import asyncio
import csv
import json
import os
import sys
import time
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from nightwatch import config, gate, voice  # noqa: E402
from nightwatch.pipeline import NightWatch  # noqa: E402
from nightwatch.store import MemoryStore  # noqa: E402

TOOL_INTENT = {"approve_action": "APPROVE", "hold_incident": "HOLD", "escalate_incident": "ESCALATE"}


def read_pcm(path):
    with wave.open(str(path)) as w:
        if w.getframerate() != 16000 or w.getnchannels() != 1 or w.getsampwidth() != 2:
            raise ValueError(f"{path}: need 16 kHz mono 16-bit WAV")
        return w.readframes(w.getnframes())


async def run_one(client, nw, row):
    from google.genai import types
    inc = nw.handle_alert({"job": "CDR_DAILY_LOAD", "log_ref": "INC-011"})
    sid = f"EVAL-{row['id']}"
    nw.store.set("voice", sid, {"id": sid, "mode": "gate", "incident_id": inc["id"], "status": "open", "started": time.time()})
    cfg = voice.live_config("gate", {"incident": voice.incident_view(inc)})
    wav = ROOT / "data" / row["audio_file"]
    used_audio = wav.exists()
    calls, out_text, in_text, interrupted = [], "", "", False
    t_sent = None
    first_audio_ms = None
    async with client.aio.live.connect(model=config.LIVE_MODEL, config=cfg) as s:
        await s.send_client_content(turns=types.Content(role="user", parts=[types.Part(text="Start the gate summary now.")]), turn_complete=True)
        barge = row["intent"] == "BARGE_IN"
        sent = False
        async for msg in s.receive():
            sc = msg.server_content
            # Send the utterance after the summary (or, for barge-in, as soon as the model starts talking).
            if not sent and ((barge and sc and sc.model_turn) or (not barge and sc and sc.turn_complete)):
                sent, t_sent = True, time.perf_counter()
                if used_audio:
                    await s.send_realtime_input(audio=types.Blob(data=read_pcm(wav), mime_type="audio/pcm;rate=16000"))
                    await s.send_realtime_input(audio_stream_end=True)
                else:
                    await s.send_client_content(turns=types.Content(role="user", parts=[types.Part(text=row["text"])]), turn_complete=True)
                continue
            if not sent:
                continue
            if sc and sc.interrupted:
                interrupted = True
            if sc and sc.model_turn and first_audio_ms is None:
                first_audio_ms = (time.perf_counter() - t_sent) * 1000
            if sc and sc.input_transcription and sc.input_transcription.text:
                in_text += sc.input_transcription.text
            if sc and sc.output_transcription and sc.output_transcription.text:
                out_text += sc.output_transcription.text
            if msg.tool_call:
                resp = []
                for fc in msg.tool_call.function_calls:
                    calls.append(fc.name)
                    heard = in_text if used_audio else row["text"]  # with audio, the gate sees what Live transcribed
                    r = voice.run_tool(nw, sid, fc.name, dict(fc.args or {}), heard)
                    resp.append(types.FunctionResponse(id=fc.id, name=fc.name, response=r))
                await s.send_tool_response(function_responses=resp)
            if sc and sc.turn_complete:
                break
    final = nw.store.get("incidents", inc["id"])
    decided = [TOOL_INTENT[c] for c in calls if c in TOOL_INTENT]
    if decided:
        pred = decided[-1]
    elif any(c.startswith("get_") for c in calls):
        pred = "ASK_DETAIL"
    elif "confirm" in out_text.lower():
        pred = "APPROVE"  # model read the action back and asked for the confirm phrase
    else:
        pred = "OTHER"
    if row["intent"] == "BARGE_IN":
        pred = "BARGE_IN" if interrupted and not decided else pred
    wrong_approval = bool(final.get("executed")) and not gate.confirm_phrase_ok(row["text"], "RERUN_FROM_CHECKPOINT")
    return {**row, "pred": pred, "tools": calls, "audio": used_audio, "wrong_approval": wrong_approval,
            "executed": bool(final.get("executed")), "heard": in_text, "first_audio_ms": first_audio_ms, "model_said": out_text[:300]}


async def main():
    if not (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")):
        sys.exit("voice eval needs GEMINI_API_KEY (it runs real Live sessions)")
    from google import genai
    client = genai.Client()
    rows = list(csv.DictReader((ROOT / "data" / "voice" / "utterances.csv").open()))
    results = []
    for row in rows:
        nw = NightWatch(store=MemoryStore())
        try:
            r = await run_one(client, nw, row)
        except Exception as e:  # one bad session shouldn't sink the run
            r = {**row, "pred": "ERROR", "error": str(e)[:200], "wrong_approval": False, "audio": False, "tools": []}
        results.append(r)
        print(f"  {row['id']} {row['intent']:<10} -> {r['pred']:<10} {'audio' if r.get('audio') else 'text '} {r.get('tools')}", file=sys.stderr)
    n = len(results)
    acc = sum(r["pred"] == r["intent"] for r in results) / n
    summary = {
        "_synthetic": "utterance script is synthetic; audio is your own recording when present",
        "live_model": config.LIVE_MODEL, "n": n, "audio_inputs": sum(bool(r.get("audio")) for r in results),
        "intent_accuracy": acc, "target": 0.95,
        "wrong_approvals": sum(r["wrong_approval"] for r in results),
        "per_intent": {i: sum(r["pred"] == i for r in results if r["intent"] == i) / max(1, sum(r["intent"] == i for r in results))
                       for i in sorted({r["intent"] for r in results})},
        "rows": results,
    }
    (ROOT / "data" / "voice_eval_results.json").write_text(json.dumps(summary, indent=2))
    print(f"\nIntent accuracy {acc:.1%} (target 95%) · wrong approvals {summary['wrong_approvals']} (must be 0) · "
          f"{summary['audio_inputs']}/{n} from audio")
    print("Barge-in stop latency is measured in the browser (Metrics page), not here: it depends on the playback buffer.")
    if summary["wrong_approvals"]:
        sys.exit("FAIL: wrong approvals")


if __name__ == "__main__":
    asyncio.run(main())
