import { useEffect, useId, useRef, useState } from 'react'
import safiIdle from '../assets/mission-map/safi-mission-map.png'
import { requestSafiChat } from '../missionProgress.js'
import { applyFailure, applyReply, buildHistory } from './chatHistory.js'
import './SafiChat.css'

const MAX_LENGTH = 200
const WAIT_MS = 25000
const HEBREW = /[\u0590-\u05FF]/

const SUGGESTIONS = ['What is phishing?', 'Can you give me a hint?', 'How do I make a strong password?']

const FALLBACK = {
  en: "Safi can't chat right now. You can keep playing and try again soon!",
  he: 'Safi לא יכול לדבר כרגע. אפשר להמשיך לשחק ולנסות שוב בעוד רגע!',
}

const NOTICE_LABELS = {
  personal_info: '🛡️ Safi protected you!',
  password_hidden: '🔒 Possible password hidden',
  trusted_adult: '💙 Talk to a trusted adult',
}

let nextId = 0

// Free-text chat with Safi. `variant="help"` shows a "Need help?" pill instead of
// the floating Safi button, for screens that already have a chat (Mission 4).
export default function SafiChat({ playerId, sessionToken, missionId = null, variant = 'floating' }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [messages, setMessages] = useState([])

  const panelId = useId()
  const titleId = useId()
  const triggerRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const messagesRef = useRef(messages)
  const controllerRef = useRef(null)

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  // Cancel a pending request when the chat leaves the screen.
  useEffect(() => () => controllerRef.current?.abort(), [])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages, pending, open])

  function close() {
    setOpen(false)
    requestAnimationFrame(() => triggerRef.current?.focus())
  }

  async function send(text) {
    const message = text.trim()
    if (!message || pending) return

    const id = String(nextId += 1)
    const history = buildHistory(messagesRef.current)
    setMessages((current) => [...current, { id, role: 'user', content: message, inHistory: false }])
    setDraft('')
    setPending(true)

    const controller = new AbortController()
    controllerRef.current = controller
    try {
      const reply = await requestSafiChat(
        playerId,
        sessionToken,
        { message, mission_id: missionId, history },
        WAIT_MS,
        controller.signal,
      )
      if (typeof reply?.reply !== 'string' || !reply.reply.trim()) throw new Error('Empty reply')
      setMessages((current) => applyReply(current, id, reply))
    } catch (error) {
      if (controller.signal.aborted) return
      // A 429 carries a friendly message from the server; anything else gets Safi's fallback.
      const text = error?.status === 429 && error.message
        ? error.message
        : FALLBACK[HEBREW.test(message) ? 'he' : 'en']
      setMessages((current) => applyFailure(current, id, text))
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setPending(false)
        inputRef.current?.focus()
      }
    }
  }

  function onSubmit(event) {
    event.preventDefault()
    send(draft)
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') close()
  }

  const remaining = MAX_LENGTH - draft.length

  return (
    <div className={`safi-chat safi-chat-${variant}`} data-open={open ? 'true' : 'false'}>
      <button
        ref={triggerRef}
        className="safi-chat-trigger"
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {variant === 'help'
          ? <span>Need help? <strong>Ask Safi</strong></span>
          : <img src={safiIdle} alt="" />}
        <span className="safi-chat-sr">{open ? 'Close chat with Safi' : 'Chat with Safi'}</span>
      </button>

      {open && (
        <section
          id={panelId}
          className="safi-chat-panel"
          role="dialog"
          aria-labelledby={titleId}
          onKeyDown={onKeyDown}
        >
          <header className="safi-chat-header">
            <img src={safiIdle} alt="" />
            <div>
              <h2 id={titleId}>Ask Safi</h2>
              <p>Never share private info here, not even with me!</p>
            </div>
            <button className="safi-chat-close" type="button" aria-label="Close chat" onClick={close}>×</button>
          </header>

          <ol ref={listRef} className="safi-chat-messages" aria-live="polite">
            <li className="safi-chat-bubble assistant">
              Hi, I&apos;m Safi! 👋 Ask me anything about staying safe online or about your mission.
            </li>
            {messages.map((message) => (
              <li
                key={message.id}
                className={`safi-chat-bubble ${message.role}${message.notice ? ` notice-${message.notice}` : ''}`}
                dir="auto"
              >
                {message.notice && NOTICE_LABELS[message.notice] && (
                  <strong className="safi-chat-notice">{NOTICE_LABELS[message.notice]}</strong>
                )}
                {message.content}
                {message.blocked && <span className="safi-chat-not-sent">Not sent 🛡️</span>}
              </li>
            ))}
            {pending && (
              <li className="safi-chat-bubble assistant safi-chat-typing" aria-label="Safi is typing">
                <i /><i /><i />
              </li>
            )}
          </ol>

          {!messages.length && (
            <div className="safi-chat-suggestions">
              {SUGGESTIONS.map((suggestion) => (
                <button key={suggestion} type="button" disabled={pending} onClick={() => send(suggestion)}>
                  {suggestion}
                </button>
              ))}
            </div>
          )}

          <form className="safi-chat-form" onSubmit={onSubmit}>
            <label className="safi-chat-sr" htmlFor={`${panelId}-input`}>Message to Safi</label>
            <input
              id={`${panelId}-input`}
              ref={inputRef}
              dir="auto"
              autoComplete="off"
              maxLength={MAX_LENGTH}
              placeholder="Type a question…"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <button type="submit" disabled={pending || !draft.trim()}>Send</button>
          </form>
          {remaining <= 40 && (
            <p className="safi-chat-counter" aria-live="polite">{remaining} characters left</p>
          )}
        </section>
      )}
    </div>
  )
}
