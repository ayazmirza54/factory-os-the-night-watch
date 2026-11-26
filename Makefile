.PHONY: seed eval calibrate test api ui
PY ?= python3
# Load KEY=value lines from .env (GEMINI_API_KEY, model IDs) if the file exists
-include .env
export

seed:
	$(PY) scripts/seed.py

eval:
	$(PY) scripts/eval.py

calibrate:
	$(PY) scripts/eval.py --calibrate

test:
	cd backend && $(PY) -m pytest -q

api:
	cd backend && uvicorn nightwatch.main:app --reload --port 8000

ui:
	cd frontend && npm run dev
