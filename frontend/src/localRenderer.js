export function renderLocal(request, onStage) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./render.worker.js', import.meta.url), { type: 'module' })
    const timer = setTimeout(() => { worker.terminate(); reject(new Error('Local render timed out')) }, 180000)
    const finish = () => { clearTimeout(timer); worker.terminate() }
    worker.onerror = () => { finish(); reject(new Error('Local audio worker failed')) }
    worker.onmessage = ({ data }) => {
      if (data.error) { finish(); reject(new Error(data.error)) }
      else if (data.track) {
        finish()
        resolve({ ...data.track, audio_url: URL.createObjectURL(new Blob([data.wav], { type: 'audio/wav' })) })
      } else { onStage?.(data.stage, data.progress) }
    }
    worker.postMessage(request)
  })
}
