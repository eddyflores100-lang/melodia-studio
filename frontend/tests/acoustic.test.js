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
