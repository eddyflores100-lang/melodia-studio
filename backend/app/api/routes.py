"""REST API routes: compose, status, library, engines, downloads, references."""
from __future__ import annotations

import json
import wave
from pathlib import Path

from fastapi import APIRouter, HTTPException, UploadFile, File
from fastapi.responses import FileResponse

from ..config import get_settings
from ..db import Track, get_session, new_id
from ..engines.base import list_engines, resolve_engine
from ..llm import offline
from ..pipeline.postprocess import postprocess_capabilities, wav_stats
from ..pipeline.tasks import enqueue_compose
from ..schemas import ComposeAccepted, ComposeRequest, DeleteOut, EnginesOut, ReferenceOut

router = APIRouter()

STAGE_ORDER = ["queued", "planning", "rendering", "loudness", "stems", "mastering", "midi", "encoding", "completed"]


def _safe_data_path(rel: str) -> Path:
    settings = get_settings()
    path = (settings.data_dir / rel).resolve()
    if not path.is_relative_to(settings.data_dir.resolve()):
        raise HTTPException(status_code=400, detail="invalid path")
    return path


def _track_out(track: Track) -> dict:
    settings = get_settings()
    base = f"/api/v1/tracks/{track.id}"
    stems = track.stem_map()
    warnings = []
    if track.status == "completed":
        for wanted, present, label in [
            (track.want_stems, bool(stems), "stems"),
            (track.want_midi, bool(track.midi_relpath), "MIDI"),
            (track.want_mastering, "_mastered" in (track.audio_relpath or ""), "mastering"),
        ]:
            if wanted and not present:
                warnings.append(f"{label}: no output; check optional dependencies and worker logs")
    return {
        "warnings": warnings,
        "id": track.id,
        "created_at": track.created_at.isoformat(),
        "status": track.status,
        "stage": track.stage,
        "progress": track.progress,
        "error": track.error,
        "title": track.title,
        "prompt": track.prompt,
        "genre": track.genre,
        "mood": track.mood,
        "vocal_style": track.vocal_style,
        "language": track.language,
        "instrumental": track.instrumental,
        "duration_s": track.duration_s,
        "engine": track.engine,
        "bpm": track.bpm,
        "key": track.musical_key,
        "lyrics": track.lyrics,
        "style_tags": track.style_tag_list(),
        "planner": track.planner,
        "loudness_applied_db": track.loudness_lufs,
        "want_loudness": track.want_loudness,
        "want_stems": track.want_stems,
        "want_mastering": track.want_mastering,
        "want_midi": track.want_midi,
        "reference_used": bool(track.reference_relpath),
        "audio_url": f"{base}/audio" if track.audio_relpath else None,
        "mp3_url": f"{base}/mp3" if track.mp3_relpath else None,
        "midi_url": f"{base}/midi" if track.midi_relpath else None,
        "stem_urls": {k: f"{base}/stems/{k}" for k in stems},
        "has_mastering": "_mastered" in (track.audio_relpath or ""),
    }


def _get_track_or_404(track_id: str) -> Track:
    with get_session() as session:
        track = session.get(Track, track_id)
        if track is None:
            raise HTTPException(status_code=404, detail="track not found")
        session.expunge(track)
        return track


@router.get("/health")
def health() -> dict:
    settings = get_settings()
    _, engine_id = resolve_engine("auto", settings)
    return {"status": "ok", "version": settings.version, "resolved_engine": engine_id}


@router.get("/engines", response_model=EnginesOut)
def engines() -> EnginesOut:
    settings = get_settings()
    return EnginesOut(
        default=settings.default_engine,
        engines=list_engines(settings),
        postprocess=postprocess_capabilities(),
    )


@router.get("/genres")
def genres() -> dict:
    return {"genres": offline.genre_catalogue()}


@router.post("/compose", response_model=ComposeAccepted)
def compose(req: ComposeRequest) -> ComposeAccepted:
    settings = get_settings()
    # validate engine early (fail fast, before queueing)
    try:
        resolve_engine(req.engine, settings)
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    reference_relpath = ""
    if req.want_mastering:
        if req.reference_id:
            ref_path = settings.references_dir / f"{req.reference_id}.wav"
            if not ref_path.exists():
                raise HTTPException(status_code=404, detail="reference track not found")
            reference_relpath = ref_path.relative_to(settings.data_dir).as_posix()
        else:
            raise HTTPException(status_code=422, detail="mastering needs a reference: upload one via POST /references")

    track_id = new_id()
    with get_session() as session:
        track = Track(
            id=track_id,
            prompt=req.prompt,
            genre=req.genre,
            mood=req.mood,
            vocal_style=req.vocal_style,
            language=req.language,
            instrumental=req.instrumental,
            duration_s=req.duration_s,
            engine=req.engine,
            seed=req.seed or 0,
            want_loudness=req.want_loudness,
            want_stems=req.want_stems,
            want_mastering=req.want_mastering,
            want_midi=req.want_midi,
            reference_relpath=reference_relpath,
            status="queued",
            stage="queued",
            progress=2,
        )
        session.add(track)

    payload = req.model_dump(exclude={"reference_id"})
    payload["reference_relpath"] = reference_relpath
    try:
        task_id = enqueue_compose(track_id, payload)
    except Exception as exc:
        with get_session() as session:
            track = session.get(Track, track_id)
            track.status = track.stage = "failed"
            track.error = "Unable to enqueue composition; check the worker and broker."
        raise HTTPException(status_code=503, detail="composition queue unavailable") from exc
    return ComposeAccepted(track_id=track_id, task_id=task_id, status="queued")


@router.post("/references", response_model=ReferenceOut)
async def upload_reference(file: UploadFile = File(...)) -> ReferenceOut:
    """Upload a commercial reference track for Matchering mastering."""
    settings = get_settings()
    ref_id = new_id()
    dest = settings.references_dir / f"{ref_id}.wav"
    try:
        size = 0
        with open(dest, "wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > settings.max_reference_bytes:
                    raise HTTPException(status_code=413, detail="reference too large")
                out.write(chunk)
        try:
            with wave.open(str(dest), "rb") as audio:
                if audio.getnframes() == 0:
                    raise ValueError("empty audio")
        except (wave.Error, EOFError, ValueError) as exc:
            raise HTTPException(status_code=422, detail="upload a valid PCM WAV reference") from exc
    except Exception:
        dest.unlink(missing_ok=True)
        raise
    finally:
        await file.close()
    return ReferenceOut(id=ref_id, filename=file.filename or "reference.wav")


@router.get("/tracks")
def list_tracks(limit: int = 50, offset: int = 0) -> dict:
    limit = max(1, min(limit, 200))
    with get_session() as session:
        query = session.query(Track).order_by(Track.created_at.desc())
        total = query.count()
        rows = query.offset(offset).limit(limit).all()
        for t in rows:
            session.expunge(t)
    return {"total": total, "tracks": [_track_out(t) for t in rows]}


@router.get("/tracks/{track_id}")
def get_track(track_id: str) -> dict:
    return _track_out(_get_track_or_404(track_id))


@router.delete("/tracks/{track_id}", response_model=DeleteOut)
def delete_track(track_id: str) -> DeleteOut:
    settings = get_settings()
    track = _get_track_or_404(track_id)
    if track.status not in ("completed", "failed"):
        raise HTTPException(status_code=409, detail="wait for composition to finish before deleting")
    for rel in filter(None, [track.audio_relpath, track.mp3_relpath, track.midi_relpath]):
        _safe_data_path(rel).unlink(missing_ok=True)
    for rel in track.stem_map().values():
        _safe_data_path(rel).unlink(missing_ok=True)
    with get_session() as session:
        t = session.get(Track, track_id)
        if t is not None:
            session.delete(t)
    return DeleteOut(deleted=True)


@router.get("/tracks/{track_id}/audio")
def track_audio(track_id: str) -> FileResponse:
    track = _get_track_or_404(track_id)
    if not track.audio_relpath:
        raise HTTPException(status_code=409, detail=f"audio not ready (stage={track.stage})")
    path = _safe_data_path(track.audio_relpath)
    return FileResponse(path, media_type="audio/wav", filename=f"{track.title or 'melodia'}-{track_id[:8]}.wav")


@router.get("/tracks/{track_id}/mp3")
def track_mp3(track_id: str) -> FileResponse:
    track = _get_track_or_404(track_id)
    if not track.mp3_relpath:
        raise HTTPException(status_code=404, detail="mp3 not available")
    return FileResponse(_safe_data_path(track.mp3_relpath), media_type="audio/mpeg")


@router.get("/tracks/{track_id}/midi")
def track_midi(track_id: str) -> FileResponse:
    track = _get_track_or_404(track_id)
    if not track.midi_relpath:
        raise HTTPException(status_code=404, detail="midi not available")
    return FileResponse(_safe_data_path(track.midi_relpath), media_type="audio/midi")


@router.get("/tracks/{track_id}/stems/{stem}")
def track_stem(track_id: str, stem: str) -> FileResponse:
    track = _get_track_or_404(track_id)
    stems = track.stem_map()
    warnings = []
    if track.status == "completed":
        for wanted, present, label in [
            (track.want_stems, bool(stems), "stems"),
            (track.want_midi, bool(track.midi_relpath), "MIDI"),
            (track.want_mastering, "_mastered" in (track.audio_relpath or ""), "mastering"),
        ]:
            if wanted and not present:
                warnings.append(f"{label}: no output; check optional dependencies and worker logs")
    if stem not in stems:
        raise HTTPException(status_code=404, detail=f"stem '{stem}' not available; have: {list(stems)}")
    return FileResponse(_safe_data_path(stems[stem]), media_type="audio/wav")


@router.get("/tracks/{track_id}/stats")
def track_stats(track_id: str) -> dict:
    track = _get_track_or_404(track_id)
    if not track.audio_relpath:
        raise HTTPException(status_code=409, detail="audio not ready")
    return wav_stats(_safe_data_path(track.audio_relpath))


@router.get("/stages")
def stages() -> dict:
    return {"order": STAGE_ORDER}
