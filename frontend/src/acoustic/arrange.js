import { buildPlan } from '../localEngine.js'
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
  const tempo=Number(bpmInText?.[1] || request.bpm || pattern.tempo)
  const bpm=Math.max(45,Math.min(190,tempo))
  const key=request.key || (/melancol|trist|intim|minor|menor/.test(text)?'A minor':/brill|alegr|mayor|major/.test(text)?'D major':undefined)
  const plan=buildPlan({...request,seed,bpm,key})
  const solo=/(?:piano|guitarra|guitar|flauta|flute)\s+sol[oa]|solo\s+(?:de\s+)?(?:piano|guitarra|guitar|flauta|flute)/.test(text)
  const lead=/piano/.test(text)?'piano':/flauta|flute|quena/.test(text)?'flute':/guitarra|guitar/.test(text)?'guitar':style==='cumbia'?'flute':style==='jazz'?'piano':'guitar'
  return {...plan,style,pattern,bpm,lead,solo,backing:lead==='piano'?'piano':'guitar',noDrums:solo || /sin (?:percusion|bateria)|no drums|without drums/.test(text)}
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
export function scoreAcoustic(plan,model){
  const random=seededRandom(plan.seed)
  const {pattern,bpm,rootPc,lead,style}=plan
  const scale=plan.mode==='min'?minor:major
  const origin=rootPc>5?rootPc-12:rootPc
  const beat=60/bpm,bar=pattern.beats
  const count=Math.max(3,Math.floor((plan.durationS-.6)/(bar*beat)))
  const pick=arr=>arr[Math.floor(random()*arr.length)]
  const seedNotes=[0,pick([2,4]),pick([1,3]),pick([2,4,5])]
  const primer=seedNotes.flatMap(d=>[60+scale[d]-46,0,0,1])
  const first=generatePhrase(model,{primer,steps:bar*8,scale,random})
  const second=generatePhrase(model,{primer:first.slice(-16),steps:bar*8,scale,random,temperature:1.04})
  const themes=[phraseNotes(first),phraseNotes(second)]
  const events=[]
  function note(instrument,midi,start,length,velocity,pan){
    events.push({instrument,midi,start:Math.max(0,start*beat+(random()-.5)*.023),
      length:Math.max(.07,length*beat),velocity:Math.max(.1,Math.min(1,velocity*(.94+random()*.12))),pan})
  }
  const degrees=pick([[0,3,4,0],[0,5,3,4],[0,3,1,4],[0,2,3,4]])
  const degreePitch=d=>scale[d%7]+12*Math.floor(d/7)
  for(let n=0;n<count;n++){
    const last=n===count-1,chorus=n>=Math.ceil(count*.52) && !last
    const t=n*bar
    const degree=last?0:n===count-2?4:degrees[(n+(chorus?1:0))%4]
    const chord=[0,2,4].map(interval=>degreePitch(degree+interval)+48+origin)
    if(style==='jazz')chord.push(degreePitch(degree+6)+48+origin)
    const base=36+origin+degreePitch(degree)
    const intensity=last?.65:chorus?.95:n===0?.62:.8
    const backing=plan.solo?lead:plan.backing
    if(backing!=='flute'){
      const times=last?[0]:pattern.strum
      times.forEach((pos,k)=>{
        const arpeggio=!last && (style==='balada' || n===0 && style!=='cumbia')
        const tones=arpeggio?[chord[k%chord.length]]:chord
        const order=k%2?[...tones].reverse():tones
        order.forEach((pitch,idx)=>note(backing,pitch,t+pos+idx*(backing==='guitar'?.038:.014),
          last?bar*1.3:arpeggio?1.6:style==='cumbia'?.4:.8,(arpeggio?.55:.39)*intensity,-.36))
      })
    }
    if(!plan.solo){
      for(const [k,pos] of (last?[0]:pattern.bass).entries())
        note('bass',base+(k%2?7:0),t+pos,last?2.2:.8,(k===0?.83:.62)*intensity,-.06)
    }
    if(!plan.noDrums && !last && (n>0 || style==='cumbia')){
      for(let k=0;k<bar*2;k++){
        const swing=style==='jazz' && k%2 ? .15 : 0
        note('percussion',2,t+k/2+swing,.34,(k%2?.43:.25)*intensity,.55)
      }
      pattern.drums.forEach((pos,k)=>note('percussion',style==='cumbia' && k%2?3:k%2?1:0,t+pos,.55,.50*intensity,.18))
      if(chorus)note('percussion',4,t,.5,.6,-.2)
    }
    if(last){note(lead,60+rootPc+(lead==='flute'?12:0),t+.04,bar*1.2,.8,.12);continue}
    const phrase=themes[chorus?1:0],startTick=(n%2)*bar*4
    for(const melody of phrase){
      if(melody.tick<startTick || melody.tick>=startTick+bar*4)continue
      const pos=(melody.tick-startTick)/4
      let pitch=melody.midi+origin
      // Strong beats anchor a phrase to this bar's harmony; passing notes keep the model's contour.
      if(pos===0 || pos===2){
        const tones=chord.flatMap(x=>[x,x+12,x+24])
        pitch=tones.reduce((a,b)=>Math.abs(b-pitch)<Math.abs(a-pitch)?b:a)
      }
      const lift=lead==='flute' && pitch<66?12:0
      note(lead,pitch+lift,t+pos,Math.min(melody.length,bar-pos)*(.85+random()*.12),(.76+(pos%1===0?.12:0))*intensity,.18)
    }
  }
  return events.sort((a,b)=>a.start-b.start)
}
