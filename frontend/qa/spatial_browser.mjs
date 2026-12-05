import {chromium} from 'playwright'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5191','--strictPort'],{cwd:new URL('..',import.meta.url),stdio:['ignore','pipe','pipe']})
let serverOutput=''
for(const stream of [server.stdout,server.stderr])stream.on('data',data=>{serverOutput+=data.toString()})
async function waitForServer(){
 for(let attempt=0;attempt<100;attempt++){
  if(server.exitCode!==null)throw Error('Vite exited '+server.exitCode+' '+serverOutput)
  try{if((await fetch('http://127.0.0.1:5191')).ok)return}catch{}
  await new Promise(resolve=>setTimeout(resolve,100))
 }
 throw Error('Vite did not become ready: '+serverOutput)
}
const watchdog=setTimeout(()=>{console.error('Native audio QA exceeded 120 seconds');server.kill();process.exit(1)},120000)
watchdog.unref()
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']})
try{
 console.log('Chromium launched')
 await waitForServer()
 console.log('Vite is ready')
 const page=await browser.newPage({locale:'es-EC'}),errors=[]
 page.on('pageerror',error=>errors.push(error.message))
 page.on('console',message=>{if(message.type()==='log')console.log(message.text())})
 page.setDefaultTimeout(10000)
 await page.goto('http://127.0.0.1:5191')
 console.log('Application opened')
 const metrics=await page.evaluate(async()=>{
  const {renderMix,makeGraph,scheduleWindow,updateGraph}=await import('/src/studio/audioEngine.js')
  const {newProject,newTrack}=await import('/src/studio/model.js')
  const rms=(b,c)=>Math.sqrt(b.getChannelData(c).reduce((s,v)=>s+v*v,0)/b.length)
  const ensure=(yes,message)=>{if(!yes)throw Error(message)}
  const project=newProject();project.tracks=[newTrack('A',0,'midi'),newTrack('B',1,'midi')]
  for(const [i,t] of project.tracks.entries()){
   t.instrument='triangle';t.clips[0].beats=1;t.clips[0].notes=[{id:crypto.randomUUID(),pitch:60+i*12,beat:0,length:1,velocity:.5}]
   t.pan=i?1:-1;t.reverb=.4;t.depth=.8
  }
  project.tracks[1].muted=true
  console.log('Checking discrete channels')
  const isolated=await renderMix(project,{}, {scope:'channels',sampleRate:16000,tail:.1})
  ensure(rms(isolated,0)>.01 && rms(isolated,1)<1e-9,'Leak between discrete channels')
  project.tracks[1].muted=false
  console.log('Checking surround')
  const surround=await renderMix(project,{}, {scope:'surround',sampleRate:16000,tail:.1})
  ensure(surround.numberOfChannels===6,'Invalid surround layout')
  const ctx=new OfflineAudioContext(2,8000,16000),graph=makeGraph(ctx,project)
  project.tracks[0].pan=-.85;project.tracks[1].muted=true
  updateGraph(graph,ctx,project);scheduleWindow(ctx,graph,project,{},0,.5,0)
  console.log('Checking live panorama')
  const moved=await ctx.startRendering();graph.dispose()
  ensure(rms(moved,0)>2*rms(moved,1),'Pan changes did not reach the room')
  project.tracks[0].output=4
  const wired=new OfflineAudioContext(4,8000,16000);wired.destination.channelCount=4
  const wires=makeGraph(wired,project,{outputs:4});scheduleWindow(wired,wires,project,{},0,.5,0)
  console.log('Checking hardware output')
  const direct=await wired.startRendering();wires.dispose()
  ensure([0,1,2].every(c=>rms(direct,c)<1e-9)&&rms(direct,3)>.01,'Wrong hardware output')
  console.log('Checking acoustic recording')
  const response=await fetch('/acoustic/patio.session.gz')
  const bytes=new Uint8Array(await response.arrayBuffer())
  const json=bytes[0]===31?await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text():new TextDecoder().decode(bytes)
  const session=JSON.parse(json)
  const buffer=await renderMix(session,{}, {sampleRate:32000,tail:.5,duration:8})
  const l=buffer.getChannelData(0),r=buffer.getChannelData(1);let ll=0,rr=0,lr=0
  for(let i=0;i<l.length;i++){ensure(Number.isFinite(l[i])&&Number.isFinite(r[i]),'Non-finite output');ll+=l[i]**2;rr+=r[i]**2;lr+=l[i]*r[i]}
  ensure(lr/Math.sqrt(ll*rr)<.99,'Acoustic mix collapsed to mono')
  session.tracks[0].solo=true
  console.log('Checking acoustic solo')
  const solos=await renderMix(session,{}, {scope:'channels',sampleRate:16000,tail:.2,duration:3})
  ensure(rms(solos,0)>.0001 && session.tracks.slice(1).every((_,i)=>rms(solos,i+1)<1e-9),'Solo did not isolate the acoustic instrument')
  return {hardwareOutput:4,mutedChannelRms:rms(isolated,1),panRatio:rms(moved,0)/rms(moved,1),surroundChannels:surround.numberOfChannels,acousticTracks:session.tracks.length,stereoCorrelation:lr/Math.sqrt(ll*rr)}
 })
 console.log('Native Chromium audio:',JSON.stringify(metrics))
 for(const width of [1440,393]){
  await page.setViewportSize({width,height:900})
  await page.getByRole('tab',{name:'Mezclador',exact:true}).click()
  await page.getByText(/canales de instrumento independientes/).waitFor()
  const dimensions=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}))
  assert.ok(dimensions.scroll<=width+1,JSON.stringify(dimensions))
 }
 assert.deepEqual(errors,[])
 console.log('PASS: audio routing, acoustic solo, stereo separation, desktop/mobile mixer')
}finally{clearTimeout(watchdog);await browser.close();if(server.exitCode===null){server.kill();await once(server,'exit').catch(()=>{})}}
