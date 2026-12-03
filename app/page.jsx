import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { Pipeline, Showcase } from "@/components/landing";

export const metadata = {
  title: "The night shift your factory runs on",
  description: "Night Watch reads every failure before you wake up, asks before it acts, and lets you run the whole factory by voice.",
};

const STATIONS = [
  ["Inbox Sorter", "Routes every email. Urgent goes red, to a person."],
  ["Drafting Press", "Drafts the reply. A person reads and stamps every one."],
  ["Minutes Mill", "Turns meetings into tasks with real owners and real dates."],
  ["Number Loom", "Checks invoices. Totals that don't add up get CHECK THIS."],
  ["Code Forge", "Reviews a change. It moves on only with tests."],
  ["Test Gate", "Nothing ships until every test passes and a human reviews it."],
  ["Night Watch", "Triages failed jobs at 3 a.m. and fixes only the safe ones."],
];

const RULES = [
  ["Evidence, word for word", "Every triage quotes the log line it relies on. If the quote isn't really in the log, the triage is thrown out."],
  ["A gate that isn't AI", "Gemini reads. A deterministic gate decides: low risk with a proven fix runs alone, everything else waits for you."],
  ["Approvals in your own words", "Voice approvals need the confirm phrase for that exact action, checked on the server. Every decision lands in a hash-chained audit log."],
];

const VOICE = [
  ["you", "What needs me?"],
  ["nw", "Two things: NW-0003, a DB timeout waiting at the gate, and an invoice at the Number Loom."],
  ["you", "Show me NW-0003."],
  ["nw", "Here it is. I've outlined the card. The fix is a rerun with a smaller pool."],
  ["you", "Confirm rerun."],
  ["nw", "Done by voice. It's in the audit log."],
];

const FAQ = [
  ["Does Night Watch fix things on its own?", "Only low-risk failures with a proven fix, like waiting longer for a late upstream file. Anything medium or high risk waits for a person, and code bugs always go to the owning team."],
  ["Which AI does it use?", "Gemini reads logs and triages, and Gemini Live powers the voice. The decision to act is made by a plain, deterministic gate, not by the model."],
  ["What is Autopilot?", "A voice agent for the whole app. It reads your screen, opens pages and uses each page's own tools through WebMCP, so you can say “Feed invoice IV-02” or “Show me NW-0003”."],
  ["Can I bring my own errors?", "Yes. Paste any error into FactoryChat. Secrets are scrubbed first, then it's triaged, put on the line and a fix is researched with sources. It never runs anything itself."],
  ["Does it speak Hindi?", "Yes. Switch the language to हिन्दी and summaries, briefings and Autopilot all follow."],
  ["How do I know it's right?", "The Metrics page replays a labelled set of 37 incidents across AWS, Redshift, Ab Initio and IAM and shows the accuracy, live."],
];

const NAV = [["#stations", "Stations"], ["#autopilot", "Autopilot"], ["#trust", "Trust"], ["#faq", "FAQ"]];

const rise = "motion-safe:animate-[nw-rise_.9s_cubic-bezier(.2,.7,.2,1)_both]";

export default function Welcome() {
  return (
    <div className="bg-[#f6f4ef] text-zinc-900">
      {/* ---------- hero: the night ---------- */}
      <section className="relative grid min-h-svh place-items-center overflow-hidden bg-[#22346e] px-4 text-white">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,.14)_1px,transparent_1.2px)] bg-[length:7px_7px] [mask-image:radial-gradient(ellipse_at_center,transparent_20%,black_75%)]" />
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_45%,rgba(120,150,255,.25),transparent)]" />
        <div className="relative flex flex-col items-center text-center">
          <div className={`flex items-center gap-3 ${rise}`}>
            <LogoMark className="size-12 drop-shadow-[0_0_24px_rgba(182,92,255,.6)]" />
            <span className="text-3xl font-medium tracking-tight">Night Watch</span>
          </div>
          <h1 className={`mt-6 max-w-3xl text-5xl font-medium tracking-tight text-balance sm:text-6xl ${rise} [animation-delay:.25s]`}>
            The night shift your factory runs on
          </h1>
          <p className={`mt-5 max-w-md text-base text-white/75 ${rise} [animation-delay:.45s]`}>
            Your pipelines. Watched by AI. Approved by your people.
          </p>
          <div className={`mt-8 flex flex-wrap justify-center gap-3 ${rise} [animation-delay:.6s]`}>
            <Link href="/control" className="rounded-full bg-white px-5 py-2.5 text-sm font-medium text-zinc-900 transition hover:bg-white/90">Open the Control Room</Link>
            <a href="#film" className="rounded-full px-5 py-2.5 text-sm font-medium text-white ring-1 ring-white/30 transition hover:bg-white/10">Watch the film</a>
          </div>
        </div>
        <a href="#start" aria-label="Scroll down" className="absolute bottom-8 text-white/60 motion-safe:animate-bounce">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
        </a>
      </section>

      {/* ---------- nav: sticks once the night is behind you ---------- */}
      <header className="sticky top-0 z-40 border-b border-black/5 bg-[#f6f4ef]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <Link href="/" className="flex items-center gap-2 font-medium">
            <LogoMark className="size-7" />Night Watch
          </Link>
          <nav className="hidden gap-5 text-sm text-zinc-500 sm:flex" aria-label="Sections">
            {NAV.map(([h, l]) => <a key={h} href={h} className="transition hover:text-zinc-900">{l}</a>)}
          </nav>
          <Link href="/control" className="ml-auto rounded-full bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-zinc-700">Open the app</Link>
        </div>
      </header>

      <main>
        <section id="start" className="scroll-mt-14 px-4 py-24">
          <Showcase />
        </section>

        <section className="px-4 py-24">
          <p className="text-center font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">03:07 · while you sleep</p>
          <h2 className="mx-auto mt-3 max-w-2xl text-center text-4xl font-medium tracking-tight text-balance sm:text-5xl">
            Every failure, read before you wake up
          </h2>
          <p className="mx-auto mt-4 mb-12 max-w-xl text-center text-zinc-600">
            A job fails. Night Watch reads the logs, finds the one line that matters, scores the risk and hands the
            decision to the right person, with the evidence attached.
          </p>
          <Pipeline />
        </section>

        <section id="stations" className="scroll-mt-14 px-4 py-24">
          <h2 className="mx-auto max-w-2xl text-center text-4xl font-medium tracking-tight text-balance sm:text-5xl">Seven stations. One line.</h2>
          <p className="mx-auto mt-4 max-w-xl text-center text-zinc-600">
            Night Watch is station seven of an office assembly line. AI does the work at every station. A person stamps every gate.
          </p>
          <ol className="mx-auto mt-12 grid max-w-6xl gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STATIONS.map(([name, does], k) => (
              <li key={name} className={`rounded-2xl p-5 ${k === 6 ? "bg-[#22346e] text-white" : "bg-white ring-1 ring-black/5"}`}>
                <span className={`font-mono text-xs ${k === 6 ? "text-white/60" : "text-zinc-400"}`}>Station {k + 1}</span>
                <h3 className="mt-2 text-lg font-medium">{name}</h3>
                <p className={`mt-1 text-sm ${k === 6 ? "text-white/75" : "text-zinc-600"}`}>{does}</p>
              </li>
            ))}
            <li className="grid place-items-center rounded-2xl p-5 text-center ring-1 ring-dashed ring-black/15">
              <Link href="/line" className="text-sm font-medium text-zinc-700 hover:text-zinc-900">Walk the Office Line →</Link>
            </li>
          </ol>
        </section>

        <section id="autopilot" className="scroll-mt-14 px-4 py-24">
          <div className="mx-auto grid max-w-6xl items-center gap-12 overflow-hidden rounded-3xl bg-zinc-950 p-8 text-white sm:p-12 lg:grid-cols-2">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-white/50">Autopilot</p>
              <h2 className="mt-3 text-4xl font-medium tracking-tight text-balance sm:text-5xl">
                Run the whole factory by{" "}
                <span className="bg-[linear-gradient(90deg,#ff7a1a,#ff4fa3_30%,#b65cff_55%,#5b8cff_80%,#2fd6ff)] bg-clip-text text-transparent">voice</span>
              </h2>
              <p className="mt-4 text-white/70">
                Ears and voice only. Autopilot reads your screen, moves between pages and uses each page&apos;s own tools
                through WebMCP. In English or हिन्दी.
              </p>
              <ul className="mt-6 flex flex-wrap gap-2 font-mono text-xs">
                {["highlight", "read_screen", "fire_demo_failure", "show_station", "report_incident", "read_metrics"].map((t) => (
                  <li key={t} className="rounded-md bg-white/5 px-2.5 py-1 text-white/70 ring-1 ring-white/10 first:text-amber-300 first:ring-amber-300/40">{t}</li>
                ))}
              </ul>
            </div>
            <ul className="space-y-2.5">
              {VOICE.map(([who, said]) => (
                <li key={said} className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${who === "you" ? "ml-auto rounded-tr-md bg-white text-zinc-900" : "rounded-tl-md bg-white/10 text-white/90"}`}>
                  {said}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="trust" className="scroll-mt-14 px-4 py-24">
          <h2 className="mx-auto max-w-2xl text-center text-4xl font-medium tracking-tight text-balance sm:text-5xl">AI that acts needs a gate. The gate shouldn&apos;t be AI.</h2>
          <div className="mx-auto mt-12 grid max-w-6xl gap-3 md:grid-cols-3">
            {RULES.map(([t, d], k) => (
              <div key={t} className="rounded-2xl bg-white p-6 ring-1 ring-black/5">
                <span className="font-mono text-xs text-zinc-400">Rule {k + 1}</span>
                <h3 className="mt-2 text-lg font-medium">{t}</h3>
                <p className="mt-1 text-sm text-zinc-600">{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="film" className="scroll-mt-14 px-4 py-24">
          <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[2fr_3fr]">
            <div>
              <h2 className="text-4xl font-medium tracking-tight sm:text-5xl">Why we built Night Watch</h2>
              <p className="mt-4 text-zinc-600">
                03:07. A pipeline fails. Your phone buzzes, and someone half asleep has to read 658 lines of logs to find
                the one that matters, on line 653.
              </p>
              <p className="mt-3 text-zinc-600">
                Night Watch reads it first. It quotes the evidence, lets the safe fixes run, and wakes a person only for
                the decisions that need one.
              </p>
            </div>
            <video controls preload="none" poster="/landing/film-poster.jpg" className="w-full rounded-2xl bg-black shadow-xl ring-1 ring-black/10">
              <source src="/landing/night-watch-film.mp4" type="video/mp4" />
            </video>
          </div>
        </section>

        <section id="faq" className="scroll-mt-14 px-4 py-24">
          <h2 className="text-center text-4xl font-medium tracking-tight sm:text-5xl">Questions</h2>
          <div className="mx-auto mt-10 max-w-3xl divide-y divide-black/10 border-y border-black/10">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {q}<span className="text-xl text-zinc-400 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-zinc-600">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="px-4 pb-24">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[#22346e] px-6 py-16 text-center text-white">
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,.12)_1px,transparent_1.2px)] bg-[length:7px_7px]" />
            <h2 className="relative text-4xl font-medium tracking-tight text-balance">Let Night Watch take the night shift</h2>
            <Link href="/control" className="relative mt-8 inline-block rounded-full bg-white px-5 py-2.5 text-sm font-medium text-zinc-900 transition hover:bg-white/90">Open the Control Room</Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-black/10 px-4 py-8 text-sm text-zinc-500">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2">
          <span className="flex items-center gap-2"><LogoMark className="size-5" />© 2026 Night Watch</span>
          {[["/control", "Control Room"], ["/line", "Office Line"], ["/chat", "FactoryChat"], ["/metrics", "Metrics"]].map(([h, l]) => (
            <Link key={h} href={h} className="hover:text-zinc-900">{l}</Link>
          ))}
        </div>
      </footer>
    </div>
  );
}
