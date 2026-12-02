/* Motor local de MelodIA — puerto fiel de backend/app/engines/demo_synth.py +
   theory.py + el planificador offline a JavaScript puro (typed arrays).

   Por qué existe: el frontend publicado (GitHub Pages) no lleva backend; con
   este motor el navegador COM PONE música real — batería programada, bajo,
   pads de acordes, lead pentatónico y arpegios con eco — y produce un WAV
   16-bit reproducible y descargable. No simula resultados: sintetiza audio
   PCM muestra a muestra con el mismo algoritmo del backend (CPU).

   Es JS puro a propósito: corre igual en Node (tests) y en el navegador
   (Blob -> <audio>). Determinista: misma semilla -> misma canción. */

// ------------------------------------------------------------------ presets
const PRESETS = {
  pop: {
    label_es: 'Pop', label_en: 'Pop',
    kw: ['pop', 'pinky', 'radio'],
    bpm: [98, 118], keys: ['C major', 'G major', 'A minor'],
    progression: [[0, 'maj'], [7, 'maj'], [9, 'min'], [5, 'maj']],
    drums: 'pop', bass: 'pop', lead: 'square',
  },
  reggaeton: {
    label_es: 'Reggaetón', label_en: 'Reggaeton',
    kw: ['reggaeton', 'regueton', 'perreo', 'dembow', 'trap latino'],
    bpm: [88, 100], keys: ['A minor', 'D minor', 'G minor'],
    progression: [[0, 'min'], [8, 'maj'], [3, 'maj'], [10, 'maj']],
    drums: 'reggaeton', bass: '808', lead: 'square',
  },
  cumbia: {
    label_es: 'Cumbia', label_en: 'Cumbia',
    kw: ['cumbia', 'tropical', 'sonidero', 'vallenato'],
    bpm: [90, 106], keys: ['A minor', 'D minor', 'E minor'],
    progression: [[0, 'min'], [10, 'maj'], [8, 'maj'], [10, 'maj']],
    drums: 'cumbia', bass: 'cumbia', lead: 'saw',
  },
  lofi: {
    label_es: 'Lo-fi', label_en: 'Lo-fi',
    kw: ['lofi', 'lo-fi', 'chill', 'estudiar', 'study', 'relax', 'cafe'],
    bpm: [70, 85], keys: ['F major', 'D minor', 'Bb major'],
    progression: [[2, 'min7'], [7, 'maj7'], [0, 'maj7'], [9, 'min7']],
    drums: 'lofi', bass: 'lofi', lead: 'triangle',
  },
  house: {
    label_es: 'House / EDM', label_en: 'House / EDM',
    kw: ['house', 'edm', 'electronica', 'dance', 'club', 'techno', 'rave', 'trance'],
    bpm: [120, 128], keys: ['A minor', 'C major', 'F minor'],
    progression: [[0, 'min'], [5, 'min'], [8, 'maj'], [3, 'maj']],
    drums: 'house', bass: 'house', lead: 'saw',
  },
  synthwave: {
    label_es: 'Synthwave', label_en: 'Synthwave',
    kw: ['synthwave', 'retro', '80', 'neon', 'vaporwave', 'outrun'],
    bpm: [85, 100], keys: ['A minor', 'C minor', 'E minor'],
    progression: [[0, 'min'], [8, 'maj'], [3, 'maj'], [10, 'maj']],
    drums: 'synthwave', bass: 'house', lead: 'saw',
  },
  rock: {
    label_es: 'Rock', label_en: 'Rock',
    kw: ['rock', 'guitarra', 'guitar', 'punk', 'banda'],
    bpm: [110, 132], keys: ['E minor', 'A minor', 'D major'],
    progression: [[0, 'maj'], [5, 'maj'], [7, 'maj'], [3, 'min']],
    drums: 'rock', bass: 'rock', lead: 'saw',
  },
  trap: {
    label_es: 'Trap', label_en: 'Trap',
    kw: ['trap', 'drill', '808', 'rap', 'hip hop', 'hiphop'],
    bpm: [130, 150], keys: ['F minor', 'G minor', 'C minor'],
    progression: [[0, 'min'], [3, 'maj'], [8, 'maj'], [7, 'min']],
    drums: 'trap', bass: '808', lead: 'square',
  },
  jazz: {
    label_es: 'Jazz', label_en: 'Jazz',
    kw: ['jazz', 'bossa', 'swing', 'blues'],
    bpm: [85, 120], keys: ['F major', 'D minor', 'C major'],
    progression: [[2, 'min7'], [7, 'maj7'], [0, 'maj7'], [5, 'maj7']],
    drums: 'jazz', bass: 'lofi', lead: 'triangle',
  },
  ambient: {
    label_es: 'Ambiental', label_en: 'Ambient',
    kw: ['ambient', 'ambiental', 'meditar', 'meditation', 'dormir', 'sleep', 'cinematic', 'epic'],
    bpm: [58, 72], keys: ['C major', 'A minor', 'D major'],
    progression: [[0, 'maj'], [5, 'maj'], [9, 'min'], [7, 'maj']],
    drums: 'none', bass: 'sub', lead: 'triangle',
  },
}
const DEFAULT_GENRE = 'pop'
export const GENRE_LIST = Object.entries(PRESETS).map(([id, p]) => ({
  id, label_es: p.label_es, label_en: p.label_en,
  bpm_range: [p.bpm[0], p.bpm[1]],
}))

// ------------------------------------------------------------------ rng
function crc32(str) {
  let c, table = []
  for (let n = 0; n < 256; n++) {
    c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  let crc = 0 ^ -1
  for (let i = 0; i < str.length; i++) crc = (crc >>> 8) ^ table[(crc ^ str.charCodeAt(i)) & 0xff]
  return (crc ^ -1) >>> 0
}

function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeRng(seed) {
  const next = mulberry32(seed)
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), // inclusivo como np.integers(lo, hi+1)
    pick: (arr) => arr[Math.floor(next() * arr.length)],
  }
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export function detectGenre(text, hint = '') {
  const blob = norm(`${hint} ${text}`)
  let best = DEFAULT_GENRE, bestHits = 0
  if (hint && norm(hint) in PRESETS) return norm(hint)
  for (const [gid, p] of Object.entries(PRESETS)) {
    const hits = p.kw.filter((k) => blob.includes(k)).length
    if (hits > bestHits) { best = gid; bestHits = hits }
  }
  return best
}

// ------------------------------------------------------------------ teoría
const NOTE_PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const MAJOR_PENT = [0, 2, 4, 7, 9]
const MINOR_PENT = [0, 3, 5, 7, 10]
const CHORD_SHAPES = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], maj7: [0, 4, 7, 11], min7: [0, 3, 7, 10], sus4: [0, 5, 7] }

function parseKey(key) {
  const k = (key || 'Am').trim()
  let mode = 'maj'
  const low = k.toLowerCase()
  if (low.includes('minor') || low.includes('min') || low.endsWith('m')) mode = 'min'
  if (low.includes('major')) mode = 'maj'
  let pc = NOTE_PITCH[k[0].toUpperCase()] ?? 0
  const rest = k.slice(1)
  if (rest.startsWith('#')) pc += 1
  else if (rest.startsWith('b') && !(low.startsWith('b major'))) pc -= 1
  return [((pc % 12) + 12) % 12, mode]
}
const noteFreq = (midi) => 440.0 * Math.pow(2, (midi - 69) / 12)
const chordTones = (root, quality) => (CHORD_SHAPES[quality] || CHORD_SHAPES.maj).map((i) => root + i)
const pentatonic = (root, mode) => (mode === 'min' ? MINOR_PENT : MAJOR_PENT).map((s) => root + s)

const DRUM_PATTERNS = {
  pop: { kick: [1, 8], snare: [4, 12], hatEven: 0.5, hatOdd: 0, perc: [] },
  rock: { kick: [0, 6, 8, 14], snare: [4, 12], hatEven: 0.6, hatOdd: 0.15, perc: [] },
  reggaeton: { kick: [0, 8], snare: [3, 6, 11, 14], hatAll: 0.3, perc: [] },
  cumbia: { kick: [0, 8], snare: [], hatAll: 0.3, perc: [4, 12] },
  house: { kick: [0, 4, 8, 12], snare: [4, 12], hatAt: { 2: 0.75 }, hatEven: 0.2, perc: [] },
  trap: { kick: [0, 7, 10], snare: [8], hatAll: 0.4, perc: [], rolls: true },
  lofi: { kick: [0, 10], snare: [4, 12], hatEven: 0.3, hatOdd: 0.15, swing: true, perc: [] },
  jazz: { kick: [0, 8], snare: [4, 12], hatAt: { 0: 0.6 }, hatEven: 0.25, hatOdd: 0.15, swing: true, perc: [] },
  synthwave: { kick: [0, 8], snare: [4, 12], hatAll: 0.35, perc: [] },
  none: { kick: [], snare: [], hatEven: 0, perc: [] },
}
const BASS_PATTERNS = {
  pop: { 0: 0, 4: 0, 8: 7, 12: 0 },
  rock: Object.fromEntries([0, 2, 4, 6, 8, 10, 12, 14].map((i) => [i, 0])),
  cumbia: { 0: 0, 2: 7, 4: 0, 6: 0, 8: 0, 10: 7, 12: 0, 14: 7 },
  house: Object.fromEntries([0, 2, 4, 6, 8, 10, 12, 14].map((i) => [i, i % 4 === 0 ? 0 : 12])),
  808: { 0: 0, 8: 0 },
  lofi: { 0: 0, 4: 0, 8: 7, 12: 0 },
  sub: { 0: 0 },
}
const MELODY_RHYTHMS = {
  default: [
    [[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4]],
    [[0, 4], [4, 2], [6, 2], [8, 6], [14, 2]],
    [[2, 2], [4, 4], [8, 4], [12, 2], [14, 2]],
  ],
  trap: [[[0, 3], [3, 1], [6, 2], [8, 4], [12, 4]], [[0, 6], [6, 2], [10, 2], [12, 4]]],
  house: [[[2, 2], [6, 2], [10, 2], [14, 2]], [[0, 2], [4, 4], [8, 4], [12, 4]]],
  cumbia: [
    [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 4]],
    [[0, 4], [4, 2], [6, 2], [8, 4], [12, 2], [14, 2]],
  ],
}

const energyForSection = (name) => {
  const n = name.toLowerCase()
  if (n.includes('chor')) return 1.0
  if (n.includes('verse') || n.includes('pad') || n.includes('evolv')) return 0.78
  if (n.includes('intro')) return 0.55
  if (n.includes('outro') || n.includes('fade')) return 0.5
  return 0.8
}
const drumsOn = (name) => !['intro', 'outro', 'fade', 'bridge'].some((t) => name.toLowerCase().includes(t))
const fullDrums = (name) => name.toLowerCase().includes('chor') || name.toLowerCase().includes('verse')

export function sectionsFor(bpm, durationS, drumStyle = 'pop') {
  const totalBars = Math.max(4, Math.ceil((durationS * bpm) / 240))
  let template
  if (drumStyle === 'none') template = [['Intro', 0.15], ['Pad', 0.25], ['Evolving', 0.3], ['Fade', 0.3]]
  else if (totalBars < 12) template = [['Verse', 0.55], ['Chorus', 0.45]]
  else if (totalBars < 20) template = [['Intro', 0.15], ['Verse', 0.3], ['Chorus', 0.35], ['Outro', 0.2]]
  else template = [['Intro', 0.08], ['Verse', 0.21], ['Chorus', 0.21], ['Verse', 0.21], ['Chorus', 0.21], ['Outro', 0.08]]
  const sections = []
  let assigned = 0
  template.forEach(([name, frac], i) => {
    const bars = i === template.length - 1
      ? Math.max(2, totalBars - assigned)
      : Math.max(2, Math.round(totalBars * frac))
    sections.push({ name, bars })
    assigned += bars
  })
  return sections
}

// ------------------------------------------------------------------ plan
export function buildPlan({ prompt = '', genre = '', duration_s: durationS = 45, bpm = null, key = '', seed = null }) {
  const s = seed ?? crc32(`${prompt}|${genre}|${durationS}|${bpm || ''}`) % 2147483647
  const rng = makeRng(s)
  const gid = detectGenre(prompt, genre)
  const preset = PRESETS[gid]
  const useBpm = bpm || rng.int(preset.bpm[0], preset.bpm[1])
  const useKey = (key || rng.pick(preset.keys)).trim()
  const ideaWords = norm(prompt).split(/\s+/).filter((w) => w.length > 3).slice(0, 8)
  const titleWords = ideaWords.length ? ideaWords : [preset.label_en.toLowerCase()]
  const picked = []
  const pool = [...titleWords]
  while (picked.length < Math.min(2, pool.length) && pool.length) {
    picked.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0])
  }
  const title = picked.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || 'MelodIA'
  const [rootPc, mode] = parseKey(useKey)
  return {
    seed: s, genreId: gid, title,
    bpm: useBpm, key: useKey, rootPc, mode,
    durationS, drumStyle: preset.drums, bassStyle: preset.bass, leadKind: preset.lead,
    progression: preset.progression, sections: sectionsFor(useBpm, durationS, preset.drums),
  }
}

// ------------------------------------------------------------------ síntesis
const SR = 44100
export const MAX_LOCAL_SECONDS = 120

function tone(mixL, mixR, startSample, freq, durS, kind, amp, opts = {}) {
  const n = Math.max(8, Math.floor(durS * SR))
  const { vibrato = 0, pan = 0.5, env } = opts
  const e = env || adsr(n, 0.01, 0.05, 0.8, Math.min(0.05, durS * 0.3))
  const gl = amp * Math.cos((pan * Math.PI) / 2) * Math.SQRT2
  const gr = amp * Math.sin((pan * Math.PI) / 2) * Math.SQRT2
  const end = Math.min(mixL.length, startSample + n)
  let phase = 0, phaseV = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const f = vibrato ? freq * (1 + vibrato * Math.sin(2 * Math.PI * 5 * t)) : freq
    phase += f / SR
    let w
    const p = phase % 1
    if (kind === 'saw') w = 2 * p - 1
    else if (kind === 'square') w = p < 0.5 ? 0.6 : -0.6
    else if (kind === 'triangle') w = 2 * Math.abs(2 * p - 1) - 1
    else w = Math.sin(2 * Math.PI * p)
    if (i + startSample < end) {
      const v = w * e[i]
      mixL[i + startSample] += v * gl
      mixR[i + startSample] += v * gr
    } else break
  }
}

function adsr(n, a = 0.01, d = 0.05, s = 0.8, r = 0.05) {
  const e = new Float32Array(n)
  const aN = Math.max(1, Math.floor(a * SR)), rN = Math.max(1, Math.floor(r * SR))
  for (let i = 0; i < n; i++) {
    if (i < aN) e[i] = i / aN
    else if (i < aN + Math.floor(d * SR)) e[i] = 1 - ((i - aN) / (d * SR)) * (1 - s)
    else if (i < n - rN) e[i] = s
    else e[i] = s * (1 - (i - (n - rN)) / rN)
  }
  return e
}

function place(mixL, mixR, start, sig, gainL, gainR) {
  const end = Math.min(mixL.length, start + sig.length)
  for (let i = start; i < end; i++) {
    mixL[i] += sig[i - start] * gainL
    mixR[i] += sig[i - start] * gainR
  }
}

function kick(amp) {
  const dur = 0.45, n = Math.floor(dur * SR), out = new Float32Array(n)
  const rng = mulberry32(7)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const f = 150 * Math.exp(-t / 0.055) + 44
    phase += f / SR
    const click = (rng() * 2 - 1) * 0.4 * Math.exp(-t / 0.004)
    out[i] = (Math.sin(2 * Math.PI * phase) * Math.exp(-t / 0.13) + click) * amp
  }
  return out
}
function snare(amp) {
  const dur = 0.3, n = Math.floor(dur * SR), out = new Float32Array(n)
  const rng = mulberry32(11)
  let prev = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const noise = (rng() * 2 - 1)
    const hp = noise - prev * 0.8; prev = noise // highpass aproximado
    out[i] = (hp * 0.8 + Math.sin(2 * Math.PI * 195 * t) * 0.35) * Math.exp(-t / 0.07) * amp
  }
  return out
}
function hat(amp) {
  const dur = 0.05, n = Math.floor(dur * SR), out = new Float32Array(n)
  const rng = mulberry32(13)
  let p1 = 0, p2 = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const noise = rng() * 2 - 1
    p1 = p1 * 0.75 + noise * 0.25
    p2 = p2 * 0.5 + noise * 0.5
    out[i] = (noise - p1) * Math.exp(-t / 0.012) * amp
  }
  return out
}
function perc(amp) {
  const dur = 0.22, n = Math.floor(dur * SR), out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    out[i] = (Math.sin(2 * Math.PI * 420 * t) * 0.6 + Math.sin(2 * Math.PI * 630 * t) * 0.3) * Math.exp(-t / 0.05) * amp
  }
  return out
}
function bassTone(freq, durS, style) {
  const n = Math.max(8, Math.floor(durS * SR)), out = new Float32Array(n)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    let v
    if (style === '808') {
      const f = freq * 1.5 * Math.exp(-t / 0.045) + freq * (1 - Math.exp(-t / 0.045))
      phase += f / SR
      v = Math.sin(2 * Math.PI * phase) * Math.exp(-t / (durS * 0.7))
      out[i] = v
    } else {
      phase += freq / SR
      const p = phase % 1
      const saw = 2 * p - 1
      const env = t < 0.004 ? t / 0.004 : (t < 0.084 ? 1 - ((t - 0.004) / 0.08) * 0.3 : 0.7)
      out[i] = (saw * 0.35 + Math.sin(2 * Math.PI * freq * t) * 0.75) * env
    }
  }
  // release corto
  const rN = Math.max(1, Math.floor(Math.min(0.06, durS * 0.3) * SR))
  if (style !== '808') for (let i = n - rN; i < n; i++) out[i] *= (n - i) / rN
  return out
}

// ------------------------------------------------------------------ render
export function renderPlan(plan, onProgress, normalize = true) {
  const rng = makeRng(plan.seed || 0)
  const style = plan.genreId || 'pop'
  const beat = 60 / Math.max(30, plan.bpm)
  const barN = Math.round(beat * 4 * SR)
  const stepN = barN / 16
  const totalBars = plan.sections.reduce((a, s) => a + s.bars, 0)
  const totalN = Math.min(barN * totalBars, Math.round(plan.durationS * SR))
  const mixL = new Float32Array(totalN)
  const mixR = new Float32Array(totalN)
  const [rootPc, mode] = [plan.rootPc, plan.mode]
  const progression = plan.progression
  const drumPat = DRUM_PATTERNS[plan.drumStyle] || DRUM_PATTERNS.pop
  const doArp = ['house', 'synthwave', 'lofi'].includes(style)
  const isAmbient = plan.drumStyle === 'none'
  let globalBar = 0, melIdx = 3

  for (const sec of plan.sections) {
    const energy = energyForSection(sec.name)
    const wantDrums = drumsOn(sec.name) && !isAmbient
    const wantFull = fullDrums(sec.name)
    const wantLead = wantFull || sec.name.toLowerCase().includes('bridge') || isAmbient
    for (let b = 0; b < sec.bars; b++) {
      const [offset, quality] = progression[globalBar % progression.length]
      const rootMidi = 48 + rootPc + offset
      const chord = chordTones(rootMidi, quality)
      const start = globalBar * barN

      if (wantDrums) {
        drumPat.kick.forEach((st) => place(mixL, mixR, start + Math.floor(st * stepN), kick(0.9), 1, 1))
        if (wantFull) {
          drumPat.snare.forEach((st) => place(mixL, mixR, start + Math.floor(st * stepN), snare(0.85), 1, 1))
          if (drumPat.rolls) {
            for (let i = 12; i < 16; i++) {
              place(mixL, mixR, start + Math.floor(i * stepN), hat(0.35), 1, 1)
              place(mixL, mixR, start + Math.floor(i * stepN + stepN / 2), hat(0.25), 1, 1)
            }
          }
        }
        for (let i = 0; i < 16; i++) {
          const v = drumPat.hatAt?.[i] ?? drumPat.hatAll ?? (i % 2 === 0 ? drumPat.hatEven ?? 0 : drumPat.hatOdd ?? 0)
          if (v) {
            const swing = drumPat.swing && i % 2 ? 0.12 * stepN : 0
            place(mixL, mixR, start + Math.floor(i * stepN + swing), hat(v), 1, 1)
          }
        }
        ;(drumPat.perc || []).forEach((st) => place(mixL, mixR, start + Math.floor(st * stepN), perc(0.85), 1, 1))
      }

      if (!isAmbient) {
        const bpat = BASS_PATTERNS[plan.bassStyle] || BASS_PATTERNS.pop
        const steps = Object.keys(bpat).map(Number).sort((a, b) => a - b)
        steps.forEach((step, j) => {
          const nextStep = j + 1 < steps.length ? steps[j + 1] : 16
          const durS = ((nextStep - step) * stepN) / SR
          const f = noteFreq(rootMidi - (plan.bassStyle === '808' ? 24 : 12) + bpat[step])
          place(mixL, mixR, start + Math.floor(step * stepN), bassTone(f, durS, plan.bassStyle), 0.9 * energy, 0.9 * energy)
        })
      }

      // pad de acordes (stereo detune ±6 cents)
      const chordMidi = [...chord, rootMidi + 12]
      const padGain = 0.16 * (0.7 + 0.3 * energy)
      for (const chMidi of chordMidi) {
        const f = noteFreq(chMidi)
        const env = adsr(barN, 0.25, 0.4, 0.85, 0.3)
        tone(mixL, mixR, start, f * Math.pow(2, -6 / 1200), beat * 4, 'saw', padGain, { env, pan: 0.3 })
        tone(mixL, mixR, start, f * Math.pow(2, 6 / 1200), beat * 4, 'saw', padGain, { env, pan: 0.7 })
      }

      if (wantLead) {
        const poolR = MELODY_RHYTHMS[style] || MELODY_RHYTHMS.default
        const rhythm = poolR[Math.floor(rng.next() * poolR.length)]
        const tones = [...chordTones(rootMidi + 12, quality), ...pentatonic(rootMidi + 12, mode)]
        for (const [step, durSteps] of rhythm) {
          melIdx = Math.min(Math.max(melIdx + rng.int(-2, 2), 0), tones.length - 1)
          const f = noteFreq(tones[melIdx] + (sec.name.toLowerCase().includes('chor') ? 12 : 0))
          const durS = durSteps * stepN / SR
          const vib = durSteps >= 4 ? 0.004 : 0
          const n = Math.floor(durS * SR)
          const env = adsr(n, 0.012, 0.1, 0.75, Math.min(0.08, durS * 0.4))
          const at = start + Math.floor(step * stepN)
          tone(mixL, mixR, at, f, durS, plan.leadKind, 0.5 * energy, { env, vibrato: vib, pan: 0.5 })
          // eco tempo-synced (mismo _echo del backend, aplicado por nota)
          const d = Math.max(1, Math.floor(beat * 0.75 * SR))
          for (let k = 1; k <= 5; k++) {
            const g = Math.pow(0.35, k) * 0.35 * 0.9
            if (at + k * d >= mixL.length) break
            tone(mixL, mixR, at + k * d, f, durS, plan.leadKind, 0.5 * energy * g, { env, vibrato: vib, pan: 0.5 })
          }
        }
      }

      if (doArp && wantFull) {
        const tones = [...chord, chord[0] + 12]
        const env = adsr(Math.floor(0.14 * SR), 0.004, 0.05, 0.5, 0.04)
        for (let i = 0; i < 16; i++) {
          const f = noteFreq(tones[i % tones.length] + 12)
          tone(mixL, mixR, start + Math.floor(i * stepN), f, 0.14, 'triangle', 0.28 * energy, { env, pan: i % 2 === 0 ? 0.15 : 0.85 })
        }
      }

      globalBar++
      if (onProgress && globalBar % 4 === 0) onProgress(globalBar / totalBars)
    }
  }

  // textura vinyl para lofi
  if (style === 'lofi') {
    let state = plan.seed || 1
    const rand = () => { state = (state * 1103515245 + 12345) >>> 0; return (state / 4294967296) * 2 - 1 }
    let prev = 0
    for (let i = 0; i < totalN; i++) {
      const noise = rand()
      const hp = noise - prev * 0.9; prev = noise
      const c = hp * 0.5
      mixL[i] += c * 0.05
      mixR[i] += c * 0.05
    }
  }

  // master: soft clip, fades, normalización pico (+ RMS ≈ -14 dBFS si piden loudness)
  const k = 1 / Math.tanh(1.5)
  let peak = 0
  for (let i = 0; i < totalN; i++) {
    mixL[i] = Math.tanh(mixL[i] * 1.5) * k
    mixR[i] = Math.tanh(mixR[i] * 1.5) * k
    peak = Math.max(peak, Math.abs(mixL[i]), Math.abs(mixR[i]))
  }
  let squares = 0
  for (let i = 0; i < totalN; i++) squares += mixL[i] ** 2 + mixR[i] ** 2
  const rms = Math.sqrt(squares / (totalN * 2))
  // RMS target, explicitly not an EBU R128 LUFS measurement.
  const g0 = normalize ? Math.min(0.92 / Math.max(1e-9, peak), 0.2 / Math.max(1e-9, rms)) : Math.min(1, 0.98 / Math.max(1e-9, peak))
  for (let i = 0; i < totalN; i++) { mixL[i] *= g0; mixR[i] *= g0 }
  const fadeOut = Math.floor(Math.min(1.0, beat * 4) * SR)
  const fadeIn = Math.floor(0.05 * SR)
  if (totalN > fadeIn + fadeOut) {
    for (let i = 0; i < fadeIn; i++) { mixL[i] *= i / fadeIn; mixR[i] *= i / fadeIn }
    for (let i = 0; i < fadeOut; i++) {
      const w = Math.pow(Math.cos((i / fadeOut) * (Math.PI / 2)), 2)
      mixL[totalN - fadeOut + i] *= w; mixR[totalN - fadeOut + i] *= w
    }
  }
  return { left: mixL, right: mixR, sampleRate: SR, durationS: totalN / SR }
}

// ------------------------------------------------------------------ WAV + API
export function encodeWav(left, right, sampleRate) {
  const n = left.length
  const buf = new ArrayBuffer(44 + n * 4)
  const v = new DataView(buf)
  const wstr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  wstr(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); wstr(8, 'WAVE')
  wstr(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true)
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 4, true)
  v.setUint16(32, 4, true); v.setUint16(34, 16, true)
  wstr(36, 'data'); v.setUint32(40, n * 4, true)
  for (let i = 0; i < n; i++) {
    v.setInt16(44 + i * 4, Math.max(-32767, Math.min(32767, Math.round(left[i] * 32767))), true)
    v.setInt16(46 + i * 4, Math.max(-32767, Math.min(32767, Math.round(right[i] * 32767))), true)
  }
  return buf
}

/* API pública: misma forma de respuesta que el backend (POST /compose ->
   track). onStage(stage, progress) refleja las etapas del pipeline para la
   StatusCard. El audio es un Blob URL local: se puede reproducir y descargar. */
export async function composeLocal(req, onStage = () => {}) {
  const durationS = Math.min(req.duration_s || 45, MAX_LOCAL_SECONDS)
  onStage('planning', 5)
  await new Promise((r) => setTimeout(r, 30))
  const plan = buildPlan({
    prompt: req.prompt, genre: req.genre || '', duration_s: durationS,
    seed: req.seed ?? null, bpm: req.bpm, key: req.key,
  })
  onStage('rendering', 10)
  const { left, right, sampleRate, durationS: dur } = renderPlan(plan, (f) => onStage('rendering', 10 + Math.round(f * 75)), req.want_loudness !== false)
  onStage('completed', 100)
  const wav = encodeWav(left, right, sampleRate)
  const blob = typeof Blob !== 'undefined' ? new Blob([wav], { type: 'audio/wav' }) : null
  const audioUrl = blob ? URL.createObjectURL(blob) : null
  return {
    id: `local-${plan.seed.toString(36)}-${Date.now().toString(36)}`,
    status: 'completed', stage: 'completed', progress: 100,
    title: req.title || plan.title, bpm: plan.bpm, key: plan.key,
    prompt: req.prompt, instrumental: true, created_at: new Date().toISOString(),
    genre: plan.genreId, engine: 'local-webaudio', planner: req.planner || 'local',
    duration_s: Math.round(dur), audio_url: audioUrl,
    want_loudness: req.want_loudness !== false, want_stems: false,
    want_mastering: false, want_midi: false,
    _local: true, _sampleRate: sampleRate,
  }
}
