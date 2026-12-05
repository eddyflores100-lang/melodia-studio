import {instruments} from '../acoustic/instruments.js'
import { clamp } from './model.js'
export function encodeWav(buffer,{bits=24,normalize=true,scope}={}) {
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i))
  const width=bits===32?4:bits===24?3:2,frames=buffer.length,rate=buffer.sampleRate
  let peak=0
  for(const channel of channels)for(const value of channel)peak=Math.max(peak,Math.abs(value))
  const gain=normalize&&peak>0?10**(-1/20)/peak:1
  const extended=channels.length>2,header=extended?68:44,dataSize=frames*channels.length*width
  const bytes=new ArrayBuffer(header+dataSize+(dataSize%2)),view=new DataView(bytes)
  const text=(offset,value)=>[...value].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)))
  text(0,'RIFF');view.setUint32(4,bytes.byteLength-8,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,extended?40:16,true);view.setUint16(20,extended?65534:bits===32?3:1,true);view.setUint16(22,channels.length,true);view.setUint32(24,rate,true);view.setUint32(28,rate*channels.length*width,true);view.setUint16(32,channels.length*width,true);view.setUint16(34,width*8,true);if(extended){
    view.setUint16(36,22,true);view.setUint16(38,bits,true)
    // A zero speaker mask preserves track order without assigning surround speaker labels.
    view.setUint32(40,scope==='surround' && channels.length===6?0x60f:0,true);view.setUint32(44,bits===32?3:1,true)
    new Uint8Array(bytes,48,12).set([0,0,16,0,128,0,0,170,0,56,155,113])
  }
  text(header-8,'data');view.setUint32(header-4,dataSize,true)
  let offset=header
  for(let i=0;i<frames;i++)for(const channel of channels){
    const value=clamp(channel[i]*gain,-1,1)
    if(width===4){view.setFloat32(offset,channel[i]*gain,true);offset+=4}
    else if(width===2){view.setInt16(offset,Math.round(value*(value<0?32768:32767)),true);offset+=2}
    else{const sample=Math.round(value*(value<0?8388608:8388607));view.setUint8(offset++,sample&255);view.setUint8(offset++,(sample>>8)&255);view.setUint8(offset++,(sample>>16)&255)}
  }
  return {bytes,peak,gain}
}
function variable(value){let result=[value&127];while((value>>=7)>0)result.unshift((value&127)|128);return result}
export function encodeMidi(project,track) {
  const events=[{tick:0,bytes:[255,81,3,...[16,8,0].map(shift=>(Math.round(60_000_000/project.bpm)>>shift)&255)]}]
  for(const clip of track.clips)for(const note of clip.notes || []){
    if(note.beat>=clip.beats)continue
    const start=Math.round((clip.start*project.bpm/60+note.beat)*480),end=start+Math.max(1,Math.round(Math.min(note.length,clip.beats-note.beat)*480))
    events.push({tick:start,bytes:[144,note.pitch,Math.max(1,Math.round(note.velocity*127))]},{tick:end,bytes:[128,note.pitch,0]})
  }
  events.sort((a,b)=>a.tick-b.tick || a.bytes[0]-b.bytes[0]);let previous=0,data=[]
  for(const event of events){data.push(...variable(event.tick-previous),...event.bytes);previous=event.tick}
  data.push(0,255,47,0)
  return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,...[24,16,8,0].map(s=>(data.length>>>s)&255),...data])
}
export function download(data,name,type='application/octet-stream') {
  const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}))
  const link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
}

function midiChunk(events){
  let previous=0
  const bytes=[]
  events.sort((a,b)=>a.tick-b.tick || (a.order??0)-(b.order??0))
  for(const event of events){
    bytes.push(...variable(event.tick-previous),...event.bytes)
    previous=event.tick
  }
  bytes.push(0,255,47,0)
  return [77,84,114,107,...[24,16,8,0].map(s=>(bytes.length>>>s)&255),...bytes]
}
export function encodeArrangementMidi(project){
  const tempo=Math.round(60_000_000/project.bpm)
  const tracks=project.tracks.filter(t=>t.type==='midi' && t.clips.some(c=>c.notes?.length))
  const chunks=[midiChunk([
    {tick:0,bytes:[255,81,3,(tempo>>16)&255,(tempo>>8)&255,tempo&255]},
    {tick:0,bytes:[255,88,4,project.meter||4,2,24,8]}
  ])]
  let melodicChannel=0
  for(const track of tracks){
    const drum=instruments[track.instrument]?.[2]===null
    const ch=drum?9:(melodicChannel++%15)
    const channel=!drum && ch>=9?ch+1:ch
    const name=new TextEncoder().encode(track.name)
    const events=[{tick:0,bytes:[255,3,...variable(name.length),...name]}]
    if(!drum){
      events.push({tick:0,bytes:[192+channel,instruments[track.instrument]?.[2]??0]},
        {tick:0,bytes:[176+channel,10,Math.round(((track.pan??0)+1)*63.5)]})
    }
    for(const clip of track.clips)for(const note of clip.notes||[]){
      if(note.beat>=clip.beats)continue
      const tick=Math.round((clip.start*project.bpm/60+note.beat)*480)
      const end=tick+Math.max(1,Math.round(Math.min(note.length,clip.beats-note.beat)*480))
      events.push({tick,order:2,bytes:[144+channel,note.pitch,Math.max(1,Math.round(note.velocity*127))]},
        {tick:end,order:1,bytes:[128+channel,note.pitch,0]})
    }
    chunks.push(midiChunk(events))
  }
  return Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,chunks.length,1,224,...chunks.flat()])
}
