"""Reference MelodIA worker contract wrapper for YuE2.

YuE2 (github.com/multimodal-art-projection/YuE, Apache-2.0) generates full
songs with vocals from structured lyrics + genre tags. Its official inference
is a GPU CLI/gradio pipeline, so this worker shells out to it and re-serves
the result under the uniform MelodIA contract:

  POST /generate   -> {"job_id": ...}   body: lyrics, style_tags, duration_s, seed...
  GET  /jobs/{id}  -> {"status": ..., "audio_url": ...}
  GET  /audio/{f}  -> WAV bytes

Run on a GPU host (YuE2 needs a beefy GPU — 24 GB VRAM recommended):

  pip install fastapi uvicorn[standard] python-multipart
  YUE_INFER_CMD="python /opt/YuE/inference.py" \
  YUE_OUTPUT_DIR=/tmp/yue_out uvicorn yue_worker:app --host 0.0.0.0 --port 9002

Then point MelodIA at it:  MELODIA_YUE_URL=http://gpu-host:9002

This wrapper is *experimental glue*: adjust YUE_INFER_CMD to match the
arguments of the YuE2 version you deploy (their README is the source of
truth). The contract stays stable, so MelodIA does not care about the
details.
"""
from __future__ import annotations

import os
import shlex
import subprocess
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI, HTTPException
from fastapi.responses import Response

app = FastAPI(title="MelodIA YuE Worker")
JOBS: dict[str, dict] = {}
MAX_JOBS_KEPT = 200  # fix: prune finished jobs so the dict cannot grow unbounded
POOL = ThreadPoolExecutor(max_workers=1)
OUTPUT_DIR = os.getenv("YUE_OUTPUT_DIR", "/tmp/yue_out")
INFER_CMD = os.getenv("YUE_INFER_CMD", "")


def _prune_jobs() -> None:
    if len(JOBS) > MAX_JOBS_KEPT:
        done = [j for j, info in JOBS.items() if info.get("status") in ("completed", "failed")]
        for j in done[: len(JOBS) - MAX_JOBS_KEPT]:
            JOBS.pop(j, None)


def _run_job(job_id: str, lyrics: str, tags: str) -> None:
    JOBS[job_id]["status"] = "running"
    try:
        if not INFER_CMD:
            raise RuntimeError("YUE_INFER_CMD not configured")
        os.makedirs(OUTPUT_DIR, exist_ok=True)
        out_dir = os.path.join(OUTPUT_DIR, job_id)
        cmd = shlex.split(INFER_CMD) + [
            "--lyrics", lyrics or "[Verse]\ninstrumental jam",
            "--genre", tags or "pop",
            "--output_dir", out_dir,
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=3600)
        if proc.returncode != 0:
            raise RuntimeError(f"YuE inference failed: {proc.stderr[-400:]}")
        wavs = sorted(p for p in os.listdir(out_dir) if p.endswith(".wav"))
        if not wavs:
            raise RuntimeError("YuE produced no wav")
        JOBS[job_id].update(status="completed", audio_url=f"/audio/{job_id}/{wavs[0]}")
    except Exception as exc:  # noqa: BLE001
        JOBS[job_id].update(status="failed", error=str(exc)[:400])


@app.post("/generate")
def generate(body: dict):
    if body.get("instrumental") or not body.get("lyrics"):
        lyrics = ""
    else:
        lyrics = body["lyrics"]
    tags = ", ".join(body.get("style_tags") or []) or body.get("prompt") or "pop"
    job_id = uuid.uuid4().hex
    JOBS[job_id] = {"status": "queued"}
    _prune_jobs()
    POOL.submit(_run_job, job_id, lyrics, tags)
    return {"job_id": job_id}


@app.get("/jobs/{job_id}")
def jobs(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="unknown job")
    return job


@app.get("/audio/{job_id}/{name}")
def audio(job_id: str, name: str):
    base = os.path.realpath(OUTPUT_DIR)
    path = os.path.realpath(os.path.join(base, job_id, name))  # fix: contain lookups inside OUTPUT_DIR
    if not path.startswith(base + os.sep) or not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="no audio")
    with open(path, "rb") as f:
        return Response(f.read(), media_type="audio/wav")
