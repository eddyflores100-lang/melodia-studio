import React, { useState } from 'react'
import { uid } from './model.js'
const progressions = [
  ['Neo-Soul · Dm9 – Gm7 – B♭maj7 – Asus4', [[62,65,69,72,76],[55,58,62,65],[58,62,65,69],[57,62,64]]],
  ['Synthwave · Dm – B♭ – F – C', [[62,65,69],[58,62,65],[53,57,60],[60,64,67]]],
  ['Berlin · Dm – F/C – G/B – B♭6', [[62,65,69],[60,65,69],[59,62,67],[58,62,65,67]]]
]
export default function Harmony({clip,meter=4,onInsert}) {
  const [preset,setPreset]=useState(0), [mode,setMode]=useState('chord')
  function insert() {
    const start = clip.notes.reduce((last,n)=>Math.max(last,n.beat+n.length),0)
    const bar = Math.ceil(start/meter)*meter
    const notes = progressions[preset][1].flatMap((chord,i) => {
      const beat = bar+i*meter
      const pitches = mode==='down' ? [...chord].reverse() : chord
      return mode==='chord'
        ? pitches.map(pitch=>({id:uid(), pitch, beat, length:meter-.1, velocity:.75}))
        : Array.from({length:meter*4},(_,j)=>({id:uid(),pitch:pitches[j%pitches.length],beat:beat+j*.25,length:.19,velocity:j%4===0?.84:.68}))
    })
    onInsert({beats:Math.max(clip.beats,bar+4*meter),notes:[...clip.notes,...notes]})
  }
  const limit = clip.notes.some(n=>n.beat+n.length>112)
  return <section className="harmony-rack"><h3>Generador armónico</h3>
    <label>Progresión<select value={preset} onChange={e=>setPreset(Number(e.target.value))}>{progressions.map(([name],i)=><option key={name} value={i}>{name}</option>)}</select></label>
    <label>Arpegiador<select value={mode} onChange={e=>setMode(e.target.value)}><option value="chord">Acordes</option><option value="up">↑ Ascendente · 1/16</option><option value="down">↓ Descendente · 1/16</option></select></label>
    <button type="button" disabled={limit} onClick={insert}>Insertar progresión en timeline</button>
  </section>
}
