/* Portadas: asigna una de las 6 obras de arte incluidas (assets IA en
   /public/covers) de forma determinista a partir del título/id de la canción.
   Usa BASE_URL para funcionar en GitHub Pages (subruta) y en file://. */
const N = 6

export function coverUrl(seed) {
  let h = 0
  for (const ch of String(seed)) h = (h * 31 + ch.codePointAt(0)) >>> 0
  const base = import.meta.env.BASE_URL || '/'
  const prefix = base.endsWith('/') ? base : `${base}/`
  return `${prefix}covers/c${(h % N) + 1}.jpg`
}
