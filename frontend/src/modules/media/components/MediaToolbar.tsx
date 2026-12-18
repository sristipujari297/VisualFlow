import { useSettings } from '../../../services/preferences'
import { useEffect, useReducer } from 'react'
import type { MediaCommand } from '../../../../../shared/types/command.types'
import MediaTimeline from './MediaTimeline'

interface Props {
  media: HTMLMediaElement
  run: (action: MediaCommand['action']) => void
}

export default function MediaToolbar({ media, run }: Props) {
  const { seek } = useSettings()
  const [, refresh] = useReducer(n => n + 1, 0)
  useEffect(() => {
    const events = ['play', 'pause', 'ended', 'volumechange', 'ratechange', 'durationchange']
    events.forEach(name => media.addEventListener(name, refresh))
    document.addEventListener('fullscreenchange', refresh)
    return () => {
      events.forEach(name => media.removeEventListener(name, refresh))
      document.removeEventListener('fullscreenchange', refresh)
    }
  }, [media])

  function button(action: MediaCommand['action'], label: string, path: string, disabled = false) {
    return (
      <button type="button" title={label} aria-label={label} onClick={() => run(action)} disabled={disabled}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
          <path d={path} />
        </svg>
      </button>
    )
  }
  const seekable = Number.isFinite(media.duration) && media.duration > 0
  return (
    <div className="media-controls">
      <MediaTimeline media={media} />
      <div className="media-tools">
        {button('seek_backward', `Back ${seek} seconds`, 'M12 5L3 12L12 19ZM21 5L12 12L21 19Z', !seekable)}
        {media.paused ? button('play', 'Play', 'M6 3L20 12L6 21Z') : button('pause', 'Pause', 'M8 4V20M16 4V20')}
        {button('seek_forward', `Forward ${seek} seconds`, 'M3 5L12 12L3 19ZM12 5L21 12L12 19Z', !seekable)}
        {button('stop', 'Stop', 'M5 5H19V19H5Z')}
        {button('restart', 'Restart', 'M3 4V10H9M3 10A9 9 0 1 1 5 18')}
        {media.muted ? button('unmute', 'Unmute', 'M2 9H6L12 4V20L6 15H2ZM16 9L22 15M16 15L22 9')
          : button('mute', 'Mute', 'M2 9H6L12 4V20L6 15H2ZM16 8Q20 12 16 16M19 5Q25 12 19 19')}
        <input type="range" aria-label="Volume" title="Volume" min="0" max="100"
          value={Math.round(media.volume * 100)} onChange={event => {
            media.volume = event.currentTarget.valueAsNumber / 100
            media.muted = false
          }} />
        <span>{Math.round(media.volume * 100)}%</span>
        <select aria-label="Playback speed" title="Playback speed" value={media.playbackRate}
          onChange={event => { media.playbackRate = Number(event.currentTarget.value) }}>
          {Array.from({ length: 12 }, (_, i) => (i + 1) / 4).map(rate =>
            <option key={rate} value={rate}>{rate}×</option>)}
        </select>
        {media.tagName === 'VIDEO' && document.fullscreenEnabled && (document.fullscreenElement
          ? button('exit_fullscreen', 'Exit fullscreen', 'M3 8H8V3M16 3V8H21M3 16H8V21M16 21V16H21')
          : button('enter_fullscreen', 'Enter fullscreen', 'M3 8V3H8M16 3H21V8M3 16V21H8M16 21H21V16'))}
      </div>
    </div>
  )
}
