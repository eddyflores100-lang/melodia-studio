import React, { useCallback, useEffect, useState } from 'react'
import { getHealth, getEngines, getGenres, getApiBase, setApiBase, getTrack, listTracks } from './api.js'
import { loadLocalTracks, saveLocalTrack, savePendingTrack, deleteLocalTrack } from './localLibrary.js'
import { GENRE_LIST } from './localEngine.js'
import { makeT } from './i18n.js'
import Icon from './components/Icons.jsx'
import Composer from './components/Composer.jsx'
import StatusCard from './components/StatusCard.jsx'
import Library from './components/Library.jsx'
import Studio from './studio/Studio.jsx'

export default function App() {
  const [lang, setLang] = useState(() => localStorage.getItem('melodia.lang') || 'es')
  const [storageError, setStorageError] = useState('')
  const [resumeTrack, setResumeTrack] = useState(null)
  const [musicState, setMusicState] = useState({ vocal: false })
  const [tab, setTab] = useState('studio')
  const [enginesData, setEnginesData] = useState(null)
  const [genres, setGenres] = useState([])
  const [active, setActive] = useState(null) // track being polled
  const [library, setLibrary] = useState([])
  const [studioImport, setStudioImport] = useState(null)
  const [connected, setConnected] = useState(null) // null=probando · true · false
  const [apiInput, setApiInput] = useState(() => getApiBase())
  const [apiUrl, setApiUrl] = useState(() => getApiBase())

  const t = useCallback(makeT(lang), [lang])

  useEffect(() => { localStorage.setItem('melodia.lang', lang) }, [lang])

  const refreshLibrary = useCallback(async () => {
    try {
      const saved = await loadLocalTracks()
      setLibrary((prev) => [...new Map([...saved, ...prev].map((x) => [x.id, x])).values()])
    } catch { setStorageError(makeT(localStorage.getItem('melodia.lang') || 'es')('storageError')) }
    try {
      const health = await getHealth()
      const data = health.storage === 'browser' ? { tracks: [] } : await listTracks()
      // Los tracks locales se restauran desde IndexedDB:
      // se mezclan encima de lo que devuelva el backend.
      setLibrary((prev) => {
        const locals = prev.filter((x) => x._local)
        return [...locals, ...(data.tracks || [])]
      })
      setConnected(true)
    } catch {
      setConnected(false)
      // Backend offline: conservar los tracks locales, no borrarlos.
      setLibrary((prev) => prev.filter((x) => x._local))
    }
  }, [])

  const refreshMeta = useCallback(() => {
    getEngines().then(setEnginesData).catch(() => setEnginesData(null))
    // Sin backend, el selector de géneros usa los presets del motor local
    // (misma forma que GET /genres: id, labels, bpm_range).
    getGenres().then((d) => setGenres(d.genres || [])).catch(() => setGenres(GENRE_LIST))
  }, [])

  useEffect(() => {
    refreshLibrary()
    refreshMeta()
  }, [refreshLibrary, refreshMeta])

  // Reconectar contra la API configurada en el panel lateral.
  const connect = useCallback(() => {
    setApiBase(apiInput)
    setApiUrl(getApiBase())
    setConnected(null)
    setEnginesData(null)
    refreshLibrary()
    refreshMeta()
  }, [apiInput, refreshLibrary, refreshMeta])

  // Poll the active track until it reaches a terminal state.
  // Los tracks locales (motor del navegador) ya llegan completos: no se poll-ean.
  useEffect(() => {
    if (!active || active._local || active._preview) return
    if (['completed', 'failed'].includes(active.status)) return
    const id = active.id
    const iv = setInterval(async () => {
      try {
        const tr = await getTrack(id)
        setActive(tr)
        if (['completed', 'failed'].includes(tr.status)) refreshLibrary()
      } catch { /* transient */ }
    }, 1500)
    return () => clearInterval(iv)
  }, [active?.id, active?.status, refreshLibrary])

  const onCreated = useCallback((accepted) => {
    if (accepted._local) {
      const save = accepted.audio_url ? saveLocalTrack : savePendingTrack
      save(accepted).catch(() => setStorageError(t('storageError')))
      if (accepted._vocal) setResumeTrack(['completed','failed'].includes(accepted.status) ? null : accepted)
      // Track del motor local: audio ya listo (Blob WAV), sin polling.
      setLibrary((lib) => [accepted, ...lib.filter((x) => x.id !== accepted.id)])
      setActive(accepted)
      return
    }
    getTrack(accepted.track_id).then(setActive).catch(() => setActive({ id: accepted.track_id, status: 'queued' }))
  }, [t])

  // Progreso en vivo del render local (mismas etapas que el pipeline backend).
  const onLocalProgress = useCallback((p) => setActive(p), [])

  // Borrar también el registro persistente y liberar su URL de audio.
  const removeTrack = useCallback(async (id) => {
    if (active?.id === id) setActive(null)
    if (String(id).startsWith('local-')) {
      await deleteLocalTrack(id)
      setLibrary((lib) => lib.filter((x) => {
        if (x.id !== id) return true
        if (x.audio_url?.startsWith('blob:')) URL.revokeObjectURL(x.audio_url)
        return false
      }))
      return
    }
    refreshLibrary()
  }, [refreshLibrary, active])

  const openInStudio = useCallback((track, autoplay = false) => {
    if (!track.audio_url) return
    setStudioImport({ id: crypto.randomUUID(), track, autoplay })
    setTab('studio')
  }, [])

  const toggleLang = useCallback(() => setLang((l) => (l === 'es' ? 'en' : 'es')), [])
  const engines = enginesData?.engines || []
  const dot = connected === true ? 'dot-ok' : connected === false ? 'dot-off' : 'dot-wait'

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sb-brand">
          <span className="sb-logo">N///</span>
          <div>
            <h1>MelodIA</h1>
            <p>STUDIO V4.0 // CONSOLE</p>
          </div>
        </div>

        <nav className="sb-nav">
          <button className={tab === 'studio' ? 'sb-item active' : 'sb-item'} onClick={() => setTab('studio')}><Icon name="sliders" size={17}/>{t('console')}</button>
          <button
            className={tab === 'create' ? 'sb-item active' : 'sb-item'}
            onClick={() => { setTab('create'); refreshLibrary() }}
          >
            <Icon name="sparkle" size={17} />
            {t('create')}
          </button>
          <button
            className={tab === 'library' ? 'sb-item active' : 'sb-item'}
            onClick={() => { setTab('library'); refreshLibrary() }}
          >
            <Icon name="library" size={17} />
            {t('library')}
            {library.length > 0 && <span className="sb-count">{library.length}</span>}
          </button>
        </nav>

        <details className="sb-api">
          <summary>{t('connectionSettings')}</summary>
          <label>
            <span className={`dot ${dot}`} />
            {t('apiSection')}
          </label>
          <div className="row">
            <input
              value={apiInput}
              placeholder={t('apiPh')}
              onChange={(e) => setApiInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); connect() } }}
              spellCheck={false}
            />
            <button onClick={connect}>{t('apiConnect')}</button>
          </div>
          <span className="hint">{apiUrl}</span>
        </details>

        <div className="sb-foot">
          <button className="sb-lang" onClick={toggleLang}>
            <Icon name="globe" size={16} />
            {t('langBtn')}
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="tb-brand">
            <span className="tb-logo">N///</span>
            MelodIA
          </div>
          <button className="btn iconbtn" onClick={toggleLang} aria-label="language">
            <Icon name="globe" size={18} />
          </button>
        </header>

        <div className={'content' + (tab === 'studio' ? ' content-console' : '')}>
          {storageError && <div className="error-box" role="alert">{storageError}</div>}
          <div hidden={tab !== 'studio'}><Studio visible={tab === 'studio'} lang={lang} importRequest={studioImport} onExport={onCreated} onCreateAi={() => setTab('create')}/></div>
          <div hidden={tab !== 'create'}>
              <div className="studio-strip">
                <span className="dot" />
                <b>N/// MELODIA STUDIO V4.0</b>
                <span>
                  {connected === false
                    ? `// ${t('apiOffline')}`
                    : connected === true && enginesData?.mode === 'browser-render'
                      ? `// ${t(musicState.vocal ? musicState.connected ? 'voiceAccountConnected' : musicState.configured ? 'voiceKeyReady' : 'voiceSetupRequired' : 'cloudConnected')}`
                    : engines.length > 0
                      ? `// ${engines.filter((e) => e.available).length}/${engines.length} ${t('enginesOnline')}`
                      : `// ${t('connecting')}`}
                </span>
              </div>
              <div className="lib-head">
                <h2>{t('create')}</h2>
              </div>
              <Composer visible={tab === 'create'} clearResume={() => setResumeTrack(null)} resumeTrack={resumeTrack} browserRender={enginesData?.mode === 'browser-render'} lang={lang} t={t} engines={engines} genres={genres} onCreated={onCreated} onLocalProgress={onLocalProgress} onMusicState={setMusicState} />
              {active && <StatusCard track={active} t={t} onRetry={() => setActive(null)} onSend={() => openInStudio(active)} />}
          </div>
          {tab === 'library' && (
            <Library tracks={library} t={t} lang={lang} onPlay={track => openInStudio(track,true)} onOpenStudio={openInStudio} onDelete={removeTrack} onRefresh={refreshLibrary} onResume={(track) => { setResumeTrack(track); setActive(track); setTab('create') }} />
          )}
        </div>

        {tab !== 'studio' && <footer className="footer">{t('footer')}</footer>}
      </div>

    </div>
  )
}
