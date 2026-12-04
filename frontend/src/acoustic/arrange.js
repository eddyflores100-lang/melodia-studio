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
  const style=/cumbia|tropical/.test(text)?'cumbia':/pasillo|vals|waltz|3\/4/.test(text)?'pasillo':/bolero|son cubano/.test(text)?'bolero':/jazz|swing|bossa/.test(text)?'jazz':'balada'
  const pattern=styles[style]
  const bpmInText=text.match(/\b(\d{2,3})\s*bpm\b/)
  const tempo=Number(request.direction?.tempo || bpmInText?.[1] || request.bpm || pattern.tempo)
  const bpm=Math.max(45,Math.min(190,tempo))
  const key=request.direction?.key || request.key || (/melancol|trist|intim|minor|menor/.test(text)?'A minor':/brill|alegr|mayor|major/.test(text)?'D major':undefined)
  const plan=buildPlan({...request,seed,bpm,key})
  const solo=/(?:piano|guitarra|guitar|flauta|flute)\s+sol[oa]|solo\s+(?:de\s+)?(?:piano|guitarra|guitar|flauta|flute)/.test(text)
  const lead=request.direction?.lead || (/piano/.test(text)?'piano':/flauta|flute|quena/.test(text)?'flute':/guitarra|guitar/.test(text)?'guitar':style==='cumbia'?'flute':style==='jazz'?'piano':'guitar')
  return {...plan,style,pattern,bpm,lead,solo,groove:Number(request.direction?.groove ?? 75)/100,chords:parseChords(request.direction?.chords),backing:lead==='piano'?'piano':'guitar',noDrums:solo || /sin (?:percusion|bateria)|no drums|without drums/.test(text)}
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
const shapes={'':[0,4,7],m:[0,3,7],'7':[0,4,7,10],maj7:[0,4,7,11],m7:[0,3,7,10],dim:[0,3,6],sus4:[0,5,7]}
export function parseChords(text=''){
  if(!text.trim())return []
  return text.trim().split(/[\s,|]+/).filter(Boolean).map(name=>{
    const match=/^([A-G])([#b]?)(maj7|m7|m|7|dim|sus4)?$/i.exec(name)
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
export function scoreAcoustic(plan,model){
  const random=seededRandom(plan.seed),pick=values=>values[Math.floor(random()*values.length)]
  const {pattern,bpm,rootPc,lead,style,groove}=plan,bar=pattern.beats,beat=60/bpm
  const count=Math.max(2,Math.floor((plan.durationS-.35)/(bar*beat)))
  const scale=plan.mode==='min'?minor:major
  const origin=rootPc>5?rootPc-12:rootPc
  const primer=[0,pick([2,4]),pick([1,3]),pick([2,4,5])].flatMap(d=>[60+scale[d]-46,0,0,1])
  const line=generatePhrase(model,{primer,steps:bar*16,scale,random})
  const reply=generatePhrase(model,{primer:line.slice(-16),steps:bar*16,scale,random,temperature:1.01})
  const themes=[phraseNotes(line),phraseNotes(reply)]
  const degrees=pick([[0,3,4,0],[0,5,3,4],[0,3,1,4],[0,2,3,4]])
  const harmony=Array.from({length:count},(_,i)=>{
    if(plan.chords.length)return plan.chords[i%plan.chords.length]
    const d=i===count-1?0:i===count-2?4:degrees[(i+(sectionAt(i,count)==='Puente'?2:0))%4]
    return {root:(rootPc+scale[d])%12,tones:(style==='jazz'?[0,2,4,6]:[0,2,4]).map(j=>(rootPc+scale[(d+j)%7])%12)}
  })
  const events=[],grooveOffset=Math.floor(random()*4)
  let previous=[],phraseBar=0,priorSection=''
  for(let n=0;n<count;n++){
    const section=sectionAt(n,count),last=section==='Cierre',intro=section==='Entrada',bridge=section==='Puente',lift=section==='Estribillo'
    phraseBar=section===priorSection?phraseBar+1:0
    priorSection=section
    const chord=harmony[n],next=harmony[Math.min(n+1,count-1)],tones=voicing(chord.tones,previous)
    previous=tones
    const strength=last?.73:intro?.67:bridge?.68:lift?.98:.84
    function note(role,instrument,midi,pos,length,velocity,pan){
      const breath=(Math.sin((n+pos/bar)*Math.PI/2)*.019+(role==='melody'?.018:0))*groove
      const start=Math.max(0,(n*bar+pos)*beat+breath)
      events.push({role,section,bar:n,instrument,midi,start,length:Math.max(.055,Math.min(plan.durationS-start,length*beat)),
        velocity:Math.min(.98,Math.max(.08,velocity*strength)),pan})
    }
    const backing=plan.solo?lead:plan.backing
    if(backing!=='flute'){
      const arp=intro||bridge||style==='balada'
      const rhythm=last?[0]:pattern.strum
      rhythm.forEach((pos,k)=>{
        if(bridge && k%2)return
        const seq=arp&&!last?[tones[(k+(n%2))%tones.length]]:k%2?[...tones].reverse():tones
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
    if(!plan.noDrums&&!last&&(!intro||style==='cumbia')){
      const hits=grooves[style][(n+grooveOffset)%4]
      for(const [played,drum,v] of hits){
        if((intro||bridge) && (drum!==2 || v<50))continue
        const grid=Math.round(played*4)/4,pos=grid+(played-grid)*groove
        const drumId=style==='cumbia' && drum===2 && Math.floor(pos)%2===1?3:drum
        note('drums','percussion',drumId,pos,.39,(.24+.60*v/127)*(drum===2?.76:1),drum===2?.45:.14)
      }
    }
    if(last){
      note('melody',lead,near([60+chord.root,72+chord.root],lead==='flute'?77:67),.055,bar*.91,.84,.16)
      continue
    }
    const theme=themes[lift||bridge?1:0],slot=phraseBar%4
    const phrase=theme.filter(m=>Math.floor(m.tick/(bar*4))===slot)
    phrase.forEach((m,k)=>{
      const pos=m.tick/4-slot*bar
      if((intro && pos<bar/2)||(bridge && k%2===1)||(slot===3 && pos>bar-.8))return
      let pitch=m.midi+origin
      if(lift && phraseBar>=4)pitch+=scale[2]
      const strong=pos===0 || pos===bar-1 || (slot===3 && k===phrase.length-1)
      const allowed=strong?chord.tones:scale.map(s=>(rootPc+s)%12)
      const low=lead==='flute'?66:57
      pitch=near(Array.from({length:26},(_,i)=>i+low).filter(p=>allowed.includes(p%12)),pitch+(lead==='flute'?5:0))
      const breath=k===phrase.length-1?.78:.94
      note('melody',lead,pitch,pos,Math.min(m.length,bar-pos)*breath,(.71+.16*Math.sin(Math.PI*(k+1)/(phrase.length+1)))*(strong?1.05:.95),.16)
    })
  }
  return events.sort((a,b)=>a.start-b.start)
}
