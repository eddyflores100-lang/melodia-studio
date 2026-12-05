import {placeChannel} from './stage.js'
import {newProject,newTrack,uid} from '../studio/model.js'
import {drumPitches} from './bank.js'

const names={melody:'Melodía',backing:'Acompañamiento',bass:'Contrabajo',drums:'Percusión'}
export function arrangementSession(track,plan,score){
  const project={...newProject(),id:'session-'+track.id,name:track.title,bpm:plan.bpm,meter:plan.pattern.beats,tracks:[]}
  project.master.gainDb=-7
  const beat=60/plan.bpm
  for(const [role,name] of [...new Set([...Object.keys(names),...score.map(n=>n.role)])].map(role=>[role,names[role]||role])){
    const notes=score.filter(n=>n.role===role)
    if(!notes.length)continue
    const part={...newTrack(name,project.tracks.length,'midi'),instrument:notes[0].instrument,...placeChannel(notes[0].instrument,notes[0].pan,role),clips:[]}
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
    project.tracks.push(part)
  }
  return project
}
