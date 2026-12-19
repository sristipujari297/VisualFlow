const searchPatterns = [
  {
    service: 'Gmail',
    pattern: /^search\s+gmail\s+for\s+(.+)$/i,
  },
  {
    service: 'Google Drive',
    pattern: /^search\s+(?:google\s+)?drive\s+for\s+(.+)$/i,
  },
  {
    service: 'YouTube',
    pattern: /^search\s+youtube\s+for\s+(.+)$/i,
  },
  {
    service: 'Google Photos',
    pattern: /^(?:search\s+google\s+photos\s+for|find\s+photos\s+of)\s+(.+)$/i,
  },
] as const

export function recognizeSearch(text: string) {
  const phrase = text.trim()

  for (const { service, pattern } of searchPatterns) {
    const match = phrase.match(pattern)

    if (match) {
      return { service, query: match[1].trim() }
    }
  }

  return null
}