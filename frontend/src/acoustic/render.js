import {instrumentBuffer} from './bank.js'
const names=['guitar','piano','bass','flute','percussion']
async function loadSamples(){
  const entries=await Promise.all(names.map(async name=>{
    const recording=await instrumentBuffer(name)
    return [name,recording.getChannelData(0).slice()]
  }))
  return Object.fromEntries(entries)
}
export async function renderAcoustic(request,onStage){
  onStage('planning',3)
  const bank=await loadSamples()
  const worker=new Worker(new URL('./render.worker.js',import.meta.url),{type:'module'})
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(null,'El ensamble tardó demasiado en responder.'),180000)
    function finish(track,error){
      clearTimeout(timer);worker.terminate()
      if(error)reject(new Error(error));else resolve(track)
    }
    worker.onerror=e=>finish(null,e.message || 'Se interrumpió la composición.')
    worker.onmessage=({data})=>{
      if(data.error)finish(null,data.error)
      else if(data.wav)finish({...data.track,audio_url:URL.createObjectURL(new Blob([data.wav],{type:'audio/wav'}))})
      else onStage(data.stage,data.progress)
    }
    worker.postMessage({request,bank},Object.values(bank).map(v=>v.buffer))
  })
}
