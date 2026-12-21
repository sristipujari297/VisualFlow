import { controllerOrigin, validWebRequest, type WebResult } from '../../../shared/types/webControl'
import { controlMedia } from './mediaController'
import { getScrollableElements, scrollPage, scrollToBottom, scrollToTop } from './scrollController'

function scroll(direction: string): Promise<WebResult> {
  const horizontal = direction === 'left' || direction === 'right'
  const root = document.scrollingElement || document.documentElement
  const fits = horizontal ? root.scrollWidth <= root.clientWidth : root.scrollHeight <= root.clientHeight + 4
  const nested = fits && getScrollableElements(horizontal)
    .filter(el => el.clientHeight >= innerHeight * 0.45)
    .sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]
  const target = nested || root
  const offset = () => horizontal ? target.scrollLeft : target.scrollTop
  const before = offset()
  const smooth = !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches
  const behavior = smooth ? 'smooth' : 'instant'
  const end = direction === 'top' || direction === 'bottom'
  const destination = direction === 'top' ? 0 : target.scrollHeight - target.clientHeight
  return new Promise(resolve => {
    const events = nested || document
    function finish() {
      clearTimeout(timer)
      events.removeEventListener('scroll', check)
      const moved = offset() !== before
      const success = end ? Math.abs(offset() - destination) <= 1 : moved
      resolve({ success, feedback: success
        ? (moved ? 'Scrolled ' : 'Already ') + (end ? 'to the ' : '') + direction + '.'
        : moved ? 'Scroll started but the destination was not confirmed.' : 'Cannot scroll further on this page.' })
    }
    function check() {
      if (end ? Math.abs(offset() - destination) <= 1 : offset() !== before) finish()
    }
    const timer = setTimeout(finish, 1500)
    events.addEventListener('scroll', check)
    if (horizontal) target.scrollBy({ left: direction === 'right' ? 500 : -500, behavior })
    else if (end && nested) nested.scrollTo({ top: destination, behavior })
    else if (direction === 'top') scrollToTop(smooth)
    else if (direction === 'bottom') scrollToBottom(smooth)
    else scrollPage({ direction: direction === 'up' ? 'up' : 'down', amount: 500, smooth })
    check()
  })
}

export async function runWebPageCommand(payload: unknown): Promise<WebResult> {
  if (controllerOrigin(location.origin) || !validWebRequest(payload)) {
    return { success: false, feedback: 'Invalid webpage command or target.' }
  }
  try {
    return payload.action.startsWith('scroll_')
      ? await scroll(payload.action.slice(7)) : await controlMedia(payload)
  } catch {
    return { success: false, feedback: 'This page could not execute the command.' }
  }
}
