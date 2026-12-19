import { MEDIA_SEEK_SECONDS, type MediaCommand } from '../../../../../shared/types/command.types'

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export async function executeMediaCommand(
  media: HTMLMediaElement | null, command: MediaCommand, container?: HTMLElement | null,
  options = { seek: MEDIA_SEEK_SECONDS as number, step: 10 },
): Promise<string> {
  if (!media) throw Error('Please load a media file first.')
  if (media.error) throw Error('This file cannot be played.')
  if (media.readyState < 2) throw Error('Media is still loading.')
  const { action, seconds = options.seek } = command
  switch (action) {
    case 'restart':
    case 'play':
      if (action === 'restart') media.currentTime = 0
      try {
        await media.play()
      } catch {
        throw Error('Playback could not start. Click Play to try again.')
      }
      if (media.paused) throw Error('Playback was interrupted.')
      return 'Playing'
    case 'stop':
    case 'pause':
      media.pause()
      if (action === 'stop') media.currentTime = 0
      return action === 'stop' ? 'Stopped' : 'Paused'
    case 'mute':
    case 'unmute':
      media.muted = action === 'mute'
      return media.muted ? 'Muted' : 'Unmuted'
    case 'seek_forward':
    case 'seek_backward': {
      if (!Number.isFinite(media.duration) || media.duration <= 0) throw Error('Seeking unavailable.')
      if (!Number.isFinite(seconds) || seconds <= 0) throw Error('Invalid seek distance.')
      const forward = action === 'seek_forward'
      const from = media.currentTime
      const to = clamp(from + (forward ? seconds : -seconds), 0, media.duration)
      media.currentTime = to
      return `Skipped ${forward ? 'forward' : 'back'} ${+Math.abs(to - from).toFixed(2)} s`
    }
    case 'volume_up':
    case 'volume_down':
      media.volume = clamp(Math.round(media.volume * 100) + (action === 'volume_up' ? options.step : -options.step), 0, 100) / 100
      if (action === 'volume_up') media.muted = false
      return `Volume ${Math.round(media.volume * 100)}%${media.muted ? ' (muted)' : ''}`
    case 'speed_up':
    case 'speed_down':
    case 'normal_speed':
      media.playbackRate = action === 'normal_speed' ? 1 :
        clamp(media.playbackRate + (action === 'speed_up' ? .25 : -.25), .25, 3)
      return `Speed ${media.playbackRate}×`
    case 'enter_fullscreen':
    case 'exit_fullscreen': {
      const target = container ?? media
      const doc = media.ownerDocument
      if (media.tagName !== 'VIDEO' || !doc.fullscreenEnabled) throw Error('Fullscreen unavailable for this player.')
      const enter = action === 'enter_fullscreen'
      try {
        if (enter && doc.fullscreenElement !== target) await target.requestFullscreen()
        if (!enter && doc.fullscreenElement === target) await doc.exitFullscreen()
      } catch {
        throw Error('Fullscreen blocked. Click the fullscreen control or press Esc to exit.')
      }
      return enter ? 'Fullscreen' : 'Windowed'
    }
  }
}
