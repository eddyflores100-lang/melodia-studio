import ArrangementActions from './ArrangementActions.jsx'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { absUrl, deleteTrack, trackMidiUrl, trackStemUrl } from '../api.js'
import { coverUrl } from '../cover.js'
import { listProjects } from '../studio/storage.js'
import LibraryAudio, { recordings } from './LibraryAudio.jsx'
import {gunzipSync,strFromU8} from 'fflate'
import Icon from './Icons.jsx'

function jobStatus(status,es) {
  const labels={queued:['En cola','Queued'],paused:['Recuperación pendiente','Recovery pending'],submitting:['Enviando','Submitting'],uncertain:['Envío sin confirmar','Submission unconfirmed'],running:['Procesando','Processing'],rendering:['Generando audio','Rendering audio'],planning:['Planificando','Planning'],downloading:['Descargando audio','Downloading audio'],failed:['Falló','Failed'],completed:['Audio ausente','Audio missing']}
  return labels[status]?.[es?0:1] || status || (es?'Audio pendiente':'Audio pending')
}
function downloadName(track) {
  const ext={'audio/mpeg':'mp3','audio/mp3':'mp3','audio/ogg':'ogg','audio/flac':'flac','audio/webm':'webm','audio/mp4':'m4a'}[track._audioMime?.split(';')[0]] || 'wav'
  return (track.title || track.id).replace(/[^\p{L}\p{N} _.-]+/gu,'_').slice(0,100)+'.'+ext
}

export default function Library({ tracks, t, lang, onOpenJobs, onArrangement, onOpenStudio, onSession, onDelete, onRefresh, onResume }) {
  const playing=useRef(null)
  const es=lang==='es'
  const [exampleError,setExampleError]=useState('')
  async function editExample(track){
    setExampleError('')
    try{
      const response=await fetch(track.sessionUrl)
      if(!response.ok)throw new Error()
      const bytes=new Uint8Array(await response.arrayBuffer())
      const arrangement=JSON.parse(strFromU8(bytes[0]===31?gunzipSync(bytes):bytes))
      playing.current?.pause()
      onArrangement({...track,arrangement})
    }catch{setExampleError(es?'No se pudo abrir el arreglo. Vuelve a intentarlo.':'Could not load the arrangement. Try again.')}
  }
  function playAudio(element) {
    if(playing.current && playing.current!==element)playing.current.pause()
    playing.current=element
  }
  const audioTracks=useMemo(()=>tracks.filter(track=>track.audio_url),[tracks])
  const jobs=tracks.filter(track=>!track.audio_url)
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
  const genreList = useMemo(() => [...new Set(audioTracks.map((x) => x.genre).filter(Boolean))], [audioTracks])

  const filtered = useMemo(
    () =>
      audioTracks.filter((x) => {
        const okQ = !q || `${x.title} ${x.prompt}`.toLowerCase().includes(q.toLowerCase())
        const okG = !genre || x.genre === genre
        const bpm = Number(x.bpm)
        const okBpm = !range || (bpm >= Number(range.split('-')[0]) && bpm <= Number(range.split('-')[1]))
        return okQ && okG && okBpm && (category !== 'favorites' || favorites.includes(x.id)) && (category !== 'mix' || x._mix)
      }).sort((a,b)=>order === 'bpm' ? (a.bpm||0)-(b.bpm||0) : String(b.created_at||'').localeCompare(a.created_at||'')),
    [audioTracks, q, genre, range, order, category, favorites],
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
          {audioTracks.length} {es?'PISTAS CON AUDIO':'AUDIO TRACKS'}
          {totalS > 0 && <> // {Math.floor(totalS / 60)} MIN {String(Math.round(totalS % 60)).padStart(2, '0')} SEG</>}
        </span>
      </div>

      <div className="matrix-layout"><aside className="matrix-filters"><h3>Filtros DSP</h3>
      <label>Rango BPM<select value={range} onChange={e=>setRange(e.target.value)}><option value="">Todos</option>{['40-99','100-119','120-129','130-149','150-240'].map(r=><option key={r}>{r}</option>)}</select></label>
      <label>Orden<select value={order} onChange={e=>setOrder(e.target.value)}><option value="date">Fecha</option><option value="bpm">BPM</option></select></label>
      <label>{t('genre')}<select value={genre} onChange={e=>setGenre(e.target.value)}><option value="">{t('allGenres')}</option>{genreList.map(g=><option key={g}>{g}</option>)}</select></label>
      <button onClick={()=>{setQ('');setGenre('');setRange('');setCategory('all');setOrder('date')}}>Reset</button>
      </aside><div className="matrix-records"><div className="archive-types">
        {[['all',es?'Mis pistas':'My tracks',audioTracks.length],['mix','Masters',audioTracks.filter(t=>t._mix).length],['sessions','Sesiones DAW',sessions.length],['favorites','Favoritos',audioTracks.filter(t=>favorites.includes(t.id)).length],['jobs',es?'Trabajos sin audio':'Jobs without audio',jobs.length],['examples',es?'Ejemplos':'Examples',recordings.length]].map(([key,label,count])=><button key={key} aria-pressed={category===key} onClick={()=>setCategory(key)}>{label} <b>{count}</b></button>)}
      </div>{(category==='examples' || (category==='all' && !audioTracks.length)) && <section className="library-examples">
        <h3>{es?'Composiciones del ensamble':'Acoustic ensemble pieces'}</h3>
        {exampleError && <p role="alert">{exampleError}</p>}
        {recordings.map(track=><article key={track.id}><strong>{track.title}</strong><LibraryAudio track={track} onPlay={playAudio} lang={lang}/><div className="song-actions"><button className="btn" onClick={()=>editExample(track)}>{es?'Editar arreglo por pistas':'Edit arrangement by track'}</button><a className="btn" href={track.midiUrl} download>{es?'MIDI multipista':'Multitrack MIDI'}</a></div></article>)}
      </section>}
      {category==='examples' ? null : category==='jobs' ? <section className="library-jobs">
        {!jobs.length && <p>{es?'No hay trabajos sin audio.':'There are no jobs without audio.'}</p>}
        {jobs.map(tr=><article key={tr.id}><h3>{tr.title || tr.prompt || tr.id}</h3>
          <p>{tr.plugin_name || tr.engine} · {jobStatus(tr.status, es)}</p>
          {tr.error && <p>{tr.error}</p>}
          {tr._plugin && <button className="btn" onClick={onOpenJobs}>{es?'Ver trabajo en Plugins / GPU':'View GPU job'}</button>}
          {tr._vocal && tr.provider_id && tr.status!=='failed' && <button className="btn" onClick={()=>onResume(tr)}>{t('resumeSong')}</button>}
          <button className="btn" onClick={()=>remove(tr.id)}>{t('delete')}</button>
        </article>)}
      </section> : category==='sessions' ? <div className="session-records">{sessions.filter(p=>p.name.toLowerCase().includes(q.toLowerCase())).map(p=><button key={p.id} onClick={()=>onSession(p.id)}><Icon name="timeline" size={18}/>{p.name}<span>{new Date(p.updatedAt).toLocaleDateString()}</span></button>)}{!sessions.length && <p>Aún no hay sesiones guardadas.</p>}</div>:<>
      <div className="lib-toolbar">
        <input className="search" placeholder={t('searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />

        <button className="btn" onClick={onRefresh}>{t('refresh')}</button>
      </div>

      {filtered.length === 0 && <div className="empty">{audioTracks.length ? (es?'Ninguna pista coincide con estos filtros.':'No matching tracks.') : (es?'Todavía no hay pistas tuyas con audio guardado en este navegador.':'This browser has no saved audio tracks yet.')}
        {!!jobs.length && <button className="btn" onClick={()=>setCategory('jobs')}>{es?'Ver trabajos sin audio':'View jobs without audio'} ({jobs.length})</button>}</div>}

      <div className="cards-grid">
        {filtered.map((tr) => (
          <article key={tr.id} className="song-card">
            <div className="cover">
              <img src={coverUrl(tr.title || tr.id)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none' }} />
              {tr.genre && <span className="cover-tag">{tr.genre}</span>}
            </div>
            <div className="song-body">
              <h3 className="song-title">{tr.title || `#${tr.id.slice(0, 8)}`}</h3>
              <p className="song-sub">{subLine(tr)}</p>
              <LibraryAudio track={tr} onPlay={playAudio} lang={lang}/>
              <ArrangementActions track={tr} onOpen={track=>{playing.current?.pause();onArrangement(track)}} lang={lang}/>
              <div className="song-actions"><button className="btn" aria-label="Favorito" aria-pressed={favorites.includes(tr.id)} onClick={()=>favorite(tr.id)}>{favorites.includes(tr.id)?'★':'☆'}</button>
                {tr.audio_url && <button className="btn" onClick={() => {playing.current?.pause();onOpenStudio(tr)}}>{tr.arrangement?(es?'Mezclar por canales':'Mix channels'):t('sendStudio')}</button>}
                {tr.audio_url && (
                  <a className="btn iconbtn" href={absUrl(tr.audio_url)} download={downloadName(tr)} aria-label={t('download')} title={t('download')}>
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
