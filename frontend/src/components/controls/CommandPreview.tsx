import { recognizeSearch } from '../../inputs/voice/IntentProcessor'
import { useEffect, useRef, useState } from 'react'
import { recognizeCommand } from '../../inputs/voice/CommandRecognizer'
import { listenForCommand } from '../../inputs/voice/SpeechToText'
import { buildYouTubeSearchUrl } from '../../services/youtubeSearch'
import { speakText, stopSpeaking } from '../../inputs/voice/TextToSpeech'
import type { Command } from '../../../../shared/types/command.types'
import { interactionEngine } from '../../interaction/InteractionEngine'


export default function CommandPreview() {
  const [feedback, setFeedback] = useState('')
  const [transcript, setTranscript] = useState('')
  const [youtubeUrl, setYouTubeUrl] = useState<string | null>(null)
  const [isListening, setIsListening] = useState(false)
  const cancelListening = useRef<(() => void) | null>(null)

  const [pendingCommand, setPendingCommand] = useState<Command | null>(null)
const [testSlide, setTestSlide] = useState(1)

useEffect(() => {
  return interactionEngine.registerHandler('ppt', (command) => {
    if (command.module !== 'ppt') return

    const direction = command.action === 'next_slide' ? 1 : -1
    setTestSlide((current) => Math.min(3, Math.max(1, current + direction)))
  })
}, [])

  useEffect(() => {
    return () => cancelListening.current?.()
  }, [])

  function previewCommand(phrase: string, source: 'voice' | 'manual') {
   setPendingCommand(null)
    const search = recognizeSearch(phrase)

  setYouTubeUrl(
    search?.service === 'YouTube' ? buildYouTubeSearchUrl(search.query) : null,
  )

  if (search) {
    setFeedback(`${search.service} → Search for “${search.query}”`)
    return
  }

  const command = recognizeCommand(phrase, source)
  setPendingCommand(command)

  if (!command) {
    setFeedback('Command not recognized. Try “next slide” or “search Gmail for invoices”.')
    return
  }

  const moduleLabels = { pdf: 'PDF', ppt: 'PPT', web: 'Web', media: 'Media' }
  const actionLabel = command.action.replace(/_/g, ' ')
  const readableAction = actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)

  setFeedback(`${moduleLabels[command.module]} → ${readableAction}`)
}

  function startListening() {
    if (cancelListening.current) return

    stopSpeaking()
    setTranscript('')
    setFeedback('')
    setYouTubeUrl(null)

    const cancel = listenForCommand({
      onTranscript: (phrase) => {
        setTranscript(phrase)
        previewCommand(phrase, 'voice')
      },
      onError: setFeedback,
      onEnd: () => {
        cancelListening.current = null
        setIsListening(false)
      },
    })

    cancelListening.current = cancel
    setIsListening(cancel !== null)
  }

  return (
    <section aria-labelledby="command-preview-heading">
      <h2 id="command-preview-heading">Command preview</h2>

      <form
        onSubmit={(event) => {
        event.preventDefault()
         const fields = new FormData(event.currentTarget)
        setTranscript('')
        previewCommand(String(fields.get('command') ?? ''), 'manual')
      }}
      >
        <label htmlFor="command-input">Type a command</label>
        <input
          id="command-input"
          name="command"
          type="text"
          placeholder="e.g. Next slide"
          required
        />
        <button type="submit" disabled={isListening}>Preview command</button>
        <button type="button" onClick={startListening} disabled={isListening}>
          {isListening ? 'Listening…' : 'Speak command'}
        </button>
      </form>

      <div role="status">
        {transcript && <p>Heard “{transcript}”</p>}
        {feedback && <p>{feedback}</p>}
      </div>

      <p aria-live="polite">Test presentation: slide {testSlide} / 3</p>

      {pendingCommand?.module === 'ppt' && (
      <button
      type="button"
      disabled={isListening}
      onClick={() => {
  interactionEngine.setActiveModule('ppt')
  void interactionEngine.dispatch(pendingCommand)
}}
    
  >
    Run on test slides
  </button>
)}

      {feedback && (
      <button
      type="button"
      disabled={isListening}
      onClick={() => {
      const started = speakText(feedback.replace(' → ', '. '))

      if (!started) {
        setFeedback(`${feedback} Speech playback is unavailable in this browser.`)
          }
       }}
    >
    Read result aloud
      </button>
  )}

      {youtubeUrl && (
  <a href={youtubeUrl} target="_blank" rel="noopener noreferrer">
    Open YouTube results (opens in a new tab)
  </a>
)}

    </section>
  )
}