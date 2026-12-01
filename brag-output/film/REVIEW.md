# REVIEW: Night Watch, "03:07"

**Creative calls:** storyline A ("03:07": a moment in someone's day, one real incident carried through every world).
Not built: B (the voice is the interface, cut on the beat) and C (one continuous take along the seven stations); see
STORYLINES.md. Polished tone: Apple restraint (white type worlds, one accent word, real UI at 1.3–2.1×) with a
YC-style story (pain → product → proof → claim → URL).

**Real vs illustrative:**
- Every product frame is the real app (2× captures). The Night Watch incidents are real Gemini triages from production
  via /api/eval (side-effect free).
- The local capture had no Gemini key, so dev-only labels were hidden ("baseline", "rules (no GEMINI_API_KEY)").
- The Office Line and FactoryChat outputs come from the real code; the FactoryChat fix is the runbook answer (no local
  key), not a Gemini search.
- The Autopilot conversation is captions of supported commands, not a recording.

**Measured:**
- `check`: ok, 0 errors.
- Audio: −14.1 LUFS, −1.5 dBFS peak.
- Review sheets for every scene, cut and the phone width, plus targeted frames around the hero moves.

**Only looked at:** motion between the sampled frames. **Nobody checked:** how the soundtrack sounds. It was
synthesised and measured, never heard.

**Fixed in review:**
- the white page covered the Office Line whip (z-order)
- a double-exposure swap in FactoryChat (staggered now)
- the voice wave was too small to carry its scene

**Kept on purpose:**
- `text_below_floor` on the log lines: they're texture, and the reading line is the 96 px title.
- `timeline_track_too_dense`: each file is one scene with its few elements.

**Weakest shot:** the FactoryChat close-up. The thread is real but small at 1.3×, and on a phone the fix steps are only
legible paused. With more time: a 2× push on the suggested fix alone.
