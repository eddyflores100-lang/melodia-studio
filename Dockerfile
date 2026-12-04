# MelodIA Studio — single image for both the API and the Celery worker.
# Frontend is compiled in a Node stage and served by FastAPI at "/".

FROM node:22-alpine AS frontend
WORKDIR /fe
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci --no-fund --no-audit
COPY shared /shared
COPY docs/audio /docs/audio
COPY docs/design_stitch /docs/design_stitch
COPY frontend/ .
RUN npm run build

FROM python:3.11-slim
ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    MELODIA_DATA_DIR=/app/data

WORKDIR /app/backend

# ffmpeg gives the pipeline MP3 encoding (optional but recommended)
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg curl \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt .
RUN pip install -r requirements.txt

COPY backend/ /app/backend/
COPY --from=frontend /fe/dist /app/frontend/dist

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD curl -fsS -u "${MELODIA_API_USERNAME:-melodia}:${MELODIA_API_PASSWORD:-}" http://localhost:8000/api/v1/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
