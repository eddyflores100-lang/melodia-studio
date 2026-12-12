import {instruments} from './instruments.js'
// Leave the featured instrument clear, with the rhythm section underneath it.
export function balancePart(track,index=0){
 const lead=index===0,backing=index===1,bass=track.instrument==='bass'
 const percussion=['percussion','claves','cowbell'].includes(track.instrument)
 const gainDb=lead?0:bass?-2:backing?-6:percussion?-8:-7
 const name=track.name==='Melodía'?instruments[track.instrument][0]+' · melodía':track.name==='Acompañamiento'?instruments[track.instrument][0]+' · acompañamiento':track.name
 return {...track,name,gainDb,depth:Math.min(track.depth||0,lead?.18:.42),reverb:Math.min(track.reverb||0,lead?.055:.075)}
}
