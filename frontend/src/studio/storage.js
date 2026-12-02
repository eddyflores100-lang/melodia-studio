import { validateAsset, validateProject, MAX_SAMPLES } from './model.js'

function open() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('melodia-console',1)
    request.onupgradeneeded = () => { for (const name of ['projects','assets','prefs']) request.result.createObjectStore(name,{keyPath:'id'}) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function transaction(stores, mode, action) {
  const db = await open()
  try { return await new Promise((resolve,reject) => { const tx=db.transaction(stores,mode); const result=action(tx); tx.oncomplete=()=>resolve(result); tx.onerror=tx.onabort=()=>reject(tx.error || new Error('No se pudo guardar la sesión.')) }) }
  finally { db.close() }
}
export async function saveAssets(assets) { await transaction(['assets'],'readwrite',tx=>assets.forEach(asset=>tx.objectStore('assets').put(validateAsset(asset)))) }
export async function saveProject(project) { await transaction(['projects','prefs'],'readwrite',tx=>{tx.objectStore('projects').put({...project,updatedAt:Date.now()});tx.objectStore('prefs').put({id:'active',value:project.id})}) }
export async function listProjects() { let rows=[];await transaction(['projects'],'readonly',tx=>{const r=tx.objectStore('projects').getAll();r.onsuccess=()=>{rows=r.result}});return rows.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)).map(p=>({id:p.id,name:p.name,updatedAt:p.updatedAt})) }
export async function loadProject(id) {
  let active=id, project
  if(!active)await transaction(['prefs'],'readonly',tx=>{const r=tx.objectStore('prefs').get('active');r.onsuccess=()=>{active=r.result?.value}})
  if(!active)return null
  await transaction(['projects'],'readonly',tx=>{const r=tx.objectStore('projects').get(active);r.onsuccess=()=>{project=r.result}})
  if(!project)return null
  const assets={}
  const ids=[...new Set(project.tracks.flatMap(t=>t.clips.map(c=>c.assetId)).filter(Boolean))]
  await transaction(['assets'],'readonly',tx=>{for(const id of ids){const r=tx.objectStore('assets').get(id);r.onsuccess=()=>{if(r.result)assets[id]=validateAsset(r.result)}}})
  return {project:validateProject(project,assets),assets}
}
const b64 = array => { const bytes=new Uint8Array(array.buffer,array.byteOffset,array.byteLength);let text='';for(let i=0;i<bytes.length;i+=24576)text+=String.fromCharCode(...bytes.subarray(i,i+24576));return btoa(text) }
export function serializeProject(project,assets) {
  const ids=[...new Set(project.tracks.flatMap(t=>t.clips.map(c=>c.assetId)).filter(Boolean))]
  return JSON.stringify({format:'melodia-project',version:1,project,assets:ids.map(id=>{const a=assets[id];return {id:a.id,name:a.name,sampleRate:a.sampleRate,channels:a.channels.map(b64)}})})
}
export function deserializeProject(text) {
  const data=JSON.parse(text)
  if(data.format!=='melodia-project' || !Array.isArray(data.assets) || data.assets.length>256)throw new Error('Selecciona un proyecto .melodia válido.')
  let samples=0
  const assets={}
  for(const row of data.assets){
    if(!Array.isArray(row.channels) || ![1,2].includes(row.channels.length))throw new Error('El proyecto contiene audio dañado.')
    const channels=row.channels.map(value=>{
      if(typeof value!=='string')throw new Error('El proyecto contiene audio dañado.')
      samples+=Math.floor(value.length*.75/4)
      if(samples>MAX_SAMPLES)throw new Error('El proyecto supera el límite de memoria de esta consola.')
      const binary=atob(value),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0))
      if(bytes.length%4)throw new Error('El proyecto contiene audio dañado.')
      return new Float32Array(bytes.buffer)
    })
    if(assets[row.id])throw new Error('El proyecto contiene archivos repetidos.')
    assets[row.id]=validateAsset({id:row.id,name:row.name,sampleRate:row.sampleRate,channels})
  }
  return {project:validateProject(data.project,assets),assets}
}
