// Renders every brand asset from one source: `node scripts/brand.mjs` (uses the preinstalled Playwright Chromium).
// Mark: a crescent moon (Night Watch) over a pixel-spectrum voice wave (Autopilot), in the app's voice-wave colours.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(import.meta.url)("playwright"); // the preinstalled one is require()-able
const SPECTRUM = ["#ff7a1a", "#ff4fa3", "#b65cff", "#5b8cff", "#2fd6ff"];
const FONT = join(ROOT, "node_modules/geist/dist/fonts");

// ---------- the mark (64x64 grid) ----------
const WAVE = [1, 2, 2, 3, 3, 2, 2, 1]; // pixel columns, in cells
export function mark({ tile = true, rounded = true } = {}) {
  const cells = WAVE.flatMap((h, c) => Array.from({ length: h }, (_, r) =>
    `<rect x="${12 + c * 5}" y="${49 - r * 5}" width="4" height="4" rx="0.8"/>`)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="nw-s" gradientUnits="userSpaceOnUse" x1="12" y1="0" x2="52" y2="0">
      ${SPECTRUM.map((c, i) => `<stop offset="${i / (SPECTRUM.length - 1)}" stop-color="${c}"/>`).join("")}
    </linearGradient>
    <linearGradient id="nw-m" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff6dc"/><stop offset="1" stop-color="#ffc24a"/>
    </linearGradient>
    <radialGradient id="nw-g" cx="0.5" cy="0.38" r="0.6">
      <stop offset="0" stop-color="#ffb21a" stop-opacity="0.22"/><stop offset="1" stop-color="#ffb21a" stop-opacity="0"/>
    </radialGradient>
    <mask id="nw-c"><rect width="64" height="64" fill="#fff"/><circle cx="39.5" cy="17.5" r="11.5" fill="#000"/></mask>
  </defs>
  ${tile ? `<rect width="64" height="64" ${rounded ? 'rx="15"' : ""} fill="#0c0c0e"/>
  <rect width="64" height="64" ${rounded ? 'rx="15"' : ""} fill="url(#nw-g)"/>
  ${rounded ? '<rect x=".75" y=".75" width="62.5" height="62.5" rx="14.25" fill="none" stroke="#fff" stroke-opacity=".09" stroke-width="1.5"/>' : ""}` : ""}
  <circle cx="32" cy="24" r="13" fill="url(#nw-m)" mask="url(#nw-c)"/>
  <g fill="url(#nw-s)">${cells}</g>
</svg>`;
}

const page = (body, w, h) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Geist;src:url(file://${FONT}/geist-sans/Geist-Regular.woff2);font-weight:400}
@font-face{font-family:Geist;src:url(file://${FONT}/geist-sans/Geist-Medium.woff2);font-weight:500}
@font-face{font-family:Geist;src:url(file://${FONT}/geist-sans/Geist-SemiBold.woff2);font-weight:600}
@font-face{font-family:Geist;src:url(file://${FONT}/geist-sans/Geist-Bold.woff2);font-weight:700}
@font-face{font-family:GeistMono;src:url(file://${FONT}/geist-mono/GeistMono-Regular.woff2);font-weight:400}
@font-face{font-family:GeistMono;src:url(file://${FONT}/geist-mono/GeistMono-Medium.woff2);font-weight:500}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${w}px;height:${h}px;overflow:hidden;background:#060607}
</style></head><body>${body}</body></html>`;

// ---------- the social card ----------
const STATIONS = ["Inbox", "Drafting", "Minutes", "Numbers", "Code", "Tests", "Night Watch"];
function card() {
  const line = STATIONS.map((s, i) => {
    const here = i === 6;
    const chip = `<div style="display:flex;align-items:center;gap:8px;padding:9px 14px;border-radius:12px;
      border:1px solid ${here ? "rgba(255,178,26,.9)" : "rgba(255,255,255,.10)"};
      background:${here ? "rgba(255,178,26,.12)" : "rgba(255,255,255,.035)"};
      color:${here ? "#ffc24a" : "#a1a1a8"};font:500 17px Geist;white-space:nowrap">
      <span style="display:grid;place-items:center;width:22px;height:22px;border-radius:99px;
        border:1px solid ${here ? "rgba(255,178,26,.7)" : "rgba(255,255,255,.18)"};font:500 12px GeistMono">${i + 1}</span>
      ${here ? "▶ " : ""}${s}</div>`;
    const belt = i < 6 ? `<div style="display:flex;align-items:center;width:22px">
      <div style="flex:1;height:6px;border-radius:2px;background:repeating-linear-gradient(90deg,rgba(255,255,255,.28) 0 4px,transparent 4px 8px)"></div>
      <div style="width:0;height:0;border-left:6px solid rgba(255,255,255,.45);border-top:5px solid transparent;border-bottom:5px solid transparent"></div></div>` : "";
    return chip + belt;
  }).join("");
  return page(`
  <div style="position:relative;width:1200px;height:630px;overflow:hidden;font-family:Geist;color:#f4f4f5">
    <div style="position:absolute;inset:0;background:
      radial-gradient(700px 420px at 12% -10%,rgba(255,122,26,.20),transparent 60%),
      radial-gradient(760px 460px at 100% 0%,rgba(91,140,255,.18),transparent 62%),
      radial-gradient(900px 300px at 50% 120%,rgba(182,92,255,.22),transparent 60%)"></div>
    <div style="position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.09) 1px,transparent 1.2px);
      background-size:24px 24px;mask-image:radial-gradient(900px 500px at 50% 30%,#000,transparent)"></div>
    <div style="position:absolute;inset:28px;border:1px solid rgba(255,255,255,.08);border-radius:28px"></div>

    <div style="position:absolute;left:72px;top:64px;display:flex;align-items:center;gap:18px">
      <div style="width:76px;height:76px;filter:drop-shadow(0 10px 30px rgba(255,178,26,.25))">${mark()}</div>
      <div>
        <div style="font:700 34px Geist;letter-spacing:-.02em">Night Watch</div>
        <div style="font:500 15px GeistMono;letter-spacing:.32em;color:#8b8b93;margin-top:4px">FACTORY OS</div>
      </div>
      <div style="margin-left:18px;padding:7px 14px;border-radius:99px;border:1px solid rgba(255,255,255,.14);
        background:rgba(255,255,255,.04);font:500 15px Geist;color:#e4e4e7;display:flex;align-items:center;gap:8px">
        <span style="width:8px;height:8px;border-radius:99px;background:#34d399;box-shadow:0 0 12px #34d399"></span>Autopilot</div>
    </div>

    <div style="position:absolute;left:72px;top:186px;width:1000px">
      <div style="font:700 78px/1.02 Geist;letter-spacing:-.035em">Run the whole factory<br>
        <span style="background:linear-gradient(90deg,${SPECTRUM.join(",")});-webkit-background-clip:text;color:transparent">by voice.</span></div>
      <div style="margin-top:22px;font:400 25px/1.4 Geist;color:#a1a1aa;max-width:900px">
        Seven AI stations, a human at every gate. Approve, research and fix in English or Hindi, without touching the screen.</div>
    </div>

    <div style="position:absolute;left:72px;right:72px;top:470px;display:flex;align-items:center">${line}</div>

    <canvas id="wave" width="2400" height="200" style="position:absolute;left:0;bottom:0;width:1200px;height:100px"></canvas>
  </div>
  <script>
    // a still frame of the app's pixel-spectrum voice wave
    const S=${JSON.stringify(SPECTRUM)}.map(h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)));
    const col=u=>{u=Math.min(.999,Math.max(0,u));const f=u*(S.length-1),i=Math.floor(f),t=f-i;return S[i].map((v,k)=>Math.round(v+(S[i+1][k]-v)*t))};
    const hash=(x,y)=>{let h=x*374761393+y*668265263;h=(h^(h>>>13))*1274126177;return((h^(h>>>16))>>>0)/4294967295};
    const c=document.getElementById('wave').getContext('2d');c.scale(2,2);
    const cell=6,cols=Math.floor(1200/cell);
    for(let i=0;i<cols;i++){const u=i/cols,d=(u-.62)/.22,env=Math.exp(-d*d*1.4)*.85+Math.exp(-Math.pow((u-.2)/.14,2))*.45;
      const n=.55+.45*Math.sin(i*.9)*Math.cos(i*.37),rows=Math.max(1,Math.round(env*n*14)),[r,g,b]=col(u);
      for(let k=0;k<rows;k++){if(k>0&&hash(i,k)>1.08-(k/rows)*.7)continue;
        c.fillStyle='rgba('+r+','+g+','+b+','+((1-(k/rows)*.7)*(.45+.55*env))+')';c.fillRect(i*cell,100-cell-k*cell,cell-1.4,cell-1.4)}}
  </script>`, 1200, 630);
}

// ---------- render ----------
const out = (p) => { const f = join(ROOT, p); mkdirSync(dirname(f), { recursive: true }); return f; };
writeFileSync(out("app/icon.svg"), mark());
writeFileSync(out("public/icon.svg"), mark()); // push notifications (public/sw.js)

const browser = await chromium.launch();
const shot = async (html, w, h, file) => {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const tmp = out(`.brand-tmp/${w}x${h}.html`);
  writeFileSync(tmp, html);
  await p.goto(`file://${tmp}`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: out(file), omitBackground: false });
  await p.close();
};
const tile = (size, opts, pad = 0) => page(`<div style="width:${size}px;height:${size}px;padding:${pad}px;background:#0c0c0e">
  <div style="width:100%;height:100%">${mark(opts)}</div></div>`, size, size);

await shot(tile(180, { rounded: false }), 180, 180, "app/apple-icon.png"); // iOS rounds the corners itself
await shot(tile(192, { rounded: false }), 192, 192, "public/icon-192.png");
await shot(tile(512, { rounded: false }), 512, 512, "public/icon-512.png");
await shot(tile(512, { rounded: false }, 56), 512, 512, "public/icon-maskable-512.png"); // inside Android's safe zone
for (const s of [16, 32, 48]) await shot(tile(s, { rounded: false }), s, s, `.brand-tmp/fav-${s}.png`);
await shot(card(), 1200, 630, "app/opengraph-image.png");
await shot(card(), 1200, 630, "app/twitter-image.png");
await browser.close();
// favicon.ico: Turbopack needs RGBA PNGs inside the .ico
const { execFileSync } = createRequire(import.meta.url)("node:child_process");
execFileSync("python3", ["-c", `from PIL import Image
imgs=[Image.open('${ROOT}/.brand-tmp/fav-%d.png' % s).convert('RGBA') for s in (16,32,48)]
imgs[2].save('${ROOT}/app/favicon.ico', sizes=[(16,16),(32,32),(48,48)], append_images=imgs[:2])`]);
console.log("brand assets written");
