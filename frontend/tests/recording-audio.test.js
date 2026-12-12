import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {OfflineAudioContext} from 'node-web-audio-api'
import {newProject,newTrack} from '../src/studio/model.js'
import {renderMix} from '../src/studio/audioEngine.js'
const rate=32000
const loader=async name=>{
 const bytes=await readFile(new URL('../public/acoustic/'+name+'.mp3',import.meta.url))
 return new OfflineAudioContext(1,1,rate).decodeAudioData(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
}
const rms=(buffer,a,b)=>{
 const data=buffer.getChannelData(0).slice(Math.round(a*rate),Math.round(b*rate))
 return Math.sqrt(data.reduce((sum,n)=>sum+n*n,0)/data.length)
}
test('a 150 ms clarinet note has a recorded attack before note-off and distinct repeated takes',async()=>{
 const project=newProject();project.bpm=120
 const track=newTrack('Clarinete',0,'midi');project.tracks=[track];track.instrument='clarinet'
 track.clips[0]={...track.clips[0],beats:2,notes:[0,1].map(i=>({id:'recorded-'+i,pitch:65,velocity:.8,beat:i,length:.3}))}
 const buffer=await renderMix(project,{}, {sampleRate:rate,tail:.25,loadInstrument:loader,contextFactory:(c,l,r)=>new OfflineAudioContext(c,l,r)})
 assert.ok(rms(buffer,.02,.12)>.008,'wind must speak during its note, before the release')
 const data=buffer.getChannelData(0),a=data.slice(640,3840),b=data.slice(16640,19840)
 let delta=0;for(let i=0;i<a.length;i++)delta+=(a[i]-b[i])**2
 assert.ok(Math.sqrt(delta/a.length)>.001,'repeated notes must use different recorded takes')
})
