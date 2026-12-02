# MelodIA Studio — frontend publicado (GitHub Pages)

Esta página es el **frontend real** de MelodIA Studio (cliente de API, sin
modo demo: no inventa canciones ni estados). Para **componer música** hace
falta un backend al que conectarse.

## 1. Levanta el backend (local, 3 comandos)

```bash
git clone https://github.com/eddyflores100-lang/melodia-studio.git
cd melodia-studio && make install        # venv + dependencias
cd backend && uvicorn app.main:app --port 8000
```

(Con Docker: `docker compose up` — backend en :8000.)

## 2. Conecta la UI al backend

- Panel de **Conexión** en la barra lateral: pega `http://localhost:8000/api/v1`
- o abre esta página con `?api=http://localhost:8000/api/v1`

Se guarda en `localStorage` (clave `melodia.apiBase`). El backend tiene CORS
abierto, así que esta página https puede llamar a tu backend local sin
fricción. Los estados "sin conexión" que ves son honestos: la UI no simula
resultados.
