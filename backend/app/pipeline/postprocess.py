"""Post-production toolbox: loudness, stems, mastering, MIDI, MP3.

Heavy libraries (audio-separator, Matchering, basic-pitch, pyloudnorm) are
*optional*: each function guards its imports and returns a skip reason if the
extra is not installed, so the core pipeline always completes. Install them
with ``pip install -r requirements-extras.txt``.
"""
from __future__ import annotations

import shutil
import subprocess
import wave
from pathlib import Path
from typing import Optional, Tuple


def wav_duration(path: Path) -> float:
    try:
        with wave.open(str(path), "rb") as w:
            return w.getnframes() / max(1, w.getframerate())
    except Exception:
        return 0.0


def wav_stats(path: Path) -> dict:
    import math

    import numpy as np

    with wave.open(str(path), "rb") as w:
        sr = w.getframerate()
        n = w.getnframes()
        raw = w.readframes(n)
        width = w.getsampwidth()
    dtype = {1: np.int8, 2: np.int16, 4: np.int32}.get(width, np.int16)
    data = np.frombuffer(raw, dtype=dtype).astype(np.float64) / float(2 ** (8 * width - 1))
    peak = float(np.max(np.abs(data))) if n else 0.0
    rms = float(np.sqrt(np.mean(data**2))) if n else 0.0
    return {"duration_s": n / max(1, sr), "peak": peak, "rms_dbfs": 20 * math.log10(max(rms, 1e-9))}


def normalize_loudness(path: Path, target_lufs: float = -14.0) -> Tuple[Optional[dict], Optional[str]]:
    """Normalize to a target integrated loudness.

    Uses pyloudnorm (true EBU R128 LUFS) when available; falls back to a
    RMS-based approximation (documented as such) using only NumPy.
    """
    try:
        import numpy as np
        import soundfile as sf

        data, sr = sf.read(str(path))
        try:
            import pyloudnorm as pyln

            meter = pyln.Meter(sr)
            loudness = meter.integrated_loudness(data)
            gain = float(target_lufs - loudness)
            method = "pyloudnorm (EBU R128 LUFS)"
        except ImportError:
            rms = float(np.sqrt(np.mean(data**2))) + 1e-12
            gain = float(target_lufs + 3.01 - 20 * __import__("math").log10(rms))
            method = "rms approximation"
        peak = float(np.max(np.abs(data))) + 1e-9
        gain = min(gain, 20 * __import__("math").log10(0.99 / peak))
        sf.write(str(path), data * (10 ** (gain / 20)), sr)
        return {"applied_gain_db": round(gain, 2), "method": method}, None
    except ImportError:
        pass
    except Exception as exc:  # noqa: BLE001
        return None, f"loudness error: {exc}"

    # ---- pure NumPy fallback (16-bit stereo WAV only — fix: never rewrite other bit depths)
    try:
        import math

        import numpy as np
        with wave.open(str(path), "rb") as w:
            sr, n, ch, width = w.getframerate(), w.getnframes(), w.getnchannels(), w.getsampwidth()
            raw = w.readframes(n)
        if width != 2:
            return None, (
                f"builtin fallback only supports 16-bit WAV (file is {width * 8}-bit); "
                "install soundfile+pyloudnorm for full support"
            )
        data = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
        rms = float(np.sqrt(np.mean(data**2))) + 1e-12
        gain = target_lufs + 3.01 - 20 * math.log10(rms)  # RMS ≈ LUFS - 3 dB heuristic
        peak = float(np.max(np.abs(data))) + 1e-9
        gain = min(gain, 20 * math.log10(0.99 / peak))
        out = np.clip(data * (10 ** (gain / 20)), -0.99, 0.99)
        with wave.open(str(path), "wb") as w:
            w.setnchannels(ch)
            w.setsampwidth(width)
            w.setframerate(sr)
            w.writeframes((out * 32767).astype("<i2").tobytes())
        return {"applied_gain_db": round(gain, 2), "method": "rms approximation (stdlib)"}, None
    except Exception as exc:  # noqa: BLE001
        return None, f"loudness fallback error: {exc}"


def separate_stems(path: Path, out_dir: Path, model: str = "htdemucs") -> Tuple[Optional[dict], Optional[str]]:
    """Vocal/instrument separation via python-audio-separator (Demucs family)."""
    try:
        from audio_separator.separator import Separator
    except ImportError:
        return None, "audio-separator not installed (pip install audio-separator)"
    try:
        out_dir.mkdir(parents=True, exist_ok=True)
        sep = Separator(output_dir=str(out_dir))
        sep.load_model(model)
        stems = sep.separate(str(path))
        mapping = {}
        for f in stems or []:
            name = Path(f).stem.lower()
            key = "vocals" if "vocals" in name or "vocal" in name else "instrumental"
            if "drum" in name:
                key = "drums"
            elif "bass" in name:
                key = "bass"
            elif "other" in name:
                key = "other"
            elif "instrumental" in name:
                key = "instrumental"
            mapping.setdefault(key, str(out_dir / f))
        return mapping or None, None if mapping else "no stems produced"
    except Exception as exc:  # noqa: BLE001
        return None, f"separation error: {exc}"


def master_with_reference(target: Path, reference: Path, out_path: Path) -> Tuple[Optional[Path], Optional[str]]:
    """Reference-based mastering via Matchering 2.0 (RMS/FR/peak matching)."""
    try:
        import matchering as mg
    except ImportError:
        return None, "matchering not installed (pip install matchering)"
    try:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        mg.process(target=str(target), reference=str(reference), result=str(out_path))
        return out_path, None
    except Exception as exc:  # noqa: BLE001
        return None, f"mastering error: {exc}"


def audio_to_midi(path: Path, out_dir: Path) -> Tuple[Optional[Path], Optional[str]]:
    """Audio -> MIDI transcription via Spotify's Basic Pitch."""
    try:
        from basic_pitch.inference import Model, predict_and_save
    except ImportError:
        return None, "basic-pitch not installed (pip install basic-pitch)"
    try:
        out_dir.mkdir(parents=True, exist_ok=True)
        model = Model()
        predict_and_save(
            [str(path)],
            str(out_dir),
            save_midi=True,
            sonify_midi=False,
            save_model_outputs=False,
            save_notes=False,
            model=model,
        )
        mids = sorted(out_dir.glob("*.mid"))
        if mids:
            return mids[0], None
        return None, "no MIDI produced"
    except Exception as exc:  # noqa: BLE001
        return None, f"midi error: {exc}"


def wav_to_mp3(path: Path) -> Tuple[Optional[Path], Optional[str]]:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None, "ffmpeg not found on PATH"
    out = path.with_suffix(".mp3")
    try:
        proc = subprocess.run(
            [ffmpeg, "-y", "-loglevel", "error", "-i", str(path), "-codec:a", "libmp3lame", "-b:a", "192k", str(out)],
            capture_output=True,
            text=True,
        )
        if proc.returncode != 0 or not out.exists():
            return None, f"ffmpeg failed: {proc.stderr[:200]}"
        return out, None
    except Exception as exc:  # noqa: BLE001
        return None, f"ffmpeg error: {exc}"


def postprocess_capabilities() -> dict:
    """What the current installation can actually do (shown in UI / /engines)."""
    import importlib.util

    def has(mod: str) -> bool:
        try:
            return importlib.util.find_spec(mod) is not None
        except (ImportError, ValueError):
            return False

    return {
        "loudness_pyloudnorm": has("pyloudnorm") and has("soundfile"),
        "loudness_builtin": True,
        "stems_audio_separator": has("audio_separator"),
        "mastering_matchering": has("matchering"),
        "midi_basic_pitch": has("basic_pitch"),
        "mp3_ffmpeg": shutil.which("ffmpeg") is not None,
    }
