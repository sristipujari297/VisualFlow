import { useSettings } from '../../services/preferences'
import { Play } from 'lucide-react'
import AccountDropdown from '../../components/common/AccountDropdown'
import MediaToolbar from './components/MediaToolbar'
import { useVoiceRecognition } from '../../hooks/useVoiceRecognition'
import { useMediaCommands } from './useMediaCommands'
import { useRef, useState } from 'react'
import MediaPlayer from './components/MediaPlayer'
import { mediaKind } from './services/MediaService'
import './MediaPage.css'

export default function MediaPage() {
  const prefs = useSettings()
  const input = useRef<HTMLInputElement>(null)
  const mediaRef = useRef<HTMLMediaElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [status, setStatus] = useState<'empty' | 'loading' | 'ready' | 'error'>('empty')
  const [dragging, setDragging] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const [ready, setReady] = useState<HTMLMediaElement | null>(null)
  const [version, setVersion] = useState(0)
  const commands = useMediaCommands(mediaRef, panel, ready)
  const voice = useVoiceRecognition(phrase => commands.submit(phrase, 'voice'))
  const kind = file && mediaKind(file)

  function select(next: File | null) {
    if (file || !voice.continuous) voice.stop()
    commands.clear()
    setReady(null)
    setVersion(v => v + 1)
    setFile(next)
    setStatus(!next ? 'empty' : mediaKind(next) ? 'loading' : 'error')
  }

  return (
    <main className="media-page">
      <header className="dashboard-header" style={{ marginBottom: '1.5rem' }}>
        <div className="dashboard-header__top">
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div
              style={{
                width: '3.5rem',
                height: '3.5rem',
                borderRadius: '1.1rem',
                background: 'linear-gradient(145deg, #FAF3F6 0%, #F3E5EC 100%)',
                border: '1px solid rgba(255,255,255,0.9)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--burgundy)',
                flexShrink: 0,
              }}
              aria-hidden="true"
            >
              <Play size={24} strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="dashboard-title">
                Media <span className="dashboard-title__accent">Player</span>
              </h1>
              <p className="dashboard-subtitle">
                Play video and audio from your device. Your files stay on this computer.
              </p>
            </div>
          </div>
          <div className="header-actions">
            <AccountDropdown />
          </div>
        </div>
      </header>
      <input
        hidden
        ref={input}
        type="file"
        accept="video/*,audio/*,.mp4,.webm,.mp3,.wav"
        onChange={({ currentTarget }) => {
          const next = currentTarget.files?.[0]
          if (next) select(next)
          currentTarget.value = ''
        }}
      />
      <section
        ref={panel}
        aria-label="Media player"
        className={dragging ? 'media-panel is-dragging' : 'media-panel'}
        onDragOver={event => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={event => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={event => {
          event.preventDefault()
          setDragging(false)
          const next = event.dataTransfer.files[0]
          if (next) select(next)
        }}
      >
        {!file ? (
          <button type="button" className="media-drop" onClick={() => input.current?.click()}>
            <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="4" y="9" width="40" height="30" rx="7" />
              <path d="M20 17v14l11-7z" fill="currentColor" strokeLinejoin="round" />
            </svg>
            <strong>Drop a video or audio file here</strong>
            <span>MP4, WebM, MP3, WAV and other supported formats</span>
            <span className="media-choose">Choose file</span>
          </button>
        ) : (
          <>
            <div className="media-stage">
              {kind === 'audio' && ready && <strong className="media-track">{file.name}</strong>}
              {status === 'error' ? (
                <p role="alert">This file cannot be played. Try another audio or video file in a format your browser supports.</p>
              ) : kind && (
                <MediaPlayer
                  file={file}
                  kind={kind}
                  mediaRef={mediaRef}
                  key={version}
                  nativeControls={!ready}
                  onReady={() => {
                    if (!ready && mediaRef.current) mediaRef.current.playbackRate = prefs.speed
                    setReady(mediaRef.current)
                    setStatus('ready')
                  }}
                  onError={() => {
                    voice.stop()
                    setReady(null)
                    setStatus('error')
                  }}
                />
              )}
            </div>
            {ready && <MediaToolbar media={ready} run={commands.run} />}
            <div className="media-footer">
              <div>
                <strong>{file.name}</strong>
                <span role="status">{status === 'loading' ? 'Loading…' : status === 'ready' ? 'Ready' : ''}</span>
              </div>
              <button type="button" onClick={() => input.current?.click()}>Change file</button>
              <button type="button" onClick={() => select(null)}>Remove</button>
            </div>
          </>
        )}
        <div className="media-commands">
          <form onSubmit={event => {
            event.preventDefault()
            voice.stop()
            commands.submit(String(new FormData(event.currentTarget).get('phrase') ?? ''), 'manual')
          }}>
            <button type="button" aria-pressed={voice.listening}
              onClick={voice.listening ? voice.stop : voice.start}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="9" y="2" width="6" height="13" rx="3" />
                <path d="M5 11a7 7 0 0014 0M12 18v4M8 22h8" />
              </svg>
              {voice.listening ? 'Listening · Stop' : 'Speak'}
            </button>
            <input name="phrase" aria-label="Media command" placeholder="Try “play video”" />
            <button>Execute</button>
          </form>
          <label><input type="checkbox" checked={voice.continuous} disabled={voice.listening}
            onChange={event => voice.setContinuous(event.target.checked)} /> Hands-free listening</label>
          <div role="status">
            {voice.message && <div>{voice.message}</div>}
            {prefs.transcript && commands.last && <strong>{commands.last} · </strong>}
            {prefs.feedback && commands.feedback}
          </div>
          <details>
            <summary>Supported commands</summary>
            Play · Pause · Stop · Restart · Skip forward · Rewind · Forward 10 seconds · Rewind 10 seconds ·
            Volume up · Volume down · Mute · Unmute · Speed up · Slow down · Normal speed ·
            Enter fullscreen · Exit fullscreen
          </details>
        </div>
      </section>
    </main>
  )
}
