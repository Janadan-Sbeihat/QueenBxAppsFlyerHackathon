import { useSafiChat } from './SafiChatContext.js'

// Wraps a picture of Safi so that clicking it opens the chat. Without a chat
// (offline mode, or before the player has a session) the picture stays as it was.
export default function SafiChatButton({ className = '', children }) {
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
      {children}
      <span className="safi-chat-badge" aria-hidden="true">💬</span>
    </button>
  )
}
