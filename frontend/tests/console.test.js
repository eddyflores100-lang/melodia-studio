import { test } from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import Audio from 'web-audio-engine'
import {newProject,newTrack,addAudio,splitClip,trimAudio,audioPeaks,validateAsset,validateProject,uid,dbToGain,projectDuration} from '../src/studio/model.js'
import {saveAssets,saveProject,loadProject,serializeProject,deserializeProject,listProjects} from '../src/studio/storage.js'
import {renderMix} from '../src/studio/audioEngine.js'
import {encodeWav,encodeMidi} from '../src/studio/formats.js'

function fixture(frequency=440){
 const sampleRate=16000,length=6400
 const asset=validateAsset({id:uid(),name:'Audio de prueba',sampleRate,channels:[Float32Array.from({length},(_,i)=>.4*Math.sin(i*2*Math.PI*frequency/sampleRate))]})
 const p=newProject();p.tracks=[newTrack('Audio',0)];const result=addAudio(p,asset,p.tracks[0].id)
 return {project:result.project,assets:{[asset.id]:asset},asset,trackId:result.trackId,clipId:result.clipId}
}
const offline=(p,a,tail=0)=>renderMix(p,a,{sampleRate:16000,tail,contextFactory:(c,l,r)=>new Audio.OfflineAudioContext(c,l,r)})
const rms=(buffer,channel=0,from=.03,to=.35)=>{const a=buffer.getChannelData(channel),start=Math.floor(from*buffer.sampleRate),end=Math.min(a.length,Math.floor(to*buffer.sampleRate));let sum=0;for(let i=start;i<end;i++)sum+=a[i]*a[i];return Math.sqrt(sum/Math.max(1,end-start))}

test('new console sessions contain no demo audio or invented duration',()=>{
 const p=newProject();assert.equal(projectDuration(p),0);assert.equal(p.tracks.length,4);assert.ok(p.tracks.every(t=>t.clips.every(c=>c.notes?.length===0)))
})
test('split and trim preserve source offsets and exactly partition audio',()=>{
 const {project,assets,trackId,clipId}=fixture()
 const split=splitClip(project,trackId,clipId,.15),clips=split.tracks[0].clips
 assert.equal(clips.length,2);assert.equal(clips[0].duration,.15);assert.equal(clips[1].offset,.15);assert.equal(clips[1].start,.15)
 assert.equal(clips[0].duration+clips[1].duration,.4)
 const trimmed=trimAudio(clips[1],'left',.05,.4);assert.equal(trimmed.start,.2);assert.equal(trimmed.offset,.2);assert.ok(Math.abs(trimmed.duration-.2)<1e-8)
 validateProject(split,assets)
})
test('waveforms use actual audio samples rather than seeded decoration',()=>{
 const a=validateAsset({id:uid(),name:'Dynamics',sampleRate:8000,channels:[Float32Array.from({length:800},(_,i)=>i<400?.1:.8)]})
 assert.ok(audioPeaks(a,0,.05,10).every(([,high])=>high<.11))
 assert.ok(audioPeaks(a,.05,.05,10).every(([,high])=>high>.79))
})
test('master render applies level, mute, solo and stereo panorama to real samples',async()=>{
 const {project:p,assets:a}=fixture()
 const dry=await offline(p,a),level=rms(dry)
 assert.ok(level>.05)
 const quiet=await offline({...p,tracks:p.tracks.map(t=>({...t,gainDb:-12}))},a)
 assert.ok(Math.abs(rms(quiet)/level-dbToGain(-12))<.02)
 const muted=await offline({...p,tracks:p.tracks.map(t=>({...t,muted:true}))},a)
 assert.equal(rms(muted),0)
 const left=await offline({...p,tracks:p.tracks.map(t=>({...t,pan:-1}))},a)
 assert.ok(rms(left,0)>rms(left,1)*100)
 const other={...p.tracks[0],id:uid(),solo:true,clips:[]}
 const solo=await offline({...p,tracks:[p.tracks[0],other]},a)
 assert.equal(rms(solo),0)
})
test('three-band EQ changes the rendered signal and a seeked clip starts at its real position',async()=>{
 const {project:p,assets:a}=fixture(100)
 const dry=await offline(p,a),eq=await offline({...p,tracks:p.tracks.map(t=>({...t,eq:{low:9,mid:0,high:0}}))},a)
 assert.ok(rms(eq)>rms(dry)*1.7)
 const moved={...p,tracks:p.tracks.map(t=>({...t,clips:t.clips.map(c=>({...c,start:.2,offset:.1,duration:.2}))}))}
 const result=await offline(moved,a)
 assert.equal(rms(result,0,0,.15),0);assert.ok(rms(result,0,.23,.38)>.05)
})
test('MIDI notes synthesize audible audio and export as a standard MIDI file',async()=>{
 const project=newProject();project.tracks=[newTrack('Teclado',0,'midi')];project.tracks[0].clips[0].beats=1;project.tracks[0].clips[0].notes=[{id:uid(),pitch:69,beat:0,length:1,velocity:.8}]
 project.tracks[0].instrument='triangle' // Legacy sessions retain their original oscillator.
 const audio=await offline(project,{})
 assert.ok(rms(audio)>.01)
 const midi=encodeMidi(project,project.tracks[0]);assert.equal(new TextDecoder().decode(midi.slice(0,4)),'MThd');assert.ok([...midi].some((v,i)=>v===144&&midi[i+1]===69))
})
test('WAV export has correct PCM depth, frame length and measured peak normalization',async()=>{
 const {project,assets}=fixture(),buffer=await offline(project,assets)
 for(const bits of [16,24]){const {bytes,peak,gain}=encodeWav(buffer,{bits,normalize:true}),v=new DataView(bytes);assert.equal(v.getUint16(34,true),bits);assert.equal(v.getUint32(40,true),buffer.length*2*bits/8);assert.ok(Math.abs(peak*gain-10**(-1/20))<1e-8)}
})
test('project storage and portable files restore audio, edits and multiple sessions without credentials',async()=>{
 const {project,assets,asset}=fixture();project.tracks[0].pan=.4
 await saveAssets([asset]);await saveProject(project)
 const restored=await loadProject(project.id);assert.equal(restored.project.tracks[0].pan,.4);assert.deepEqual(restored.assets[asset.id].channels[0],asset.channels[0])
 const portable=deserializeProject(serializeProject(project,assets));assert.deepEqual(portable.assets[asset.id].channels[0],asset.channels[0]);assert.equal(portable.project.tracks[0].clips[0].duration,.4)
 await saveProject(newProject());assert.ok((await listProjects()).some(p=>p.id===project.id))
 assert.throws(()=>deserializeProject('{"format":"other","assets":[]}'),/válido/)
 const corrupted={...asset,channels:[Float32Array.of(NaN)]};assert.throws(()=>validateAsset(corrupted),/dañadas/)
})

import {directOutput} from '../src/acoustic/stage.js'
test('automatic output uses one wire per strip on a capable interface and stereo on a phone',()=>{
 assert.deepEqual([0,1,2,3].map(i=>directOutput({output:'auto'},i,4,8)),[1,2,3,4])
 assert.equal(directOutput({output:'auto'},2,4,2),0)
 assert.equal(directOutput({output:2},0,8,2),2)
 assert.equal(directOutput({output:6},0,8,2),0)
})
test('discrete bounce preserves channel order, silence and the WAV extensible header',async()=>{
 const {project,assets}=fixture()
 const track=project.tracks[0]
 project.tracks=[track,{...track,id:uid(),muted:true},{...track,id:uid(),gainDb:-12}]
 const buffer=await renderMix(project,assets,{scope:'channels',sampleRate:16000,tail:0,contextFactory:(c,l,r)=>new Audio.OfflineAudioContext(c,l,r)})
 assert.equal(buffer.numberOfChannels,3)
 assert.ok(rms(buffer,0)>.05);assert.equal(rms(buffer,1),0)
 assert.ok(Math.abs(rms(buffer,2)/rms(buffer,0)-dbToGain(-12))<.01)
 for(const bits of [16,24,32]){
   const wave=new DataView(encodeWav(buffer,{bits,normalize:false}).bytes)
   assert.equal(wave.getUint16(20,true),65534);assert.equal(wave.getUint16(22,true),3)
   assert.equal(wave.getUint32(44,true),bits===32?3:1)
   assert.equal(wave.getUint32(64,true),3*bits/8*buffer.length)
 }
})

test('surround bounce labels the six speakers and sends low frequencies to the sub',async()=>{
 const {project,assets}=fixture(60)
 const buffer=await renderMix(project,assets,{scope:'surround',sampleRate:16000,tail:.1,contextFactory:(c,l,r)=>new Audio.OfflineAudioContext(c,l,r)})
 assert.equal(buffer.numberOfChannels,6)
 for(let ch=0;ch<6;ch++)assert.ok(rms(buffer,ch)>.001)
 const wav=new DataView(encodeWav(buffer,{scope:'surround',bits:24}).bytes)
 assert.equal(wav.getUint32(40,true),0x60f)
})

import {makeGraph,updateGraph,scheduleWindow} from '../src/studio/audioEngine.js'
test('room and echo preserve the instrument side, with no signal from a muted neighbour',async()=>{
 const {project,assets}=fixture()
 const original=project.tracks[0]
 const left={...original,pan:-.85,depth:.65,reverb:.18,delay:0}
 const p={...project,tracks:[left,{...original,id:uid(),pan:.85,muted:true}]}
 const stereo=await offline(p,assets,.25)
 assert.ok(rms(stereo,0)>rms(stereo,1)*2)
 assert.ok(stereo.getChannelData(0).every(Number.isFinite))
 const silent=await offline({...p,tracks:p.tracks.map(t=>({...t,muted:true}))},assets,.25)
 assert.equal(rms(silent),0)
 const right=await offline({...p,tracks:[{...left,pan:.85}]},assets,.25)
 assert.ok(rms(right,1)>rms(right,0)*2)
})
test('pan and distance update in the running channel without discarding its effects',async()=>{
 const {project}=fixture()
 const context=new Audio.OfflineAudioContext(2,16000,16000),graph=makeGraph(context,project)
 const stage=graph.tracks.get(project.tracks[0].id).stage
 updateGraph(graph,context,{...project,tracks:project.tracks.map(t=>({...t,pan:.8,depth:.9,reverb:.4,delay:.2}))})
 const source=context.createOscillator();source.connect(graph.tracks.get(project.tracks[0].id).input);source.start(0)
 const buffer=await context.startRendering()
 assert.ok(rms(buffer,1)>rms(buffer,0)*2)
 assert.ok(Math.abs(stage.pan.pan.value-.8)<1e-6)
 assert.ok(stage.reflections.every(({level,position})=>level.gain.value>0 && position.pan.value>0))
 assert.ok(stage.rev.gain.value>0 && stage.dly.gain.value>0)
 graph.dispose()
})
test('a short guitar note keeps its recorded release and a seek does not replay its attack',async()=>{
 const project=newProject();const track=newTrack('Guitarra',0,'midi');project.tracks=[track]
 track.instrument='guitar';track.clips[0].beats=.2;track.clips[0].notes=[{id:uid(),pitch:40,beat:0,length:.2,velocity:.6}]
 const loader=async()=>{const ctx=new Audio.OfflineAudioContext(1,89600,32000),buffer=ctx.createBuffer(1,89600,32000);buffer.getChannelData(0).set(Float32Array.from({length:89600},(_,i)=>.3*Math.sin(2*Math.PI*220*i/32000)));return buffer}
 const rendered=await renderMix(project,{}, {sampleRate:16000,tail:.5,loadInstrument:loader,contextFactory:(c,l,r)=>new Audio.OfflineAudioContext(c,l,r)})
 assert.ok(rms(rendered,0,.17,.25)>.01,'release must remain audible after note off')
 assert.ok(rms(rendered,0,.45,.59)<1e-8)
 const context=new Audio.OfflineAudioContext(2,8000,16000),graph=makeGraph(context,project)
 scheduleWindow(context,graph,project,{},.15,.6,0,{instruments:{guitar:await loader()}})
 const seeked=await context.startRendering();assert.ok(rms(seeked,0,.01,.08)>.01)
 graph.dispose()
})
