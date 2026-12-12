// Recorded attacks and releases have different lifetimes. Percussion is allowed
// to ring; winds release with the breath and plucked strings retain their decay.
const releases={piano:.38,guitar:.3,bass:.17,harp:.48,vibes:.55,violin:.21,cello:.26,
  flute:.13,clarinet:.12,trumpet:.1,mutedTrumpet:.12,trombone:.14}
const struck=new Set(['percussion','claves','cowbell'])
export const releaseTime=instrument=>struck.has(instrument)?1.1:releases[instrument]??.12
export function envelopePoints(instrument,velocity,hold,available){
  if(struck.has(instrument))return [[0,0],[Math.min(.002,available/4),1],[Math.max(.002,available-.035),1],[available,0]]
  const end=Math.min(available,hold+releaseTime(instrument))
  // Dynamics and breath already exist in the recording. Repeated synthetic
  // swells erased the identity of short winds and bowed notes.
  const attack=Math.min(.003,hold*.2)
  const points=[[0,0],[attack,1],[hold,1]]
  if(end>hold)points.push([hold+(end-hold)*.55,.35])
  points.push([end,0])
  // Short source recordings must fade before the next packed sample begins.
  return points.filter(([t])=>t<end).concat([[end,0]])
}
export function envelopeAt(points,at){
  if(at<0 || at>=points.at(-1)[0])return 0
  for(let i=1;i<points.length;i++)if(at<=points[i][0]){
    const [a,x]=points[i-1],[b,y]=points[i]
    return x+(y-x)*(at-a)/Math.max(.000001,b-a)
  }
  return 0
}
