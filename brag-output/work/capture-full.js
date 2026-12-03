// Extra 2x captures for the full demo: Resolution mode, Metrics, Hindi summaries, Code Forge / Test Gate bays.
const { chromium } = require("playwright");
const fs = require("fs");
const OUT = process.argv[2];
const boxes = JSON.parse(fs.readFileSync(`${OUT}/boxes.json`));
const HIDE_DEV = () => {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const hide = [];
  for (let n; (n = walk.nextNode()); ) {
    const t = n.textContent.trim();
    if (/GEMINI_API_KEY|keyword baseline|^baseline$/.test(t)) hide.push(n.parentElement);
    if (/keyword baseline/.test(t)) n.parentElement.dataset.gone = "1";
    if (/triage p50/.test(t)) hide.push(n.parentElement.closest(".rounded-full"));
  }
  hide.forEach((el) => el && (el.dataset.gone ? (el.style.display = "none") : (el.style.visibility = "hidden")));
  document.querySelectorAll("[data-sonner-toaster], nextjs-portal").forEach((t) => (t.style.display = "none"));
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  const settle = async (ms = 1500) => { await p.waitForTimeout(ms); await p.evaluate(HIDE_DEV); await p.waitForTimeout(150); };
  const box = async (name, loc) => { const r = await loc.first().boundingBox(); boxes[name] = r && Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v)])); };
  const shot = async (name) => { await p.evaluate(HIDE_DEV); await p.screenshot({ path: `${OUT}/${name}.png` }); console.log("shot", name); };
  const top = async (loc, offset) => { await p.evaluate(([y]) => window.scrollTo(0, y), [(await loc.first().evaluate((el) => el.getBoundingClientRect().top + window.scrollY)) - offset]); await p.waitForTimeout(400); };

  await p.goto("http://localhost:3000/briefing"); await settle(2500);
  await p.getByRole("tab", { name: /Resolution/ }).click(); await settle(800);
  await box("res-panel", p.getByRole("tabpanel"));
  await shot("briefing-resolution");

  await p.goto("http://localhost:3000/metrics"); await settle(2500);
  await shot("metrics-top");
  await top(p.getByText("Eval detail"), 140); await settle(500);
  await box("metrics-eval", p.getByText("Eval detail").locator("xpath=ancestor::div[@data-slot='card'][1]"));
  await shot("metrics-eval");

  await p.goto("http://localhost:3000/line?station=forge"); await settle(2500);
  await top(p.getByRole("region", { name: "Factory floor" }), 40); await settle(400);
  await box("forge-bay", p.locator("ol[aria-label^='Now at']").first().locator("xpath=ancestor::li[1]"));
  await shot("line-forge");

  await p.evaluate(() => localStorage.setItem("nw-lang", "hi"));
  await p.goto("http://localhost:3000/control"); await settle(2500);
  await top(p.locator(".nw-incident"), 160); await settle(400);
  await box("hi-card", p.locator(".nw-incident").first());
  await shot("control-hindi");
  await p.evaluate(() => localStorage.setItem("nw-lang", "en"));

  fs.writeFileSync(`${OUT}/boxes.json`, JSON.stringify(boxes, null, 2));
  console.log(JSON.stringify({ res: boxes["res-panel"], ev: boxes["metrics-eval"], forge: boxes["forge-bay"], hi: boxes["hi-card"] }));
  await b.close();
})();
