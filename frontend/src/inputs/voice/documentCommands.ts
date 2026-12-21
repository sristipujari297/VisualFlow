import type { CommandSource, DocumentCommand } from '../../../../shared/types/command.types'

const units = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

export function parseSpokenNumber(text: string): number | undefined {
  if (/^\d+$/.test(text)) return Number(text)
  const words = text.replace(/([a-z])-([a-z])/g, '$1 $2').split(' ')
  let base = 0
  if (words[1] === 'hundred') {
    const digit = units.indexOf(words[0])
    if (digit < 1 || digit > 9) return
    base = digit * 100
    words.splice(0, 2)
    if (!words.length) return base
    if (words[0] === 'and') words.shift()
  }
  const small = units.indexOf(words[0])
  if (words.length === 1 && small >= (base ? 1 : 0)) return base + small
  const ten = tens.indexOf(words[0])
  if (ten < 2) return
  if (words.length === 1) return base + ten * 10
  const digit = units.indexOf(words[1])
  if (words.length === 2 && digit > 0 && digit < 10) return base + ten * 10 + digit
}

const common = {
  'zoom in': 'zoom_in', 'zoom out': 'zoom_out', 'scroll up': 'scroll_up', 'scroll down': 'scroll_down',
  fullscreen: 'enter_fullscreen', 'enter fullscreen': 'enter_fullscreen', 'exit fullscreen': 'exit_fullscreen',
} as const

export function recognizeDocumentCommand(text: string, source: CommandSource,
  context?: 'pdf' | 'ppt' | 'documents'): DocumentCommand | null {
  const phrase = text.toLowerCase().trim().replace(/[.!?,]+$/, '').trim().replace(/\s+/g, ' ')
    .replace(/\bfull screen$/, 'fullscreen')
  const module = context === 'ppt' ? 'ppt' : 'pdf'
  if ((context || phrase.startsWith('zoom ')) && Object.prototype.hasOwnProperty.call(common, phrase)) {
    return { module, source, action: common[phrase as keyof typeof common] }
  }
  if (phrase === 'start presentation from beginning' || phrase === 'start presentation from the beginning') {
    return { module: 'ppt', source, action: 'first' }
  }
  const move = /^(next|previous|first|last)(?: (page|slide))?$/.exec(phrase)
  if (move && (move[2] || context || phrase === 'next' || phrase === 'previous')) {
    const kind = move[2] ? (move[2] === 'slide' ? 'ppt' : 'pdf') : module
    if (move[1] === 'first' || move[1] === 'last') return { module: kind, source, action: move[1] }
    const next = move[1] === 'next'
    return kind === 'ppt'
      ? { module: 'ppt', source, action: next ? 'next_slide' : 'previous_slide' }
      : { module: 'pdf', source, action: next ? 'next_page' : 'previous_page' }
  }
  const jump = /^(?:go to|open|jump to) (page|slide)(?: (.*))?$/.exec(phrase)
  if (jump) return { module: jump[1] === 'slide' ? 'ppt' : 'pdf', source,
    action: 'go_to', target: parseSpokenNumber(jump[2] ?? '') }
  const info = /^(?:which (page|slide) am i on|what is the current (page|slide)|how many (page|slide)s are there)$/.exec(phrase)
  if (!info) return null
  return { module: info.includes('slide') ? 'ppt' : 'pdf', source, action: info[3] ? 'count' : 'position' }
}
