import React from 'react'
import { gainToDb } from './model.js'

export function Level({ value=0, compact=false }) {
  const db=gainToDb(value),height=Math.max(0,Math.min(100,(db+60)/60*100))
  return <div className={'daw-level'+(compact?' compact':'')} aria-label={Number.isFinite(db)?`${db.toFixed(1)} dBFS`:'−∞ dBFS'}><div style={{height:`${height}%`}} /><i className={db>=0?'clipped':''}/></div>
}
export const dbLabel = value => value<=-60?'−∞':`${value>0?'+':''}${value.toFixed(1)}`

export default function Mixer({ project, selected, meters, onSelect, onEdit, onMaster, s, large=false, outputs=2, onDetect, onSpread }) {
  return <section className={'daw-mixer'+(large?' expanded':'')} aria-label={s('mixer')}>
    <div className="daw-panel-title"><span>SUMMING CONSOLE</span><b>{project.tracks.length} {s('tracks')}</b>{large && <div><button type="button" onClick={onSpread}>Distribuir en escena</button><button type="button" onClick={onDetect}>Detectar salidas de audio</button></div>}</div>
    {large && <p className="daw-monitor-info">{project.tracks.length} canales de instrumento independientes · {outputs} salidas de audio disponibles. {outputs<=2?'Escucha estéreo con panorama y sala por pista. Exporta stems o WAV multicanal para conservar cada instrumento por separado.':'Las salidas OUT envían cada pista a un canal físico de la interfaz.'}</p>}
    <div className="daw-channel-scroll">
      {project.tracks.map((track,index)=><div key={track.id} className={'daw-channel'+(selected.trackId===track.id?' selected':'')} style={{'--track-color':track.color}}>
        <button type="button" className="daw-channel-name" onClick={()=>onSelect(track.id,track.clips[0]?.id)}><small>CH {String(index+1).padStart(2,'0')}</small><b>{track.name}</b></button>
        <label className="daw-pan"><span>PAN <b>{track.pan===0?'C':`${track.pan<0?'L':'R'} ${Math.round(Math.abs(track.pan)*100)}`}</b></span><input aria-label={`${s('pan')} ${track.name}`} type="range" min={-1} max={1} step={.01} value={track.pan} onChange={e=>onEdit(track.id,null,{pan:Number(e.target.value)})}/></label>
        <div className="daw-channel-buttons"><button type="button" aria-label={`${s('mute')} ${track.name}`} className={track.muted?'muted':''} aria-pressed={track.muted} onClick={()=>onEdit(track.id,null,{muted:!track.muted})}>M</button><button type="button" aria-label={`${s('solo')} ${track.name}`} className={track.solo?'solo':''} aria-pressed={track.solo} onClick={()=>onEdit(track.id,null,{solo:!track.solo})}>S</button><button type="button" className="daw-eq-shortcut" onClick={()=>onSelect(track.id,track.clips[0]?.id)}>EQ</button></div>
        {large && <div className="strip-rack">
          <label>Distancia<input aria-label={'Distancia '+track.name} type="range" min="0" max="1" step=".01" value={track.depth||0} onChange={e=>onEdit(track.id,null,{depth:Number(e.target.value)})}/><output>{Math.round((track.depth||0)*100)}%</output></label>
          {['high','mid','low'].map((band,i)=><label key={band}>{['HF','MF','LF'][i]}<input aria-label={band+' EQ '+track.name} type="range" min="-12" max="12" step=".1" value={track.eq[band]} onChange={e=>onEdit(track.id,null,{eq:{...track.eq,[band]:Number(e.target.value)}})}/><output>{track.eq[band].toFixed(1)}</output></label>)}
          {['reverb','delay'].map((fx,i)=><label key={fx}>{['REV','DLY'][i]}<input aria-label={fx+' '+track.name} type="range" min="0" max="1" step=".01" value={track[fx]} onChange={e=>onEdit(track.id,null,{[fx]:Number(e.target.value)})}/><output>{Math.round(track[fx]*100)}%</output></label>)}
        </div>}
        <div className="daw-fader-wrap"><div className="daw-db-scale"><span>+6</span><span>0</span><span>−12</span><span>−24</span><span>−∞</span></div><input className="daw-fader" aria-label={`${s('level')} ${track.name}`} type="range" min={-60} max={6} step={.1} value={track.gainDb} onChange={e=>onEdit(track.id,null,{gainDb:Number(e.target.value)})}/><Level value={meters.tracks[track.id]}/></div>
        <output>{dbLabel(track.gainDb)} <small>dB</small></output><label className="daw-routing">Salida
          <select aria-label={'Salida '+track.name} value={track.output||0} onChange={e=>onEdit(track.id,null,{output:e.target.value==='auto'?'auto':Number(e.target.value)})}>
            <option value={0}>Monitor estéreo</option>
            <option value="auto">{outputs>2 && outputs>=project.tracks.length?'Auto → OUT '+(index+1):'Auto → monitor estéreo'}</option>
            {Array.from({length:outputs},(_,n)=><option key={n} value={n+1}>OUT {n+1}</option>)}
            {track.output>outputs && <option value={track.output}>OUT {track.output} → estéreo</option>}
          </select></label>
      </div>)}
      <div className="daw-channel master">
        <div className="daw-channel-name"><small>STEREO OUT</small><b>{s('master')}</b></div>
        <button type="button" className={'daw-master-comp'+(project.master.compressor?' active':'')} aria-pressed={project.master.compressor} onClick={()=>onMaster({compressor:!project.master.compressor})}>COMP</button>
        <div className="daw-fader-wrap"><div className="daw-db-scale"><span>+6</span><span>0</span><span>−12</span><span>−24</span><span>−∞</span></div><input className="daw-fader" aria-label={`${s('level')} master`} type="range" min={-60} max={6} step={.1} value={project.master.gainDb} onChange={e=>onMaster({gainDb:Number(e.target.value)})}/><Level value={meters.master[0]}/><Level value={meters.master[1]}/></div>
        <output>{dbLabel(project.master.gainDb)} <small>dB</small></output><span className="daw-routing">{s('peak')} {Math.max(...meters.master)>0?`${gainToDb(Math.max(...meters.master)).toFixed(1)} dBFS`:'−∞'}</span>
      </div>
    </div>
  </section>
}
