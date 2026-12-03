import React, { useEffect, useMemo, useState } from 'react'
import { absUrl, deleteTrack, trackMidiUrl, trackStemUrl } from '../api.js'
import { coverUrl } from '../cover.js'
import { listProjects } from '../studio/storage.js'
import Icon from './Icons.jsx'

export default function Library({ tracks, t, lang, onPlay, onOpenStudio, onSession, onDelete, onRefresh, onResume }) {
  const [q, setQ] = useState('')
  const [genre, setGenre] = useState('')

  const [sessions,setSessions]=useState([])
  const [category,setCategory]=useState('all')
  const [range,setRange]=useState('')
  const [order,setOrder]=useState('date')
  const [favorites,setFavorites]=useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('melodia.favorites') || '[]')
      return Array.isArray(saved) ? saved : []
    } catch { return [] }
  })
  useEffect(()=>{ let mounted=true; listProjects().then(rows=>{if(mounted)setSessions(rows)}).catch(()=>{}); return ()=>{mounted=false} },[])
  function favorite(id) {
    const ids=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id]
    setFavorites(ids)
    try { localStorage.setItem('melodia.favorites',JSON.stringify(ids)) } catch {}
  }
  const genreList = useMemo(() => [...new Set(tracks.map((x) => x.genre).filter(Boolean))], [tracks])

  const filtered = useMemo(
    () =>
      tracks.filter((x) => {
        const okQ = !q || `${x.title} ${x.prompt}`.toLowerCase().includes(q.toLowerCase())
        const okG = !genre || x.genre === genre
        const bpm = Number(x.bpm)
        const okBpm = !range || (bpm >= Number(range.split('-')[0]) && bpm <= Number(range.split('-')[1]))
        return okQ && okG && okBpm && (category !== 'favorites' || favorites.includes(x.id)) && (category !== 'mix' || x._mix)
      }).sort((a,b)=>order === 'bpm' ? (a.bpm||0)-(b.bpm||0) : String(b.created_at||'').localeCompare(a.created_at||'')),
    [tracks, q, genre, range, order, category, favorites],
  )
  const totalS = useMemo(() => filtered.reduce((a, x) => a + (x.duration_s || 0), 0), [filtered])

  async function remove(id) {
    if (!window.confirm(t('confirmDelete'))) return
    try {
      if (!String(id).startsWith('local-')) await deleteTrack(id)
      await onDelete(id)
    } catch (error) { window.alert(error.message) }
  }

  function fmtDur(s) {
    if (!s) return ''
    const m = Math.floor(s / 60)
    return `${m}:${String(Math.round(s % 60)).padStart(2, '0')}`
  }

  function subLine(tr) {
    const parts = []
    if (tr.genre) parts.push(tr.genre)
    if (tr.bpm > 0) parts.push(`${tr.bpm} BPM`)
    if (tr.duration_s > 0) parts.push(fmtDur(tr.duration_s))
    return parts.join(' · ')
  }

  return (
    <section className="library">
      <div className="lib-head">
        <h2>{lang==='es'?'Biblioteca & Proyectos DSP':'Library & DSP projects'}</h2>
        <span className="sub">
          {filtered.length} / {tracks.length} TRACKS
          {totalS > 0 && <> // {Math.floor(totalS / 60)} MIN {String(Math.round(totalS % 60)).padStart(2, '0')} SEG</>}
        </span>
      </div>

      <div className="matrix-layout"><aside className="matrix-filters"><h3>Filtros DSP</h3>
      <label>Rango BPM<select value={range} onChange={e=>setRange(e.target.value)}><option value="">Todos</option>{['40-99','100-119','120-129','130-149','150-240'].map(r=><option key={r}>{r}</option>)}</select></label>
      <label>Orden<select value={order} onChange={e=>setOrder(e.target.value)}><option value="date">Fecha</option><option value="bpm">BPM</option></select></label>
      <label>{t('genre')}<select value={genre} onChange={e=>setGenre(e.target.value)}><option value="">{t('allGenres')}</option>{genreList.map(g=><option key={g}>{g}</option>)}</select></label>
      <button onClick={()=>{setQ('');setGenre('');setRange('');setCategory('all');setOrder('date')}}>Reset</button>
      </aside><div className="matrix-records"><div className="archive-types">
        {[['all','Tracks',tracks.length],['mix','Masters',tracks.filter(t=>t._mix).length],['sessions','Sesiones DAW',sessions.length],['favorites','Favoritos',favorites.length]].map(([key,label,count])=><button key={key} aria-pressed={category===key} onClick={()=>setCategory(key)}>{label} <b>{count}</b></button>)}
      </div>{category==='sessions' ? <div className="session-records">{sessions.filter(p=>p.name.toLowerCase().includes(q.toLowerCase())).map(p=><button key={p.id} onClick={()=>onSession(p.id)}><Icon name="timeline" size={18}/>{p.name}<span>{new Date(p.updatedAt).toLocaleDateString()}</span></button>)}{!sessions.length && <p>Aún no hay sesiones guardadas.</p>}</div>:<>
      <div className="lib-toolbar">
        <input className="search" placeholder={t('searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />

        <button className="btn" onClick={onRefresh}>{t('refresh')}</button>
      </div>

      {filtered.length === 0 && <div className="empty">{t('libraryEmpty')}</div>}

      <div className="cards-grid">
        {filtered.map((tr) => (
          <article key={tr.id} className="song-card">
            <div className="cover">
              <img src={coverUrl(tr.title || tr.id)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none' }} />
              {tr.genre && <span className="cover-tag">{tr.genre}</span>}
              <button
                className="cover-play"
                onClick={() => onPlay(tr)}
                disabled={!tr.audio_url}
                aria-label={t('play')}
              >
                <Icon name="play" size={16} />
              </button>
            </div>
            <div className="song-body">
              <h3 className="song-title">{tr.title || `#${tr.id.slice(0, 8)}`}</h3>
              <p className="song-sub">{subLine(tr)}</p>
              <div className="song-actions"><button className="btn" aria-label="Favorito" aria-pressed={favorites.includes(tr.id)} onClick={()=>favorite(tr.id)}>{favorites.includes(tr.id)?'★':'☆'}</button>
                {tr.audio_url && <button className="btn" onClick={() => onOpenStudio(tr)}>{t('sendStudio')}</button>}
                {tr._vocal && !tr.audio_url && tr.status !== 'failed' && <button className="btn" onClick={() => onResume(tr)}>{t('resumeSong')}</button>}
                {tr.audio_url && (
                  <a className="btn iconbtn" href={absUrl(tr.audio_url)} download aria-label={t('download')} title={t('download')}>
                    <Icon name="download" size={15} />
                  </a>
                )}
                {tr.midi_url && (
                  <a className="btn iconbtn" href={trackMidiUrl(tr.id)} download aria-label={t('midi')} title={t('midi')}>
                    <Icon name="music" size={15} />
                  </a>
                )}
                {Object.keys(tr.stem_urls || {}).map((s) => (
                  <a key={s} className="btn iconbtn" href={trackStemUrl(tr.id, s)} download aria-label={s} title={s}>
                    <Icon name="download" size={15} />
                  </a>
                ))}
                {tr.has_mastering && <span className="badge mastered">{t('mastered')}</span>}
                {tr._vocal && <span className="badge">{tr.status === 'completed' ? t('vocalSong') : tr.status === 'failed' ? t('failed') : t('pendingSong')}</span>}
                {tr._mix && <span className="badge">{t('ownMix')}</span>}
                {tr._plugin && <span className="badge">GPU · {tr.plugin_name || tr.engine}</span>}
                {tr._local && !tr._plugin && <span className="badge">{t('localBadge')}</span>}
                <span style={{ flex: 1 }} />
                <button className="btn iconbtn danger" onClick={() => remove(tr.id)} aria-label={t('delete')} title={t('delete')}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
      </>}</div></div>
    </section>
  )
}
