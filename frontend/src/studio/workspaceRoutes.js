export const workspaces = [
  { id: 'studio', es: 'Estudio DAW', en: 'Studio DAW', icon: 'timeline' },
  { id: 'create', es: 'Crear', en: 'Create', icon: 'sparkle' },
  { id: 'piano', es: 'Piano roll / MIDI', en: 'Piano roll / MIDI', icon: 'piano' },
  { id: 'library', es: 'Biblioteca & DSP Matrix', en: 'Library & DSP Matrix', icon: 'library' },
  { id: 'mixer', es: 'Mezcla & Now Playing', en: 'Mix & Now Playing', icon: 'sliders' },
  { id: 'plugins', es: 'Plugins / GPU', en: 'Plugins / GPU', icon: 'sliders' },
  { id: 'master', es: 'Exportación master', en: 'Master export', icon: 'download' }
]
export function routeFromHash() {
  const id = window.location.hash.slice(1)
  return workspaces.some(page => page.id === id) || id === 'designs' || id === 'create-pro' ? id : 'studio'
}
