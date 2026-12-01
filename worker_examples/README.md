# GPU workers (contrato MelodIA)

Los motores remotos hablan un contrato mínimo y uniforme. Any engine can join
the studio by implementing three endpoints:

```
POST /generate   {"lyrics","style_tags","prompt","duration_s","seed","instrumental","bpm","key"}
                 -> {"job_id": "..."}
GET  /jobs/{id}  -> {"status": "queued|running|completed|failed", "audio_url": "...", "error": "..."}
GET  <audio_url> -> WAV bytes (los workers DEBEN devolver WAV / workers MUST return WAV)
```

| Worker | Modelo | GPU mínima | Uso |
| --- | --- | --- | --- |
| `musicgen_worker.py` | Meta MusicGen (transformers) | ~4-8 GB | Instrumentales limpios. Peso de los modelos: CC-BY-NC (no comercial). |
| `yue_worker.py` | YuE2 (multimodal-art-projection/YuE) | ~24 GB recomendada | Canciones completas con voz a partir de letra. Experimental: ajusta `YUE_INFER_CMD`. |

Para ACE-Step 1.5 **no** hace falta este contrato: el adaptador nativo
(`backend/app/engines/ace_step.py`) habla la API oficial. Ver `docs/DEPLOY_GPU.md`.

## Puesta en marcha / Quick start

```bash
# en la máquina GPU (o un contenedor RunPod/Vast.ai)
pip install -r musicgen_worker_requirements.txt   # fastapi uvicorn transformers torch soundfile
MODEL=facebook/musicgen-small uvicorn musicgen_worker:app --host 0.0.0.0 --port 9001

# en la máquina de MelodIA
MELODIA_MUSICGEN_URL=http://<gpu-host>:9001 docker compose up -d --build
# o añádelo a .env y reinicia api + worker
```

El endpoint `GET /api/v1/engines` del studio mostrará el motor como
`available: true` en cuanto la URL responda.
