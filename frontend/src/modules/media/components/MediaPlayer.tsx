import { useCallback, useRef, type MutableRefObject } from 'react'
import { attachLocalMedia } from '../services/MediaService'

interface MediaPlayerProps {
  file: File
  kind: 'audio' | 'video'
  mediaRef: MutableRefObject<HTMLMediaElement | null>
  nativeControls: boolean
  onReady: () => void
  onError: () => void
}

export default function MediaPlayer({
  file,
  kind,
  mediaRef,
  nativeControls,
  onReady,
  onError,
}: MediaPlayerProps) {
  const releaseRef = useRef<(() => void) | null>(null)

  const attach = useCallback(
    (element: HTMLMediaElement | null) => {
      if (releaseRef.current) {
        releaseRef.current()
        releaseRef.current = null
      }

      mediaRef.current = element

      if (element) {
        releaseRef.current = attachLocalMedia(element, file)
      }
    },
    [file, mediaRef]
  )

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