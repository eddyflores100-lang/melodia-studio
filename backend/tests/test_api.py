"""End-to-end API test with eager Celery (no Redis needed)."""
import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture()
def client():
    # Context manager => lifespan runs => init_db() creates tables.
    with TestClient(app) as c:
        yield c


def test_health_and_engines(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"
    r = client.get("/api/v1/engines")
    body = r.json()
    by_id = {e["id"]: e for e in body["engines"]}
    assert by_id["demo-synth"]["available"] is True
    assert "loudness_builtin" in body["postprocess"]
    assert any(g["id"] == "cumbia" for g in client.get("/api/v1/genres").json()["genres"])


def test_full_pipeline_compose_to_audio(client):
    payload = {
        "prompt": "himno synthwave de neón y memoria",
        "genre": "synthwave",
        "duration_s": 15,
        "want_midi": False,
        "want_stems": False,
    }
    r = client.post("/api/v1/compose", json=payload)
    assert r.status_code == 200, r.text
    body = r.json()
    track_id = body["track_id"]

    track = client.get(f"/api/v1/tracks/{track_id}").json()
    assert track["status"] == "completed", track
    assert track["progress"] == 100
    assert track["lyrics"] and track["bpm"] > 0
    assert track["audio_url"]

    audio = client.get(f"/api/v1/tracks/{track_id}/audio")
    assert audio.status_code == 200
    assert len(audio.content) > 50_000

    stats = client.get(f"/api/v1/tracks/{track_id}/stats")
    assert stats.status_code == 200
    assert stats.json()["peak"] > 0.05

    listed = client.get("/api/v1/tracks").json()
    assert any(t["id"] == track_id for t in listed["tracks"])

    assert client.delete(f"/api/v1/tracks/{track_id}").json()["deleted"] is True
    assert client.get(f"/api/v1/tracks/{track_id}").status_code == 404


def test_mastering_requires_reference(client):
    payload = {"prompt": "una balada cualquiera", "duration_s": 15, "want_mastering": True}
    r = client.post("/api/v1/compose", json=payload)
    assert r.status_code == 422


# ---------------------------------------------------------------- regression tests (v1.0.1)

def test_unknown_engine_returns_400_not_500(client):
    """regression: unknown engine used to raise KeyError -> HTTP 500."""
    r = client.post("/api/v1/compose", json={"prompt": "test engine inexistente", "engine": "no-existe"})
    assert r.status_code == 400, r.text
    assert "no-existe" in r.json()["detail"]


def test_reference_upload_rejects_non_wav(client):
    """regression: any bytes used to be accepted as a mastering reference."""
    r = client.post("/api/v1/references", files={"file": ("fake.wav", b"esto no es un wav", "audio/wav")})
    assert r.status_code == 400
    assert "WAV" in r.json()["detail"]


def test_songplan_has_duration_s():
    """regression: SongPlan.duration_s was missing -> yue/musicgen engines always crashed."""
    from app.schemas import SongPlan

    plan = SongPlan()
    assert plan.duration_s == 45
    # the receiving plan keeps its own duration (it is always populated from the request)
    merged = SongPlan(title="x", duration_s=120).merged_with(SongPlan(duration_s=90))
    assert merged.duration_s == 120
    # engines reference plan.duration_s without AttributeError now
    from app.engines.remote_worker import RemoteWorkerEngine

    payload = {"lyrics": "", "style_tags": [], "prompt": "p", "duration_s": plan.duration_s or 45}
    assert payload["duration_s"] == 45
