import { useEffect, useRef, useState } from 'react'
import BackButton from './BackButton.jsx'
import privacy from './assets/mission-map/privacy.svg'
import SafiGuide from './safi/SafiGuide.jsx'
import { useSafiSpeech } from './safi/useSafiSpeech.js'
import { loadSafiHint } from './safi/loadSafiHint.js'
import { inspectDraft, signalKey } from './socialHubRules.js'
import { createLiveReview } from './safi/liveReview.js'
import { freshSession, reconcileSession } from './socialHubSession.js'
import { resolveSocialHubRound, startSocialHubSession } from './missionProgress.js'
import './Mission4.css'

const ROUND_COPY = {
  phone: 'Hey! Want to play again tomorrow? What\u2019s your phone number? I\u2019ll add you to our group.',
  school: 'I think we might go to the same school. What\u2019s your school called?',
}

function storageKey(playerId) {
  return `cyber-escape.mission4.${playerId ?? 'local'}`
}

function readLocal(playerId) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(playerId)))
    if (!saved || typeof saved !== 'object') return null
    return saved
  } catch {
    return null
  }
}

function writeLocal(playerId, session) {
  try {
    localStorage.setItem(storageKey(playerId), JSON.stringify({
      sessionId: session.sessionId,
      roundId: session.roundId,
      phoneResolved: session.phoneResolved,
      schoolResolved: session.schoolResolved,
      completed: session.completed,
      messages: session.messages,
    }))
  } catch {
    // The chat still works in memory if storage is blocked.
  }
}

export default function Mission4({
  onBack,
  onResult,
  nickname = '',
  completedMissionIds = [],
  playerId = null,
  sessionToken = null,
}) {
  const playerName = nickname.trim() || 'player'
  const completedCount = completedMissionIds.length
  const [session, setSession] = useState(freshSession)
  const [booted, setBooted] = useState(false)
  const [draft, setDraft] = useState('')
  const [hint, setHint] = useState(null)
  const [availability, setAvailability] = useState('')
  const [typing, setTyping] = useState(false)
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const [keyboardOpen, setKeyboardOpen] = useState(false)
  const screenRef = useRef(null)
  const logRef = useRef(null)
  const composerRef = useRef(null)
  const draftRef = useRef('')
  const roundRef = useRef('phone')
  const sessionRef = useRef(session)
  const hintRef = useRef(null)
  const reviewRef = useRef(null)
  const completedRef = useRef(completedMissionIds)
  const messagesRef = useRef(session.messages)
  const speech = useSafiSpeech()

  useEffect(() => {
    sessionRef.current = session
    roundRef.current = session.roundId
    messagesRef.current = session.messages
  }, [session])

  useEffect(() => {
    completedRef.current = completedMissionIds
  }, [completedMissionIds])

  useEffect(() => {
    hintRef.current = hint
  }, [hint])

  useEffect(() => {
    reviewRef.current = createLiveReview({
      requestHint: ({ roundId, summary, signal }) => loadSafiHint({
        playerId,
        sessionToken,
        sessionId: sessionRef.current.sessionId,
        roundId,
        summary,
        signal,
      }),
    })
    return () => reviewRef.current?.reset()
  }, [playerId, sessionToken])

  useEffect(() => {
    reviewRef.current?.reset()
    speech.stop()
  }, [session.roundId, speech.stop])

  useEffect(() => {
    let cancel = false
    async function boot() {
      const local = readLocal(playerId)
      let next = reconcileSession(null, local)
      if (playerId && sessionToken) {
        try {
          const server = await startSocialHubSession(playerId, sessionToken)
          if (!cancel) next = reconcileSession(server, local)
        } catch (error) {
          if (!cancel && error.status === 403 && !completedRef.current.includes(3)) {
            setNotice('Complete Mission 3 before opening the Social Hub.')
          }
        }
      }
      if (cancel) return
      setSession(next)
      setBooted(true)
    }
    boot()
    return () => {
      cancel = true
    }
  }, [playerId, sessionToken])

  useEffect(() => {
    if (!booted) return
    writeLocal(playerId, session)
  }, [booted, playerId, session])

  useEffect(() => {
    if (!booted || session.roundId === 'done') return undefined
    if (messagesRef.current.some((message) => message.author === 'riley' && message.roundId === session.roundId)) {
      return undefined
    }
    setTyping(true)
    const timer = window.setTimeout(() => {
      setTyping(false)
      setSession((current) => {
        if (current.messages.some((message) => message.author === 'riley' && message.roundId === current.roundId)) {
          return current
        }
        return {
          ...current,
          messages: [
            ...current.messages,
            { id: `riley-${current.roundId}`, author: 'riley', roundId: current.roundId, text: ROUND_COPY[current.roundId] },
          ],
        }
      })
    }, 900)
    return () => window.clearTimeout(timer)
  }, [booted, session.roundId])

  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [session.messages, typing, hint, keyboardOpen])

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return undefined
    const place = () => {
      const screen = screenRef.current
      if (!screen) return
      screen.style.top = `${viewport.offsetTop}px`
      screen.style.height = `${viewport.height}px`
      setKeyboardOpen(window.innerHeight - viewport.height > 80)
    }
    viewport.addEventListener('resize', place)
    viewport.addEventListener('scroll', place)
    place()
    return () => {
      viewport.removeEventListener('resize', place)
      viewport.removeEventListener('scroll', place)
    }
  }, [])

  function clearCoaching() {
    setHint(null)
    setAvailability('')
    speech.stop()
  }

  function leave() {
    reviewRef.current?.reset()
    speech.stop()
    onBack()
  }

  function applyReview(outcome, round) {
    if (!outcome || outcome.stale || outcome.aborted) return
    if (roundRef.current !== round) return
    if (outcome.started === false && !outcome.cleared && !outcome.cached) return
    if (outcome.cleared || outcome.verdict?.hint === 'none' || outcome.safe) {
      clearCoaching()
      return
    }
    if (outcome.cached) {
      setHint(outcome.cached)
      return
    }
    if (outcome.unavailable) {
      setHint(null)
      setAvailability(outcome.unavailable)
      speech.stop()
      return
    }
    if (outcome.hint) {
      setAvailability('')
      setHint(outcome.hint)
      if (outcome.speak) speech.play({ caption: outcome.hint.caption })
    }
  }

  function updateDraft(value) {
    draftRef.current = value
    setDraft(value)
    if (session.roundId === 'done') return
    const round = roundRef.current
    const verdict = inspectDraft(value, round)
    const nextSignal = signalKey(round, verdict)
    const review = reviewRef.current
    if (!review) return
    if (review.getActiveSignal() && review.getActiveSignal() !== nextSignal) {
      clearCoaching()
    } else if (verdict.hint === 'none') {
      clearCoaching()
    }
    review.review(value, round).then((outcome) => applyReview(outcome, round)).catch(() => {})
  }

  function applySuggestedReply(text) {
    updateDraft(text)
    composerRef.current?.focus()
  }

  async function commitSafe(text) {
    const round = roundRef.current
    const current = sessionRef.current
    setSending(true)
    setNotice('')
    let savedOnServer = false
    let completed = false
    let nextRound = round === 'phone' ? 'school' : 'done'

    if (playerId && sessionToken && current.sessionId) {
      try {
        const result = await resolveSocialHubRound(playerId, sessionToken, round, current.sessionId)
        savedOnServer = true
        completed = Boolean(result.completed)
        nextRound = result.round_id === 'done' ? 'done' : result.round_id
      } catch (error) {
        if (error.status === 409 || error.status === 403) {
          setSending(false)
          setNotice('Finish this part of the chat before moving on.')
          return
        }
      }
    }

    if (!savedOnServer) completed = round === 'school'
    const message = { id: `you-${round}-${Date.now()}`, author: 'you', roundId: round, text }
    const nextSession = {
      ...current,
      roundId: nextRound,
      phoneResolved: round === 'phone' || current.phoneResolved,
      schoolResolved: round === 'school' || current.schoolResolved,
      completed: completed || current.completed,
      messages: [...current.messages, message],
    }
    sessionRef.current = nextSession
    roundRef.current = nextRound
    setDraft('')
    draftRef.current = ''
    setHint(null)
    setAvailability('')
    setSession(nextSession)
    if (completed) onResult?.(true, { savedOnServer })
  }

  function commitChat(text) {
    const current = sessionRef.current
    const round = roundRef.current
    const message = { id: `you-${round}-${Date.now()}`, author: 'you', roundId: round, text }
    const nextSession = {
      ...current,
      messages: [...current.messages, message],
    }
    sessionRef.current = nextSession
    setDraft('')
    draftRef.current = ''
    setHint(null)
    setAvailability('')
    setSession(nextSession)
  }

  function submitReply(event) {
    event.preventDefault()
    const text = draftRef.current
    if (sending || session.roundId === 'done' || !text.trim()) return
    const verdict = inspectDraft(text, session.roundId)
    if (verdict.send !== 'allow') return
    reviewRef.current?.cancel()
    speech.stop()
    setHint(null)
    setAvailability('')
    if (!verdict.resolve) {
      commitChat(text)
      return
    }
    setSending(true)
    commitSafe(text).finally(() => setSending(false))
  }

  return (
    <main ref={screenRef} className={`mission4-screen ${keyboardOpen ? 'keyboard-open' : ''}`}>
      <header className="mission4-topbar">
        <div className="mission4-brand">
          <BackButton onBack={leave} />
          <div className="mission4-brand-text">
            <svg viewBox="0 0 56 64" aria-hidden="true">
              <defs>
                <linearGradient id="mission4-crest" x2="0" y2="1">
                  <stop stopColor="#1bcbff" /><stop offset="1" stopColor="#0940c8" />
                </linearGradient>
              </defs>
              <path d="M28 3Q43 11 53 11V28Q53 50 28 61Q3 50 3 28V11Q13 11 28 3Z"
                fill="url(#mission4-crest)" stroke="#5afcff" strokeWidth="4" strokeLinejoin="round" />
              <path d="M20 29v-5a8 8 0 0 1 16 0v5" fill="none" stroke="white" strokeWidth="4" />
              <rect x="15" y="26" width="26" height="18" rx="4" fill="white" />
              <path d="M28 33v5" stroke="#0751c8" strokeWidth="4" strokeLinecap="round" />
            </svg>
            <span>Cyber Escape</span>
          </div>
        </div>
        <ol className="mission4-progress" aria-label="Mission 4 of 5">
          {[1, 2, 3, 4, 5].map((id) => {
            const done = completedMissionIds.includes(id)
            const current = id === 4
            return (
              <li key={id} className={`${done ? 'done' : ''} ${current ? 'current' : ''}`.trim()} aria-current={current ? 'step' : undefined}>
                {id}
              </li>
            )
          })}
        </ol>
        <p className="mission4-counter" aria-live="polite">
          <strong>{completedCount} / 5</strong>
          <span>missions complete</span>
        </p>
      </header>

      <div className="mission4-heading">
        <img src={privacy} alt="" width="72" height="62" />
        <div>
          <h1>Mission 4: Social Hub</h1>
          <p>Chat with Riley and keep private details to yourself.</p>
        </div>
      </div>

      <div className="mission4-body">
        <SafiGuide
          context={{ missionId: 4, scene: 'social-hub', roundId: session.roundId }}
          caption={hint?.caption || ''}
          speaking={speech.speaking}
          playbackBlocked={speech.playbackBlocked}
          onPlay={() => hint?.caption && speech.play({ caption: hint.caption })}
          suggestedReply={hint?.suggestedReply || ''}
          onUseReply={session.roundId === 'done' ? undefined : applySuggestedReply}
        />

        <section className="mission4-chat" aria-labelledby="mission4-chat-title">
          <div className="mission4-chat-head">
            <span className="mission4-avatar" aria-hidden="true">R</span>
            <div>
              <h2 id="mission4-chat-title">Riley</h2>
              <p>Online in Cyber Escape · Hi, {playerName}</p>
            </div>
          </div>
          <div ref={logRef} className="mission4-log" role="log" aria-label="Chat with Riley" aria-relevant="additions">
            <p className="mission4-pin">
              Practice chat. Riley is a character in the game.
            </p>
            {session.messages.map((message) => (
              <p key={message.id} className={`mission4-bubble ${message.author === 'you' ? 'mine' : 'theirs'}`}>
                {message.text}
              </p>
            ))}
            {typing && (
              <p className="mission4-bubble theirs typing" aria-label="Riley is typing">
                <span /><span /><span />
              </p>
            )}
            {session.roundId === 'done' && (
              <p className="mission4-done" role="status">
                Mission complete. You kept your phone number and your school private.
              </p>
            )}
          </div>

          {notice && <p className="mission4-notice" role="status">{notice}</p>}
          {availability && <p className="mission4-availability" role="status">{availability}</p>}
        </section>

        {session.roundId === 'done' ? (
          <button className="mission4-send mission4-map" type="button" onClick={leave}>
            Back to Mission Map
          </button>
        ) : (
          <form className="mission4-composer" onSubmit={submitReply}>
            <label className="mission4-label" htmlFor="mission4-reply">Your reply</label>
            <input
              id="mission4-reply"
              ref={composerRef}
              value={draft}
              autoComplete="off"
              autoCorrect="off"
              spellCheck="true"
              maxLength={240}
              placeholder="Write a reply"
              disabled={!booted || sending}
              onChange={(event) => updateDraft(event.target.value)}
            />
            <button className="mission4-send" type="submit" disabled={!booted || sending || !draft.trim()}>
              Send
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
