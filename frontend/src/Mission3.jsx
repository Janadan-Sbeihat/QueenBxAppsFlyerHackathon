import { useState } from 'react'
import BackButton from './BackButton.jsx'
import safi from './assets/mission-map/safi-mission-map.png'
import envelope from './assets/mission-map/phishing.svg'
import { requestErrorMessage } from './missionProgress.js'
import { scoreForFailedAttempts } from './missionRules.js'
import './Mission3.css'

const clues = [
  { id: 'name', label: 'It knows my player name' },
  { id: 'mission2', label: 'It mentions Mission 2' },
  { id: 'address', label: 'The website address is different' },
  { id: 'signin', label: 'It asks me to sign in again' },
  { id: 'professional', label: 'The message looks professional' },
]

const intendedClues = ['address', 'signin']

const nextChoices = [
  { id: 'open', label: 'Open the link and sign in' },
  { id: 'share', label: 'Send the link to a friend' },
  { id: 'profile', label: 'Open My Profile from the game menu' },
]

const inspectHints = [
  'Open the preview, then compare the link destination with the game website.',
  'Read the message again. Would the real game ask you to sign in from a surprise note?',
]

const actionHints = [
  'A surprise link is a risky way to check a reward. Use a path you already know inside the game.',
  'Think about where you would normally look for a profile badge.',
]

function sameSet(selected, expected) {
  return selected.length === expected.length && expected.every((id) => selected.includes(id))
}

function inspectFeedback(selected) {
  if (sameSet(selected, intendedClues)) {
    return {
      ok: true,
      title: 'Those are the warning signs.',
      detail: 'The addresses do not match, and a real game would not ask you to sign in again from a surprise message.',
    }
  }

  if (!selected.length) {
    return {
      ok: false,
      title: 'Pick the details that should make you pause.',
      detail: 'Open the preview if you have not yet, then compare the addresses and the sign-in request.',
    }
  }

  if (selected.includes('professional') || selected.includes('name') || selected.includes('mission2')) {
    return {
      ok: false,
      title: 'A few of those details can still appear in a real message.',
      detail: 'Knowing your name, mentioning Mission 2, or looking polished is not enough. Check the website address and the sign-in request.',
    }
  }

  if (!selected.includes('address') || !selected.includes('signin')) {
    return {
      ok: false,
      title: 'Look a little closer.',
      detail: 'Compare the two website addresses, and notice that the message asks you to sign in again.',
    }
  }

  return {
    ok: false,
    title: 'Try again.',
    detail: 'Keep only the details that do not match the real game.',
  }
}

function BadgeArt() {
  return (
    <svg className="mission3-badge-art" viewBox="0 0 72 72" aria-hidden="true">
      <defs>
        <linearGradient id="mission3-badge-fill" x2="0" y2="1">
          <stop stopColor="#f4d7ff" />
          <stop offset="1" stopColor="#8b4dff" />
        </linearGradient>
      </defs>
      <path d="M36 4 62 14v18c0 16-11 27-26 34C21 59 10 48 10 32V14Z" fill="url(#mission3-badge-fill)" stroke="#f3e7ff" strokeWidth="3" />
      <circle cx="36" cy="30" r="11" fill="#ffe27a" stroke="#fff4b8" strokeWidth="2" />
      <path d="M36 24.5 38.2 29l4.8.4-3.7 3.2 1.2 4.7L36 34.8 31.5 37.3l1.2-4.7-3.7-3.2 4.8-.4Z" fill="#7a3ad6" />
    </svg>
  )
}

function actionFeedback(choice) {
  if (choice === 'profile') {
    return {
      ok: true,
      title: 'Safe choice!',
      detail: 'Opening My Profile from the game menu lets you check whether the badge is really there, using a familiar route instead of a surprise link.',
    }
  }

  if (choice === 'open') {
    return {
      ok: false,
      title: 'That link is not a safe shortcut.',
      detail: 'A different website asking you to sign in can steal your account. Open the game yourself instead.',
    }
  }

  if (choice === 'share') {
    return {
      ok: false,
      title: 'Do not pass the link along.',
      detail: 'Sending it to a friend could put them at risk too. Check the badge from inside the game.',
    }
  }

  return {
    ok: false,
    title: 'Choose what you would do next.',
    detail: 'Pick one of the three actions, then check your choice.',
  }
}

export default function Mission3({
  onBack,
  onResult,
  onAttempt,
  nickname = '',
  completedMissionIds = [],
  missionScores = {},
}) {
  const playerName = nickname.trim() || 'player'
  const completedCount = completedMissionIds.length
  const [previewOpen, setPreviewOpen] = useState(false)
  const [selected, setSelected] = useState([])
  const [inspectChecked, setInspectChecked] = useState(false)
  const [step, setStep] = useState(1)
  const [choice, setChoice] = useState('')
  const [actionChecked, setActionChecked] = useState(false)
  const [hintIndex, setHintIndex] = useState(0)
  const [hint, setHint] = useState('')
  const [complete, setComplete] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState('')
  const [connectionError, setConnectionError] = useState(false)
  const [inspectFailures, setInspectFailures] = useState(0)
  const [decisionFailures, setDecisionFailures] = useState(0)
  const inspectScore = scoreForFailedAttempts(inspectFailures)
  const decisionScore = scoreForFailedAttempts(decisionFailures)
  const missionScore = completedMissionIds.includes(3) ? (missionScores[3] ?? 0) : inspectScore + decisionScore

  const inspectResult = inspectFeedback(selected)
  const nextResult = actionFeedback(choice)

  function toggleClue(id) {
    if (inspectChecked || step !== 1) return
    setSelected((current) => (
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    ))
  }

  function showHint() {
    const hints = step === 1 ? inspectHints : actionHints
    setHint(hints[hintIndex % hints.length])
    setHintIndex((current) => current + 1)
  }

  async function checkInspect() {
    const result = inspectFeedback(selected)
    setSubmitting(true)
    setApiError('')
    setConnectionError(false)
    let serverResult = null
    try {
      serverResult = await onAttempt?.('inspect', selected)
    } catch (error) {
      setApiError(requestErrorMessage(error, 'Could not save your answer. Please try again.'))
      setConnectionError(error.kind === 'connection')
      setSubmitting(false)
      return
    }
    const accepted = serverResult ? serverResult.correct : result.ok
    setInspectChecked(true)
    if (accepted) {
      setStep(2)
      setHint('')
      setSubmitting(false)
      return
    }
    setInspectFailures((current) => current + 1)
    onResult(false)
    setSubmitting(false)
  }

  function retryInspect() {
    setInspectChecked(false)
  }

  async function checkAction() {
    const result = actionFeedback(choice)
    setSubmitting(true)
    setApiError('')
    setConnectionError(false)
    let serverResult = null
    try {
      serverResult = await onAttempt?.('decision', choice)
    } catch (error) {
      setApiError(requestErrorMessage(error, 'Could not save your answer. Please try again.'))
      setConnectionError(error.kind === 'connection')
      setSubmitting(false)
      return
    }
    const accepted = serverResult ? serverResult.correct : result.ok
    setActionChecked(true)
    if (!accepted) setDecisionFailures((current) => current + 1)
    onResult(accepted, serverResult ?? (accepted ? { mission_score: missionScore } : null))
    if (accepted) setComplete(true)
    setSubmitting(false)
  }

  function retryAction() {
    setActionChecked(false)
    setChoice('')
  }

  return (
    <main className="mission3-screen">
      <header className="mission3-topbar">
        <div className="mission3-brand">
          <BackButton onBack={onBack} />
          <div className="mission3-brand-text">
            <svg viewBox="0 0 56 64" aria-hidden="true">
              <defs>
                <linearGradient id="mission3-crest" x2="0" y2="1">
                  <stop stopColor="#1bcbff" /><stop offset="1" stopColor="#0940c8" />
                </linearGradient>
              </defs>
              <path d="M28 3Q43 11 53 11V28Q53 50 28 61Q3 50 3 28V11Q13 11 28 3Z"
                fill="url(#mission3-crest)" stroke="#5afcff" strokeWidth="4" strokeLinejoin="round" />
              <path d="M20 29v-5a8 8 0 0 1 16 0v5" fill="none" stroke="white" strokeWidth="4" />
              <rect x="15" y="26" width="26" height="18" rx="4" fill="white" />
              <path d="M28 33v5" stroke="#0751c8" strokeWidth="4" strokeLinecap="round" />
            </svg>
            <span>Cyber Escape</span>
          </div>
        </div>

        <ol className="mission3-progress" aria-label="Mission 3 of 5">
          {[1, 2, 3, 4, 5].map((id) => {
            const done = completedMissionIds.includes(id)
            const current = id === 3
            return (
              <li
                key={id}
                className={`${done ? 'done' : ''} ${current ? 'current' : ''}`.trim()}
                aria-current={current ? 'step' : undefined}
              >
                {id}
              </li>
            )
          })}
        </ol>

        <p className="mission3-counter" aria-live="polite">
          <strong>{completedCount} / 5</strong>
          <span>missions complete</span>
        </p>
      </header>

      <div className="mission3-heading">
        <img src={envelope} alt="" width="72" height="62" />
        <div>
          <h1>Mission 3: Scam Zone</h1>
          <p>The Profile Check</p>
        </div>
      </div>

      <div className="mission3-layout">
        <aside className="mission3-safi">
          <img src={safi} alt="Safi, your robot guide" width="160" height="204" />
          <button className="mission3-hint-button" type="button" onClick={showHint}>
            Safi Hint
          </button>
          {hint && <p className="mission3-hint" role="status">{hint}</p>}
        </aside>

        <article className="mission3-message" aria-labelledby="mission3-message-title">
          <BadgeArt />
          <h2 id="mission3-message-title">Your profile badge is ready!</h2>
          <p className="mission3-greeting">Hi, {playerName}!</p>
          <p>Nice work completing Mission 2. Sign in again to add your badge.</p>

          <div className="mission3-message-actions">
            <button
              className="mission3-badge-button"
              type="button"
              onClick={() => setPreviewOpen(true)}
            >
              View My Badge
            </button>
            {previewOpen && (
              <div className="mission3-preview" role="region" aria-label="Link preview">
                <p>
                  <span>Link destination</span>
                  <strong>rewards.cyberescape-check.example</strong>
                </p>
                <p>
                  <span>Game website</span>
                  <strong>cyberescape.example</strong>
                </p>
              </div>
            )}
            <button
              className="mission3-preview-link"
              type="button"
              onClick={() => setPreviewOpen(true)}
            >
              Preview link
            </button>
          </div>
        </article>

        <section className="mission3-panel" aria-labelledby="mission3-panel-title">
          {step === 1 ? (
            <>
              <h2 id="mission3-panel-title">Which details should make you pause?</h2>
              <div className="mission3-options" role="group" aria-label="Warning signs">
                {clues.map((clue) => {
                  const chosen = selected.includes(clue.id)
                  const intended = intendedClues.includes(clue.id)
                  return (
                    <label
                      key={clue.id}
                      className={`mission3-option ${chosen ? 'chosen' : ''} ${inspectChecked && chosen && intended ? 'right' : ''} ${inspectChecked && chosen && !intended ? 'wrong' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={chosen}
                        disabled={inspectChecked}
                        onChange={() => toggleClue(clue.id)}
                      />
                      <span>{clue.label}</span>
                    </label>
                  )
                })}
              </div>
              {inspectChecked && !inspectResult.ok && (
                <aside className="mission3-feedback retry" role="status">
                  <strong>{inspectResult.title}</strong>
                  <span>{inspectResult.detail}</span>
                </aside>
              )}
            </>
          ) : (
            <>
              <h2 id="mission3-panel-title">What would you do next?</h2>
              {inspectResult.ok && !complete && (
                <p className="mission3-step-note">{inspectResult.detail}</p>
              )}
              <div className="mission3-options" role="radiogroup" aria-label="Next action">
                {nextChoices.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={choice === item.id}
                    disabled={complete || submitting}
                    className={`mission3-choice ${choice === item.id ? 'chosen' : ''} ${actionChecked && item.id === 'profile' ? 'right' : ''} ${actionChecked && choice === item.id && item.id !== 'profile' ? 'wrong' : ''}`}
                    onClick={() => {
                      if (!complete) {
                        setChoice(item.id)
                        setActionChecked(false)
                      }
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {actionChecked && (
                <aside className={`mission3-feedback ${nextResult.ok ? 'success' : 'retry'}`} role="status">
                  <strong>{nextResult.title}</strong>
                  <span>{nextResult.detail}</span>
                </aside>
              )}
            </>
          )}

          <div className="mission3-check-wrap">
            {complete ? (
              <button className="mission3-check" type="button" onClick={onBack}>
                Mission Complete · {missionScore} points · Back to Mission Map
              </button>
            ) : step === 1 ? (
              inspectChecked && !inspectResult.ok ? (
                <button className="mission3-check" type="button" onClick={retryInspect}>
                  Try again
                </button>
              ) : (
                <button
                  className="mission3-check"
                  type="button"
                  disabled={!selected.length || submitting}
                  onClick={checkInspect}
                >
                  {submitting ? 'Checking…' : connectionError ? 'Retry Connection' : 'Check'}
                </button>
              )
            ) : actionChecked && !nextResult.ok ? (
              <button className="mission3-check" type="button" onClick={retryAction}>
                Try again
              </button>
            ) : (
              <button
                className="mission3-check"
                type="button"
                disabled={!choice || submitting}
                onClick={checkAction}
              >
                {submitting ? 'Checking…' : 'Check'}
              </button>
            )}
          </div>
          {apiError && <aside className="mission3-feedback retry" role="alert">{apiError}</aside>}
        </section>
      </div>
    </main>
  )
}
