import { useEffect, useRef, useState } from 'react'
import MissionHeader from './MissionHeader.jsx'
import MissionCompleteDialog, { starsForMissionScore } from './MissionCompleteDialog.jsx'
import privacy from './assets/mission-map/privacy.svg'
import SafiGuide from './safi/SafiGuide.jsx'
import { useSafiSpeech } from './safi/useSafiSpeech.js'
import { loadSafiHint } from './safi/loadSafiHint.js'
import { clarifyPrompt, inspectDraft, signalKey } from './socialHubRules.js'
import { createLiveReview } from './safi/liveReview.js'
import { freshSession, reconcileSession } from './socialHubSession.js'
import { newAttemptRequestId, recordSafiHintRequest, resolveSocialHubRound, startSocialHubSession } from './missionProgress.js'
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
  missionScores = {},
  playerId = null,
  sessionToken = null,
}) {
  const playerName = nickname.trim() || 'player'
  const [session, setSession] = useState(freshSession)
  const [booted, setBooted] = useState(false)
  const [draft, setDraft] = useState('')
  const [hint, setHint] = useState(null)
  const [availability, setAvailability] = useState('')
  const [typing, setTyping] = useState(false)
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const [clarify, setClarify] = useState('')
  const [sessionError, setSessionError] = useState(false)
  const [bootNonce, setBootNonce] = useState(0)
  const [keyboardOpen, setKeyboardOpen] = useState(false)
  const [savedScore, setSavedScore] = useState(null)
  const [showCompletePopup, setShowCompletePopup] = useState(false)
  const [confirmingSave, setConfirmingSave] = useState(false)
  const [askingHint, setAskingHint] = useState(false)
  const hintRequestId = useRef(null)
  const dialogRef = useRef(null)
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
      setBooted(false)
      setSessionError(false)
      setNotice('')
      const local = readLocal(playerId)
      let next = reconcileSession(null, local)
      if (playerId && sessionToken) {
        try {
          const server = await startSocialHubSession(playerId, sessionToken)
          if (!cancel) next = reconcileSession(server, local)
        } catch (error) {
          if (cancel) return
          if (error.status === 403 && !completedRef.current.includes(3)) {
            setNotice('Complete Mission 3 before opening the Social Hub.')
          } else {
            setNotice('Could not load this chat from the game server. Check the connection, then try again.')
            setSessionError(true)
            setBooted(false)
            return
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
  }, [playerId, sessionToken, bootNonce])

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
    if (dialogRef.current?.open) dialogRef.current.close()
    onBack()
  }

  function readSavedMissionScore(progress) {
    const scores = progress?.mission_scores
    if (!scores || typeof scores !== 'object') return null
    const value = scores[4] ?? scores['4']
    return Number.isInteger(value) ? value : null
  }

  async function confirmSavedCompletion(savedOnServer) {
    setConfirmingSave(true)
    setNotice('')
    try {
      const progress = await onResult?.(true, { savedOnServer })
      const nextScore = readSavedMissionScore(progress)
      if (Number.isInteger(nextScore)) {
        setSavedScore(nextScore)
        setShowCompletePopup(true)
        setSessionError(false)
        return true
      }
      if (!savedOnServer) {
        setSavedScore(200)
        setShowCompletePopup(true)
        setSessionError(false)
        return true
      }
      setNotice('Could not confirm the saved score. Check the connection, then try again.')
      setSessionError(true)
      return false
    } finally {
      setConfirmingSave(false)
    }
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
    setClarify('')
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
        setSending(false)
        setNotice(error.status === 409 || error.status === 403
          ? 'Finish this part of the chat before moving on.'
          : 'Could not save this reply. Check the connection, then send it again.')
        return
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
    setClarify('')
    setSession(nextSession)
    if (completed) await confirmSavedCompletion(savedOnServer)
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
    setClarify('')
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
    if (verdict.outcome === 'unclear') {
      setNotice('')
      setClarify(clarifyPrompt(session.roundId))
      return
    }
    if (!verdict.resolve) {
      commitChat(text)
      return
    }
    setSending(true)
    commitSafe(text).finally(() => setSending(false))
  }

  async function askExplicitHint() {
    if (session.roundId === 'done' || askingHint) return
    setAskingHint(true)
    if (playerId && sessionToken) {
      if (!hintRequestId.current) hintRequestId.current = newAttemptRequestId()
      try {
        await recordSafiHintRequest(playerId, sessionToken, 4, hintRequestId.current)
        hintRequestId.current = null
      } catch {
        // Retry keeps the same request id so the count stays at one.
      }
    }
    try {
      const result = await loadSafiHint({
        playerId,
        sessionToken,
        sessionId: sessionRef.current.sessionId,
        roundId: session.roundId,
        summary: 'UNCLEAR',
      })
      if (result.available && result.caption) {
        setHint({ caption: result.caption, suggestedReply: result.suggestedReply || '' })
        setAvailability('')
        speech.play({ caption: result.caption })
      } else {
        setAvailability(result.message || "Safi's hint isn't available right now. You can still send a safe reply.")
      }
    } finally {
      setAskingHint(false)
    }
  }

  return (
    <main ref={screenRef} className={`mission4-screen ${keyboardOpen ? 'keyboard-open' : ''}`}>
      <MissionHeader
        missionId={4}
        completedMissionIds={completedMissionIds}
        onBack={leave}
        icon={<img className="mission-header-icon" src={privacy} alt="" />}
        title="Mission 4: Social Hub"
        titleId="mission4-title"
        description="Chat with Riley and keep private details to yourself."
      />

      <div className="mission4-body">
        <SafiGuide
          context={{ missionId: 4, scene: 'social-hub', roundId: session.roundId }}
          caption={hint?.caption || ''}
          availability={availability}
          speaking={speech.speaking}
          playbackBlocked={speech.playbackBlocked}
          onPlay={() => hint?.caption && speech.play({ caption: hint.caption })}
          suggestedReply={hint?.suggestedReply || ''}
          onUseReply={session.roundId === 'done' ? undefined : applySuggestedReply}
          action={session.roundId !== 'done' && (
            <button className="safi-coach-hint mission4-hint" type="button" disabled={askingHint || !booted} onClick={askExplicitHint}>
              {askingHint ? 'Safi is thinking…' : 'Explain this mission'}
            </button>
          )}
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
                You kept your phone number and your school private.
              </p>
            )}
          </div>

          {notice && <p className="mission4-notice" role="status">{notice}</p>}
          {clarify && <p className="mission4-notice clarify" role="status">{clarify}</p>}
          {sessionError && (
            <button
              className="mission4-send"
              type="button"
              disabled={confirmingSave}
              onClick={() => {
                if (session.roundId === 'done' && !showCompletePopup) {
                  confirmSavedCompletion(Boolean(playerId && sessionToken))
                  return
                }
                setBootNonce((current) => current + 1)
              }}
            >
              {confirmingSave ? 'Saving…' : 'Try again'}
            </button>
          )}
        </section>

        {session.roundId === 'done' ? (
          <button className="mission4-send mission4-map" type="button" onClick={leave} disabled={confirmingSave}>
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
            <button
              className="mission4-send"
              type="submit"
              disabled={!booted || sending || !draft.trim() || inspectDraft(draft, session.roundId).send !== 'allow'}
            >
              Send
            </button>
          </form>
        )}
      </div>
      <MissionCompleteDialog
        dialogRef={dialogRef}
        open={showCompletePopup}
        missionName="Protect Your Privacy"
        score={savedScore ?? 0}
        stars={starsForMissionScore(4, savedScore ?? 0)}
        onContinue={leave}
      />
    </main>
  )
}
