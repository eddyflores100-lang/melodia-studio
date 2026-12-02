import React, { useMemo, useState } from 'react'
import { absUrl, deleteTrack, trackMidiUrl, trackStemUrl } from '../api.js'
import { coverUrl } from '../cover.js'
import Icon from './Icons.jsx'

export default function Library({ tracks, t, lang, onPlay, onOpenStudio, onDelete, onRefresh, onResume }) {
  const [q, setQ] = useState('')
  const [genre, setGenre] = useState('')

  const genreList = useMemo(() => [...new Set(tracks.map((x) => x.genre).filter(Boolean))], [tracks])

  const filtered = useMemo(
    () =>
      tracks.filter((x) => {
        const okQ = !q || `${x.title} ${x.prompt}`.toLowerCase().includes(q.toLowerCase())
        const okG = !genre || x.genre === genre
        return okQ && okG
      }),
    [tracks, q, genre],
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
        <h2>{t('library')}</h2>
        <span className="sub">
          {filtered.length} / {tracks.length} TRACKS
          {totalS > 0 && <> // {Math.floor(totalS / 60)} MIN {String(Math.round(totalS % 60)).padStart(2, '0')} SEG</>}
        </span>
      </div>

      <div className="lib-toolbar">
        <input className="search" placeholder={t('searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={genre} onChange={(e) => setGenre(e.target.value)}>
          <option value="">{t('allGenres')}</option>
          {genreList.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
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
              <div className="song-actions">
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
                {tr._local && <span className="badge">{t('localBadge')}</span>}
                <span style={{ flex: 1 }} />
                <button className="btn iconbtn danger" onClick={() => remove(tr.id)} aria-label={t('delete')} title={t('delete')}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
