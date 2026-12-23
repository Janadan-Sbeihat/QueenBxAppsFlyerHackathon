import { useCallback, useEffect, useRef, useState } from 'react'

// Ranked to match the Welcome intro clip: bright, youthful, clear English.
// Sandy is closest in pitch; Flo and Junior are the next childlike fallbacks.
const PREFERRED_VOICES = ['sandy', 'flo', 'junior', 'kathy', 'superstar', 'shelley', 'princess']

function englishVoices() {
  return (window.speechSynthesis?.getVoices?.() || []).filter((voice) => (
    voice.lang?.toLowerCase().startsWith('en')
  ))
}

function voiceKey(voice) {
  return `${voice.name || ''} ${voice.voiceURI || ''}`.toLowerCase()
}

function isChildlikeVoice(voice) {
  const key = voiceKey(voice)
  return PREFERRED_VOICES.some((name) => key.includes(name))
}

function scoreVoice(voice) {
  const key = voiceKey(voice)
  const lang = voice.lang?.toLowerCase() || ''
  let score = 0
  if (lang.startsWith('en-us') || lang.startsWith('en_us')) score += 6
  else if (lang.startsWith('en-gb') || lang.startsWith('en_gb')) score += 2
  PREFERRED_VOICES.forEach((name, index) => {
    if (key.includes(name)) score += 50 - index
  })
  if (key.includes('female') || key.includes('samantha') || key.includes('karen') || key.includes('moira')) {
    score += 4
  }
  if (/\bmale\b/.test(key) && !key.includes('female')) score -= 8
  if (voice.localService) score += 1
  return score
}

export function pickSafiVoice(voices = englishVoices()) {
  const english = voices.filter((voice) => voice.lang?.toLowerCase().startsWith('en'))
  if (!english.length) return null
  return english.slice().sort((a, b) => scoreVoice(b) - scoreVoice(a))[0]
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
    const voice = pickSafiVoice()
    if (voice) utterance.voice = voice
    // Keep the clip's clear, moderate pace. Raise pitch only when the
    // available voice is an adult fallback, so kids can still follow along.
    utterance.rate = 0.95
    utterance.pitch = voice && isChildlikeVoice(voice) ? 1.02 : 1.28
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
    pickSafiVoice()
    const warm = () => pickSafiVoice()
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
