import React, { useEffect, useRef, useState } from 'react'

export default function MusicConnectionDialog({ open, provider, value, onChange, busy, error, onConnect, onClose, t }) {
  const dialog = useRef(null)
  const input = useRef(null)
  const [showKey, setShowKey] = useState(false)
  const hf = provider === 'ace-step-hf'

  useEffect(() => {
    const element = dialog.current
    if (open && !element.open) {
      setShowKey(false)
      element.showModal()
      input.current?.focus()
    } else if (!open && element.open) element.close()
  }, [open])

  return (
    <dialog ref={dialog} className="music-dialog" aria-labelledby="music-connection-title" onCancel={onClose} onClose={onClose}>
      <div className="music-dialog-head">
        <h2 id="music-connection-title">{hf ? t('connectMusicAccount') : t('configureMusicKey')}</h2>
        <button type="button" className="btn iconbtn" aria-label={t('closeDialog')} onClick={onClose}>×</button>
      </div>
      <p>{hf ? t('hfConnectionHelp') : t('falCreditHint')}</p>
      <form onSubmit={e => { e.preventDefault(); onConnect() }}>
        <label className="field" htmlFor="music-access-key">
          <span>{hf ? t('hfTokenLabel') : 'fal.ai API key'}</span>
          <input ref={input} id="music-access-key" name="music-access-token" type={showKey ? 'text' : 'password'} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={512} value={value} disabled={busy} onChange={e => onChange(e.target.value)} placeholder={hf ? 'hf_…' : t('keyPlaceholder')} aria-describedby="music-connection-privacy" />
        </label>
        <button type="button" className="btn small" aria-pressed={showKey} onClick={() => setShowKey(v => !v)}>{showKey ? t('hideKey') : t('showKey')}</button>
        {error && <p className="error-box" role="alert">{error}</p>}
        <p id="music-connection-privacy" className="hint">{t('ephemeralKey')}</p>
        <a href={hf ? 'https://huggingface.co/settings/tokens' : 'https://fal.ai/dashboard/keys'} target="_blank" rel="noreferrer">{hf ? t('getHfToken') : t('getMusicKey')}</a>
        <div className="music-dialog-actions">
          <button type="button" className="btn" onClick={onClose}>{t('closeDialog')}</button>
          <button type="submit" className="btn primary" disabled={busy || !value.trim()}>{busy ? t('connecting') : hf ? t('verifyConnection') : t('useMusicKey')}</button>
        </div>
      </form>
    </dialog>
  )
}
