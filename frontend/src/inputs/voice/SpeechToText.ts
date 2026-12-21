import { preferences } from '../../services/preferences'
interface SpeechRecognitionSession {
  lang: string
  continuous: boolean
  interimResults: boolean
  onstart: (() => void) | null
  onresult: ((event: {
    results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>
  }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  abort(): void
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionSession

export function listenForCommand(callbacks: {
  onStart?: () => void
  onInterim?: (text: string) => void
  onTranscript: (transcript: string) => void
  onError: (message: string, code?: string) => void
  onEnd: () => void
}): (() => void) | null {
  const browser = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
  const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition

  if (!Recognition) {
    callbacks.onError('Speech recognition is unavailable in this browser.')
    return null
  }

  const recognition = new Recognition()
  recognition.lang = preferences().language
  recognition.continuous = false
  recognition.interimResults = Boolean(callbacks.onInterim)

  recognition.onstart = callbacks.onStart ?? null
  recognition.onresult = (event) => {
    const transcript = event.results[0]?.[0]?.transcript.trim()
    if (!transcript) return
    if (event.results[0]?.isFinal === false) callbacks.onInterim?.(transcript)
    else callbacks.onTranscript(transcript)
  }

  recognition.onerror = ({ error }) => {
    if (error === 'not-allowed' || error === 'service-not-allowed') {
      callbacks.onError('Microphone access was blocked. Check your browser permissions.')
    } else if (error === 'no-speech') {
      callbacks.onError('No speech detected. Try again.', error)
    } else {
      callbacks.onError(`Speech recognition failed (${error}). Try again.`, error)
    }
  }

  recognition.onend = callbacks.onEnd

  try {
    recognition.start()
  } catch {
    callbacks.onError('Could not start speech recognition. Try again.')
    return null
  }

  return () => {
    recognition.onstart = null
    recognition.onresult = null
    recognition.onerror = null
    recognition.onend = null
    recognition.abort()
  }
}