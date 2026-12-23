import { useEffect, useRef, useState } from 'react'
import MissionHeader from './MissionHeader.jsx'
import MissionCompleteDialog, { starsForMissionScore } from './MissionCompleteDialog.jsx'
import { requestErrorMessage } from './missionProgress.js'
import { scoreForFailedAttempts } from './missionRules.js'
import SafiCoach from './safi/SafiCoach.jsx'
import { useSafiCoach } from './safi/useSafiCoach.js'
import './MissionScreens.css'
import './Mission5.css'

const simulatedFields = [
  { label: 'Cardholder name', placeholder: 'SIMULATION ONLY' },
  { label: 'Card number', placeholder: '0000 0000 0000 0000' },
  { label: 'Expiry date', placeholder: 'MM / YY' },
  { label: 'Security code', placeholder: '000' },
]

function Mission5Icon() {
  return <span className="mission5-shield" aria-hidden="true">★</span>
}

function StarIcon() {
  return <svg className="mission5-trophy" viewBox="0 0 64 64" aria-hidden="true">
    <path d="m32 5 7.2 15 16.3 2.2-11.8 11.4 2.9 16.2L32 42.1l-14.6 7.7 2.9-16.2L8.5 22.2 24.8 20Z" fill="#ffd85b" stroke="#fff3ad" strokeWidth="3" strokeLinejoin="round" />
    <path d="M20 53h24M25 58h14" stroke="#fff3ad" strokeWidth="4" strokeLinecap="round" />
  </svg>
}

function MissionModal({ dialogRef, points, warning, coach, onContinue }) {
  return <dialog ref={dialogRef} className="welcome-info-dialog mission5-modal" aria-labelledby={warning ? 'mission5-warning-title' : 'mission5-progress-title'} onCancel={(event) => event.preventDefault()}>
    {warning ? <>
      <h2 id="mission5-warning-title">What should you do?</h2>
      <p className="mission5-warning-copy">Be careful! Legitimate rewards never ask for your full credit card details.</p>
      {coach}
      <div className="mission5-modal-actions">
        <button className="game-button" type="button" onClick={onContinue}>Continue</button>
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

export default function Mission5({ onBack, onSuccess, onAttempt, completedMissionIds = [], missionScores = {}, totalScore = 0, testMode = false, playerId = null, sessionToken = null }) {
  const [step, setStep] = useState(0)
  const [decision, setDecision] = useState('')
  const challengeId = step === 3 ? 'decision' : 'reward'
  const safi = useSafiCoach({ playerId, sessionToken, missionId: 5, challengeId })
  const [pendingDecision, setPendingDecision] = useState(null)
  const [completed, setCompleted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState('')
  const [connectionError, setConnectionError] = useState(false)
  const [failedAttempts, setFailedAttempts] = useState(0)
  const [earnedScore, setEarnedScore] = useState(0)
  const dialogRef = useRef(null)
  const completeDialogRef = useRef(null)
  const points = totalScore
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

  function continueAfterComplete() {
    if (completeDialogRef.current?.open) completeDialogRef.current.close()
    onBack?.()
  }

  function showWarning() {
    if (step === 1) {
      setStep(2)
      safi.ask('form_focused')
    }
  }

  async function makeDecision(safe) {
    if (completed || submitting) return
    setSubmitting(true)
    setApiError('')
    setConnectionError(false)
    setPendingDecision(safe)
    let serverResult = null
    try {
      serverResult = await onAttempt?.('decision', safe ? 'stop_report' : 'share_personal_info')
    } catch (error) {
      setApiError(requestErrorMessage(error, 'Could not save your decision. Please try again.'))
      setConnectionError(error.kind === 'connection')
      setSubmitting(false)
      return
    }
    const accepted = serverResult ? serverResult.correct : safe
    if (!accepted) setFailedAttempts((count) => count + 1)
    if (safe && !accepted) {
      setApiError('Your choice could not be verified. Please try again.')
      setPendingDecision(null)
      setSubmitting(false)
      return
    }
    setPendingDecision(null)
    setDecision(safe ? 'safe' : 'unsafe')
    if (safe && accepted) {
      safi.clear()
      setCompleted(true)
      const missionScore = completedMissionIds.includes(5)
        ? (missionScores[5] ?? 0)
        : (serverResult?.mission_score ?? scoreForFailedAttempts(failedAttempts))
      setEarnedScore(missionScore)
      onSuccess?.({ ...(serverResult ?? {}), mission_score: missionScore })
    } else if (!safe) {
      safi.ask('unsafe_choice')
    }
    setSubmitting(false)
  }

  return <main className="mission-screen mission5-screen">
    <div className="mission5-content">
      {testMode && <p className="mission5-test-banner" role="status">DEVELOPMENT TEST MODE · Mock score: 400 points · Progress is not saved</p>}
      <MissionHeader
        missionId={5}
        completedMissionIds={completedMissionIds}
        onBack={onBack}
        icon={<Mission5Icon />}
        title="Mission 5: Reward Trap"
        titleId="mission5-title"
        description="One final message will test your online safety skills."
      />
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
        <SafiCoach playerId={playerId} sessionToken={sessionToken} missionId={5} challengeId="decision" scene="reward-trap" coach={safi} />
        <div className="mission5-decision-card">
          <span className="mission5-label">FINAL DECISION</span>
          <h2 id="mission5-decision-title">What is the safest thing to do?</h2>
          <p>The offer asks for full card details to claim a prize. Choose how to respond.</p>
          <div className="mission5-choices">
            <button type="button" className={decision === 'safe' ? 'chosen safe' : ''} disabled={completed || submitting} onClick={() => makeDecision(true)}>Stop and report the suspicious message</button>
            <button type="button" className={decision === 'unsafe' ? 'chosen unsafe' : ''} disabled={completed || submitting} onClick={() => makeDecision(false)}>Continue and share personal information</button>
          </div>
          {decision === 'unsafe' && <aside className="mission-feedback mission5-choice-feedback" role="status"><strong>That would put private information at risk.</strong><span>Real rewards should not need full card details. Stop and report the message instead, and ask a trusted adult for help.</span></aside>}
          {decision === 'safe' && <aside className="mission-feedback mission5-choice-feedback safe-feedback" role="status"><strong>Good choice! You stopped the scam.</strong><span>Legitimate rewards don’t ask for full card information in a surprise message. Report it and check with a trusted adult.</span></aside>}
          {apiError && <aside className="mission-feedback mission5-choice-feedback" role="alert">{apiError}</aside>}
          {connectionError && <button className="mission-next mission5-finish" type="button" disabled={submitting} onClick={() => makeDecision(pendingDecision)}>{submitting ? 'Retrying…' : 'Retry Connection'}</button>}
          {submitting && <p className="mission5-simulation-note" role="status">Saving your decision…</p>}
          {completed && <button className="mission-next mission5-finish" type="button" onClick={continueAfterComplete}>Continue to Mission Map</button>}
        </div>
      </section>}
    </div>
    <MissionModal dialogRef={dialogRef} points={points} warning={step === 2} onContinue={continueFromDialog} coach={step === 2 ? <SafiCoach playerId={playerId} sessionToken={sessionToken} missionId={5} challengeId="reward" scene="reward-trap" coach={safi} /> : null} />
    <MissionCompleteDialog
      dialogRef={completeDialogRef}
      open={completed}
      missionName="Be a Cyber Hero!"
      score={earnedScore}
      stars={starsForMissionScore(5, earnedScore)}
      onContinue={continueAfterComplete}
    />
  </main>
}
