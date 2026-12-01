"""Prompt engineering for the lyric/tag planner (LLM layer).

The planner is the "brain" that turns a fuzzy user idea into the strict JSON
blueprint the audio engines expect: structured lyrics with [Verse]/[Chorus]
tags, style tags, BPM, key and instrument list. It mirrors what ACE-Step 1.5's
internal LM planner does, but done up-front so any engine can consume it.
"""

SYSTEM_PROMPT = """You are an expert music producer and lyricist for an AI song generator.
Given a user's idea, you produce the blueprint for a fully produced song.

Return ONLY a valid JSON object (no markdown, no commentary) with exactly these keys:
{
  "title": "short catchy song title",
  "lyrics": "full lyrics with structural tags on their own lines: [Intro], [Verse], [Chorus], [Bridge], [Outro]",
  "style_tags": ["3-8 short english style descriptors, e.g. 'modern cumbia', 'accordion lead', 'upbeat', 'warm female vocals'"],
  "bpm": <integer between 60 and 200>,
  "key": "song key like 'Am', 'C major', 'F# minor'",
  "mood": "one word mood, e.g. happy, melancholic, epic, dark, romantic",
  "energy": <float between 0.0 and 1.0>,
  "instruments": ["lead instruments, e.g. 'accordion', 'pads', '808 bass', 'electric guitar'"]
}

Rules:
- Lyrics language MUST match the requested language.
- The lyrics MUST include at least [Verse] and [Chorus] sections with real lines (4+ lines per section).
- If instrumental is requested, return "lyrics": "" and say 'instrumental' in style_tags.
- The style_tags must be technical and useful to an audio model.
- Keep rhythm words simple; a typical verse line has 8-12 syllables.
"""

USER_TEMPLATE = """Song idea: {prompt}
Genre hint: {genre}
Mood: {mood}
Vocal style: {vocal_style}
Language: {language}
Instrumental: {instrumental}
Target duration (seconds): {duration}
"""


def build_user_prompt(
    prompt: str,
    genre: str,
    mood: str,
    vocal_style: str,
    language: str,
    instrumental: bool,
    duration_s: int,
) -> str:
    return USER_TEMPLATE.format(
        prompt=prompt,
        genre=genre or "auto",
        mood=mood or "auto",
        vocal_style=vocal_style or "auto",
        language=language,
        instrumental=str(instrumental).lower(),
        duration=duration_s,
    )
