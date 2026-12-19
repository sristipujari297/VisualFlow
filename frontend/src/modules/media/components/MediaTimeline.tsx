import { useEffect, useState } from 'react'

function time(seconds: number) {
  const n = Math.floor(seconds)
  const parts = [Math.floor(n / 60) % 60, n % 60]
  if (n >= 3600) parts.unshift(Math.floor(n / 3600))
  return parts.map(value => String(value).padStart(2, '0')).join(':')
}

export default function MediaTimeline({ media }: { media: HTMLMediaElement }) {
  function snapshot() {
    const duration = Number.isFinite(media.duration) ? media.duration : 0
    const buffered = media.buffered
    return {
      duration, position: media.currentTime,
      end: buffered.length ? buffered.end(buffered.length - 1) : 0,
    }
  }
  const [state, setState] = useState(snapshot)
  useEffect(() => {
    const update = () => setState(snapshot())
    const events = ['timeupdate', 'durationchange', 'loadedmetadata', 'progress', 'seeking', 'ended']
    events.forEach(name => media.addEventListener(name, update))
    update()
    return () => events.forEach(name => media.removeEventListener(name, update))
  }, [media])

  const { duration, position, end } = state
  const played = duration ? position / duration * 100 : 0
  const loaded = duration ? end / duration * 100 : 0
  return (
    <div className="media-time">
      {time(position)}
      <input type="range" min="0" max={duration} step="0.1" value={position}
        aria-label="Seek" title="Seek" aria-valuetext={time(position)} disabled={!duration}
        style={{ background: `linear-gradient(to right, var(--burgundy) ${played}%, #9eafbe ${played}% ${loaded}%, #e6e0db ${loaded}%)` }}
        onChange={event => { media.currentTime = event.currentTarget.valueAsNumber }} />
      {time(duration)}
    </div>
  )
}
