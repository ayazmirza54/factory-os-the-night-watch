# Night Watch API for Cloud Run. The UI deploys to Vercel (or any Next.js host) with NIGHTWATCH_API pointing here.
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt uvicorn google-cloud-firestore
COPY backend backend
COPY config config
COPY data data
ENV PORT=8080 PYTHONUNBUFFERED=1
# One instance keeps the in-process lock valid for Firestore (see store.py); with DATABASE_URL any count is fine.
CMD exec uvicorn nightwatch.main:app --app-dir backend --host 0.0.0.0 --port $PORT
