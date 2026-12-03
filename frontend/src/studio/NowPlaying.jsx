import React from 'react'
import { formatTime, gainToDb, projectDuration } from './model.js'
import { Waveform } from './Timeline.jsx'

function Needle({ side, peak }) {
  const db = gainToDb(peak)
  const angle = -56 + 110 * Math.max(0, Math.min(1, (db + 50) / 53))
  return <div className="analog-meter"><header><b>VU-{side}</b><output>{Number.isFinite(db) ? db.toFixed(1) : '−∞'} dBFS</output></header>
    <svg viewBox="0 0 100 60" aria-hidden="true">
      <path d="M10,50 A45,45 0 0,1 90,50" fill="none" stroke="#555258" strokeDasharray="2 3" strokeWidth="4"/>
      <path d="M70,18 A45,45 0 0,1 90,50" fill="none" stroke="#f59e0b" strokeWidth="4"/>
      <line x1="50" y1="55" x2="50" y2="16" transform={`rotate(${angle} 50 55)`} stroke="#ffc174" strokeLinecap="round" strokeWidth="1.8"/>
      <circle cx="50" cy="55" r="4" fill="#ffb95f"/>
    </svg>
  </div>
}
export default function NowPlaying({project,assets,meters,position,onSeek,children}) {
  const clip = project.tracks.flatMap(track=>track.clips).find(c=>assets[c.assetId] && c.start <= position && c.start+c.duration > position)
  const duration = projectDuration(project)
  return <section className="now-deck">
    <div className="reel-cover"><img src={import.meta.env.BASE_URL+'covers/now-playing-stitch.webp'} alt=""/><span>CH. A/B REEL</span></div>
    <div className="now-signal"><small>NOW PLAYING // DSP BUS</small><h2>{clip?.name || project.name}</h2>
      <div className="now-scope">{clip && <Waveform asset={assets[clip.assetId]} clip={clip}/>}</div>
      <input aria-label="Posición de reproducción" type="range" min="0" max={duration || 1} step=".01" value={Math.min(position,duration)} onChange={e=>onSeek(Number(e.target.value))} disabled={!duration}/>
      <div className="meter-caption"><output>{formatTime(position)}</output><span>{formatTime(duration)} · {project.bpm} BPM</span></div>
    </div>
    <div className="master-bus"><small>MASTER BUS PROCESSOR</small><div className="analog-pair"><Needle side="L" peak={meters.master[0]}/><Needle side="R" peak={meters.master[1]}/></div>{children}</div>
  </section>
}
