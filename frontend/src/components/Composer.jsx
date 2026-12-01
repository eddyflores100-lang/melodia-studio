import React, { useState } from 'react'
import { compose, uploadReference } from '../api.js'
import { MOODS, VOCALS } from '../i18n.js'

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240]

export default function Composer({ lang, t, engines, genres, onCreated }) {
  const [form, setForm] = useState({
    prompt: '', genre: '', mood: '', vocal_style: '',
    language: lang === 'en' ? 'en' : 'es',
    instrumental: false, duration_s: 45, engine: 'auto',
    want_loudness: true, want_stems: false, want_mastering: false, want_midi: false,
  })
  const [refFile, setRefFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  async function submit(e) {
    e.preventDefault()
    setErr('')
    if (form.prompt.trim().length < 3) { setErr(t('prompt')); return }
    setBusy(true)
    try {
      const payload = { ...form, genre: form.genre || undefined, seed: undefined }
      if (form.want_mastering && refFile) {
        const ref = await uploadReference(refFile)
        payload.reference_id = ref.id
      }
      const accepted = await compose(payload)
      onCreated(accepted)
    } catch (ex) {
      setErr(String(ex.message || ex))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel composer">
      <form onSubmit={submit}>
        <label className="field">
          <span>{t('prompt')}</span>
          <textarea
            rows={3}
            maxLength={2000}
            value={form.prompt}
            placeholder={t('promptPh')}
            onChange={(e) => set('prompt', e.target.value)}
          />
        </label>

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
            <select value={form.mood} onChange={(e) => set('mood', e.target.value)}>
              <option value="">{t('moodAuto')}</option>
              {MOODS.filter(Boolean).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t('vocalStyle')}</span>
            <select value={form.vocal_style} onChange={(e) => set('vocal_style', e.target.value)} disabled={form.instrumental}>
              <option value="">{t('moodAuto')}</option>
              {VOCALS.filter(Boolean).map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t('language')}</span>
            <select value={form.language} onChange={(e) => set('language', e.target.value)}>
              <option value="es">Español</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>

        <label className="field">
          <span>{t('duration')}: <b>{form.duration_s} {t('seconds')}</b></span>
          <input
            type="range" min={15} max={240} step={5}
            value={form.duration_s}
            list="durmarks"
            onChange={(e) => set('duration_s', Number(e.target.value))}
          />
          <datalist id="durmarks">{DURATIONS.map((d) => <option key={d} value={d} />)}</datalist>
        </label>

        <label className="field">
          <span>{t('engine')}</span>
          <select value={form.engine} onChange={(e) => set('engine', e.target.value)}>
            <option value="auto">{t('engineAuto')}</option>
            {engines.map((en) => (
              <option key={en.id} value={en.id} disabled={!en.available}>
                {en.name} — {en.available ? t('available') : `${t('unavailable')} (${en.detail})`}
              </option>
            ))}
          </select>
          <small className="hint">{t('engineHint')}</small>
        </label>

        <fieldset className="options">
          <legend>{t('options')}</legend>
          <div className="chips">
            <label className={'chip' + (form.want_loudness ? ' on' : '')}>
              <input type="checkbox" checked={form.want_loudness} onChange={(e) => set('want_loudness', e.target.checked)} />
              <b>{t('loudness')}</b><small>{t('loudnessHint')}</small>
            </label>
            <label className={'chip' + (form.want_stems ? ' on' : '')}>
              <input type="checkbox" checked={form.want_stems} onChange={(e) => set('want_stems', e.target.checked)} />
              <b>{t('stems')}</b><small>{t('stemsHint')}</small>
            </label>
            <label className={'chip' + (form.want_mastering ? ' on' : '')}>
              <input type="checkbox" checked={form.want_mastering} onChange={(e) => set('want_mastering', e.target.checked)} />
              <b>{t('mastering')}</b><small>{t('masteringHint')}</small>
            </label>
            {form.want_mastering && (
              <label className="chip on">
                <input type="file" accept="audio/*" onChange={(e) => setRefFile(e.target.files?.[0] || null)} />
                <b>{t('reference')}</b><small>{refFile ? refFile.name : t('chooseRef')}</small>
              </label>
            )}
            <label className={'chip' + (form.want_midi ? ' on' : '')}>
              <input type="checkbox" checked={form.want_midi} onChange={(e) => set('want_midi', e.target.checked)} />
              <b>{t('midi')}</b><small>{t('midiHint')}</small>
            </label>
            <label className={'chip' + (form.instrumental ? ' on' : '')}>
              <input type="checkbox" checked={form.instrumental} onChange={(e) => set('instrumental', e.target.checked)} />
              <b>{t('instrumental')}</b>
            </label>
          </div>
        </fieldset>

        {err && <div className="error-box">{t('errorLabel')}: {err}</div>}

        <button className="btn primary big" disabled={busy}>
          {busy ? t('composing') : `▶ ${t('composeBtn')}`}
        </button>
      </form>
    </section>
  )
}
