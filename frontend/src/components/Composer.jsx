import React, { useEffect, useRef, useState } from 'react'
import { compose, uploadReference, getApiBase, getEngines, requestPlan } from '../api.js'
import { connectHfAccount, startVocal, observeVocal } from '../vocalClient.js'
import { renderLocal } from '../localRenderer.js'
import { MOODS, VOCALS } from '../i18n.js'
import Icon from './Icons.jsx'

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240]

export default function Composer({ resumeTrack, clearResume, browserRender, lang, t, engines, genres, onCreated, onLocalProgress }) {
  const [form, setForm] = useState({
    lyrics: '', prompt: '', genre: '', mood: '', vocal_style: '',
    language: lang === 'en' ? 'en' : 'es',
    instrumental: false, duration_s: 45, engine: 'auto',
    want_loudness: true, want_stems: false, want_mastering: false, want_midi: false,
  })
  const [musicAccount, setMusicAccount] = useState(null)
  const [checkingAccount, setCheckingAccount] = useState(false)
  const [providerKey, setProviderKey] = useState('')
  useEffect(() => { setMusicAccount(null) }, [providerKey,form.engine])
  const waitController = useRef(null)
  const mounted = useRef(true)
  const [submissionUncertain, setSubmissionUncertain] = useState(false)
  const isVocal = ['ace-step-hf','minimax-fal'].includes(form.engine)
  useEffect(() => { mounted.current=true; return () => { mounted.current=false; waitController.current?.abort() } }, [])
  useEffect(() => { setProviderKey('') }, [form.engine])
  useEffect(() => {
    if (resumeTrack) setForm(f => ({...f, prompt:resumeTrack.prompt, lyrics:resumeTrack.lyrics || '', engine:resumeTrack.engine, instrumental:false, duration_s:resumeTrack.duration_s || 45}))
  }, [resumeTrack?.id])
  const [refFile, setRefFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [errHint, setErrHint] = useState(false)
  const [advOpen, setAdvOpen] = useState(false)
  const [localFallback, setLocalFallback] = useState(false)
  const isLocal = form.engine === 'local'
  const clientRender = isLocal || (browserRender && ['auto', 'cloud'].includes(form.engine))
  const maxDuration = clientRender || isVocal ? 120 : 240
  useEffect(() => {
    if (browserRender) setForm((f) => ({ ...f, instrumental: !['ace-step-hf','minimax-fal'].includes(f.engine), duration_s: Math.min(120, f.duration_s), want_stems: false, want_mastering: false, want_midi: false }))
  }, [browserRender])

  useEffect(() => { if (isVocal) setForm(f=>({...f,instrumental:false,want_loudness:false,want_mastering:false,want_stems:false,want_midi:false})) }, [isVocal])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  // Render 100% en el navegador: el mismo DSP del backend portado a JS.
  async function runLocal(request = form) {
    const localId = `local-${Date.now()}`
    const track = await renderLocal(request, (stage, progress) =>
      onLocalProgress?.({ id: localId, status: 'running', stage, progress, _preview: true }))
    onCreated(track)
  }

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setErrHint(false)
    setLocalFallback(false)
    if (form.prompt.trim().length < 3) { setErr(t('prompt')); return }
    if (isVocal && !providerKey.trim()) { setErr(t('needMusicKey')); return }
    setBusy(true)
    let pending = resumeTrack
    try {
      if (isVocal) {
        if (form.engine === 'ace-step-hf' && !musicAccount) setMusicAccount(await connectHfAccount(providerKey.trim()))
        if (!pending) {
          onLocalProgress?.({id:'planning-vocals',stage:'planning',status:'planning',progress:5,_preview:true})
          pending = await startVocal({...form, duration_s:Math.min(120,form.duration_s)}, providerKey.trim())
          onCreated(pending)
        }
        waitController.current = new AbortController()
        const track = await observeVocal(pending,providerKey.trim(),onLocalProgress,{signal:waitController.current.signal})
        onCreated(track)
        return
      }
      if (isLocal) { await runLocal(); return }
      const remoteInfo = browserRender ? { mode: 'browser-render' } : await getEngines()
      if (remoteInfo.mode === 'browser-render' && ['auto', 'cloud'].includes(form.engine)) {
        onLocalProgress?.({ id: 'planning-cloud', status: 'planning', stage: 'planning', progress: 5, _preview: true })
        const { plan } = await requestPlan({ ...form, duration_s: Math.min(120, form.duration_s) })
        await runLocal({ ...form, ...plan, instrumental: true })
        return
      }
      if (form.want_mastering && !refFile) throw new Error(t('chooseRef'))
      const payload = { ...form, genre: form.genre || undefined, seed: undefined }
      if (form.want_mastering && refFile) {
        const ref = await uploadReference(refFile)
        payload.reference_id = ref.id
      }
      const accepted = await compose(payload)
      onCreated(accepted)
    } catch (ex) {
      if (!mounted.current) return
      if (ex.code === 'submission_unknown') setSubmissionUncertain(true)
      if (pending?._vocal) {
        const terminal = ['provider_quota_or_error','no_audio','invalid_audio'].includes(ex.code)
        onCreated({...pending,status:terminal?'failed':'queued',stage:terminal?'failed':'queued',error:ex.name === 'AbortError' ? t('waitingSaved') : ex.message})
        setErr(ex.name === 'AbortError' ? t('waitingSaved') : ex.message)
        return
      }
      onLocalProgress?.({ id: 'compose-error', status: 'failed', stage: 'failed', progress: 0, error: String(ex.message || ex), _preview: true })
      // Backend inalcanzable (red / 404 / 405 / 501): fallback honesto al motor
      // local del navegador — música de verdad, no simulada.
      if (form.engine === 'auto' && (ex.network || [404, 405, 501, 502, 503, 429].includes(ex.status))) {
        setErr(`${t('connFail')} ${getApiBase()}`)
        setErrHint(true)
        setLocalFallback(true)
      } else {
        setErr(String(ex.message || ex))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="composer-card">
      {!isLocal && !isVocal && browserRender && <p className="hint" role="status">{t('cloudHint')}</p>}
      {isLocal && <p className="hint" role="status">{t('localHint')}</p>}
      <form onSubmit={submit}>
        {browserRender && <div className="prompt-tools">
          <button type="button" disabled={busy} className={'tool-chip'+(!isVocal?' on':'')} onClick={() => { clearResume?.(); setForm(f=>({...f,engine:'auto',instrumental:true})) }}>{t('instrumentalShort')}</button>
          <button type="button" disabled={busy} className={'tool-chip'+(isVocal?' on':'')} onClick={() => { setForm(f=>({...f,engine:'ace-step-hf',instrumental:false,want_stems:false,want_midi:false,want_mastering:false})) }}>{t('vocalSong')}</button>
        </div>}
        {isVocal && <div className="vocal-setup">
          <label className="field"><span>{t('musicProvider')}</span>
            <select disabled={busy || !!resumeTrack} value={form.engine} onChange={e=>set('engine',e.target.value)}>
              <option value="ace-step-hf">ACE-Step · Hugging Face · ZeroGPU</option>
              <option value="minimax-fal">MiniMax Music 2.6 · fal.ai</option>
            </select>
          </label>
          <p className="hint">{form.engine==='ace-step-hf'?t('hfQuotaHint'):t('falCreditHint')}</p>
          <label className="field"><span>{form.engine==='ace-step-hf'?'Hugging Face token':'fal.ai API key'}</span>
            <input type="password" autoComplete="off" spellCheck={false} maxLength={512} value={providerKey} disabled={busy || checkingAccount} onChange={e=>setProviderKey(e.target.value)} placeholder={form.engine==='ace-step-hf'?'hf_…':t('keyPlaceholder')} />
          </label>
          {form.engine==='ace-step-hf' && <button type="button" className="btn" disabled={busy || checkingAccount || !providerKey.trim()} onClick={async()=>{setCheckingAccount(true);setErr('');try{setMusicAccount(await connectHfAccount(providerKey.trim()))}catch(error){setErr(error.message)}finally{setCheckingAccount(false)}}}>{checkingAccount?t('connecting'):t('connectMusicAccount')}</button>}
          {musicAccount && <p role="status" className="hint">{t('accountConnected')}: {musicAccount.username}{musicAccount.quota ? ` · ${Math.floor(musicAccount.quota.remaining_s)} s GPU` : ''}</p>}
          <p className="hint">{t('ephemeralKey')} <a href={form.engine==='ace-step-hf'?'https://huggingface.co/settings/tokens':'https://fal.ai/dashboard/keys'} target="_blank" rel="noreferrer">{t('getMusicKey')}</a></p>
          {resumeTrack && <p className="hint">{t('resumeHint')} <button type="button" className="btn" disabled={busy} onClick={clearResume}>{t('newSong')}</button></p>}
        </div>}
        <div className="prompt-wrap">
          <div className="mhead" style={{ padding: '14px 18px 0' }}>
            {t('ideaModule')}
            <span className="count">{form.prompt.length}/2000</span>
          </div>
          <textarea
            className="prompt-input"
            rows={3}
            maxLength={2000}
            disabled={busy || !!resumeTrack} value={form.prompt}
            placeholder={t('promptPh')}
            onChange={(e) => set('prompt', e.target.value)}
          />
        </div>

        {isVocal && <label className="field vocal-lyrics"><span>{t('songLyrics')}</span><textarea rows={6} maxLength={3500} value={form.lyrics} disabled={busy || !!resumeTrack} onChange={e=>set('lyrics',e.target.value)} placeholder={t('lyricsAuto')} /></label>}

        <div className="prompt-tools">
          <button
            type="button"
            disabled={clientRender || isVocal} className={'tool-chip' + (form.instrumental ? ' on' : '')}
            onClick={() => set('instrumental', !form.instrumental)}
          >
            <Icon name="music" size={15} />
            {t('instrumentalShort')}
          </button>
          <button
            type="button"
            disabled={isVocal} className={'tool-chip' + (form.want_loudness ? ' on' : '')}
            onClick={() => set('want_loudness', !form.want_loudness)}
            title={t('loudnessHint')}
          >
            <Icon name="sliders" size={15} />
            {t('loudness')}
          </button>
        </div>

        <div className="advanced">
          <div className="seg">
            <button type="button" className={'seg-btn' + (!advOpen ? ' active' : '')} onClick={() => setAdvOpen(false)}>
              <Icon name="music" size={14} />
              {t('modeSimple')}
            </button>
            <button type="button" className={'seg-btn' + (advOpen ? ' active' : '')} onClick={() => setAdvOpen(true)}>
              <Icon name="sliders" size={14} />
              {t('modeCustom')}
            </button>
          </div>

          <div className={'adv-body' + (advOpen ? ' open' : '')} style={{ paddingTop: 10 }}>
            <div className="grid2">
              <label className="field">
                <span>{t('genre')}</span>
                <select value={form.genre} onChange={(e) => set('genre', e.target.value)}>
                  <option value="">{t('genreAuto')}</option>
                  {genres.map((g) => (
                    <option key={g.id} value={g.id}>
                      {(lang === 'en' ? g.label_en : g.label_es)} · {g.bpm_range[0]}–{g.bpm_range[1]} BPM
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('mood')}</span>
                <select disabled={isLocal} value={form.mood} onChange={(e) => set('mood', e.target.value)}>
                  <option value="">{t('moodAuto')}</option>
                  {MOODS.filter(Boolean).map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              <label className="field">
                <span>{t('vocalStyle')}</span>
                <select value={form.vocal_style} onChange={(e) => set('vocal_style', e.target.value)} disabled={form.instrumental || clientRender}>
                  <option value="">{t('moodAuto')}</option>
                  {VOCALS.filter(Boolean).map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
              <label className="field">
                <span>{t('language')}</span>
                <select disabled={isLocal} value={form.language} onChange={(e) => set('language', e.target.value)}>
                  <option value="es">Español</option>
                  <option value="en">English</option>
                </select>
              </label>
            </div>

            {form.engine !== 'minimax-fal' && <div className="slider-row">
              <div className="slider-head">
                <span>{t('duration')}</span>
                <span className="slider-val">{form.duration_s} {t('seconds')}</span>
              </div>
              <input
                type="range" min={15} max={maxDuration} step={5}
                value={form.duration_s}
                list="durmarks"
                onChange={(e) => set('duration_s', Number(e.target.value))}
              />
              <datalist id="durmarks">{DURATIONS.map((d) => <option key={d} value={d} />)}</datalist>
            </div>}

            <div className="grid2" style={{ marginTop: 14 }}>
              <label className="field">
                <span>{t('engine')}</span>
                <select value={form.engine} onChange={(e) => { const engine = e.target.value; setForm((f) => ({ ...f, engine, duration_s: engine === 'local' ? Math.min(120, f.duration_s) : f.duration_s, ...(engine === 'local' ? { instrumental: true, want_stems: false, want_mastering: false, want_midi: false } : {}) })) }}>
                  <option value="auto">{t('engineAuto')}</option>
                  <option value="local">{t('localEngine')}</option>
                  {engines.map((en) => (
                    <option key={en.id} value={en.id} disabled={!en.available && !en.setup_required}>
                      {en.name} — {en.setup_required ? t('connectAccount') : en.available ? t('available') : `${t('unavailable')} (${en.detail})`}
                    </option>
                  ))}
                </select>
                <small className="hint">{form.engine === 'local' ? t('localHint') : t('engineHint')}</small>
              </label>
            </div>

            <div className="chips">
              <label className={'chip' + (form.want_stems ? ' on' : '')}>
                <input type="checkbox" disabled={clientRender || isVocal} checked={form.want_stems} onChange={(e) => set('want_stems', e.target.checked)} />
                <b>{t('stems')}</b><small>{t('stemsHint')}</small>
              </label>
              <label className={'chip' + (form.want_mastering ? ' on' : '')}>
                <input type="checkbox" disabled={clientRender || isVocal} checked={form.want_mastering} onChange={(e) => set('want_mastering', e.target.checked)} />
                <b>{t('mastering')}</b><small>{t('masteringHint')}</small>
              </label>
              {form.want_mastering && (
                <label className="chip on">
                  <input type="file" accept=".wav,audio/wav" onChange={(e) => setRefFile(e.target.files?.[0] || null)} />
                  <b>{t('reference')}</b><small>{refFile ? refFile.name : t('chooseRef')}</small>
                </label>
              )}
              <label className={'chip' + (form.want_midi ? ' on' : '')}>
                <input type="checkbox" disabled={clientRender || isVocal} checked={form.want_midi} onChange={(e) => set('want_midi', e.target.checked)} />
                <b>{t('midi')}</b><small>{t('midiHint')}</small>
              </label>
            </div>
          </div>
        </div>

        {err && (
          <div className="error-box">
            {t('errorLabel')}: {err}
            {submissionUncertain && <button type="button" className="btn" onClick={() => { setSubmissionUncertain(false); setErr('') }}>{t('reviewedHistory')}</button>}
            {errHint && <><br /><small>{t('backendHint')}</small></>}
            {localFallback && <button type="button" className="btn" disabled={busy} onClick={async () => { const request = { ...form, engine: 'local', instrumental: true, duration_s: Math.min(120, form.duration_s), want_stems: false, want_mastering: false, want_midi: false }; setForm(request); setErr(''); setLocalFallback(false); setBusy(true); try { await runLocal(request) } catch (error) { setErr(error.message) } finally { setBusy(false) } }}>{t('localEngine')}</button>}
          </div>
        )}

        {busy && isVocal && resumeTrack && <button type="button" className="btn" onClick={() => waitController.current?.abort()}>{t('leaveQueued')}</button>}
        <div className="compose-row">
          <button className="btn primary big" disabled={busy || checkingAccount || submissionUncertain}>
            <Icon name="sparkle" size={16} />
            {busy ? t('composing') : resumeTrack && isVocal ? t('resumeSong') : isVocal && form.engine==='minimax-fal' ? t('createPaidSong') : t('composeBtn')}
          </button>
        </div>
      </form>
    </section>
  )
}
