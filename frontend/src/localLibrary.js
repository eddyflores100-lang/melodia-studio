const urls = new Map()
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('melodia-library', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('tracks', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function transaction(mode, action) {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('tracks', mode)
      const req = action(tx.objectStore('tracks'))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'))
    })
  } finally { db.close() }
}
export async function saveLocalTrack(track) {
  const response = await fetch(track.audio_url)
  if (!response.ok) throw new Error('Unable to save audio')
  const audio = await response.blob()
  if (!audio.size) throw new Error('Empty audio')
  await transaction('readwrite', (store) => store.put({ ...track, audio_url: undefined, audio }))
  urls.set(track.id, track.audio_url)
}
async function restoreTrack({audio,...track}) {
  if(!audio?.size)return {...track,audio_url:undefined}
  let mime=audio.type || track._audioMime
  if(!mime?.startsWith('audio/')){
    const bytes=new Uint8Array(await audio.slice(0,12).arrayBuffer())
    const signature=String.fromCharCode(...bytes)
    if(signature.startsWith('RIFF') && signature.endsWith('WAVE'))mime='audio/wav'
    else if(signature.startsWith('ID3') || (bytes[0]===255 && (bytes[1]&224)===224))mime='audio/mpeg'
    else if(signature.startsWith('fLaC'))mime='audio/flac'
    else if(signature.startsWith('OggS'))mime='audio/ogg'
  }
  if(!urls.has(track.id))urls.set(track.id,URL.createObjectURL(audio.type===mime ? audio : audio.slice(0,audio.size,mime)))
  return {...track,_audioMime:mime,audio_url:urls.get(track.id)}
}
export async function savePendingTrack(track) {
  const { credential, providerKey, ...safe } = track
  // A second tab or a late progress event can arrive after the audio was saved.
  // Read and conditionally write in the same IndexedDB transaction.
  const previous=await transaction('readwrite',store=>{
    const request=store.get(track.id)
    request.onsuccess=()=>{
      if(!request.result?.audio?.size)store.put({...safe,plugin_media:safe.plugin_media || request.result?.plugin_media,audio_url:undefined,audio:null})
    }
    return request
  })
  return previous?.audio?.size ? restoreTrack(previous) : track
}
export async function loadLocalTracks() {
  const rows=await transaction('readonly',store=>store.getAll())
  return Promise.all(rows.sort((a,b)=>(b.created_at || '').localeCompare(a.created_at || '')).map(restoreTrack))
}
export async function deleteLocalTrack(id) {
  await transaction('readwrite', (store) => store.delete(id))
  if (urls.has(id)) URL.revokeObjectURL(urls.get(id))
  urls.delete(id)
}
