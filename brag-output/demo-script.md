# Night Watch · Factory OS: live demo script

**Runtime:** about 4:30. Live screen recording with your voiceover, cut together with clips from `brag-full.mp4`.
Times marked **FILM a–b** are timecodes in `brag-full.mp4` (every clip starts and ends on a bar line, so the cuts land on the beat).
**SAY** is your voiceover. **DO** is what you click or say to the app. Keep **SAY** lines short and talk while the app works.

---

## Before you hit record

- [ ] Chrome, 1920×1080, zoom 100%, bookmarks bar hidden, one tab: https://factory-os-night-watch.vercel.app/control
- [ ] **Wear headphones.** Night Watch's voice comes out of your speakers otherwise and interrupts itself.
- [ ] Allow the microphone once (click Autopilot → Start, then end it), so the permission popup isn't in the take.
- [ ] Language selector (top right) = **English**.
- [ ] Control Room → **Reset demo** (the ↻ icon, top right). This clears the shared demo data, so incident ids start again at NW-0001. Ids below are what you'll *probably* see; read the real one off the screen.
- [ ] Warm up Gemini: fire one failure, wait for it to triage, then **Reset demo** again. The first call of the day is the slow one.
- [ ] Record each LIVE block as its own take. Triage can take 5–40 s. Keep rolling and cut the wait in the edit.

---

## 0:00 · COLD OPEN (film)

**FILM 0:00–0:19.2** (03:07 → 658 log lines → "Night Watch read it first" → the three tiers)

## 0:19 · INTRO (face cam or voice over the Control Room)

**SAY:** "Three a.m. A pipeline fails, and someone on call has to read six hundred lines of logs half asleep.
I'm Ayaz. I built Night Watch, the night shift for a Factory OS. It reads the failure for you, asks before it acts,
and lets you run the whole thing by voice. Let me show you. Everything you'll see is live."

---

## 0:40 · LIVE 1: an incident, start to finish (Control Room)

**DO:** Control Room → *Simulate a failure* → pick **INC-011 · CDR_DAILY_LOAD** → **Fire**.
**SAY:** "This fires a real job-failure webhook, exactly like a scheduler would."

**DO:** wait for the card to land (YELLOW · GATE). Hover over the evidence line, then the P= score, then *risk MEDIUM*.
**SAY:** "Gemini triaged it: a database timeout, pool exhausted, two hundred of two hundred connections.
Notice it quotes the log word for word. If the quote isn't really in the log, the triage is thrown out.
Gemini doesn't decide what happens next. A deterministic gate does: medium risk, so it waits for me."

**DO:** fire **Late upstream file** (one of the three quick buttons). It lands GREEN · DONE.
**SAY:** "A late file is low risk with a proven fix, so the gate lets it run on its own: it extends the file wait."

**DO:** fire **Code / config bug**. It lands RED · HUMAN.
**SAY:** "A code bug is never auto-fixed. It goes straight to the owning team with a diagnosis pack."

## 1:35 · LIVE 2: approve by voice (Gate)

**DO:** on the YELLOW card, click **Voice gate**, then **Start voice gate**. Let it summarise (about 20 s).
**DO (say to the app):** "What happens if we rerun it?" … then **"Confirm rerun."**
**SAY (after the green toast):** "It only approves when I say the confirm phrase for that exact action, and that's checked on the server,
not by the model. 'Yes, go ahead' doesn't work. Neither does 'confirm wait' for a rerun."

**FILM 0:31.2–0:36.0** (*On the record.* Hash-chained. Tamper-evident.)

---

## 2:10 · LIVE 3: the Office Line

**DO:** Office Line → click **Station 1 · Inbox Sorter** → pick **IN-02 · Copy of last month's GL report?** → **Feed the line**.
**SAY:** "Night Watch is station seven of a whole office assembly line. A customer email comes in, the Inbox Sorter
routes it, and a reply is drafted at station two."

**DO:** click **Station 2 · Drafting Press** → on the waiting draft, **Approve**. The pointer moves to **Sent**.
**SAY:** "Every station has its own gate. AI does the work; a person stamps it."

**FILM 0:43.2–0:50.4** (Seven stations. One line. Code moves on only with tests.)

---

## 2:45 · LIVE 4: Autopilot, the whole factory by voice (the hero)

**DO:** click **Autopilot** (bottom left) → **Start**. Then say each line and let it answer:

1. **"What needs me?"** It counts the waiting work and names it.
2. **"Show me NW-0003."** (use the YELLOW incident's id) It opens the Control Room and **outlines that card**.
   **SAY:** "That's WebMCP: every page registers its own tools, and Autopilot finds them as it moves around."
3. **"Open the Test Gate."** It jumps to station six.
4. **"Feed invoice IV-02."** A work order goes onto the Number Loom.
5. **"Approve it."** It reads the item back and asks for the phrase. **This refusal is the point, so keep it in.**
6. **"Confirm approve."** A green toast: **Done by voice**.

**SAY (end of block):** "Ears and voice only. Every action is in the audit log as a voice decision."

**FILM 0:57.6–1:02.4** (Show me NW-0003. It sees your screen. Every page is a toolbox.)

---

## 3:35 · LIVE 5: real incidents (FactoryChat)

**DO:** FactoryChat → under *Or try one*, click **EC2 won't start** → **Open incident**.
**SAY:** "That was the simulator. FactoryChat is for real ones. Paste the error the way you'd send it to a colleague.
Secrets are scrubbed first, then it's triaged, put on the line, and a fix is researched."

**DO:** wait for the suggested fix with its sources. Scroll it slowly.
**SAY:** (read the first step it actually gives, e.g. trying another Availability Zone or instance type) "…
Numbered steps, real docs as sources, and it never runs anything itself."

## 4:00 · LIVE 6 (optional, if you have time): Resolution mode + Hindi

**DO:** Briefing → **Resolution** tab → Start → say **"How do I fix the EC2 capacity error?"**
**SAY:** "Resolution mode reads the AWS CLI manuals and our own Ab Initio and Redshift notes, then tells me the commands. I run them."
**DO:** switch the language to **हिन्दी** and show a card summary.
**SAY:** "And it works in Hindi too."

---

## 4:15 · CLOSE

**FILM 1:26.4–1:40.8** (Measured, not claimed → Why you can trust it)

**SAY (over the trust card, or face cam):** "Three rules: evidence quoted word for word, a gate that isn't AI,
and approvals in your own words. That's how you let an AI work the night shift."

**FILM 1:45.6–1:57.6** (the landing page: hero → product tour → incident pipeline → Run the whole factory by voice → end card with the URL)

---

## If something goes wrong on camera

| What happens | What to do |
|---|---|
| Triage takes a while | Keep rolling and talk over it. Cut the wait in the edit. Triage gets up to 40 s, retrying a stuck call. |
| Card shows TRIAGE INVALID | It means the evidence check worked. Fire it again, or say exactly that. |
| Voice mishears you | Say it again, slower. If it drifts, end the session (☎ icon) and retake that block. |
| "Not approved: no confirm phrase" | That's the safety feature. Say the exact phrase it asks for. |
| Ids differ from the script | Use the id on screen. Ask "What needs me?" first and Autopilot reads the ids out. |
