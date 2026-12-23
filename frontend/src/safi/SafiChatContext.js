import { createContext, useContext } from 'react'

// `{ open, toggle, isOpen }` while the chat can be used, or null (no server session).
export const SafiChatContext = createContext(null)

export function useSafiChat() {
  return useContext(SafiChatContext)
}
