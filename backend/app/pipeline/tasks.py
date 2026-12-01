"""Async song pipeline (Celery task): plan -> render -> post-production.

Stages written to the DB (source of truth for the UI) and mirrored into the
Celery state: planning, rendering, loudness, stems, mastering, midi,
encoding, completed / failed.
"""
from __future__ import annotations

import json
import logging
import traceback

from ..celery_app import celery_app
from ..config import get_settings
from ..db import Track, get_session, new_id
from ..engines.base import resolve_engine
from ..llm import build_plan
from ..schemas import ComposeRequest
from . import postprocess as pp

log = logging.getLogger("melodia.pipeline")


def _update(track_id: str, **fields) -> None:
    with get_session() as session:
        track = session.get(Track, track_id)
        if track is not None:
            for k, v in fields.items():
                setattr(track, k, v)


def _stage(self, track_id: str, stage: str, progress: int, status: str = "post") -> None:
    if stage in ("planning", "rendering"):
        status = stage
    _update(track_id, stage=stage, progress=progress, status=status, error="")
    self.update_state(state="PROGRESS", meta={"track_id": track_id, "stage": stage, "progress": progress})


@celery_app.task(bind=True, name="melodia.compose")
def compose_task(self, track_id: str, payload: dict) -> dict:
    settings = get_settings()
    try:
        req = ComposeRequest(**payload)

        # ---------------------------------------------------------- 1. plan
        _stage(self, track_id, "planning", 8)
        plan = build_plan(req, settings)
        _update(
            track_id,
            title=plan.title,
            bpm=plan.bpm,
            musical_key=plan.key,
            lyrics=plan.lyrics,
            style_tags=json.dumps(plan.style_tags),
            planner=plan.planner,
        )
        log.info("track %s planned by %s (%s BPM, %s)", track_id, plan.planner, plan.bpm, plan.key)

        # -------------------------------------------------------- 2. render
        _stage(self, track_id, "rendering", 15)
        engine, engine_id = resolve_engine(req.engine, settings)
        _update(track_id, engine=engine_id)
        wav_path = settings.tracks_dir / f"{track_id}.wav"
        result = engine.render(
            plan,
            wav_path,
            settings,
            on_progress=lambda frac: _update(track_id, progress=15 + int(frac * 50)),
        )
        _update(track_id, audio_relpath=wav_path.relative_to(settings.data_dir).as_posix())
        final_audio = wav_path  # fix: MP3/MIDI must follow the final (possibly mastered) audio

        # ------------------------------------------------------ 3. loudness
        stage_progress = 70
        if req.want_loudness:
            _stage(self, track_id, "loudness", stage_progress)
            info, reason = pp.normalize_loudness(wav_path, settings.target_lufs)
            if info:
                _update(track_id, loudness_lufs=str(info.get("applied_gain_db")))
            elif reason:
                log.info("track %s loudness skipped: %s", track_id, reason)

        # ---------------------------------------------------------- 4. stems
        if req.want_stems:
            _stage(self, track_id, "stems", 80)
            stems, reason = pp.separate_stems(wav_path, settings.stems_dir / track_id, settings.stems_model)
            if stems:
                rel = {k: Path(v).relative_to(settings.data_dir).as_posix() for k, v in stems.items()}
                _update(track_id, stems=json.dumps(rel))
            elif reason:
                log.info("track %s stems skipped: %s", track_id, reason)

        # ------------------------------------------------------- 5. mastering
        if req.want_mastering and payload.get("reference_relpath"):
            _stage(self, track_id, "mastering", 86)
            reference = settings.data_dir / payload["reference_relpath"]
            mastered = settings.tracks_dir / f"{track_id}_mastered.wav"
            out, reason = pp.master_with_reference(wav_path, reference, mastered)
            if out:
                final_audio = out
                _update(track_id, audio_relpath=out.relative_to(settings.data_dir).as_posix())
            elif reason:
                log.info("track %s mastering skipped: %s", track_id, reason)

        # ------------------------------------------------------------- 6. MIDI
        if req.want_midi:
            _stage(self, track_id, "midi", 92)
            midi_out = settings.midi_dir / track_id
            midi, reason = pp.audio_to_midi(wav_path, midi_out)
            if midi:
                _update(track_id, midi_relpath=midi.relative_to(settings.data_dir).as_posix())
            elif reason:
                log.info("track %s midi skipped: %s", track_id, reason)

        # ---------------------------------------------------------- 7. encode
        if settings.make_mp3:
            _stage(self, track_id, "encoding", 96)
            mp3, reason = pp.wav_to_mp3(final_audio)  # fix: encode from the final audio
            if mp3:
                _update(track_id, mp3_relpath=mp3.relative_to(settings.data_dir).as_posix())
            elif reason:
                log.info("track %s mp3 skipped: %s", track_id, reason)

        _update(track_id, stage="completed", status="completed", progress=100)
        return {"status": "completed", "track_id": track_id}

    except Exception as exc:  # noqa: BLE001 — every failure must be visible, not swallowed
        log.error("track %s failed: %s\n%s", track_id, exc, traceback.format_exc())
        _update(track_id, stage="failed", status="failed", error=str(exc)[:500])
        return {"status": "failed", "track_id": track_id, "error": str(exc)}


def enqueue_compose(track_id: str, payload: dict) -> str:
    """Submit the pipeline; returns the Celery task id."""
    return compose_task.delay(track_id, payload).id
