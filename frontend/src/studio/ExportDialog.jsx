import React, { useEffect, useRef, useState } from 'react'
import { projectDuration, formatTime } from './model.js'

export default function ExportDialog({open,project,track,busy,onClose,onRender,error,s}) {
  const dialog=useRef(null)
  const [settings,setSettings]=useState({sampleRate:48000,bits:24,normalize:true,tail:1.5,scope:'mix'})
  useEffect(()=>{if(open&&!dialog.current.open)dialog.current.showModal();else if(!open&&dialog.current.open)dialog.current.close()},[open])
  const set=(key,value)=>setSettings(v=>({...v,[key]:value}))
  return <dialog ref={dialog} className="daw-export-dialog" aria-labelledby="export-title" onCancel={e=>{if(busy)e.preventDefault();else onClose()}} onClose={onClose}>
    <header><span>MASTER / OFFLINE RENDER</span><h2 id="export-title">{s('export')}</h2><p>{s('exportHint')}</p></header>
    <div className="daw-export-summary"><b>{project.name}</b><span>{formatTime(projectDuration(project)+settings.tail)} · WAV PCM</span></div>
    <form onSubmit={e=>{e.preventDefault();onRender(settings)}}><fieldset disabled={busy}>
      <label className="daw-label">{s('source')}<select value={settings.scope} onChange={e=>set('scope',e.target.value)}><option value="mix">{s('mix')}</option><option value="track" disabled={!track}>{s('selectedTrack')}{track?` · ${track.name}`:''}</option></select></label>
      <div className="daw-export-grid"><label className="daw-label">{s('sampleRate')}<select value={settings.sampleRate} onChange={e=>set('sampleRate',Number(e.target.value))}><option value={44100}>44.1 kHz</option><option value={48000}>48 kHz</option></select></label><label className="daw-label">{s('bits')}<select value={settings.bits} onChange={e=>set('bits',Number(e.target.value))}><option value={16}>16-bit PCM</option><option value={24}>24-bit PCM</option></select></label></div>
      <label className="daw-label">{s('effectTail')}<input type="number" min={0} max={5} step={.1} value={settings.tail} onChange={e=>set('tail',Number(e.target.value))}/></label>
      <label className="daw-check"><input type="checkbox" checked={settings.normalize} onChange={e=>set('normalize',e.target.checked)}/>{s('normalize')}</label>
      {error&&<p role="alert" className="daw-error">{error}</p>}
      <div className="daw-dialog-actions"><button type="button" onClick={onClose}>{s('close')}</button><button type="submit" className="daw-primary">{busy?s('rendering'):s('downloadWav')}</button></div>
    </fieldset></form>
    {busy&&<div className="daw-rendering" role="status"><progress aria-label={s('rendering')}/>{s('rendering')}</div>}
  </dialog>
}
