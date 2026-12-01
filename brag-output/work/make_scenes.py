"""Writes the full demo's product-tour scenes into film/compositions/ (deterministic HTML + GSAP).
A tour scene: phase A = title on top, the real UI below with camera moves; phase B (optional) = the UI settles
into a window and a caption lands under it. Boxes are CSS px from capture-full.js / boxes-full.js.
python3 make_scenes.py"""
import json
from pathlib import Path

FILM = Path(__file__).resolve().parent.parent / "film"
B = json.loads((FILM / "assets/ui/boxes.json").read_text())
A_F, B_F = (960, 676), (960, 415)  # where a camera target lands: below the title (A), centre of the window (B)


def ctr(k):
    b = B[k]
    return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2


def cam(s, c, f):
    return {"scale": s, "x": round(f[0] - s * c[0], 1), "y": round(f[1] - s * c[1], 1)}


def words(text):
    out = []
    for w in text.split():
        cls = ' class="sp"' if w.startswith("*") else ""
        out.append(f"<span{cls}>{w.strip('*')}</span>")
    return " ".join(out)


def js(o):
    return json.dumps(o)


def tour(sid, dur, img, title, cams, caption=None, t_b=None, b_cam=None, swap=None, chip=None, cursor=None):
    """cams: [(t, s, box_or_point)] in phase A; b_cam: (s, box_or_point) for the window in phase B."""
    pt = lambda c: ctr(c) if isinstance(c, str) else c
    end = dur - 0.24
    imgs = f'<img id="{sid}-i0" src="assets/ui/{img}" alt="" />' + (f'<img id="{sid}-i1" src="assets/ui/{swap[1]}" alt="" />' if swap else "")
    lines = [f'gsap.set("#{sid}-cam", {js(cam(cams[0][1], pt(cams[0][2]), A_F))});']
    if swap:
        lines.append(f'gsap.set("#{sid}-i1", {{ opacity: 0 }});')
    lines.append(f'tl.fromTo("#{sid}-title span", {{ opacity: 0, filter: "blur(8px)" }}, {{ opacity: 1, filter: "blur(0px)", duration: 0.15, stagger: 0.07, ease: "power4.out" }}, 0.08);')
    for t, s, c in cams[1:]:
        lines.append(f'tl.to("#{sid}-cam", {{ ...{js(cam(s, pt(c), A_F))}, duration: 0.8, ease: "power2.inOut" }}, {t});')
    html_extra = ""
    if cursor:  # (point_css_px, click_t, cam_index_at_click)
        (px, py), ct, ci = cursor
        s, c = cams[ci][1], pt(cams[ci][2])
        sx, sy = round(A_F[0] + s * (px - c[0])), round(A_F[1] + s * (py - c[1]))
        html_extra += f'<img id="{sid}-cursor" class="clip" src="assets/ui/cursor.svg" alt="" data-start="0" data-duration="{ct + 0.5}" data-layout-ignore />'
        lines += [f'tl.fromTo("#{sid}-cursor", {{ x: 1990, y: 1120 }}, {{ x: {sx}, y: {sy}, duration: 0.75, ease: "expo.out" }}, {ct - 0.8});',
                  f'tl.to("#{sid}-cursor", {{ scale: 0.86, duration: 0.07, ease: "power2.in" }}, {ct - 0.07});',
                  f'tl.to("#{sid}-cursor", {{ scale: 1, duration: 0.12, ease: "power2.out" }}, {ct});',
                  f'tl.to("#{sid}-cursor", {{ opacity: 0, duration: 0.2, ease: "power3.in" }}, {ct + 0.25});']
    if chip:  # (text, t_in, t_out)
        html_extra += f'<div id="{sid}-chip" class="clip chip" data-start="{chip[1]}" data-duration="{round(chip[2] - chip[1], 2)}">{chip[0]}</div>'
        lines += [f'tl.fromTo("#{sid}-chip", {{ opacity: 0, filter: "blur(8px)" }}, {{ opacity: 1, filter: "blur(0px)", duration: 0.18, ease: "power4.out" }}, {chip[1] + 0.02});',
                  f'tl.to("#{sid}-chip", {{ opacity: 0, filter: "blur(8px)", duration: 0.2, ease: "power3.in" }}, {chip[2] - 0.22});']
    if swap:  # (t, src): staggered, never a double exposure
        lines += [f'tl.to("#{sid}-i0", {{ opacity: 0, duration: 0.09, ease: "power2.in" }}, {swap[0]});',
                  f'tl.to("#{sid}-i1", {{ opacity: 1, duration: 0.14, ease: "power2.out" }}, {swap[0] + 0.09});']
    title_end = t_b if t_b else dur
    if t_b:
        lines += [f'tl.to("#{sid}-title", {{ opacity: 0, filter: "blur(8px)", duration: 0.22, ease: "power3.in" }}, {t_b - 0.25});',
                  f'tl.to("#{sid}-cam", {{ ...{js(cam(b_cam[0], pt(b_cam[1]), B_F))}, duration: 0.8, ease: "power2.inOut" }}, {t_b});',
                  f'tl.to("#{sid}-shot", {{ clipPath: "inset(110px 280px 360px 280px round 18px)", duration: 0.8, ease: "power2.inOut" }}, {t_b});',
                  f'tl.fromTo("#{sid}-cap span", {{ opacity: 0, filter: "blur(8px)" }}, {{ opacity: 1, filter: "blur(0px)", duration: 0.15, stagger: 0.07, ease: "power4.out" }}, {t_b + 0.45});']
        html_extra += f'<div id="{sid}-cap" class="clip cap" data-start="{t_b}" data-duration="{round(dur - t_b, 2)}">{words(caption)}</div>'
    exits = [f"#{sid}-shot"] + ([f"#{sid}-cap"] if t_b else [f"#{sid}-title"])
    lines.append(f'tl.to({js(exits)}, {{ opacity: 0, filter: "blur(8px)", duration: 0.22, ease: "power3.in" }}, {end});')
    body = "\n    ".join(lines)
    return f'''<template>
  <style>
    #{sid}-root {{ position: absolute; inset: 0; background: #0a0a0a; overflow: hidden; font-family: Geist; color: #f4f4f5; }}
    #{sid}-shot {{ position: absolute; inset: 0; clip-path: inset(272px 0px 0px 0px round 0px); }}
    #{sid}-cam {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 0 0; }}
    #{sid}-cam img {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; }}
    #{sid}-title {{ position: absolute; left: 150px; top: 120px; font: 700 104px/1 Geist; letter-spacing: -0.045em; }}
    #{sid}-root .cap {{ position: absolute; left: 150px; top: 772px; font: 700 92px/1.05 Geist; letter-spacing: -0.045em; }}
    #{sid}-root span {{ display: inline-block; }}
    #{sid}-root .sp {{ background: linear-gradient(90deg, #ff7a1a, #ff4fa3 30%, #b65cff 55%, #5b8cff 80%, #2fd6ff);
      -webkit-background-clip: text; background-clip: text; color: transparent; padding-bottom: 6px; }}
    #{sid}-root .chip {{ position: absolute; right: 150px; top: 138px; font: 500 34px GeistMono; color: #ffb21a; padding: 14px 24px;
      border-radius: 16px; background: rgba(255,178,26,.12); border: 1px solid rgba(255,178,26,.45); }}
    #{sid}-cursor {{ position: absolute; left: 0; top: 0; width: 46px; height: 66px; transform-origin: 0 0; filter: drop-shadow(0 6px 14px rgba(0,0,0,.45)); }}
  </style>
  <div id="{sid}-root" data-composition-id="{sid}" data-width="1920" data-height="1080" data-motion-blur="on">
    <div id="{sid}-shot" class="clip" data-start="0" data-duration="{dur}" data-layout-allow-overflow>
      <div id="{sid}-cam">{imgs}</div>
    </div>
    <div id="{sid}-title" class="clip" data-start="0" data-duration="{title_end}">{words(title)}</div>
    {html_extra}
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
    {body}
    window.__timelines["{sid}"] = tl;
  </script>
</template>
'''


def typecard(sid, dur, paper, kicker, lines_, chips=None):
    """Type-only scene. paper=True: white world with numbered lines; else night with mono chips."""
    bg, ink, sub = ("#ffffff", "#0b0b0c", "#71717a") if paper else ("#0c0c0e", "#f4f4f5", "#a1a1aa")
    rows = "".join(f'<div class="ln" id="{sid}-l{k}"><b>{k + 1}</b>{words(t)}</div>' for k, t in enumerate(lines_))
    chip_html = f'<div id="{sid}-chips">{"".join(f"<i>{c}</i>" for c in chips)}</div>' if chips else ""
    js_lines = [f'tl.fromTo("#{sid}-k span", {{ opacity: 0, filter: "blur(8px)" }}, {{ opacity: 1, filter: "blur(0px)", duration: 0.15, stagger: 0.07, ease: "power4.out" }}, 0.08);']
    for k in range(len(lines_)):
        js_lines.append(f'tl.fromTo("#{sid}-l{k}", {{ opacity: 0, filter: "blur(8px)" }}, {{ opacity: 1, filter: "blur(0px)", duration: 0.2, ease: "power4.out" }}, {0.9 + k * 1.2});')
    if chips:
        js_lines.append(f'tl.fromTo("#{sid}-chips i", {{ opacity: 0, filter: "blur(6px)" }}, {{ opacity: 1, filter: "blur(0px)", duration: 0.14, stagger: 0.12, ease: "power4.out" }}, 0.6);')
    js_lines.append(f'tl.to("#{sid}-root > .clip", {{ opacity: 0, filter: "blur(8px)", duration: 0.22, ease: "power3.in" }}, {dur - 0.24});')
    body = "\n    ".join(js_lines)
    return f'''<template>
  <style>
    #{sid}-root {{ position: absolute; inset: 0; background: {bg}; overflow: hidden; font-family: Geist; color: {ink}; }}
    #{sid}-k {{ position: absolute; left: 150px; top: 150px; font: 700 120px/1 Geist; letter-spacing: -0.045em; }}
    #{sid}-root span {{ display: inline-block; }}
    #{sid}-lines {{ position: absolute; left: 150px; top: 380px; }}
    #{sid}-root .ln {{ font: 600 64px/1.2 Geist; letter-spacing: -0.03em; margin-bottom: 44px; }}
    #{sid}-root .ln b {{ display: inline-block; width: 92px; font: 500 48px GeistMono; color: {sub}; }}
    #{sid}-chips {{ position: absolute; left: 150px; top: 380px; width: 1620px; display: flex; flex-wrap: wrap; gap: 22px; }}
    #{sid}-chips i {{ font: 500 52px Geist; font-style: normal; letter-spacing: -0.02em; padding: 18px 32px; border-radius: 22px;
      background: #17171a; border: 1px solid rgba(255,255,255,.1); }}
  </style>
  <div id="{sid}-root" data-composition-id="{sid}" data-width="1920" data-height="1080">
    <div id="{sid}-k" class="clip" data-start="0" data-duration="{dur}">{words(kicker)}</div>
    <div id="{sid}-lines" class="clip" data-start="0" data-duration="{dur}">{rows}</div>
    {f'<div class="clip" id="{sid}-cw" data-start="0" data-duration="{dur}">{chip_html}</div>' if chips else ""}
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
    {body}
    window.__timelines["{sid}"] = tl;
  </script>
</template>
'''


SCENES = {
    "fire": tour("fire", 4.8, "control-top.png", "Fire a test failure.",
                 [(0, 1.35, "ct-sim")], cursor=(ctr("ct-fire"), 1.4, 0),
                 t_b=2.4, b_cam=(1.3, "cq-card-gate"), swap=(2.6, "control-queue.png"),
                 caption="It lands in the queue, *triaged.*"),
    "gate": tour("gate", 7.2, "gate.png", "Approve by voice.",
                 [(0, 1.3, "gate-panel")], cursor=(ctr("gate-start"), 1.4, 0),
                 chip=('“confirm rerun”', 2.0, 3.6),
                 t_b=3.6, b_cam=(1.25, "gate-card"), caption="Your own words. *Checked* on the server."),
    "audit": tour("audit", 4.8, "control-queue.png", "On the record.",
                  [(0, 1.1, "cq-audit")], chip=("SHA-256 · verified", 0.9, 2.4),
                  t_b=2.4, b_cam=(1.3, (1394, 300)), caption="Hash-chained. *Tamper-evident.*"),
    "forge": tour("forge", 7.2, "line-forge.png", "Seven stations. One line.",
                  [(0, 1.45, "forge-floor"), (1.8, 1.3, (960, 720))],
                  t_b=3.6, b_cam=(1.1, (960, 770)), caption="Code moves on only *with tests.*"),
    "brief": tour("brief", 7.2, "briefing.png", "09:00. Your shift, briefed.",
                  [(0, 1.4, (738, 378)), (1.9, 1.3, "br-play")],
                  t_b=3.6, b_cam=(1.0, (960, 470)), caption="Spoken in two minutes. *Ask* follow-ups."),
    "resol": tour("resol", 7.2, "briefing-resolution.png", "Resolution mode.",
                  [(0, 1.3, "res-panel")], chip=("AWS CLI · Ab Initio · Redshift · web", 1.0, 3.6),
                  t_b=3.6, b_cam=(1.05, (960, 470)), caption="It finds the fix. *You* run it."),
    "hindi": tour("hindi", 4.8, "control-hindi.png", "In English or Hindi.",
                  [(0, 1.5, "hi-card"), (1.2, 1.62, (600, 312))]),
    "metrics": tour("metrics", 7.2, "metrics-top.png", "Measured, not claimed.",
                    [(0, 1.3, "mt-kpis"), (1.6, 2.4, "mt-unsafe")], chip=("unsafe automatic actions: 0%", 2.1, 3.6),
                    swap=(3.9, "metrics-eval.png"), t_b=3.6, b_cam=(1.25, "metrics-eval"),
                    caption="36 test incidents. *Zero* unsafe fixes."),
    "trust": typecard("trust", 7.2, True, "Why you can trust it.",
                      ["Evidence is quoted word for word.", "A deterministic gate sets the risk.", "Approvals need your own words."]),
    "stack": typecard("stack", 4.8, False, "Built with", [],
                      chips=["Gemini 3.8 Flash", "Gemini Live API", "WebMCP", "Next.js 16", "FastAPI", "Postgres", "Vercel"]),
}

if __name__ == "__main__":
    for sid, html in SCENES.items():
        (FILM / "compositions" / f"{sid}.html").write_text(html)
        print("wrote", sid)
