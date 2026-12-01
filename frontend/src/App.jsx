import React, { useCallback, useEffect, useState } from 'react'
import { getEngines, getGenres, getTrack, listTracks } from './api.js'
import { makeT } from './i18n.js'
import Composer from './components/Composer.jsx'
import StatusCard from './components/StatusCard.jsx'
import Library from './components/Library.jsx'
import PlayerBar from './components/PlayerBar.jsx'

export default function App() {
  const [lang, setLang] = useState(() => localStorage.getItem('melodia.lang') || 'es')
  const [tab, setTab] = useState('create')
  const [enginesData, setEnginesData] = useState(null)
  const [genres, setGenres] = useState([])
  const [active, setActive] = useState(null) // track being polled
  const [library, setLibrary] = useState([])
  const [playerTrack, setPlayerTrack] = useState(null)

  const t = useCallback(makeT(lang), [lang])

  useEffect(() => { localStorage.setItem('melodia.lang', lang) }, [lang])

  const refreshLibrary = useCallback(async () => {
    try {
      const data = await listTracks()
      setLibrary(data.tracks || [])
    } catch { /* backend offline */ }
  }, [])

  useEffect(() => {
    refreshLibrary()
    getEngines().then(setEnginesData).catch(() => setEnginesData(null))
    getGenres().then((d) => setGenres(d.genres || [])).catch(() => setGenres([]))
  }, [refreshLibrary])

  // Poll the active track until it reaches a terminal state.
  useEffect(() => {
    if (!active || ['completed', 'failed'].includes(active.status)) return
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
    setTab('create')
    getTrack(accepted.track_id).then(setActive).catch(() => setActive({ id: accepted.track_id, status: 'queued' }))
  }, [])

  const playTrack = useCallback((track) => {
    if (!track.audio_url) return
    setPlayerTrack(track)
    setLibrary((lib) => lib.map((x) => (x.id === track.id ? track : x)))
  }, [])

  const engines = enginesData?.engines || []

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">♪</span>
          <div>
            <h1>{t('appName')}</h1>
            <p>{t('tagline')}</p>
          </div>
        </div>
        <div className="topbar-right">
          <nav className="tabs">
            <button className={tab === 'create' ? 'tab active' : 'tab'} onClick={() => { setTab('create'); refreshLibrary() }}>
              {t('create')}
            </button>
            <button className={tab === 'library' ? 'tab active' : 'tab'} onClick={() => { setTab('library'); refreshLibrary() }}>
              {t('library')} <span className="pill">{library.length}</span>
            </button>
          </nav>
          <button className="langbtn" onClick={() => setLang(lang === 'es' ? 'en' : 'es')}>{t('langBtn')}</button>
        </div>
      </header>

      <main>
        {tab === 'create' && (
          <>
            <Composer lang={lang} t={t} engines={engines} genres={genres} onCreated={onCreated} />
            {active && <StatusCard track={active} t={t} onRetry={() => setActive(null)} />}
          </>
        )}
        {tab === 'library' && (
          <Library tracks={library} t={t} lang={lang} onPlay={playTrack} onDelete={refreshLibrary} onRefresh={refreshLibrary} />
        )}
      </main>

      <footer className="footer">{t('footer')}</footer>
      {playerTrack && <PlayerBar track={playerTrack} t={t} onClose={() => setPlayerTrack(null)} />}
    </div>
  )
}
