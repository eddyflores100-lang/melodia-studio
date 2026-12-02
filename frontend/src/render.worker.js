import { composeLocal } from './localEngine.js'
self.onmessage = async ({ data }) => {
  try {
    const track = await composeLocal(data, (stage, progress) => self.postMessage({ stage, progress }))
    const wav = await (await fetch(track.audio_url)).arrayBuffer()
    URL.revokeObjectURL(track.audio_url)
    self.postMessage({ track: { ...track, audio_url: null }, wav }, [wav])
  } catch (error) { self.postMessage({ error: error.message }) }
}
