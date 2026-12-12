import {instruments} from './instruments.js'
import samples from './samples.json' with {type:'json'}
import regions from './regions.json' with {type:'json'}

export const pitchedInstruments=Object.keys(instruments).filter(id=>instruments[id][2]!==null)
export const drumPitches=[61,60,82,73,36]
export const sampledInstruments=Object.keys(instruments)
const loaded=new Map()
export function instrumentBuffer(name){
  if(!Object.hasOwn(regions,name))throw new Error('Instrumento acústico desconocido.')
  if(!loaded.has(name)){
    const promise=(async()=>{
      const response=await fetch(import.meta.env.BASE_URL+'acoustic/'+name+'.mp3?v=6',{signal:AbortSignal.timeout(45000)})
      if(!response.ok)throw new Error('No se pudo cargar el instrumento '+name+'.')
      const Offline=globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext
      return new Offline(1,1,32000).decodeAudioData(await response.arrayBuffer())
    })()
    loaded.set(name,promise.catch(error=>{loaded.delete(name);throw error}))
  }
  return loaded.get(name)
}
export function pitchedSample(instrument,note,velocity){
  if(instrument==='percussion'){
    const nearest=drumPitches.reduce((a,b)=>Math.abs(a-note)<=Math.abs(b-note)?a:b)
    const hits=samples.percussion.filter(row=>row[0]===drumPitches.indexOf(nearest))
    return hits[Math.round(velocity*(hits.length-1))]
  }
  const layer=velocity>.64?1:0
  const distance=row=>Math.abs(row[0]-note)+.2*Math.abs(row[1]-layer)
  return samples[instrument].reduce((a,b)=>distance(a)<=distance(b)?a:b)
}
