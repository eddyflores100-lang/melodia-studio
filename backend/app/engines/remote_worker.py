"""Uniform remote-worker contract adapter (used by YuE and MusicGen engines).

Any GPU host can serve MelodIA by implementing this tiny contract
(reference implementations in worker_examples/):

  POST {base}/generate  {"lyrics", "style_tags", "prompt", "duration_s",
                         "seed", "instrumental", "bpm", "key"}
                        -> {"job_id": "..."}
  GET  {base}/jobs/{id} -> {"status": "queued|running|completed|failed",
                            "audio_url": "...", "error": "..."}
  GET  {audio_url}      -> WAV bytes (workers MUST return WAV)
"""
from __future__ import annotations

import time
from urllib.parse import urljoin, urlparse
from pathlib import Path
from typing import Tuple

import httpx

from ..config import Settings
from ..schemas import SongPlan
from .base import AudioEngine, ProgressCb, RenderResult, register


class RemoteWorkerEngine(AudioEngine):
    url_attr = ""

    def __init__(self, engine_id: str, name: str, url_attr: str, description: str) -> None:
        self.id = engine_id
        self.name = name
        self.url_attr = url_attr
        self.description = description
        self.requires_remote = True

    def available(self, settings: Settings) -> Tuple[bool, str]:
        url = getattr(settings, self.url_attr, "")
        if url:
            return True, url
        env = f"MELODIA_{self.url_attr.upper()}"
        return False, f"set {env} to a worker URL implementing the MelodIA contract (worker_examples/)"

    # ------------------------------------------------------------------
    def render(self, plan: SongPlan, out_path: Path, settings: Settings, on_progress: ProgressCb = None) -> RenderResult:
        base = getattr(settings, self.url_attr).rstrip("/")
        payload = {
            "lyrics": plan.lyrics or "",
            "style_tags": plan.style_tags,
            "prompt": ", ".join(plan.style_tags) or plan.genre_id,
            "duration_s": plan.duration_s or 45,
            "seed": plan.seed,
            "instrumental": plan.instrumental or not plan.lyrics,
            "bpm": plan.bpm,
            "key": plan.key,
        }
        resp = httpx.post(f"{base}/generate", json=payload, timeout=60.0)
        resp.raise_for_status()
        body = resp.json()
        job_id = body.get("job_id") or body.get("id")
        if not job_id:
            raise RuntimeError(f"worker did not return a job id: {body}")

        deadline = time.time() + settings.engine_timeout_s
        audio_url = ""
        while time.time() < deadline:
            time.sleep(settings.engine_poll_interval_s)
            job = httpx.get(f"{base}/jobs/{job_id}", timeout=60.0)
            job.raise_for_status()
            data = job.json()
            status = str(data.get("status", "")).lower()
            if status in ("completed", "succeeded", "success", "done"):
                audio_url = data.get("audio_url") or data.get("url") or data.get("file") or ""
                break
            if status in ("failed", "error"):
                raise RuntimeError(f"worker job failed: {data.get('error') or data}")
            if on_progress:
                on_progress(0.4)
        else:
            raise TimeoutError(f"worker job {job_id} timed out after {settings.engine_timeout_s}s")
        if not audio_url:
            raise RuntimeError("worker completed without audio_url")

        url = urljoin(base + "/", audio_url)
        if urlparse(url).netloc != urlparse(base).netloc or urlparse(url).scheme != urlparse(base).scheme:
            raise RuntimeError("worker audio must be served from its configured origin")
        audio = httpx.get(url, timeout=180.0)
        audio.raise_for_status()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(audio.content)
        duration = 0.0
        try:
            import wave

            with wave.open(str(out_path), "rb") as w:
                duration = w.getnframes() / max(1, w.getframerate())
        except Exception as exc:
            out_path.unlink(missing_ok=True)
            raise RuntimeError("worker returned invalid PCM WAV audio") from exc
        return RenderResult(path=out_path, duration_s=duration, sample_rate=44100)


class YueEngine(RemoteWorkerEngine):
    def __init__(self) -> None:
        super().__init__(
            "yue",
            "YuE2 (remote GPU)",
            "yue_url",
            "YuE2 (multimodal-art-projection/YuE, Apache-2.0): frontier lyrics-to-song with "
            "symbolic planning. Point MELODIA_YUE_URL at a worker wrapping its inference.",
        )


class MusicGenEngine(RemoteWorkerEngine):
    def __init__(self) -> None:
        super().__init__(
            "musicgen",
            "MusicGen (remote GPU)",
            "musicgen_url",
            "Meta MusicGen via transformers (AudioCraft): clean instrumentals and beds. "
            "Reference worker in worker_examples/musicgen_worker.py.",
        )


register(YueEngine())
register(MusicGenEngine())
