export function mediaKind(file: File) {
  if (file.type.startsWith('audio/')) return 'audio'
  if (file.type.startsWith('video/')) return 'video'
  if (!file.type || file.type === 'application/octet-stream') {
    if (/\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(file.name)) return 'audio'
    if (/\.(mp4|webm|mov|ogv|m4v)$/i.test(file.name)) return 'video'
  }
  return null
}

export function attachLocalMedia(element: HTMLMediaElement, file: File) {
  const url = URL.createObjectURL(file)
  element.src = url
  return () => {
    element.pause()
    element.removeAttribute('src')
    element.load()
    URL.revokeObjectURL(url)
  }
}
