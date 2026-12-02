import React, { useEffect, useMemo, useRef, useState } from 'react'
import { absUrl } from '../api.js'
import { coverUrl } from '../cover.js'
import Icon from './Icons.jsx'

function fmt(t) {
  if (!Number.isFinite(t)) return '0:00'
  const m = Math.floor(t / 60)
  return `${m}:${String(Math.floor(t % 60)).padStart(2, '0')}`
}

function fmtMs(t) {
  if (!Number.isFinite(t)) return '00:00.000'
  const m = Math.floor(t / 60)
  const s = Math.floor(t % 60)
  const ms = Math.floor((t % 1) * 1000)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`
}

export default function PlayerBar({ track, t, onClose }) {
  const audioRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [cur, setCur] = useState(0)
  const [dur, setDur] = useState(0)

  // Waveform determinista por pista (semilla = título), como el diseño Stitch.
  const bars = useMemo(() => {
    let h = 0
    for (const ch of String(track.title || track.id)) h = (h * 31 + ch.codePointAt(0)) >>> 0
    const arr = []
    for (let i = 0; i < 56; i++) {
      h = (h * 1103515245 + 12345) >>> 0
      arr.push(22 + ((h >>> 16) % 78))
    }
    return arr
  }, [track.title, track.id])
  const playedCount = dur > 0 ? Math.floor((cur / dur) * bars.length) : 0

  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    el.load()
    el.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
  }, [track.id])

  function toggle() {
    const el = audioRef.current
    if (!el) return
    if (el.paused) { el.play().catch(() => setPlaying(false)) } else { el.pause() }
  }

  return (
    <div className="playerbar">
      <audio
        ref={audioRef}
        crossOrigin="use-credentials"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setPlaying(false)}
        src={absUrl(track.audio_url)}
        onTimeUpdate={(e) => setCur(e.target.currentTime)}
        onLoadedMetadata={(e) => setDur(e.target.duration)}
        onEnded={() => setPlaying(false)}
      />
      <div className="pb-thumb">
        <img src={coverUrl(track.title || track.id)} alt="" onError={(e) => { e.currentTarget.style.display = 'none' }} />
      </div>
      <button className="pb-play" onClick={toggle} aria-label={playing ? t('pause') : t('play')}>
        <Icon name={playing ? 'pause' : 'play'} size={15} />
      </button>
      <div className="pb-main">
        <div className="pb-titles">
          <b className="pb-title">{track.title || track.id.slice(0, 8)}</b>
          <span className="pb-sub">{track.genre} {track.bpm ? `· ${track.bpm} BPM` : ''}</span>
        </div>
        <div className="pb-seek">
          <span className="tc">{fmtMs(cur)}</span>
          <div className="wave-wrap">
            <div className="wave">
              {bars.map((h, i) => (
                <i key={i} className={i < playedCount ? 'on' : ''} style={{ height: `${h}%` }} />
              ))}
            </div>
            <input
              aria-label={t('play')} type="range" className="wave-seek" min={0} max={dur || 0} step={0.1} value={cur}
              onChange={(e) => {
                const el = audioRef.current
                if (el) { el.currentTime = Number(e.target.value); setCur(Number(e.target.value)) }
              }}
            />
          </div>
          <span className="tc">{fmtMs(dur)}</span>
        </div>
      </div>
      <div className="pb-actions">
        {track.audio_url && (
          <a className="btn iconbtn" href={absUrl(track.audio_url)} download aria-label={t('download')}>
            <Icon name="download" size={16} />
          </a>
        )}
        <button className="btn iconbtn" onClick={onClose} aria-label={t('closePlayer')}>
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  )
}
