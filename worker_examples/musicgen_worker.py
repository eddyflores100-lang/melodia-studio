"""Reference MelodIA worker: Meta MusicGen via transformers (AudioCraft).

Implements the uniform worker contract (backend/app/engines/remote_worker.py):

  POST /generate   -> {"job_id": ...}
  GET  /jobs/{id}  -> {"status": queued|running|completed|failed, "audio_url": ...}
  GET  /audio/{f}  -> WAV bytes

Run on a GPU host (>= 8 GB VRAM for musicgen-medium, ~4 GB for small):

  pip install fastapi uvicorn[standard] transformers torch soundfile python-multipart
  MODEL=facebook/musicgen-small uvicorn musicgen_worker:app --host 0.0.0.0 --port 9001

Then point MelodIA at it:  MELODIA_MUSICGEN_URL=http://gpu-host:9001

NOTE: MusicGen generates *instrumental* music; the lyrics field is ignored and
the prompt is built from style_tags. MusicGen model weights are CC-BY-NC 4.0
(non-commercial) — check the license for your use case.
"""
from __future__ import annotations

import io
import os
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
import numpy as np
import soundfile as sf

MODEL_ID = os.getenv("MODEL", "facebook/musicgen-small")
MAX_SECONDS = float(os.getenv("MAX_SECONDS", "30"))
AUDIO_DIR = os.getenv("AUDIO_DIR", "/tmp/melodia_audio")

app = FastAPI(title="MelodIA MusicGen Worker")
JOBS: dict[str, dict] = {}
MAX_JOBS_KEPT = 200  # fix: prune finished jobs so the dict cannot grow unbounded
POOL = ThreadPoolExecutor(max_workers=1)  # one GPU job at a time
_processor = None
_model = None
_lock = threading.Lock()


def _prune_jobs() -> None:
    if len(JOBS) > MAX_JOBS_KEPT:
        done = [j for j, info in JOBS.items() if info.get("status") in ("completed", "failed")]
        for j in done[: len(JOBS) - MAX_JOBS_KEPT]:
            JOBS.pop(j, None)


def _get_model():
    global _processor, _model
    with _lock:
        if _model is None:
            from transformers import AutoProcessor, MusicgenForConditionalGeneration

            _processor = AutoProcessor.from_pretrained(MODEL_ID)
            _model = MusicgenForConditionalGeneration.from_pretrained(MODEL_ID).to("cuda")
    return _processor, _model


def _run_job(job_id: str, prompt: str, duration_s: float) -> None:
    JOBS[job_id]["status"] = "running"
    try:
        processor, model = _get_model()
        max_tokens = int(min(duration_s, MAX_SECONDS) * 50.27)  # MusicGen ~50.27 fps
        inputs = processor(text=[prompt], padding=True, return_tensors="pt").to("cuda")
        audio = model.generate(**inputs, max_new_tokens=max_tokens, do_sample=True)
        arr = audio[0, 0].astype(np.float32)
        buf = io.BytesIO()
        sf.write(buf, arr, 32000, format="WAV")
        name = f"{job_id}.wav"
        os.makedirs(AUDIO_DIR, exist_ok=True)
        with open(os.path.join(AUDIO_DIR, name), "wb") as f:
            f.write(buf.getvalue())
        JOBS[job_id].update(status="completed", audio_url=f"/audio/{name}")
    except Exception as exc:  # noqa: BLE001
        JOBS[job_id].update(status="failed", error=str(exc)[:400])


@app.post("/generate")
def generate(body: dict):
    job_id = uuid.uuid4().hex
    tags = body.get("style_tags") or []
    prompt = ", ".join(tags) or body.get("prompt") or "upbeat music"
    duration_s = float(body.get("duration_s") or 30)
    JOBS[job_id] = {"status": "queued", "prompt": prompt}
    _prune_jobs()
    POOL.submit(_run_job, job_id, prompt, duration_s)
    return {"job_id": job_id}


@app.get("/jobs/{job_id}")
def jobs(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="unknown job")
    return job


@app.get("/audio/{name}")
def audio(name: str):
    base = os.path.realpath(AUDIO_DIR)
    path = os.path.realpath(os.path.join(base, name))  # fix: contain lookups inside AUDIO_DIR
    if not path.startswith(base + os.sep) or not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="no audio")
    with open(path, "rb") as f:
        return Response(f.read(), media_type="audio/wav")
