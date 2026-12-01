const BASE = '/api/v1'

async function req(path, opts) {
  const r = await fetch(BASE + path, opts)
  if (!r.ok) {
    let detail = r.statusText
    try {
      const body = await r.json()
      detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail || body)
    } catch { /* keep statusText */ }
    throw new Error(detail)
  }
  return r.json()
}

export const getEngines = () => req('/engines')
export const getGenres = () => req('/genres')
export const getTrack = (id) => req(`/tracks/${id}`)
export const listTracks = (limit = 60) => req(`/tracks?limit=${limit}`)
export const deleteTrack = (id) => req(`/tracks/${id}`, { method: 'DELETE' })

export const compose = (payload) =>
  req('/compose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

export async function uploadReference(file) {
  const fd = new FormData()
  fd.append('file', file)
  const r = await fetch(BASE + '/references', { method: 'POST', body: fd })
  if (!r.ok) throw new Error('upload failed')
  return r.json()
}

export const trackAudioUrl = (id) => `${BASE}/tracks/${id}/audio`
export const trackMidiUrl = (id) => `${BASE}/tracks/${id}/midi`
export const trackStemUrl = (id, name) => `${BASE}/tracks/${id}/stems/${name}`
