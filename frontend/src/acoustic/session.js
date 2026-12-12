import {balancePart} from './balance.js'
import {placeChannel} from './stage.js'
import {newProject,newTrack,uid} from '../studio/model.js'
import {drumPitches} from './bank.js'

const names={melody:'Melodía',backing:'Acompañamiento',bass:'Contrabajo',drums:'Percusión'}
export function arrangementSession(track,plan,score){
  const project={...newProject(),id:'session-'+track.id,name:track.title,bpm:plan.bpm,meter:plan.pattern.beats,tracks:[]}
  project.master.gainDb=-7
  const beat=60/plan.bpm
  const parts=new Map()
  // A percussion bank is a storage container, not an instrument channel.
  const percussionNames=['Bongó grave','Bongó agudo','Shaker','Güiro','Tambor grave']
  for(const n of score){
    const key=[n.role,n.instrument,n.instrument==='percussion'?n.midi:''].join(':')
    if(!parts.has(key))parts.set(key,[])
    parts.get(key).push(n)
  }
  const order=Object.keys(names)
  const sorted=[...parts.values()].sort((a,b)=>(order.includes(a[0].role)?order.indexOf(a[0].role):99)-(order.includes(b[0].role)?order.indexOf(b[0].role):99))
  for(const notes of sorted){
    const first=notes[0],role=first.role
    const name=role==='drums' && first.instrument==='percussion'?percussionNames[first.midi]:names[role]||role
    const part={...newTrack(name,project.tracks.length,'midi'),instrument:first.instrument,...placeChannel(first.instrument,first.pan,role),clips:[]}
    let clip,group
    for(const n of notes){
      const block=n.section+'-'+Math.floor(n.bar/4)
      if(block!==group){
        group=block
        clip={id:uid(),name:n.section,start:Math.min(n.start,n.bar*project.meter*beat),beats:.25,notes:[]}
        part.clips.push(clip)
      }
      const pos=(n.start-clip.start)/beat,length=n.length/beat
      clip.notes.push({id:uid(),pitch:n.instrument==='percussion'?drumPitches[n.midi]:n.midi,beat:pos,length,velocity:n.velocity})
      clip.beats=Math.max(clip.beats,pos+length)
    }
    project.tracks.push(balancePart(part,project.tracks.length))
  }
  return project
}
