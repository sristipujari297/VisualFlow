import { executeMediaCommand } from '../../../frontend/src/modules/media/actions/MediaActions'
import { COMMAND_ACTIONS } from '../../../shared/types/command.types'
import type { WebRequest, WebResult } from '../../../shared/types/webControl'

function findPlayer() {
  const candidates = Array.from(document.querySelectorAll<HTMLMediaElement>('video, audio'))
    .filter(el => !el.closest('[data-visualflow-root], [data-visualflow-panel], #visualflow-floating-panel'))
    .map(el => {
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      const width = Math.max(0, Math.min(innerWidth, rect.right) - Math.max(0, rect.left))
      const height = Math.max(0, Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top))
      const area = style.visibility === 'visible' && style.opacity !== '0' ? width * height : 0
      return { el, area, playing: Number(!el.paused && !el.ended) }
    }).filter(item => item.playing || item.area)
  candidates.sort((a, b) => b.playing - a.playing || b.area - a.area)
  return candidates[0]?.el
}

export async function controlMedia(request: WebRequest): Promise<WebResult> {
  const action = COMMAND_ACTIONS.media.find(key => key === request.action)
  if (!action) return { success: false, feedback: 'Unsupported webpage action.' }
  const player = findPlayer()
  if (!player) return { success: false, feedback: 'No accessible media found. Embedded players may be unavailable.' }
  try {
    const speed = player.playbackRate
    const volume = player.volume
    const time = player.currentTime
    const feedback = await executeMediaCommand(player, {
      module: 'media', source: 'manual', action, seconds: request.seconds,
    })
    if (!player.isConnected || (action === 'pause' && !player.paused)) {
      return { success: false, feedback: 'Playback change was not confirmed.' }
    }
    if ((action === 'mute' && !player.muted) || (action === 'unmute' && player.muted)) {
      return { success: false, feedback: 'This player did not accept the mute change.' }
    }
    if ((action === 'speed_up' && player.playbackRate <= speed) ||
        (action === 'speed_down' && player.playbackRate >= speed) ||
        (action === 'normal_speed' && player.playbackRate !== 1)) {
      return { success: false, feedback: 'Speed unchanged or at its limit. ' + feedback }
    }
    if ((action === 'volume_up' && player.volume <= volume) ||
        (action === 'volume_down' && player.volume >= volume)) {
      return { success: false, feedback: 'Volume unchanged or at its limit. ' + feedback }
    }
    if ((action === 'seek_forward' && player.currentTime <= time) ||
        (action === 'seek_backward' && player.currentTime >= time)) {
      return { success: false, feedback: 'Cannot skip further or seeking is unavailable.' }
    }
    return { success: true, feedback }
  } catch (error) {
    return { success: false, feedback: error instanceof Error ? error.message : 'Media control unavailable.' }
  }
}
