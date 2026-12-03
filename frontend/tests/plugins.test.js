import {test} from 'node:test'
import assert from 'node:assert/strict'
import {submitGpu,collectGpu} from '../src/plugins/jobs.js'
import {ownedPlugins,gpuPlugins} from '../src/plugins/providers.js'
const preview={mode:'preview',prompt:'Charango acústico',lyrics:'',duration_s:15}
const id='0123456789abcdef'
const media='https://facebook-musicgen.hf.space/gradio_api/file=audio.wav'
const json=(body,status=200)=>Response.json(body,{status})
const schema=(endpoint,params)=>json({named_endpoints:{['/'+endpoint]:{parameters:params.map(parameter_name=>({parameter_name})),returns:[{component:'Audio'}]}}})
const musicInfo=()=>schema('predict_batched',['texts','melodies'])
const done=url=>new Response('event: complete\ndata: '+JSON.stringify([{url}])+'\n\n')
test('submit persists intent before a single POST and resumes only by event id',async()=>{
 const log=[],posted=[]
 const fetcher=async(url,opts)=>{
   if(url.endsWith('/info'))return musicInfo()
   assert.equal(log.at(-1).status,'submitting');posted.push(opts);return json({event_id:id})
 }
 const job=await submitGpu(preview,null,{fetcher,save:async j=>log.push(j)})
 assert.equal(job.provider_id,id);assert.equal(posted.length,1);assert.equal(posted[0].headers.Authorization,undefined)
 const bytes=new Uint8Array(64);bytes.set(new TextEncoder().encode('RIFF0000WAVE'))
 const out=await collectGpu(structuredClone(job),null,{save:async j=>log.push(j),fetcher:async(url,opts)=>{
   assert.notEqual(opts.method,'POST')
   if(url.endsWith(id))return done(media)
   assert.equal(url,media);return new Response(bytes,{headers:{'content-type':'audio/wav'}})
 }})
 assert.equal(out.status,'completed');assert.equal(log.at(-1).plugin_media,media)
 URL.revokeObjectURL(out.audio_url)
})
test('unsupported API is skipped before submission; ambiguous sends are never replayed',async()=>{
 let posts=0
 const saves=[]
 await assert.rejects(submitGpu({...preview,mode:'instrumental'},null,{save:async j=>saves.push(j),fetcher:async(url,opts)=>{
   if(url.includes('v1-5') && url.endsWith('/info'))return json({},503)
   if(url.endsWith('/info'))return schema('__call__',['audio_duration','prompt','lyrics'])
   assert.deepEqual(JSON.parse(opts.body).data,[15,'Charango acústico, instrumental, no vocals','[instrumental]'])
   posts++;throw new Error('lost after sending')
 }}),/sin confirmar/)
 assert.equal(posts,1);assert.equal(saves.at(-1).engine,'ace');assert.equal(saves.at(-1).status,'uncertain')
})
test('quota refusal retains failed job and does not change account or retry',async()=>{
 const rows=[];let posts=0
 await assert.rejects(submitGpu(preview,{username:'owner',token:'example'},{save:async j=>rows.push(j),fetcher:async(url,opts)=>{
  if(url.endsWith('/info'))return musicInfo()
  posts++;assert.equal(opts.headers.Authorization,'Bearer example');return json({},429)
 }}),/Cuota/)
 assert.equal(posts,1);assert.equal(rows.at(-1).status,'failed');assert.ok(!JSON.stringify(rows).includes('example'))
})
test('account inventory excludes foreign hosts, private and incompatible Spaces',async()=>{
 const space={id:'owner/musicgen',author:'owner',sdk:'gradio',subdomain:'owner-musicgen'}
 const plugins=await ownedPlugins('owner','example',async(url,opts)=>{
  assert.equal(new URL(url).hostname,'huggingface.co');assert.equal(opts.headers.Authorization,'Bearer example')
  return json([space,{...space,author:'other'},{...space,private:true},{...space,subdomain:'a.invalid/'},{...space,id:'owner/text'}])
 })
 assert.equal(plugins.length,1);assert.equal(plugins[0].id,'musicgen')
 const job={engine:'musicgen',account:'owner',provider_id:id,plugin_host:'unverified'}
 await assert.rejects(collectGpu(job,{username:'owner',token:'example',plugins},{fetcher:()=>assert.fail('unexpected destination')}),/propietaria/)
})
test('after SSE completes, retries only download the validated file, without credentials',async()=>{
 const job={engine:'musicgen',account:'owner',provider_id:id,plugin_host:gpuPlugins[2].host,plugin_media:media}
 await assert.rejects(collectGpu(job,{username:'owner',token:'example'},{fetcher:async(url,opts)=>{
  assert.equal(url,media);assert.equal(opts.headers,undefined);return new Response('invalid')
 }}),/no válido/)
 await assert.rejects(collectGpu({...job,plugin_media:'https://other.example/audio'},null),/Conecta/)
})

test('ACE 1.5 text-to-music fills required empty reference and extraction slots',()=>{
 const names=['generation_mode','simple_query_input','simple_vocal_language','param_4','param_5','param_9','param_15','param_16','param_32']
 const params=[...names.map(parameter_name=>({parameter_name})),...[['param_14','Audio'],['param_17','Audio'],['param_18','Textbox'],['param_47','Dropdown']].map(([parameter_name,component])=>({parameter_name,component,parameter_has_default:false}))]
 assert.deepEqual(gpuPlugins[0].build(params,{...preview,language:'es',mode:'voice'}).slice(-4),[null,null,'',null])
 assert.throws(()=>gpuPlugins[0].build([...params,{parameter_name:'unexpected'}],preview),/obligatorio/)
})
