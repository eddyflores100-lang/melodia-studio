// Bounded SSE parser shared by the gateway and browser. Handles UTF-8 split
// across network chunks and both CRLF/LF line endings.
export async function* readEvents(body, { maxEventBytes = 524288 } = {}) {
  if (!body) throw new Error('Missing event stream')
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  function parse(frame) {
    let event = 'message'; const lines = []
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      if (line.startsWith('data:')) lines.push(line.slice(5).trimStart())
    }
    return lines.length ? { event, data: JSON.parse(lines.join('\n')) } : null
  }
  try {
    while (true) {
      const { value, done } = await reader.read()
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })
      buffer = buffer.replace(/\r\n/g, '\n')
      let end
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        if (end > maxEventBytes) throw new Error('Event too large')
        const frame = buffer.slice(0, end); buffer = buffer.slice(end + 2)
        const message = parse(frame)
        if (message) yield message
      }
      if (buffer.length > maxEventBytes) throw new Error('Event too large')
      if (done) {
        const message = parse(buffer)
        if (message) yield message
        break
      }
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
}
