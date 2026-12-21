import { useState } from 'react'
import BackButton from './BackButton.jsx'
import './MissionScreens.css'

const unsafeDetails = ['birthday', 'dog name', 'school soccer game']
const selectableDetails = ['Alex name', ...unsafeDetails]

function FootprintIcon() {
  return <svg className="mission-symbol" viewBox="0 0 64 64" aria-hidden="true"><path d="M25 27c-8 1-14 12-12 21 2 8 11 8 17 4 4-3 8-4 13-3 7 2 13-3 10-10-3-8-14-13-21-11" fill="currentColor"/><ellipse cx="13" cy="17" rx="5" ry="7" transform="rotate(-25 13 17)" fill="currentColor"/><ellipse cx="25" cy="11" rx="5" ry="7" transform="rotate(-8 25 11)" fill="currentColor"/><ellipse cx="38" cy="12" rx="5" ry="7" transform="rotate(12 38 12)" fill="currentColor"/><ellipse cx="49" cy="20" rx="5" ry="7" transform="rotate(28 49 20)" fill="currentColor"/></svg>
}

function BirthdayPhoto() {
  return <div className="birthday-photo" role="img" aria-label="A happy puppy beside a birthday cake"><span className="photo-sun">✦</span><span className="birthday-dog">🐶</span><span className="birthday-cake">🎂</span><span className="photo-confetti">✦ ✧ ✦</span></div>
}

export default function Mission1({ onBack, onSuccess }) {
  const [selected, setSelected] = useState([])
  const [checked, setChecked] = useState(false)
  const toggle = (detail) => {
    if (checked) return
    setSelected((current) => current.includes(detail) ? current.filter((item) => item !== detail) : [...current, detail])
  }
  const isCorrect = (detail) => selected.includes(detail) === unsafeDetails.includes(detail)
  const allCorrect = selectableDetails.every((item) => isCorrect(item))

  function checkChoices() {
    setChecked(true)
    if (allCorrect) onSuccess()
  }

  return <main className="mission-screen">
    <BackButton onBack={onBack} />
    <section className="mission-screen-content" aria-labelledby="mission1-title">
      <header className="mission-screen-heading"><div className="mission-progress" aria-label="Mission 1 of 5"><i className="current"/><i/><i/><i/></div><div className="mission-title-row"><FootprintIcon/><h1 id="mission1-title">Digital Footprint</h1></div><p>Look at Alex's post.<br/>Which details are not safe to share online?</p></header>
      <article className="social-post" aria-label="Alex's social media post">
        <header className="post-heading"><div className="alex-avatar" aria-hidden="true">A</div><div className="alex-meta"><strong><button type="button" className={`detail-choice ${selected.includes('Alex name') ? 'selected' : ''} ${checked ? isCorrect('Alex name') ? 'right' : 'wrong' : ''}`} aria-pressed={selected.includes('Alex name')} onClick={() => toggle('Alex name')}>Alex</button></strong><span>2h ago</span></div><span className="post-menu" aria-hidden="true">•••</span></header>
        <BirthdayPhoto />
        <p className="post-copy">My <button type="button" className={`detail-choice ${selected.includes('birthday') ? 'selected' : ''} ${checked ? isCorrect('birthday') ? 'right' : 'wrong' : ''}`} aria-pressed={selected.includes('birthday')} onClick={() => toggle('birthday')}>birthday</button> is on May 14! 🎉<br/>Meet my <button type="button" className={`detail-choice ${selected.includes('dog name') ? 'selected' : ''} ${checked ? isCorrect('dog name') ? 'right' : 'wrong' : ''}`} aria-pressed={selected.includes('dog name')} onClick={() => toggle('dog name')}>dog, Max</button>! 🐶<br/>So excited for my <button type="button" className={`detail-choice ${selected.includes('school soccer game') ? 'selected' : ''} ${checked ? isCorrect('school soccer game') ? 'right' : 'wrong' : ''}`} aria-pressed={selected.includes('school soccer game')} onClick={() => toggle('school soccer game')}>school soccer game tomorrow</button>!</p>
      </article>
      <div className="mission-actions">
        {!checked ? <button className="mission-next" type="button" disabled={!selected.length} onClick={checkChoices}>Check my choices</button> : <button className="mission-next" type="button" onClick={allCorrect ? onBack : () => setChecked(false)}>{allCorrect ? 'Next' : 'Try again'}</button>}
      </div>
      {checked && <aside className="mission-feedback" role="status"><strong>{allCorrect ? 'Great spotting!' : 'Let’s review the details.'}</strong><span>Alex’s first name alone is usually okay to share. A birthday date, a pet’s name, and a school game schedule can help strangers learn personal details or routines, so keep those private.</span></aside>}
    </section>
  </main>
}
