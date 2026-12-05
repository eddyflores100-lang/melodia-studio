import {pitchedSample} from './bank.js'
import {encodeWav} from '../localEngine.js'
import samples from './samples.json' with { type: 'json' }
const rate=32000
const levels={flute:.37,piano:.52,guitar:.56,bass:.64,percussion:.33,trumpet:.46,mutedTrumpet:.51,trombone:.49,clarinet:.50,violin:.47,cello:.42,harp:.49,vibes:.42,claves:.32,cowbell:.32}
export function mixAcoustic(events,bank,duration,onProgress=()=>{}){
  const frames=Math.round(rate*duration),left=new Float32Array(frames),right=new Float32Array(frames)
  events.forEach((e,idx)=>{
    const drum=e.instrument==='percussion'
    const candidates=drum?samples.percussion.filter(row=>row[0]===e.midi):samples[e.instrument]
    if(!candidates.length)return
    const [pitch,,offset,size]=drum?candidates[idx%candidates.length]:pitchedSample(e.instrument,e.midi,e.velocity)
    const source=bank[e.instrument],ratio=drum?1:2**((e.midi-pitch)/12)
    const start=Math.round(e.start*rate),hold=e.length*rate
    const release=(drum?.09:e.instrument==='flute'?.085:e.instrument==='piano'?.34:.18)*rate
    const end=Math.min(frames-start,Math.ceil(hold+release),Math.floor((size-1)/ratio))
    const gain=levels[e.instrument]*e.velocity
    const pan=(e.pan+1)*Math.PI/4,gl=Math.cos(pan)*gain,gr=Math.sin(pan)*gain
    for(let j=0;j<end;j++){
      const at=j*ratio,i=Math.floor(at),frac=at-i
      const value=source[offset+i]+(source[offset+i+1]-source[offset+i])*frac
      const tail=Math.max(0,1-Math.max(0,j-hold)/release)
      const v=value*tail*tail
      left[start+j]+=v*gl;right[start+j]+=v*gr
    }
    if(idx%32===0)onProgress(idx/events.length)
  })
  // Short stereo room reflections preserve the attacks and give the instruments space.
  const taps=[[449,.085],[709,.065],[1009,.045],[1451,.028]]
  let peak=.001
  for(let i=frames-1;i>=0;i--){
    for(const [delay,gain] of taps)if(i>=delay+93){
      left[i]+=right[i-delay]*gain;right[i]+=left[i-delay-93]*gain
    }
    const fade=Math.min(1,(frames-1-i)/(rate*.16))
    left[i]*=fade;right[i]*=fade
    peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]))
  }
  const gain=.89/peak
  for(let i=0;i<frames;i++){left[i]*=gain;right[i]*=gain}
  return encodeWav(left,right,rate)
}
