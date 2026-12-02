"""Demo-synth engine: it must render real, non-silent audio at the right length."""
import time
from pathlib import Path

from app.engines.demo_synth import render_plan
from app.llm import offline
from app.pipeline.postprocess import wav_stats
from app.schemas import ComposeRequest


def _render(prompt: str, duration_s: int, seed: int = 42) -> tuple:
    req = ComposeRequest(prompt=prompt, duration_s=duration_s, seed=seed)
    plan = offline.build_plan(req)
    out = Path(__file__).parent / f"_out_{seed}.wav"
    t0 = time.time()
    result = render_plan(plan, out)
    elapsed = time.time() - t0
    return out, result, elapsed


def test_render_pop(tmp_path):
    out, result, elapsed = _render("pop bailable sobre el verano", 30)
    try:
        assert out.exists() and out.stat().st_size > 100_000
        assert abs(result.duration_s - 30) < 4
        stats = wav_stats(out)
        assert stats["peak"] > 0.05, "audio is silent!"
        assert stats["rms_dbfs"] > -40, "audio is (almost) silent!"
        assert elapsed < 60, "synth must stay fast"
    finally:
        out.unlink(missing_ok=True)


def test_render_cumbia_with_drums(tmp_path):
    out, result, _ = _render("cumbia sonidera con acordeón", 24)
    try:
        stats = wav_stats(out)
        assert stats["peak"] > 0.05
        assert abs(result.duration_s - 24) < 4
    finally:
        out.unlink(missing_ok=True)


def test_render_ambient_no_drums(tmp_path):
    out, result, _ = _render("ambiental para dormir", 20)
    try:
        assert result.duration_s > 15
        stats = wav_stats(out)
        assert stats["peak"] > 0.02
    finally:
        out.unlink(missing_ok=True)
