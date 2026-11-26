# VERIFIED: Gemini models and Live API (checked 2026-11-26)

Sources: Google's Gemini models, Live API (overview, capabilities, session management, tools) and pricing pages
(`ai.google.dev/gemini-api/docs/*` now redirects to `aistudio.google.com/docs/*`). No page showed a "last updated" date.
Field names were also checked against the installed `google-genai` 3.6.1 SDK (`types.*` model fields).

## Model IDs

| Env var | Default | Status on models page | Verdict |
| --- | --- | --- | --- |
| `TRIAGE_MODEL` | `gemini-3.8-flash` | Stable | keep |
| `PREFILTER_MODEL` | `gemini-3.5-flash-lite` | Stable | keep |
| `LIVE_MODEL` | `gemini-3.8-live` | "New", default Live model; Live API itself is labelled **preview** | keep, but treat as preview |
| `TRANSCRIBE_MODEL` | `gemini-3.5-transcribe-live` | Stable | **not needed**: Live returns transcripts itself (below) |

Note: `gemini-2.5-flash` / `gemini-2.5-pro` are re-routed on 2026-12-01. We don't use them.

## Live API audio formats

- Input: raw 16-bit little-endian PCM, 16 kHz mono, mime `audio/pcm;rate=16000` (other rates are resampled).
- Output: raw 16-bit little-endian PCM, **24 kHz** mono. The browser must play at 24000 Hz.

## Voice activity detection (Python SDK)

```python
realtime_input_config = types.RealtimeInputConfig(
    automatic_activity_detection=types.AutomaticActivityDetection(
        disabled=False,
        start_of_speech_sensitivity=types.StartSensitivity.START_SENSITIVITY_HIGH,  # fast barge-in
        end_of_speech_sensitivity=types.EndSensitivity.END_SENSITIVITY_LOW,        # tolerate "haan..." pauses
        prefix_padding_ms=20,
        silence_duration_ms=800,
    ))
```

- `START_SENSITIVITY_HIGH` is not shown on the docs page but exists in the SDK enum (`StartSensitivity`).
- Docs recommend 500 to 800 ms silence; the server default is about 800 ms.
- Push-to-talk: `automatic_activity_detection.disabled=True`, then `send_realtime_input(activity_start=types.ActivityStart())`,
  audio, `send_realtime_input(activity_end=types.ActivityEnd())`.
- Interrupted event: `server_content.interrupted == True`. On it, the browser flushes its playback buffer.

## Hindi / language: **correction to the build prompt**

- Hindi is supported (listed as `hi`; `hi-IN` is not listed as a code).
- Native-audio Live models **auto-detect language and do not accept an explicit language code**. So we do **not** set
  `speech_config.language_code="hi-IN"`. Language mixing is steered by the system instruction instead.
- Docs disagree on the count (70 vs 99 languages); Hindi is in both lists.

## Transcriptions

- Yes. Set `input_audio_transcription=types.AudioTranscriptionConfig()` and `output_audio_transcription=...`.
- They arrive as `server_content.input_transcription.text` and `server_content.output_transcription.text`.
- Optional `custom_vocabulary` (up to 1,000 terms) helps job names such as `CDR_DAILY_LOAD`.
- So `TRANSCRIBE_MODEL` stays unused unless transcripts prove too poor in the voice eval.

## Session limits

- Audio-only: 15 min without compression. WebSocket connection lifetime is about 10 min (`go_away` warns with `time_left`).
- Our 3-minute cap sits well inside both. Session resumption handles last 2 h; we don't need it for the gate.
- Context: 128k tokens for native-audio models.

## Function calling in Live

- Declare tools in `config.tools=[{"function_declarations": [...]}]`.
- Calls arrive as `response.tool_call.function_calls` (each has `id`, `name`, `args`).
- Reply with `await session.send_tool_response(function_responses=[types.FunctionResponse(id=..., name=..., response={...})])`.
- No automatic tool execution in Live: the server code runs every tool. This is what lets the deterministic gate own `approve_action`.

## Pricing (USD per 1M tokens, paid tier), copied into `config/prices.json`

| Model | Input | Output | Note |
| --- | --- | --- | --- |
| gemini-3.8-flash | 0.75 | 3.75 | until 2026-12-31; 1.50 / 7.50 from 2027-01-01 |
| gemini-3.5-flash-lite | 0.30 | 2.50 | |
| gemini-3.8-live | text 0.75 / audio 3.00 | text 4.50 / audio 12.00 | **unverified** (page was truncated): check before quoting |

## Other fixes to the build prompt

- **Collector vs prefilter:** the collector keeps "last 200 lines", so the prefilter would never trigger on 200 lines alone.
  We prefilter the **full** log when it is over 200 lines. The context pack holds the last 200 lines plus the prefiltered
  lines, each with its original line number. Without this, a root cause near the top of a long log is lost.

## Added during the build

- **Ephemeral tokens (Live API, `v1alpha`)**: `client.auth_tokens.create(config={uses, expire_time, new_session_expire_time,
  live_connect_constraints: {model, config}})`. Checked against the installed SDK (`types.CreateAuthTokenConfig`,
  `types.LiveConnectConstraints`). The browser connects with `new GoogleGenAI({apiKey: token.name, httpOptions:{apiVersion:"v1alpha"}})`.
  This replaces the planned FastAPI WebSocket proxy on Vercel, where functions can't hold WebSockets. The key still never reaches the browser.
- **JS SDK** `@google/genai` 3.6.1: `ai.live.connect({model, config, callbacks})`, `session.sendRealtimeInput({audio:{data, mimeType}})`,
  `sendRealtimeInput({audioStreamEnd:true})`, `sendToolResponse({functionResponses})`, `serverContent.interrupted /
  inputTranscription / outputTranscription / turnComplete`, `toolCall.functionCalls` (checked in `genai.d.ts`).
- **Latency target conflict**: the build prompt asks for "end of user speech → first model audio < 800 ms" and also
  `silence_duration_ms` ≈ 800 ms. The server can't answer before its silence window closes, so measured latency will
  be ~800 ms + model time. Tune against the voice eval: lower silence for English, keep it for Hinglish fillers.
