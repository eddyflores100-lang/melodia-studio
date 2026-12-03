import { Zip, ZipPassThrough } from 'fflate'
import { renderMix } from './audioEngine.js'
import { encodeWav } from './formats.js'
import { projectDuration } from './model.js'

export function recordedTracks(project) {
  return project.tracks.filter(track => track.clips.some(clip => clip.assetId || clip.notes?.length))
}

export async function exportStems(project, assets, settings, progress) {
  const tracks = recordedTracks(project)
  const duration = projectDuration(project)
  const frames = Math.ceil((duration + settings.tail) * settings.sampleRate)
  if (frames * 2 * settings.bits / 8 * tracks.length > 1024 ** 3)
    throw new Error('El ZIP supera 1 GB. Baja la frecuencia o exporta las pistas individualmente.')
  const parts = []
  const zip = new Zip((error, bytes) => {
    if (error) throw error
    parts.push(new Blob([bytes]))
  })
  for (const [index, track] of tracks.entries()) {
    progress(index + 1, tracks.length, track.name)
    const source = { ...project, master: { gainDb: 0, compressor: false }, tracks: [{ ...track, solo: false, muted: false }] }
    const buffer = await renderMix(source, assets, { ...settings, duration })
    const wav = encodeWav(buffer, { ...settings, normalize: false })
    const name = track.name.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0,80) || 'Audio'
    const entry = new ZipPassThrough(String(index + 1).padStart(2, '0') + '-' + name + '.wav')
    zip.add(entry)
    entry.push(new Uint8Array(wav.bytes), true)
  }
  zip.end()
  return new Blob(parts, { type: 'application/zip' })
}
