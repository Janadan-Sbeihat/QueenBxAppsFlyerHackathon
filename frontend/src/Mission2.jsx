import { useState } from 'react'
import MissionHeader from './MissionHeader.jsx'
import passwordIcon from './assets/mission-map/password.svg'
import safiAvatar from './assets/mission-map/safi-mission-map.png'
import { requestErrorMessage } from './missionProgress.js'
import { scoreForFailedAttempts } from './missionRules.js'
import { evaluatePassword } from './passwordEvaluation.js'
import SafiCoach from './safi/SafiCoach.jsx'
import SafiChatButton from './safi/SafiChatButton.jsx'
import { buildPasswordSignals } from './safi/coachEvent.js'
import { useSafiCoach } from './safi/useSafiCoach.js'
import './MissionScreens.css'
import './Mission2.css'

const cases = [
  { password: 'alex123', category: 'risky', clues: ['7 characters', 'First name plus a short number pattern'] },
  { password: '12345678', category: 'weak', clues: ['8 characters', 'Digits count in order'] },
  { password: 'password2026', category: 'weak', clues: ['12 characters', 'A common word followed by a year'] },
  { password: 'MyDog2020', category: 'risky', clues: ['9 characters', 'Pet clue followed by a year'] },
  { password: 'Blue!River#Moon47', category: 'stronger', clues: ['17 characters', 'Unrelated words, numbers, and symbols'] },
  { password: 'Sun-Coffee-Planet-82', category: 'stronger', clues: ['20 characters', 'Long phrase made from unrelated words'] },
]
const categories = [{ id: 'weak', label: 'Weak' }, { id: 'risky', label: 'Personal clue' }, { id: 'stronger', label: 'Stronger' }]
const tiles = ['River', 'Planet', 'Tiger', 'Purple', 'Cloud', 'Rocket', '47', '82', '!', '#']
const personalInfo = ['alex', 'rivera', 'birthday', 'school', 'max', 'dog', 'may14']
const stages = ['DETECTIVE', 'BUILD', 'SECURE']
const challengeNames = ['Detective', 'Build', 'Secure']
const actions = [
  { id: 'change', safe: true, title: 'Change the compromised password', reason: 'Use a new password that is unique to this account.' },
  { id: 'two-factor', safe: true, title: 'Enable two-factor authentication', reason: 'A second sign-in check can help block someone who knows the password.' },
  { id: 'sessions', safe: true, title: 'Review active sessions', reason: 'Check whether the account is open on a device Alex does not recognize.' },
  { id: 'logout', safe: true, title: 'Log out unknown devices', reason: 'This can end access for someone who is already signed in.' },
  { id: 'recovery', safe: true, title: 'Secure recovery options', reason: 'Private, current recovery details help Alex regain control safely.' },
  { id: 'ignore', safe: false, title: 'Ignore suspicious notifications', reason: 'Ignoring an alert can leave an intruder with more time in the account.' },
  { id: 'share', safe: false, title: 'Share the password with a friend', reason: 'Passwords are private. Friends can make mistakes or pass them along.' },
]

function challengeLabel(stage) {
  if (stage >= stages.length) return ''
  return `Challenge ${stage + 1} of ${stages.length} · ${challengeNames[stage]}`
}

function Header({ stage, title, titleId, completedMissionIds, onBack, children }) {
  return (
    <MissionHeader
      missionId={2}
      completedMissionIds={completedMissionIds}
      onBack={onBack}
      icon={<img className="mission-header-icon" src={passwordIcon} alt="" />}
      title={title}
      titleId={titleId}
      description={children}
      challengeLabel={challengeLabel(stage)}
    />
  )
}

function EvidenceCard({ item, choice, inspected, submitted, attempt, onInspect, onChoose }) {
  const correct = choice === item.category
  return <article className={`evidence-card ${submitted ? correct ? 'correct' : 'review' : ''}`}>
    <header><span>EVIDENCE</span><code>{item.password}</code></header>
    <button className="evidence-inspect" type="button" aria-expanded={inspected} onClick={onInspect}>{inspected ? 'Hide clues' : 'Inspect clues'}</button>
    {inspected && <ul>{item.clues.map((clue) => <li key={clue}>{clue}</li>)}</ul>}
    <div className="evidence-categories" aria-label={`Classify ${item.password}`}>{categories.map(({ id, label }) => <button key={id} type="button" disabled={submitted} aria-pressed={choice === id} onClick={() => onChoose(item.password, id)}>{label}</button>)}</div>
    {submitted && correct && <p className="evidence-explanation">{item.category === 'stronger' ? 'Longer, unrelated words are harder to predict, but every account still needs its own password.' : item.category === 'risky' ? 'Personal details can be guessed by people who know you or see your posts.' : 'Short, common patterns are among the first guesses attackers try.'}</p>}
    {submitted && !correct && attempt >= 3 && <p className="evidence-explanation">Clues: {item.clues.join('; ')}.</p>}
  </article>
}

function Detective({ onContinue, onPoints, onDecisions, onHint, onAttempt, playerId, sessionToken, completedMissionIds, onBack }) {
  const safi = useSafiCoach({ playerId, sessionToken, missionId: 2, challengeId: 'detective' })
  const [choices, setChoices] = useState({})
  const [inspected, setInspected] = useState([])
  const [attempt, setAttempt] = useState(0)
  const [submitted, setSubmitted] = useState(false)
  const [serverCorrect, setServerCorrect] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState('')
  const [connectionError, setConnectionError] = useState(false)
  const correct = cases.every((item) => choices[item.password] === item.category)
  const correctCount = cases.filter((item) => choices[item.password] === item.category).length

  async function submit() {
    if (submitting) return
    const nextAttempt = attempt + 1
    setSubmitting(true)
    setApiError('')
    setConnectionError(false)
    let serverResult = null
    try {
      serverResult = await onAttempt?.('detective', choices)
    } catch (error) {
      setApiError(requestErrorMessage(error, 'Could not save your answer. Please try again.'))
      setConnectionError(error.kind === 'connection')
      setSubmitting(false)
      return
    }
    const accepted = serverResult ? serverResult.correct : correct
    setAttempt(nextAttempt)
    setSubmitted(true)
    setServerCorrect(accepted)
    if (accepted) { onPoints(serverResult?.stage_score ?? scoreForFailedAttempts(attempt)); onDecisions(cases.length) }
    else {
      onHint()
      safi.ask('incorrect_submit')
    }
    setSubmitting(false)
  }
  const accepted = submitted ? (serverCorrect ?? correct) : correct

  return <section className="mission-screen-content vault-content" aria-labelledby="detective-title">
    <Header stage={0} title="Password Detective" titleId="detective-title" completedMissionIds={completedMissionIds} onBack={onBack}>Inspect each piece of fictional evidence. Classify it as weak, risky because of personal clues, or stronger. Never enter a real password.</Header>
    <SafiCoach playerId={playerId} sessionToken={sessionToken} missionId={2} challengeId="detective" scene="password-detective" coach={safi} />
    <div className="evidence-grid">{cases.map((item) => <EvidenceCard key={item.password} item={item} choice={choices[item.password]} inspected={inspected.includes(item.password)} submitted={submitted} attempt={attempt} onInspect={() => setInspected((current) => current.includes(item.password) ? current.filter((value) => value !== item.password) : [...current, item.password])} onChoose={(password, category) => { if (!submitted) { safi.clear(); setChoices((current) => ({ ...current, [password]: category })) } }} />)}</div>
    {submitted && !accepted && <aside className="mission-feedback vault-feedback" role="status"><strong>{correctCount} of {cases.length} evidence cards classified correctly.</strong></aside>}
    {submitted && accepted && <aside className="mission-feedback vault-feedback" role="status"><strong>Case solved!</strong><span>Length helps, but passwords should also be unique and hard to connect to someone’s personal life.</span></aside>}
    {apiError && <aside className="mission-feedback vault-feedback" role="alert">{apiError}</aside>}
    <div className="mission-actions">{!submitted ? <button className="mission-next" type="button" disabled={submitting || cases.some((item) => !choices[item.password])} onClick={submit}>{submitting ? 'Checking…' : connectionError ? 'Retry Connection' : 'Submit Evidence'}</button> : accepted ? <button className="mission-next" type="button" onClick={onContinue}>Build a Password</button> : <button className="mission-next" type="button" onClick={() => { setSubmitted(false); setServerCorrect(null) }}>Review and Try Again</button>}</div>
  </section>
}

function StrengthMeter({ evaluation }) {
  return <div className={`vault-strength ${evaluation.level}`} aria-live="polite"><div><span>Password strength</span><strong>{evaluation.label}</strong></div><div className="vault-strength-track"><i style={{ width: `${evaluation.percent}%` }} /></div></div>
}

function PasswordArchitect({ onContinue, onPoints, onDecisions, onHint, onAttempt, playerId, sessionToken, completedMissionIds, onBack }) {
  const safi = useSafiCoach({ playerId, sessionToken, missionId: 2, challengeId: 'build' })
  const [selected, setSelected] = useState([])
  const [attempt, setAttempt] = useState(0)
  const [submitted, setSubmitted] = useState(false)
  const [serverCorrect, setServerCorrect] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState('')
  const [connectionError, setConnectionError] = useState(false)
  const evaluation = evaluatePassword(selected, personalInfo)

  async function submit() {
    if (submitting) return
    const nextAttempt = attempt + 1
    setSubmitting(true)
    setApiError('')
    setConnectionError(false)
    let serverResult = null
    try {
      serverResult = await onAttempt?.('build', selected)
    } catch (error) {
      setApiError(requestErrorMessage(error, 'Could not save your answer. Please try again.'))
      setConnectionError(error.kind === 'connection')
      setSubmitting(false)
      return
    }
    const accepted = serverResult ? serverResult.correct : evaluation.secure
    setAttempt(nextAttempt)
    setSubmitted(true)
    setServerCorrect(accepted)
    if (accepted) { onPoints(serverResult?.stage_score ?? scoreForFailedAttempts(attempt)); onDecisions(1) }
    else {
      onHint()
      safi.ask('incorrect_submit', buildPasswordSignals(evaluation))
    }
    setSubmitting(false)
  }
  const accepted = submitted ? (serverCorrect ?? evaluation.secure) : evaluation.secure

  return <section className="mission-screen-content vault-content" aria-labelledby="architect-title">
    <Header stage={1} title="Password Architect" titleId="architect-title" completedMissionIds={completedMissionIds} onBack={onBack}>Build a unique passphrase for Alex’s fictional art account. Click tiles to add them. Click a tile in your workspace to remove it.</Header>
    <SafiCoach playerId={playerId} sessionToken={sessionToken} missionId={2} challengeId="build" scene="password-architect" coach={safi} onAsk={(coach) => coach.ask('hint_requested', buildPasswordSignals(evaluation))} />
    <div className="architect-layout">
      <div className="architect-workspace">
        <strong className="architect-label">YOUR FICTIONAL PASSWORD</strong>
        <div className="architect-password" aria-live="polite"><code>{evaluation.value || 'Choose tiles to begin'}</code></div>
        <StrengthMeter evaluation={evaluation} />
        <div className="architect-quality"><span data-good={evaluation.long}>Length</span><span data-good={evaluation.unpredictable}>Hard to predict</span><span data-good={Boolean(evaluation.value) && !evaluation.repeated}>No repeats</span><span data-good={Boolean(evaluation.value) && !evaluation.common}>No common pattern</span><span data-good={Boolean(evaluation.value) && !evaluation.personal}>No personal clues</span><span data-good={evaluation.varied}>Variety</span></div>
        <div className="architect-selected" aria-label="Selected password tiles">{selected.map((tile, index) => <button key={`${tile}-${index}`} type="button" aria-label={`Remove ${tile}`} disabled={submitted} onClick={() => { safi.clear(); setSelected((current) => current.filter((_, tileIndex) => tileIndex !== index)) }}>{tile} <span aria-hidden="true">×</span></button>)}</div>
        <div className="architect-controls"><button type="button" disabled={submitted || !selected.length} onClick={() => { safi.clear(); setSelected((current) => current.slice(0, -1)) }}>Undo</button><button type="button" disabled={submitted || !selected.length} onClick={() => { safi.clear(); setSelected([]) }}>Clear</button></div>
      </div>
      <div className="architect-tile-area"><h2>Word and symbol tiles</h2><p>Choose unrelated words, then add a number and symbol.</p><div className="architect-tiles">{tiles.map((tile, index) => <button type="button" key={`${tile}-${index}`} disabled={submitted} onClick={() => { safi.clear(); setSelected((current) => [...current, tile]) }}>{tile}</button>)}</div></div>
    </div>
    {submitted && !accepted && <aside className="mission-feedback vault-feedback" role="status"><strong>Adjust your passphrase and try again.</strong><span>{evaluation.feedback}</span></aside>}
    {submitted && accepted && <aside className="mission-feedback vault-feedback" role="status"><strong>Strong design!</strong><span>{evaluation.feedback}</span></aside>}
    {apiError && <aside className="mission-feedback vault-feedback" role="alert">{apiError}</aside>}
    <div className="mission-actions">{!submitted ? <button className="mission-next" type="button" disabled={submitting || !selected.length} onClick={submit}>{submitting ? 'Checking...' : connectionError ? 'Retry Connection' : 'Check Password'}</button> : accepted ? <button className="mission-next" type="button" onClick={onContinue}>Protect the Account</button> : <button className="mission-next" type="button" onClick={() => { setSubmitted(false); setServerCorrect(null) }}>Revise Password</button>}</div>
  </section>
}

function AccountAction({ action, selected, submitted, onToggle }) {
  const correct = action.safe === selected
  return <button type="button" className={`account-action ${selected ? 'chosen' : ''} ${submitted ? correct ? 'classified' : 'review' : ''}`} aria-pressed={selected} disabled={submitted} onClick={onToggle}><span className="account-action-mark" aria-hidden="true">{selected ? '✓' : '+'}</span><span><strong>{action.title}</strong>{submitted && <small>{action.reason}</small>}</span></button>
}

function SecureAccount({ onComplete, onPoints, onDecisions, onHint, onAttempt, playerId, sessionToken, completedMissionIds, onBack }) {
  const safi = useSafiCoach({ playerId, sessionToken, missionId: 2, challengeId: 'secure' })
  const [selected, setSelected] = useState([])
  const [transfer, setTransfer] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [submitted, setSubmitted] = useState(false)
  const [serverCorrect, setServerCorrect] = useState(null)
  const [lastServerResult, setLastServerResult] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState('')
  const [connectionError, setConnectionError] = useState(false)
  const correctCount = actions.filter((action) => selected.includes(action.id) === action.safe).length
  const correct = correctCount === actions.length && transfer === 'logout'

  async function submit() {
    if (submitting) return
    const nextAttempt = attempt + 1
    setSubmitting(true)
    setApiError('')
    setConnectionError(false)
    let serverResult = null
    try {
      serverResult = await onAttempt?.('secure', { selected, transfer })
    } catch (error) {
      setApiError(requestErrorMessage(error, 'Could not save your answer. Please try again.'))
      setConnectionError(error.kind === 'connection')
      setSubmitting(false)
      return
    }
    const accepted = serverResult ? serverResult.correct : correct
    setAttempt(nextAttempt)
    setSubmitted(true)
    setServerCorrect(accepted)
    setLastServerResult(serverResult)
    if (accepted) { onPoints(serverResult?.stage_score ?? scoreForFailedAttempts(attempt)); onDecisions(actions.length + 1) }
    else {
      onHint()
      safi.ask('incorrect_submit')
    }
    setSubmitting(false)
  }
  const accepted = submitted ? (serverCorrect ?? correct) : correct

  return <section className="mission-screen-content vault-content" aria-labelledby="secure-title">
    <Header stage={2} title="Protect Alex’s Account" titleId="secure-title" completedMissionIds={completedMissionIds} onBack={onBack}>A suspicious sign-in appeared. Select every action that helps Alex regain control. Then solve the shared-computer situation.</Header>
    <SafiCoach playerId={playerId} sessionToken={sessionToken} missionId={2} challengeId="secure" scene="secure-account" coach={safi} />
    <div className="account-dashboard">
      <header className="account-dashboard-header"><div className="account-avatar" aria-hidden="true">A</div><div><strong>Alex’s art account</strong><span>Security center · sign-in alert</span></div><span className="account-alert">Review needed</span></header>
      <div className="account-notice"><strong>New sign-in we don’t recognize</strong><span>Device: Windows computer · Location: Unknown · Just now</span></div>
      <p className="account-prompt">What should Alex do to secure the account?</p>
      <div className="account-actions">{actions.map((action) => <AccountAction key={action.id} action={action} selected={selected.includes(action.id)} submitted={submitted} onToggle={() => { safi.clear(); setSelected((current) => current.includes(action.id) ? current.filter((id) => id !== action.id) : [...current, action.id]) }} />)}</div>
      <div className="account-transfer"><h2>Another situation</h2><p>Alex signs in on a library computer to finish a drawing. What should happen before leaving?</p><div>{[['logout', 'Sign out and close the account page'], ['leave', 'Leave the page open'], ['friend', 'Ask a friend to keep it signed in']].map(([id, label]) => <button key={id} type="button" disabled={submitted} aria-pressed={transfer === id} className={transfer === id ? 'chosen' : ''} onClick={() => { safi.clear(); setTransfer(id) }}>{label}</button>)}</div></div>
    </div>
    {submitted && !accepted && <aside className="mission-feedback vault-feedback" role="status"><strong>{correctCount} of {actions.length} account actions classified correctly.</strong>{selected.map((id) => actions.find((action) => action.id === id)).filter(Boolean).map((action) => <span key={action.id}>{action.reason}</span>)}</aside>}
    {submitted && accepted && <aside className="mission-feedback vault-feedback" role="status"><strong>Account secured!</strong>{actions.map((action) => <span key={action.id}>{action.reason}</span>)}<span>On a shared computer, signing out keeps the next person from opening the account.</span></aside>}
    {apiError && <aside className="mission-feedback vault-feedback" role="alert">{apiError}</aside>}
    <div className="mission-actions">{!submitted ? <button className="mission-next" type="button" disabled={submitting || !selected.length || !transfer} onClick={submit}>{submitting ? 'Checking...' : connectionError ? 'Retry Connection' : 'Check Security Plan'}</button> : accepted ? <button className="mission-next" type="button" onClick={() => onComplete(lastServerResult)}>Complete Mission</button> : <button className="mission-next" type="button" onClick={() => { setSubmitted(false); setServerCorrect(null) }}>Review and Try Again</button>}</div>
  </section>
}

function Completion({ score, decisions, hints, onBack, completedMissionIds }) {
  const stars = score >= 270 ? 3 : score >= 195 ? 2 : 1
  return <section className="mission-screen-content vault-content vault-completion" aria-labelledby="vault-complete-title">
    <MissionHeader
      missionId={2}
      completedMissionIds={completedMissionIds}
      onBack={onBack}
      icon={<img className="mission-header-icon" src={passwordIcon} alt="" />}
      title="Password Vault Secured!"
      titleId="vault-complete-title"
    />
    <SafiChatButton><img src={safiAvatar} alt="Safi, your robot guide" /></SafiChatButton>
    <p className="vault-completion-score">{score} points · {'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</p>
    <div className="mission-feedback"><strong>{decisions} correct decisions · {hints} hints used</strong><span>Use long, unique passwords. Avoid predictable patterns and personal information. Turn on two-factor authentication, keep recovery details safe, and never share passwords.</span></div>
    <SafiMessage>You protected Alex’s account with smart choices. Nice work, Cyber Hero!</SafiMessage>
    <div className="mission-actions"><button className="mission-next" type="button" onClick={onBack}>Continue to Mission Map</button></div>
  </section>
}

function SafiMessage({ children }) {
  return <div className="vault-safi"><SafiChatButton bubble={false}><img src={safiAvatar} alt="" /></SafiChatButton><p>{children}</p></div>
}

export default function Mission2({ onBack, onSuccess, onAttempt, completedMissionIds = [], missionScores = {}, playerId = null, sessionToken = null }) {
  const [stage, setStage] = useState(0)
  const [score, setScore] = useState(0)
  const [decisions, setDecisions] = useState(0)
  const [hints, setHints] = useState(0)
  const points = (value) => setScore((current) => current + value)
  const addDecisions = (count) => setDecisions((current) => current + count)
  const addHint = () => setHints((current) => current + 1)
  const advance = () => setStage((current) => current + 1)

  function complete(attemptResult) {
    const finalScore = completedMissionIds.includes(2) ? (missionScores[2] ?? 0) : (attemptResult?.mission_score ?? score)
    setScore(finalScore)
    onSuccess?.({ mission_score: finalScore })
    advance()
  }

  return <main className="mission-screen vault-screen">
    <div className="vault-stage-transition" key={stage}>
      {stage === 0 && <Detective onContinue={advance} onPoints={points} onDecisions={addDecisions} onHint={addHint} onAttempt={onAttempt} playerId={playerId} sessionToken={sessionToken} completedMissionIds={completedMissionIds} onBack={onBack} />}
      {stage === 1 && <PasswordArchitect onContinue={advance} onPoints={points} onDecisions={addDecisions} onHint={addHint} onAttempt={onAttempt} playerId={playerId} sessionToken={sessionToken} completedMissionIds={completedMissionIds} onBack={onBack} />}
      {stage === 2 && <SecureAccount onComplete={complete} onPoints={points} onDecisions={addDecisions} onHint={addHint} onAttempt={onAttempt} playerId={playerId} sessionToken={sessionToken} completedMissionIds={completedMissionIds} onBack={onBack} />}
      {stage === 3 && <Completion score={score} decisions={decisions} hints={hints} onBack={onBack} completedMissionIds={completedMissionIds} />}
    </div>
  </main>
}
