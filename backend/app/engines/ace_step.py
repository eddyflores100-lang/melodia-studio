"""Adapter for the official ACE-Step 1.5 API server.

Targets the documented async contract (docs/en/API.md in ace-step/ACE-Step-1.5):
  POST /release_task   -> {"code": 200, "data": {"task_id": ...}}
  POST /query_result   -> body {"task_id_list": [...]}; task.status 0=running, 1=done, 2=failed
                          task.result (JSON string) contains the generated "file" path
  GET  /v1/audio?path=... -> binary audio download

Run the server on a GPU box with: python -m acestep.api_server
(default host 127.0.0.1, port 8001, ACESTEP_API_HOST/ACESTEP_API_PORT to change).
"""
from __future__ import annotations

import json
import time
import urllib.parse
from pathlib import Path
from typing import Tuple

import httpx

from ..config import Settings
from ..schemas import SongPlan
from .base import AudioEngine, ProgressCb, RenderResult, register


class AceStepEngine(AudioEngine):
    id = "ace-step"
    name = "ACE-Step 1.5 (remote GPU)"
    requires_remote = True
    description = (
        "Official ACE-Step 1.5 API server: full songs with vocals in <4 GB VRAM, "
        "MIT-licensed, ~2 s/song on A100. Configure MELODIA_ACE_STEP_URL."
    )

    def available(self, settings: Settings) -> Tuple[bool, str]:
        if settings.ace_step_url:
            return True, settings.ace_step_url
        return False, "set MELODIA_ACE_STEP_URL (e.g. http://gpu-box:8001) — see docs/DEPLOY_GPU.md"

    # ------------------------------------------------------------------
    def render(self, plan: SongPlan, out_path: Path, settings: Settings, on_progress: ProgressCb = None) -> RenderResult:
        base = settings.ace_step_url.rstrip("/")
        headers = {"Content-Type": "application/json"}
        if settings.ace_step_api_key:
            headers["Authorization"] = f"Bearer {settings.ace_step_api_key}"

        duration_s = sum(s.bars for s in plan.sections) * 240.0 / max(30, plan.bpm) if plan.sections else plan.duration_s
        duration_s = max(10.0, min(600.0, round(duration_s)))
        tags = ", ".join(plan.style_tags) or plan.genre_id
        prompt = f"{tags}, {plan.mood}" if plan.mood else tags
        if plan.instrumental:
            prompt += ", instrumental"

        payload = {
            "task_type": "text2music",
            "prompt": prompt,  # alias: caption
            "lyrics": plan.lyrics or "",
            "vocal_language": plan.language,
            "audio_format": "wav",
            "audio_duration": duration_s,  # aliases: duration / target_duration
            "bpm": plan.bpm,
            "key_scale": plan.key,  # aliases: keyscale / keyScale
            "inference_steps": 8,
            "guidance_scale": 7.0,
            "use_random_seed": plan.seed <= 0,
            "seed": plan.seed if plan.seed > 0 else -1,
            "batch_size": 1,
            "model": settings.ace_step_model,
        }

        resp = httpx.post(f"{base}/release_task", json=payload, headers=headers, timeout=60.0)
        resp.raise_for_status()
        body = resp.json()
        code = int(body.get("code", -1))
        if code != 200:
            raise RuntimeError(f"ACE-Step /release_task error: code={code} error={body.get('error')}")
        task_id = (body.get("data") or {}).get("task_id")
        if not task_id:
            raise RuntimeError(f"ACE-Step response without task_id: {body}")

        # ---- poll
        deadline = time.time() + settings.engine_timeout_s
        file_path = ""
        while time.time() < deadline:
            time.sleep(settings.engine_poll_interval_s)
            poll = httpx.post(
                f"{base}/query_result", json={"task_id_list": [task_id]}, headers=headers, timeout=60.0
            )
            poll.raise_for_status()
            data = poll.json().get("data") or []
            if not data:
                if on_progress:
                    on_progress(0.1)
                continue
            item = data[0]
            status = item.get("status")
            if status == 1:  # succeeded
                result = item.get("result")
                if isinstance(result, str):
                    try:
                        result = json.loads(result)
                    except ValueError:
                        result = {}
                file_path = (result or {}).get("file") or ""
                break
            if status == 2:  # failed
                raise RuntimeError(f"ACE-Step task failed: {item.get('error') or item}")
            if on_progress:
                on_progress(0.4)
        else:
            raise TimeoutError(f"ACE-Step task {task_id} did not finish in {settings.engine_timeout_s}s")
        if not file_path:
            raise RuntimeError("ACE-Step finished without a file path in result")

        # ---- download
        url = f"{base}/v1/audio?path={urllib.parse.quote(file_path, safe='')}"
        audio = httpx.get(url, headers=headers, timeout=120.0)
        audio.raise_for_status()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(audio.content)
        duration = self._wav_duration(out_path)
        return RenderResult(path=out_path, duration_s=duration, sample_rate=44100)

    @staticmethod
    def _wav_duration(path: Path) -> float:
        import wave

        try:
            with wave.open(str(path), "rb") as w:
                return w.getnframes() / max(1, w.getframerate())
        except Exception:  # non-wav payload (should not happen: we request wav)
            return 0.0


register(AceStepEngine())
