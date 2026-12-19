import type { Command, MediaCommand } from '../../../../shared/types/command.types'

const commands = {
  'next page': { module: 'pdf', action: 'next_page' },
  'previous page': { module: 'pdf', action: 'previous_page' },
  'next slide': { module: 'ppt', action: 'next_slide' },
  'previous slide': { module: 'ppt', action: 'previous_slide' },
  'scroll up': { module: 'web', action: 'scroll_up' },
  'scroll down': { module: 'web', action: 'scroll_down' },
  'go back': { module: 'web', action: 'go_back' },
  'go forward': { module: 'web', action: 'go_forward' },
} as const

const aliases: Record<MediaCommand['action'], string[]> = {
  play: ['play', 'play video', 'play music', 'resume', 'resume video', 'continue playing'],
  pause: ['pause', 'pause video', 'pause music'],
  stop: ['stop', 'stop video', 'stop playback'],
  restart: ['restart', 'restart video', 'play from beginning', 'start over'],
  seek_forward: ['skip forward', 'forward', 'fast forward'],
  seek_backward: ['skip backward', 'rewind'],
  volume_up: ['increase volume', 'volume up', 'louder'],
  volume_down: ['decrease volume', 'volume down', 'lower volume', 'quieter'],
  mute: ['mute', 'mute video', 'mute audio'],
  unmute: ['unmute', 'unmute video', 'unmute audio'],
  speed_up: ['increase speed', 'speed up', 'play faster'],
  speed_down: ['decrease speed', 'slow down', 'play slower'],
  normal_speed: ['normal speed', 'reset speed'],
  enter_fullscreen: ['fullscreen', 'full screen', 'enter fullscreen', 'enter full screen'],
  exit_fullscreen: ['exit fullscreen', 'exit full screen'],
}

const media = new Map<string, MediaCommand['action']>()
for (const action of Object.keys(aliases) as MediaCommand['action'][]) {
  for (const phrase of aliases[action]) media.set(phrase, action)
}

export function recognizeCommand(text: string, source: 'voice' | 'manual'): Command | null {
  const phrase = text.toLowerCase().replace(/[.,!?;:]+/g, ' ').trim().replace(/\s+/g, ' ')
  if (Object.prototype.hasOwnProperty.call(commands, phrase)) {
    return { ...commands[phrase as keyof typeof commands], source }
  }
  const seek = /^(skip forward|forward|rewind|go back) (10|ten) seconds$/.exec(phrase)
  if (seek) {
    const action = seek[1].endsWith('forward') ? 'seek_forward' : 'seek_backward'
    return { module: 'media', action, seconds: 10, source }
  }
  const action = media.get(phrase)
  return action ? { module: 'media', action, source } : null
}
