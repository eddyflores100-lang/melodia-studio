import {instruments} from '../acoustic/instruments.js'
import React, { memo, useMemo, useRef } from 'react'
import { audioPeaks, clamp, clipDuration, projectDuration, snapTime, trimAudio } from './model.js'

export const Waveform = memo(function Waveform({ asset, clip }) {
  const path = useMemo(() => audioPeaks(asset,clip.offset,clip.duration,200).map(([low,high],i)=>`M${i*2},${32-high*29}V${32-low*29}`).join(' '),[asset,clip.offset,clip.duration])
  return <svg className="daw-waveform" viewBox="0 0 400 64" preserveAspectRatio="none" aria-hidden="true"><path d={path} /></svg>
})

export default function Timeline({ project, assets, selected, position, zoom, onSelect, onSeek, onEdit, onCheckpoint, s }) {
  const gesture=useRef(null)
  const pixels=zoom*project.bpm/60,bar=60/project.bpm*(project.meter||4)
  const duration=Math.max(bar*8,projectDuration(project)+bar*2),width=Math.max(680,duration*pixels)
  const rulers=Array.from({length:Math.ceil(duration/bar)},(_,i)=>i)
  function begin(event,track,clip,edge='move'){
    if(event.button!==0)return
    event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId)
    onSelect(track.id,clip.id);onCheckpoint()
    gesture.current={x:event.clientX,trackId:track.id,clip,edge}
  }
  function drag(event){
    const current=gesture.current;if(!current)return
    const delta=(event.clientX-current.x)/pixels,clip=current.clip
    let patch
    if(current.edge==='move')patch={start:clamp(snapTime(clip.start+delta,project),0,600-clipDuration(clip,project.bpm))}
    else{const adjusted=project.snap?snapTime(clip.start+delta,project)-clip.start:delta;patch=trimAudio(clip,current.edge,adjusted,assets[clip.assetId].duration)}
    onEdit(current.trackId,clip.id,patch,false)
  }
  return <div className="daw-arrangement" aria-label={s('arrange')}>
    <div className="daw-timeline-scroll">
      <div className="daw-timeline-grid" style={{gridTemplateColumns:`174px ${width}px`}}>
        <div className="daw-lane-heading">{s('tracks')} <span>{project.tracks.length.toString().padStart(2,'0')}</span></div>
        <div className="daw-ruler" style={{width}} onPointerDown={event=>onSeek(clamp((event.clientX-event.currentTarget.getBoundingClientRect().left)/pixels,0,600))} role="slider" tabIndex={0} aria-label={s('start')} aria-valuemin={0} aria-valuemax={600} aria-valuenow={Math.round(position)} onKeyDown={e=>{if(e.key==='ArrowRight')onSeek(position+60/project.bpm);if(e.key==='ArrowLeft')onSeek(Math.max(0,position-60/project.bpm))}}>
          {rulers.map(i=><span key={i} style={{left:i*bar*pixels}}>{String(i+1).padStart(2,'0')}</span>)}
          {project.loop.enabled&&<div className="daw-loop-area" style={{left:project.loop.start*pixels,width:(project.loop.end-project.loop.start)*pixels}} />}
          <i className="daw-playhead-head" style={{left:position*pixels}} />
        </div>
        {project.tracks.map((track,index)=><React.Fragment key={track.id}>
          <div className={'daw-lane-header'+(selected.trackId===track.id?' selected':'')} style={{'--track-color':track.color}} onClick={()=>onSelect(track.id,track.clips[0]?.id)}>
            <span className="daw-track-index">{String(index+1).padStart(2,'0')}</span>
            <div className="daw-track-label"><b>{track.name}</b><small>{track.type==='midi'?(instruments[track.instrument]?.[s('guitar')==='Guitar'?1:0]||'MIDI'):'AUDIO / STEREO'}</small></div>
            <div className="daw-track-switches"><button type="button" aria-label={`${s('mute')} ${track.name}`} aria-pressed={track.muted} className={track.muted?'muted':''} onClick={e=>{e.stopPropagation();onEdit(track.id,null,{muted:!track.muted})}}>M</button><button type="button" aria-label={`${s('solo')} ${track.name}`} aria-pressed={track.solo} className={track.solo?'solo':''} onClick={e=>{e.stopPropagation();onEdit(track.id,null,{solo:!track.solo})}}>S</button></div>
          </div>
          <div className={'daw-lane'+(track.muted?' muted-lane':'')} style={{width,backgroundSize:`${bar*pixels}px 100%,${bar*pixels/(project.meter||4)}px 100%`}} onPointerDown={event=>{onSelect(track.id,null);onSeek(clamp((event.clientX-event.currentTarget.getBoundingClientRect().left)/pixels,0,600))}}>
            {!track.clips.length&&<span className="daw-lane-empty">{s('noClips')}</span>}
            {track.clips.map(clip=><div key={clip.id} className={'daw-clip'+(selected.clipId===clip.id?' selected':'')} style={{left:clip.start*pixels,width:Math.max(8,clipDuration(clip,project.bpm)*pixels),'--track-color':track.color}} onPointerDown={event=>begin(event,track,clip)} onPointerMove={drag} onPointerUp={()=>{gesture.current=null}} onPointerCancel={()=>{gesture.current=null}} role="button" tabIndex={0} aria-label={`${clip.name} · ${clip.start.toFixed(2)} s`} onKeyDown={e=>{if(e.key==='Enter')onSelect(track.id,clip.id)}}>
              <b>{clip.name}</b>
              {clip.notes?<svg className="daw-note-preview" viewBox={`0 0 ${clip.beats} 128`} preserveAspectRatio="none" aria-hidden="true">{clip.notes.map(n=><rect key={n.id} x={n.beat} y={127-n.pitch} width={n.length} height={3}/>)}</svg>:assets[clip.assetId]&&<Waveform asset={assets[clip.assetId]} clip={clip}/>}
              {!clip.notes&&<><div className="daw-clip-trim left" onPointerDown={e=>begin(e,track,clip,'left')} /><div className="daw-clip-trim right" onPointerDown={e=>begin(e,track,clip,'right')} />{clip.fadeIn>0&&<i className="daw-fade in" style={{width:clip.fadeIn*pixels}}/>}{clip.fadeOut>0&&<i className="daw-fade out" style={{width:clip.fadeOut*pixels}}/>}</>}
            </div>)}
            <i className="daw-playhead" style={{left:position*pixels}} />
          </div>
        </React.Fragment>)}
      </div>
    </div>
    <p className="daw-timeline-hint">{s('startHint')}</p>
  </div>
}
