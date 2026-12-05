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
function surroundStrip(context,keep,node,bus,track,masterGain){
  const depth=track.depth??0,pan=track.pan||0,angle=(pan+1)*Math.PI/4
  const center=(1-Math.min(1,Math.abs(pan)*2))*.62
  const front=Math.sqrt(1-center*center)*(1-.32*depth)
  const mono=keep(context.createGain());mono.channelCount=1;mono.channelCountMode='explicit'
  node.connect(mono)
  function send(source,channel,amount){
    const level=keep(context.createGain());level.gain.value=amount*masterGain
    source.connect(level);level.connect(bus,0,channel)
  }
  send(mono,0,front*Math.cos(angle));send(mono,1,front*Math.sin(angle));send(mono,2,center)
  const sub=keep(context.createBiquadFilter());sub.type='lowpass';sub.frequency.value=85;sub.Q.value=.707
  mono.connect(sub);send(sub,3,track.instrument==='bass'?.48:.1)
  for(const [ch,side,time] of [[4,-1,.018],[5,1,.031]]){
    const wall=keep(context.createDelay(.1)),tone=keep(context.createBiquadFilter())
    wall.delayTime.value=time*(.7+depth*.6)
    tone.type='lowpass';tone.frequency.value=5200-depth*2100;tone.Q.value=.5
    mono.connect(wall);wall.connect(tone)
    send(tone,ch,(.08+depth*.48+(track.reverb||0)*.35)*Math.sqrt((1+side*pan*.65)/2))
  }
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
  const reverb=keep(context.createConvolver()),reverbOut=keep(context.createGain())
  reverb.buffer=impulse(context);reverb.normalize=false;reverbOut.gain.value=.65;reverb.connect(reverbOut);reverbOut.connect(input)
  const delay=keep(context.createDelay(2)),feedback=keep(context.createGain()),delayOut=keep(context.createGain()),delayFilter=keep(context.createBiquadFilter())
  delayFilter.type='lowpass';delayFilter.frequency.value=3500;feedback.gain.value=.28;delayOut.gain.value=.6
  delay.connect(delayFilter);delayFilter.connect(feedback);feedback.connect(delay);delay.connect(delayOut);delayOut.connect(input)
  const tracks=new Map()
  for(const [index,track] of project.tracks.entries()){
    const source=keep(context.createGain()),low=keep(context.createBiquadFilter()),mid=keep(context.createBiquadFilter()),high=keep(context.createBiquadFilter()),pan=keep(context.createStereoPanner()),gain=keep(context.createGain()),meter=keep(context.createAnalyser()),rev=keep(context.createGain()),dly=keep(context.createGain())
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
    source.connect(low)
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
    const roomPaths=[]
    if(surround){
      postEQ.connect(gain);gain.connect(meter)
      surroundStrip(context,keep,meter,bus,track,dbToGain(project.master.gainDb))
    }else if(out){
      // Sum this strip to one discrete wire; shared returns would leak across outputs.
      gain.channelCount=1;gain.channelCountMode='explicit'
      postEQ.connect(gain);gain.connect(meter);meter.connect(bus,0,out-1)
    }else{
      postEQ.connect(pan);pan.connect(gain);gain.connect(meter);meter.connect(input)
      gain.connect(rev);rev.connect(reverb);gain.connect(dly);dly.connect(delay)
      if(track.depth>0){
        const walls=keep(context.createBiquadFilter())
        walls.type='lowpass';walls.frequency.value=3900;walls.Q.value=.45
        gain.connect(walls)
        for(const [seconds,side,amount] of [[.012,-.89,.32],[.023,.87,.25],[.039,-.48,.14],[.052,.54,.095]]){
          const tap=keep(context.createDelay(.1)),level=keep(context.createGain()),position=keep(context.createStereoPanner())
          level.channelCount=1;level.channelCountMode='explicit'
          position.pan.value=side
          walls.connect(tap);tap.connect(level);level.connect(position);position.connect(input)
          roomPaths.push({tap,level,seconds,side,amount})
        }
      }
    }
    tracks.set(track.id,{input:source,low,mid,presence,high,pan,gain,meter,rev,dly,dynamics,dry,wet,roomPaths})
  }
  const graph={input,compressor,master,analyser,stereo,delay,tracks,dispose:()=>nodes.forEach(node=>{try{node.disconnect()}catch{}})}
  updateGraph(graph,context,project)
  return graph
}
export function updateGraph(graph,context,project,smooth=false) {
  param(graph.master.gain,dbToGain(project.master.gainDb),context,smooth)
  param(graph.compressor.threshold,project.master.compressor?-12:0,context,smooth)
  param(graph.compressor.ratio,project.master.compressor?4:1,context,smooth)
  graph.compressor.knee.value=project.master.compressor?6:0;graph.compressor.attack.value=.01;graph.compressor.release.value=.18
  param(graph.delay.delayTime,Math.min(1.8,60/project.bpm*.75),context,smooth)
  for(const track of project.tracks){const channel=graph.tracks.get(track.id);if(!channel)continue
    param(channel.gain.gain,audible(track,project.tracks)?dbToGain(track.gainDb):0,context,smooth)
    param(channel.pan.pan,track.pan,context,smooth)
    for(const {tap,level,seconds,side,amount} of channel.roomPaths){
      param(tap.delayTime,seconds*(.72+.52*track.depth+.18*side*track.pan),context,smooth)
      param(level.gain,amount*track.depth,context,smooth)
    }
    channel.dynamics.ratio.value = 4
    param(channel.wet.gain, track.channelComp ? 1 : 0, context, smooth)
    param(channel.dry.gain, track.channelComp ? 0 : 1, context, smooth)
    for(const band of ['low','mid','presence','high'])param(channel[band].gain,track.eq[band] || 0,context,smooth)
    param(channel.rev.gain,track.reverb,context,smooth);param(channel.dly.gain,track.delay,context,smooth)
  }
}
function audioBuffer(context,asset,cache) {
  if(!cache.has(asset.id)){const buffer=context.createBuffer(asset.channels.length,asset.channels[0].length,asset.sampleRate);asset.channels.forEach((channel,i)=>buffer.getChannelData(i).set(channel));cache.set(asset.id,buffer)}
  return cache.get(asset.id)
}
function fadeValue(clip,at) { return Math.max(0,Math.min(1,clip.fadeIn>0?at/clip.fadeIn:1,clip.fadeOut>0?(clip.duration-at)/clip.fadeOut:1)) }
async function projectInstruments(project,loader=instrumentBuffer) {
  const names=new Set(project.tracks.filter(track=>sampledInstruments.includes(track.instrument) && track.clips.some(c=>c.notes?.length)).map(t=>t.instrument))
  return Object.fromEntries(await Promise.all([...names].map(async n=>[n,await loader(n)])))
}
function playSample(context,input,buffer,instrument,note,when,elapsed,length,keep){
  const [root,,start,size]=pitchedSample(instrument,note.pitch,note.velocity)
  const ratio=instrument==='percussion'?1:2**((note.pitch-root)/12),offset=elapsed*ratio
  const life=Math.min(length,(size/32000-offset)/ratio)
  if(life<=0)return
  const source=context.createBufferSource(),gain=context.createGain()
  source.buffer=buffer;source.playbackRate.value=ratio
  const volume=note.velocity*.55
  gain.gain.setValueAtTime(0,when)
  gain.gain.linearRampToValueAtTime(volume,when+Math.min(.004,life/3))
  if(life>.27 && ['clarinet','trumpet','mutedTrumpet','violin','cello','flute'].includes(instrument)){
    // A sustained breath or bow grows and releases through the phrase.
    gain.gain.linearRampToValueAtTime(volume*(1.02+.14*note.velocity),when+life*.42)
    gain.gain.linearRampToValueAtTime(volume*.82,when+life*.84)
  }else gain.gain.setValueAtTime(volume,when+Math.max(life/2,life-.06))
  gain.gain.linearRampToValueAtTime(0,when+life)
  source.connect(gain);gain.connect(input);keep(source,gain)
  source.start(when,start/32000+offset);source.stop(when+life)
}
export function scheduleWindow(context,graph,project,assets,from,to,when,{cache=new Map(),sources=new Set(),metronome=false,instruments={}}={}) {
  const keep=(source,envelope)=>{sources.add(source);source.onended=()=>{sources.delete(source);source.disconnect();envelope.disconnect()}}
  for(const track of project.tracks){const channel=graph.tracks.get(track.id);if(!channel)continue
    for(const clip of track.clips){
      const duration=clipDuration(clip,project.bpm),start=Math.max(from,clip.start),end=Math.min(to,clip.start+duration)
      if(end<=start)continue
      if(clip.notes){
        for(const note of clip.notes){
          if(note.beat>=clip.beats)continue
          const onset=clip.start+note.beat*60/project.bpm,finish=Math.min(clip.start+duration,onset+note.length*60/project.bpm)
          const a=Math.max(from,onset),b=Math.min(to,finish)
          if(b<=a)continue
          if(instruments[track.instrument]){
            playSample(context,channel.input,instruments[track.instrument],track.instrument,note,when+a-from,a-onset,b-a,keep)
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
  scheduleWindow(context,graph,project,assets,0,duration,0,{instruments})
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
    const reschedule=this.playing&&(!old || project.bpm!==old.bpm || project.loop!==old.loop || project.tracks.length!==old.tracks.length || project.tracks.some((t,i)=>t.id!==old.tracks[i]?.id || t.clips!==old.tracks[i]?.clips || t.instrument!==old.tracks[i]?.instrument || t.output!==old.tracks[i]?.output || !!t.depth!==!!old.tracks[i]?.depth))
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
    const schedule=(a,b,at)=>scheduleWindow(context,this.graph,this.project,this.assets,a,b,at,{cache:this.cache,sources:this.sources,metronome:this.metronome,instruments})
    schedule(from,end,this.startedAt)
    let next=this.startedAt+this.firstLength
    this.loopTimer=setInterval(()=>{
      if(loop.enabled){while(next<context.currentTime+.3){schedule(loop.start,loop.end,next);next+=loop.end-loop.start}}
      else if(context.currentTime>=next){this.position=this.projectDuration;this.halt()}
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
