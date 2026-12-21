import { useLocation, useNavigate } from 'react-router-dom'
import { preferences, save } from './preferences'
import { speakText, stopSpeaking } from '../inputs/voice/TextToSpeech'

export const pages = {
  overview: 'Dashboard', media: 'Media', search: 'Smart Search', settings: 'Settings',
  documents: 'Documents', web: 'Web Navigator', setup: 'Setup', calibration: 'Calibration',
  tracking: 'Head Tracking Test',
}
export type Page = keyof typeof pages
export type DocumentState = { viewer: 'presentation' | 'PDF viewer' | null }
const paths = {
  overview: '/dashboard', media: '/dashboard#media', search: '/dashboard#search',
  settings: '/dashboard#settings', documents: '/documents', web: '/web',
  setup: '/setup', calibration: '/calibration', tracking: '/head-tracking-test',
}

export function currentPage(location: Pick<Location, 'hash' | 'pathname'> = window.location): Page {
  const path = (location.pathname || '/dashboard').replace(/\/+$/, '').toLowerCase()
  const route = path === '/dashboard' ? path + location.hash : path
  return (Object.keys(paths) as Page[]).find(key => paths[key] === route) ?? 'overview'
}

export function useAssist(documentState?: DocumentState) {
  const navigate = useNavigate()
  const page = currentPage(useLocation())
  return (text: string) => assist(text, navigate, page, documentState)
}

const help = {
  documents: 'Choose a PDF or PPTX file in Documents and open it with the viewer controls.',
  web: 'Focus an external webpage in this window or say Select tab three. Try scroll down, go back, reload page, next tab, switch to tab two, play video, pause video or mute. Say Close current tab then Confirm close or Cancel.',
  setup: 'Choose your input preferences on the Setup page.',
  calibration: 'Follow the on-screen steps to calibrate your controls.',
  tracking: 'Use the on-screen controls to test head tracking.',
  overview: 'Open Documents, Web Navigator, Media, Smart Search or Settings. Preview a command or try Next slide on the test presentation.',
  media: 'Load a file. Say play, pause, stop, restart, mute, unmute, volume up or down, forward, rewind, speed up, slow down, normal speed or enter or exit fullscreen.',
  search: 'Say Search Google for trees, Find videos about React, Find unread emails, Find PDFs in Drive, or Find photos of beaches. Choose a service for plain queries.',
  settings: 'Choose language, voice, accessibility, playback and privacy preferences. Select Test microphone to issue a command.',
}
export function assist(text: string, navigate?: (path: string) => void,
  page = currentPage(), documentState?: DocumentState): string | null {
  const phrase = text.trim().toLowerCase().replace(/[.!?,]+$/, '').replace(/\s+/g, ' ')
  const viewer = phrase === 'open pdf viewer' ? 'PDF viewer' :
    phrase === 'open presentation' ? 'presentation' : null
  const key = viewer ? 'documents' : (Object.keys(pages) as Page[]).find(
    item => phrase === 'open ' + pages[item].toLowerCase())
  if (key) {
    const label = pages[key]
    const select = viewer === 'presentation' ? 'Choose a PPTX file in Documents.' : 'Choose a PDF file in Documents.'
    if (key === page) {
      if (viewer && viewer !== documentState?.viewer) {
        return documentState?.viewer ? 'Close the current viewer first. ' + select : select
      }
      return 'You are already on the ' + (viewer ?? label) + ' page.'
    }
    if (page === 'media' && window.document?.querySelector('.media-stage video, .media-stage audio') &&
      !window.confirm('Leaving Media will unload your file. Open ' + label + '?')) return 'Staying on Media.'
    if (page === 'documents' && documentState &&
      !window.confirm('Leaving Documents will unload your file. Open ' + label + '?')) return 'Staying on Documents.'
    if (!navigate) return 'Navigation is unavailable.'
    navigate(paths[key])
    return viewer ? select : 'Opening ' + label + '.'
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
  const viewerName = page === 'documents' && documentState?.viewer
  const unit = viewerName === 'presentation' ? 'slide' : 'page'
  const viewerHelp = 'Say next or previous ' + unit + ', go to ' + unit + ' three, first or last ' + unit +
    ', which ' + unit + ' am I on, how many ' + unit + 's are there, zoom in or out, scroll up or down, enter or exit fullscreen.' +
    (unit === 'slide' ? ' Say start presentation from beginning to return to slide one.' : '')
  const message = phrase === 'where am i'
    ? viewerName ? 'You are in the Documents ' + viewerName + '.' : 'You are currently on the ' + pages[page] + ' page.'
    : viewerName ? viewerHelp : help[page]
  if ((preferences().spoken || phrase === 'read available commands') && !speakText(message)) {
    return message + ' Speech synthesis unavailable.'
  }
  return message
}
