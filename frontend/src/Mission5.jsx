import { useEffect, useRef, useState } from 'react'
import BackButton from './BackButton.jsx'
import safiAvatar from './assets/mission-map/safi-mission-map.png'
import './MissionScreens.css'
import './Mission5.css'

const missionIds = [1, 2, 3, 4, 5]
const simulatedFields = [
  { label: 'Cardholder name', placeholder: 'SIMULATION ONLY' },
  { label: 'Card number', placeholder: '0000 0000 0000 0000' },
  { label: 'Expiry date', placeholder: 'MM / YY' },
  { label: 'Security code', placeholder: '000' },
]

function ProgressHeader({ completedMissionIds }) {
  const completed = new Set(completedMissionIds)
  return <header className="mission-screen-heading mission5-header">
    <div className="mission-progress mission5-progress" aria-label="Mission 5 of 5">
      {missionIds.map((id) => <i key={id} className={id === 5 ? 'current' : completed.has(id) ? 'done' : ''} />)}
    </div>
    <div className="mission-title-row"><span className="mission5-shield" aria-hidden="true">★</span><h1>Mission 5: Reward Trap</h1></div>
    <p>One final message will test your online safety skills.</p>
  </header>
}

function StarIcon() {
  return <svg className="mission5-trophy" viewBox="0 0 64 64" aria-hidden="true">
    <path d="m32 5 7.2 15 16.3 2.2-11.8 11.4 2.9 16.2L32 42.1l-14.6 7.7 2.9-16.2L8.5 22.2 24.8 20Z" fill="#ffd85b" stroke="#fff3ad" strokeWidth="3" strokeLinejoin="round" />
    <path d="M20 53h24M25 58h14" stroke="#fff3ad" strokeWidth="4" strokeLinecap="round" />
  </svg>
}

function MissionModal({ dialogRef, points, warning, hint, onShowHint, onContinue }) {
  return <dialog ref={dialogRef} className="welcome-info-dialog mission5-modal" aria-labelledby={warning ? 'mission5-warning-title' : 'mission5-progress-title'} onCancel={(event) => event.preventDefault()}>
    {warning ? <>
      <h2 id="mission5-warning-title">What should you do?</h2>
      <p className="mission5-warning-copy">Be careful! Legitimate rewards never ask for your full credit card details.</p>
      {hint && <p className="mission5-safi-hint"><img src={safiAvatar} alt="" />Safi: Stop before sharing. Check the offer with a trusted adult and report the suspicious message.</p>}
      <div className="mission5-modal-actions">
        {!hint && <button className="mission5-hint-button" type="button" onClick={onShowHint}>Safi Hint</button>}
        <button className="game-button" type="button" onClick={onContinue}>{hint ? 'I Understand' : 'Continue'}</button>
      </div>
    </> : <>
      <StarIcon />
      <h2 id="mission5-progress-title">Your Progress So Far!</h2>
      <p className="mission5-points">{points} points</p>
      <p>You’ve made it through the earlier missions. Keep your guard up for one last online safety challenge.</p>
      <button className="game-button" type="button" onClick={onContinue} autoFocus>Continue</button>
    </>}
  </dialog>
}

function FakeRewardForm({ onFieldFocus }) {
  return <form className="mission5-reward-form" aria-label="Simulated reward card form" onSubmit={(event) => event.preventDefault()}>
    <div className="mission5-form-heading"><span aria-hidden="true">✦</span><div><strong>Gift delivery details</strong><small>SIMULATION ONLY · DO NOT ENTER REAL DETAILS</small></div></div>
    <p>Enter your card details to claim this reward:</p>
    <div className="mission5-fields">
      {simulatedFields.map(({ label, placeholder }) => <label key={label}>{label}<input type="text" value="" placeholder={placeholder} readOnly autoComplete="off" inputMode="none" aria-label={`${label}, simulated field only`} onFocus={onFieldFocus} onClick={onFieldFocus} onKeyDown={onFieldFocus} /></label>)}
    </div>
    <button className="mission-next mission5-claim" type="button" onClick={onFieldFocus}>Claim My Gift</button>
    <p className="mission5-simulation-note">Practice only. These fields do not accept or save information.</p>
  </form>
}

export default function Mission5({ onBack, onSuccess, completedMissionIds = [], testMode = false }) {
  const [step, setStep] = useState(0)
  const [hint, setHint] = useState(false)
  const [decision, setDecision] = useState('')
  const [completed, setCompleted] = useState(false)
  const dialogRef = useRef(null)
  const priorMissions = completedMissionIds.filter((id) => id >= 1 && id <= 4)
  const points = priorMissions.length * 100
  const dialogOpen = step === 0 || step === 2

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (dialogOpen && !dialog.open) dialog.showModal()
    if (!dialogOpen && dialog.open) dialog.close()
  }, [dialogOpen])

  function continueFromDialog() {
    if (dialogRef.current?.open) dialogRef.current.close()
    setStep((current) => current === 0 ? 1 : 3)
  }

  function showWarning() {
    if (step === 1) {
      setHint(false)
      setStep(2)
    }
  }

  function makeDecision(safe) {
    if (completed) return
    setDecision(safe ? 'safe' : 'unsafe')
    if (safe) {
      setCompleted(true)
      onSuccess?.()
    }
  }

  return <main className="mission-screen mission5-screen">
    <BackButton onBack={onBack} />
    <div className="mission5-content">
      {testMode && <p className="mission5-test-banner" role="status">DEVELOPMENT TEST MODE · Mock score: 400 points · Progress is not saved</p>}
      <ProgressHeader completedMissionIds={completedMissionIds} />
      {step === 0 && <p className="mission5-underlay-copy">Your final challenge is ready. Stay alert when an offer asks for private information.</p>}
      {step === 1 && <section className="mission5-stage" aria-labelledby="mission5-reward-title">
        <div className="mission5-reward-card">
          <div className="mission5-congratulations"><span aria-hidden="true">🎉</span><div><h2 id="mission5-reward-title">Congratulations!</h2><p>You collected {points} points!</p></div></div>
          <p className="mission5-convert">Convert your points into a special gift!</p>
          <FakeRewardForm onFieldFocus={showWarning} />
        </div>
        <p className="mission5-prompt">Look closely. What information is this message asking you to share?</p>
      </section>}
      {step === 3 && <section className="mission5-stage" aria-labelledby="mission5-decision-title">
        <div className="mission5-decision-card">
          <span className="mission5-label">FINAL DECISION</span>
          <h2 id="mission5-decision-title">What is the safest thing to do?</h2>
          <p>The offer asks for full card details to claim a prize. Choose how to respond.</p>
          <div className="mission5-choices">
            <button type="button" className={decision === 'safe' ? 'chosen safe' : ''} disabled={completed} onClick={() => makeDecision(true)}>Stop and report the suspicious message</button>
            <button type="button" className={decision === 'unsafe' ? 'chosen unsafe' : ''} disabled={completed} onClick={() => makeDecision(false)}>Continue and share personal information</button>
          </div>
          {decision === 'unsafe' && <aside className="mission-feedback mission5-choice-feedback" role="status"><strong>That would put private information at risk.</strong><span>Real rewards should not need full card details. Stop and report the message instead, and ask a trusted adult for help.</span></aside>}
          {decision === 'safe' && <aside className="mission-feedback mission5-choice-feedback safe-feedback" role="status"><strong>Good choice! You stopped the scam.</strong><span>Legitimate rewards don’t ask for full card information in a surprise message. Report it and check with a trusted adult.</span></aside>}
          {completed && <button className="mission-next mission5-finish" type="button" onClick={onBack}>Continue to Mission Map</button>}
        </div>
      </section>}
    </div>
    <MissionModal dialogRef={dialogRef} points={points} warning={step === 2} hint={hint} onShowHint={() => setHint(true)} onContinue={continueFromDialog} />
  </main>
}
