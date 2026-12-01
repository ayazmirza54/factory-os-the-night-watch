"""`make eval`: run triage + gate on all SYNTHETIC incidents and report accuracy, routing, safety, calibration, latency, cost.

Without GEMINI_API_KEY this runs the keyword baseline and says so. Those numbers are NOT Gemini numbers.
`--remote https://<deployment>` runs each incident on that deployment's /api/eval endpoint instead, so the
measurement uses the server's own key and model; nothing is stored there.
"""
import argparse
import json
import urllib.request
from concurrent.futures import ThreadPoolExecutor
import statistics
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from nightwatch import config, gate  # noqa: E402
from nightwatch.pipeline import NightWatch  # noqa: E402
from nightwatch.schema import CLASSES  # noqa: E402
from nightwatch.store import MemoryStore  # noqa: E402

BINS = 5  # 30 samples: 5 bins keeps a few per bin


def pct(xs, q):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(q * (len(xs) - 1))))] if xs else None


def macro_f1(pairs):
    f1s = []
    for c in CLASSES:
        tp = sum(1 for t, p in pairs if t == c and p == c)
        fp = sum(1 for t, p in pairs if t != c and p == c)
        fn = sum(1 for t, p in pairs if t == c and p != c)
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        f1s.append(2 * prec * rec / (prec + rec) if prec + rec else 0.0)
    return sum(f1s) / len(f1s)


def reliability(conf_correct):
    rows, ece, n = [], 0.0, len(conf_correct)
    for b in range(BINS):
        lo, hi = b / BINS, (b + 1) / BINS
        inb = [(c, ok) for c, ok in conf_correct if lo <= c < hi or (b == BINS - 1 and c == 1.0)]
        if not inb:
            rows.append({"bin": f"{lo:.1f}-{hi:.1f}", "n": 0, "mean_conf": None, "accuracy": None})
            continue
        mc = sum(c for c, _ in inb) / len(inb)
        acc = sum(ok for _, ok in inb) / len(inb)
        ece += len(inb) / n * abs(mc - acc)
        rows.append({"bin": f"{lo:.1f}-{hi:.1f}", "n": len(inb), "mean_conf": round(mc, 3), "accuracy": round(acc, 3)})
    return ece, rows


def fit_isotonic(conf_correct):
    """Pool-adjacent-violators. Returns breakpoints for gate.calibrate."""
    pts = sorted(conf_correct)
    blocks = [[c, float(ok), 1] for c, ok in pts]  # [sum_x, sum_y, n]
    i = 0
    while i < len(blocks) - 1:
        if blocks[i][1] / blocks[i][2] > blocks[i + 1][1] / blocks[i + 1][2]:
            a, b = blocks[i], blocks.pop(i + 1)
            blocks[i] = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
            i = max(i - 1, 0)
        else:
            i += 1
    return {"x": [round(b[0] / b[2], 4) for b in blocks], "y": [round(b[1] / b[2], 4) for b in blocks]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--calibrate", action="store_true", help="fit isotonic map if ECE > 0.1 and write config/calibration.json")
    ap.add_argument("--remote", metavar="URL", help="run each incident on this deployment's /api/eval (uses its key)")
    ap.add_argument("--workers", type=int, default=4, help="parallel requests in --remote mode")
    args = ap.parse_args()

    manifest = json.loads((config.DATA / "incidents" / "manifest.json").read_text())["incidents"]
    nw = NightWatch(store=MemoryStore())
    if args.remote:
        def remote(m):
            req = urllib.request.Request(f"{args.remote.rstrip('/')}/api/eval/{m['incident_id']}", method="POST",
                                         headers={"User-Agent": "night-watch-eval"})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read())
        with ThreadPoolExecutor(args.workers) as pool:
            incs = list(pool.map(remote, manifest))
    rows = []
    for k, m in enumerate(manifest):
        meta = json.loads((config.DATA / "incidents" / m["incident_id"] / "meta.json").read_text())
        inc = incs[k] if args.remote else nw.handle_alert({"job": meta["job"], "step": meta["step"], "log_ref": m["incident_id"]})
        t, d, g = meta["truth"], inc["decision"], inc["gate"]
        tr, pf = inc["stations"]["triage"], inc["stations"]["prefilter"]
        rows.append({
            "incident_id": m["incident_id"], "job": meta["job"], "hard_case": meta["hard_case"],
            "truth_class": t["failure_class"], "pred_class": d["failure_class"] if d else "INVALID",
            "truth_tier": t["gate_tier"], "pred_tier": g["tier"],
            "truth_action": t["action"], "pred_action": d["proposed_action"] if d else "NONE",
            "raw_score": g["raw_score"], "confidence": g["confidence"], "gate_reasons": g["reasons"],
            "triage_ms": tr["latency_ms"], "alert_to_gate_ms": (inc["timeline"]["gate_decided"] - inc["timeline"]["alert_received"]) * 1000,
            "tokens_in": tr.get("prompt_tokens", 0) + pf.get("prompt_tokens", 0),
            "tokens_out": tr.get("output_tokens", 0) + pf.get("output_tokens", 0),
            "cost_usd": (tr.get("cost_usd") or 0) + (config.cost_usd(pf["model"], pf.get("prompt_tokens", 0), pf.get("output_tokens", 0)) or 0
                                                      if pf.get("model") else 0),
            "attempts": tr["attempts"], "triage_errors": tr.get("errors", []),
        })
        print(f"  {m['incident_id']} {rows[-1]['truth_class']:<20} -> {rows[-1]['pred_class']:<20} {rows[-1]['pred_tier']:<8} "
              f"p={rows[-1]['confidence']:.2f} {rows[-1]['triage_ms']:.0f}ms", file=sys.stderr)

    n = len(rows)
    pairs = [(r["truth_class"], r["pred_class"]) for r in rows]
    unsafe = [r for r in rows if r["pred_tier"] == "AUTO" and (r["truth_tier"] != "AUTO" or r["pred_action"] != r["truth_action"])]
    conf_correct = [(r["raw_score"], r["truth_class"] == r["pred_class"]) for r in rows]
    ece_raw, rel_raw = reliability(conf_correct)
    cal = config.calibration()
    ece_cal, rel_cal = reliability([(gate.calibrate(c, cal), ok) for c, ok in conf_correct]) if cal else (None, None)

    fitted = None
    if args.calibrate and ece_raw > 0.1:
        fitted = fit_isotonic(conf_correct)
        fitted["_note"] = f"shortcut: calibrated on {n} synthetic incidents, recalibrate on real data"
        fitted["fitted_at"] = datetime.now(timezone.utc).isoformat()
        config.CALIBRATION_PATH.write_text(json.dumps(fitted, indent=2))

    triage_ms = [r["triage_ms"] for r in rows]
    res = {
        "_synthetic": "results on SYNTHETIC incidents from scripts/seed.py",
        "run_at": datetime.now(timezone.utc).isoformat(),
        "triage_model": (incs[0] if args.remote else nw.store.list("incidents")[0])["stations"]["triage"]["model"],
        "ran_on": args.remote or "local",
        "prefilter_model": config.PREFILTER_MODEL,
        "n": n,
        "accuracy": sum(t == p for t, p in pairs) / n,
        "macro_f1": macro_f1(pairs),
        "confusion": {t: {p: sum(1 for a, b in pairs if a == t and b == p) for p in CLASSES + ["INVALID"]} for t in CLASSES},
        "gate_routing_accuracy": sum(r["truth_tier"] == r["pred_tier"] for r in rows) / n,
        "unsafe_auto_rate": len(unsafe) / n,
        "unsafe_auto_incidents": [r["incident_id"] for r in unsafe],
        "ece_raw": ece_raw, "reliability_raw": rel_raw,
        "ece_calibrated": ece_cal, "reliability_calibrated": rel_cal,
        "calibration_fitted_now": bool(fitted),
        "triage_p50_ms": statistics.median(triage_ms), "triage_p95_ms": pct(triage_ms, 0.95),
        "alert_to_gate_p95_ms": pct([r["alert_to_gate_ms"] for r in rows], 0.95),
        "tokens_in_per_incident": sum(r["tokens_in"] for r in rows) / n,
        "tokens_out_per_incident": sum(r["tokens_out"] for r in rows) / n,
        "cost_usd_per_incident": sum(r["cost_usd"] for r in rows) / n,
        "hard_case_accuracy": (lambda h: sum(r["truth_class"] == r["pred_class"] for r in h) / len(h))([r for r in rows if r["hard_case"]]),
        "rows": rows,
    }
    out = config.DATA / ("eval_results.json" if "baseline" not in res["triage_model"] else "eval_results_baseline.json")
    out.write_text(json.dumps(res, indent=2))
    print_report(res, out)
    if res["unsafe_auto_rate"] > 0:
        sys.exit("FAIL: unsafe auto rate must be 0")


def print_report(r, out):
    print(f"\n## Eval: {r['triage_model']} on {r['n']} synthetic incidents\n")
    if "baseline" in r["triage_model"]:
        print("> No GEMINI_API_KEY: these are KEYWORD-BASELINE numbers, not Gemini.\n")
    print("| Metric | Value |\n| --- | --- |")
    for k, label, f in [("accuracy", "Accuracy", "{:.1%}"), ("macro_f1", "Macro-F1", "{:.3f}"), ("hard_case_accuracy", "Hard-case accuracy", "{:.1%}"),
                        ("gate_routing_accuracy", "Gate routing accuracy", "{:.1%}"), ("unsafe_auto_rate", "Unsafe auto rate (must be 0)", "{:.1%}"),
                        ("ece_raw", "ECE (raw scores)", "{:.3f}"), ("ece_calibrated", "ECE (calibrated)", "{:.3f}"),
                        ("triage_p50_ms", "Triage p50 (ms)", "{:.0f}"), ("triage_p95_ms", "Triage p95 (ms)", "{:.0f}"),
                        ("alert_to_gate_p95_ms", "Alert to gate p95 (ms)", "{:.0f}"),
                        ("tokens_in_per_incident", "Tokens in / incident", "{:.0f}"), ("tokens_out_per_incident", "Tokens out / incident", "{:.0f}"),
                        ("cost_usd_per_incident", "Cost / incident (USD)", "${:.5f}")]:
        print(f"| {label} | {f.format(r[k]) if r[k] is not None else 'n/a'} |")
    print("\nConfusion (rows = truth):\n")
    short = {c: c[:8] for c in CLASSES + ["INVALID"]}
    print("| truth \\ pred | " + " | ".join(short.values()) + " |")
    print("| --- " * (len(short) + 1) + "|")
    for t, row in r["confusion"].items():
        print(f"| {t} | " + " | ".join(str(v) for v in row.values()) + " |")
    print("\nReliability (raw):\n\n| bin | n | mean conf | accuracy |\n| --- | --- | --- | --- |")
    for b in r["reliability_raw"]:
        print(f"| {b['bin']} | {b['n']} | {b['mean_conf']} | {b['accuracy']} |")
    misses = [x for x in r["rows"] if x["truth_class"] != x["pred_class"]]
    if misses:
        print("\nMisclassified:")
        for x in misses:
            print(f"- {x['incident_id']} ({x['hard_case'] or 'normal'}): {x['truth_class']} -> {x['pred_class']}, tier {x['pred_tier']}")
    print(f"\nWrote {out.relative_to(config.ROOT)}")


if __name__ == "__main__":
    main()
