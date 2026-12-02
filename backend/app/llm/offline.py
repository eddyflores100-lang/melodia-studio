"""Offline planner — the zero-dependency fallback brain.

When no LLM provider is configured or reachable, this module still produces a
complete, deterministic, seed-reproducible SongPlan: genre detection from
keywords, musical skeleton (BPM, key, chord progression, section bars) and
template-based bilingual lyrics. It also provides the musical skeleton that
the demo-synth engine needs even when an LLM wrote the lyrics.
"""
from __future__ import annotations

import random
import unicodedata
import zlib
from typing import Dict, List, Tuple

from ..schemas import ComposeRequest, SongPlan, SongSection

# A progression is a list of (semitone_offset_from_root, chord_quality) pairs
# repeated per bar. Qualities: maj, min, dim, maj7, min7.
GenrePreset = dict


def _norm(text: str) -> str:
    text = (text or "").lower()
    return "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")


GENRE_PRESETS: Dict[str, GenrePreset] = {
    "pop": {
        "label_es": "Pop", "label_en": "Pop",
        "keywords": ["pop", "pinky", "radio"],
        "bpm": (98, 118), "keys": ["C major", "G major", "A minor"],
        "progression": [(0, "maj"), (7, "maj"), (9, "min"), (5, "maj")],
        "drums": "pop", "bass": "pop", "lead": "square",
        "style_tags": ["pop", "catchy", "modern production", "bright vocals"],
        "instruments": ["pads", "plucks", "bass", "drums"],
    },
    "reggaeton": {
        "label_es": "Reggaetón", "label_en": "Reggaeton",
        "keywords": ["reggaeton", "regueton", "perreo", "dembow", "trap latino"],
        "bpm": (88, 100), "keys": ["A minor", "D minor", "G minor"],
        "progression": [(0, "min"), (8, "maj"), (3, "maj"), (10, "maj")],
        "drums": "reggaeton", "bass": "808", "lead": "square",
        "style_tags": ["reggaeton", "dembow", "latin urban", "deep bass"],
        "instruments": ["808 bass", "dembow drums", "synth stabs", "siren fx"],
    },
    "cumbia": {
        "label_es": "Cumbia", "label_en": "Cumbia",
        "keywords": ["cumbia", "tropical", "sonidero", "vallenato"],
        "bpm": (90, 106), "keys": ["A minor", "D minor", "E minor"],
        "progression": [(0, "min"), (10, "maj"), (8, "maj"), (10, "maj")],
        "drums": "cumbia", "bass": "cumbia", "lead": "saw",
        "style_tags": ["modern cumbia", "electronic accordion", "guira groove", "upbeat"],
        "instruments": ["accordion", "guira", "bass", "keys"],
    },
    "lofi": {
        "label_es": "Lo-fi", "label_en": "Lo-fi",
        "keywords": ["lofi", "lo-fi", "chill", "estudiar", "study", "relax", "cafe"],
        "bpm": (70, 85), "keys": ["F major", "D minor", "Bb major"],
        "progression": [(2, "min7"), (7, "maj7"), (0, "maj7"), (9, "min7")],
        "drums": "lofi", "bass": "lofi", "lead": "triangle",
        "style_tags": ["lofi hip hop", "jazzy chords", "vinyl texture", "sleepy drums"],
        "instruments": ["electric piano", "vinyl noise", "upright bass", "brush drums"],
    },
    "house": {
        "label_es": "House / EDM", "label_en": "House / EDM",
        "keywords": ["house", "edm", "electronica", "dance", "club", "techno", "rave"],
        "bpm": (120, 128), "keys": ["A minor", "C major", "F minor"],
        "progression": [(0, "min"), (5, "min"), (8, "maj"), (3, "maj")],
        "drums": "house", "bass": "house", "lead": "saw",
        "style_tags": ["house", "four on the floor", "sidechain pads", "club energy"],
        "instruments": ["analog bass", "sidechained pads", "claps", "plucks"],
    },
    "synthwave": {
        "label_es": "Synthwave", "label_en": "Synthwave",
        "keywords": ["synthwave", "retro", "80", "neon", "vaporwave", "outrun"],
        "bpm": (85, 100), "keys": ["A minor", "C minor", "E minor"],
        "progression": [(0, "min"), (8, "maj"), (3, "maj"), (10, "maj")],
        "drums": "synthwave", "bass": "house", "lead": "saw",
        "style_tags": ["synthwave", "retro 80s", "gated reverb", "analog arpeggios"],
        "instruments": ["analog synth pads", "arpeggios", "punchy bass", "gated drums"],
    },
    "rock": {
        "label_es": "Rock", "label_en": "Rock",
        "keywords": ["rock", "guitarra", "guitar", "punk", "banda"],
        "bpm": (110, 132), "keys": ["E minor", "A minor", "D major"],
        "progression": [(0, "maj"), (5, "maj"), (7, "maj"), (3, "min")],
        "drums": "rock", "bass": "rock", "lead": "saw",
        "style_tags": ["rock", "distorted guitars", "live drums", "anthemic"],
        "instruments": ["electric guitar", "palm-muted guitar", "rock drums", "bass"],
    },
    "trap": {
        "label_es": "Trap", "label_en": "Trap",
        "keywords": ["trap", "drill", "808", "rap", "hip hop", "hiphop"],
        "bpm": (130, 150), "keys": ["F minor", "G minor", "C minor"],
        "progression": [(0, "min"), (3, "maj"), (8, "maj"), (7, "min")],
        "drums": "trap", "bass": "808", "lead": "square",
        "style_tags": ["trap", " booming 808", "rolling hats", "dark keys"],
        "instruments": ["808 bass", "trap hats", "dark keys", "orchestral stabs"],
    },
    "jazz": {
        "label_es": "Jazz", "label_en": "Jazz",
        "keywords": ["jazz", "bossa", "swing", "blues"],
        "bpm": (90, 120), "keys": ["F major", "C major", "Bb major"],
        "progression": [(2, "min7"), (7, "maj7"), (0, "maj7"), (5, "maj7")],
        "drums": "jazz", "bass": "lofi", "lead": "triangle",
        "style_tags": ["jazz", "swing ride", "walking bass", "7th chords"],
        "instruments": ["electric piano", "upright bass", "ride cymbal", "brushes"],
    },
    "ambient": {
        "label_es": "Ambiental", "label_en": "Ambient",
        "keywords": ["ambient", "ambiental", "meditar", "meditation", "dormir", "sleep", "cinematic", "epic"],
        "bpm": (58, 72), "keys": ["C major", "A minor", "D major"],
        "progression": [(0, "maj"), (5, "maj"), (9, "min"), (7, "maj")],
        "drums": "none", "bass": "sub", "lead": "triangle",
        "style_tags": ["ambient", "lush pads", "cinematic", "slow evolving"],
        "instruments": ["evolving pads", "sub bass", "bells", "texture noise"],
    },
}

DEFAULT_GENRE = "pop"

MOOD_ENERGY = {
    "happy": 0.8, "alegre": 0.8, "energetic": 0.9, "energico": 0.9, "energica": 0.9,
    "sad": 0.35, "triste": 0.35, "melancolic": 0.4, "melancolico": 0.4,
    "romantic": 0.5, "romantico": 0.5, "dark": 0.6, "oscuro": 0.6,
    "epic": 0.85, "epico": 0.85, "chill": 0.45, "relajado": 0.4,
}

# ------------------------------------------------------------------ lyrics
_ES = {
    "intro": ["Ya se enciende la noche, suena la señal", "En el silencio del cuarto empieza a sonar"],
    "verse": [
        "Camino por la ciudad con {idea} en la piel",
        "Luces de neón pintando lo que nadie puede ver",
        "Cada paso es un compás, cada respiro un beat",
        "Y en mi pecho late fuerte un coro que no pude frenar",
        "Tengo {idea} tatuada en el borrador",
        "Entre cables y estrellas escribo mi canción",
        "Si la vida es un ritmo, yo ya encontré mi voz",
        "La medianoche nos juega su mejor versión",
    ],
    "chorus": [
        "¡Suena, suena, no lo pares, deja que la noche hable!",
        "Bailamos con {idea} hasta que amanezca el aire",
        "Y suena la máquina, la rima es nuestro lugar",
        "Todos juntos al compás, que nada nos pueda parar",
    ],
    "bridge": [
        "Un segundo de silencio… y todo vuelve a estallar",
        "Si te pierdes en la pista, yo te vengo a buscar",
    ],
    "outro": ["Fade out, la música se va…", "Y el eco queda, quedándose atrás"],
}
_EN = {
    "intro": ["The night ignites softly, the signal starts to play", "In the quiet of my room the music finds a way"],
    "verse": [
        "I walk across the city with {idea} on my skin",
        "Neon lights are painting what no one else has seen",
        "Every step is a measure, every breath a beat",
        "And in my chest a chorus that I couldn't hold or keep",
        "I got {idea} written on my open page",
        "Between cables and starlight I'm writing the stage",
        "If life is a rhythm, I have found my voice",
        "Midnight plays its hand and we don't have a choice",
    ],
    "chorus": [
        "Play it, play it, don't you stop it, let the night do all the talking!",
        "We are dancing with {idea} until the sky starts walking",
        "And the machine is singing, the rhyme is where we live",
        "All together with the rhythm, nothing else can make us quit",
    ],
    "bridge": ["One second of silence… and the whole thing blows again", "If you get lost in the music, I will come and take your hand"],
    "outro": ["Fade out, the music goes away…", "And the echo stays, fading out of frame"],
}


def _keywords_of(text: str, max_words: int = 3) -> List[str]:
    words = [w for w in "".join(c if c.isalnum() else " " for c in text).split() if len(w) > 3]
    return words[:max_words]


def detect_genre(text: str, hint: str = "") -> str:
    blob = _norm(f"{hint} {text}")
    best, best_hits = DEFAULT_GENRE, 0
    for gid, preset in GENRE_PRESETS.items():
        hits = sum(1 for kw in preset["keywords"] if kw in blob)
        if hint and _norm(hint) == gid:
            return gid
        if hits > best_hits:
            best, best_hits = gid, hits
    return best


def _pick(rng: random.Random, pool: List[str]) -> str:
    return rng.choice(pool)


def _lyrics_block(rng: random.Random, lang: str, genre: str, mood: str, idea_words: List[str], instrumental: bool) -> str:
    if instrumental:
        return ""
    pool = _ES if lang == "es" else _EN
    idea = _pick(rng, idea_words) if idea_words else (genre if lang == "en" or genre != "pop" else genre)

    def verse(n: int = 4) -> List[str]:
        lines = rng.sample(pool["verse"], k=min(n, len(pool["verse"])))
        return [line.format(idea=idea) for line in lines]

    intro = _pick(rng, pool["intro"])
    ch1 = [_pick(rng, pool["chorus"]).format(idea=idea) for _ in range(2)]
    ch2 = [_pick(rng, pool["chorus"]).format(idea=idea) for _ in range(2)]
    bridge = _pick(rng, pool["bridge"])
    outro = _pick(rng, pool["outro"])
    return "\n".join(
        ["[Intro]", intro, "", "[Verse]", *verse(), "", "[Chorus]", *ch1, "",
         "[Verse]", *verse(3), "", "[Chorus]", *ch2, "", "[Bridge]", bridge, "", "[Outro]", outro]
    )


def sections_for(bpm: int, duration_s: int, drum_style: str = "pop") -> List[SongSection]:
    """Bar layout that fits ``duration_s`` at ``bpm`` in 4/4 (bar = 240/bpm s).

    Fewer sections for short songs so the render never overshoots the request.
    """
    total_bars = max(4, round(duration_s * bpm / 240))
    if drum_style == "none":
        template = [("Intro", 0.15), ("Pad", 0.25), ("Evolving", 0.3), ("Fade", 0.3)]
    elif total_bars < 12:
        template = [("Verse", 0.55), ("Chorus", 0.45)]
    elif total_bars < 20:
        template = [("Intro", 0.15), ("Verse", 0.3), ("Chorus", 0.35), ("Outro", 0.2)]
    else:
        template = [("Intro", 0.08), ("Verse", 0.21), ("Chorus", 0.21),
                    ("Verse", 0.21), ("Chorus", 0.21), ("Outro", 0.08)]
    sections: List[SongSection] = []
    assigned = 0
    for i, (name, frac) in enumerate(template):
        if i == len(template) - 1:  # absorb rounding remainder
            bars = max(2, total_bars - assigned)
        else:
            bars = max(2, round(total_bars * frac))
        sections.append(SongSection(name=name, bars=bars))
        assigned += bars
    return sections


def build_plan(req: ComposeRequest) -> SongPlan:
    """Deterministic, seed-reproducible plan without any network access."""
    seed = req.seed or (zlib.crc32(f"{req.prompt}|{req.genre}|{req.duration_s}|{req.bpm}".encode()) % (2**31))
    rng = random.Random(seed)
    gid = detect_genre(req.prompt, req.genre)
    preset = GENRE_PRESETS[gid]

    bpm = req.bpm or rng.randint(*preset["bpm"])
    key = (req.key or rng.choice(preset["keys"])).strip()
    mood = req.mood or _pick(rng, ["alegre", "melancolico", "epico", "romantico", "chill"])
    energy = MOOD_ENERGY.get(_norm(mood).split()[0] if mood else "", 0.7)
    idea_words = _keywords_of(req.prompt)

    lyrics = req.lyrics.strip() if req.lyrics else _lyrics_block(
        rng, req.language,
        preset["label_en"] if req.language == "en" else preset["label_es"],
        mood, idea_words, req.instrumental
    )
    title_words = idea_words or [preset["label_en"]]
    title = " ".join(w.capitalize() for w in rng.sample(title_words, k=min(2, len(title_words))))

    planner = "user" if req.lyrics else "offline"
    style_tags = list(preset["style_tags"])
    if req.vocal_style:
        style_tags.append(req.vocal_style)
    if req.instrumental and "instrumental" not in style_tags:
        style_tags.append("instrumental")

    return SongPlan(
        duration_s=req.duration_s,
        instrumental=req.instrumental,
        title=title,
        lyrics=lyrics,
        style_tags=style_tags,
        bpm=bpm,
        key=key,
        mood=mood,
        energy=energy,
        genre_id=gid,
        instruments=list(preset["instruments"]),
        sections=sections_for(bpm, req.duration_s, preset["drums"]),
        language=req.language,
        planner=planner,
        seed=seed,
    )


def genre_catalogue() -> List[dict]:
    out = []
    for gid, p in GENRE_PRESETS.items():
        out.append({"id": gid, "label_es": p["label_es"], "label_en": p["label_en"],
                    "bpm_range": list(p["bpm"]), "drums": p["drums"]})
    return out


def preset_for(genre_id: str) -> GenrePreset:
    return GENRE_PRESETS.get(genre_id, GENRE_PRESETS[DEFAULT_GENRE])
