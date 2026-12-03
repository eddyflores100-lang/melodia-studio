// Build the author's exported Stitch screens with their own theme, without a runtime Tailwind CDN.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import postcss from 'postcss'
import tailwind from 'tailwindcss'
import JSON5 from 'json5'
const root = new URL('../../docs/design_stitch/', import.meta.url)
const output = new URL('../public/designs/', import.meta.url)
const index = JSON.parse(await readFile(new URL('screens_index.json', root), 'utf8'))
await mkdir(output, { recursive: true })
const screens = []
for (const info of index) {
  const { html } = JSON.parse(await readFile(new URL(info.files.html, root), 'utf8'))
  const config = html.match(/<script id="tailwind-config">\s*tailwind\.config\s*=\s*([\s\S]*?)\s*;?\s*<\/script>/)[1].replace(/;$/, '')
  const theme = JSON5.parse(config)
  const clean = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  const css = await postcss([tailwind({ ...theme, content: [{ raw: clean, extension: 'html' }] })])
    .process('@tailwind base; @tailwind components; @tailwind utilities;', { from: undefined })
  screens.push({ title: info.title, mobile: info.deviceType === 'MOBILE',
    html: clean.replace('</head>', '<style>' + css.css + '</style></head>') })
}
const encoded = gzipSync(JSON.stringify(screens)).toString('base64')
const version = createHash('sha256').update(encoded).digest('hex').slice(0,10)
await writeFile(new URL('atlas-' + version + '.txt', output), encoded)
await writeFile(new URL('index.json', output), JSON.stringify({ file: 'atlas-' + version + '.txt' }))
