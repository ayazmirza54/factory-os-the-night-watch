# brag-plan: Night Watch · Factory OS

**What it is:** an AI night shift for data pipelines and office work. It reads the failure, asks before it acts, and you
can run the whole factory by voice.
**For:** on-call data engineers and the teams around them.
**Sets it apart:** a deterministic gate (evidence must be quoted word for word; approvals need your own confirm
phrase), seven stations on one line, voice control of everything, and real incidents via FactoryChat.
**Hook:** `03:07` and `CDR_DAILY_LOAD failed.`, a moment every on-call engineer knows.
**Tone:** polished (Apple restraint, YC clarity). 55.2 s landscape, 100 BPM, every cut on a bar.
**Share caption:** "03:07. A pipeline fails. Night Watch has already read the 658 lines, asks before it acts, and lets
you run the whole factory by voice."

| # | Bars | Time | Scene | On screen (all real) |
|---|---|---|---|---|
| 1 | 1–2 | 0.0–4.8 | Hook | 03:07 · CDR_DAILY_LOAD failed · You're on call · the real FATAL line |
| 2 | 3–4 | 4.8–9.6 | Tension | the real 658-line log races by; it stops on line 653 |
| 3 | 5–8 | 9.6–19.2 | Reveal + gate | line 653 becomes the real incident card (Gemini, P=0.98); "It asks before it acts"; the three real tiers |
| 4 | 9–11 | 19.2–26.4 | Office Line | "Seven stations." → the real floor → a person clicks Approve → Sent |
| 5 | 12–14 | 26.4–33.6 | Autopilot | the real Start button → the voice world: "What needs me?" … "Done by voice" |
| 6 | 15–16 | 33.6–38.4 | WebMCP | "Show me NW-0003." → Autopilot calls the page's WebMCP `highlight` tool and the real card lights up; "Every page is a toolbox." + the real tool names |
| 7 | 17–18 | 38.4–43.2 | FactoryChat | a pasted error → the real triage + suggested fix |
| 8 | 19 | 43.2–45.6 | Claim | Run the whole factory by voice. |
| 9 | 20–21 | 45.6–50.4 | End card | the mark is built, Night Watch / FACTORY OS, the URL, the credits |

**Real UI sources:** a local copy of the app, captured at 2×. The Night Watch incidents are **real Gemini triages from
production** via `/api/eval` (side-effect free); the Office Line and FactoryChat states come from the real code. The WebMCP shot is the real `highlight` tool run on the page (`work/capture-webmcp.js`).
Dev-only labels from running without a local key ("baseline", "rules (no GEMINI_API_KEY)") were hidden in the
captures. All data is synthetic (`example.invalid` owners, simulated hosts).

**Illustrative:** the Autopilot dialogue is captions of supported commands, not a recorded session ("Approve it.
Confirm approve." is the real confirm phrase; "Done by voice" is the app's real confirmation).
