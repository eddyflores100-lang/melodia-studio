import { getApiBase } from './api.js'
import { readEvents } from '../../shared/sse.mjs'
const jobUrl = track => `${getApiBase()}/vocal-jobs/${track.engine}/${track.provider_id}`
function headers(key) { return { 'Content-Type':'application/json', 'X-Music-Key':key } }
async function checked(response) {
  let body
  try { body=await response.json() }
  catch { const error=new Error('La API devolvió una respuesta no válida.');error.code='invalid_response';error.status=response.status;throw error }
  if(!body || typeof body!=='object' || Array.isArray(body)){const error=new Error('La API devolvió una respuesta no válida.');error.code='invalid_response';error.status=response.status;throw error}
  if(!response.ok) { const error=new Error(body.detail || 'Music provider request failed');error.code=body.code;error.status=response.status;throw error }
  return body
}
export function validateMusicKey(provider, value) {
  const key=String(value || '').trim()
  if(!key){const error=new Error('Conecta la credencial en el cuadro de MelodIA.');error.code='credentials_required';throw error}
  if(key.length>512 || /\s/.test(key) || (provider==='ace-step-hf' && !/^hf_[A-Za-z0-9]+$/.test(key))){const error=new Error('Introduce un token de acceso válido del proveedor.');error.code='invalid_credentials';throw error}
  return key
}
export async function connectHfAccount(value,{fetcher=fetch,apiBase=getApiBase()}={}) {
  const key=validateMusicKey('ace-step-hf',value)
  const account=await checked(await fetcher(apiBase+'/vocal-account',{method:'POST',headers:headers(key),signal:AbortSignal.timeout(30000)}))
  if(account.connected!==true || typeof account.username!=='string' || !account.username){const error=new Error('No se pudo verificar la cuenta de Hugging Face.');error.code='invalid_response';throw error}
  return account
}
export async function startVocal(request,value,{fetcher=fetch}={}) {
  const key=validateMusicKey(request.engine,value)
  let response
  try { response=await fetcher(getApiBase()+'/vocal-jobs',{method:'POST',headers:headers(key),body:JSON.stringify(request),signal:AbortSignal.timeout(90000)}) }
  catch { const error=new Error('No se pudo confirmar el envío. Revisa el historial del proveedor antes de repetir para evitar otra generación.');error.code='submission_unknown';throw error }
  let result
  try { result=await checked(response) }
  catch(error) { if(error.code==='invalid_response' && (response.ok || response.status>=500))error.code='submission_unknown';throw error }
  const track=result.track
  if(!track?._vocal || !track._local || track.engine!==request.engine || !/^[a-zA-Z0-9-]{16,80}$/.test(track.provider_id || '') || track.id!==`local-vocal-${track.engine}-${track.provider_id}`){const error=new Error('No se pudo confirmar el identificador de la tarea. Revisa el proveedor antes de reenviar.');error.code='submission_unknown';throw error}
  return track
}
const pause=(ms,signal)=>new Promise((resolve,reject)=>{
  const abort=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'))}
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve()},ms)
  if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true})
})
export async function observeVocal(track,key,onProgress,{signal,fetcher=fetch}={}) {
  let url
  if(track.engine==='ace-step-hf') {
    const response=await fetcher(jobUrl(track),{headers:headers(key),signal})
    if(!response.ok)return checked(response)
    for await(const event of readEvents(response.body)) {
      if(event.event==='error'){const error=new Error(event.data.detail);error.code=event.data.code;throw error}
      if(event.event==='complete'){url=event.data.audio_url;break}
      onProgress?.({...track,status:'rendering',stage:'rendering',progress:30})
    }
  } else {
    const deadline=Date.now()+15*60*1000
    while(Date.now()<deadline) {
      const response=await fetcher(jobUrl(track),{headers:headers(key),signal})
      const result=await checked(response)
      if(result.status==='completed'){url=result.audio_url;break}
      onProgress?.({...track,status:result.status,stage:result.status,progress:result.status==='queued'?15:40})
      await pause(3000,signal)
    }
  }
  if(!url){const error=new Error('La tarea sigue pendiente. Puedes retomarla desde la biblioteca, sin crear otra canción.');error.code='result_pending';throw error}
  // Provider credentials are NEVER sent to the media host.
  const response=await fetcher(url,{signal})
  if(!response.ok)throw new Error('No se pudo descargar el audio. Retoma la tarea para recuperar el resultado.')
  const blob=await response.blob()
  if(!blob.size || blob.size>100*1024*1024 || (!blob.type.startsWith('audio/') && blob.type!=='application/octet-stream')) throw new Error('El proveedor no devolvió un archivo de audio válido.')
  const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer())
  const signature=String.fromCharCode(...bytes)
  const valid=signature.startsWith('ID3') || signature.startsWith('fLaC') || signature.startsWith('OggS') || (signature.startsWith('RIFF') && signature.slice(8,12)==='WAVE') || (bytes[0]===255 && (bytes[1]&224)===224)
  if(blob.size<32 || !valid){const error=new Error('El archivo recibido no es audio reproducible.');error.code='invalid_audio';throw error}
  const audioUrl=URL.createObjectURL(blob)
  let duration=track.duration_s || 0
  try {
    if(typeof Audio!=='undefined') duration=await new Promise((resolve,reject)=>{
      const audio=new Audio();const timer=setTimeout(()=>{audio.src='';reject(new Error('No se pudo verificar la duración del audio. Retoma el resultado para reintentarlo.'))},10000)
      audio.onloadedmetadata=()=>{clearTimeout(timer);const d=audio.duration;audio.src='';if(Number.isFinite(d)&&d>0)resolve(Math.round(d));else reject(new Error('Duración de audio no válida.'))}
      audio.onerror=()=>{clearTimeout(timer);const error=new Error('El navegador no puede reproducir el archivo recibido.');error.code='invalid_audio';reject(error)};audio.src=audioUrl
    })
    return {...track,audio_url:audioUrl,_audioMime:blob.type,duration_s:duration,status:'completed',stage:'completed',progress:100}
  } catch(error) {URL.revokeObjectURL(audioUrl);throw error}
}
