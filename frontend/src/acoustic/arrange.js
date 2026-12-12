import {ensembles,addOrchestration} from './orchestration.js'
import { buildPlan } from '../localEngine.js'
import grooves from './grooves.json' with {type:'json'}
import { generatePhrase } from './melody.js'

export function seededRandom(seed){
  let state=seed>>>0
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
}
const styles={
  cumbia:{beats:4,tempo:96,strum:[.5,1.5,2.5,3.5],bass:[0,1.5,3],drums:[0,1.5,2,3.75]},
  pasillo:{beats:3,tempo:118,strum:[1,2],bass:[0,2.5],drums:[0,2]},
  bolero:{beats:4,tempo:84,strum:[0,.75,1.5,2.5,3.25],bass:[0,2.5],drums:[.75,1.5,2.75,3.5]},
  jazz:{beats:4,tempo:108,strum:[0,1.67,3],bass:[0,1,2,3],drums:[1,3]},
  balada:{beats:4,tempo:76,strum:[0,.5,1.5,2,3],bass:[0,2],drums:[1,3]}
}
const major=[0,2,4,5,7,9,11],minor=[0,2,3,5,7,8,10]
export function acousticPlan(request,seed){
  const text=(request.genre+' '+request.prompt+' '+(request.mood||'')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  const detected=/cumbia|tropical/.test(text)?'cumbia':/pasillo|vals|waltz|3\/4/.test(text)?'pasillo':/bolero|son cubano/.test(text)?'bolero':/jazz|swing|bossa/.test(text)?'jazz':'balada'
  const requestedStyle=request.direction?.style || String(request.genre||'').toLowerCase()
  const style=Object.hasOwn(ensembles,requestedStyle)?requestedStyle:detected
  const pattern=styles[style]
  const bpmInText=text.match(/\b(\d{2,3})\s*bpm\b/)
  const tempo=Number(request.direction?.tempo || bpmInText?.[1] || request.bpm || pattern.tempo)
  const bpm=Math.max(45,Math.min(190,tempo))
  const key=request.direction?.key || request.key || (/melancol|trist|intim|minor|menor/.test(text)?'A minor':/brill|alegr|mayor|major/.test(text)?'D major':style==='pasillo'?'A minor':style==='bolero'?'G major':style==='cumbia'?'D major':undefined)
  const plan=buildPlan({...request,seed,bpm,key})
  const leadWords={mutedTrumpet:/sordina|muted trumpet/,trumpet:/trompeta|trumpet/,trombone:/trombon/,clarinet:/clarinet/,violin:/violin/,cello:/chelo|cello/,harp:/arpa|harp/,vibes:/vibraf|vibraph/,piano:/piano/,flute:/flauta|flute|quena/,guitar:/guitarra|guitar/}
  const lead=request.direction?.lead || Object.keys(leadWords).find(k=>leadWords[k].test(text)) || ensembles[style].lead
  const solo=/\bsolo (?:de |of )?(?:piano|guitar|flauta|flute|violin|clarinet|arpa|harp|trompeta|cello|vibraf)|(?:piano|guitarra|guitar|flauta|flute|violin|clarinete|arpa|trompeta|cello|vibrafono) sol[oa]\b/.test(text)
  return {...plan,style,pattern,bpm,lead,solo,groove:Number(request.direction?.groove ?? 75)/100,chords:parseChords(request.direction?.chords),backing:ensembles[style].backing,noDrums:solo || /sin (?:percusion|bateria)|no drums|without drums/.test(text)}
}
function phraseNotes(tokens) {
  const notes=[]
  let open=null
  for(let tick=0;tick<=tokens.length;tick++){
    const token=tick===tokens.length?1:tokens[tick]
    if(token===0)continue
    if(open){open.length=(tick-open.tick)/4;notes.push(open);open=null}
    if(token>1)open={tick,midi:token+46}
  }
  return notes
}
const pitchClass={C:0,D:2,E:4,F:5,G:7,A:9,B:11}
const shapes={'':[0,4,7],m:[0,3,7],'7':[0,4,7,10],maj7:[0,4,7,11],m7:[0,3,7,10],dim:[0,3,6],sus4:[0,5,7],'6':[0,4,7,9],m6:[0,3,7,9],dim7:[0,3,6,9],m7b5:[0,3,6,10],add9:[0,4,7,14],maj9:[0,4,7,11,14],m9:[0,3,7,10,14],'9':[0,4,7,10,14],'13':[0,4,7,10,21]}
export function parseChords(text=''){
  if(!text.trim())return []
  return text.trim().split(/[\s,|]+/).filter(Boolean).map(name=>{
    const match=/^([A-G])([#b]?)(maj9|maj7|m7b5|dim7|add9|m9|m7|m6|m|13|9|7|6|dim|sus4)?$/i.exec(name)
    if(!match)throw new Error('Acorde desconocido «'+name+'». Prueba Am Dm E7 Am.')
    const root=(pitchClass[match[1].toUpperCase()]+(match[2]==='#'?1:match[2]==='b'?-1:0)+12)%12
    return {root,tones:shapes[(match[3]||'').toLowerCase()].map(i=>(root+i)%12)}
  })
}
function sectionAt(bar,total){
  if(bar===total-1)return 'Cierre'
  if(bar===0 || (total>=16 && bar===1))return 'Entrada'
  if(total>=14 && bar>=Math.floor(total*.66) && bar<Math.floor(total*.8))return 'Puente'
  return bar>=Math.floor(total*.48)?'Estribillo':'Estrofa'
}
function near(pitches,target){
  return pitches.reduce((best,n)=>Math.abs(n-target)<Math.abs(best-target)?n:best)
}
function voicing(tones,previous){
  const all=Array.from({length:29},(_,i)=>44+i).filter(p=>tones.includes(p%12))
  const choices=all.map(low=>all.filter(p=>p>=low).slice(0,tones.length)).filter(c=>c.length===tones.length)
  const cost=c=>c.reduce((sum,p,i)=>sum+Math.abs(p-(previous[i]??(49+i*4))),0)
  return choices.reduce((best,c)=>cost(c)<cost(best)?c:best)
}
export function genreHarmony(plan,count,random){
  if(plan.chords.length)return Array.from({length:count},(_,n)=>plan.chords[n%plan.chords.length])
  const minorKey=plan.mode==='min',profile=ensembles[plan.style]
  const charts=profile[minorKey?'minor':'major']
  const first=Math.floor(random()*charts.length),offset=(plan.rootPc-(minorKey?9:0)+12)%12
  const sequence=i=>parseChords(charts[i]).map(c=>({root:(c.root+offset)%12,tones:c.tones.map(pc=>(pc+offset)%12)}))
  const verse=sequence(first),chorus=sequence((first+1)%charts.length)
  const tonic=parseChords(minorKey?'Am':'C')[0],dominant=parseChords(minorKey?'E7':'G7')[0]
  const transpose=c=>({root:(c.root+offset)%12,tones:c.tones.map(p=>(p+offset)%12)})
  return Array.from({length:count},(_,n)=>{
    if(n===count-1)return transpose(tonic)
    if(n===count-2)return transpose(dominant)
    const section=sectionAt(n,count)
    return (section==='Estribillo'?chorus:verse)[(n+(section==='Puente'?3:0))%verse.length]
  })
}
// The network supplies contour; the band supplies articulation, pickups and rests.
const phrasing={
  cumbia:[[0,.5,1.5,2.75,3.5],[.5,1.25,2,3],[0,.75,1.5,2.5,3.5],[.5,1.5,2.75]],
  bolero:[[.5,1.75,3],[0,1.5,2.75],[.75,2,3.5],[0,1.25]],
  pasillo:[[0,.75,1.5,2.5],[0,1,1.5,2],[.5,1.25,2.25],[0,.5,1.5]],
  jazz:[[0,1+2/3,2.5,3+2/3],[2/3,1.5,2+2/3],[0,1,1+2/3,3],[2/3,2,3+2/3]],
  balada:[[0,1.5,3],[.5,2],[0,1,2.75],[0,2]]
}
export function scoreAcoustic(plan,model){
  const random=seededRandom(plan.seed),pick=values=>values[Math.floor(random()*values.length)]
  const touch=seededRandom(plan.seed^0x7f4a7c15)
  const {pattern,bpm,rootPc,lead,style,groove}=plan,bar=pattern.beats,beat=60/bpm
  const count=Math.max(2,Math.floor((plan.durationS-.35)/(bar*beat)))
  const scale=plan.mode==='min'?minor:major
  const origin=rootPc>5?rootPc-12:rootPc
  const primer=[0,pick([2,4]),pick([1,3]),pick([2,4,5])].flatMap(d=>[60+scale[d]-46,0,0,1])
  const line=generatePhrase(model,{primer,steps:bar*16,scale,random})
  const reply=generatePhrase(model,{primer:line.slice(-16),steps:bar*16,scale,random,temperature:1.01})
  const themes=[phraseNotes(line),phraseNotes(reply)]
  const harmony=genreHarmony(plan,count,random)
  const events=[],grooveOffset=Math.floor(random()*4)
  let previous=[],phraseBar=0,priorSection=''
  for(let n=0;n<count;n++){
    const section=sectionAt(n,count),last=section==='Cierre',intro=section==='Entrada',bridge=section==='Puente',lift=section==='Estribillo'
    phraseBar=section===priorSection?phraseBar+1:0
    priorSection=section
    const chord=harmony[n],next=harmony[Math.min(n+1,count-1)]
    // Bass carries the root; extended chords leave room between the guide tones.
    const upper=chord.tones.length>4?[chord.tones[1],chord.tones[3],chord.tones[4]]:chord.tones
    const tones=voicing(upper,previous)
    previous=tones
    const strength=last?.73:intro?.67:bridge?.68:lift?.98:.84
    function note(role,instrument,midi,pos,length,velocity,pan){
      const breath=(Math.sin((n+pos/bar)*Math.PI/2)*.019+(role==='melody'?.018:0))*groove
      const drift=(touch()-.5)*(role==='bass'?.008:.016)*groove
      const start=Math.max(0,(n*bar+pos)*beat+breath+drift)
      const articulation=1+(touch()-.5)*.12*groove
      events.push({role,section,bar:n,instrument,midi,start,length:Math.max(.055,Math.min(plan.durationS-start,length*beat*articulation)),
        velocity:Math.min(.98,Math.max(.08,velocity*strength*(1+(touch()-.5)*.12*groove))),pan})
    }
    const backing=plan.solo?lead:plan.backing
    if(!plan.solo || ['piano','guitar','harp','vibes'].includes(lead)){
      const arp=intro||bridge||style==='balada'
      const rhythm=last?[0]:pattern.strum
      rhythm.forEach((pos,k)=>{
        if(bridge && k%2)return
        const picking=style==='bolero' && !last
        const seq=picking?(k%3===0?[tones[0],tones.at(-1)]:[tones[k%tones.length]]):arp&&!last?[tones[(k+(n%2))%tones.length]]:k%2?[...tones].reverse():tones
        seq.forEach((p,j)=>note('backing',backing,p,pos+j*(backing==='guitar'?.032:.011),last?bar:arp?1.3:lift?.44:.72,
          (arp?.56:.46)*(1-.075*j)*(k%2?.88:1),-.34))
      })
    }
    if(!plan.solo){
      const base=36+chord.root
      const rhythm=last||bridge?[0]:pattern.bass
      rhythm.forEach((p,k)=>{
        const walking=style==='jazz',approach=k===rhythm.length-1 && k>0 && n%2===1
        const pitch=approach?near([35+next.root,47+next.root],base):k===0?base:walking?near(tones,base+6):near([base-5,base+7],40)
        note('bass','bass',pitch,p,last?bar-.15:Math.min(1.4,(rhythm[k+1]??bar)-p)*.86,k===0?.83:.65,-.06)
      })
    }
    if(!plan.solo)addOrchestration({style,n,section,chord,next,note,groove,hits:grooves[style][(n+grooveOffset)%4],noDrums:plan.noDrums})
    if(last){
      note('melody',lead,near([60+chord.root,72+chord.root],lead==='flute'?77:67),.055,bar*.91,.84,.16)
      continue
    }
    const theme=themes[lift||bridge?1:0],slot=phraseBar%4
    const phrase=theme.filter(m=>Math.floor(m.tick/(bar*4))===slot)
    const rhythm=phrasing[style][(slot+(lift?1:0))%4]
    const contour=phrase.length?phrase:theme
    rhythm.forEach((pos,k)=>{
      if((bridge && k%2===1)||(intro && n>0 && k===0))return
      const m=contour[Math.min(contour.length-1,Math.floor(k*contour.length/rhythm.length))]
      let pitch=(m?.midi??(60+scale[(slot+k)%7]))+origin
      if(lift && phraseBar>=4)pitch+=scale[2]
      const strong=pos===0 || pos===bar-1 || (slot===3 && k===rhythm.length-1)
      const allowed=strong?chord.tones:scale.map(s=>(rootPc+s)%12)
      const low=lead==='flute'?66:lead==='cello'||lead==='trombone'?48:57
      const high={trombone:65,cello:64,trumpet:77,mutedTrumpet:81,clarinet:82,flute:88}[lead]??82
      pitch=near(Array.from({length:Math.max(1,high-low+1)},(_,i)=>i+low).filter(p=>allowed.includes(p%12)),pitch+(lead==='flute'?5:0))
      const breath=style==='cumbia'?.66:style==='jazz'?.79:k===rhythm.length-1?.87:.97
      note('melody',lead,pitch,pos,((rhythm[k+1]??bar)-pos)*breath,(.71+.16*Math.sin(Math.PI*(k+1)/(rhythm.length+1)))*(strong?1.05:.95),.16)
    })
  }
  return events.sort((a,b)=>a.start-b.start)
}
