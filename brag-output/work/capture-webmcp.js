// Captures Autopilot's WebMCP highlight tool pointing at NW-0003 in the real Control Room (2x), plus the card box.
const { chromium } = require("playwright");
const fs = require("fs");
const OUT = process.argv[2];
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
const run = (p, name, input) => p.evaluate(async ([n, i]) => {
  const t = (await document.modelContext.getTools()).find((x) => x.name === n);
  return JSON.parse(await document.modelContext.executeTool(t, i));
}, [name, input]);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  await p.goto("http://localhost:3000/control"); await p.waitForTimeout(2500); await p.evaluate(HIDE_DEV);
  await run(p, "highlight", { text: "NW-0003" }); await p.waitForTimeout(3200);  // scroll lands, outline fully fades
  await p.evaluate(HIDE_DEV);
  await p.screenshot({ path: `${OUT}/webmcp-before.png` });                      // in view, no outline
  await run(p, "highlight", { text: "NW-0003" }); await p.waitForTimeout(90);     // same spot: outline at full strength
  await p.screenshot({ path: `${OUT}/webmcp-highlight.png` });
  const box = await p.locator(".nw-incident").first().boundingBox();
  const tools = await p.evaluate(async () => (await document.modelContext.getTools()).map((t) => t.name));
  fs.writeFileSync(`${OUT}/webmcp.json`, JSON.stringify({ card: box, tools }, null, 1));
  console.log(JSON.stringify({ box, tools }));
  await b.close();
})();
