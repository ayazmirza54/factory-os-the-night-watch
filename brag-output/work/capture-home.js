// The landing page for the "home" scene: one tall 2x capture (hero, product tour, pipeline), Autopilot launcher hidden.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  await p.goto(process.argv[2] || "https://factory-os-night-watch.vercel.app/", { waitUntil: "networkidle" });
  await p.waitForSelector('text="Approved"', { timeout: 20000 }); // the pipeline demo has played through
  await p.evaluate(() => { for (let i = 1; i < 1e5; i++) clearInterval(i); }); // freeze the demo at "Approved"
  await p.waitForTimeout(800);
  await p.evaluate(() => { for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el); if (cs.position === "fixed" && cs.zIndex !== "-10") el.style.display = "none"; } });
  const box = await p.locator("text=Every failure, read before you wake up").boundingBox();
  const top = await p.evaluate(() => window.scrollY);
  await p.screenshot({ path: `${__dirname}/../film/assets/ui/home.png`, fullPage: true, clip: { x: 0, y: 0, width: 1920, height: 3240 } });
  console.log("hero h", await p.evaluate(() => document.querySelector("section").offsetHeight), "pipeline title y", box.y + top);
  await b.close();
})();
