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
