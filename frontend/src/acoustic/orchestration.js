// Chord symbols are written in C major or A minor and transposed to the session key.
export const ensembles={
  cumbia:{lead:'clarinet',backing:'piano',label:'Cumbia de orquesta',extras:['trumpet','trombone','percussion','cowbell'],
    major:['C F C G7 C Am Dm G7','C G7 F C F Dm G7 C'],minor:['Am E7 Am Dm F C E7 Am','Am Dm Am E7 C G7 E7 Am']},
  bolero:{lead:'mutedTrumpet',backing:'guitar',label:'Bolero de salón',extras:['piano','vibes','percussion','claves'],
    major:['Cmaj7 Am7 Dm9 G7 Em7 A7 Dm7 G9','C6 C#dim7 Dm7 G7 Em7 A7 Dm9 G7'],minor:['Am9 Dm7 G7 Cmaj7 Fmaj7 Bm7b5 E7 Am6','Am6 A7 Dm9 G7 Cmaj7 Bm7b5 E7 Am']},
  pasillo:{lead:'violin',backing:'guitar',label:'Pasillo de cuerdas',extras:['harp','cello','flute'],
    major:['C E7 Am C7 F Dm G7 C','C G7 C A7 Dm F G7 C'],minor:['Am E7 Am A7 Dm Am E7 Am','Am C G7 C Dm Am E7 Am']},
  jazz:{lead:'vibes',backing:'piano',label:'Jazz de cámara',extras:['clarinet','mutedTrumpet','percussion'],
    major:['Dm9 G13 Cmaj9 A7 Dm7 G9 Em7 A7','Cmaj9 A7 Dm9 G13 Em7 A7 Dm7 G7'],minor:['Bm7b5 E7 Am9 Am6 Dm9 G13 Cmaj7 E7','Am9 D7 Dm9 G13 Cmaj9 Bm7b5 E7 Am6']},
  balada:{lead:'piano',backing:'guitar',label:'Balada de cámara',extras:['violin','cello','harp','percussion'],
    major:['Cadd9 G Am7 Fmaj7 Dm7 Am Gsus4 G','Cmaj7 Em7 Fadd9 G Am7 F Dm G'],minor:['Am9 Fmaj7 Cadd9 G Dm7 Am F E7','Am Em7 Fadd9 C Dm7 F E7 Am']}
}
export function requiredBanks(plan){
  const names=[plan.lead]
  if(!plan.solo)names.push(plan.backing,'bass',...ensembles[plan.style].extras)
  return [...new Set(names)].filter(n=>!plan.noDrums || !['percussion','cowbell','claves'].includes(n))
}
const pitchNear=(tones,target)=>{
  const choices=tones.flatMap(pc=>[pc+36,pc+48,pc+60,pc+72,pc+84])
  return choices.reduce((a,b)=>Math.abs(b-target)<Math.abs(a-target)?b:a)
}
export function addOrchestration({style,n,section,chord,next,note,groove,hits,noDrums}){
  const last=section==='Cierre',intro=section==='Entrada',lift=section==='Estribillo',bridge=section==='Puente'
  const voice=(i,reg,c=chord)=>pitchNear([c.tones[i%c.tones.length]],reg)
  // Leave space around the head. Responses enter at the tail of a phrase.
  const answer=n%2===1 && !last && !bridge
  function drums(role,id,times,hold,level,pan,instrument='percussion'){
    if(noDrums || last)return
    times.forEach((p,i)=>{
      const nearest=hits.reduce((a,b)=>Math.abs(a[0]-p)<Math.abs(b[0]-p)?a:b,hits[0])
      const push=nearest?Math.max(-.065,Math.min(.065,nearest[0]-p))*groove:0
      const touch=nearest?.[2]??90
      note(role,instrument,id,p+push,hold,level*(.74+.26*touch/110)*(i%2?.87:1),pan)
    })
  }
  if(style==='cumbia'){
    if(!bridge){
      const stabs=last?[0]:lift?[.5,1.75,3.25]:answer?[2.5,3.25]:intro?[0]:[1.5]
      stabs.forEach((p,i)=>{
        note('Trompeta · llamadas','trumpet',voice(i%2?2:1,74),p,last?1.5:i===0?.42:.28,.71,-.20)
        note('Trombón · contratiempos','trombone',voice(i%2?1:0,52),p+.026,last?1.1:.32,.67,.26)
      })
    }
    drums('Güiro',3,[.5,1.5,2.5,3.5],.28,.69,.35)
    drums('Tambor grave',4,bridge?[0]:[0,2,3.5],.43,.86,-.12)
    if(!intro)drums('Cencerro',56,lift?[0,1,1.5,2,3,3.5]:[1,3],.28,.50,.48,'cowbell')
  }else if(style==='bolero'){
    if(!intro && !last){
      const pairs=bridge?[0]:[.75,2.5]
      for(const p of pairs)for(const [i,reg] of [[1,58],[chord.tones.length-1,67]])note('Piano · respuestas','piano',voice(i,reg),p,bridge?1.8:.85,.47,-.46)
    }
    if(answer||last)for(const [i,p] of (last?[0]:[2.5,3.25,3.75]).entries())
      note('Vibráfono · remates','vibes',voice(i===2?1:2-i,75,i===2?next:chord),p,last?2:.68,.51,.47)
    drums('Bongó grave',0,[0,1.5,3],.36,.57,-.19)
    drums('Bongó agudo',1,answer?[.75,2,2.75,3.5,3.75]:[.75,2,3.5],.24,.51,.14)
    if(!bridge)drums('Claves',75,n%2?[1,2]:[0,1.5,3],.19,.48,.44,'claves')
  }else if(style==='pasillo'){
    const arpeggio=last?[0]:n%2?[0,.5,1,1.5,2.5]:[0,.5,1.5,2]
    arpeggio.forEach((p,i)=>note('Arpa · arpegios','harp',voice(i,60+i*2),p,last?2.5:.99,.62,-.48))
    note('Violonchelo · contracanto','cello',voice(n%2?1:2,52),0,last?2.7:1.6,.64,.28)
    if(answer)note('Violonchelo · contracanto','cello',voice(1,54,next),2,.86,.54,.28)
    if(answer||lift||last)for(const [i,p] of (last?[0]:[1.5,2.25]).entries())
      note('Flauta · respuesta','flute',voice(i+1,77),p,last?1.75:.52,.57,.46)
  }else if(style==='jazz'){
    if(answer||bridge)for(const [i,p] of [1+2/3,2.5,3+2/3].entries())
      note('Clarinete · respuesta','clarinet',voice(i+1,65+i*2),p,.44,.69,-.24)
    if(lift||last)note('Sordina · fondo','mutedTrumpet',voice(1,66),last?0:1+2/3,last?2.4:1.42,.57,.29)
    drums('Pulso de shaker',2,[0,1,1+2/3,2,3,3+2/3],.27,.5,.38)
    drums('Cajón',4,[1,3],.26,.42,-.15)
  }else{
    note('Violonchelo · pedal','cello',voice(0,49),0,last?3.5:2.6,.52,-.18)
    if(!intro)note('Violín · arco','violin',voice(n%2?1:2,71),bridge?1:0,last?3:2.8,.45,.35)
    if(answer||lift)for(const [i,p] of [2,2.5,3,3.5].entries())note('Arpa · enlace','harp',voice(i,64+i*2),p,.85,.48,-.48)
    if(lift)drums('Cajón suave',4,[0,2],.33,.42,-.12)
  }
}
