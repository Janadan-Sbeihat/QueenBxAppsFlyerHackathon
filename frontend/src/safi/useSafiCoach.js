import { useCallback, useEffect, useRef, useState } from 'react'
import { loadSafiCoach } from './loadSafiCoach.js'
import { useSafiSpeech } from './useSafiSpeech.js'

export function useSafiCoach({ playerId, sessionToken, missionId, challengeId }) {
  const speech = useSafiSpeech()
  const [caption, setCaption] = useState('')
  const [availability, setAvailability] = useState('')
  const [waiting, setWaiting] = useState(false)
  const generationRef = useRef(0)
  const abortRef = useRef(null)

  const clear = useCallback(() => {
    generationRef.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    speech.stop()
    setCaption('')
    setAvailability('')
    setWaiting(false)
  }, [speech.stop])

  useEffect(() => {
    clear()
  }, [challengeId, clear, missionId])

  const ask = useCallback(async (eventId, signals = []) => {
    generationRef.current += 1
    const generation = generationRef.current
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    speech.stop()
    setCaption('')
    setAvailability('')
    setWaiting(true)
    try {
      const result = await loadSafiCoach({
        playerId,
        sessionToken,
        missionId,
        challengeId,
        eventId,
        signals,
        signal: controller.signal,
      })
      if (generation !== generationRef.current) return
      setWaiting(false)
      abortRef.current = null
      if (!result.available) {
        setAvailability(result.message)
        return
      }
      setCaption(result.caption)
      speech.play({ caption: result.caption })
    } catch {
      if (controller.signal.aborted || generation !== generationRef.current) return
      setWaiting(false)
      setAvailability("Safi's hint isn't available right now. You can keep playing.")
    }
  }, [challengeId, missionId, playerId, sessionToken, speech])

  const play = useCallback(() => {
    if (caption) speech.play({ caption })
  }, [caption, speech])

  return {
    caption,
    availability,
    waiting,
    speaking: speech.speaking,
    playbackBlocked: speech.playbackBlocked,
    ask,
    clear,
    play,
  }
}
