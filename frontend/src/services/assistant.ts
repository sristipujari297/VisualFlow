import { preferences, save } from './preferences'
import { speakText, stopSpeaking } from '../inputs/voice/TextToSpeech'

export const pages = { overview: 'Dashboard', media: 'Media', search: 'Smart Search', settings: 'Settings' }
export type Page = keyof typeof pages
export function currentPage(): Page {
  const hash = window.location.hash.slice(1)
  return hash === 'media' || hash === 'settings' || hash === 'search' ? hash : 'overview'
}
const help = {
  overview: 'Open Media, Smart Search or Settings. Preview a command or try Next slide on the test presentation.',
  media: 'Load a file. Say play, pause, stop, restart, mute, unmute, volume up or down, forward, rewind, speed up, slow down, normal speed or enter or exit fullscreen.',
  search: 'Say Search Google for trees, Find videos about React, Find unread emails, Find PDFs in Drive, or Find photos of beaches. Choose a service for plain queries.',
  settings: 'Choose language, voice, accessibility, playback and privacy preferences. Select Test microphone to issue a command.',
}
export function assist(text: string): string | null {
  const phrase = text.trim().toLowerCase().replace(/[.!?,]+$/, '').replace(/\s+/g, ' ')
  const page = currentPage()
  for (const [key, label] of Object.entries(pages)) {
    if (phrase === 'open ' + label.toLowerCase()) {
      if (key === page) return 'You are already on the ' + label + ' page.'
      if (page === 'media' && window.document?.querySelector('.media-stage video, .media-stage audio') &&
        !window.confirm('Leaving Media will unload your file. Open ' + label + '?')) {
        return 'Staying on Media.'
      }
      window.location.hash = key
      return 'Opening ' + label + '.'
    }
  }
  if (phrase === 'stop speaking') {
    stopSpeaking()
    return 'Speech stopped.'
  }
  if (/^(enable|disable) voice feedback$/.test(phrase)) {
    stopSpeaking()
    save({ spoken: phrase.startsWith('enable') })
    return preferences().spoken ? 'Voice feedback enabled.' : 'Voice feedback disabled.'
  }
  if (!['help','what can i say','show available commands','read available commands',
    'how do i use this page','what can you do','where am i'].includes(phrase)) return null
  const message = phrase === 'where am i' ? 'You are currently on the ' + pages[page] + ' page.' : help[page]
  if ((preferences().spoken || phrase === 'read available commands') && !speakText(message)) {
    return message + ' Speech synthesis unavailable.'
  }
  return message
}
