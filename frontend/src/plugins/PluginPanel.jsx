import React,{useState} from 'react'
import {gpuPlugins,probe,pluginFor} from './providers.js'

const labels={queued:'En cola',submitting:'Envío en curso o sin confirmar',uncertain:'Envío sin confirmar',downloading:'Descargando',failed:'Falló',paused:'Esperando recuperación',completed:'Completado'}
export default function PluginPanel({runtime,onOpen,onCreate}) {
  const [key,setKey]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [status,setStatus]=useState({})
  const [scanning,setScanning]=useState(false)
  const catalog=[...runtime.owned,...gpuPlugins]
  async function scan() {
    setScanning(true)
    await Promise.all(catalog.map(async p=>{
      try {
        await probe(p,{mode:p.modes[0],lyrics:'Prueba',prompt:'Prueba de conexión',duration_s:15,language:'es'})
        setStatus(s=>({...s,[p.host]:'API compatible'}))
      }catch(e){setStatus(s=>({...s,[p.host]:e.message}))}
    }))
    setScanning(false)
  }
  return <section className="plugin-panel">
    <h2>Plugins y trabajos</h2>
    <button className="btn primary" onClick={onCreate}>Crear música</button>
    <h3>Procesamiento GPU</h3>
    <p>La consola comprueba las APIs antes de enviar cada trabajo. El procesamiento ocurre en el proveedor y el audio se guarda en tu biblioteca al recuperarlo.</p>
    <button className="btn" onClick={scan} disabled={scanning}>{scanning?'Comprobando…':'Comprobar disponibilidad'}</button>
    <ul>{catalog.map(p=><li key={p.host}><strong>{p.name}</strong> · {p.id==='musicgen'?'Boceto instrumental':'Canción o instrumental'} · {status[p.host] || 'Sin comprobar'}</li>)}</ul>
    {runtime.discoveryError && <p role="status">{runtime.discoveryError}</p>}
    <h3>Cuenta para nuevas tareas</h3>
    <label className="field"><span>Acceso a GPU</span><select value={runtime.selected} onChange={e=>runtime.setSelected(e.target.value)}><option value="">Acceso público gratuito</option>{runtime.accounts.map(a=><option key={a}>{a}</option>)}</select></label>
    <form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{await runtime.connect(key);setKey('')}catch(ex){setError(ex.message)}finally{setBusy(false)}}}>
      <label className="field"><span>Añadir cuenta de Hugging Face · token de lectura</span><input type="password" autoComplete="off" spellCheck={false} autoCapitalize="none" value={key} onChange={e=>setKey(e.target.value)} placeholder="hf_…"/></label>
      <button className="btn" disabled={busy || !key.trim()}>{busy?'Verificando…':'Conectar cuenta'}</button>
      {runtime.selected && <button className="btn" type="button" onClick={runtime.disconnect}>Desconectar {runtime.selected}</button>}
    </form>
    {error && <p role="alert">{error}</p>}
    <p>Los tokens duran esta sesión. Elige acceso público para usar la cuota gratuita disponible. Al elegir una cuenta se aplican sus límites y su configuración de facturación en Hugging Face.</p>
    <h3>Trabajos en segundo plano</h3>
    {!runtime.jobs.length && <p>Aquí aparecerán los trabajos enviados desde Crear.</p>}
    {runtime.jobs.map(j=><article key={j.id}><strong>{j.title}</strong><p>{j.plugin_name || pluginFor(j.engine).name} · {j.account || 'Público'} · {labels[j.status] || j.status}</p>
      {j.error && <p role="status">{j.error}</p>}
      {j.status==='paused' && <button className="btn" onClick={()=>runtime.resume(j).catch(e=>setError(e.message))}>Recuperar resultado</button>}
      {j.audio_url && <button className="btn" onClick={()=>onOpen(j)}>Abrir en el estudio</button>}
    </article>)}
  </section>
}
