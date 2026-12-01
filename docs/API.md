# API reference — MelodIA Studio v1

Base URL: `http://localhost:8000/api/v1` · Swagger interactivo: `/docs`

## Endpoints

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/health` | Estado del servicio y motor resuelto |
| GET | `/engines` | Motores disponibles + capacidades de post-producción |
| GET | `/genres` | Catálogo de géneros (BPM, patrones) |
| POST | `/compose` | Encola una canción → `{track_id, task_id}` |
| GET | `/tracks` | Biblioteca paginada (`?limit=&offset=`) |
| GET | `/tracks/{id}` | Estado, metadatos, letra, URLs |
| DELETE | `/tracks/{id}` | Borra archivos + fila |
| GET | `/tracks/{id}/audio` | WAV final (masterizado si aplicó) |
| GET | `/tracks/{id}/mp3` | MP3 192k (si hay ffmpeg) |
| GET | `/tracks/{id}/midi` | MIDI de Basic Pitch |
| GET | `/tracks/{id}/stems/{name}` | Stem: `vocals`, `drums`, `bass`, `other`, `instrumental` |
| GET | `/tracks/{id}/stats` | Duración, peak, RMS en dBFS |
| POST | `/references` | Sube referencia WAV para mastering (multipart `file`) |
| GET | `/stages` | Orden de etapas del pipeline |

## Componer (curl)

```bash
# 1) canción con letra IA + loudness
curl -s -X POST http://localhost:8000/api/v1/compose \
  -H 'Content-Type: application/json' \
  -d '{
    "prompt": "cumbia sonidera de medianoche sobre el puerto",
    "genre": "cumbia",
    "mood": "energico",
    "vocal_style": "energetic male",
    "language": "es",
    "duration_s": 45,
    "want_loudness": true,
    "want_midi": false
  }'
# → {"track_id":"...","task_id":"...","status":"queued"}

# 2) encuesta del estado
curl -s http://localhost:8000/api/v1/tracks/$TRACK_ID | jq '.status, .stage, .progress'

# 3) descarga
curl -s -o cancion.wav http://localhost:8000/api/v1/tracks/$TRACK_ID/audio
```

## Con letra propia

```json
{
  "prompt": "himno para mi equipo",
  "lyrics": "[Verse]\nla hinchada ya canta...\n[Chorus]\nvamos, vamos...",
  "bpm": 128,
  "key": "D major"
}
```

`lyrics`, `bpm` y `key` del usuario **siempre ganan** al planner.

## Mastering por referencia

```bash
REF=$(curl -s -F file=@commercial_track.wav http://localhost:8000/api/v1/references | jq -r .id)
curl -s -X POST http://localhost:8000/api/v1/compose \
  -H 'Content-Type: application/json' \
  -d "{\"prompt\":\"balada indie\",\"duration_s\":45,\"want_mastering\":true,\"reference_id\":\"$REF\"}"
```

## Motor específico

```json
{ "prompt": "...", "engine": "ace-step" }
```
La llamada falla rápido si el motor no está configurado (`GET /engines` para
ver qué falta).

## Códigos habituales

- `200` ok · `404` track/recurso inexistente · `409` audio aún no listo
  (mira `stage`) · `422` validación (p. ej. mastering sin referencia).
