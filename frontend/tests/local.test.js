import { test } from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { detectGenre, composeLocal, buildPlan, renderPlan } from '../src/localEngine.js'
import { loadLocalTracks, saveLocalTrack, deleteLocalTrack } from '../src/localLibrary.js'

test('genre detection normalizes accents, case and explicit hints', () => {
  assert.equal(detectGenre('CUMBIA ALEGRE'), 'cumbia')
  assert.equal(detectGenre('REGGAETÓN'), 'reggaeton')
  assert.equal(detectGenre('song', 'CUMBIA'), 'cumbia')
})
test('WAV is stereo PCM, bounded, non-silent and exact duration', async () => {
  const track = await composeLocal({ prompt: 'cumbia', duration_s: 15, seed: 42 })
  const data = await (await fetch(track.audio_url)).arrayBuffer()
  const view = new DataView(data)
  assert.equal(view.getUint16(22, true), 2)
  assert.equal(view.getUint32(24, true), 44100)
  assert.equal(view.getUint32(40, true), 15 * 44100 * 4)
  assert.equal(track.duration_s, 15)
  assert.equal(track.instrumental, true)
  let peak = 0
  for (let i = 44; i < data.byteLength; i += 2) peak = Math.max(peak, Math.abs(view.getInt16(i, true)))
  assert.ok(peak > 1000 && peak < 32767)
  URL.revokeObjectURL(track.audio_url)
})
test('normalization toggle changes output and render is deterministic', () => {
  const plan = buildPlan({ prompt: 'pop', duration_s: 2, seed: 12 })
  const a = renderPlan(plan, null, true), b = renderPlan(plan, null, false)
  assert.notDeepEqual(a.left, b.left)
  assert.deepEqual(a.left, renderPlan(plan, null, true).left)
})
test('IndexedDB persists audio and deletes it', async () => {
  const track = await composeLocal({ prompt: 'lofi', duration_s: 15 })
  await saveLocalTrack(track)
  const saved = await loadLocalTracks()
  assert.ok(saved.some((t) => t.id === track.id))
  assert.equal((await (await fetch(saved[0].audio_url)).blob()).size, 44 + 15 * 44100 * 4)
  await deleteLocalTrack(track.id)
  assert.equal((await loadLocalTracks()).length, 0)
})
