03:07.
CDR_DAILY_LOAD failed.
You're on call.

If you've ever owned a data pipeline, you know this moment. Phone buzzing, eyes half open, 658 lines of logs, and the one line that matters is line 653.

So I built Night Watch, the night shift for a Factory OS.

It started as an explainer video I made: an "office assembly line" where AI does the work and a person stamps every gate. Then I turned the video into a working product, one station at a time.

How the build went:

🌙 Night 1: an incident pipeline. Gemini reads the failure, quotes the evidence word for word, and a deterministic gate decides the risk. Safe fixes run on their own, and everything else waits for a human.

🏭 Then the Office Line. Seven stations (inbox, drafting, minutes, numbers, code, tests, Night Watch), each with its own approval gate and a pointer showing where every work order is.

💥 Then production pushed back. Incidents got stuck in triage and the Control Room crashed. Gemini calls timed out at 3 a.m. load. The fix wasn't a bigger timeout. It was a lower thinking level, a 20-second cap on each attempt and a retry. Then I re-ran the eval on production.

🎙️ Then the hero feature: Autopilot. You can run the whole factory by voice. "What needs me?" "Approve it. Confirm approve." Approvals need your own confirm phrase, checked on the server, and every action is written to a hash-chained audit log.

💬 Then FactoryChat: paste a real error, and it redacts secrets, opens an incident, triages it and suggests a fix, 24x7.

🏠 Finally, a front door. The app had no landing page, so I gave it one. The hero says it in one line: the night shift your factory runs on. Below it, a 03:07 failure plays out live: the log is read, the evidence is quoted, the gate holds it, and a person approves it by voice. Same dark theme and spectrum colours as the app, so the landing page and the product feel like one thing.

🛠️ The stack:
• Gemini 3.8 Flash for triage, with structured output so every answer carries its evidence
• Gemini Live API for Autopilot's voice, using short-lived tokens so no API key ever reaches the browser
• WebMCP: every page registers its own tools, so Autopilot can see your screen and press the right buttons
• Next.js 16, React 19, Tailwind 4 and shadcn/ui on the front end
• FastAPI and Pydantic on the back end, Neon Postgres for incidents and the audit log
• Web Push for gate alerts on your phone, and Vercel to host it all
• HyperFrames for the launch film: HTML and GSAP rendered to video
• Built with Claude Code and Codex

37 incidents across AWS, Redshift, Ab Initio and IAM. 95 tests. 15 PRs.
Even the launch film below is code: HTML rendered to video, cut to its own 100 BPM score.

The lesson: AI that acts needs a gate, and the gate shouldn't be AI.

Try it 👉 https://factory-os-night-watch.vercel.app

Made by Ayaz × Claude × Gemini × Codex with ✨ and ⚡

#AI #DataEngineering #Gemini #WebMCP #NextJS #FastAPI #ClaudeCode #BuildInPublic #DevOps
