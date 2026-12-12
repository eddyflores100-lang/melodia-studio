import {articulationBank,recordingRegion} from '../acoustic/recordings.js'
import {releaseTime,envelopePoints,envelopeAt} from '../acoustic/expression.js'
import {directOutput} from '../acoustic/stage.js'
import {instrumentBuffer,sampledInstruments,pitchedSample} from '../acoustic/bank.js'
import { audible, clipDuration, projectDuration, dbToGain, validateAsset, uid } from './model.js'

function impulse(context) {
  const result=context.createBuffer(2,Math.floor(context.sampleRate*1.3),context.sampleRate)
  let seed=73129
  for(let c=0;c<2;c++){const data=result.getChannelData(c);for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=((seed/4294967296)*2-1)*Math.exp(-6*i/data.length)*.018}}
  return result
}
const param=(node,value,context,smooth=false)=>smooth?node.setTargetAtTime(value,context.currentTime,.012):node.setValueAtTime(value,context.currentTime)
function surroundStrip(context,keep,node,bus,track){
  const mono=keep(context.createGain());mono.channelCount=1;mono.channelCountMode='explicit'
  node.connect(mono)
  const levels=[]
  function send(source,channel){
    const level=keep(context.createGain());source.connect(level);level.connect(bus,0,channel)
    levels[channel]=level.gain
  }
  send(mono,0);send(mono,1);send(mono,2)
  const sub=keep(context.createBiquadFilter());sub.type='lowpass';sub.frequency.value=85;sub.Q.value=.707
  mono.connect(sub);send(sub,3)
  const walls=[]
  for(const ch of [4,5]){
    const wall=keep(context.createDelay(.1)),tone=keep(context.createBiquadFilter())
    tone.type='lowpass';tone.Q.value=.5
    mono.connect(wall);wall.connect(tone);send(tone,ch);walls.push({wall,tone})
  }
  return {levels,walls}
}

// Each strip owns its room and echo. A solo stem has the same position and
// effects as that instrument in the mix, without another strip's return.
function stereoStrip(context,keep,source,mix,room){
  const pan=keep(context.createStereoPanner());source.connect(pan);pan.connect(mix)
  const reflections=[]
  const air=keep(context.createBiquadFilter());air.type='lowpass';air.Q.value=.5
  source.connect(air)
  for(const [seconds,side,amount] of [[.011,-1,.27],[.019,1,.22],[.033,-1,.12],[.047,1,.08]]){
    const tap=keep(context.createDelay(.1)),level=keep(context.createGain()),position=keep(context.createStereoPanner())
    air.connect(tap);tap.connect(level);level.connect(position);position.connect(mix)
    reflections.push({tap,level,position,seconds,side,amount})
  }
  const reverb=keep(context.createConvolver()),rev=keep(context.createGain()),revPan=keep(context.createStereoPanner())
  reverb.buffer=room;reverb.normalize=false
  source.connect(reverb);reverb.connect(rev);rev.connect(revPan);revPan.connect(mix)
  const delay=keep(context.createDelay(2)),feedback=keep(context.createGain()),dly=keep(context.createGain()),filter=keep(context.createBiquadFilter()),delayPan=keep(context.createStereoPanner())
  filter.type='lowpass';filter.frequency.value=3500;feedback.gain.value=.24
  source.connect(delay);delay.connect(filter);filter.connect(feedback);feedback.connect(delay)
  filter.connect(dly);dly.connect(delayPan);delayPan.connect(mix)
  return {pan,air,reflections,rev,revPan,delay,dly,delayPan}
}
export function makeGraph(context,project,{outputs=0,isolated=false,surround=false}={}) {
  const nodes=[],keep=node=>(nodes.push(node),node)
  const input=keep(context.createGain()), compressor=keep(context.createDynamicsCompressor()),master=keep(context.createGain()),analyser=keep(context.createAnalyser())
  analyser.fftSize=1024;input.connect(compressor);compressor.connect(master);master.connect(analyser);const bus=outputs ? keep(context.createChannelMerger(outputs)) : null
  if(bus){
    bus.connect(context.destination)
    if(!isolated && !surround){
      const mains=keep(context.createChannelSplitter(2))
      analyser.connect(mains); mains.connect(bus,0,0)
      if(outputs>1)mains.connect(bus,1,1)
    }
  }else analyser.connect(context.destination)
  const splitter=keep(context.createChannelSplitter(2)),stereo=[keep(context.createAnalyser()),keep(context.createAnalyser())]
  master.connect(splitter);stereo.forEach((meter,i)=>{meter.fftSize=512;splitter.connect(meter,i)})
  const room=impulse(context)
  const tracks=new Map()
  for(const [index,track] of project.tracks.entries()){
    const source=keep(context.createGain()),low=keep(context.createBiquadFilter()),mid=keep(context.createBiquadFilter()),high=keep(context.createBiquadFilter()),gain=keep(context.createGain()),meter=keep(context.createAnalyser())
    low.type='lowshelf';low.frequency.value=200;mid.type='peaking';mid.frequency.value=1200;mid.Q.value=.8;high.type='highshelf';high.frequency.value=4500;meter.fftSize=512
    const presence = keep(context.createBiquadFilter())
    presence.type = 'peaking'
    presence.frequency.value = 2800
    presence.Q.value = 0.85
    const dynamics = keep(context.createDynamicsCompressor())
    dynamics.threshold.value = -18
    dynamics.knee.value = 6
    dynamics.attack.value = 0.03
    dynamics.release.value = 0.2
    const dry = keep(context.createGain())
    const wet = keep(context.createGain())
    const clean=keep(context.createBiquadFilter());clean.type='highpass';clean.Q.value=.707
    const cutoff={bass:28,guitar:65,piano:55,clarinet:100,flute:150,trumpet:100,mutedTrumpet:150,trombone:65,violin:120,cello:60,harp:80,vibes:100,percussion:35,claves:200,cowbell:150}
    clean.frequency.value=track.type==='midi'?(cutoff[track.instrument]||10):10
    source.connect(clean);clean.connect(low)
    low.connect(mid)
    mid.connect(presence)
    presence.connect(high)
    high.connect(dry)
    const postEQ=keep(context.createGain())
    dry.connect(postEQ)
    high.connect(dynamics)
    dynamics.connect(wet)
    wet.connect(postEQ)
    const out=isolated?index+1:directOutput(track,index,project.tracks.length,outputs)
    postEQ.connect(gain)
    let stage=null,spatial=null,direct=null
    if(surround){
      gain.connect(meter)
      spatial=surroundStrip(context,keep,meter,bus,track)
    }else if(out){
      gain.channelCount=1;gain.channelCountMode='explicit'
      gain.connect(meter)
      direct=keep(context.createGain());meter.connect(direct);direct.connect(bus,0,out-1)
    }else{
      const mix=keep(context.createGain())
      stage=stereoStrip(context,keep,gain,mix,room)
      mix.connect(meter);meter.connect(input)
    }
    tracks.set(track.id,{input:source,low,mid,presence,high,gain,meter,dynamics,dry,wet,stage,spatial,direct})
  }
  const graph={input,compressor,master,analyser,stereo,tracks,isolated,dispose:()=>nodes.forEach(node=>{try{node.disconnect()}catch{}})}
  updateGraph(graph,context,project)
  return graph
}
export function updateGraph(graph,context,project,smooth=false) {
  param(graph.master.gain,dbToGain(project.master.gainDb),context,smooth)
  param(graph.compressor.threshold,project.master.compressor?-12:0,context,smooth)
  param(graph.compressor.ratio,project.master.compressor?4:1,context,smooth)
  graph.compressor.knee.value=project.master.compressor?6:0;graph.compressor.attack.value=.01;graph.compressor.release.value=.18
  for(const track of project.tracks){const channel=graph.tracks.get(track.id);if(!channel)continue
    param(channel.gain.gain,audible(track,project.tracks)?dbToGain(track.gainDb):0,context,smooth)
    const depth=track.depth||0,pan=track.pan||0
    if(channel.stage){
      const stage=channel.stage
      param(stage.pan.pan,pan,context,smooth)
      param(stage.air.frequency,Math.min(context.sampleRate*.45,11000-7000*depth),context,smooth)
      for(const {tap,level,position,seconds,side,amount} of stage.reflections){
        param(tap.delayTime,seconds*(.8+.65*depth)+.0008*side*pan,context,smooth)
        param(level.gain,amount*depth,context,smooth)
        param(position.pan,Math.max(-1,Math.min(1,pan*.75+side*.24)),context,smooth)
      }
      param(stage.rev.gain,track.reverb*.65,context,smooth)
      param(stage.revPan.pan,pan*.6,context,smooth)
      param(stage.delay.delayTime,Math.min(1.8,60/project.bpm*.75),context,smooth)
      param(stage.dly.gain,track.delay*.6,context,smooth)
      param(stage.delayPan.pan,-pan*.65,context,smooth)
    }
    if(channel.direct)param(channel.direct.gain,graph.isolated?1:dbToGain(project.master.gainDb),context,smooth)
    if(channel.spatial){
      const center=(1-Math.min(1,Math.abs(pan)*2))*.62
      const front=Math.sqrt(1-center*center)*(1-.32*depth),angle=(pan+1)*Math.PI/4
      const master=dbToGain(project.master.gainDb)
      const amounts=[front*Math.cos(angle),front*Math.sin(angle),center,track.instrument==='bass'?.48:.1,
        ...[-1,1].map(side=>(.08+depth*.48+(track.reverb||0)*.35)*Math.sqrt((1+side*pan*.65)/2))]
      channel.spatial.levels.forEach((level,i)=>param(level,amounts[i]*master,context,smooth))
      channel.spatial.walls.forEach(({wall,tone},i)=>{
        param(wall.delayTime,[.018,.031][i]*(.7+depth*.6),context,smooth)
        param(tone.frequency,5200-depth*2100,context,smooth)
      })
    }
    channel.dynamics.ratio.value = 4
    param(channel.wet.gain, track.channelComp ? 1 : 0, context, smooth)
    param(channel.dry.gain, track.channelComp ? 0 : 1, context, smooth)
    for(const band of ['low','mid','presence','high'])param(channel[band].gain,track.eq[band] || 0,context,smooth)
  }
}
function audioBuffer(context,asset,cache) {
  if(!cache.has(asset.id)){const buffer=context.createBuffer(asset.channels.length,asset.channels[0].length,asset.sampleRate);asset.channels.forEach((channel,i)=>buffer.getChannelData(i).set(channel));cache.set(asset.id,buffer)}
  return cache.get(asset.id)
}
function fadeValue(clip,at) { return Math.max(0,Math.min(1,clip.fadeIn>0?at/clip.fadeIn:1,clip.fadeOut>0?(clip.duration-at)/clip.fadeOut:1)) }
async function projectInstruments(project,loader=instrumentBuffer) {
  const names=new Set(project.tracks.filter(track=>sampledInstruments.includes(track.instrument) && track.clips.some(c=>c.notes?.length)).map(t=>t.instrument))
  for(const track of project.tracks)if(names.has(track.instrument))for(const clip of track.clips)for(const note of clip.notes||[])
    names.add(articulationBank(track.instrument,note.length*60/project.bpm))
  return Object.fromEntries(await Promise.all([...names].map(async n=>[n,await loader(n)])))
}
function playSample(context,input,defaultBuffer,instrument,note,when,elapsed,length,keep,hold=length,{buffers={},serial=0}={}){
  const region=recordingRegion(instrument,note,hold,serial,buffers)
  const buffer=buffers[region.bank]||defaultBuffer
  const {pitch:root,start,frames,trim=0,gain:recordingGain=1}=region
  const ratio=instrument==='percussion'?1:2**((note.pitch-root)/12),offset=elapsed*ratio
  const available=(frames-trim)/32000/ratio,points=envelopePoints(instrument,note.velocity,hold,available)
  const life=Math.min(length,points.at(-1)[0]-elapsed)
  if(life<=0)return
  const source=context.createBufferSource(),gain=context.createGain(),tone=context.createBiquadFilter()
  source.buffer=buffer;source.playbackRate.value=ratio
  const volume=note.velocity*.55*recordingGain
  tone.type='lowpass';tone.Q.value=.45;tone.frequency.value=Math.min(context.sampleRate*.45,4200+note.velocity*11000)
  gain.gain.setValueAtTime(envelopeAt(points,elapsed)*volume,when)
  for(const [t,value] of points)if(t>elapsed && t<elapsed+life)
    gain.gain.linearRampToValueAtTime(value*volume,when+t-elapsed)
  gain.gain.linearRampToValueAtTime(envelopeAt(points,elapsed+life)*volume,when+life)
  // A transport/loop boundary needs a short fade even if it cuts the release.
  if(elapsed+life<points.at(-1)[0]){
    const t=Math.max(0,life-.004)
    gain.gain.cancelScheduledValues(when+t)
    gain.gain.setValueAtTime(envelopeAt(points,elapsed+t)*volume,when+t)
    gain.gain.linearRampToValueAtTime(0,when+life)
  }
  source.connect(tone);tone.connect(gain);gain.connect(input)
  keep(source,{disconnect(){gain.disconnect();tone.disconnect()}})
  source.start(when,(start+trim)/32000+offset);source.stop(when+life)
}
export function scheduleWindow(context,graph,project,assets,from,to,when,{cache=new Map(),sources=new Set(),metronome=false,instruments={},releaseTail=0}={}) {
  const keep=(source,envelope)=>{sources.add(source);source.onended=()=>{sources.delete(source);source.disconnect();envelope.disconnect()}}
  for(const track of project.tracks){const channel=graph.tracks.get(track.id);if(!channel)continue
    let serial=0
    for(const clip of track.clips){
      const duration=clipDuration(clip,project.bpm),start=Math.max(from,clip.start),end=Math.min(to,clip.start+duration)
      if(end<=start && !clip.notes)continue
      if(clip.notes){
        for(const note of clip.notes){
          const take=serial++
          if(note.beat>=clip.beats)continue
          const onset=clip.start+note.beat*60/project.bpm,finish=Math.min(clip.start+duration,onset+note.length*60/project.bpm)
          if(onset>=to)continue
          const a=Math.max(from,onset),b=Math.min(to+releaseTail,finish+(instruments[track.instrument]?releaseTime(track.instrument):0))
          if(b<=a)continue
          if(instruments[track.instrument]){
            playSample(context,channel.input,instruments[track.instrument],track.instrument,note,when+a-from,a-onset,b-a,keep,finish-onset,{buffers:instruments,serial:take})
            continue
          }
          const oscillator=context.createOscillator(),envelope=context.createGain(),t=when+a-from,length=b-a
          oscillator.type=track.instrument;oscillator.frequency.value=440*2**((note.pitch-69)/12)
          envelope.gain.setValueAtTime(0,t);envelope.gain.linearRampToValueAtTime(note.velocity*.2,t+Math.min(.008,length/3));envelope.gain.linearRampToValueAtTime(note.velocity*.14,t+Math.min(.06,length/2));envelope.gain.setValueAtTime(note.velocity*.14,t+Math.max(length-.025,length/2));envelope.gain.linearRampToValueAtTime(0,t+length)
          oscillator.connect(envelope);envelope.connect(channel.input);keep(oscillator,envelope);oscillator.start(t);oscillator.stop(t+length)
        }
      }else if(assets[clip.assetId]){
        const source=context.createBufferSource(),envelope=context.createGain(),t=when+start-from,relative=start-clip.start
        source.buffer=audioBuffer(context,assets[clip.assetId],cache)
        envelope.gain.setValueAtTime(fadeValue(clip,relative),t)
        const points=[clip.fadeIn,clip.duration-clip.fadeOut,end-clip.start].filter(at=>at>relative&&at<=end-clip.start).sort((a,b)=>a-b)
        for(const point of points)envelope.gain.linearRampToValueAtTime(fadeValue(clip,point),t+point-relative)
        source.connect(envelope);envelope.connect(channel.input);keep(source,envelope)
        source.start(t,clip.offset+relative,end-start)
      }
    }
  }
  if(metronome){const beat=60/project.bpm;for(let i=Math.ceil(from/beat);i*beat<to;i++){
    const oscillator=context.createOscillator(),gain=context.createGain(),t=when+i*beat-from
    oscillator.frequency.value=i%(project.meter||4)===0?1300:900;gain.gain.setValueAtTime(.045,t);gain.gain.exponentialRampToValueAtTime(.0001,t+.025);oscillator.connect(gain);gain.connect(graph.input);keep(oscillator,gain);oscillator.start(t);oscillator.stop(t+.03)
  }}
  return sources
}
export async function renderMix(project,assets,{sampleRate=48000,tail=1.5,contextFactory,loadInstrument=instrumentBuffer,scope='mix',duration=projectDuration(project)}={}) {
  if(!duration || duration>600)throw new Error('La mezcla debe durar entre un instante y 10 minutos.')
  const create=contextFactory || ((channels,length,rate)=>new (globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext)(channels,length,rate))
  const isolated=scope==='channels',surround=scope==='surround'
  if(isolated)project={...project,tracks:project.tracks.filter(t=>t.clips.some(c=>c.notes?.length||c.assetId))}
  const channels=surround?6:isolated?project.tracks.length:2,frames=Math.ceil((duration+tail)*sampleRate)
  if(!channels || ((isolated||surround) && channels*frames*8>320_000_000))throw new Error('Reduce la duración o la frecuencia para exportar los canales disponibles.')
  const context=create(channels,frames,sampleRate)
  const instruments=await projectInstruments(project,loadInstrument)
  const graph=makeGraph(context,project,{isolated,surround,outputs:isolated||surround?channels:0})
  scheduleWindow(context,graph,project,assets,0,duration,0,{instruments,releaseTail:tail})
  try{return await context.startRendering()}finally{graph.dispose()}
}
export class StudioAudioEngine {
  constructor(){this.context=null;this.graph=null;this.sources=new Set();this.cache=new Map();this.position=0;this.playing=false;this.request=0;this.metronome=false}
  ensure(){if(!this.context){const Context=globalThis.AudioContext || globalThis.webkitAudioContext;if(!Context)throw new Error('Este navegador no admite el motor de audio Web Audio.');this.context=new Context({latencyHint:'interactive'})}return this.context}
  outputCount(){
    const destination=this.ensure().destination
    try {destination.channelCount=Math.min(32,destination.maxChannelCount||2)}catch{}
    return destination.channelCount
  }
  async decode(data,name,libraryId){const context=this.ensure(),buffer=await context.decodeAudioData(data.slice(0));return validateAsset({id:uid(),name,libraryId,sampleRate:buffer.sampleRate,channels:Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i).slice())})}
  setProject(project,assets){
    const old=this.project,at=this.currentPosition()
    const reschedule=this.playing&&(!old || project.bpm!==old.bpm || project.loop!==old.loop || project.tracks.length!==old.tracks.length || project.tracks.some((t,i)=>t.id!==old.tracks[i]?.id || t.clips!==old.tracks[i]?.clips || t.instrument!==old.tracks[i]?.instrument || t.output!==old.tracks[i]?.output))
    this.project=project;this.assets=assets
    for(const id of this.cache.keys())if(!assets[id])this.cache.delete(id)
    if(reschedule)return this.play(at)
    if(this.graph)updateGraph(this.graph,this.context,project,true)
  }
  halt(){clearInterval(this.loopTimer);for(const source of this.sources){try{source.stop()}catch{}}this.sources.clear();this.graph?.dispose();this.graph=null;this.playing=false}
  currentPosition(){
    if(!this.playing)return this.position
    const elapsed=Math.max(0,this.context.currentTime-this.startedAt),loop=this.project.loop
    if(loop.enabled && elapsed>=this.firstLength)return loop.start+(elapsed-this.firstLength)%(loop.end-loop.start)
    return Math.min(this.projectDuration,this.startedPosition+elapsed)
  }
  async play(from=this.position){
    const revision=++this.request,context=this.ensure()
    if(context.state==='suspended')await context.resume()
    const instruments=await projectInstruments(this.project)
    if(revision!==this.request)return
    this.halt();this.projectDuration=projectDuration(this.project)
    const loop=this.project.loop
    if(loop.enabled && (from<loop.start || from>=loop.end))from=loop.start
    else if(from>=this.projectDuration)from=0
    const end=loop.enabled?loop.end:this.projectDuration
    this.position=from;this.startedPosition=from;this.startedAt=context.currentTime+.035;this.firstLength=Math.max(.01,end-from)
    this.graph=makeGraph(context,this.project,{outputs:this.outputCount()});this.playing=true
    const schedule=(a,b,at)=>scheduleWindow(context,this.graph,this.project,this.assets,a,b,at,{cache:this.cache,sources:this.sources,metronome:this.metronome,instruments,releaseTail:loop.enabled?0:1.5})
    schedule(from,end,this.startedAt)
    let next=this.startedAt+this.firstLength
    this.loopTimer=setInterval(()=>{
      if(loop.enabled){while(next<context.currentTime+.3){schedule(loop.start,loop.end,next);next+=loop.end-loop.start}}
      else if(context.currentTime>=next+1.5){this.position=this.projectDuration;this.halt()}
    },50)
  }
  pause(){this.request++;this.position=this.currentPosition();this.halt()}
  stop(){this.pause();this.position=0}
  seek(at){this.position=Math.max(0,Math.min(600,at));if(this.playing)return this.play(this.position)}
  setMetronome(enabled){this.metronome=enabled;if(this.playing)return this.play(this.currentPosition())}
  async preview(trackId,pitch){
    const context=this.ensure(),track=this.project.tracks.find(t=>t.id===trackId)
    if(!track)return
    if(context.state==='suspended')await context.resume()
    const buffer=sampledInstruments.includes(track.instrument)?await instrumentBuffer(track.instrument):null
    if(context.state==='closed' || !this.project.tracks.some(t=>t.id===trackId))return
    const graph=makeGraph(context,this.project,{outputs:this.outputCount()}),at=context.currentTime,input=graph.tracks.get(trackId).input
    const cleanup=(source,gain)=>{source.onended=()=>{source.disconnect();gain.disconnect();graph.dispose()}}
    if(buffer){playSample(context,input,buffer,track.instrument,{pitch,velocity:.75},at,0,.45,cleanup);return}
    const oscillator=context.createOscillator(),gain=context.createGain()
    oscillator.type=track.instrument;oscillator.frequency.value=440*2**((pitch-69)/12)
    gain.gain.setValueAtTime(.12,at);gain.gain.exponentialRampToValueAtTime(.0001,at+.22)
    oscillator.connect(gain);gain.connect(input);cleanup(oscillator,gain);oscillator.start(at);oscillator.stop(at+.23)
  }
  meters(){
    const peaks=meter=>{const data=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(data);let peak=0;for(const value of data)peak=Math.max(peak,Math.abs(value));return peak}
    if(!this.graph)return {master:[0,0],tracks:{},spectrum:new Uint8Array(512)}
    const spectrum=new Uint8Array(this.graph.analyser.frequencyBinCount);this.graph.analyser.getByteFrequencyData(spectrum)
    return {master:this.graph.stereo.map(peaks),tracks:Object.fromEntries([...this.graph.tracks].map(([id,ch])=>[id,peaks(ch.meter)])),spectrum}
  }
  dispose(){this.request++;this.halt();this.cache.clear();this.context?.close().catch(()=>{});this.context=null}
}
