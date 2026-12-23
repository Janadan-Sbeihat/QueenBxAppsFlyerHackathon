import { useEffect, useId, useMemo, useRef, useState } from 'react'
import safiIdle from '../assets/mission-map/safi-mission-map.png'
import { requestSafiChat } from '../missionProgress.js'
import { applyFailure, applyReply, buildHistory } from './chatHistory.js'
import { SafiChatContext } from './SafiChatContext.js'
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

// Free-text chat with Safi. It wraps the screen: any picture of Safi wrapped in
// SafiChatButton opens it. It's off without a server session (offline mode).
export default function SafiChat({ playerId, sessionToken, missionId = null, children }) {
  const enabled = Boolean(playerId && sessionToken)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [messages, setMessages] = useState([])

  const panelId = useId()
  const titleId = useId()
  const dialogRef = useRef(null)
  const openerRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const messagesRef = useRef(messages)
  const controllerRef = useRef(null)

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  // Cancel a pending request when the chat leaves the screen.
  useEffect(() => () => controllerRef.current?.abort(), [])

  // A picture of Safi inside a modal dialog (a mission's result window) opens the chat as a
  // modal too, so it sits above that window; elsewhere the mission stays usable beside it.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      if (openerRef.current?.closest('dialog[open]')?.matches(':modal')) dialog.showModal()
      else dialog.show()
      inputRef.current?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages, pending, open])

  function close() {
    setOpen(false)
    const opener = openerRef.current
    requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus()
    })
  }

  const chat = useMemo(() => enabled ? {
    isOpen: open,
    open(opener) {
      openerRef.current = opener || null
      window.dispatchEvent(new Event('safi-stop-speech'))
      setOpen(true)
    },
    toggle(opener) {
      if (open) {
        close()
      } else {
        openerRef.current = opener || null
        window.dispatchEvent(new Event('safi-stop-speech'))
        setOpen(true)
      }
    },
  } : null, [enabled, open])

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
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }

  const remaining = MAX_LENGTH - draft.length

  return (
    <SafiChatContext.Provider value={chat}>
      {children}
      {enabled && (
        <dialog
          ref={dialogRef}
          id={panelId}
          className="safi-chat-panel"
          aria-labelledby={titleId}
          onKeyDown={onKeyDown}
          onCancel={(event) => {
            event.preventDefault()
            close()
          }}
          onClose={() => setOpen(false)}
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
        </dialog>
      )}
    </SafiChatContext.Provider>
  )
}
