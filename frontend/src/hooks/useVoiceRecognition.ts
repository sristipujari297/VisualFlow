import { useSettings, save } from '../services/preferences'
import { createContext, useContext, useLayoutEffect, useEffect, useRef, useState } from 'react'
import { listenForCommand } from '../inputs/voice/SpeechToText'
import { stopSpeaking } from '../inputs/voice/TextToSpeech'

type Receiver = (phrase: string) => void
type Owner = 'module' | 'assistant'

export function useVoiceController(route: string) {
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
  const [recognizing, setRecognizing] = useState(false)
  const [listening, setListening] = useState(false)
  const [message, setMessage] = useState('')
  const resumeAfterInput = useRef<(() => void) | null>(null)
  const cancel = useRef<(() => void) | null>(null)

  const ownerRef = useRef<Owner>('assistant')
  const previousRoute = useRef(route)
  useLayoutEffect(() => {
    if (previousRoute.current === route) return
    previousRoute.current = route
    // A module receiver belongs to the page that started it. Hand the same
    // continuous session to the persistent assistant when that page leaves.
    if (handsFree.current) ownerRef.current = 'assistant'
    else stop()
  }, [route])

  useLayoutEffect(() => () => {
    cancel.current?.()
    cancel.current = null
    stopSpeaking()
  }, [])

  function stop() {
    cancel.current?.()
    cancel.current = null
    setRecognizing(false)
    setListening(false)
  }

  function start(owner: Owner) {
    if (cancel.current) return
    ownerRef.current = owner
    setTranscript('')
    stopSpeaking()
    let timer: number | undefined
    let abort: (() => void) | null = null
    let release: (() => void) | undefined
    let startup: number | undefined
    let retries = 0
    let active = true
    cancel.current = () => {
      active = false
      resumeAfterInput.current = null
      window.clearTimeout(timer)
      window.clearTimeout(startup)
      abort?.()
      release?.()
    }
    // End the current utterance before a typed command can trigger narration.
    resumeAfterInput.current = () => {
      if (!release && navigator.locks) return
      setRecognizing(false)
      window.clearTimeout(startup)
      window.clearTimeout(timer)
      abort?.()
      abort = null
      timer = window.setTimeout(listen, 400)
    }
    setListening(true)
    setMessage('')

    function listen() {
      if (!active) return
      if (window.speechSynthesis?.speaking || window.speechSynthesis?.pending) {
        timer = window.setTimeout(listen, 400)
        return
      }
      let heard = false
      let failed = false
      try {
        startup = window.setTimeout(() => {
          if (!active) return
          setMessage('Recognition unavailable. Activate the microphone in Web Navigator.')
          stop()
        }, 15000)
        console.log('[VF-VOICE-DEBUG] useVoiceRecognition calling listenForCommand (SpeechRecognition.start)')
        abort = listenForCommand({
          onStart() {
            console.log('[VF-VOICE-DEBUG] useVoiceRecognition onStart')
            window.clearTimeout(startup)
            if (active && !failed && !heard) setRecognizing(true)
          },
          onInterim(text) {
            if (active && !heard) setTranscript(text)
          },
          onTranscript(phrase) {
            if (!active || heard || failed) return
            setRecognizing(false)
            heard = true
            retries = 0
            setMessage('')
            setTranscript(phrase)
            if (/^stop listening[.!?]*$/i.test(phrase.trim())) {
              stop()
              setMessage('Listening stopped.')
              return
            }
            receivers.current[ownerRef.current]?.(phrase)
          },
          onError(message, code) {
            console.log('[VF-VOICE-DEBUG] useVoiceRecognition onError', { code, message, active })
            if (!active) return
            window.clearTimeout(startup)
            setRecognizing(false)
            failed = true
            setMessage(message)
            if (!handsFree.current || (code !== 'no-speech' && code !== 'network')) stop()
          },
          onEnd() {
            console.log('[VF-VOICE-DEBUG] useVoiceRecognition onEnd', { active, heard, failed })
            if (!active) return
            window.clearTimeout(startup)
            setRecognizing(false)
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
    if (!navigator.locks) return listen()
    // Keep a single owner across same-origin VisualFlow tabs, including restart gaps.
    void navigator.locks.request('visualflow-microphone', { ifAvailable: true }, lock => {
      if (!active) return
      if (!lock) {
        setMessage('Microphone busy in another VisualFlow tab.')
        return stop()
      }
      return new Promise<void>(resolve => {
        release = resolve
        listen()
      })
    }).catch(() => {
      if (active) {
        setMessage('Microphone unavailable. Check browser permissions.')
        stop()
      }
    })
  }

  function beforeManualCommand() {
    if (handsFree.current) resumeAfterInput.current?.()
    else stop()
  }

  return { recognizing, beforeManualCommand, receivers, transcript, clearMessage: () => setMessage(''), continuous, setContinuous, listening, message, start, stop }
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
