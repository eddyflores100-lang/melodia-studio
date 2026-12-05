import React, { useCallback, useEffect, useState } from 'react'
import { CLOUD_API, getHealth, getEngines, getGenres, getApiBase, setApiBase, getTrack, listTracks } from './api.js'
import { loadLocalTracks, saveLocalTrack, savePendingTrack, deleteLocalTrack } from './localLibrary.js'
import { GENRE_LIST } from './localEngine.js'
import { makeT } from './i18n.js'
import Icon from './components/Icons.jsx'
import { workspaces, routeFromHash } from './studio/workspaceRoutes.js'
import DesignArchive from './studio/DesignArchive.jsx'
import Composer from './components/Composer.jsx'
import StatusCard from './components/StatusCard.jsx'
import Library from './components/Library.jsx'
import usePlugins from './plugins/usePlugins.js'
import PluginPanel from './plugins/PluginPanel.jsx'
import Studio from './studio/Studio.jsx'

export default function App() {
  const [lang, setLang] = useState(() => localStorage.getItem('melodia.lang') || 'es')
  const [storageError, setStorageError] = useState('')
  const [resumeTrack, setResumeTrack] = useState(null)
  const [musicState, setMusicState] = useState({ vocal: false })
  const [tab, setTab] = useState(routeFromHash)
  const studioVisible = ['studio', 'mixer', 'piano', 'master'].includes(tab)
  const creationPage = tab === 'create' || tab === 'create-pro'
  const composerVisible = creationPage || tab === 'studio'
  const navigate = useCallback(id => {
    if (window.location.hash !== '#' + id) window.location.hash = id
    setTab(id)
  }, [])
  useEffect(() => {
    const sync = () => setTab(routeFromHash())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  const [enginesData, setEnginesData] = useState(null)
  const [genres, setGenres] = useState([])
  const [active, setActive] = useState(null) // track being polled
  const [library, setLibrary] = useState([])
  const rememberPlugin = useCallback(track => setLibrary(rows=>[track,...rows.filter(row=>row.id!==track.id)]),[])
  const plugins = usePlugins(rememberPlugin,setStorageError)
  const [studioImport, setStudioImport] = useState(null)
  const [connected, setConnected] = useState(null) // null=probando · true · false
  const [apiInput, setApiInput] = useState(() => getApiBase())
  const [apiUrl, setApiUrl] = useState(() => getApiBase())

  const t = useCallback(makeT(lang), [lang])

  useEffect(() => { localStorage.setItem('melodia.lang', lang) }, [lang])

  const refreshLibrary = useCallback(async () => {
    try {
      const saved = await loadLocalTracks()
      setLibrary(prev => {
        const rows=new Map(saved.map(track=>[track.id,track]))
        for(const track of prev)if(track.audio_url || !rows.get(track.id)?.audio_url)rows.set(track.id,track)
        return [...rows.values()]
      })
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
      save(accepted).then(persisted=>{
        if(!accepted.audio_url && persisted?.audio_url)setLibrary(rows=>[persisted,...rows.filter(row=>row.id!==persisted.id)])
      }).catch(() => setStorageError(t('storageError')))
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
      plugins.forget(id)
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
    if(track.arrangement){
      setStudioImport({id:crypto.randomUUID(),arrangement:track.arrangement})
      navigate('mixer')
      return
    }
    setStudioImport({ id: crypto.randomUUID(), track, autoplay })
    navigate(autoplay ? 'mixer' : 'studio')
  }, [navigate])

  const openArrangement = track => {
    setStudioImport({id:crypto.randomUUID(),arrangement:track.arrangement})
    navigate('studio')
  }

  const toggleLang = useCallback(() => setLang((l) => (l === 'es' ? 'en' : 'es')), [])
  const engines = enginesData?.engines || []
  const dot = connected === true ? 'dot-ok' : connected === false ? 'dot-off' : 'dot-wait'

  return (
    <div className={'app precision page-' + (creationPage ? 'create' : tab)}>
      <aside className="sidebar">
        <div className="sb-brand"><div>
          <h1>MELODIA <em>// PRECISION DSP</em></h1>
          <p><i className={dot}/>{connected ? 'API ONLINE' : connected === false ? 'MOTOR LOCAL' : 'CONECTANDO'}</p>
        </div></div>
        <nav className="sb-nav" aria-label={lang === 'es' ? 'Estaciones de trabajo' : 'Workspaces'}>
          {workspaces.map(page =>
            <button key={page.id} className={'sb-item' + ((tab === page.id || (creationPage && page.id === 'create')) ? ' active' : '')}
              aria-current={(tab === page.id || (creationPage && page.id === 'create')) ? 'page' : undefined}
              onClick={() => { navigate(page.id); if (page.id === 'library') refreshLibrary() }}>
              <Icon name={page.icon} size={16}/>{page[lang] || page.es}
            </button>
          )}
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
          <button onClick={e => { e.currentTarget.closest('details').open = false; navigate('designs') }}>{lang === 'es' ? 'Ver mis diseños originales' : 'View original designs'}</button>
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
            <span className="tb-logo">M//A</span>
            MelodIA
          </div>
          <button className="btn iconbtn" onClick={toggleLang} aria-label="language">
            <Icon name="globe" size={18} />
          </button>
        </header>

        <div className={'content workshop-content' + (studioVisible ? ' content-console' : '')}>
          {storageError && <div className="error-box" role="alert">{storageError}</div>}
          <div className="station-main" hidden={!studioVisible}><Studio page={tab} onNavigate={navigate} visible={studioVisible} lang={lang} importRequest={studioImport} onExport={onCreated} onCreateAi={() => navigate('create')}/></div>
          <div className="generator-rack" hidden={!composerVisible}>
              <div className="studio-strip">
                <span className="dot" />
                <b>NEURAL DSP GENERATOR</b>
                <span>
                  {musicState.ensemble ? '// MUSICRNN · ENSAMBLE' : musicState.gpu ? '// PLUGINS GPU' : connected === false
                    ? `// ${t('apiOffline')}`
                    : connected === true && enginesData?.mode === 'browser-render'
                      ? `// ${t(musicState.vocal ? musicState.connected ? 'voiceAccountConnected' : musicState.configured ? 'voiceKeyReady' : 'voiceSetupRequired' : 'cloudConnected')}`
                    : engines.length > 0
                      ? `// ${engines.filter((e) => e.available).length}/${engines.length} ${t('enginesOnline')}`
                      : `// ${t('connecting')}`}
                </span>
              </div>
              <div className="lib-head">
                <h2>{tab === 'studio' ? 'Pro Workstation' : t('create')}</h2>
              </div>
              <Composer plugins={plugins} openPlugins={()=>navigate('plugins')} publicGpu={enginesData?.mode === 'browser-render' || (!enginesData && apiUrl === CLOUD_API)} page={tab} visible={composerVisible} clearResume={() => setResumeTrack(null)} resumeTrack={resumeTrack} browserRender={enginesData?.mode === 'browser-render'} lang={lang} t={t} engines={engines} genres={genres} onCreated={onCreated} onLocalProgress={onLocalProgress} onMusicState={setMusicState} />
              {active && <StatusCard lang={lang} onArrangement={openArrangement} track={active} t={t} onRetry={() => setActive(null)} onSend={() => openInStudio(active)} />}
          </div>
          {tab === 'plugins' && <PluginPanel runtime={plugins} onOpen={openInStudio} onCreate={()=>navigate('create')}/>}
          {tab === 'designs' && <DesignArchive lang={lang} onNavigate={navigate}/>}
          {tab === 'library' && (
            <Library onArrangement={openArrangement} tracks={library} onSession={id => { setStudioImport({ id: crypto.randomUUID(), sessionId:id }); navigate('studio') }} t={t} lang={lang} onOpenJobs={()=>navigate('plugins')} onOpenStudio={openInStudio} onDelete={removeTrack} onRefresh={refreshLibrary} onResume={(track) => { setResumeTrack(track); setActive(track); navigate('create') }} />
          )}
        </div>

        {!studioVisible && <footer className="footer">{t('footer')}</footer>}
      </div>

    </div>
  )
}
