import { useCallback, type RefObject } from 'react'
import { attachLocalMedia } from '../services/MediaService'

interface MediaPlayerProps {
  file: File
  kind: 'audio' | 'video'
  mediaRef: RefObject<HTMLMediaElement | null>
  nativeControls: boolean
  onReady: () => void
  onError: () => void
}

export default function MediaPlayer({ file, kind, mediaRef, nativeControls, onReady, onError }: MediaPlayerProps) {
  // React 19 runs the ref cleanup on replacement and unmount.
  const attach = useCallback((element: HTMLMediaElement | null) => {
    if (!element) return
    mediaRef.current = element
    const release = attachLocalMedia(element, file)
    return () => {
      mediaRef.current = null
      release()
    }
  }, [file, mediaRef])

  const Player = kind
  return (
    <Player
      ref={attach}
      controls={nativeControls}
      playsInline
      preload="auto"
      aria-label={file.name}
      onCanPlay={onReady}
      onError={onError}
    />
  )
}
