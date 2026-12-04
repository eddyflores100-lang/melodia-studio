import React, { useEffect, useRef, useState } from 'react'
import { clamp, noteName, uid } from './model.js'
import Harmony from './Harmony.jsx'
import { download, encodeMidi } from './formats.js'

export default function PianoRoll({project,track,clip,onEdit,onCheckpoint,onPreview,s}) {
  const [octave,setOctave]=useState(4),[selectedId,setSelectedId]=useState(null),[draft,setDraft]=useState({pitch:60,beat:0,length:.5,velocity:.8})
  const gesture=useRef(null)
  useEffect(()=>setSelectedId(null),[clip?.id])
  if(!track || track.type!=='midi' || !clip)return <div className="daw-empty-panel">{s('noMidi')}</div>
  const selected=clip.notes.find(n=>n.id===selectedId),note=selected || draft,bottom=(octave+1)*12,top=bottom+23,width=Math.max(640,clip.beats*52),height=288
  const update=(notes,history=true)=>onEdit(track.id,clip.id,{notes},history)
  const change=(key,value)=>selected?update(clip.notes.map(n=>n.id===selected.id?{...n,[key]:value}:n)):setDraft(d=>({...d,[key]:value}))
  const remove=()=>{if(selected){update(clip.notes.filter(n=>n.id!==selected.id));setSelectedId(null)}}
  function add(pitch,beat,template=draft){const item={...template,id:uid(),pitch:clamp(pitch,0,127),beat:clamp(beat,0,clip.beats-.0625),length:Math.min(template.length,clip.beats-beat)};update([...clip.notes,item]);setSelectedId(item.id);onPreview(track.id,pitch)}
  function point(event){const box=event.currentTarget.getBoundingClientRect();return {beat:Math.floor(clamp((event.clientX-box.left)/box.width,0,.9999)*clip.beats*4)/4,pitch:top-Math.floor(clamp((event.clientY-box.top)/box.height,0,.9999)*24)}}
  function begin(event,item,edge){event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId);setSelectedId(item.id);onCheckpoint();gesture.current={x:event.clientX,y:event.clientY,item,edge};onPreview(track.id,item.pitch)}
  function drag(event){const g=gesture.current;if(!g)return;const dx=Math.round((event.clientX-g.x)/(width/clip.beats)*4)/4,dy=Math.round((event.clientY-g.y)/(height/24));update(clip.notes.map(n=>n.id!==g.item.id?n:g.edge?{...n,length:clamp(g.item.length+dx,.0625,clip.beats-g.item.beat)}:{...n,beat:clamp(g.item.beat+dx,0,clip.beats-g.item.length),pitch:Math.round(clamp(g.item.pitch-dy,0,127))}),false)}
  return <section className="daw-piano" aria-label={s('piano')}>
    <div className="daw-panel-title"><span>{track.name} / MIDI EDITOR</span><div className="daw-inline"><label>{s('octave')} <input type="number" min={0} max={7} value={octave} onChange={e=>setOctave(clamp(e.target.value,0,7))}/></label><label>{s('instrument')} <select value={track.instrument} onChange={e=>onEdit(track.id,null,{instrument:e.target.value})}><option value="piano">Piano</option><option value="guitar">{s('guitar')}</option><option value="bass">{s('upright')}</option><option value="flute">{s('flute')}</option><option value="percussion">Percusión</option><option value="triangle">Triangle</option><option value="sine">Sine</option><option value="sawtooth">Saw</option><option value="square">Square</option></select></label></div></div>
    <div className="daw-piano-actions"><button type="button" onClick={()=>update(clip.notes.map(n=>({...n,beat:Math.round(n.beat*4)/4,length:Math.max(.25,Math.round(n.length*4)/4)})))}>{s('quantize')}</button><button type="button" onClick={()=>update(clip.notes.map(n=>({...n,pitch:clamp(n.pitch-12,0,127)})))}>{s('transposeDown')}</button><button type="button" onClick={()=>update(clip.notes.map(n=>({...n,pitch:clamp(n.pitch+12,0,127)})))}>{s('transposeUp')}</button><button type="button" onClick={()=>download(encodeMidi(project,track),`${track.name}.mid`,'audio/midi')}>{s('midiDownload')}</button></div>
    <div className="daw-piano-scroll"><div className="daw-piano-keyboard">{Array.from({length:24},(_,i)=>top-i).map(pitch=><button key={pitch} type="button" className={[1,3,6,8,10].includes(pitch%12)?'black-key':''} onPointerDown={()=>onPreview(track.id,pitch)}>{noteName(pitch)}</button>)}</div><svg width={width} height={height} viewBox={`0 0 ${clip.beats} 24`} preserveAspectRatio="none" onPointerDown={event=>{const p=point(event);add(p.pitch,p.beat)}} aria-label={s('emptyNotes')}>
      <defs><pattern id="piano-grid" width={.25} height={1} patternUnits="userSpaceOnUse"><path d="M.25 0H0V1" fill="none" stroke="#35343b" strokeWidth={.018}/></pattern></defs><rect width={clip.beats} height={24} fill="url(#piano-grid)" />
      {Array.from({length:Math.ceil(clip.beats/(project.meter||4))},(_,i)=><line key={i} x1={i*(project.meter||4)} x2={i*(project.meter||4)} y1={0} y2={24} stroke="#77717d" strokeWidth={.025}/>)}
      {clip.notes.filter(n=>n.pitch>=bottom&&n.pitch<=top).map(n=><g key={n.id} className={'daw-midi-note'+(n.id===selectedId?' selected':'')} onPointerDown={e=>begin(e,n,false)} onPointerMove={drag} onPointerUp={()=>{gesture.current=null}} onPointerCancel={()=>{gesture.current=null}} onContextMenu={e=>{e.preventDefault();update(clip.notes.filter(item=>item.id!==n.id))}} role="button" tabIndex={0} aria-label={`${noteName(n.pitch)}, ${n.beat} / ${n.length}`} onKeyDown={e=>{setSelectedId(n.id);if(e.key==='Delete')update(clip.notes.filter(item=>item.id!==n.id))}}>
        <rect x={n.beat} y={top-n.pitch+.08} width={n.length} height={.84} opacity={.4+n.velocity*.6}/><rect className="note-resize" x={n.beat+n.length-.06} y={top-n.pitch} width={.06} height={1} onPointerDown={e=>begin(e,n,true)}/>
      </g>)}
    </svg></div>
    {!clip.notes.length&&<p className="daw-timeline-hint">{s('emptyNotes')}</p>}
    <div className="velocity-lane"><header>NOTE VELOCITY (0–127) <output>{clip.notes.length} MIDI</output></header><div>{clip.notes.map(n=><button key={n.id} title={noteName(n.pitch)+' · '+Math.round(n.velocity*127)} aria-label={noteName(n.pitch)+' · '+Math.round(n.velocity*127)} className={selectedId===n.id?'selected':''} style={{left:(n.beat/clip.beats*100)+'%',height:Math.max(10,n.velocity*95)+'%'}} onClick={()=>setSelectedId(n.id)}/>)}</div></div>
    <Harmony meter={project.meter} clip={clip} onInsert={patch=>onEdit(track.id,clip.id,patch)}/>
    <div className="daw-note-controls">
      <label>{s('pitch')}<input aria-label={s('pitch')} type="number" min={0} max={127} value={note.pitch} onChange={e=>change('pitch',Math.round(clamp(e.target.value,0,127)))}/><small>{noteName(note.pitch)}</small></label>
      <label>{s('beat')}<input type="number" min={0} max={clip.beats-.0625} step={.25} value={note.beat} onChange={e=>change('beat',clamp(e.target.value,0,clip.beats-.0625))}/></label>
      <label>{s('length')}<input type="number" min={.0625} max={clip.beats-note.beat} step={.25} value={note.length} onChange={e=>change('length',clamp(e.target.value,.0625,clip.beats-note.beat))}/></label>
      <label>{s('velocity')}<input type="range" min={.01} max={1} step={.01} value={note.velocity} onChange={e=>change('velocity',Number(e.target.value))}/><small>{Math.round(note.velocity*127)}</small></label>
      <button type="button" onClick={()=>selected?add(selected.pitch,Math.min(clip.beats-selected.length,selected.beat+selected.length),selected):add(draft.pitch,draft.beat)}>{selected?'+ '+s('notes'):s('addNote')}</button><button type="button" disabled={!selected} onClick={remove}>{s('deleteNote')}</button><label>{s('patternLength')}<input type="number" min={4} max={128} step={4} value={clip.beats} onChange={e=>onEdit(track.id,clip.id,{beats:clamp(e.target.value,4,128)})}/></label>
    </div>
  </section>
}
