import { parseSpokenNumber, recognizeDocumentCommand } from './documentCommands'
import { COMMAND_ACTIONS, type Command, type MediaCommand, type WebCommand } from '../../../../shared/types/command.types'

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

const webPhrases: Record<string, WebCommand['action']> = {
  'scroll left': 'scroll_left', 'scroll right': 'scroll_right', 'move down': 'scroll_down', 'move up': 'scroll_up',
  'previous webpage': 'go_back', 'next webpage': 'go_forward', 'refresh page': 'reload', 'reload page': 'reload',
  'open new tab': 'new_tab', 'new tab': 'new_tab', 'next tab': 'next_tab', 'previous tab': 'previous_tab',
  'first tab': 'first_tab', 'last tab': 'last_tab', 'close current tab': 'close_tab', 'close tab': 'close_tab',
  'confirm close': 'confirm_close', 'confirm close tab': 'confirm_close', 'cancel close': 'cancel_close',
  'cancel': 'cancel_close', 'reopen closed tab': 'reopen_tab',
  'increase playback speed': 'speed_up', 'decrease playback speed': 'speed_down',
}

export function recognizeCommand(text: string, source: 'voice' | 'manual',
  context?: 'web' | 'assistant' | 'documents' | 'pdf' | 'ppt'): Command | null {
  if (context === 'web') {
    const phrase = text.toLowerCase().trim().replace(/[.,!?]+$/, '').replace(/\s+/g, ' ')
    const tab = /^(switch to|select) tab(?: (.*))?$/.exec(phrase)
    if (tab) return { module: 'web', source, action: tab[1] === 'select' ? 'select_tab' : 'switch_tab',
      target: parseSpokenNumber(tab[2] ?? '') }
    const edge = /^(?:scroll|go) to (?:the )?(top|bottom)$/.exec(phrase)
    if (edge) return { module: 'web', source, action: edge[1] === 'top' ? 'scroll_top' : 'scroll_bottom' }
    if (Object.prototype.hasOwnProperty.call(webPhrases, phrase)) {
      return { module: 'web', source, action: webPhrases[phrase] }
    }
    const base = recognizeCommand(text, source, 'assistant')
    if (base?.module !== 'media') return base
    const action = COMMAND_ACTIONS.web.find(value => value === base.action)
    return action ? { module: 'web', source, action, seconds: base.seconds } : null
  }
  if (context) {
    const document = recognizeDocumentCommand(text, source, context === 'assistant' ? undefined : context)
    if (document) return document
  }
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
