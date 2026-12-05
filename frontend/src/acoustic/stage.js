// Pan and distance belong to the source, before it reaches the stereo monitor.
const distance={clarinet:.28,trumpet:.66,mutedTrumpet:.32,trombone:.71,violin:.29,cello:.52,
  guitar:.36,piano:.44,harp:.56,flute:.57,vibes:.62,percussion:.42,claves:.49,cowbell:.69,bass:.18}
export function placeChannel(instrument,originalPan,role){
  const depth=role==='melody'?.22:distance[instrument]??.35
  const pan=instrument==='bass'?0:role==='melody'?-.12:Math.max(-.9,Math.min(.9,originalPan*1.95))
  return {pan,depth,output:'auto',reverb:.035+depth*.16}
}
export function directOutput(track,index,trackCount,outputs){
  if(track.output==='auto')return outputs>2 && outputs>=trackCount?index+1:0
  return Number.isInteger(track.output) && track.output>0 && track.output<=outputs?track.output:0
}

export function spreadSession(project){
  const seats=[-.37,.35,-.22,.42,-.46,.24,.12]
  let seat=0
  return {...project,tracks:project.tracks.map((track,index)=>{
    const position=track.instrument==='bass'?0:seats[seat++%seats.length]
    return {...track,...placeChannel(track.instrument,position,index===0?'melody':track.name)}
  })}
}
