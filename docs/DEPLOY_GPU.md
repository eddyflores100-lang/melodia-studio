# Despliegue con GPU remota / Remote GPU deployment

MelodIA corre su cerebro (API, cola, UI, post-producción) en CPU barata; los
motores neuronales viven donde haya GPU. Dos rutas: **ACE-Step 1.5** (API
oficial, recomendado) o workers del contrato MelodIA (YuE2/MusicGen).

## Opción A — ACE-Step 1.5 (recomendado)

**Hardware**: cualquier GPU ≥ 8 GB funciona bien (el modelo corre con <4 GB de
VRAM usando offload; la variante XL pide ≥12-20 GB). En RunPod/Vast.ai alquila
p. ej. una RTX 3090/4090 por horas.

1. **Máquina GPU** (imagen con CUDA, p. ej. `runpod/pytorch:2.x`):

```bash
git clone https://github.com/ace-step/ACE-Step-1.5.git
cd ACE-Step-1.5
pip install -e .            # o pip install -r requirements.txt según el repo
python -m acestep.api_server --api-key mi-secreto
# escucha en 127.0.0.1:8001 → configúralo abierto:
ACESTEP_API_HOST=0.0.0.0 ACESTEP_API_PORT=8001 python -m acestep.api_server --api-key mi-secreto
```

2. **Verifica el contrato** (debe devolver `{"code":200,...}`):

```bash
curl http://gpu-host:8001/health
```

3. **Máquina MelodIA** (`.env` o variables de compose):

```bash
MELODIA_ACE_STEP_URL=http://gpu-host:8001
MELODIA_ACE_STEP_API_KEY=mi-secreto
```

4. `docker compose up -d --build` y en `GET /api/v1/engines` verás
   `ace-step: available`. Compon con `"engine": "ace-step"` (o `auto`).

**Coste y cacheo**: si el flujo es intermitente, usa instancias spot y sube
`MELODIA_ENGINE_POLL_INTERVAL_S` (p. ej. 10 s) para no martillar la API. El
adaptador tiene timeout de 900 s configurable.

## Opción B — Workers del contrato MelodIA

Para YuE2 (~24 GB VRAM) o MusicGen (~4-8 GB): usa `worker_examples/
musicgen_worker.py` o `yue_worker.py` en el host GPU (instrucciones dentro de
cada archivo y en `worker_examples/README.md`), y apunta:

```bash
MELODIA_MUSICGEN_URL=http://gpu-host:9001
MELODIA_YUE_URL=http://gpu-host:9002
```

## Notas de seguridad

- Nunca expongas la API de ACE-Step sin `--api-key` en internet; usa túnel SSH
  o VPN entre MelodIA y la GPU: `ssh -R` / wireguard.
- En RunPod, usa el proxy del pod (puerto privado) en vez de abrir puertos
  públicos si puedes.
- La API de MelodIA no tiene auth por diseño local; antes de internet:
  auth + rate limit + HTTPS inverso (nginx/caddy).

## Checklist rápida

| Paso | Comando / verificación |
| --- | --- |
| GPU server up | `curl http://gpu-host:8001/health` → `code 200` |
| MelodIA ve el motor | `curl http://localhost:8000/api/v1/engines` → `ace-step available` |
| Render de prueba | `POST /compose {"engine":"ace-step",...}` → poll `stage=rendering` |
| Audio en DB | `GET /tracks/{id}` → `audio_url` |
