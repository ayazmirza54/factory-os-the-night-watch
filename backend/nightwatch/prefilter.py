"""Station 3: only for logs over 200 lines. The model picks line NUMBERS; we copy the text ourselves, so it can't invent lines."""
import re
import time

from . import config, llm

MAX_LINES = 40
PATTERN = re.compile(r"\b(ERROR|FATAL|WARN|Traceback|Exception|Errno)\b")


def regex_pick(log):
    """ERROR/FATAL/Traceback lines first, then WARN, earliest first within each rank."""
    hits = [(0 if ("WARN" not in m.group(0)) else 1, i + 1) for i, l in enumerate(log) if (m := PATTERN.search(l))]
    return [n for _, n in sorted(hits)][:MAX_LINES]


def run(pack: dict) -> dict:
    log = pack["_full_log"]
    if len(log) <= 200:
        return {"used": False}
    t0 = time.perf_counter()
    meta = {"used": True, "model": None}
    if llm.available():
        numbered = "\n".join(f"{i + 1}: {l}" for i, l in enumerate(log))
        prompt = (f"Below is a numbered job log. Return the line numbers (max {MAX_LINES}) that explain why the job failed, "
                  "including earlier root-cause errors. Ignore routine INFO/DEBUG noise.\n\n" + numbered)
        try:
            nums, usage = llm.json_call(config.PREFILTER_MODEL, prompt, {"type": "array", "items": {"type": "integer"}})
            meta.update(model=config.PREFILTER_MODEL, **usage)
        except Exception as e:  # timeout or API error: the regex picker keeps triage going
            nums, meta["model"], meta["error"] = None, "regex-fallback (prefilter failed)", f"{type(e).__name__}: {str(e)[:200]}"
        nums = nums if isinstance(nums, list) else regex_pick(log)
    else:
        nums, meta["model"] = regex_pick(log), "regex-fallback"
    tail_start = len(log) - 200
    keep = sorted({n for n in nums if isinstance(n, int) and 1 <= n <= tail_start})[:MAX_LINES]
    pack["log_relevant"] = [{"line_no": n, "text": log[n - 1]} for n in keep]
    meta["latency_ms"] = (time.perf_counter() - t0) * 1000
    meta["lines_kept"] = len(keep)
    return meta
