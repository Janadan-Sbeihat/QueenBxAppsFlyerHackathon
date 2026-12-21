import { useState } from 'react'
import BackButton from './BackButton.jsx'
import './MissionScreens.css'

const passwords = ['Alex123', 'MaxMay14', 'B7!kP9#vL2']

function LockIcon() {
  return <svg className="mission-symbol lock-symbol" viewBox="0 0 64 64" aria-hidden="true"><path d="M17 27v-9a15 15 0 0 1 30 0v9" fill="none" stroke="currentColor" strokeWidth="7"/><rect x="9" y="25" width="46" height="35" rx="8" fill="currentColor"/><circle cx="32" cy="41" r="4" fill="#1253a1"/><path d="m30 44 4 0 2 8h-8z" fill="#1253a1"/></svg>
}

export default function Mission2({ onBack, onResult, onReturnToMap }) {
  const [choice, setChoice] = useState('')
  const [checked, setChecked] = useState(false)
  const correct = choice === passwords[2]

  function checkAnswer() {
    setChecked(true)
    onResult(correct)
  }

  return <main className="mission-screen">
    <BackButton onBack={onBack} />
    <section className="mission-screen-content password-content" aria-labelledby="mission2-title">
      <header className="mission-screen-heading"><div className="mission-progress" aria-label="Mission 2 of 5"><i className="done"/><i className="current"/><i/><i/></div><div className="mission-title-row"><LockIcon/><h1 id="mission2-title">Password Power</h1></div><p>Choose the strongest<br/>password.</p></header>
      <div className="password-options" role="radiogroup" aria-label="Choose the strongest password">
        {passwords.map((password) => <button key={password} type="button" role="radio" aria-checked={choice === password} disabled={checked} className={`password-option ${choice === password ? 'chosen' : ''} ${checked && password === passwords[2] ? 'correct' : ''} ${checked && choice === password && password !== passwords[2] ? 'incorrect' : ''}`} onClick={() => setChoice(password)}><span className="radio-mark">{checked && password === passwords[2] ? '✓' : choice === password ? '•' : ''}</span><span>{password}</span></button>)}
      </div>
      {checked && <aside className={`mission-feedback password-feedback ${correct ? 'success' : 'retry'}`} role="status"><strong>{correct ? 'Excellent choice!' : 'Try again.'}</strong><span>{correct ? 'This password is long and mixes letters, numbers, and symbols. It avoids personal details.' : 'Names and dates can be guessed. Look for a longer mix of letters, numbers, and symbols.'}</span></aside>}
      <div className="mission-actions">{!checked ? <button className="mission-next" type="button" disabled={!choice} onClick={checkAnswer}>Check answer</button> : <button className="mission-next" type="button" onClick={correct ? (onReturnToMap ?? onBack) : () => setChecked(false)}>{correct ? 'Return to Map' : 'Next'}</button>}</div>
    </section>
  </main>
}
