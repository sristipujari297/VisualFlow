import { useSettings, save } from '../services/preferences'
import { createContext, useContext, useLayoutEffect, useEffect, useRef, useState } from 'react'
import { listenForCommand } from '../inputs/voice/SpeechToText'
import { stopSpeaking } from '../inputs/voice/TextToSpeech'

type Receiver = (phrase: string) => void
type Owner = 'module' | 'assistant'

export function useVoiceController() {
  const receivers = useRef<Partial<Record<Owner, Receiver>>>({})
  const [transcript, setTranscript] = useState('')
  const { continuous, language } = useSettings()
  const setContinuous = (value: boolean) => save({ continuous: value })

  const handsFree = useRef(continuous)
  useLayoutEffect(() => {
    handsFree.current = continuous
    if (!continuous) stop()
  }, [continuous])
  useEffect(() => { stop() }, [language])
  const [listening, setListening] = useState(false)
  const [message, setMessage] = useState('')
  const resumeAfterInput = useRef<(() => void) | null>(null)
  const cancel = useRef<(() => void) | null>(null)

  useEffect(() => () => cancel.current?.(), [])

  function stop() {
    cancel.current?.()
    cancel.current = null
    setListening(false)
  }

  function start(owner: Owner) {
    if (cancel.current) return
    setTranscript('')
    stopSpeaking()
    let timer: number | undefined
    let abort: (() => void) | null = null
    let retries = 0
    let active = true
    cancel.current = () => {
      active = false
      resumeAfterInput.current = null
      window.clearTimeout(timer)
      abort?.()
    }
    // End the current utterance before a typed command can trigger narration.
    resumeAfterInput.current = () => {
      window.clearTimeout(timer)
      abort?.()
      abort = null
      timer = window.setTimeout(listen, 400)
    }
    setListening(true)
    setMessage('')

    function listen() {
      if (!active) return
      if (window.speechSynthesis?.speaking) {
        timer = window.setTimeout(listen, 400)
        return
      }
      let heard = false
      let failed = false
      try {
        abort = listenForCommand({
          onInterim(text) {
            if (active && !heard) setTranscript(text)
          },
          onTranscript(phrase) {
            if (!active || heard || failed) return
            heard = true
            retries = 0
            setMessage('')
            setTranscript(phrase)
            if (/^stop listening[.!?]*$/i.test(phrase.trim())) {
              stop()
              setMessage('Listening stopped.')
              return
            }
            receivers.current[owner]?.(phrase)
          },
          onError(message, code) {
            if (!active) return
            failed = true
            setMessage(message)
            if (!handsFree.current || (code !== 'no-speech' && code !== 'network')) stop()
          },
          onEnd() {
            if (!active) return
            abort = null
            if (!handsFree.current) return stop()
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

  function beforeManualCommand() {
    if (handsFree.current) resumeAfterInput.current?.()
    else stop()
  }

  return { beforeManualCommand, receivers, transcript, clearMessage: () => setMessage(''), continuous, setContinuous, listening, message, start, stop }
}

export const VoiceContext = createContext<ReturnType<typeof useVoiceController> | null>(null)

export function useVoiceRecognition(onPhrase: Receiver, owner: Owner = 'module') {
  const controller = useContext(VoiceContext)
  if (!controller) throw Error('Voice controller unavailable')
  const { receivers } = controller
  useLayoutEffect(() => {
    receivers.current[owner] = onPhrase
    return () => {
      if (receivers.current[owner] === onPhrase) delete receivers.current[owner]
    }
  }, [receivers, owner, onPhrase])
  return { ...controller, start: () => controller.start(owner) }
}
