/* Bilingual strings (ES default / EN). Keys are dot-free short ids. */
export const STRINGS = {
  es: {
    appName: 'MelodIA Studio',
    tagline: 'Estudio musical IA open source — planifica, compone y masteriza sin GPU',
    create: 'Crear', library: 'Biblioteca',
    prompt: 'Tu idea musical', promptPh: 'Ej.: cumbia sonidera de medianoche sobre una ciudad que nunca duerme…',
    genre: 'Género', genreAuto: 'Automático (detecta por la idea)',
    mood: 'Mood', moodAuto: 'Cualquiera',
    vocalStyle: 'Voz', language: 'Idioma de la letra',
    instrumental: 'Instrumental (sin voz)',
    duration: 'Duración', seconds: 's',
    engine: 'Motor de audio', engineAuto: 'Auto (mejor disponible)',
    options: 'Post-producción',
    loudness: 'Loudness -14 LUFS', loudnessHint: 'Normaliza al estándar de streaming',
    stems: 'Stems (voz/drums/bajo)', stemsHint: 'Requiere extras: audio-separator + torch',
    mastering: 'Mastering por referencia', masteringHint: 'Requiere extras: matchering + subir referencia',
    midi: 'Exportar MIDI', midiHint: 'Requiere extras: basic-pitch',
    reference: 'Pista de referencia (comercial)', chooseRef: 'Elegir archivo…',
    composeBtn: 'Componer canción', composing: 'Encolando…',
    yourIdea: 'Tu canción se está cocinando',
    stage_queued: 'En cola', stage_planning: 'Planificación IA', stage_rendering: 'Render de audio',
    stage_loudness: 'Loudness', stage_stems: 'Separación stems', stage_mastering: 'Mastering',
    stage_midi: 'Transcripción MIDI', stage_encoding: 'Codificación MP3', stage_completed: 'Completado',
    failed: 'Falló', errorLabel: 'Error', retry: 'Intentar de nuevo',
    badges: { bpm: 'BPM', key: 'Tono', engine: 'Motor', planner: 'Letra', duration: 'Duración' },
    planner_groq: 'Groq · Llama 3.3', planner_cerebras: 'Cerebras · Llama 3.3', planner_ollama: 'Ollama local',
    planner_offline: 'Plantillas offline', planner_user: 'Letra propia',
    lyrics: 'Letra', showLyrics: 'Ver letra', hideLyrics: 'Ocultar letra',
    libraryEmpty: 'Aún no hay canciones. ¡Crea la primera!',
    refresh: 'Actualizar', searchPh: 'Buscar por título o idea…', allGenres: 'Todos',
    play: 'Reproducir', pause: 'Pausa', download: 'Descargar', delete: 'Eliminar',
    confirmDelete: '¿Eliminar esta canción?', midi: 'MIDI', stems: 'Stems', mastered: 'Masterizada',
    nowPlaying: 'Sonando', closePlayer: 'Cerrar',
    noEngine: 'Sin GPU configurada: usa el motor Demo Synth (CPU) o conecta ACE-Step en .env',
    remoteOnly: 'requiere URL remota', available: 'disponible', unavailable: 'no disponible',
    footer: 'MIT · Hecho con ACE-Step, YuE2, UVR/audio-separator, Basic Pitch, Matchering, MusicGen y NumPy',
    langBtn: 'EN', engineHint: 'El motor Demo Synth compone en CPU: batería, bajo, acordes y melodía reales.',
    uploaded: 'Referencia subida', uploadFail: 'No se pudo subir la referencia',
  },
  en: {
    appName: 'MelodIA Studio',
    tagline: 'Open-source AI music studio — plan, compose and master without a GPU',
    create: 'Create', library: 'Library',
    prompt: 'Your song idea', promptPh: 'E.g.: midnight sonidero cumbia about a city that never sleeps…',
    genre: 'Genre', genreAuto: 'Auto (detect from idea)',
    mood: 'Mood', moodAuto: 'Any',
    vocalStyle: 'Vocals', language: 'Lyrics language',
    instrumental: 'Instrumental (no vocals)',
    duration: 'Duration', seconds: 's',
    engine: 'Audio engine', engineAuto: 'Auto (best available)',
    options: 'Post-production',
    loudness: 'Loudness -14 LUFS', loudnessHint: 'Normalize to the streaming standard',
    stems: 'Stems (vocals/drums/bass)', stemsHint: 'Needs extras: audio-separator + torch',
    mastering: 'Reference mastering', masteringHint: 'Needs extras: matchering + upload a reference',
    midi: 'Export MIDI', midiHint: 'Needs extras: basic-pitch',
    reference: 'Reference track (commercial)', chooseRef: 'Choose file…',
    composeBtn: 'Compose song', composing: 'Queueing…',
    yourIdea: 'Your song is cooking',
    stage_queued: 'Queued', stage_planning: 'AI planning', stage_rendering: 'Audio render',
    stage_loudness: 'Loudness', stage_stems: 'Stem separation', stage_mastering: 'Mastering',
    stage_midi: 'MIDI transcription', stage_encoding: 'MP3 encoding', stage_completed: 'Completed',
    failed: 'Failed', errorLabel: 'Error', retry: 'Try again',
    badges: { bpm: 'BPM', key: 'Key', engine: 'Engine', planner: 'Lyrics', duration: 'Length' },
    planner_groq: 'Groq · Llama 3.3', planner_cerebras: 'Cerebras · Llama 3.3', planner_ollama: 'Ollama local',
    planner_offline: 'Offline templates', planner_user: 'Your lyrics',
    lyrics: 'Lyrics', showLyrics: 'Show lyrics', hideLyrics: 'Hide lyrics',
    libraryEmpty: 'No songs yet. Create the first one!',
    refresh: 'Refresh', searchPh: 'Search by title or idea…', allGenres: 'All',
    play: 'Play', pause: 'Pause', download: 'Download', delete: 'Delete',
    confirmDelete: 'Delete this song?', midi: 'MIDI', stems: 'Stems', mastered: 'Mastered',
    nowPlaying: 'Playing', closePlayer: 'Close',
    noEngine: 'No GPU configured: use the Demo Synth engine (CPU) or point ACE-Step in .env',
    remoteOnly: 'needs remote URL', available: 'available', unavailable: 'unavailable',
    footer: 'MIT · Built with ACE-Step, YuE2, UVR/audio-separator, Basic Pitch, Matchering, MusicGen and NumPy',
    langBtn: 'ES', engineHint: 'The Demo Synth engine composes on CPU: real drums, bass, chords and melody.',
    uploaded: 'Reference uploaded', uploadFail: 'Could not upload the reference',
  },
}

function lookup(tree, key) {
  return key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), tree)
}

export function makeT(lang) {
  return (key) => {
    const val = lookup(STRINGS[lang] || STRINGS.es, key)
    if (val !== undefined) return val
    const fallback = lookup(STRINGS.es, key)
    return fallback !== undefined ? fallback : key
  }
}

export const MOODS = ['', 'alegre', 'chill', 'energico', 'melancolico', 'romantico', 'epico', 'oscuro']
export const VOCALS = ['', 'energetic male', 'warm female', 'soft female', 'rap', 'choir', 'falsetto male']
