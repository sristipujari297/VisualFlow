import type { Command } from '../../../../shared/types/command.types'

const commands = {
  'next page': { module: 'pdf', action: 'next_page' },
  'previous page': { module: 'pdf', action: 'previous_page' },
  'next slide': { module: 'ppt', action: 'next_slide' },
  'previous slide': { module: 'ppt', action: 'previous_slide' },
  'scroll up': { module: 'web', action: 'scroll_up' },
  'scroll down': { module: 'web', action: 'scroll_down' },
  'go back': { module: 'web', action: 'go_back' },
  'go forward': { module: 'web', action: 'go_forward' },
  'skip forward': { module: 'media', action: 'seek_forward' },
  'skip backward': { module: 'media', action: 'seek_backward' },
  play: { module: 'media', action: 'play' },
  pause: { module: 'media', action: 'pause' },
  mute: { module: 'media', action: 'mute' },
  unmute: { module: 'media', action: 'unmute' },
} as const

export function recognizeCommand(
  text: string,
  source: 'voice' | 'manual',
): Command | null {
  const phrase = text.trim().toLowerCase().replace(/[.!?]+$/, '').replace(/\s+/g, ' ')

  if (!Object.prototype.hasOwnProperty.call(commands, phrase)) {
    return null
  }

  return { ...commands[phrase as keyof typeof commands], source }
}