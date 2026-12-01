# MelodIA MCP server

Conecta MelodIA Studio a Claude Desktop (o cualquier cliente MCP) para componer
y consultar canciones desde el chat. Connect MelodIA Studio to Claude Desktop
to compose and inspect songs from the chat.

## Instalación / Setup

```bash
pip install "mcp[cli]" httpx
MELODIA_API_URL=http://localhost:8000 python mcp/server.py
```

## Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "melodia-studio": {
      "command": "python",
      "args": ["/ruta/a/melodia/mcp/server.py"],
      "env": { "MELODIA_API_URL": "http://localhost:8000" }
    }
  }
}
```

## Herramientas / Tools

| Tool | Qué hace / What it does |
| --- | --- |
| `compose_song` | Encola una canción (prompt, género, duración, letra, instrumental). |
| `get_track` | Estado, metadatos, letra y URLs de descarga de un track. |
| `list_tracks` | Biblioteca reciente. |
| `track_audio_url` | URL directa del audio. |
