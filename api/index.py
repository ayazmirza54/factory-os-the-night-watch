"""Vercel Python function: serves the FastAPI app for every /api/* route (see next.config.mjs rewrites)."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "backend"))

from nightwatch.main import app  # noqa: E402,F401
