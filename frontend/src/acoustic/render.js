import {acousticPlan} from './arrange.js'
import {renderMix} from '../studio/audioEngine.js'
import {encodeWav} from '../studio/formats.js'

export async function renderAcoustic(request,onStage){
  onStage('planning',3)
  const plan=acousticPlan({...request,duration_s:Math.max(15,Math.min(120,Number(request.duration_s)||45))},crypto.getRandomValues(new Uint32Array(1))[0])
  const worker=new Worker(new URL('./render.worker.js',import.meta.url),{type:'module'})
  const track=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(null,'El ensamble tardó demasiado en responder.'),180000)
    function finish(result,error){
      clearTimeout(timer);worker.terminate()
      if(error)reject(new Error(error));else resolve(result)
    }
    worker.onerror=e=>finish(null,e.message || 'Se interrumpió la composición.')
    worker.onmessage=({data})=>{
      if(data.error)finish(null,data.error)
      else if(data.track)finish(data.track)
      else onStage(data.stage,data.progress)
    }
    worker.postMessage({request,plan})
  })
  onStage('rendering',65)
  const buffer=await renderMix(track.arrangement,{}, {sampleRate:32000,duration:plan.durationS,tail:0})
  const wav=encodeWav(buffer,{bits:16,normalize:true})
  return {...track,audio_url:URL.createObjectURL(new Blob([wav.bytes],{type:'audio/wav'}))}
}
