import {test} from 'node:test'
import assert from 'node:assert/strict'
import {acousticPlan} from '../src/acoustic/arrange.js'
import {mixAcoustic} from '../src/acoustic/mix.js'
import samples from '../src/acoustic/samples.json' with {type:'json'}
test('the acoustic score honors meter, tempo, lead, solo and percussion instructions',()=>{
 const a=acousticPlan({prompt:'Pasillo íntimo de piano solo a 103 BPM',duration_s:20},10)
 assert.equal(a.pattern.beats,3);assert.equal(a.bpm,103);assert.equal(a.lead,'piano');assert.ok(a.solo && a.noDrums)
 const b=acousticPlan({prompt:'Cumbia con flauta y güiro a 96 BPM',duration_s:20},10)
 assert.equal(b.pattern.beats,4);assert.equal(b.lead,'flute');assert.equal(b.noDrums,false)
})
test('sample playback keeps rests silent, respects recorded pitch and yields stereo WAV',()=>{
 const [pitch,,offset,size]=samples.bass[0]
 const source=new Float32Array(offset+size);source.fill(.5,offset+50,offset+500)
 const wav=mixAcoustic([{instrument:'bass',midi:pitch,start:.1,length:.5,velocity:.4,pan:-.5}],{bass:source},1)
 const v=new DataView(wav);assert.equal(v.getUint32(24,true),32000);assert.equal(v.getUint16(22,true),2)
 assert.equal(v.getInt16(44+400*4,true),0);assert.ok(v.getInt16(44+3300*4,true)>v.getInt16(46+3300*4,true))
})

import {parseChords} from '../src/acoustic/arrange.js'
import {arrangementSession} from '../src/acoustic/session.js'
import {validateProject} from '../src/studio/model.js'
import {encodeArrangementMidi} from '../src/studio/formats.js'
test('director overrides the prompt and supports minor, dominant and flat chord names',()=>{
 const p=acousticPlan({prompt:'Pasillo de guitarra a 96 BPM',direction:{key:'Db major',lead:'piano',tempo:104,chords:'Db Bbm7 | Ebm Ab7',groove:0}},11)
 assert.equal(p.groove,0);assert.equal(p.rootPc,1);assert.equal(p.bpm,104);assert.equal(p.lead,'piano')
 assert.deepEqual(p.chords[3].tones,[8,0,3,6]);assert.throws(()=>parseChords('Am H7'),/H7/)
})
test('parts played on the same instrument remain editable and drums use GM channel ten',()=>{
 const notes=['melody','backing','bass','drums'].map((role,i)=>({role,instrument:['piano','piano','bass','percussion'][i],bar:0,section:'Entrada',pan:0,start:.23,length:.41,midi:i===3?2:62,velocity:.7}))
 const session=arrangementSession({id:'test',title:'Prueba'},{bpm:100,pattern:{beats:3}},notes)
 const stored=validateProject(session,{})
 assert.equal(stored.meter,3);assert.equal(stored.tracks.length,4);assert.equal(stored.tracks[3].instrument,'percussion')
 assert.equal(stored.tracks[3].clips[0].notes[0].pitch,82)
 const bytes=Buffer.from(encodeArrangementMidi(stored))
 assert.equal(bytes.readUInt16BE(8),1);assert.equal(bytes.readUInt16BE(10),5)
 assert.ok(bytes.includes(Buffer.from([0xff,0x58,4,3,2,24,8])))
 assert.ok(bytes.includes(Buffer.from([0x99,82,89])))
})

import {genreHarmony,seededRandom} from '../src/acoustic/arrange.js'
import {requiredBanks} from '../src/acoustic/orchestration.js'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
test('selecting a new genre overrides old text and changes the band and chord progression',()=>{
 const plans=['cumbia','bolero','pasillo','jazz','balada'].map(style=>
   acousticPlan({prompt:'Cumbia',direction:{style,key:'C major'}},17))
 assert.equal(new Set(plans.map(p=>p.lead)).size,5)
 assert.equal(new Set(plans.map(p=>JSON.stringify(genreHarmony(p,16,seededRandom(29))))).size,5)
 for(const p of plans)for(const id of requiredBanks(p))assert.ok(samples[id]?.length,id)
 assert.ok(!requiredBanks(plans[2]).includes('percussion'))
 assert.ok(genreHarmony(plans[1],16,seededRandom(29)).some(c=>c.tones.length>=4))
})
test('published examples keep each band in its own playable multitrack session',()=>{
 for(const [file,lead,trackCount] of [['patio','clarinet',8],['tres','violin',6],['tarde','mutedTrumpet',8],['jazz','vibes',7],['ventana','piano',7]]){
   const read=ext=>readFileSync(new URL('../public/acoustic/'+file+ext,import.meta.url))
   const session=validateProject(JSON.parse(gunzipSync(read('.session.gz'))),{})
   assert.equal(session.tracks[0].instrument,lead)
   assert.equal(session.tracks.length,trackCount)
   assert.ok(session.tracks.every(t=>t.clips.some(c=>c.notes.length>0)))
   assert.equal(read('.mid').readUInt16BE(10),1+trackCount)
 }
})

test('different percussion instruments in a single role get independent strips and notes',()=>{
 const score=[0,1,2,3,4].flatMap(midi=>[0,1].map(bar=>({role:'drums',instrument:'percussion',bar,section:'Estrofa',pan:(midi-2)/5,start:bar*2,length:.1,midi,velocity:.7})))
 const session=validateProject(arrangementSession({id:'split-drums',title:'Percusión'},{bpm:120,pattern:{beats:4}},score),{})
 assert.equal(session.tracks.length,5)
 assert.equal(new Set(session.tracks.map(t=>t.name)).size,5)
 assert.deepEqual(session.tracks.map(t=>t.clips[0].notes[0].pitch),[61,60,82,73,36])
 assert.ok(session.tracks.every(t=>new Set(t.clips.flatMap(c=>c.notes.map(n=>n.pitch))).size===1))
})

import {articulationBank,recordingRegion} from '../src/acoustic/recordings.js'
import regions from '../src/acoustic/regions.json' with {type:'json'}
test('short wind and bow notes select recorded articulations with alternating takes',()=>{
 for(const instrument of ['clarinet','trumpet','violin','flute']){
  const pitch={clarinet:65,trumpet:67,violin:69,flute:76}[instrument],note={pitch,velocity:.8}
  const a=recordingRegion(instrument,note,.18,0),b=recordingRegion(instrument,note,.18,1)
  assert.equal(a.bank,instrument+'-short');assert.equal(a.pitch,pitch);assert.equal(b.pitch,pitch)
  assert.notEqual(a.start,b.start);assert.equal(a.layer,b.layer)
 }
 assert.equal(articulationBank('trombone',1.2),'trombone-sustain')
 assert.equal(articulationBank('guitar',.1),'guitar')
})
test('recorded regions remove measured lead-in without crossing into adjacent recordings',()=>{
 for(const [bank,rows] of Object.entries(regions))for(const r of rows){
  assert.ok(r.trim>=0 && r.trim<r.frames,bank)
  assert.ok(r.gain>0 && r.gain<=2.5,bank)
  assert.ok(r.frames-r.trim>320,bank)
 }
 const clarinet=regions.clarinet
 assert.ok(clarinet.some(r=>r.trim>1600),'slow wind attacks must be compensated')
})
