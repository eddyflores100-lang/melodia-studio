import React from 'react'
import {download,encodeArrangementMidi} from '../studio/formats.js'

export default function ArrangementActions({track,onOpen,lang}){
  if(!track.arrangement)return null
  return <div className="song-actions">
    <button type="button" className="btn primary" onClick={()=>onOpen(track)}>{lang==='en'?'Edit arrangement by track':'Editar arreglo por pistas'}</button>
    <button type="button" className="btn" onClick={()=>download(encodeArrangementMidi(track.arrangement),track.title.replace(/[^\p{L}\p{N} _-]+/gu,'_')+'.mid','audio/midi')}>{lang==='en'?'Multitrack MIDI':'MIDI multipista'}</button>
  </div>
}
