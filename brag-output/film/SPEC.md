# SPEC: Night Watch, "03:07"

GOAL:    a stranger understands in one viewing: Night Watch reads failures for you, asks before it acts, and you can run
         the whole factory by voice; they want to try it at factory-os-night-watch.vercel.app
OUTPUT:  HyperFrames, 1920 x 1080, 30 fps, YouTube landscape
TIME:    55.2 s x 30 = 1656 frames. 100 BPM = 18 frames per beat, 72 per bar, 23 bars (HOME, the landing page scroll, sits before the claim). Every scene boundary on a bar.
LOOK:    worlds:
           night  #0c0c0e, warm moon light = radial #ffb21a at 9% opacity behind the hero only (the brand tile's own light)
           paper  #ffffff, ink #0b0b0c
           product the real app at 1:1 or 1.6-2.0x, its own dark UI (#0a0a0a)
           voice  #070708 with the pixel spectrum wave filling the lower 38%
         accent: the brand spectrum #ff7a1a #ff4fa3 #b65cff #5b8cff #2fd6ff, on ONE word per shot (and the wave)
         display: Geist Bold 700, 132-220 px, tracking -3.5%; secondary: Geist Medium 500, 44-52 px, tracking -1%;
         code: Geist Mono 400, 24-30 px
         depth: product panels get a 0 40px 120px rgba(0,0,0,.55) shadow, no other shadows; no grain, no vignette
OBJECTS: the real log (data/incidents/INC-011/log.txt, 658 lines, cause on 653-655); the real incident card NW-0003
         (Gemini triage, P=0.98); the real Office Line floor and Drafting bay; the real FactoryChat thread; the
         Night Watch mark (moon over pixel wave); a macOS-style pointer 64 px tall
MOTION:  enter expo.out 0.5-0.7 s; camera power2.inOut 0.6-0.9 s; exit power3.in 0.25-0.35 s (40-50% of entry);
         words stagger 0.07 s; titles per-word blur 8px->0 in 0.15 s, or grey->ink, never slide-up;
         a landed title holds dead still
SHOTS:   f0-143    HOOK     "03:07" 220px on night + "CDR_DAILY_LOAD failed." then "You're on call."   | tick, low pulse
         f144-287  TENSION  real log scrolls 658 lines at speed, slows, stops on line 653 highlighted;
                            counter "658 lines" -> "The cause is on line 653."                       | soft key ticks
         f288-431  REVEAL   line 653 lifts and morphs into the real incident card (product world);
                            "Night Watch read it first."                                              | chords open, whoosh
         f432-575  PROOF 1  punch-in on the card's gate: P=0.98, risk MEDIUM needs human approval,
                            Approve; pull back to the queue: GREEN done, RED escalated, YELLOW waiting;
                            "Safe fixes run. Everything else waits for you."                          | pop on badges
         f576-791  PROOF 2  paper world title "Seven stations." -> the real Office Line floor, belts
                            moving; punch into Drafting; cursor clicks Approve; pointer Person -> Sent;
                            "A person at every gate."                                                 | click
         f792-1007 PROOF 3  cursor clicks Autopilot Start (real hero) -> zoom through the button into the
                            voice world; wave reacts; captions "What needs me?" -> answer chip ->
                            "Approve it. Confirm approve." -> "Done by voice."  Title "Or just say it."| click, whoosh
         f1008-1151 PROOF 4 night: "Show me NW-0003." -> the real Control Room; Autopilot runs the page's WebMCP
                            highlight tool, the card's amber outline lands; "It sees your screen." + tool chip;
                            card settles in a window: "Every page is a toolbox." + the real tool names      | whoosh, click, plucks
         f1152-1295 PROOF 5 real FactoryChat: the error pasted -> triage card + suggested fix;
                            "Real incidents too."                                                     | pop
         f1296-1367 CLAIM   paper: "Run the whole factory" + "by voice." (spectrum)                   | riser
         f1368-1511 END     night: the mark builds (moon, then pixels column by column), wordmark
                            "Night Watch" + "FACTORY OS", URL, credits; hold 2.5 s                    | impact, fade
BANNED:  dark void with small floating cards; glow orbs, particles, lens flares; purple/blue mesh gradients, glass
         cards; cream paper + serif; three cards in a row; KPI grids; a title over a dimmed screenshot; the logo docked
         in a corner; every element fading and sliding up; titles drifting after they land; "Introducing"/"Meet" as
         the first line; "seamless", "effortless", "revolutionize"; invented numbers; UI tilted in 3D
QA:      f0 (thumbnail: 03:07 + headline, never black); f280 (line 653 highlighted); f380 (card landed, title read);
         f520 (three tiers visible); f740 (Sent pointer); f900 (wave + caption); f1100 (fix steps legible);
         f1200 (claim); f1340 (end card settled); every seam -0.2/+0.2 s
