.PHONY: seed eval calibrate test api
PY ?= python3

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
