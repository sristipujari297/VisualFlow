export const services = ['Google', 'YouTube', 'Gmail', 'Google Drive', 'Google Photos'] as const
export type Service = typeof services[number]
export type SearchIntent = {
  intent: 'search'
  source: 'voice' | 'manual'
  service: Service
  query: string
  filter?: 'from' | 'title' | 'is:unread' | 'is:starred' | 'has:attachment' |
    'type:pdf' | 'type:presentation' | 'type:spreadsheet'
}

const patterns: [Service, RegExp, SearchIntent['filter']?][] = [
  ['Gmail', /^(?:find|show) emails? from (.+)$/i, 'from'],
  ['Gmail', /^(?:find|show) unread emails?[.!?]?$/i, 'is:unread'],
  ['Gmail', /^(?:find|show) starred emails?[.!?]?$/i, 'is:starred'],
  ['Gmail', /^(?:find|show) emails? with attachments?[.!?]?$/i, 'has:attachment'],
  ['Gmail', /^(?:search (?:gmail|(?:my )?emails?) for|find emails? about) (.+)$/i],
  ['Google Drive', /^find files named (.+)$/i, 'title'],
  ['Google Drive', /^find pdfs? in (?:google )?drive[.!?]?$/i, 'type:pdf'],
  ['Google Drive', /^find presentations? in (?:google )?drive[.!?]?$/i, 'type:presentation'],
  ['Google Drive', /^find spreadsheets? in (?:google )?drive[.!?]?$/i, 'type:spreadsheet'],
  ['Google Drive', /^search (?:google )?drive for (.+)$/i],
  ['Google Photos', /^(?:search (?:google )?photos for|(?:find|show) (?:photos|pictures) of) (.+)$/i],
  ['YouTube', /^(?:search (?:on )?youtube for|youtube search|find videos about) (.+)$/i],
  ['Google', /^(?:search (?:google|the web) for|look up|google(?! (?:drive|photos|for)\b)) (.+)$/i],
]

export function recognizeSearch(text: string, source: SearchIntent['source'] = 'manual',
  fallback?: Service): SearchIntent | null {
  const phrase = text.trim().replace(/\s+/g, ' ').replace(/^(search|find|show|google|look up)[,:] /i, '$1 ')
    .replace(/^(search (?:on )?(?:google(?: drive| photos)?|youtube|gmail|photos|drive))[:,] for /i, '$1 for ')
  for (const [service, pattern, filter] of patterns) {
    const match = phrase.match(pattern)
    if (match) {
      const query = match[1] ?? filter ?? ''
      if (!query.replace(/[.,!?\s]/g, '')) return null
      if (service === 'Google Photos' && !/[\p{L}\p{N}\p{So}]/u.test(query)) return null
      return { intent: 'search', service, query, source, filter }
    }
  }
  if (!fallback || !phrase || /^(search|find|show|open|look up|youtube search|google)\b/i.test(phrase)) return null
  return { intent: 'search', service: fallback, query: phrase, source }
}
