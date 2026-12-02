import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker, { parsePlan } from '../../cloudflare/worker.js'
import { getApiBase, CLOUD_API } from '../src/api.js'
const origin='https://eddyflores100-lang.github.io'
const env={ AI:{run:async()=>({response:'{"title":"Cumbia Solar","genre":"cumbia","bpm":100,"key":"Am"}'})},PLAN_LIMITER:{limit:async()=>({success:true})} }
const request=data=>new Request('https://api.test/api/v1/plan',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)})
test('Pages migrates the broken relative API setting',()=>{
 const saved=new Map([['melodia.apiBase','/api/v1']])
 globalThis.window={location:{hostname:'eddyflores100-lang.github.io',search:''}}
 globalThis.localStorage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)}
 try {assert.equal(getApiBase(),CLOUD_API);assert.equal(saved.has('melodia.apiBase'),false)}
 finally {delete globalThis.window;delete globalThis.localStorage}
})
test('health distinguishes real API from browser storage',async()=>{
 const r=await worker.fetch(new Request('https://api.test/api/v1/health',{headers:{Origin:origin}}),env)
 const body=await r.json();assert.equal(body.storage,'browser');assert.equal(body.vocals,false)
 assert.equal(r.headers.get('access-control-allow-origin'),origin)
})
test('cloud planning returns validated musical parameters',async()=>{
 const r=await worker.fetch(request({prompt:'cumbia alegre',duration_s:15}),env)
 assert.equal(r.status,200)
 const {plan}=await r.json();assert.equal(plan.bpm,100);assert.equal(plan.genre,'cumbia');assert.equal(plan.planner,'cloudflare-ai')
})
test('invalid origins and requests are rejected',async()=>{
 assert.equal((await worker.fetch(new Request('https://api.test/api/v1/health',{headers:{Origin:'https://bad.test'}}),env)).status,403)
 assert.equal((await worker.fetch(request({prompt:'x',duration_s:15}),env)).status,422)
 assert.equal((await worker.fetch(request({prompt:'cumbia',duration_s:600}),env)).status,422)
})
test('rate limits and AI failures never pretend success',async()=>{
 assert.equal((await worker.fetch(request({prompt:'cumbia'}),{...env,PLAN_LIMITER:{limit:async()=>({success:false})}})).status,429)
 assert.equal((await worker.fetch(request({prompt:'cumbia'}),{...env,AI:{run:async()=>{throw Error('offline')}}})).status,502)
})
test('untrusted model parameters cannot select unsupported presets',()=>{
 const p=parsePlan('{"genre":"unknown","bpm":99999,"key":"<script>"}',{prompt:'cumbia',duration_s:15})
 assert.equal(p.genre,'cumbia');assert.ok(p.bpm<200);assert.notEqual(p.key,'<script>')
})
