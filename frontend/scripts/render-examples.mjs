// Rebuild the bundled audio with the production graph and recorded banks.
// ffmpeg is needed only to encode MP3; the browser app has no native dependency.
import {OfflineAudioContext} from 'node-web-audio-api'
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises'
import {gunzipSync,gzipSync} from 'node:zlib'
import {balancePart} from '../src/acoustic/balance.js'
import {encodeArrangementMidi} from '../src/studio/formats.js'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {renderMix} from '../src/studio/audioEngine.js'
import {encodeWav} from '../src/studio/formats.js'
const root=new URL('../public/acoustic/',import.meta.url),cache=new Map()
const create=(channels,length,rate)=>new OfflineAudioContext(channels,length,rate)
const loadInstrument=name=>{
 if(!cache.has(name))cache.set(name,(async()=>{
  const bytes=await readFile(new URL(name+'.mp3',root))
  return new OfflineAudioContext(1,1,32000).decodeAudioData(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
 })())
 return cache.get(name)
}
const scratch=await mkdtemp(join(tmpdir(),'melodia-examples-'))
try{
 for(const file of ['patio','tres','tarde','jazz','ventana']){
  const project=JSON.parse(gunzipSync(await readFile(new URL(file+'.session.gz',root))))
  project.id='session-escena-v6-'+file
  project.tracks=project.tracks.map(balancePart)
  await writeFile(new URL(file+'.session.gz',root),gzipSync(JSON.stringify(project)))
  await writeFile(new URL(file+'.mid',root),encodeArrangementMidi(project))
  const buffer=await renderMix(project,{}, {sampleRate:32000,tail:1.5,contextFactory:create,loadInstrument})
  let ll=0,rr=0,lr=0,peak=0
  const l=buffer.getChannelData(0),r=buffer.getChannelData(1)
  for(let i=0;i<l.length;i++){ll+=l[i]**2;rr+=r[i]**2;lr+=l[i]*r[i];peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]))}
  const correlation=lr/Math.sqrt(ll*rr)
  if(!Number.isFinite(correlation)||peak<.001||correlation>.999)throw new Error('Audio sin separación válida: '+file)
  const wav=join(scratch,file+'.wav')
  await writeFile(wav,new Uint8Array(encodeWav(buffer,{bits:16,normalize:true}).bytes))
  execFileSync('ffmpeg',['-v','error','-y','-i',wav,'-c:a','libmp3lame','-b:a','192k',new URL(file+'.mp3',root).pathname])
  console.log(JSON.stringify({file,tracks:project.tracks.length,seconds:buffer.duration,correlation,peak}))
 }
}finally{await rm(scratch,{recursive:true,force:true})}
