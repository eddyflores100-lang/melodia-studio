import React, { useEffect, useRef, useState } from 'react'
import { compose, uploadReference, getApiBase, getEngines, requestPlan } from '../api.js'
import { connectHfAccount, validateMusicKey, startVocal, observeVocal } from '../vocalClient.js'
import { renderAcoustic } from '../acoustic/render.js'
import { renderLocal } from '../localRenderer.js'
import { MOODS, VOCALS } from '../i18n.js'
import Icon from './Icons.jsx'
import ArrangementControls from './ArrangementControls.jsx'
import MusicConnectionDialog from './MusicConnectionDialog.jsx'

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240]

export default function Composer({plugins, publicGpu, openPlugins, page, visible = true, resumeTrack, clearResume, browserRender, lang, t, engines, genres, onCreated, onLocalProgress, onMusicState }) {
  const [form, setForm] = useState({
    lyrics: '', prompt: '', genre: '', mood: '', vocal_style: '',
    language: lang === 'en' ? 'en' : 'es',
    instrumental: !!publicGpu, duration_s: 45, engine: publicGpu ? 'ensemble' : 'auto',
    want_loudness: true, want_stems: false, want_mastering: false, want_midi: false,
  })
  const [direction,setDirection]=useState({})
  const [hfConnection, setHfConnection] = useState(null)
  const [checkingAccount, setCheckingAccount] = useState(false)
  // Session memory only: navigation and mode changes must not discard the key.
  const [providerKeys, setProviderKeys] = useState({})
  const providerKey = providerKeys[form.engine] || ''
  const apiBase = getApiBase()
  const musicAccount = form.engine === 'ace-step-hf' && hfConnection?.key === providerKey && hfConnection.apiBase === apiBase ? hfConnection.account : null
  const [connectionOpen, setConnectionOpen] = useState(false)
  const [connectionError, setConnectionError] = useState('')
  const waitController = useRef(null)
  const mounted = useRef(true)
  const [submissionUncertain, setSubmissionUncertain] = useState(false)
  const ensemble = form.engine === 'ensemble'
  const gpuMode = publicGpu && ['auto','gpu-voice','gpu-preview'].includes(form.engine)
  const gpuVoice = gpuMode && form.engine==='gpu-voice'
  const [submitted,setSubmitted] = useState('')
  const isVocal = ['ace-step-hf','minimax-fal'].includes(form.engine)
  useEffect(() => { mounted.current=true; return () => { mounted.current=false; waitController.current?.abort() } }, [])
  useEffect(() => {
    onMusicState?.({ gpu:gpuMode, ensemble, vocal: isVocal, connected: !!musicAccount, configured: form.engine === 'minimax-fal' && !!providerKey.trim() })
  }, [ensemble, gpuMode, isVocal, musicAccount, form.engine, providerKey, onMusicState])
  useEffect(() => {
    if (resumeTrack) setForm(f => ({...f, prompt:resumeTrack.prompt, lyrics:resumeTrack.lyrics || '', engine:resumeTrack.engine, instrumental:false, duration_s:resumeTrack.duration_s || 45}))
  }, [resumeTrack?.id])
  const [refFile, setRefFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [errHint, setErrHint] = useState(false)
  const [advOpen, setAdvOpen] = useState(false)
  useEffect(() => {
    if (page === 'create-pro') setAdvOpen(true)
    if (page === 'create') setAdvOpen(false)
  }, [page])
  const [localFallback, setLocalFallback] = useState(false)
  const isLocal = form.engine === 'local'
  const clientRender = ensemble || isLocal || (browserRender && ['auto', 'cloud'].includes(form.engine))
  const maxDuration = clientRender || isVocal ? 120 : 240
  useEffect(() => {
    if (browserRender) setForm((f) => ({ ...f, instrumental: !['ace-step-hf','minimax-fal','gpu-voice'].includes(f.engine), duration_s: Math.min(120, f.duration_s), want_stems: false, want_mastering: false, want_midi: false }))
  }, [browserRender])

  useEffect(() => { if (isVocal) setForm(f=>({...f,instrumental:false,want_loudness:false,want_mastering:false,want_stems:false,want_midi:false})) }, [isVocal])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const setProviderKey = value => {
    setProviderKeys(keys => ({ ...keys, [form.engine]: value }))
    setConnectionError('')
  }
  const keyError = error => error.code === 'invalid_credentials' ? t('invalidMusicKey') : error.message

  async function verifyAccount(key, base) {
    const account = await connectHfAccount(key, { apiBase: base })
    if (mounted.current) setHfConnection({ key, apiBase: base, account })
    return account
  }

  async function connectMusic() {
    setConnectionError('')
    setCheckingAccount(true)
    try {
      const key = validateMusicKey(form.engine, providerKey)
      if (form.engine === 'ace-step-hf') await verifyAccount(key, apiBase)
      setConnectionOpen(false)
    } catch (error) {
      setHfConnection(null)
      setConnectionError(keyError(error))
    } finally { setCheckingAccount(false) }
  }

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
    setSubmitted('')
    setErrHint(false)
    setLocalFallback(false)
    if (form.prompt.trim().length < 3) { setErr(t('prompt')); return }
    if (isVocal) {
      try { validateMusicKey(form.engine, providerKey) }
      catch (error) { setConnectionError(error.code === 'credentials_required' ? t('needMusicKey') : keyError(error)); setConnectionOpen(true); return }
    }
    setBusy(true)
    let pending = resumeTrack
    try {
      if (ensemble) {
        const track=await renderAcoustic({...form,direction},(stage,progress)=>onLocalProgress?.({id:'ensemble-preview',stage,status:'running',progress,_preview:true}))
        onCreated(track)
        return
      }
      if (gpuMode && !pending) {
        const track=await plugins.submit({...form,mode:gpuVoice?'voice':form.engine==='gpu-preview'?'preview':'instrumental'})
        setSubmitted(track.title)
        return
      }
      if (isVocal) {
        if (form.engine === 'ace-step-hf' && !musicAccount) await verifyAccount(providerKey.trim(), apiBase)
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
      if (isVocal && ['provider_auth','invalid_credentials','credentials_required'].includes(ex.code)) {
        setHfConnection(null)
        setConnectionError(keyError(ex))
        setConnectionOpen(true)
      }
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
      if (!gpuMode && form.engine === 'auto' && (ex.network || [404, 405, 501, 502, 503, 429].includes(ex.status))) {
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
      {!ensemble && !gpuMode && !isLocal && !isVocal && browserRender && <p className="hint" role="status">{t('cloudHint')}</p>}
      {isLocal && <p className="hint" role="status">{t('localHint')}</p>}
      <form onSubmit={submit}>
        <fieldset className="composer-fields" disabled={busy || checkingAccount}>
        {publicGpu && <label className="field"><span>Procesamiento</span><select value={ensemble?'ensemble':gpuMode?'plugins':'manual'} onChange={e=>{clearResume?.();setForm(f=>({...f,engine:e.target.value==='plugins'?'auto':e.target.value==='ensemble'?'ensemble':'ace-step-hf',instrumental:e.target.value!=='manual',want_loudness:true,want_stems:false,want_midi:false,want_mastering:false}))}}>
          <option value="ensemble">Maqueta por pistas · instrumentos grabados</option><option value="plugins">GPU automática · plugins en segundo plano</option><option value="manual">Motor manual / cuenta con planificador</option></select></label>}
        {gpuMode && <div className="vocal-setup"><label className="field"><span>Tipo de trabajo</span><select value={form.engine} onChange={e=>setForm(f=>({...f,engine:e.target.value,instrumental:e.target.value!=='gpu-voice'}))}>
          <option value="auto">Instrumental</option><option value="gpu-voice">Canción con voz</option><option value="gpu-preview">Boceto breve · MusicGen</option></select></label>
          <p>GPU · {plugins.selected || 'Acceso público gratuito'}</p><button className="btn" type="button" onClick={openPlugins}>Plugins, cuentas y trabajos</button></div>}
        {ensemble && <p className="hint">{lang==='es'?'Crea un arreglo editable con grabaciones de instrumentos. Describe el ritmo, el solista y el carácter. Para generar una interpretación con un modelo musical completo, selecciona GPU automática. La primera maqueta descarga el modelo de melodía (13 MB).':'Create an editable arrangement using instrument recordings. Describe the rhythm, soloist and mood. Select automatic GPU for a performance generated by a full music model. The first sketch downloads the melody model (13 MB).'}</p>}
        {ensemble && <ArrangementControls value={direction} onChange={setDirection} busy={busy} lang={lang}/>}
        {browserRender && !ensemble && !gpuMode && <div className="prompt-tools">
          <button type="button" disabled={busy} className={'tool-chip'+(!isVocal?' on':'')} onClick={() => { clearResume?.(); setForm(f=>({...f,engine:'cloud',instrumental:true})) }}>{t('instrumentalShort')}</button>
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
          <div className="music-connection-row">
            <button type="button" className="btn" onClick={() => { setConnectionError(''); setConnectionOpen(true) }}>{musicAccount ? t('editMusicConnection') : form.engine === 'ace-step-hf' ? t('connectMusicAccount') : t('configureMusicKey')}</button>
            {!!providerKey && <button type="button" className="btn" onClick={() => { setProviderKey(''); if (form.engine === 'ace-step-hf') setHfConnection(null) }}>{t('disconnectMusic')}</button>}
          </div>
          <p role="status" className="hint">{musicAccount ? `${t('accountConnected')}: ${musicAccount.username}${musicAccount.quota ? ` · ${Math.floor(musicAccount.quota.remaining_s)} s GPU` : ''}` : form.engine === 'minimax-fal' && providerKey ? t('musicKeyReady') : t('musicConnectionRequired')}</p>
          {resumeTrack && <p className="hint">{t('resumeHint')} <button type="button" className="btn" disabled={busy} onClick={clearResume}>{t('newSong')}</button></p>}
        </div>}
        <div className="prompt-wrap">
          <div className="mhead" style={{ padding: '14px 18px 0' }}>
            {t('ideaModule')}
            <span className="count">{form.prompt.length}/2000</span>
          </div>
          <textarea
            className="prompt-input"
            aria-label={t('prompt')}
            rows={3}
            maxLength={2000}
            disabled={busy || !!resumeTrack} value={form.prompt}
            placeholder={t('promptPh')}
            onChange={(e) => set('prompt', e.target.value)}
          />
        </div>

        {(isVocal || gpuVoice) && <label className="field vocal-lyrics"><span>{t('songLyrics')}</span><textarea rows={6} maxLength={3500} value={form.lyrics} disabled={busy || !!resumeTrack} onChange={e=>set('lyrics',e.target.value)} placeholder={t('lyricsAuto')} /></label>}

        {(isVocal || gpuVoice) && <div className="section-tags" aria-label="Estructura de la canción">{['Verso','Coro','Drop','Puente','Outro'].map(section=><button key={section} type="button" disabled={busy || !!resumeTrack} onClick={()=>set('lyrics',(form.lyrics+'\n['+section+']\n').trimStart().slice(0,3500))}>+ [{section}]</button>)}</div>}
        {ensemble ? <div className="tone-bank"><span>{lang==='es'?'Formación por género':'Genre ensemble'}</span><div>
          {['Cumbia','Bolero','Pasillo','Jazz','Balada'].map(name=><button key={name} type="button" aria-pressed={direction.style===name.toLowerCase()} disabled={busy} onClick={()=>{
            setDirection(d=>({...d,style:name.toLowerCase()}))
            if(!form.prompt.trim() || /^(cumbia|bolero|pasillo|jazz|balada)$/i.test(form.prompt.trim()))set('prompt',name)
          }}>{name}</button>)}
        </div></div> : <div className="tone-bank"><span>{lang === 'es' ? 'Estilo musical & atmósfera' : 'Musical style & atmosphere'}</span><div>{['Cumbia','Synthwave','Lo-Fi','Rock','Acústico'].map(tag=><button type="button" key={tag} disabled={busy || !!resumeTrack || form.prompt.includes(tag)} onClick={()=>set('prompt',[form.prompt.trim(),tag].filter(Boolean).join(', ').slice(0,2000))}>+ {tag}</button>)}</div></div>}
        <div className="prompt-tools">
          <button
            type="button"
            disabled={clientRender || isVocal || gpuMode} className={'tool-chip' + (form.instrumental ? ' on' : '')}
            onClick={() => set('instrumental', !form.instrumental)}
          >
            <Icon name="music" size={15} />
            {t('instrumentalShort')}
          </button>
          <button
            type="button"
            disabled={isVocal || gpuMode || ensemble} className={'tool-chip' + (!gpuMode && form.want_loudness ? ' on' : '')}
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
                <select value={form.vocal_style} onChange={(e) => set('vocal_style', e.target.value)} disabled={form.instrumental || clientRender && !gpuVoice}>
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

            {!['minimax-fal','gpu-preview'].includes(form.engine) && <div className="slider-row">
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
                <select value={form.engine} onChange={(e) => { const engine = e.target.value; setForm((f) => ({ ...f, engine, duration_s: ['local','ensemble'].includes(engine) ? Math.min(120, f.duration_s) : f.duration_s, ...(['local','ensemble'].includes(engine) ? { instrumental: true, want_stems: false, want_mastering: false, want_midi: false } : {}) })) }}>
                  {publicGpu && <><option value="gpu-voice">GPU · Canción con voz</option><option value="gpu-preview">GPU · MusicGen</option></>}
                  <option value="ensemble">Maqueta por pistas · MusicRNN</option>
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
                <input type="checkbox" disabled={clientRender || isVocal || gpuMode} checked={form.want_stems} onChange={(e) => set('want_stems', e.target.checked)} />
                <b>{t('stems')}</b><small>{t('stemsHint')}</small>
              </label>
              <label className={'chip' + (form.want_mastering ? ' on' : '')}>
                <input type="checkbox" disabled={clientRender || isVocal || gpuMode} checked={form.want_mastering} onChange={(e) => set('want_mastering', e.target.checked)} />
                <b>{t('mastering')}</b><small>{t('masteringHint')}</small>
              </label>
              {form.want_mastering && (
                <label className="chip on">
                  <input type="file" accept=".wav,audio/wav" onChange={(e) => setRefFile(e.target.files?.[0] || null)} />
                  <b>{t('reference')}</b><small>{refFile ? refFile.name : t('chooseRef')}</small>
                </label>
              )}
              <label className={'chip' + (form.want_midi ? ' on' : '')}>
                <input type="checkbox" disabled={clientRender || isVocal || gpuMode} checked={form.want_midi} onChange={(e) => set('want_midi', e.target.checked)} />
                <b>{t('midi')}</b><small>{t('midiHint')}</small>
              </label>
            </div>
          </div>
        </div>

        {submitted && <p role="status">{submitted} · En cola. <button type="button" className="btn" onClick={openPlugins}>Ver trabajos</button></p>}
        {err && (
          <div className="error-box">
            {t('errorLabel')}: {err}
            {submissionUncertain && <button type="button" className="btn" onClick={() => { setSubmissionUncertain(false); setErr('') }}>{t('reviewedHistory')}</button>}
            {errHint && <><br /><small>{t('backendHint')}</small></>}
            {localFallback && <button type="button" className="btn" disabled={busy} onClick={async () => { const request = { ...form, engine: 'local', instrumental: true, duration_s: Math.min(120, form.duration_s), want_stems: false, want_mastering: false, want_midi: false }; setForm(request); setErr(''); setLocalFallback(false); setBusy(true); try { await runLocal(request) } catch (error) { setErr(error.message) } finally { setBusy(false) } }}>{t('localEngine')}</button>}
          </div>
        )}
        </fieldset>

        {busy && isVocal && resumeTrack && <button type="button" className="btn" onClick={() => waitController.current?.abort()}>{t('leaveQueued')}</button>}
        <div className="compose-row">
          <button className="btn primary big" disabled={busy || checkingAccount || submissionUncertain}>
            <Icon name="sparkle" size={16} />
            {busy ? t('composing') : resumeTrack && isVocal ? t('resumeSong') : isVocal && form.engine==='minimax-fal' ? t('createPaidSong') : t('composeBtn')}
          </button>
        </div>
      </form>
      <MusicConnectionDialog open={connectionOpen && isVocal && visible} provider={form.engine} value={providerKey} onChange={setProviderKey} busy={checkingAccount} error={connectionError} onConnect={connectMusic} onClose={() => setConnectionOpen(false)} t={t} />
    </section>
  )
}
