import { test, before, beforeEach, afterEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'
import { build } from 'esbuild'
import 'fake-indexeddb/auto'

let React, act, createRoot, App, root, dom, buildDir
let calls, accountResponse, jobResponse, jobSignal, streamController
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const tick = () => new Promise(resolve => setImmediate(resolve))
const key = () => 'hf_' + crypto.randomUUID().replaceAll('-', '')
const button = text => [...document.querySelectorAll('button')].find(el => el.textContent.trim() === text && !el.closest('[hidden]') && (!el.closest('dialog') || el.closest('dialog').open) && !el.matches(':disabled'))
async function click(el) { assert.ok(el, 'Expected an available button'); await act(async () => { el.click(); await tick() }) }
async function fill(el, value) {
  assert.ok(el, 'Expected an input')
  await act(async () => {
    const prototype = el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(el, value)
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    await tick()
  })
}
async function connect(secret = key()) {
  await click(button('Canción con voz'))
  await click(button('Conectar mi Hugging Face'))
  await fill(document.querySelector('.music-dialog input'), secret)
  await click(button('Verificar y conectar'))
  return secret
}

before(async () => {
  dom = new JSDOM('<div id="root"></div>', { url: 'https://eddyflores100-lang.github.io/melodia-studio/', pretendToBeVisual: true })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true })
  globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window)
  globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window)
  // Model dialog visibility in the DOM test; the browser check covers native focus.
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new dom.window.Event('close')) }
  React = await import('react')
  act = React.act
  ;({ createRoot } = await import('react-dom/client'))
  buildDir = await mkdtemp(fileURLToPath(new URL('../.test-build-', import.meta.url)))
  const output = buildDir + '/App.mjs'
  await build({ entryPoints: [fileURLToPath(new URL('../src/App.jsx', import.meta.url))], outfile: output, bundle: true, platform: 'node', format: 'esm', jsx: 'automatic', define: { 'import.meta.env.BASE_URL': JSON.stringify('/melodia-studio/') }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' })
  ;({ default: App } = await import(pathToFileURL(output).href))
})

beforeEach(async () => {
  window.history.replaceState(null, '', window.location.pathname)
  localStorage.clear()
  calls = []
  accountResponse = () => json({ connected: true, username: 'studio-test', quota: null })
  jobResponse = () => json({ detail: 'Sin cuota para esta prueba', code: 'provider_quota' }, 429)
  jobSignal = streamController = null
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts })
    const path = new URL(url).pathname
    if (path.endsWith('/health')) return json({ storage: 'browser', status: 'ok' })
    if (path.endsWith('/engines')) return json({ mode: 'browser-render', engines: [] })
    if (path.endsWith('/genres')) return json({ genres: [] })
    if (path.endsWith('/vocal-account')) return accountResponse()
    if (path.endsWith('/vocal-jobs')) return jobResponse()
    if (path.includes('/vocal-jobs/')) {
      jobSignal = opts.signal
      return new Response(new ReadableStream({ start(controller) { streamController = controller } }), { headers: { 'Content-Type': 'text/event-stream' } })
    }
    throw new Error('Unexpected network destination in studio test')
  }
  await Promise.all(['melodia-library','melodia-console'].map(name => new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = resolve
    request.onerror = request.onblocked = () => reject(new Error('Library database is still open'))
  })))
  root = createRoot(document.getElementById('root'))
  await act(async () => { root.render(React.createElement(App)); await tick() })
  await click([...document.querySelectorAll('.sb-nav button')].find(el => el.textContent.trim() === 'Crear'))
  const mode=document.querySelector('.composer-fields select')
  await act(async()=>{mode.value='manual';mode.dispatchEvent(new window.Event('change',{bubbles:true}));await tick()})
})

afterEach(async () => { await act(async () => { root.unmount(); await tick() }) })
after(async () => { dom.window.close(); await rm(buildDir, { recursive: true, force: true }) })

test('idea, lyrics and verified session survive library navigation and mode changes', async () => {
  const secret = await connect()
  await fill(document.querySelector('.prompt-input'), 'Cumbia original del estudio')
  await fill(document.querySelector('.vocal-lyrics textarea'), '[Verse]\nMi letra original')
  await click(button('Biblioteca & DSP Matrix'))
  await click(button('Crear'))
  assert.equal(document.querySelector('.prompt-input').value, 'Cumbia original del estudio')
  assert.equal(document.querySelector('.vocal-lyrics textarea').value, '[Verse]\nMi letra original')
  assert.match(document.querySelector('.vocal-setup').textContent, /Cuenta autenticada: studio-test/)
  await click(button('Instrumental'))
  await click(button('Canción con voz'))
  assert.match(document.querySelector('.vocal-setup').textContent, /Cuenta autenticada: studio-test/)
  assert.equal(calls.filter(call => call.url.endsWith('/vocal-account')).length, 1)
  assert.equal(JSON.stringify(localStorage).includes(secret), false)
  await click(button('Editar conexión'))
  assert.equal(document.querySelector('.music-dialog input').value, secret)
  await click(button('Cerrar'))
  await click(button('Desconectar'))
  assert.match(document.querySelector('.studio-strip').textContent, /CONEXIÓN PENDIENTE/)
})

test('Create opens the studio connection dialog; an account password never reaches the API', async () => {
  await click(button('Canción con voz'))
  await fill(document.querySelector('.prompt-input'), 'Canción original')
  await click(document.querySelector('.compose-row button'))
  assert.equal(document.querySelector('.music-dialog').open, true)
  await fill(document.querySelector('.music-dialog input'), crypto.randomUUID())
  await click(button('Verificar y conectar'))
  assert.equal(document.querySelector('.music-dialog').open, true)
  assert.match(document.querySelector('.music-dialog [role="alert"]').textContent, /hf_/)
  assert.equal(calls.filter(call => /vocal-account|vocal-jobs/.test(call.url)).length, 0)
})

test('a rejected account stays in the dialog and never appears as connected', async () => {
  accountResponse = () => json({ detail: 'Credencial rechazada', code: 'provider_auth' }, 401)
  await connect()
  assert.equal(document.querySelector('.music-dialog').open, true)
  assert.match(document.querySelector('.music-dialog [role="alert"]').textContent, /Credencial rechazada/)
  assert.match(document.querySelector('.studio-strip').textContent, /CONEXIÓN PENDIENTE/)
})

test('vocal creation remains in the studio API and a quota error never starts an instrumental', async () => {
  await connect()
  await fill(document.querySelector('.prompt-input'), 'Cumbia con cantante en español')
  await click(document.querySelector('.compose-row button'))
  const submissions = calls.filter(call => call.url.endsWith('/vocal-jobs'))
  assert.equal(submissions.length, 1)
  assert.equal(JSON.parse(submissions[0].opts.body).engine, 'ace-step-hf')
  assert.ok(calls.every(call => new URL(call.url).origin === 'https://melodia-api.eddyflores100.workers.dev'))
  assert.match(document.querySelector('.composer-card').textContent, /Sin cuota para esta prueba/)
  assert.equal(calls.some(call => call.url.endsWith('/plan')), false)
})

for (const code of ['provider_quota_or_error', 'provider_auth']) test(`library navigation keeps the submitted job alive after ${code}`, async () => {
  const providerId = crypto.randomUUID()
  jobResponse = () => json({ track: { id: `local-vocal-ace-step-hf-${providerId}`, provider_id: providerId, engine: 'ace-step-hf', _vocal: true, _local: true, title: 'Prueba', prompt: 'Cumbia original', status: 'queued', stage: 'queued', progress: 10 } }, 202)
  await connect()
  await fill(document.querySelector('.prompt-input'), 'Cumbia original')
  await click(document.querySelector('.compose-row button'))
  assert.ok(jobSignal)
  await click([...document.querySelectorAll('.sb-nav button')].find(el => el.textContent.startsWith('Biblioteca')))
  assert.equal(jobSignal.aborted, false)
  await act(async () => {
    streamController.enqueue(new TextEncoder().encode(`event: error\ndata: ${JSON.stringify({ detail: 'No se pudo completar esta prueba', code })}\n\n`))
    streamController.close()
    await tick()
  })
  assert.equal(document.querySelector('.lib-head h2').closest('[hidden]')?.hidden, true)
  assert.equal(document.querySelector('.music-dialog').open, false)
  assert.equal(calls.filter(call => call.url.endsWith('/vocal-jobs')).length, 1)
  if (code === 'provider_auth') {
    await click(button('Crear'))
    assert.equal(document.querySelector('.music-dialog').open, true)
  }
})

test('automatic GPU submission releases the composer and reattaches after reopening without another POST',async()=>{
 async function choose(select,value){await act(async()=>{select.value=value;select.dispatchEvent(new window.Event('change',{bubbles:true}));await tick()})}
 await choose(document.querySelector('.composer-fields select'),'plugins')
 await choose(document.querySelector('.vocal-setup select'),'gpu-preview')
 const fallback=globalThis.fetch
 let posts=0,reads=0
 globalThis.fetch=async(url,opts={})=>{
   if(!String(url).includes('facebook-musicgen.hf.space'))return fallback(url,opts)
   if(url.endsWith('/info'))return json({named_endpoints:{'/predict_batched':{parameters:[{parameter_name:'texts'},{parameter_name:'melodies'}],returns:[{component:'Audio'}]}}})
   if(opts.method==='POST'){posts++;return json({event_id:'test0000000000000001'})}
   reads++;return new Response(new ReadableStream({start(){}}))
 }
 await fill(document.querySelector('.prompt-input'),'Quena y charango')
 await click(document.querySelector('.compose-row button'))
 for(let i=0;i<10 && !reads;i++)await act(tick)
 assert.equal(posts,1);assert.equal(reads,1);assert.equal(document.querySelector('.compose-row button').disabled,false)
 await click(button('Plugins / GPU'));assert.match(document.querySelector('.plugin-panel').textContent,/Quena y charango/)
 await act(async()=>{root.unmount();await tick()})
 root=createRoot(document.getElementById('root'))
 await act(async()=>{root.render(React.createElement(App));await tick()})
 for(let i=0;i<15 && reads<2;i++)await act(tick)
 assert.equal(posts,1);assert.equal(reads,2)
})

test('library displays audio examples and keeps failed jobs out of playable tracks',async()=>{
  const request=indexedDB.open('melodia-library',1)
  await new Promise((resolve,reject)=>{
    request.onerror=reject
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('tracks','readwrite')
      tx.objectStore('tracks').put({id:'local-plugin-test',_plugin:true,_local:true,engine:'ace',title:'Cumbia sin resultado',status:'failed',error:'Sin audio del proveedor',audio:null})
      tx.oncomplete=()=>{db.close();resolve()}
      tx.onerror=reject
    }
  })
  await click(button('Biblioteca & DSP Matrix'))
  await click(button('Actualizar'))
  assert.equal(document.querySelectorAll('.song-card').length,0)
  assert.equal(document.querySelectorAll('.library-examples audio[controls]').length,3)
  await click([...document.querySelectorAll('.archive-types button')].find(el=>el.textContent.includes('Trabajos sin audio')))
  assert.match(document.querySelector('.library-jobs').textContent,/Cumbia sin resultado.*Falló.*Sin audio del proveedor/)
  assert.equal(document.querySelectorAll('.library-jobs audio').length,0)
})
