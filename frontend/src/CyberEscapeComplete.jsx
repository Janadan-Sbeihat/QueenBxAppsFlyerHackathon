import { useEffect, useState } from 'react'
import BackButton from './BackButton.jsx'
import './CyberEscapeComplete.css'

export default function CyberEscapeComplete({ nickname, totalScore, onMap, fetchLeaderboard }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetchLeaderboard().then((data) => {
      if (!cancelled) setRows(data)
    }).catch(() => {
      if (!cancelled) {
        setRows([])
        setError('The leaderboard could not be loaded. Check your connection and try again.')
      }
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [fetchLeaderboard])

  async function retry() {
    setLoading(true)
    setError('')
    try {
      setRows(await fetchLeaderboard())
    } catch {
      setRows([])
      setError('The leaderboard could not be loaded. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return <main className="mission-screen cyber-complete-screen">
    <BackButton onBack={onMap} />
    <section className="cyber-complete-card" aria-labelledby="cyber-complete-title">
      <span className="cyber-complete-star" aria-hidden="true">★</span>
      <p className="cyber-complete-eyebrow">CYBER ESCAPE</p>
      <h1 id="cyber-complete-title">You’re a Cyber Hero!</h1>
      <p className="cyber-complete-welcome">Congratulations{nickname ? `, ${nickname}` : ''}. You completed every available mission.</p>
      <p className="cyber-complete-score">{totalScore} <span>points</span></p>

      <section className="cyber-leaderboard" aria-labelledby="leaderboard-title">
        <h2 id="leaderboard-title">Leaderboard</h2>
        {loading && <p role="status">Loading leaderboard…</p>}
        {!loading && error && <div className="cyber-leaderboard-error" role="alert"><p>{error}</p><button type="button" onClick={retry}>Retry</button></div>}
        {!loading && !error && rows.length === 0 && <p>No scores yet. Be the first to complete a mission!</p>}
        {!loading && !error && rows.length > 0 && <ol className="cyber-leaderboard-list">
          {rows.map((row, index) => <li key={`${row.rank}-${row.nickname}-${index}`}>
            <span className="cyber-leaderboard-rank">#{row.rank}</span>
            <strong>{row.nickname}</strong>
            <span>{row.total_score} pts</span>
          </li>)}
        </ol>}
      </section>
      <button className="mission-next" type="button" onClick={onMap}>Return to Mission Map</button>
    </section>
  </main>
}
