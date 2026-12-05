// Recorded attacks and releases have different lifetimes. Percussion is allowed
// to ring; winds release with the breath and plucked strings retain their decay.
const releases={piano:.38,guitar:.3,bass:.17,harp:.48,vibes:.55,violin:.21,cello:.26,
  flute:.13,clarinet:.12,trumpet:.1,mutedTrumpet:.12,trombone:.14}
const struck=new Set(['percussion','claves','cowbell'])
export const releaseTime=instrument=>struck.has(instrument)?1.1:releases[instrument]??.12
export function envelopePoints(instrument,velocity,hold,available){
  if(struck.has(instrument))return [[0,0],[Math.min(.002,available/4),1],[Math.max(.002,available-.035),1],[available,0]]
  const end=Math.min(available,hold+releaseTime(instrument))
  const bowed=['violin','cello'].includes(instrument),wind=['flute','clarinet','trumpet','mutedTrumpet','trombone'].includes(instrument)
  const attack=Math.min(hold*.2,bowed?.065:wind?.024:.003)
  const points=[[0,0],[attack,wind||bowed?.86:1]]
  if(wind||bowed){points.push([hold*.46,1.02+.11*velocity],[hold*.88,.84],[hold,.78])}
  else points.push([hold,.9])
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
