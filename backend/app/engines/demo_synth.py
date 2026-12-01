"""Demo-synth engine: a procedural music composer that runs on CPU.

This is what makes MelodIA work with zero GPUs and zero remote services: the
engine takes a SongPlan (key, BPM, chord progression, sections) and renders a
full arrangement with NumPy — programmed drums, bass, chord pads, a
pentatonic lead melody and arpeggios with tempo-synced echo, then writes a
16-bit stereo WAV. It draws inspiration from the modular philosophy of VCV
Rack / LMMS / ZynAddSubFX while staying dependency-free.
"""
from __future__ import annotations

import wave
from pathlib import Path
from typing import Callable, Optional

import numpy as np

from ..config import Settings  # noqa: F401 — used in type hints below
from ..llm import offline
from ..schemas import SongPlan
from . import theory as th
from .base import AudioEngine, RenderResult, register


# ------------------------------------------------------------------ helpers
def _env(n: int, sr: int, a=0.01, d=0.05, s=0.8, r=0.05) -> np.ndarray:
    """Attack/decay/sustain/release envelope of length n samples."""
    a_n, d_n, r_n = max(1, int(a * sr)), max(1, int(d * sr)), max(1, int(r * sr))
    env = np.full(n, float(s))
    a_seg = np.linspace(0, 1, min(a_n, n))
    env[: len(a_seg)] = a_seg
    d_end = min(n, len(a_seg) + d_n)
    d_seg = np.linspace(1, s, d_end - len(a_seg))
    env[len(a_seg) : d_end] = d_seg
    if r_n < n:
        env[-r_n:] *= np.linspace(1, 0, r_n)
    return env


def _waveform(phase: np.ndarray, kind: str) -> np.ndarray:
    p = phase % 1.0
    if kind == "sine":
        return np.sin(2 * np.pi * p)
    if kind == "saw":
        return 2.0 * p - 1.0
    if kind == "square":
        return np.where(p < 0.5, 0.6, -0.6)
    if kind == "triangle":
        return 2.0 * np.abs(2.0 * p - 1.0) - 1.0
    return np.sin(2 * np.pi * p)


def _tone(freq: float, dur_s: float, sr: int, kind="sine", vibrato=0.0, amp=1.0) -> np.ndarray:
    n = max(8, int(dur_s * sr))
    t = np.arange(n) / sr
    f_t = freq * (1.0 + vibrato * np.sin(2 * np.pi * 5.0 * t)) if vibrato else freq
    phase = np.cumsum(f_t) / sr
    return _waveform(phase, kind) * amp


def _place(bus: np.ndarray, start: int, sig: np.ndarray, gain: float = 1.0) -> None:
    end = min(len(bus), start + len(sig))
    if end > start:
        bus[start:end] += sig[: end - start] * gain


def _kick(sr: int, amp: float) -> np.ndarray:
    dur = 0.45
    t = np.arange(int(dur * sr)) / sr
    f = 150.0 * np.exp(-t / 0.055) + 44.0
    body = np.sin(2 * np.pi * np.cumsum(f) / sr) * np.exp(-t / 0.13)
    click = np.random.default_rng(7).normal(0, 0.4, len(t)) * np.exp(-t / 0.004)
    return (body + click) * amp


def _snare(sr: int, amp: float) -> np.ndarray:
    dur = 0.3
    t = np.arange(int(dur * sr)) / sr
    noise = np.random.default_rng(11).normal(0, 1, len(t))
    noise = noise - np.convolve(noise, np.ones(6) / 6, mode="same")  # crude highpass
    return (noise * 0.8 + np.sin(2 * np.pi * 195 * t) * 0.35) * np.exp(-t / 0.07) * amp


def _hat(sr: int, amp: float) -> np.ndarray:
    dur = 0.05
    t = np.arange(int(dur * sr)) / sr
    noise = np.random.default_rng(13).normal(0, 1, len(t))
    noise = noise - np.convolve(noise, np.ones(4) / 4, mode="same")
    noise = noise - np.convolve(noise, np.ones(4) / 4, mode="same")
    return noise * np.exp(-t / 0.012) * amp


def _perc(sr: int, amp: float) -> np.ndarray:
    """Cumbia ponche / rim-shot style accent."""
    dur = 0.22
    t = np.arange(int(dur * sr)) / sr
    return (np.sin(2 * np.pi * 420 * t) * 0.6 + np.sin(2 * np.pi * 630 * t) * 0.3) * np.exp(-t / 0.05) * amp


def _bass_tone(freq: float, dur_s: float, sr: int, style: str) -> np.ndarray:
    n = max(8, int(dur_s * sr))
    t = np.arange(n) / sr
    if style == "808":
        f_t = freq * 1.5 * np.exp(-t / 0.045) + freq * (1 - np.exp(-t / 0.045))
        return np.sin(2 * np.pi * np.cumsum(f_t) / sr) * np.exp(-t / (dur_s * 0.7))
    saw = _waveform(np.cumsum(np.full(n, freq)) / sr, "saw")
    sub = np.sin(2 * np.pi * freq * t)
    env = _env(n, sr, a=0.004, d=0.08, s=0.7, r=min(0.06, dur_s * 0.3))
    return (saw * 0.35 + sub * 0.75) * env


def _echo(sig: np.ndarray, delay_s: float, sr: int, fb=0.35, mix=0.3, taps=5) -> np.ndarray:
    out = sig.copy()
    d = max(1, int(delay_s * sr))
    for k in range(1, taps + 1):
        gain = (fb ** k) * mix
        if k * d >= len(sig):
            break
        out[k * d :] += sig[: len(sig) - k * d] * gain
    return out


def _write_wav(path: Path, left: np.ndarray, right: np.ndarray, sr: int) -> None:
    pcm = np.column_stack([left, right])
    pcm16 = (np.clip(pcm, -1.0, 1.0) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm16.tobytes())


# ------------------------------------------------------------------- engine
def render_plan(
    plan: SongPlan,
    out_path: Path,
    sample_rate: int = 44100,
    on_progress: Optional[Callable[[float], None]] = None,
) -> RenderResult:
    sr = sample_rate
    rng = np.random.default_rng(plan.seed or 0)
    style = plan.genre_id or "pop"
    preset = offline.preset_for(style)
    drum_style = preset["drums"]
    bass_style = preset["bass"]
    lead_kind = preset.get("lead", "square")
    root_pc, mode = th.parse_key(plan.key)
    progression: List[th.Chord] = preset["progression"]

    beat = 60.0 / max(30, plan.bpm)
    bar_n = int(round(beat * 4 * sr))
    step_n = bar_n / 16.0
    sections = plan.sections or offline.sections_for(plan.bpm, plan.duration_s or 45, drum_style)
    total_bars = sum(s.bars for s in sections)
    total_n = bar_n * total_bars

    drums = np.zeros(total_n)
    bass = np.zeros(total_n)
    pad_l = np.zeros(total_n)
    pad_r = np.zeros(total_n)
    lead_l = np.zeros(total_n)
    lead_r = np.zeros(total_n)
    arp_l = np.zeros(total_n)
    arp_r = np.zeros(total_n)

    global_bar = 0
    mel_idx = 0
    do_arp = style in ("house", "synthwave", "lofi")
    is_ambient = drum_style == "none"

    for sec in sections:
        section_energy = th.energy_for_section(sec.name)
        want_drums = th.drums_on(sec.name) and not is_ambient
        want_full = th.full_drums(sec.name)
        want_lead = want_full or "bridge" in sec.name.lower() or is_ambient

        for b in range(sec.bars):
            offset, quality = progression[global_bar % len(progression)]
            root_midi = 48 + root_pc + offset
            chord = th.chord_tones(root_midi, quality)
            start = global_bar * bar_n

            # ---- drums
            if want_drums:
                pat = th.DRUM_PATTERNS.get(drum_style, th.DRUM_PATTERNS["pop"])
                for i, v in enumerate(pat["kick"]):
                    if v:
                        _place(drums, start + int(i * step_n), _kick(sr, v))
                if want_full:
                    for i, v in enumerate(pat["snare"]):
                        if v:
                            _place(drums, start + int(i * step_n), _snare(sr, v))
                    if style == "trap":  # hat rolls
                        for i in range(12, 16):
                            _place(drums, start + int(i * step_n), _hat(sr, 0.35))
                            _place(drums, start + int(i * step_n + step_n / 2), _hat(sr, 0.25))
                for i, v in enumerate(pat["hat"]):
                    if v:
                        swing = 0.12 * step_n if drum_style in ("lofi", "jazz") and i % 2 else 0.0
                        _place(drums, start + int(i * step_n + swing), _hat(sr, v))
                for i, v in enumerate(pat["perc"]):
                    if v:
                        _place(drums, start + int(i * step_n), _perc(sr, v))

            # ---- bass
            if not is_ambient:
                bpat = th.BASS_PATTERNS.get(bass_style, th.BASS_PATTERNS["pop"])
                steps = sorted(bpat.keys())
                for j, step in enumerate(steps):
                    next_step = steps[j + 1] if j + 1 < len(steps) else 16
                    dur_s = (next_step - step) * step_n / sr
                    f = th.note_freq(root_midi - (24 if bass_style == "808" else 12) + bpat[step])
                    sig = _bass_tone(f, dur_s, sr, bass_style)
                    _place(bass, start + int(step * step_n), sig, 0.9 * section_energy)

            # ---- chord pad (stereo, detuned)
            chord_midi = chord + [root_midi + 12]
            for ch_midi in chord_midi:
                f = th.note_freq(ch_midi)
                n = bar_n
                pad_gain = 0.16 * (0.7 + 0.3 * section_energy)
                pad_l[start : start + n] += _tone(f * 2 ** (-6 / 1200), beat * 4, sr, "saw", amp=1) * _env(n, sr, a=0.25, d=0.4, s=0.85, r=0.3) * pad_gain
                pad_r[start : start + n] += _tone(f * 2 ** (6 / 1200), beat * 4, sr, "saw", amp=1) * _env(n, sr, a=0.25, d=0.4, s=0.85, r=0.3) * pad_gain

            # ---- lead melody
            if want_lead:
                rhythm = th.melody_rhythm(style, rng)
                pool = th.chord_tones(root_midi + 12, quality) + th.pentatonic(root_midi + 12, mode)
                for step, dur_steps in rhythm:
                    mel_idx = int(np.clip(mel_idx + rng.integers(-2, 3), 0, len(pool) - 1))
                    f = th.note_freq(pool[mel_idx] + (12 if "chor" in sec.name.lower() else 0))
                    dur_s = dur_steps * step_n / sr
                    n = int(dur_s * sr)
                    vib = 0.004 if dur_steps >= 4 else 0.0
                    sig = _tone(f, dur_s, sr, lead_kind, vibrato=vib)
                    sig = sig * _env(n, sr, a=0.012, d=0.1, s=0.75, r=min(0.08, dur_s * 0.4))
                    _place(lead_l, start + int(step * step_n), sig, 0.5 * section_energy)
                    _place(lead_r, start + int(step * step_n), sig, 0.5 * section_energy)

            # ---- arpeggio
            if do_arp and want_full:
                tones = chord + [chord[0] + 12]
                for i in range(16):
                    f = th.note_freq(tones[i % len(tones)] + 12)
                    n = int(0.14 * sr)
                    sig = _tone(f, 0.14, sr, "triangle") * _env(n, sr, a=0.004, d=0.05, s=0.5, r=0.04)
                    dst = arp_l if i % 2 == 0 else arp_r
                    _place(dst, start + int(i * step_n), sig, 0.28 * section_energy)

            global_bar += 1
            if on_progress and global_bar % 4 == 0:
                on_progress(global_bar / total_bars)

    # ---- bus mixing
    mix_l = drums * 0.95 + bass * 0.9 + pad_l + arp_l
    mix_r = drums * 0.95 + bass * 0.9 + pad_r + arp_r
    lead_echo_l = _echo(lead_l, beat * 0.75, sr, fb=0.35, mix=0.35)
    lead_echo_r = _echo(lead_r, beat * 0.75, sr, fb=0.35, mix=0.35)
    mix_l += lead_echo_l * 0.9
    mix_r += lead_echo_r * 0.9

    # ---- lofi vinyl texture
    if style == "lofi":
        noise = rng.normal(0, 1, total_n)
        crackle = noise - np.convolve(noise, np.ones(18) / 18, mode="same")
        mix_l += crackle * 0.05
        mix_r += np.roll(crackle, 997) * 0.05

    # ---- master chain: soft clip, fades, peak normalisation
    for ch in (mix_l, mix_r):
        ch[:] = np.tanh(ch * 1.5) / np.tanh(1.5)
    fade_in = int(0.05 * sr)
    fade_out = int(min(1.0, beat * 4) * sr)
    if total_n > fade_in + fade_out:
        mix_l[:fade_in] *= np.linspace(0, 1, fade_in)
        mix_r[:fade_in] *= np.linspace(0, 1, fade_in)
        mix_l[-fade_out:] *= np.cos(np.linspace(0, np.pi / 2, fade_out)) ** 2
        mix_r[-fade_out:] *= np.cos(np.linspace(0, np.pi / 2, fade_out)) ** 2
    peak = max(1e-9, float(np.max(np.abs(mix_l))), float(np.max(np.abs(mix_r))))
    mix_l *= 0.92 / peak
    mix_r *= 0.92 / peak

    out_path.parent.mkdir(parents=True, exist_ok=True)
    _write_wav(out_path, mix_l, mix_r, sr)
    return RenderResult(path=out_path, duration_s=total_n / sr, sample_rate=sr)


class DemoSynthEngine(AudioEngine):
    """Always-available CPU engine — the studio's guaranteed fallback."""

    id = "demo-synth"
    name = "Demo Synth (CPU)"
    requires_remote = False
    description = (
        "Procedural composer with NumPy: programmed drums, bass, chord pads, "
        "pentatonic lead and arpeggios. No GPU, no API keys, instant renders."
    )

    def available(self, settings: Settings) -> Tuple[bool, str]:  # noqa: ARG002
        return True, "always available (CPU only)"

    def render(self, plan, out_path, settings, on_progress=None) -> RenderResult:  # noqa: ANN001
        return render_plan(plan, out_path, on_progress=on_progress)


register(DemoSynthEngine())
