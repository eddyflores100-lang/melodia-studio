"""Music theory helpers for the procedural demo-synth engine.

Everything here is plain NumPy/stdlib — no audio frameworks. The engine maps
a genre preset to chord progressions, drum patterns, bass patterns and melody
rhythms so that "no GPU configured" still yields a genuinely musical result.
"""
from __future__ import annotations

from typing import Dict, List, Tuple

import numpy as np

NOTE_PITCH = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}

Chord = Tuple[int, str]  # (semitone offset from key root, quality)

MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11]
MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10]
MAJOR_PENT = [0, 2, 4, 7, 9]
MINOR_PENT = [0, 3, 5, 7, 10]

CHORD_SHAPES: Dict[str, List[int]] = {
    "maj": [0, 4, 7],
    "min": [0, 3, 7],
    "dim": [0, 3, 6],
    "maj7": [0, 4, 7, 11],
    "min7": [0, 3, 7, 10],
    "sus4": [0, 5, 7],
}


def parse_key(key: str) -> Tuple[int, str]:
    """'Am' -> (root pitch class, 'min'); 'C major' -> (0, 'maj')."""
    k = (key or "Am").strip()
    mode = "maj"
    low = k.lower()
    if "minor" in low or "min" in low or low.endswith("m"):
        mode = "min"
    if "major" in low:
        mode = "maj"
    letter = k[0].upper()
    pc = NOTE_PITCH.get(letter, 0)
    rest = k[1:]
    if rest.startswith("#"):
        pc += 1
    elif rest.startswith("b") and not low.startswith("b major"):
        pc -= 1
    return pc % 12, mode


def note_freq(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12.0)


def chord_tones(root_midi: int, quality: str) -> List[int]:
    shape = CHORD_SHAPES.get(quality, CHORD_SHAPES["maj"])
    return [root_midi + i for i in shape]


def pentatonic(root_midi: int, mode: str) -> List[int]:
    steps = MINOR_PENT if mode == "min" else MAJOR_PENT
    return [root_midi + s for s in steps]


# 16-step drum patterns (velocity 0..1). Steps are 16th notes in 4/4.
DRUM_PATTERNS: Dict[str, Dict[str, List[float]]] = {
    "pop": {
        "kick": [0.9 if i in (0, 8) else 0 for i in range(16)],
        "snare": [0.85 if i in (4, 12) else 0 for i in range(16)],
        "hat": [0.5 if i % 2 == 0 else 0.0 for i in range(16)],
        "perc": [0.0] * 16,
    },
    "rock": {
        "kick": [1.0 if i in (0, 6, 8, 14) else 0 for i in range(16)],
        "snare": [0.9 if i in (4, 12) else 0 for i in range(16)],
        "hat": [0.6 if i % 2 == 0 else 0.15 for i in range(16)],
        "perc": [0.0] * 16,
    },
    "reggaeton": {
        "kick": [1.0 if i in (0, 8) else 0 for i in range(16)],
        "snare": [0.8 if i in (3, 6, 11, 14) else 0 for i in range(16)],
        "hat": [0.3] * 16,
        "perc": [0.0] * 16,
    },
    "cumbia": {
        "kick": [0.95 if i in (0, 8) else 0 for i in range(16)],
        "snare": [0.0] * 16,
        "hat": [0.3] * 16,  # guira
        "perc": [0.85 if i in (4, 12) else 0.0 for i in range(16)],  # ponche
    },
    "house": {
        "kick": [1.0 if i % 4 == 0 else 0 for i in range(16)],
        "snare": [0.8 if i in (4, 12) else 0 for i in range(16)],
        "hat": [0.75 if i % 4 == 2 else 0.2 for i in range(16)],
        "perc": [0.0] * 16,
    },
    "trap": {
        "kick": [1.0 if i in (0, 7, 10) else 0 for i in range(16)],
        "snare": [0.85 if i == 8 else 0 for i in range(16)],
        "hat": [0.4] * 16,
        "perc": [0.0] * 16,
    },
    "lofi": {
        "kick": [0.85 if i in (0, 10) else 0 for i in range(16)],
        "snare": [0.65 if i in (4, 12) else 0 for i in range(16)],
        "hat": [0.3 if i % 2 == 0 else 0.15 for i in range(16)],
        "perc": [0.0] * 16,
    },
    "jazz": {
        "kick": [0.45 if i in (0, 8) else 0 for i in range(16)],
        "snare": [0.5 if i in (4, 12) else 0 for i in range(16)],
        "hat": [0.6 if i % 4 == 0 else (0.25 if i % 2 == 0 else 0.15) for i in range(16)],
        "perc": [0.0] * 16,
    },
    "synthwave": {
        "kick": [0.95 if i in (0, 8) else 0 for i in range(16)],
        "snare": [0.9 if i in (4, 12) else 0 for i in range(16)],
        "hat": [0.35] * 16,
        "perc": [0.0] * 16,
    },
    "none": {"kick": [0.0] * 16, "snare": [0.0] * 16, "hat": [0.0] * 16, "perc": [0.0] * 16},
}

# Bass patterns: {step: interval_from_chord_root (semitones)}
BASS_PATTERNS: Dict[str, Dict[int, int]] = {
    "pop": {0: 0, 4: 0, 8: 7, 12: 0},
    "rock": {i: 0 for i in range(0, 16, 2)},
    "cumbia": {0: 0, 2: 7, 4: 0, 6: 0, 8: 0, 10: 7, 12: 0, 14: 7},
    "house": {i: (0 if i % 4 == 0 else 12) for i in range(0, 16, 2)},
    "808": {0: 0, 8: 0},
    "lofi": {0: 0, 4: 0, 8: 7, 12: 0},
    "sub": {0: 0},
}

# Melody rhythm patterns: list of (start_step, duration_in_steps)
MELODY_RHYTHMS: Dict[str, List[List[Tuple[int, int]]]] = {
    "default": [
        [(0, 2), (2, 2), (4, 4), (8, 2), (10, 2), (12, 4)],
        [(0, 4), (4, 2), (6, 2), (8, 6), (14, 2)],
        [(2, 2), (4, 4), (8, 4), (12, 2), (14, 2)],
    ],
    "trap": [[(0, 3), (3, 1), (6, 2), (8, 4), (12, 4)], [(0, 6), (6, 2), (10, 2), (12, 4)]],
    "house": [[(2, 2), (6, 2), (10, 2), (14, 2)], [(0, 2), (4, 4), (8, 4), (12, 4)]],
    "cumbia": [[(0, 2), (2, 2), (4, 2), (6, 2), (8, 2), (10, 2), (12, 4)],
               [(0, 4), (4, 2), (6, 2), (8, 4), (12, 2), (14, 2)]],
}


def melody_rhythm(style: str, rng: np.random.Generator) -> List[Tuple[int, int]]:
    pool = MELODY_RHYTHMS.get(style, MELODY_RHYTHMS["default"])
    return pool[int(rng.integers(len(pool)))]


def energy_for_section(name: str) -> float:
    n = name.lower()
    if "chor" in n:
        return 1.0
    if "verse" in n or "pad" in n or "evolv" in n:
        return 0.78
    if "intro" in n:
        return 0.55
    if "outro" in n or "fade" in n:
        return 0.5
    return 0.8


def drums_on(section: str) -> bool:
    n = section.lower()
    return not any(tag in n for tag in ("intro", "outro", "fade", "bridge"))


def full_drums(section: str) -> bool:
    return "chor" in section.lower() or "verse" in section.lower()
