import React, { useEffect, useRef, useState } from 'react'

function fmt(t) {
  if (!Number.isFinite(t)) return '0:00'
  const m = Math.floor(t / 60)
  return `${m}:${String(Math.floor(t % 60)).padStart(2, '0')}`
}

export default function PlayerBar({ track, t, onClose }) {
  const audioRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [cur, setCur] = useState(0)
  const [dur, setDur] = useState(0)

  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    el.load()
    el.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
  }, [track.id])

  function toggle() {
    const el = audioRef.current
    if (!el) return
    if (el.paused) { el.play(); setPlaying(true) } else { el.pause(); setPlaying(false) }
  }

  return (
    <div className="playerbar">
      <audio
        ref={audioRef}
        src={track.audio_url}
        onTimeUpdate={(e) => setCur(e.target.currentTime)}
        onLoadedMetadata={(e) => setDur(e.target.duration)}
        onEnded={() => setPlaying(false)}
      />
      <button className="playbtn" onClick={toggle} aria-label={playing ? t('pause') : t('play')}>
        {playing ? '⏸' : '▶'}
      </button>
      <div className="pb-main">
        <div className="pb-titles">
          <b className="pb-title">{track.title || track.id.slice(0, 8)}</b>
          <span className="pb-sub">{track.genre} {track.bpm ? `· ${track.bpm} BPM` : ''}</span>
        </div>
        <div className="pb-seek">
          <span>{fmt(cur)}</span>
          <input
            type="range" min={0} max={dur || 0} step={0.1} value={cur}
            onChange={(e) => {
              const el = audioRef.current
              if (el) { el.currentTime = Number(e.target.value); setCur(Number(e.target.value)) }
            }}
          />
          <span>{fmt(dur)}</span>
        </div>
      </div>
      <div className="pb-actions">
        {track.audio_url && <a className="btn ghost small" href={track.audio_url} download>⬇</a>}
        <button className="btn ghost small" onClick={onClose}>✕</button>
      </div>
    </div>
  )
}
