import React, { useState } from 'react'
import { absUrl } from '../api.js'

export default function LibraryAudio({ track, onPlay, lang }) {
  const [error,setError]=useState(false)
  return <>
    <audio controls preload="none" src={absUrl(track.audio_url)}
      aria-label={track.title || track.id}
      onPlay={e=>onPlay(e.currentTarget)} onCanPlay={()=>setError(false)} onError={()=>setError(true)}/>
    {error && <p role="alert">{lang==='es'?'No se pudo reproducir este audio. Comprueba la descarga o la conexión al origen.':'This audio could not be played. Check the download or the connection to its source.'}</p>}
  </>
}

// Vite publishes the original project recordings alongside the console.
export const recordings = [
  ['Cumbia',new URL('../../../docs/audio/ejemplo_cumbia.mp3',import.meta.url).href],
  ['Lo-Fi',new URL('../../../docs/audio/ejemplo_lofi.mp3',import.meta.url).href],
  ['Synthwave',new URL('../../../docs/audio/ejemplo_synthwave.mp3',import.meta.url).href]
].map(([title,audio_url])=>({id:'example-'+title,title,audio_url,_audioMime:'audio/mpeg'}))
