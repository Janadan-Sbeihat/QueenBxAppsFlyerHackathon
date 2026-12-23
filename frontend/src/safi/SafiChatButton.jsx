import { useSafiChat } from './SafiChatContext.js'

export const BUBBLE_TEXT = 'Click me for AI advice!'

// Wraps a picture of Safi so that clicking it opens the chat, with a speech bubble that
// says so (hidden while the chat is open). Without a chat (offline mode, or before the
// player has a session) the picture stays as it was.
export default function SafiChatButton({ className = '', bubble = true, children }) {
  const chat = useSafiChat()
  if (!chat) return children

  return (
    <button
      className={`safi-chat-character ${className}`.trim()}
      type="button"
      aria-label={chat.isOpen ? 'Close chat with Safi' : 'Chat with Safi'}
      aria-haspopup="dialog"
      aria-expanded={chat.isOpen}
      title="Chat with Safi"
      onClick={(event) => chat.toggle(event.currentTarget)}
    >
      {bubble && <span className="safi-chat-hint" aria-hidden="true">{BUBBLE_TEXT}</span>}
      {children}
    </button>
  )
}
