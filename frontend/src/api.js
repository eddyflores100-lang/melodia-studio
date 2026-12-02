/* Cliente REST del backend MelodIA. La URL base es configurable para que el
   frontend publicado en GitHub Pages (u otro host estático) pueda conectarse a
   un backend real: ?api=http://host:puerto en la URL, o el campo "Backend API"
   de la barra lateral (se guarda en localStorage). */

export const CLOUD_API = 'https://melodia-api.eddyflores100.workers.dev/api/v1'
const isPages = () => typeof window !== 'undefined' && window.location.hostname === 'eddyflores100-lang.github.io'
const defaultBase = () => isPages() ? CLOUD_API : '/api/v1'

function normalize(u) {
  let s = String(u || '').trim().replace(/\/+$/, '')
  // El usuario puede pegar la raíz del backend (http://localhost:8000);
  // completamos el prefijo de la API si falta.
  if (s && !/\/api\/v1$/.test(s)) s += '/api/v1'
  return s
}

export function getApiBase() {
  if (typeof window === 'undefined') return defaultBase()
  const q = new URLSearchParams(window.location.search).get('api')
  if (q) localStorage.setItem('melodia.apiBase', normalize(q))
  const saved = normalize(localStorage.getItem('melodia.apiBase'))
  // Migrate the old Pages setting, which incorrectly targeted GitHub as an API.
  if (isPages() && saved === '/api/v1') { localStorage.removeItem('melodia.apiBase'); return CLOUD_API }
  return saved || defaultBase()
}

export function setApiBase(u) {
  localStorage.setItem('melodia.apiBase', normalize(u))
}

async function req(path, opts) {
  let r
  try {
    r = await fetch(getApiBase() + path, { credentials: 'include', ...opts, signal: AbortSignal.timeout(30000) })
  } catch {
    // Red caída (backend apagado, CORS, host inalcanzable)
    const err = new Error('network error')
    err.network = true
    throw err
  }
  if (!r.ok) {
    let detail = r.statusText
    try {
      const body = await r.json()
      detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail || body)
    } catch { /* keep statusText */ }
    const err = new Error(detail)
    err.status = r.status
    throw err
  }
  return r.json()
}

export const getHealth = () => req('/health')
export const requestPlan = (payload) => req('/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })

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
  const r = await fetch(getApiBase() + '/references', { method: 'POST', body: fd, credentials: 'include', signal: AbortSignal.timeout(60000) })
  if (!r.ok) throw new Error('upload failed')
  return r.json()
}

export const trackAudioUrl = (id) => `${getApiBase()}/tracks/${id}/audio`
export const trackMidiUrl = (id) => `${getApiBase()}/tracks/${id}/midi`
export const trackStemUrl = (id, name) => `${getApiBase()}/tracks/${id}/stems/${name}`

/* El backend devuelve rutas relativas (/api/v1/tracks/.../audio) pensadas para
   su mismo origen (docker). Cuando el frontend vive en otro origen (GitHub
   Pages, server estático) hay que resolverlas contra el origen de la API. */
export function absUrl(u) {
  if (!u) return u
  if (/^(https?:|blob:|data:)/i.test(u)) return u
  try {
    return new URL(u, getApiBase()).href
  } catch {
    return u
  }
}
