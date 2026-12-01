import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
CONFIG = ROOT / "config"

TRIAGE_MODEL = os.getenv("TRIAGE_MODEL", "gemini-3.8-flash")
PREFILTER_MODEL = os.getenv("PREFILTER_MODEL", "gemini-3.5-flash-lite")
LIVE_MODEL = os.getenv("LIVE_MODEL", "gemini-3.8-live")
TRANSCRIBE_MODEL = os.getenv("TRANSCRIBE_MODEL", "gemini-3.5-transcribe-live")
# Classification with a strict schema doesn't need deep reasoning; the default (high) took 12-40+ s per triage
# and half the eval hit Gemini's own deadline. minimal | low | medium | high
TRIAGE_THINKING = os.getenv("TRIAGE_THINKING", "low")

GATE = json.loads((CONFIG / "gate.json").read_text())
PRICES = json.loads((CONFIG / "prices.json").read_text())
CALIBRATION_PATH = CONFIG / "calibration.json"


def calibration():
    """Isotonic breakpoints {"x": [...], "y": [...]} or None. Re-read so `make eval --calibrate` takes effect."""
    return json.loads(CALIBRATION_PATH.read_text()) if CALIBRATION_PATH.exists() else None


def cost_usd(model, prompt_tokens, output_tokens):
    p = PRICES.get(model)
    if not p:
        return None
    return (prompt_tokens * p["input"] + output_tokens * p["output"]) / 1e6
