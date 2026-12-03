import React, { useEffect, useRef, useState } from 'react'

const station = ['create','create-pro','mixer','library','master','studio','library','master','mixer','piano']
let archive
async function openArchive() {
  const base = import.meta.env.BASE_URL + 'designs/'
  const response = await fetch(base + 'index.json')
  if (!response.ok) throw new Error('No se pudo cargar el índice de diseño.')
  const { file } = await response.json()
  const body = await fetch(base + file)
  if (!body.ok) throw new Error('No se pudo abrir el archivo de diseños.')
  const bytes = Uint8Array.from(atob(await body.text()), c => c.charCodeAt(0))
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
}
export default function DesignArchive({lang, onNavigate}) {
  const [screens, setScreens] = useState([]), [index, setIndex] = useState(5), [error,setError] = useState('')
  const es = lang === 'es'
  useEffect(() => {
    let mounted = true
    archive ??= openArchive().catch(err => { archive = null; throw err })
    archive.then(data => mounted && setScreens(data)).catch(err => mounted && setError(err.message))
    return () => { mounted = false }
  }, [])
  const selected = screens[index]
  const stage = useRef(null)
  const [width,setWidth] = useState(0)
  useEffect(() => {
    if (!selected || !stage.current) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [selected])
  const designWidth = selected?.mobile ? 390 : 1280
  const scale = width ? Math.min(1,width/designWidth) : 1
  return <section className="design-archive">
    <header><h2>{es ? 'Diseños originales' : 'Original designs'}</h2>
      <p>{es ? 'Referencia visual del proyecto Stitch de MelodIA. Elige una pantalla para compararla con la estación de trabajo.' : 'Original MelodIA Stitch screens. Select a design to compare it with the working studio.'}</p>
      {error && <p role="alert">{error}</p>}
      {selected && <><select aria-label="Pantalla original" value={index} onChange={e=>setIndex(Number(e.target.value))}>
        {screens.map((screen,i)=><option key={screen.title} value={i}>{screen.mobile?'Móvil':'PC'} · {screen.title}</option>)}
      </select> <button onClick={()=>onNavigate(station[index])}>{es?'Ir a la estación':'Open workspace'}</button></>}
    </header>
    {selected && <div className="design-stage" ref={stage}><iframe sandbox="" title={selected.title} srcDoc={selected.html} style={{width:designWidth, height:`calc(76dvh / ${scale})`, transform:`scale(${scale})`}}/></div>}
  </section>
}
