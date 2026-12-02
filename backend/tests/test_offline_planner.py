"""Offline planner: structure, reproducibility and genre detection."""
from app.llm import offline
from app.schemas import ComposeRequest


def test_genre_detection():
    assert offline.detect_genre("una cumbia sonidera de medianoche") == "cumbia"
    assert offline.detect_genre("lofi para estudiar tranquilo") == "lofi"
    assert offline.detect_genre("trap con 808 pesado") == "trap"


def test_plan_is_complete_and_structured():
    req = ComposeRequest(prompt="himno electrónico de la ciudad futurista", duration_s=60)
    plan = offline.build_plan(req)
    assert plan.title and plan.lyrics
    assert "[Verse]" in plan.lyrics and "[Chorus]" in plan.lyrics
    assert 60 <= plan.bpm <= 200
    assert plan.sections and sum(s.bars for s in plan.sections) >= 8
    # duration fit: bars*240/bpm should be close to 60 s (within rounding)
    total = sum(s.bars for s in plan.sections) * 240.0 / plan.bpm
    assert abs(total - 60) < 15, f"sections render to {total}s for a 60s request"


def test_seed_reproducibility():
    req = ComposeRequest(prompt="cumbia del puerto", duration_s=45, seed=1234)
    a = offline.build_plan(req)
    b = offline.build_plan(req)
    assert a.lyrics == b.lyrics and a.bpm == b.bpm and a.key == b.key


def test_instrumental_has_no_lyrics():
    req = ComposeRequest(prompt="beat instrumental de fondo", duration_s=30, instrumental=True)
    plan = offline.build_plan(req)
    assert plan.lyrics == ""
    assert "instrumental" in plan.style_tags


def test_user_lyrics_win():
    req = ComposeRequest(prompt="rock urbano", lyrics="[Verse]\nmi letra propia\n[Chorus]\npalabra final")
    plan = offline.build_plan(req)
    assert plan.planner == "user"
    assert "mi letra propia" in plan.lyrics
