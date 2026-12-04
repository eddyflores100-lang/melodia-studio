import samples from './samples.json' with {type:'json'}

export const pitchedInstruments=['piano','guitar','flute','bass']
const loaded=new Map()
export function instrumentBuffer(name){
  if(!Object.hasOwn(samples,name))throw new Error('Instrumento acústico desconocido.')
  if(!loaded.has(name)){
    const promise=(async()=>{
      const response=await fetch(import.meta.env.BASE_URL+'acoustic/'+name+'.mp3',{signal:AbortSignal.timeout(45000)})
      if(!response.ok)throw new Error('No se pudo cargar el instrumento '+name+'.')
      const Offline=globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext
      return new Offline(1,1,32000).decodeAudioData(await response.arrayBuffer())
    })()
    loaded.set(name,promise.catch(error=>{loaded.delete(name);throw error}))
  }
  return loaded.get(name)
}
export function pitchedSample(instrument,note,velocity){
  const layer=velocity>.64?1:0
  const distance=row=>Math.abs(row[0]-note)+.2*Math.abs(row[1]-layer)
  return samples[instrument].reduce((a,b)=>distance(a)<=distance(b)?a:b)
}
