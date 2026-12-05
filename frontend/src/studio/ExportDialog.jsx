import React, { useEffect, useRef, useState } from 'react'
import { recordedTracks } from './stemExport.js'
import { projectDuration, formatTime } from './model.js'

export default function ExportDialog({progress,open,project,track,busy,onClose,onRender,error,s}) {
  const dialog = useRef(null)
  const [settings,setSettings] = useState({sampleRate:48000,bits:24,normalize:true,tail:1.5,scope:'mix'})
  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal()
    if (!open && dialog.current.open) dialog.current.close()
  }, [open])
  const set = (key,value) => setSettings(previous=>({...previous,[key]:value}))
  const duration = projectDuration(project)
  const stems = settings.scope === 'stems'
  const fileCount = stems ? recordedTracks(project).length : 1
  const discrete=settings.scope==='channels',channelTracks=recordedTracks(project),surround=settings.scope==='surround',channels=surround?6:discrete?channelTracks.length:2
  const size = fileCount *  (44 + Math.ceil((duration + settings.tail)*settings.sampleRate)*channels*(settings.bits/8))/1e6
  return <dialog ref={dialog} className="daw-export-dialog" aria-labelledby="export-title" onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>
    <header><span>AUDIO BOUNCE ENGINE</span><h2 id="export-title">Exportación Master // DSP Render</h2></header>
    <form onSubmit={e=>{e.preventDefault();onRender(settings)}}>
      <fieldset disabled={busy} className="bounce-grid">
        <aside className="bounce-source"><small>01 / TRACK MASTER</small><h3>{project.name}</h3>
          <output>{formatTime(duration)}</output><p>{project.bpm} BPM · {project.tracks.length} {s('tracks')}</p>
          <hr/><small>TELEMETRÍA DE VOLCADO</small><dl><dt>{discrete?channels+' canales independientes':surround?'Surround 5.1':'Estéreo'}</dt><dd>{settings.sampleRate/1000} kHz / {settings.bits} bit</dd><dt>{stems ? fileCount+' WAV · tamaño estimado' : 'Tamaño WAV estimado'}</dt><dd>{size.toFixed(2)} MB</dd></dl>
        </aside>
        <div className="bounce-options"><small>02 / CONFIGURACIÓN DE SALIDA</small><h3>Formato & enrutamiento</h3>
          <label className="daw-label">{s('source')}<select value={settings.scope} onChange={e=>set('scope',e.target.value)}><option value="mix">{s('mix')}</option><option value="surround">WAV envolvente 5.1</option><option value="channels">WAV multicanal · una salida por pista</option><option value="stems">Todos los stems · ZIP</option><option value="track" disabled={!track?.clips.some(c=>c.assetId || c.notes?.length)}>{s('selectedTrack')} · {track?.name}</option></select></label>
          <h4>{s('sampleRate')}</h4><div className="choice-bank">{[44100,48000,88200,96000].map(rate=><button type="button" key={rate} aria-pressed={settings.sampleRate===rate} onClick={()=>set('sampleRate',rate)}>{rate/1000} kHz</button>)}</div>
          <h4>{s('bits')}</h4><div className="choice-bank">{[16,24,32].map(bits=><button type="button" key={bits} aria-pressed={settings.bits===bits} onClick={()=>set('bits',bits)}>{bits===32?'32-bit Float':bits+'-bit PCM'}</button>)}</div>
          <h4>Procesamiento DSP</h4><label className="daw-check"><input type="checkbox" disabled={stems} checked={!stems && settings.normalize} onChange={e=>set('normalize',e.target.checked)}/>{s('normalize')}</label>
          {surround && <p>Frontal izquierdo y derecho, centro, subgrave y dos laterales. El panorama y la distancia sitúan las pistas. Se aplican EQ, niveles y ganancia master.</p>}
          {discrete && <div><p>Cada canal contiene una pista mono con su nivel y EQ. Solo y silencio se respetan. El panorama y la sala pertenecen a la mezcla estéreo.</p><ol>{channelTracks.map(t=><li key={t.id}>{t.name}</li>)}</ol></div>}
          {stems && <p>Un WAV por pista, alineado desde el inicio, con sus efectos y nivel de canal. El bus master queda fuera del volcado.</p>}
          <label className="daw-label">{s('effectTail')}<input type="number" min={0} max={5} step=".1" value={settings.tail} onChange={e=>set('tail',Number(e.target.value))}/></label>
        </div>
        <div className="bounce-footer">{error && <p role="alert">{error}</p>}{busy && <span>{progress}</span>}{busy && <progress aria-label={s('rendering')}/>}
          <button type="button" onClick={onClose}>{s('close')}</button><button className="daw-primary" type="submit" disabled={!duration || (settings.scope==='track' && !track?.clips.some(c=>c.assetId || c.notes?.length))}>{busy?s('rendering'):stems?'Exportar stems ZIP':s('downloadWav')}</button>
        </div>
      </fieldset>
    </form>
  </dialog>
}
