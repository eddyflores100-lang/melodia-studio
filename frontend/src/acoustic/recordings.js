import regions from './regions.json' with {type:'json'}
import {drumPitches} from './bank.js'
const shortNames=new Set(['clarinet','trumpet','violin','flute'])
export const recordedBanks=Object.keys(regions)
export function articulationBank(instrument,seconds){
 if(instrument==='trombone' && seconds>.34)return 'trombone-sustain'
 if(shortNames.has(instrument) && seconds<(instrument==='violin'?.30:.42))return instrument+'-short'
 return instrument
}
export function recordingRegion(instrument,note,seconds,serial=0,available){
 let bank=articulationBank(instrument,seconds)
 if(available && !available[bank])bank=instrument
 let pitch=note.pitch
 if(instrument==='percussion')pitch=drumPitches.indexOf(drumPitches.reduce((a,b)=>Math.abs(a-pitch)<=Math.abs(b-pitch)?a:b))
 const rows=regions[bank]
 const nearest=rows.reduce((a,b)=>Math.abs(a.pitch-pitch)<=Math.abs(b.pitch-pitch)?a:b).pitch
 const atPitch=rows.filter(r=>r.pitch===nearest),targetLayer=note.velocity>.62?1:0
 const layer=atPitch.reduce((a,b)=>Math.abs(a.layer-targetLayer)<=Math.abs(b.layer-targetLayer)?a:b).layer
 const choices=atPitch.filter(r=>r.layer===layer)
 return {...choices[Math.abs(serial)%choices.length],bank}
}
