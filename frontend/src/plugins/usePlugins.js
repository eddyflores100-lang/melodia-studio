import {useCallback,useEffect,useRef,useState} from 'react'
import {collectGpu,submitGpu} from './jobs.js'
import {saveLocalTrack,savePendingTrack,loadLocalTracks} from '../localLibrary.js'
import {gpuPlugins,ownedPlugins} from './providers.js'
import {validateMusicKey} from '../vocalClient.js'

export default function usePlugins(onTrack,onError) {
  const [jobs,setJobs]=useState([])
  const [accounts,setAccounts]=useState([])
  const [selected,setSelected]=useState('')
  const watching=useRef(new Set())
  const attempted=useRef(new Set())
  const latest=useRef(new Map())
  const update=useCallback(job=>{
    latest.current.set(job.id,job)
    setJobs(rows=>[job,...rows.filter(r=>r.id!==job.id)].sort((a,b)=>b.created_at.localeCompare(a.created_at)))
    onTrack(job)
  },[onTrack])
  const forgotten=useRef(new Set())
  const save=useCallback(async job=>{
    if(forgotten.current.has(job.id))return
    if(job.audio_url)await saveLocalTrack(job)
    else job=await savePendingTrack(job)
    update(job)
  },[update])
  const observe=useCallback(async(job,account)=>{
    if(watching.current.has(job.id))return
    watching.current.add(job.id)
    attempted.current.add(job.id)
    try {
      const complete=await collectGpu(job,account,{save})
      if(!latest.current.has(job.id)){URL.revokeObjectURL(complete.audio_url);return}
      await save(complete)
    } catch(error) {
      await save({...(latest.current.get(job.id) || job),status:error.terminal?'failed':'paused',error:error.message})
    } finally {watching.current.delete(job.id)}
  },[save])
  useEffect(()=>{
    let active=true
    loadLocalTracks().then(tracks=>{
      if(active)for(const job of tracks.filter(j=>j._plugin)) {
        if(!latest.current.has(job.id) && !forgotten.current.has(job.id))update(job)
      }
    }).catch(e=>onError(e.message))
    return ()=>{active=false}
  },[update,onError])
  useEffect(()=>{
    for(const job of jobs) {
      const account=accounts.find(a=>a.username===job.account)
      const missingResult=job.status==='completed' && !job.audio_url
      const publicResult=job.plugin_media && gpuPlugins.some(p=>p.id===job.engine && (!job.plugin_host || job.plugin_host===p.host))
      if((job.provider_id || job.plugin_media) && (missingResult || ['queued','paused','downloading'].includes(job.status)) && !attempted.current.has(job.id) && (!job.account || account || publicResult)) {
        observe(job,account).catch(e=>onError(e.message))
      }
    }
  },[jobs,accounts,observe,onError])
  async function connect(value) {
    const token=validateMusicKey('ace-step-hf',value)
    const response=await fetch('https://huggingface.co/api/whoami-v2',{credentials:'omit',redirect:'error',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)})
    if(!response.ok)throw new Error('Hugging Face rechazó la conexión ('+response.status+').')
    const {name:username}=await response.json()
    if(typeof username!=='string' || !username)throw new Error('No se pudo verificar la cuenta.')
    let plugins=[],discoveryError=''
    try {plugins=await ownedPlugins(username,token)} catch(error){discoveryError=error.message}
    setAccounts(rows=>[...rows.filter(a=>a.username!==username),{username,token,plugins,discoveryError}]);setSelected(username)
  }
  const active=accounts.find(a=>a.username===selected)
  return {jobs,owned:active?.plugins || [],discoveryError:active?.discoveryError,accounts:accounts.map(a=>a.username),selected,setSelected,connect,
    disconnect(){setAccounts(rows=>rows.filter(a=>a.username!==selected));setSelected('')},
    submit(task){return submitGpu(task,accounts.find(a=>a.username===selected),{save})},
    resume(job){return observe(job,accounts.find(a=>a.username===job.account))},
    forget(id){forgotten.current.add(id);latest.current.delete(id);setJobs(rows=>rows.filter(j=>j.id!==id))}
  }
}
