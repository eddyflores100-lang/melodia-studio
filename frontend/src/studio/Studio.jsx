import {spreadSession} from '../acoustic/stage.js'
import React, { useEffect, useRef, useState } from 'react'
import Icon from '../components/Icons.jsx'
import { absUrl } from '../api.js'
import { newProject, newTrack, addAudio, editTrack, editClip, splitClip, clipDuration, projectDuration, hasAudio, clamp, uid, formatTime, MAX_TRACKS, MAX_SAMPLES } from './model.js'
import { StudioAudioEngine, renderMix } from './audioEngine.js'
import { saveAssets, saveProject, loadProject, listProjects, serializeProject, deserializeProject } from './storage.js'
import { exportStems } from './stemExport.js'
import { encodeWav, encodeArrangementMidi, download } from './formats.js'
import { studioT } from './strings.js'
import Timeline from './Timeline.jsx'
import NowPlaying from './NowPlaying.jsx'
import Mixer from './Mixer.jsx'
import PianoRoll from './PianoRoll.jsx'
import Inspector from './Inspector.jsx'
import ExportDialog from './ExportDialog.jsx'
import './studio.css'

const emptyMeters=()=>({master:[0,0],tracks:{},spectrum:new Uint8Array(512)})
const safeName=name=>String(name || 'MelodIA').replace(/[^\p{L}\p{N}._-]+/gu,'-').slice(0,100)

function Spectrum({values}) {
  const canvas=useRef(null)
  useEffect(()=>{const element=canvas.current,context=element?.getContext('2d');if(!context)return;context.clearRect(0,0,320,64);context.fillStyle='#8fc8b2';for(let i=0;i<64;i++){const index=Math.floor((i/64)**2*(values.length-1)),height=values[index]/255*60;context.fillRect(i*5,64-height,3,height)}},[values])
  return <canvas ref={canvas} width={320} height={64} className="daw-spectrum" aria-label="Master FFT"/>
}

export default function Studio({page,onNavigate,visible,lang,importRequest,onExport,onCreateAi}) {
  const s=studioT(lang),[project,setProject]=useState(newProject),[assets,setAssets]=useState({}),[ready,setReady]=useState(false)
  const [selected,setSelected]=useState(()=>({trackId:project.tracks[0]?.id,clipId:null})),[zoom,setZoom]=useState(26)
  const [position,setPosition]=useState(0),[playing,setPlaying]=useState(false),[meters,setMeters]=useState(emptyMeters),[metronome,setMetronome]=useState(false)
  const [busy,setBusy]=useState(false),[recording,setRecording]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[saved,setSaved]=useState(false),[sessions,setSessions]=useState([])
  const [exportOpen,setExportOpen]=useState(false),[rendering,setRendering]=useState(false),[renderError,setRenderError]=useState(''),[dragging,setDragging]=useState(false),[historyTick,setHistoryTick]=useState(0)
  const engine=useRef(null),projectRef=useRef(project),assetsRef=useRef(assets),positionRef=useRef(0),selectedRef=useRef(selected),history=useRef({past:[],future:[]}),recorder=useRef(null),stream=useRef(null),recordStart=useRef(0),recordClock=useRef(0),recordLimit=useRef(null),importedRequest=useRef(null),mounted=useRef(true)
  const audioInput=useRef(null),projectInput=useRef(null),visibleRef=useRef(visible)
  visibleRef.current=visible
  if(!engine.current)engine.current=new StudioAudioEngine()
  projectRef.current=project;assetsRef.current=assets;selectedRef.current=selected
  const track=project.tracks.find(t=>t.id===selected.trackId),clip=track?.clips.find(c=>c.id===selected.clipId)
  const view = page === 'piano' ? 'piano' : page === 'mixer' ? 'mixer' : 'arrange'
  const setView = next => onNavigate(next === 'arrange' ? 'studio' : next)
  useEffect(() => {
    if (page !== 'piano') return
    const piano = project.tracks.find(item => item.id === selected.trackId && item.type === 'midi')
      || project.tracks.find(item => item.type === 'midi')
    if (piano && (selected.trackId !== piano.id || !selected.clipId))
      select(piano.id, piano.clips[0]?.id)
  }, [page, ready, project.id])
  useEffect(() => { setExportOpen(page === 'master') }, [page])
  function closeExport() {
    setExportOpen(false)
    if (page === 'master') onNavigate('studio')
  }
  function checkpoint(){const h=history.current;h.past.push(projectRef.current);if(h.past.length>60)h.past.shift();h.future=[];setHistoryTick(v=>v+1)}
  function commit(value,remember=true){if(remember)checkpoint();const next=typeof value==='function'?value(projectRef.current):value;projectRef.current=next;setProject(next);setSaved(false)}
  function select(trackId,clipId){setSelected({trackId,clipId:clipId || null})}
  function change(trackId,clipId,patch,remember=true){commit(p=>clipId?editClip(p,trackId,clipId,patch):editTrack(p,trackId,patch),remember)}
  function fail(cause){if(mounted.current)setError(String(cause.message || cause))}
  function seek(at){positionRef.current=at;setPosition(at);Promise.resolve(engine.current.seek(at)).catch(fail)}
  async function togglePlay(){try{if(engine.current.playing)engine.current.pause();else{if(!hasAudio(projectRef.current))throw new Error(s('noAudio'));await engine.current.play(positionRef.current)}setPlaying(engine.current.playing)}catch(cause){fail(cause)}}
  function undo(redo=false){const h=history.current,source=redo?h.future:h.past,target=redo?h.past:h.future;if(!source.length)return;target.push(projectRef.current);commit(source.pop(),false);setHistoryTick(v=>v+1)}
  async function persist(){try{await saveProject(projectRef.current);setSessions(await listProjects());if(mounted.current)setSaved(true)}catch{fail(new Error('No se pudo guardar la sesión. Descarga el proyecto para conservar una copia.'))}}
  useEffect(()=>{mounted.current=true;let cancelled=false;loadProject().then(data=>{if(!cancelled&&data){projectRef.current=data.project;assetsRef.current=data.assets;setProject(data.project);setAssets(data.assets);select(data.project.tracks[0]?.id,data.project.tracks[0]?.clips[0]?.id)}}).catch(fail).finally(()=>{if(!cancelled)setReady(true)});return()=>{cancelled=true;mounted.current=false;engine.current.dispose();if(recorder.current?.state==='recording')recorder.current.stop();stream.current?.getTracks().forEach(t=>t.stop());clearTimeout(recordLimit.current)}},[])
  useEffect(()=>{Promise.resolve(engine.current.setProject(project,assets)).catch(fail)},[project,assets])
  useEffect(()=>{if(!ready)return;setSaved(false);const timer=setTimeout(persist,550);return()=>clearTimeout(timer)},[ready,project])
  useEffect(()=>{if(!visible){engine.current.pause();if(recorder.current?.state==='recording')recorder.current.stop()}},[visible])
  useEffect(()=>{if(!ready||!visible)return;let frame,last=0,wasActive=true;function update(time){const active=recording||engine.current.playing;if(time-last>45&&(active||wasActive)){last=time;wasActive=active;const at=recording&&!engine.current.playing?recordStart.current+(Date.now()-recordClock.current)/1000:engine.current.currentPosition();positionRef.current=at;setPosition(at);setPlaying(engine.current.playing);setMeters(engine.current.meters())}frame=requestAnimationFrame(update)}frame=requestAnimationFrame(update);return()=>cancelAnimationFrame(frame)},[ready,visible,recording])
  useEffect(()=>{if(!ready||!visible||busy||recording||rendering)return;const keydown=event=>{if(event.target.closest?.('input,textarea,select,button,[contenteditable="true"]')||document.querySelector('dialog[open]'))return;if(event.code==='Space'){event.preventDefault();togglePlay()}if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){event.preventDefault();undo(event.shiftKey)}if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();persist()}if(event.key==='Delete')removeClip()};document.addEventListener('keydown',keydown);return()=>document.removeEventListener('keydown',keydown)},[ready,visible,busy,recording,rendering])
  function memoryCheck(asset){const samples=Object.values(assetsRef.current).reduce((n,a)=>n+a.channels.reduce((sum,c)=>sum+c.length,0),0)+asset.channels.reduce((n,c)=>n+c.length,0);if(samples>MAX_SAMPLES)throw new Error('Esta sesión supera el límite de memoria de audio. Usa archivos más cortos o abre otra sesión.')}
  async function insertAsset(asset,{targetId,start=0,autoplay=false}={}){
    memoryCheck(asset);if(start+asset.duration>600)throw new Error('La sesión admite hasta 10 minutos de audio.')
    const result=addAudio(projectRef.current,asset,targetId,start)
    await saveAssets([asset]);const nextAssets={...assetsRef.current,[asset.id]:asset};assetsRef.current=nextAssets;setAssets(nextAssets);commit(result.project);select(result.trackId,result.clipId);setNotice(s('imported'))
    engine.current.setProject(result.project,nextAssets);seek(start)
    if(autoplay)await engine.current.play(start)
  }
  async function importFiles(files){
    setBusy(true);setError('');try{for(const file of files){if(file.size>50*1024*1024)throw new Error('Cada archivo de audio admite hasta 50 MB.');const asset=await engine.current.decode(await file.arrayBuffer(),file.name);const target=files.length===1&&projectRef.current.tracks.find(t=>t.id===selectedRef.current.trackId&&t.type==='audio'&&!t.clips.length);await insertAsset(asset,{targetId:target?.id,start:positionRef.current})}}catch(cause){fail(cause)}finally{setBusy(false)}
  }
  useEffect(()=>{if(!ready||!importRequest||importedRequest.current===importRequest.id)return;importedRequest.current=importRequest.id;setBusy(true);setError('');(async()=>{
    if (importRequest.arrangement) { await openSession(importRequest.arrangement.id,importRequest.arrangement); return }
    if (importRequest.sessionId) { await openSession(importRequest.sessionId); return }
    const source=importRequest.track,existing=Object.values(assetsRef.current).find(a=>a.libraryId===source.id),existingTrack=existing&&projectRef.current.tracks.find(t=>t.clips.some(c=>c.assetId===existing.id))
    if(existingTrack){const c=existingTrack.clips.find(c=>c.assetId===existing.id);select(existingTrack.id,c.id);seek(c.start);if(importRequest.autoplay)await engine.current.play(c.start);return}
    const response=await fetch(absUrl(source.audio_url),{credentials:source._local?'omit':'include'});if(!response.ok)throw new Error('No se pudo abrir el audio de la biblioteca.');const asset=await engine.current.decode(await response.arrayBuffer(),source.title || 'Audio',source.id);await insertAsset(asset,{autoplay:importRequest.autoplay})
  })().catch(fail).finally(()=>{if(mounted.current)setBusy(false)})},[ready,importRequest?.id])
  async function openSession(id,template){setBusy(true);setError('');try{await saveProject(projectRef.current);engine.current.stop();const data=id?(await loadProject(id) || (template && {project:template,assets:{}})):{project:newProject(),assets:{}};if(!data)throw new Error('La sesión no está disponible.');history.current={past:[],future:[]};assetsRef.current=data.assets;setAssets(data.assets);commit(data.project,false);select(data.project.tracks[0]?.id,data.project.tracks[0]?.clips[0]?.id);seek(0);setHistoryTick(v=>v+1)}catch(cause){fail(cause)}finally{setBusy(false)}}
  async function openFile(file){setBusy(true);setError('');try{if(file.size>550*1024*1024)throw new Error('El proyecto es demasiado grande para este navegador.');const data=deserializeProject(await file.text());await saveProject(projectRef.current);await saveAssets(Object.values(data.assets));engine.current.stop();history.current={past:[],future:[]};assetsRef.current=data.assets;setAssets(data.assets);commit(data.project,false);select(data.project.tracks[0]?.id,data.project.tracks[0]?.clips[0]?.id);seek(0)}catch(cause){fail(cause)}finally{setBusy(false)}}
  function addTrack(type){if(projectRef.current.tracks.length>=MAX_TRACKS){fail(new Error('La sesión admite hasta 16 pistas.'));return}const t=newTrack(type==='midi'?'Teclado':`Audio ${String(projectRef.current.tracks.length+1).padStart(2,'0')}`,projectRef.current.tracks.length,type);commit(p=>({...p,tracks:[...p.tracks,t]}));select(t.id,t.clips[0]?.id);if(type==='midi')setView('piano')}
  function removeClip(){const {trackId,clipId}=selectedRef.current,t=projectRef.current.tracks.find(t=>t.id===trackId);if(!t||!clipId)return;commit(editTrack(projectRef.current,trackId,{clips:t.clips.filter(c=>c.id!==clipId)}));select(trackId,null)}
  function duplicate(){if(!track||!clip)return;const copy={...clip,id:uid(),start:clip.start+clipDuration(clip,project.bpm),...(clip.notes?{notes:clip.notes.map(n=>({...n,id:uid()}))}:{})};if(copy.start+clipDuration(copy,project.bpm)>600)return;change(track.id,null,{clips:[...track.clips,copy]});select(track.id,copy.id)}
  async function record(){
    if(recorder.current?.state==='recording'){recorder.current.stop();return}
    setError('');setBusy(true);try{
      if(!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==='undefined')throw new Error('La grabación necesita un navegador compatible y conexión HTTPS.')
      stream.current=await navigator.mediaDevices.getUserMedia({audio:true})
      if(!mounted.current||!visibleRef.current){stream.current.getTracks().forEach(t=>t.stop());return}
      const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(type=>MediaRecorder.isTypeSupported(type))
      const r=new MediaRecorder(stream.current,mime?{mimeType:mime}:undefined),chunks=[];recorder.current=r;recordStart.current=engine.current.currentPosition();recordClock.current=Date.now()
      r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      r.onerror=()=>{fail(new Error('Se interrumpió la grabación.'));stream.current?.getTracks().forEach(t=>t.stop());setRecording(false)}
      r.onstop=async()=>{clearTimeout(recordLimit.current);stream.current?.getTracks().forEach(t=>t.stop());if(!mounted.current)return;setRecording(false);setBusy(true);try{const blob=new Blob(chunks,{type:r.mimeType});if(!blob.size)throw new Error('El micrófono no devolvió audio.');const asset=await engine.current.decode(await blob.arrayBuffer(),`Toma ${new Date().toLocaleTimeString()}`);await insertAsset(asset,{start:recordStart.current})}catch(cause){fail(cause)}finally{setBusy(false)}}
      r.start(1000);setRecording(true);recordLimit.current=setTimeout(()=>{if(r.state==='recording')r.stop()},Math.min(600-recordStart.current,600)*1000)
    }catch(cause){stream.current?.getTracks().forEach(t=>t.stop());fail(new Error(cause.name==='NotAllowedError'?'No se concedió permiso al micrófono. Puedes seguir importando audio.':cause.message))}finally{setBusy(false)}
  }
  const [outputs,setOutputs]=useState(2)
  const [renderProgress, setRenderProgress] = useState('')
  async function render(settings){setRenderProgress('');setRendering(true);setRenderError('');engine.current.pause();try{
    if(!hasAudio(projectRef.current))throw new Error(s('noAudio'))
    if (settings.scope === 'stems') {
      const bundle = await exportStems(projectRef.current, assetsRef.current, settings,
        (index,total,name) => setRenderProgress(index+' / '+total+' · '+name))
      download(bundle, safeName(projectRef.current.name)+'-stems.zip', 'application/zip')
      closeExport()
      setNotice(lang === 'es' ? 'Stems exportados en ZIP' : 'Stems exported as ZIP')
      return
    }
    const source=settings.scope==='track'?{...projectRef.current,tracks:projectRef.current.tracks.map(t=>({...t,muted:t.id!==selected.trackId,solo:false}))}:projectRef.current
    const buffer=await renderMix(source,assetsRef.current,settings),encoded=encodeWav(buffer,settings),blob=new Blob([encoded.bytes],{type:'audio/wav'}),title=settings.scope==='track'?`${source.name} · ${track.name}`:source.name
    if(['channels','surround'].includes(settings.scope)){
      download(blob,safeName(title)+(settings.scope==='surround'?'-5.1.wav':'-'+buffer.numberOfChannels+'ch.wav'),'audio/wav')
      closeExport();setNotice('WAV multicanal exportado');return
    }
    download(blob,`${safeName(title)}.wav`,'audio/wav')
    onExport?.({id:`local-mix-${uid()}`,title,engine:'melodia-console',planner:'user',duration_s:buffer.duration,bpm:source.bpm,created_at:new Date().toISOString(),status:'completed',stage:'completed',progress:100,_local:true,_mix:true,audio_url:URL.createObjectURL(blob),want_loudness:false})
    closeExport();setNotice(s('renderComplete'))
  }catch(cause){setRenderError(cause.message)}finally{setRendering(false)}}
  function switchView(next){if(next==='piano'&&track?.type!=='midi'){const t=project.tracks.find(t=>t.type==='midi');if(t)select(t.id,t.clips[0]?.id)}setView(next)}

  return <section className={'daw-workspace'+(dragging?' dragging':'')} aria-label={s('console')} onDragOver={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();setDragging(true)}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDragging(false)}} onDrop={e=>{e.preventDefault();setDragging(false);if(!busy&&!rendering&&!recording)importFiles([...e.dataTransfer.files])}}>
    <input ref={audioInput} type="file" accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a,.aac,.aiff,.webm" multiple hidden onChange={e=>{importFiles([...e.target.files]);e.target.value=''}}/>
    <input ref={projectInput} type="file" accept=".melodia,application/json" hidden onChange={e=>{if(e.target.files[0])openFile(e.target.files[0]);e.target.value=''}}/>
    <fieldset className="daw-controls" disabled={!ready||busy||rendering||recording}>
      <header className="daw-session-head"><div><span className="daw-eyebrow">PRO STUDIO DAW // SESSION</span><input className="daw-session-name" aria-label={s('projectName')} value={project.name} maxLength={100} onChange={e=>commit(p=>({...p,name:e.target.value}))}/><small className={saved?'saved':''}>{!ready?s('loading'):busy?s('working'):saved?s('saved'):s('pending')} · {project.tracks.length} {s('tracks').toLowerCase()} · {formatTime(projectDuration(project))}</small></div><div className="daw-project-actions"><button type="button" onClick={()=>audioInput.current.click()}><Icon name="upload" size={15}/>{s('import')}</button><button type="button" onClick={onCreateAi}><Icon name="sparkle" size={15}/>{s('createAi')}</button><button type="button" className="daw-primary" onClick={()=>onNavigate('master')}><Icon name="download" size={15}/>{s('export')}</button></div></header>
      <div className="daw-file-menu"><span>{s('file')}</span><button type="button" onClick={()=>openSession(null)}>{s('new')}</button><button type="button" onClick={()=>projectInput.current.click()}>{s('open')}</button><button type="button" onClick={persist}>{s('save')}</button><button type="button" onClick={()=>{try{download(serializeProject(projectRef.current,assetsRef.current),`${safeName(projectRef.current.name)}.melodia`,'application/json')}catch(cause){fail(cause)}}}>{s('downloadProject')}</button><button type="button" disabled={!project.tracks.some(t=>t.clips.some(c=>c.notes?.length))} onClick={()=>download(encodeArrangementMidi(project),safeName(project.name)+'.mid','audio/midi')}>{lang==='en'?'Multitrack MIDI':'MIDI multipista'}</button><select aria-label={s('sessions')} value={project.id} onChange={e=>openSession(e.target.value)}>{!sessions.some(p=>p.id===project.id)&&<option value={project.id}>{project.name}</option>}{sessions.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <div className="daw-view-toolbar"><div role="tablist" aria-label={s('console')}>{['arrange','mixer','piano'].map(item=><button key={item} type="button" role="tab" aria-selected={view===item} className={view===item?'active':''} onClick={()=>switchView(item)}><Icon name={item==='arrange'?'timeline':item==='mixer'?'sliders':'piano'} size={16}/>{s(item)}</button>)}</div><div className="daw-tools"><button type="button" onClick={()=>undo()} disabled={!history.current.past.length} title={s('undo')} aria-label={s('undo')}>↶</button><button type="button" onClick={()=>undo(true)} disabled={!history.current.future.length} title={s('redo')} aria-label={s('redo')}>↷</button><label><input type="checkbox" checked={project.snap} onChange={e=>commit(p=>({...p,snap:e.target.checked}))}/>{s('snap')}</label><label>{s('zoom')}<input type="range" min={10} max={60} value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label></div></div>
      {error&&<div className="daw-error" role="alert">{error}<button type="button" onClick={()=>setError('')} aria-label={s('close')}>×</button></div>}
      <div className="daw-main-grid"><div className="daw-editor-main">
        <div className="daw-panel-title"><span>{view === 'piano' ? 'PIANO ROLL / MIDI' : view === 'mixer' ? 'NOW PLAYING // MASTER BUS' : 'MULTI-ARRANGE // STEM TRACK LANE'}</span></div><div className="daw-edit-actions"><button type="button" onClick={()=>addTrack('audio')}>+ {s('newTrack')}</button><button type="button" onClick={()=>addTrack('midi')}>+ {s('newMidi')}</button><span/><button type="button" disabled={!clip||position<=clip.start||position>=clip.start+clipDuration(clip,project.bpm)} onClick={()=>commit(p=>splitClip(p,track.id,clip.id,position))}><Icon name="cut" size={14}/>{s('split')}</button><button type="button" disabled={!clip} onClick={duplicate}>{s('duplicate')}</button><button type="button" disabled={!clip} onClick={removeClip} aria-label={s('deleteClip')}><Icon name="trash" size={14}/></button></div>
        {view==='arrange'&&<Timeline project={project} assets={assets} selected={selected} position={position} zoom={zoom} onSelect={select} onSeek={seek} onEdit={change} onCheckpoint={checkpoint} s={s}/>}
        {view==='mixer' && <NowPlaying project={project} assets={assets} meters={meters} position={position} onSeek={seek}><Spectrum values={meters.spectrum}/></NowPlaying>}
        {view==='piano'&&<PianoRoll project={project} track={track} clip={clip} onEdit={change} onCheckpoint={checkpoint} onPreview={(id,pitch)=>engine.current.preview(id,pitch).catch(fail)} s={s}/>}
        {view !== 'piano' && <Mixer onSpread={()=>commit(spreadSession)} outputs={engine.current.context?.destination.channelCount||outputs} onDetect={()=>{try{const count=engine.current.outputCount();setOutputs(count);setNotice('Salidas disponibles en este navegador: '+count)}catch(cause){fail(cause)}}} project={project} selected={selected} meters={meters} onSelect={select} onEdit={change} onMaster={patch=>commit(p=>({...p,master:{...p.master,...patch}}))} large={view==='mixer'} s={s}/>}
        {!hasAudio(project)&&<div className="daw-empty-session"><Icon name="wave" size={22}/><span>{s('blank')}</span><button type="button" onClick={()=>audioInput.current.click()}>{s('import')}</button></div>}
      </div><Inspector project={project} assets={assets} track={track} clip={clip} onEdit={change} onDeleteTrack={id=>{commit(p=>({...p,tracks:p.tracks.filter(t=>t.id!==id)}));select(null,null)}} s={s}/></div>
    </fieldset>
    <div className="daw-transport"><div className="daw-transport-buttons"><button type="button" disabled={!ready||busy||rendering} aria-label={s('home')} title={s('home')} onClick={()=>seek(0)}><Icon name="home" size={17}/></button><button type="button" disabled={!ready||rendering} aria-label={s('stop')} title={s('stop')} onClick={()=>{engine.current.stop();setPosition(0);positionRef.current=0;if(recorder.current?.state==='recording')recorder.current.stop()}}><Icon name="stop" size={16}/></button><button type="button" className={'daw-play'+(playing?' active':'')} disabled={!ready||busy||rendering||!hasAudio(project)} onClick={togglePlay} aria-label={playing?s('pause'):s('play')} title={playing?s('pause'):s('play')}><Icon name={playing?'pause':'play'} size={20}/></button><button type="button" className={project.loop.enabled?'active':''} disabled={busy||rendering||!ready} aria-pressed={project.loop.enabled} aria-label={s('loop')} onClick={()=>commit(p=>({...p,loop:{...p.loop,enabled:!p.loop.enabled}}))}><Icon name="loop" size={17}/></button><button type="button" className={'daw-record'+(recording?' recording':'')} disabled={!ready||busy||rendering} aria-label={recording?s('stopRecord'):s('record')} title={recording?s('stopRecord'):s('record')} onClick={record}><Icon name="record" size={16}/></button></div>
      <div className="daw-time"><small>{recording?s('recording'):'TIMECODE'}</small><output>{formatTime(position)}</output></div><label className="daw-tempo">BPM<input key={project.bpm} aria-label={s('tempo')} type="number" min={40} max={240} defaultValue={project.bpm} disabled={!ready||busy||rendering||recording} onBlur={e=>commit(p=>({...p,bpm:clamp(e.target.value,40,240)}))} onKeyDown={e=>{if(e.key==='Enter')e.target.blur()}}/></label><span className="daw-signature">{project.meter||4}/4</span>
      <div className="daw-loop-fields"><label>IN<input aria-label={s('loopStart')} type="number" min={0} max={project.loop.end-.1} step={.1} value={Number(project.loop.start.toFixed(2))} onChange={e=>commit(p=>({...p,loop:{...p.loop,start:clamp(e.target.value,0,p.loop.end-.1)}}))}/></label><label>OUT<input aria-label={s('loopEnd')} type="number" min={project.loop.start+.1} max={600} step={.1} value={Number(project.loop.end.toFixed(2))} onChange={e=>commit(p=>({...p,loop:{...p.loop,end:clamp(e.target.value,p.loop.start+.1,600)}}))}/></label></div>
      <button type="button" className={metronome?'active':''} aria-label={s('metronome')} aria-pressed={metronome} onClick={()=>{setMetronome(!metronome);Promise.resolve(engine.current.setMetronome(!metronome)).catch(fail)}}><Icon name="metronome" size={17}/></button><div className="daw-output-mini"><span>L</span><i style={{width:`${Math.min(100,meters.master[0]*100)}%`}}/><span>R</span><i style={{width:`${Math.min(100,meters.master[1]*100)}%`}}/></div>
    </div>
    <div className="daw-session-status" role="status"><span>{busy?s('working'):notice || (saved?s('saved'):s('pending'))}</span><span>{project.tracks.reduce((n,t)=>n+t.clips.length,0)} CLIPS · {project.bpm} BPM · {formatTime(projectDuration(project))}</span></div>
    {dragging&&<div className="daw-drop-overlay">{s('drop')}</div>}
    <ExportDialog progress={renderProgress} open={exportOpen} project={project} track={track} busy={rendering} onClose={closeExport} onRender={render} error={renderError} s={s}/>
  </section>
}
