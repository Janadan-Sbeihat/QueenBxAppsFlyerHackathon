import { useEffect, useRef, useState } from 'react'
import MissionHeader from './MissionHeader.jsx'
import safiAvatar from './assets/mission-map/safi-mission-map.png'
import { requestErrorMessage } from './missionProgress.js'
import { scoreForFailedAttempts } from './missionRules.js'
import SafiCoach from './safi/SafiCoach.jsx'
import SafiChatButton from './safi/SafiChatButton.jsx'
import { useSafiCoach } from './safi/useSafiCoach.js'
import './MissionScreens.css'
import './Mission1.css'

const details = [
  { id: 'name', text: 'Alex Rivera', unsafe: true, reason: 'A full name can help strangers find other information about Alex.' },
  { id: 'school', text: 'Riverbend Middle School', unsafe: true, reason: 'A school name can help someone work out where Alex studies.' },
  { id: 'address', text: '42 Maple Lane, Apartment 3', unsafe: true, reason: 'A home address tells people exactly where Alex lives.' },
  { id: 'routine', text: 'I walk home alone every day at 3:15!', unsafe: true, reason: 'A daily routine tells strangers when and where Alex may be alone.' },
  { id: 'hobby', text: 'drawing dragons and space robots', unsafe: false, reason: 'A general hobby is usually okay to share when it does not reveal where Alex is or when Alex will be there.' },
  { id: 'photo', text: 'my blue school uniform and the library sign behind me', unsafe: true, reason: 'Uniforms, signs, and familiar places can reveal Alex’s school or location.' },
  { id: 'snack', text: 'strawberry ice cream is my favorite snack', unsafe: false, reason: 'A favorite snack does not tell people where Alex lives, studies, or will be.' },
]

function FootprintIcon() {
  return <svg className="mission-symbol" viewBox="0 0 64 64" aria-hidden="true"><path d="M25 27c-8 1-14 12-12 21 2 8 11 8 17 4 4-3 8-4 13-3 7 2 13-3 10-10-3-8-14-13-21-11" fill="currentColor"/><ellipse cx="13" cy="17" rx="5" ry="7" transform="rotate(-25 13 17)" fill="currentColor"/><ellipse cx="25" cy="11" rx="5" ry="7" transform="rotate(-8 25 11)" fill="currentColor"/><ellipse cx="38" cy="12" rx="5" ry="7" transform="rotate(12 38 12)" fill="currentColor"/><ellipse cx="49" cy="20" rx="5" ry="7" transform="rotate(28 49 20)" fill="currentColor"/></svg>
}

function DetailChoice({ detail, selected, checked, onToggle }) {
  const correct = selected === detail.unsafe
  return <button
    type="button"
    className={`detail-choice ${selected ? 'selected' : ''} ${checked ? correct ? 'right' : 'wrong' : ''}`}
    aria-pressed={selected}
    onClick={() => onToggle(detail.id)}
  >{detail.text}</button>
}

function CompletionDialog({ dialogRef, score, onContinue }) {
  const stars = score >= 100 ? 3 : score >= 85 ? 2 : 1
  return <dialog
    ref={dialogRef}
    className="welcome-info-dialog mission-completion-dialog"
    aria-labelledby="mission-complete-title"
    onCancel={(event) => event.preventDefault()}
  >
    <SafiChatButton><img className="mission-completion-safi" src={safiAvatar} alt="Safi, your robot guide" /></SafiChatButton>
    <h2 id="mission-complete-title">MISSION COMPLETED!</h2>
    <p className="mission-completion-score">{score} points <span aria-label={`${stars} stars earned`}>{'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</span></p>
    <p>Names, school and home details, routines, and clues in photos can help strangers learn who you are or where to find you. Once shared, a post can leave a digital footprint that is hard to take back.</p>
    <p className="mission-completion-safi-message">Safi: Excellent detective work! You checked what every clue could reveal.</p>
    <button className="game-button mission-completion-continue" type="button" onClick={onContinue} autoFocus>CONTINUE</button>
  </dialog>
}

export default function Mission1({ onBack, onSuccess, onAttempt, completedMissionIds = [], missionScores = {}, playerId = null, sessionToken = null }) {
  const [selected, setSelected] = useState([])
  const [attempt, setAttempt] = useState(0)
  const [checked, setChecked] = useState(false)
  const [completed, setCompleted] = useState(false)
  const [score, setScore] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState('')
  const [connectionError, setConnectionError] = useState(false)
  const dialogRef = useRef(null)
  const safi = useSafiCoach({ playerId, sessionToken, missionId: 1, challengeId: 'identity' })
  const correctCount = details.filter((detail) => selected.includes(detail.id) === detail.unsafe).length
  const missed = details.filter((detail) => detail.unsafe && !selected.includes(detail.id))
  const overselected = details.filter((detail) => !detail.unsafe && selected.includes(detail.id))

  useEffect(() => {
    const dialog = dialogRef.current
    if (completed && dialog && !dialog.open) dialog.showModal()
  }, [completed])

  function toggle(id) {
    if (checked) return
    safi.clear()
    setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  }

  async function checkChoices() {
    if (submitting) return
    setSubmitting(true)
    setApiError('')
    setConnectionError(false)
    let serverResult = null
    try {
      serverResult = await onAttempt?.('identity', selected)
    } catch (error) {
      setApiError(requestErrorMessage(error, 'Could not save your answer. Please try again.'))
      setConnectionError(error.kind === 'connection')
      setSubmitting(false)
      return
    }
    const allCorrect = serverResult ? serverResult.correct : correctCount === details.length
    setChecked(true)
    if (allCorrect && !completed) {
      const awardedScore = completedMissionIds.includes(1) ? (missionScores[1] ?? 0) : (serverResult?.mission_score ?? scoreForFailedAttempts(attempt))
      setScore(awardedScore)
      setCompleted(true)
      onSuccess?.({ mission_score: awardedScore })
    } else if (!allCorrect) {
      setAttempt((current) => current + 1)
      safi.ask('incorrect_choice')
    }
    setSubmitting(false)
  }

  function continueToMap() {
    if (dialogRef.current?.open) dialogRef.current.close()
    onBack?.()
  }

  return <main className="mission-screen">
    <section className="mission-screen-content" aria-labelledby="mission1-title">
      <MissionHeader
        missionId={1}
        completedMissionIds={completedMissionIds}
        onBack={onBack}
        icon={<FootprintIcon />}
        title="Identity Station"
        titleId="mission1-title"
        description={<>Your digital identity is your responsibility!<br />Alex just joined the digital world. Can you spot what should stay private?</>}
      />
      {/* Safi stands to the left of Alex's post; on narrow screens he moves above it. */}
      <div className="mission1-layout">
        <aside className="mission1-safi">
          <SafiCoach
            playerId={playerId}
            sessionToken={sessionToken}
            missionId={1}
            challengeId="identity"
            scene="identity-station"
            coach={safi}
            layout="column"
          />
        </aside>
        <article className="social-post" aria-label="Alex Rivera's public social media post">
          <header className="post-heading">
            <div className="alex-avatar" aria-hidden="true">A</div>
            <div className="alex-meta"><strong>Alex’s post</strong><span>Public · 2 hours ago</span></div>
            <span className="post-menu" aria-hidden="true">•••</span>
          </header>
          <p className="post-copy">
            Hi everyone! I’m <DetailChoice detail={details[0]} selected={selected.includes('name')} checked={checked} onToggle={toggle} /> and I go to <DetailChoice detail={details[1]} selected={selected.includes('school')} checked={checked} onToggle={toggle} />.<br />
            I live at <DetailChoice detail={details[2]} selected={selected.includes('address')} checked={checked} onToggle={toggle} />.<br />
            <DetailChoice detail={details[3]} selected={selected.includes('routine')} checked={checked} onToggle={toggle} /><br />
            I love <DetailChoice detail={details[4]} selected={selected.includes('hobby')} checked={checked} onToggle={toggle} />.<br />
            Here’s a photo of <DetailChoice detail={details[5]} selected={selected.includes('photo')} checked={checked} onToggle={toggle} />.<br />
            Also, <DetailChoice detail={details[6]} selected={selected.includes('snack')} checked={checked} onToggle={toggle} />!
          </p>
        </article>
      </div>
      <p className="mission-challenge-prompt">Select every detail that could help a stranger learn Alex’s identity, location, or routine. A general hobby or favorite snack may be okay to share.</p>
      <div className="mission-actions">
        {!checked
          ? <button className="mission-next" type="button" disabled={!selected.length || submitting} onClick={checkChoices}>{submitting ? 'Checking…' : connectionError ? 'Retry Connection' : 'Check My Answers'}</button>
          : <button className="mission-next" type="button" onClick={() => { safi.clear(); setChecked(false) }}>Try Again</button>}
      </div>
      {apiError && <aside className="mission-feedback" role="alert">{apiError}</aside>}
      {checked && !completed && <aside className="mission-feedback" role="status">
        <strong>{correctCount} of {details.length} details classified correctly. Keep investigating.</strong>
        <span>{selected.map((id) => details.find((detail) => detail.id === id).reason).join(' ')}</span>
        <span><b>{attempt <= 1 ? 'Hint 1:' : 'Hint 2:'}</b> {attempt <= 1
          ? 'Imagine what a stranger could learn about Alex’s real life from a public post. Look at the photo clue too.'
          : 'Think about details that reveal a full identity, a place, a home, or a predictable time and route. A broad hobby or favorite snack does not reveal those things by itself.'}</span>
        {attempt >= 3 && <span><b>What to remember:</b> Names, school and home details, routines, and identifiable places in photos are safer kept private.</span>}
        {(missed.length > 0 || overselected.length > 0) && <span>Review the highlighted choices, then try again. Safi knows you can do it!</span>}
      </aside>}
    </section>
    <CompletionDialog dialogRef={dialogRef} score={score} onContinue={continueToMap} />
  </main>
}
