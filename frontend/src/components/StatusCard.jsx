import {absUrl} from '../api.js'
import ArrangementActions from './ArrangementActions.jsx'
import React, { useState } from 'react'
import Icon from './Icons.jsx'

const STAGES = ['queued', 'planning', 'rendering', 'loudness', 'stems', 'mastering', 'midi', 'encoding', 'completed']

export default function StatusCard({ track, t, onRetry, onSend, onArrangement, lang }) {
  const [showLyrics, setShowLyrics] = useState(false)
  if (!track) return null

  const cur = STAGES.indexOf(track.stage)
  const failed = track.status === 'failed'
  const requested = {
    queued: true, planning: true, rendering: true, completed: true, encoding: !track._local,
    loudness: track.want_loudness !== false,
    stems: !!track.want_stems,
    mastering: !!track.want_mastering,
    midi: !!track.want_midi,
  }

  return (
    <section className="status-card">
      <div className="status-head">
        <div className="mhead">{failed ? t('failed') : t('pipeline')}</div>
        <span className="progress-num">{track.progress}%</span>
      </div>

      <div className="progress-track">
        <div className={'progress-fill' + (failed ? ' fail' : '')} style={{ width: `${Math.max(3, track.progress)}%` }} />
      </div>

      <ol className="stages">
        {STAGES.map((s, i) => {
          if (!requested[s]) {
            return (
              <li key={s} className="stage skip" title="no solicitado / not requested">
                – {t(`stage_${s}`)}
              </li>
            )
          }
          return (
            <li key={s} className={'stage ' + (i < cur ? 'done' : i === cur ? (failed ? 'fail' : 'active') : 'pending')}>
              {i < cur
                ? <Icon name="check" size={13} />
                : <span style={{ width: 13, textAlign: 'center' }}>{i === cur ? (failed ? '✕' : '•') : ''}</span>}
              {t(`stage_${s}`)}
            </li>
          )
        })}
      </ol>

      {track.warnings?.length > 0 && <div className="error-box" role="status">{track.warnings.join(" · ")}</div>}

      {failed && track.error && (
        <div className="error-box">
          {t('errorLabel')}: {track.error}
          <button className="btn small" onClick={onRetry}>{t('retry')}</button>
        </div>
      )}

      {track.title && (
        <div className="trackmeta">
          <h3>{track.title}</h3>
          <div className="badges">
            <span className="badge">{t('badges.bpm')} {track.bpm}</span>
            <span className="badge">{t('badges.key')} {track.key}</span>
            <span className="badge">{t('badges.engine')} {track.engine}</span>
            <span className="badge">{t('badges.planner')} {t(`planner_${track.planner}`) || track.planner}</span>
            {track.has_mastering && <span className="badge accent">{t('mastered')}</span>}
            {track.midi_url && <span className="badge accent">{t('midi')}</span>}
            {Object.keys(track.stem_urls || {}).length > 0 && <span className="badge accent">{t('stems')}</span>}
          </div>
        </div>
      )}

      {track.lyrics && (
        <div className="lyrics">
          <button className="btn small" onClick={() => setShowLyrics(!showLyrics)}>
            {showLyrics ? t('hideLyrics') : t('showLyrics')}
          </button>
          {showLyrics && <pre>{track.lyrics}</pre>}
        </div>
      )}
      {track.status === 'completed' && track.audio_url && <audio controls preload="metadata" aria-label={track.title} src={absUrl(track.audio_url)} style={{width:'100%'}}/>}
      <ArrangementActions track={track} onOpen={onArrangement} lang={lang}/>
      {track.status === 'completed' && track.audio_url && onSend && <button className="btn primary" onClick={onSend}>{track.arrangement?(lang==='en'?'Mix channels':'Mezclar por canales'):t('sendStudio')}</button>}
    </section>
  )
}
