import { submitPhotosSearch } from './extensionBridge'
import type { SearchIntent } from '../inputs/voice/IntentProcessor'
import { buildYouTubeSearchUrl } from './youtubeSearch'

export function searchUrl({ service, query, filter }: SearchIntent) {
  switch (service) {
    case 'Google Photos': return 'https://photos.google.com/'
    case 'YouTube': return buildYouTubeSearchUrl(query)
    case 'Gmail': return 'https://mail.google.com/mail/u/0/#search/' +
      encodeURIComponent(filter === 'from' ? 'from:' + query : query)
    case 'Google Drive': {
      const url = new URL('https://drive.google.com/drive/search')
      url.searchParams.set('q', filter === 'title' ? 'title:"' + query.replace(/"/g, '') + '"' : query)
      return url.href
    }
    case 'Google': {
      const url = new URL('https://www.google.com/search')
      url.searchParams.set('q', query)
      return url.href
    }
  }
}

export function openSearch(intent: SearchIntent) {
  if (intent.service === 'Google Photos') return false
  try {
    const tab = window.open('about:blank', '_blank')
    if (!tab) return false
    tab.opener = null
    tab.location.replace(searchUrl(intent))
    return true
  } catch {
    return false
  }
}

export const photosGuidance = 'Copy the query, open Google Photos and paste it into the search bar.'

const pendingPhotos = new Map<string, Promise<string>>()

export function runPhotosSearch(query: string): Promise<string> {
  const key = query.trim()
  if (!/[\p{L}\p{N}\p{So}]/u.test(key) || key.length > 500 || /[\u0000-\u001f\u007f]/.test(key)) {
    return Promise.resolve('Enter a valid Google Photos query of up to 500 characters.')
  }
  const pending = pendingPhotos.get(key)
  if (pending) return pending
  const task = submitPhotosSearch(key)
    .then(() => 'Search submitted in Google Photos.')
    .catch(error => (error instanceof Error ? error.message : 'Google Photos unavailable.') + ' ' + photosGuidance)
    .finally(() => pendingPhotos.delete(key))
  pendingPhotos.set(key, task)
  return task
}

export async function copyPhotoQuery(query: string) {
  try {
    await navigator.clipboard.writeText(query)
    return 'Copied. Paste into Google Photos search.'
  } catch {
    return 'Select the query and copy it manually, then paste it into Google Photos.'
  }
}
