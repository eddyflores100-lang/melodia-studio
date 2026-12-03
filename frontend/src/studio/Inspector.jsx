import React from 'react'
import { clamp, clipDuration, trimAudio } from './model.js'

export default function Inspector({project,assets,track,clip,onEdit,onDeleteTrack,s}) {
  return <aside className="daw-inspector" aria-label={s('inspector')}>
    <div className="daw-panel-title"><span>DSP CHANNEL INSPECTOR</span><i style={{background:track?.color}}/></div>
    {!track?<p>{s('select')}</p>:<>
      <label className="daw-label">{s('rename')}<input value={track.name} maxLength={80} onChange={e=>onEdit(track.id,null,{name:e.target.value})}/></label>
      <div className="daw-inspector-section"><h4>{s('eq')}</h4>{['high','presence','mid','low'].map(band=><label key={band} className="daw-eq-row"><span>{s(band)}</span><input aria-label={`${s(band)} ${track.name}`} type="range" min={-12} max={12} step={.1} value={track.eq[band]} onChange={e=>onEdit(track.id,null,{eq:{...track.eq,[band]:Number(e.target.value)}})}/><output>{track.eq[band]>0?'+':''}{(track.eq[band] || 0).toFixed(1)}</output></label>)}</div>
      <div className="daw-inspector-section"><h4>INSERT FX RACK</h4><button type="button" aria-pressed={!!track.channelComp} onClick={()=>onEdit(track.id,null,{channelComp:!track.channelComp})}>VCA · COMP 4:1</button><p>−18 dB · 30 ms / 200 ms</p></div>
      <div className="daw-inspector-section"><h4>FX SENDS</h4>{['reverb','delay'].map(fx=><label key={fx} className="daw-eq-row"><span>{s(fx)}</span><input aria-label={`${s(fx)} ${track.name}`} type="range" min={0} max={1} step={.01} value={track[fx]} onChange={e=>onEdit(track.id,null,{[fx]:Number(e.target.value)})}/><output>{Math.round(track[fx]*100)}%</output></label>)}</div>
      {clip&&<div className="daw-inspector-section"><h4>CLIP / {clip.notes?'MIDI':'AUDIO'}</h4><label className="daw-label">{s('start')}<input type="number" min={0} max={600-clipDuration(clip,project.bpm)} step={.01} value={Number(clip.start.toFixed(3))} onChange={e=>onEdit(track.id,clip.id,{start:clamp(e.target.value,0,600-clipDuration(clip,project.bpm))})}/></label>
        {!clip.notes&&<><label className="daw-label">{s('duration')}<input type="number" min={.02} max={assets[clip.assetId]?.duration-clip.offset} step={.01} value={Number(clip.duration.toFixed(3))} onChange={e=>onEdit(track.id,clip.id,trimAudio(clip,'right',Number(e.target.value)-clip.duration,assets[clip.assetId].duration))}/></label>{['fadeIn','fadeOut'].map(fade=><label key={fade} className="daw-label">{s(fade)}<input type="number" min={0} max={clip.duration/2} step={.01} value={clip[fade] || 0} onChange={e=>onEdit(track.id,clip.id,{[fade]:clamp(e.target.value,0,clip.duration/2)})}/></label>)}<p className="daw-source-meta">{assets[clip.assetId]?.name}<br/>{assets[clip.assetId]?.sampleRate/1000} kHz · {assets[clip.assetId]?.channels.length} CH<br/>OFFSET {clip.offset.toFixed(3)} s</p></>}
      </div>}
      <button type="button" className="daw-delete-track" onClick={()=>onDeleteTrack(track.id)}>{s('deleteTrack')}</button>
    </>}
  </aside>
}
