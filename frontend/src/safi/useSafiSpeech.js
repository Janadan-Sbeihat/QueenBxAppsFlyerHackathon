import { useCallback, useEffect, useRef, useState } from 'react'

function englishVoice() {
  const voices = window.speechSynthesis?.getVoices?.() || []
  return voices.find((voice) => voice.lang?.toLowerCase().startsWith('en')) || null
}

function pausePageMedia() {
  document.querySelectorAll('video').forEach((video) => {
    try {
      video.pause()
    } catch {
      // Ignore media that cannot be paused.
    }
  })
}

function speakEnglish(text, token, tokenRef, onDone) {
  if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') {
    return Promise.reject(new Error('speech-unavailable'))
  }
  return new Promise((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-US'
    utterance.rate = 1
    const english = englishVoice()
    if (english) utterance.voice = english
    utterance.onend = () => {
      if (tokenRef.current === token) onDone()
      resolve()
    }
    utterance.onerror = (event) => {
      if (event?.error === 'interrupted' || event?.error === 'canceled') {
        if (tokenRef.current === token) onDone()
        resolve()
        return
      }
      reject(new Error('speech-blocked'))
    }
    window.speechSynthesis.speak(utterance)
  })
}

export function useSafiSpeech() {
  const tokenRef = useRef(0)
  const [speaking, setSpeaking] = useState(false)
  const [playbackBlocked, setPlaybackBlocked] = useState(false)

  const stop = useCallback(() => {
    tokenRef.current += 1
    window.speechSynthesis?.cancel()
    setSpeaking(false)
  }, [])

  const play = useCallback(async ({ caption }) => {
    const token = tokenRef.current + 1
    tokenRef.current = token
    window.speechSynthesis?.cancel()
    pausePageMedia()
    setPlaybackBlocked(false)
    if (!caption?.trim()) {
      setSpeaking(false)
      return
    }

    const finish = () => {
      if (tokenRef.current === token) setSpeaking(false)
    }
    const block = () => {
      if (tokenRef.current !== token) return
      setSpeaking(false)
      setPlaybackBlocked(true)
    }

    setSpeaking(true)
    try {
      await speakEnglish(caption, token, tokenRef, finish)
    } catch {
      block()
    }
  }, [])

  useEffect(() => {
    englishVoice()
    const warm = () => englishVoice()
    const halt = () => stop()
    window.speechSynthesis?.addEventListener?.('voiceschanged', warm)
    window.addEventListener('safi-stop-speech', halt)
    return () => {
      window.speechSynthesis?.removeEventListener?.('voiceschanged', warm)
      window.removeEventListener('safi-stop-speech', halt)
      stop()
    }
  }, [stop])

  return { speaking, playbackBlocked, play, stop }
}
