import React, { useMemo, useState } from 'react'
import { deleteTrack, trackMidiUrl, trackStemUrl } from '../api.js'

export default function Library({ tracks, t, lang, onPlay, onDelete, onRefresh }) {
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

  async function remove(id) {
    if (!window.confirm(t('confirmDelete'))) return
    try {
      await deleteTrack(id)
      onDelete()
    } catch { /* ignore */ }
  }

  function fmtDur(s) {
    if (!s) return ''
    const m = Math.floor(s / 60)
    return `${m}:${String(Math.round(s % 60)).padStart(2, '0')}`
  }

  return (
    <section className="panel library">
      <div className="lib-toolbar">
        <input className="search" placeholder={t('searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={genre} onChange={(e) => setGenre(e.target.value)}>
          <option value="">{t('allGenres')}</option>
          {genreList.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <button className="btn ghost" onClick={onRefresh}>↻ {t('refresh')}</button>
      </div>

      {filtered.length === 0 && <div className="empty">{t('libraryEmpty')}</div>}

      <div className="cards">
        {filtered.map((tr) => (
          <article key={tr.id} className="card">
            <button
              className={'playbtn' + (tr.audio_url ? '' : ' disabled')}
              onClick={() => onPlay(tr)}
              disabled={!tr.audio_url}
              aria-label={t('play')}
            >
              ▶
            </button>
            <div className="card-body">
              <h3>{tr.title || `#${tr.id.slice(0, 8)}`}</h3>
              <p className="card-prompt">{tr.prompt}</p>
              <div className="badges">
                {tr.genre && <span className="badge">{tr.genre}</span>}
                {tr.bpm > 0 && <span className="badge">{tr.bpm} BPM</span>}
                {tr.key && <span className="badge">{tr.key}</span>}
                {tr.duration_s > 0 && <span className="badge">{fmtDur(tr.duration_s)}</span>}
                <span className="badge dim">{tr.engine}</span>
                {tr.reference_used && <span className="badge accent">{t('mastered')}</span>}
              </div>
              <div className="card-actions">
                {tr.audio_url && (
                  <a className="btn ghost small" href={tr.audio_url} download>
                    ⬇ {t('download')}
                  </a>
                )}
                {tr.midi_url && (
                  <a className="btn ghost small" href={trackMidiUrl(tr.id)} download>
                    ♪ {t('midi')}
                  </a>
                )}
                {Object.keys(tr.stem_urls || {}).map((s) => (
                  <a key={s} className="btn ghost small" href={trackStemUrl(tr.id, s)} download>
                    ⬇ {s}
                  </a>
                ))}
                <button className="btn danger small" onClick={() => remove(tr.id)}>🗑 {t('delete')}</button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
