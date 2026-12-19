import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useVoiceRecognition } from '../../hooks/useVoiceRecognition'
import { assist, pages, type Page } from '../../services/assistant'
import { useSettings } from '../../services/preferences'
import { speakText, stopSpeaking } from '../../inputs/voice/TextToSpeech'
import { recognizeCommand } from '../../inputs/voice/CommandRecognizer'
import { recognizeSearch, type SearchIntent } from '../../inputs/voice/IntentProcessor'
import { openSearch, searchUrl, photosGuidance, copyPhotoQuery } from '../../services/search'
import { interactionEngine } from '../../interaction/InteractionEngine'
import './FloatingAssistant.css'

const suggestions: Record<Page, string[]> = {
  overview: ['Open media', 'Open smart search', 'Open settings'],
  media: ['Play video', 'Pause video', 'Rewind', 'Increase volume', 'Speed up'],
  search: ['Google machine learning', 'Find videos about React', 'Find unread emails',
    'Find PDFs in Drive', 'Find photos of beaches'],
  settings: ['How do I use this page', 'Enable voice feedback', 'Disable voice feedback'],
}

function Microphone() {
  return <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" fill="none" aria-hidden="true">
    <rect x="8" y="2" width="8" height="13" rx="4" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6" />
  </svg>
}

export default function FloatingAssistant({ page }: { page: Page }) {
  const prefs = useSettings()
  const [open, setOpen] = useState(false)
  const [response, setResponse] = useState('')
  const [processing, setProcessing] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!open) return
    const update = () => setSpeaking(Boolean(window.speechSynthesis?.speaking))
    update()
    const timer = window.setInterval(update, 200)
    return () => window.clearInterval(timer)
  }, [open])
  const [link, setLink] = useState<SearchIntent | null>(null)
  const [target, setTarget] = useState<Element>(document.body)
  const launcher = useRef<HTMLButtonElement>(null)
  const activate = useRef<HTMLButtonElement>(null)
  const sequence = useRef(0)
  const mic = useVoiceRecognition(text => void execute(text, 'voice'), 'assistant')

  useEffect(() => {
    const move = () => setTarget(document.fullscreenElement ?? document.body)
    document.addEventListener('fullscreenchange', move)
    return () => document.removeEventListener('fullscreenchange', move)
  }, [])

  function close() {
    if (!mic.continuous) mic.stop()
    setOpen(false)
    launcher.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    activate.current?.focus()
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [open, mic.continuous])

  async function execute(raw: string, source: 'voice' | 'manual') {
    mic.clearMessage()
    const text = raw.trim()
    const request = ++sequence.current
    setLink(null)
    setProcessing(false)
    setFailed(false)
    if (/^stop listening[.!?]*$/i.test(text)) {
      mic.stop()
      return setResponse('Listening stopped.')
    }
    if (source === 'manual' && mic.listening) mic.beforeManualCommand()
    const answer = assist(text)
    if (answer) return setResponse(answer)
    const search = recognizeSearch(text, source)
    if (search) {
      setLink(search)
      if (search.service === 'Google Photos') {
        if (prefs.spoken) speakText(photosGuidance)
        return setResponse(photosGuidance)
      }
      return setResponse(
        openSearch(search) ? 'Search link sent to a new tab.' : 'Use Open Results to continue.')
    }
    const command = recognizeCommand(text, source)
    function reply(message: string) {
      if (sequence.current !== request) return
      setResponse(message)
      if (prefs.spoken) speakText(message)
    }
    if (command?.module !== 'media') return reply('Try Help for available commands.')
    if (page !== 'media') return reply('Open Media and load a video or audio file first.')
    try {
      setProcessing(true)
      const result = await interactionEngine.dispatch(command)
      if (result === 'handled') {
        reply(command.action === 'pause' ? 'Playback paused.' :
          command.action === 'play' ? 'Playing.' : 'Applied ' + command.action.replace(/_/g, ' ') + '.')
      } else if (result === 'busy' || result === 'duplicate') {
        reply(result === 'busy' ? 'Another action is in progress.' : 'Repeated command ignored.')
      } else reply('Please load a video or audio file and wait until it is ready.')
    } catch (error) {
      if (request === sequence.current) setFailed(true)
      reply(error instanceof Error ? error.message : 'Unable to control playback.')
    } finally {
      if (request === sequence.current) setProcessing(false)
    }
  }

  const error = failed || (mic.message && mic.message !== 'Listening stopped.')
  const state = error ? 'Error' : speaking ? 'Speaking' : processing ? 'Processing' :
    mic.listening ? 'Listening' : 'Idle'

  return createPortal(
    <aside className="vf-assistant" aria-label="Voice Assistant" data-listening={mic.listening} data-state={state}>
      {open && <section id="vf-panel" role="dialog" aria-labelledby="vf-title">
        <header>
          <h2 id="vf-title">VisualFlow Assistant</h2>
          <button aria-label="Minimise assistant" onClick={close}>×</button>
        </header>
        <div className="vf-mic-row">
          <button ref={activate} aria-pressed={mic.listening}
            onClick={mic.listening ? mic.stop : () => { setResponse(''); setFailed(false); setLink(null); mic.start() }}>
            <Microphone /> {mic.listening ? 'Stop listening' : 'Start listening'}
          </button>
          <span role="status">{state}</span>
          {state === 'Listening' && <span className="vf-wave" aria-hidden="true"><i/><i/><i/><i/><i/></span>}
        </div>
        <div className="vf-options">
        <label><input type="checkbox" role="switch" checked={mic.continuous}
          onChange={e => mic.setContinuous(e.target.checked)} /> Hands-free</label>
        <button onClick={stopSpeaking}>Stop speaking</button>
        </div>
        {prefs.transcript && mic.transcript && <p className="vf-heard">Heard “{mic.transcript}”</p>}
        <div role="status" className="vf-response">
          {mic.message || response || 'How can I help on ' + pages[page] + '?'}
          {link && <div>
            {link.service === 'Google Photos' && <>
              <p><strong>{link.query}</strong></p>
              <button onClick={async () => {
                const id = sequence.current
                const notice = await copyPhotoQuery(link.query)
                if (sequence.current === id) setResponse(notice)
              }}>Copy Query</button>
            </>}
            <a href={searchUrl(link)} target="_blank" rel="noopener noreferrer">
              {link.service === 'Google Photos' ? 'Open Google Photos' : 'Open Results'} ↗
            </a>
          </div>}
        </div>
        <div className="vf-chips">{suggestions[page].map(text =>
          <button key={text} onClick={() => void execute(text, 'manual')}>{text}</button>)}</div>
        <form onSubmit={event => {
          event.preventDefault()
          void execute(String(new FormData(event.currentTarget).get('command')), 'manual')
          event.currentTarget.reset()
        }}>
          <input name="command" aria-label="Assistant command" placeholder="Type a command" required />
          <button>Run</button>
        </form>
      </section>}
      <button className="vf-launch" ref={launcher} title="Voice Assistant" aria-label="Voice Assistant"
        aria-expanded={open} aria-controls={open ? 'vf-panel' : undefined}
        onClick={() => open ? close() : setOpen(true)}>
        <Microphone />
      </button>
      {!open && mic.listening && <button className="vf-live" onClick={mic.stop}>Listening · Stop</button>}
    </aside>, target)
}
