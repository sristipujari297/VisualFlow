import { useEffect, useRef, useState } from 'react'
import { listenForCommand } from '../inputs/voice/SpeechToText'
import { stopSpeaking } from '../inputs/voice/TextToSpeech'

export function useVoiceRecognition(onPhrase: (phrase: string) => void) {
  const [continuous, setContinuous] = useState(false)
  const [listening, setListening] = useState(false)
  const [message, setMessage] = useState('')
  const cancel = useRef<(() => void) | null>(null)

  useEffect(() => () => cancel.current?.(), [])

  function stop() {
    cancel.current?.()
    cancel.current = null
    setListening(false)
  }

  function start() {
    if (cancel.current) return
    stopSpeaking()
    let timer: number | undefined
    let abort: (() => void) | null = null
    let retries = 0
    let active = true
    cancel.current = () => {
      active = false
      window.clearTimeout(timer)
      abort?.()
    }
    setListening(true)
    setMessage('')

    function listen() {
      if (!active) return
      let heard = false
      let failed = false
      try {
        abort = listenForCommand({
          onTranscript(phrase) {
            if (!active || heard || failed) return
            heard = true
            retries = 0
            setMessage('')
            onPhrase(phrase)
          },
          onError(message, code) {
            if (!active) return
            failed = true
            setMessage(message)
            if (!continuous || (code !== 'no-speech' && code !== 'network')) stop()
          },
          onEnd() {
            if (!active) return
            abort = null
            if (!continuous) return stop()
            if ((!heard || failed) && ++retries > 2) {
              setMessage('Listening stopped. Check the microphone or connection and try again.')
              return stop()
            }
            timer = window.setTimeout(listen, 300 + retries * 700)
          },
        })
        if (!abort) stop()
      } catch {
        setMessage('Could not access the microphone. Check browser permissions.')
        stop()
      }
    }
    listen()
  }

  return { continuous, setContinuous, listening, message, start, stop }
}
