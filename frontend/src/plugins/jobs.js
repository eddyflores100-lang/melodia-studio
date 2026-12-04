import {gpuPlugins,originOf,pluginFor,probe,providerMedia} from './providers.js'
import {readEvents} from '../../../shared/sse.mjs'
const auth = key => key ? {Authorization:'Bearer '+key} : {}
const timed = ms => ({credentials:'omit',redirect:'error',signal:AbortSignal.timeout(ms)})
function jobEndpoint(plugin) { return originOf(plugin)+'/gradio_api/call/'+plugin.endpoint }
export async function submitGpu(task,account,{fetcher=fetch,save}={}) {
  const choices=[...(account?.plugins || []),...gpuPlugins].filter(p=>p.modes.includes(task.mode))
  // Start probes together, but a slower backup must not delay the preferred plugin.
  const checks=choices.map(p=>probe(p,task,fetcher).then(value=>({value}),error=>({error})))
  const diagnostics=[]
  for (const [index,p] of choices.entries()) {
    const check=await checks[index]
    if(check.error) { diagnostics.push(p.name+' · '+check.error.message);continue }
    const job={id:'local-plugin-'+crypto.randomUUID(),_plugin:true,_local:true,engine:p.id,plugin_host:p.host,plugin_name:p.name,title:task.prompt.slice(0,100),prompt:task.prompt,genre:task.genre,lyrics:task.lyrics,
      instrumental:task.mode!=='voice',account:account?.username || null,status:'submitting',created_at:new Date().toISOString(),requested_duration_s:task.duration_s}
    // Write intent before posting. A crash or an ambiguous reply never triggers an automatic repost.
    await save(job)
    let response
    try {
      response=await fetcher(jobEndpoint(p),{...timed(35000),method:'POST',headers:{'Content-Type':'application/json',...auth(account?.token)},body:JSON.stringify({data:check.value})})
      if(response.ok){
        const {event_id}=await response.json()
        if(!/^[a-zA-Z0-9-]{16,80}$/.test(event_id || ''))throw new Error('ID no válido')
        const accepted={...job,provider_id:event_id,status:'queued'}
        await save(accepted)
        return accepted
      }
    } catch {
      await save({...job,status:'uncertain',error:'Envío sin confirmar. Revisa la cola del proveedor antes de repetir.'})
      throw new Error('Envío sin confirmar. MelodIA no ha repetido la solicitud.')
    }
    const rejected=[400,401,402,403,404,405,422,429].includes(response.status)
    const error=response.status===429?'Cuota o límite del proveedor alcanzado.':'El proveedor respondió HTTP '+response.status+'.'
    await save({...job,status:rejected?'failed':'uncertain',error})
    if([404,405].includes(response.status)){ diagnostics.push(p.name+' · '+error);continue }
    throw new Error(error)
  }
  throw new Error('Sin GPU compatible disponible. '+diagnostics.join(' / '))
}
export async function collectGpu(job,account,{fetcher=fetch,save}={}) {
  const official=pluginFor(job.engine)
  const plugin=!job.plugin_host || official.host===job.plugin_host ? official : account?.plugins?.find(p=>p.id===job.engine && p.host===job.plugin_host)
  if(!plugin)throw new Error('Vuelve a conectar la cuenta propietaria del Space para recuperar el trabajo.')
  let media=job.plugin_media
  if(!media) {
    if(job.account && (account?.username!==job.account || !account.token)) throw new Error('Conecta la cuenta '+job.account+' para recuperar el audio.')
    const headers=auth(job.account ? account.token : null)
    if(!/^[a-zA-Z0-9-]{16,80}$/.test(job.provider_id || ''))throw new Error('Falta el identificador del proveedor.')
    const response=await fetcher(jobEndpoint(plugin)+'/'+job.provider_id,{...timed(600000),headers})
    if(!response.ok){
      const error=new Error('Consulta de tarea HTTP '+response.status+'.')
      error.terminal=response.status===404 || response.status===410
      throw error
    }
    for await(const event of readEvents(response.body)) {
      if(event.event==='error') {
        const error=new Error('El proveedor rechazó el render. Comprueba la cuota GPU o el estado del modelo.');error.terminal=true;throw error
      }
      if(event.event==='complete'){
        try {media=providerMedia(plugin,event.data?.[0])} catch(error){error.terminal=true;throw error}
        await save({...job,status:'downloading',plugin_media:media})
        break
      }
    }
  }
  if(!media)throw new Error('Se interrumpió la consulta. Puedes retomar el mismo trabajo.')
  const url=providerMedia(plugin,{url:media})
  const response=await fetcher(url,{credentials:'omit',signal:AbortSignal.timeout(90000)})
  if(!response.ok) throw new Error('Descarga de audio HTTP '+response.status+'.')
  const blob=await response.blob()
  if(blob.size<32 || blob.size>100*1024*1024)throw new Error('Archivo de audio no válido.')
  const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer())
  const head=String.fromCharCode(...bytes)
  if(!(head.startsWith('RIFF') && head.endsWith('WAVE') || /^(ID3|fLaC|OggS)/.test(head) || bytes[0]===255 && (bytes[1]&224)===224))throw new Error('Formato de audio no reconocido.')
  const mime=head.startsWith('RIFF')?'audio/wav':head.startsWith('fLaC')?'audio/flac':head.startsWith('OggS')?'audio/ogg':'audio/mpeg'
  const audio=blob.type===mime?blob:blob.slice(0,blob.size,mime)
  return {...job,plugin_media:url,status:'completed',stage:'completed',progress:100,audio_url:URL.createObjectURL(audio),_audioMime:mime}
}
