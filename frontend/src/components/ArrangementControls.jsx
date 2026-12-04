import React from 'react'

const keys=['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B']
export default function ArrangementControls({value,onChange,lang,busy}){
  const es=lang!=='en'
  const set=(name,v)=>onChange({...value,[name]:v})
  return <details className="arrangement-controls"><summary>{es?'Dirigir el ensamble':'Direct the ensemble'}</summary>
    <fieldset disabled={busy}>
      <label className="field"><span>Tempo (BPM)</span><input type="number" min="45" max="190" placeholder="Auto" value={value.tempo||''} onChange={e=>set('tempo',e.target.value)}/></label>
      <label className="field"><span>{es?'Tonalidad':'Key'}</span><select value={value.key||''} onChange={e=>set('key',e.target.value)}><option value="">Auto</option>{['major','minor'].map(mode=><optgroup key={mode} label={mode==='major'?(es?'Mayor':'Major'):(es?'Menor':'Minor')}>{keys.map(k=><option key={k} value={k+' '+mode}>{k} {es?(mode==='major'?'mayor':'menor'):mode}</option>)}</optgroup>)}</select></label>
      <label className="field"><span>{es?'Instrumento principal':'Lead instrument'}</span><select value={value.lead||''} onChange={e=>set('lead',e.target.value)}><option value="">Auto</option><option value="guitar">{es?'Guitarra':'Guitar'}</option><option value="flute">{es?'Flauta':'Flute'}</option><option value="piano">Piano</option></select></label>
      <label className="field"><span>{es?'Progresión de acordes':'Chord progression'}</span><input maxLength={100} placeholder="Am Dm E7 Am" value={value.chords||''} onChange={e=>set('chords',e.target.value)}/></label>
      <label className="field"><span>{es?'Variación rítmica':'Timing variation'} · {value.groove??75}%</span><input type="range" min="0" max="100" value={value.groove??75} onChange={e=>set('groove',Number(e.target.value))}/></label>
    </fieldset>
  </details>
}
