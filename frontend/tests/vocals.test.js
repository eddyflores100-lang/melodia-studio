import { test } from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { readEvents } from '../../shared/sse.mjs'
import { planSong, validateSong, hfPayload, submitSong, hfStream, audioUrl, handleVocal, MusicError, HF_BASE } from '../../cloudflare/vocals.js'
import { connectHfAccount, startVocal, observeVocal } from '../src/vocalClient.js'
import { savePendingTrack, loadLocalTracks, deleteLocalTrack } from '../src/localLibrary.js'
const stream=text=>new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(text));c.close()}})
const plan={title:'Fiesta',caption:'Cumbia with expressive male vocals',lyrics:'[Verse]\nUna canción original',bpm:100,key:'A minor'}
const input={engine:'minimax-fal',prompt:'cumbia alegre',duration_s:30,language:'es',genre:'cumbia'}
const id='00000000-0000-4000-8000-000000000000'
const key=()=>crypto.randomUUID() // Ephemeral test data, not a real provider credential.

test('SSE handles UTF-8 chunks, CRLF, multiple events and a final frame',async()=>{
 const bytes=new TextEncoder().encode('event: progress\r\ndata: {"title":"Canción"}\r\n\r\nevent: complete\ndata: {"ok":true}')
 const source=new ReadableStream({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close()}})
 const events=[];for await(const e of readEvents(source))events.push(e)
 assert.equal(events[0].data.title,'Canción');assert.equal(events[1].event,'complete')
})
test('voice validation rejects invalid providers and oversized lyrics',()=>{
 assert.throws(()=>validateSong({...input,engine:'arbitrary'}),MusicError)
 assert.throws(()=>validateSong({...input,lyrics:'x'.repeat(3501)}),MusicError)
 assert.equal(validateSong(input).language,'es')
})
test('original lyrics survive planning unchanged',async()=>{
 const source='[Verse]\nMi letra original'
 const result=await planSong({...input,lyrics:source},{run:async()=>({response:JSON.stringify({...plan,lyrics:'rewritten'})})})
 assert.equal(result.lyrics,source)
})
test('HF public parameter names map to bounded duration, lyrics and a single sample',()=>{
 const names=['selected_model','generation_mode','simple_query_input','simple_vocal_language','param_4','param_5','param_6','param_7','param_9','param_15','param_16','param_18','param_32','param_43','param_44']
 const labels={param_4:'Prompt',param_5:'Lyrics',param_6:'BPM (optional)',param_7:'Key Signature (optional)',param_9:'Vocal Language',param_15:'Audio Duration (seconds)',param_16:'batch size',param_32:'Thinking'}
 const info={named_endpoints:{'/generation_wrapper':{parameters:names.map(parameter_name=>({parameter_name,label:labels[parameter_name],parameter_default:null}))}}}
 const data=hfPayload(plan,30,'es',info)
 assert.equal(data[names.indexOf('param_5')],plan.lyrics);assert.equal(data[names.indexOf('param_15')],30);assert.equal(data[names.indexOf('param_16')],1)
 assert.throws(()=>hfPayload(plan,30,'es',{named_endpoints:{}}),/cambió/)
})
test('Fal submission uses canonical endpoint and never stores provider credentials',async()=>{
 const secret=key();const calls=[]
 const track=await submitSong(input,plan,secret,async(url,opts)=>{calls.push({url,opts});return new Response(JSON.stringify({request_id:id}))})
 assert.equal(calls[0].url,'https://queue.fal.run/fal-ai/minimax-music/v2.6')
 assert.equal(calls[0].opts.headers.Authorization,'Key '+secret)
 assert.equal(JSON.parse(calls[0].opts.body).lyrics,plan.lyrics)
 assert.equal(track.duration_s,0);assert.equal(JSON.stringify(track).includes(secret),false)
})
test('billing blocks and ambiguous submissions are not automatically retried',async()=>{
 let calls=0
 await assert.rejects(submitSong(input,plan,key(),async()=>{calls++;return new Response('{}',{status:402})}),e=>e.code==='billing_required')
 assert.equal(calls,1)
 calls=0
 await assert.rejects(submitSong(input,plan,key(),async()=>{calls++;throw Error('timeout')}),e=>e.code==='submission_unknown')
 assert.equal(calls,1)
})
test('missing credential is rejected before AI planning or generation',async()=>{
 let calls=0
 const request=new Request('https://api.test/api/v1/vocal-jobs',{method:'POST',body:JSON.stringify(input)})
 await assert.rejects(handleVocal(request,{AI:{run:()=>calls++}},'/api/v1/vocal-jobs',{}),e=>e.status===401)
 assert.equal(calls,0)
})
test('audio origins cannot redirect to an attacker or a local address',()=>{
 assert.equal(audioUrl('ace-step-hf',{url:HF_BASE+'/gradio_api/file=/tmp/gradio/song.mp3'}),HF_BASE+'/gradio_api/file=/tmp/gradio/song.mp3')
 for(const url of ['https://evil.test/song.mp3','http://127.0.0.1/song.mp3','https://notfal.media/song.mp3'])assert.throws(()=>audioUrl('minimax-fal',{url}),MusicError)
})
test('HF quota error never emits a successful or synthesized audio result',async()=>{
 const events=[];for await(const e of readEvents(hfStream(new Response(stream('event: error\ndata: null\n\n')))))events.push(e)
 assert.deepEqual(events.map(e=>e.event),['error']);assert.equal(events[0].data.code,'provider_quota_or_error')
})
test('HF completion without audio is an error',async()=>{
 const events=[];for await(const e of readEvents(hfStream(new Response(stream('event: complete\ndata: [null]\n\n')))))events.push(e)
 assert.equal(events[0].event,'error');assert.equal(events[0].data.code,'no_audio')
})
test('pending jobs survive reload without audio and strip credentials',async()=>{
 const track={id:'local-vocal-pending-test',provider_id:id,engine:'minimax-fal',_local:true,_vocal:true,status:'queued',credential:key(),providerKey:key()}
 await savePendingTrack(track)
 const restored=(await loadLocalTracks()).find(x=>x.id===track.id)
 assert.equal(restored.provider_id,id);assert.equal(restored.audio_url,undefined);assert.equal(restored.credential,undefined);assert.equal(restored.providerKey,undefined)
 await deleteLocalTrack(track.id)
})
test('resuming a completed job only reads it; the media host never sees credentials',async()=>{
 const secret=key();const calls=[]
 const track={id:'local-vocal-'+id,provider_id:id,engine:'minimax-fal',_local:true,_vocal:true,status:'queued'}
 const result=await observeVocal(track,secret,null,{fetcher:async(url,opts)=>{
   calls.push({url,opts})
   if(url.includes('/vocal-jobs/'))return new Response(JSON.stringify({status:'completed',audio_url:'https://fal.media/audio.mp3'}))
   return new Response(new Uint8Array([73,68,51,...new Array(253).fill(0)]),{headers:{'Content-Type':'audio/mpeg'}})
 }})
 assert.equal(result.status,'completed');assert.equal(calls.length,2)
 assert.ok(calls.every(x=>!x.opts?.method || x.opts.method==='GET'))
 assert.equal(calls[1].opts.headers,undefined)
 URL.revokeObjectURL(result.audio_url)
})

test('voice gateway preserves SSE content type and never echoes the key',async()=>{
 const secret='hf_'+key().replaceAll('-','')
 const request=new Request('https://api.test/api/v1/vocal-jobs/ace-step-hf/'+id,{headers:{'X-Music-Key':secret}})
 const result=await handleVocal(request,{},'/api/v1/vocal-jobs/ace-step-hf/'+id,{'content-type':'application/json'},async()=>new Response(stream('event: error\ndata: null\n\n')))
 assert.equal(result.headers.get('content-type'),'text/event-stream')
 assert.equal((await result.text()).includes(secret),false)
})
test('a mislabeled HTML file cannot be recorded as a completed song',async()=>{
 const track={provider_id:id,engine:'minimax-fal'}
 await assert.rejects(observeVocal(track,key(),null,{fetcher:async(url)=>url.includes('/vocal-jobs/')?new Response(JSON.stringify({status:'completed',audio_url:'https://fal.media/audio.mp3'})):new Response('<html>'+'.'.repeat(256),{headers:{'Content-Type':'audio/mpeg'}})}),e=>e.code==='invalid_audio')
})

test('Hugging Face account verification treats quota visibility as optional',async()=>{
 const {checkHfAccount}=await import('../../cloudflare/vocals.js')
 const secret=key();const urls=[]
 const account=await checkHfAccount(secret,async(url)=>{urls.push(url);return url.endsWith('whoami-v2')?new Response(JSON.stringify({name:'test-musician'})):new Response('{}',{status:403})})
 assert.equal(account.connected,true);assert.equal(account.quota,null);assert.equal(JSON.stringify(account).includes(secret),false)
 assert.ok(urls.every(url=>new URL(url).origin==='https://huggingface.co'))
})
test('invalid Hugging Face credentials stop before quota or generation calls',async()=>{
 const {checkHfAccount}=await import('../../cloudflare/vocals.js');let calls=0
 await assert.rejects(checkHfAccount(key(),async()=>{calls++;return new Response('{}',{status:401})}),e=>e.code==='provider_auth')
 assert.equal(calls,1)
})

test('a login password is rejected locally before account verification',async()=>{
 let calls=0
 await assert.rejects(connectHfAccount(key(),{fetcher:async()=>{calls++}}),e=>e.code==='invalid_credentials')
 assert.equal(calls,0)
})

test('a malformed account response cannot authenticate a session',async()=>{
 await assert.rejects(connectHfAccount('hf_'+key().replaceAll('-',''),{fetcher:async()=>new Response('{}')}),e=>e.code==='invalid_response')
})

test('an unreadable submission response or missing job id requires review before resending',async()=>{
 for(const response of [new Response('<html>upstream error</html>',{status:502}),new Response('{}',{status:202}),new Response('null',{status:202})]) {
  let calls=0
  await assert.rejects(startVocal(input,key(),{fetcher:async()=>{calls++;return response}}),e=>e.code==='submission_unknown')
  assert.equal(calls,1)
 }
})
