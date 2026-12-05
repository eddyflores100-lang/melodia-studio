import {sampledInstruments} from '../acoustic/bank.js'
export const COLORS = ['#b7a5fb', '#efa65d', '#6bcdb3', '#6db9ea', '#ed8fae', '#c6d07d']
export const MAX_TRACKS = 16
export const MAX_SAMPLES = 96_000_000
export const uid = () => crypto.randomUUID()
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0))
export const dbToGain = db => db <= -60 ? 0 : 10 ** (db / 20)
export const gainToDb = n => n > 0 ? 20 * Math.log10(n) : -Infinity
export const clipDuration = (clip, bpm) => clip.notes ? clip.beats * 60 / bpm : clip.duration
export const projectDuration = project => Math.max(0, ...project.tracks.flatMap(track => track.clips.filter(clip=>!clip.notes || clip.notes.length).map(clip => clip.start + clipDuration(clip, project.bpm))))
export const hasAudio = project => project.tracks.some(track => track.clips.some(clip => clip.assetId || clip.notes?.length))
export const audible = (track, tracks) => !track.muted && (!tracks.some(t => t.solo && !t.muted) || track.solo)
export const snapTime = (seconds, project) => Math.max(0, project.snap ? Math.round(seconds / (60 / project.bpm / 4)) * (60 / project.bpm / 4) : seconds)
export const formatTime = seconds => `${String(Math.floor(Math.max(0, seconds) / 60)).padStart(2, '0')}:${(Math.max(0, seconds) % 60).toFixed(2).padStart(5, '0')}`
export const noteName = pitch => `${['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][pitch % 12]}${Math.floor(pitch / 12) - 1}`

export function newTrack(name, index = 0, type = 'audio') {
  return { id: uid(), name, type, color: COLORS[index % COLORS.length], gainDb: 0, pan: 0, depth: 0, output: 0, muted: false, solo: false, channelComp: false, eq: { low: 0, mid: 0, presence: 0, high: 0 }, reverb: 0, delay: 0, instrument: type === 'midi' ? 'piano' : 'triangle', clips: type === 'midi' ? [{ id: uid(), name: 'Patrón MIDI', start: 0, beats: 16, notes: [] }] : [] }
}
export function newProject() {
  return { id: uid(), version: 1, name: 'Sesión sin título', bpm: 120, snap: true, master: { gainDb: 0, compressor: false }, loop: { enabled: false, start: 0, end: 8 }, tracks: [newTrack('Audio 01', 0), newTrack('Audio 02', 1), newTrack('Audio 03', 2), newTrack('Teclado', 3, 'midi')] }
}
export function editTrack(project, id, patch) {
  return { ...project, tracks: project.tracks.map(t => t.id === id ? { ...t, ...patch } : t) }
}
export function editClip(project, trackId, clipId, patch) {
  const track = project.tracks.find(t => t.id === trackId)
  return track ? editTrack(project, trackId, { clips: track.clips.map(c => c.id === clipId ? { ...c, ...patch } : c) }) : project
}
export function addAudio(project, asset, targetId, start = 0) {
  let track = project.tracks.find(t => t.id === targetId && t.type === 'audio')
  if (!track) {
    if (project.tracks.length >= MAX_TRACKS) throw new Error('La sesión admite hasta 16 pistas.')
    track = newTrack(asset.name, project.tracks.length)
    project = { ...project, tracks: [...project.tracks, track] }
  }
  const clip = { id: uid(), name: asset.name, assetId: asset.id, start: Math.max(0, start), offset: 0, duration: asset.duration, fadeIn: 0, fadeOut: 0 }
  return { project: editTrack(project, track.id, { clips: [...track.clips, clip] }), trackId: track.id, clipId: clip.id }
}
export function splitClip(project, trackId, clipId, cursor) {
  const track = project.tracks.find(t => t.id === trackId)
  const clip = track?.clips.find(c => c.id === clipId)
  if (!clip) return project
  const cut = cursor - clip.start, duration = clipDuration(clip, project.bpm)
  if (cut < .02 || cut > duration - .02) return project
  let left, right
  if (clip.notes) {
    const beat = cut * project.bpm / 60
    left = { ...clip, beats: beat, notes: clip.notes.filter(n => n.beat < beat).map(n => ({ ...n, length: Math.min(n.length, beat - n.beat) })) }
    right = { ...clip, id: uid(), start: cursor, beats: clip.beats - beat, notes: clip.notes.filter(n => n.beat + n.length > beat).map(n => ({ ...n, id: uid(), beat: Math.max(0, n.beat - beat), length: n.beat < beat ? n.beat + n.length - beat : n.length })) }
  } else {
    left = { ...clip, duration: cut, fadeOut: Math.min(clip.fadeOut, cut) }
    right = { ...clip, id: uid(), start: cursor, offset: clip.offset + cut, duration: duration - cut, fadeIn: 0 }
  }
  return editTrack(project, trackId, { clips: track.clips.flatMap(c => c.id === clipId ? [left, right] : [c]) })
}
export function trimAudio(clip, edge, delta, assetDuration) {
  if (clip.notes) return clip
  if (edge === 'left') {
    const d = clamp(delta, Math.max(-clip.offset, -clip.start), clip.duration - .02)
    return { ...clip, start: clip.start + d, offset: clip.offset + d, duration: clip.duration - d, fadeIn: Math.min(clip.fadeIn, clip.duration - d) }
  }
  const duration = clamp(clip.duration + delta, Math.min(.02, assetDuration - clip.offset), assetDuration - clip.offset)
  return { ...clip, duration, fadeIn: Math.min(clip.fadeIn, duration / 2), fadeOut: Math.min(clip.fadeOut, duration / 2) }
}
export function audioPeaks(asset, offset = 0, duration = asset.duration, bins = 220) {
  const data = asset.channels[0], peaks = []
  const from = Math.max(0, Math.floor(offset * asset.sampleRate)), count = Math.min(data.length - from, Math.floor(duration * asset.sampleRate))
  for (let b = 0; b < bins; b++) {
    const start = from + Math.floor(b * count / bins), end = from + Math.floor((b + 1) * count / bins)
    let low = 0, high = 0
    for (let i = start; i < end; i += Math.max(1, Math.floor((end - start) / 24))) { low = Math.min(low, data[i]); high = Math.max(high, data[i]) }
    peaks.push([low, high])
  }
  return peaks
}
export function validateAsset(asset) {
  if (!asset || !asset.id || !Array.isArray(asset.channels) || ![1,2].includes(asset.channels.length) || !Number.isInteger(asset.sampleRate) || asset.sampleRate < 8000 || asset.sampleRate > 192000) throw new Error('El archivo de audio no es válido.')
  const length = asset.channels[0]?.length
  if (!length || length > asset.sampleRate * 600 || asset.channels.some(c => !(c instanceof Float32Array) || c.length !== length)) throw new Error('Usa audio mono o estéreo de hasta 10 minutos.')
  for (const channel of asset.channels) for (const value of channel) if (!Number.isFinite(value)) throw new Error('El audio contiene muestras dañadas.')
  return { ...asset, name: String(asset.name || 'Audio').slice(0,100), duration: length / asset.sampleRate }
}
export function validateProject(raw, assets) {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.tracks) || raw.tracks.length > MAX_TRACKS) throw new Error('El proyecto MelodIA no es compatible.')
  const ids = new Set()
  const unique = id => { if (typeof id !== 'string' || !id || ids.has(id)) throw new Error('El proyecto contiene identificadores dañados.'); ids.add(id); return id }
  const bpm = clamp(raw.bpm, 40, 240)
  return { id: String(raw.id || uid()), version: 1, name: String(raw.name || 'Sesión').slice(0,100), bpm, meter: raw.meter===3?3:4, snap: raw.snap !== false,
    master: { gainDb: clamp(raw.master?.gainDb, -60, 6), compressor: !!raw.master?.compressor },
    loop: { enabled: !!raw.loop?.enabled, start: clamp(raw.loop?.start, 0, 600), end: clamp(Math.max(Number(raw.loop?.end) || 8, (Number(raw.loop?.start) || 0) + .1), .1, 1200) },
    tracks: raw.tracks.map((t, i) => ({ ...newTrack(String(t.name || `Pista ${i+1}`).slice(0,80), i, t.type === 'midi' ? 'midi' : 'audio'), id: unique(t.id), color: /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : COLORS[i % COLORS.length], gainDb: clamp(t.gainDb, -60, 6), pan: clamp(t.pan, -1, 1), depth:clamp(t.depth,0,1), output:t.output==='auto'?'auto':Math.round(clamp(t.output,0,32)), muted: !!t.muted, solo: !!t.solo, channelComp: !!t.channelComp, eq: { presence: clamp(t.eq?.presence, -12, 12), low: clamp(t.eq?.low, -12, 12), mid: clamp(t.eq?.mid, -12, 12), high: clamp(t.eq?.high, -12, 12) }, reverb: clamp(t.reverb, 0, 1), delay: clamp(t.delay, 0, 1), instrument: [...sampledInstruments,'sine','triangle','sawtooth','square'].includes(t.instrument) ? t.instrument : 'triangle',
      clips: (Array.isArray(t.clips) ? t.clips : []).slice(0,256).map(c => {
        const base = { id: unique(c.id), name: String(c.name || 'Clip').slice(0,100), start: clamp(c.start, 0, 600) }
        if (t.type === 'midi') return { ...base, beats: clamp(c.beats || 16, .25, 128), notes: (Array.isArray(c.notes) ? c.notes : []).slice(0,2048).map(n => ({ id: unique(n.id), pitch: Math.round(clamp(n.pitch,0,127)), beat: clamp(n.beat,0,128), length: clamp(n.length,.0625,128), velocity: clamp(n.velocity,.01,1) })) }
        const asset = assets[c.assetId]
        if (!asset) throw new Error('Falta un archivo de audio del proyecto.')
        const offset = clamp(c.offset, 0, Math.max(0,asset.duration-.02)), duration = clamp(c.duration,.02,asset.duration-offset)
        return { ...base, assetId: asset.id, offset, duration, fadeIn: clamp(c.fadeIn,0,duration/2), fadeOut: clamp(c.fadeOut,0,duration/2) }
      }) })) }
}
