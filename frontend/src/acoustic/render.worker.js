import {loadModel} from './melody.js'
import {acousticPlan,scoreAcoustic} from './arrange.js'
import {arrangementSession} from './session.js'
import {mixAcoustic} from './mix.js'

self.onmessage=async({data:{request,bank}})=>{
  try {
    const plan=acousticPlan({...request,duration_s:Math.max(15,Math.min(120,Number(request.duration_s)||45))},crypto.getRandomValues(new Uint32Array(1))[0])
    const model=await loadModel()
    self.postMessage({stage:'planning',progress:30})
    const score=scoreAcoustic(plan,model)
    const wav=mixAcoustic(score,bank,plan.durationS,f=>self.postMessage({stage:'rendering',progress:45+Math.round(f*50)}))
    const track={id:'local-ensemble-'+crypto.randomUUID(),title:request.prompt.trim().slice(0,90),prompt:request.prompt,
      bpm:plan.bpm,key:plan.key,genre:plan.style,duration_s:plan.durationS,engine:'Ensamble acústico',planner:'musicrnn',seed:plan.seed,
      instrumental:true,status:'completed',stage:'completed',progress:100,created_at:new Date().toISOString(),_local:true,_audioMime:'audio/wav'}
    track.arrangement=arrangementSession(track,plan,score)
    self.postMessage({track,wav},[wav])
  } catch(error){self.postMessage({error:error.message || 'No se pudo preparar el ensamble.'})}
}
