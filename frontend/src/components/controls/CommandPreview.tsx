import { recognizeSearch } from '../../inputs/voice/IntentProcessor'
import { useEffect, useState } from 'react'
import { recognizeCommand } from '../../inputs/voice/CommandRecognizer'
import { useVoiceRecognition } from '../../hooks/useVoiceRecognition'
import { useAssist } from '../../services/assistant'
import { useSettings } from '../../services/preferences'
import { buildYouTubeSearchUrl } from '../../services/youtubeSearch'
import { speakText } from '../../inputs/voice/TextToSpeech'
import type { Command } from '../../../../shared/types/command.types'
import { InteractionEngine } from '../../interaction/InteractionEngine'


export default function CommandPreview() {
  const assist = useAssist()
  const [feedback, setFeedback] = useState('')
  const [transcript, setTranscript] = useState('')
  const [youtubeUrl, setYouTubeUrl] = useState<string | null>(null)
  const prefs = useSettings()
  const mic = useVoiceRecognition(phrase => {
    setTranscript(phrase)
    previewCommand(phrase, 'voice')
  })
  const isListening = mic.listening
  const [pendingCommand, setPendingCommand] = useState<Command | null>(null)
  const [interactionEngine] = useState(() => new InteractionEngine())
  const [testSlide, setTestSlide] = useState(1)

useEffect(() => {
  const release = interactionEngine.registerHandler('ppt', (command) => {
    if (command.module !== 'ppt') return

    const direction = command.action === 'next_slide' ? 1 : -1
    setTestSlide((current) => Math.min(3, Math.max(1, current + direction)))
  })
  return () => { release(); interactionEngine.setActiveModule(null) }
}, [interactionEngine])

  function previewCommand(phrase: string, source: 'voice' | 'manual') {
   setPendingCommand(null)
    const answer = assist(phrase)
    if (answer) {
      setYouTubeUrl(null)
      setFeedback(answer)
      return
    }
    const search = recognizeSearch(phrase, source)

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
        <button type="button" onClick={isListening ? mic.stop : () => {
          setTranscript('')
          setFeedback('')
          setYouTubeUrl(null)
          mic.start()
        }}>
          {isListening ? 'Listening · Stop' : 'Speak command'}
        </button>
      </form>

      <div role="status">
        {mic.message && <p>{mic.message}</p>}
        {prefs.transcript && transcript && <p>Heard “{transcript}”</p>}
        {prefs.feedback && feedback && <p>{feedback}</p>}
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