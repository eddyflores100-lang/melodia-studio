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
export async function savePendingTrack(track) {
  // Pending GPU jobs contain no audio and no credential.
  const { credential, providerKey, ...safe } = track
  await transaction('readwrite', store => store.put({ ...safe, audio_url: undefined, audio: null }))
}
export async function loadLocalTracks() {
  const rows = await transaction('readonly', (store) => store.getAll())
  return rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).map(({ audio, ...track }) => {
    if (audio && !urls.has(track.id)) urls.set(track.id, URL.createObjectURL(audio))
    return { ...track, audio_url: urls.get(track.id) }
  })
}
export async function deleteLocalTrack(id) {
  await transaction('readwrite', (store) => store.delete(id))
  if (urls.has(id)) URL.revokeObjectURL(urls.get(id))
  urls.delete(id)
}
