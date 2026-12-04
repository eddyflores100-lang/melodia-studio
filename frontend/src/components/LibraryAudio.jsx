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

// These are renders of the same acoustic engine available under Create.
const bankBase=new URL('acoustic/',new URL(import.meta.env.BASE_URL,window.location.href))
export const recordings = [
  ['Cumbia de patio · flauta y güiro','patio'],
  ['Pasillo a tres · guitarra','tres'],
  ['Al caer la tarde · bolero de piano','tarde']
].map(([title,file])=>({id:'example-'+file,title,audio_url:new URL(file+'.mp3?v=2',bankBase).href,sessionUrl:new URL(file+'.session.gz',bankBase).href,midiUrl:new URL(file+'.mid',bankBase).href,_audioMime:'audio/mpeg'}))
