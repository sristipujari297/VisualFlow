import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { DocumentCommand } from '../../../shared/types/command.types'
import type { PdfViewerHandle } from '../components/documents/PdfViewer'
import { interactionEngine } from '../interaction/InteractionEngine'

export const fullscreenBlocked = 'Browser blocked fullscreen. Click Full screen in the viewer toolbar.'
const unavailable = 'Please open a document first and wait for it to load.'

export async function executeDocumentCommand(command: DocumentCommand, read: () => PdfViewerHandle | null) {
  const viewer = read()
  if (!viewer?.state.numPages) return unavailable
  const { pageNumber, numPages } = viewer.state
  const slide = command.module === 'ppt'
  const label = slide ? 'Slide' : 'Page'
  const unit = label.toLowerCase()
  const position = (n: number) => label + ' ' + n + ' of ' + numPages + '.'
  const { action, target } = command

  switch (action) {
    case 'position': return position(pageNumber)
    case 'count': return (slide ? 'This presentation' : 'This PDF') + ' contains ' +
      numPages + ' ' + unit + (numPages === 1 ? '.' : 's.')
    case 'exit_fullscreen':
    case 'enter_fullscreen': {
      const enter = action === 'enter_fullscreen'
      if (!viewer.container) return unavailable
      if (document.fullscreenElement && document.fullscreenElement !== viewer.container) {
        return 'Exit the other fullscreen view first.'
      }
      if (enter === Boolean(document.fullscreenElement)) {
        return enter ? 'Already in fullscreen.' : 'Already out of fullscreen.'
      }
      try {
        await viewer.toggleFullscreen()
      } catch {
        return enter ? fullscreenBlocked : 'Use Escape to exit fullscreen.'
      }
      if (!read()) return unavailable
      if ((document.fullscreenElement === viewer.container) !== enter) return 'Fullscreen change not confirmed.'
      return enter ? 'Entered fullscreen.' : 'Exited fullscreen.'
    }
    case 'scroll_up':
    case 'scroll_down': {
      const stage = viewer.stage
      if (!stage) return unavailable
      if (action === 'scroll_up') {
        if (stage.scrollTop <= 0) return 'Already at the top.'
        viewer.scrollUp()
        return 'Scrolling up.'
      }
      if (stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 1) return 'Already at the bottom.'
      viewer.scrollDown()
      return 'Scrolling down.'
    }
    case 'zoom_in':
    case 'zoom_out': {
      flushSync(action === 'zoom_in' ? viewer.zoomIn : viewer.zoomOut)
      const after = read()?.state
      if (!after) return unavailable
      const unchanged = after.zoom === viewer.state.zoom && !viewer.state.fitWidth
      return (unchanged ? 'Zoom limit reached. ' : '') + 'Zoom ' + Math.round(after.zoom * 100) + '%.'
    }
    case 'go_to':
      if (target === undefined || !Number.isSafeInteger(target) || target < 1 || target > numPages) {
        return 'That ' + unit + ' does not exist. Choose a whole number from 1 to ' + numPages + '.'
      }
      break
    case 'first':
    case 'previous_slide':
    case 'previous_page':
      if (pageNumber === 1) return 'You are already on the first ' + unit + '.'
      break
    case 'last':
    case 'next_slide':
    case 'next_page':
      if (pageNumber === numPages) return 'You have reached the last ' + unit + '.'
      break
  }

  // Commit the viewer's own state update before reading its imperative handle again.
  const destination = action === 'first' ? 1 : action === 'last' ? numPages : action === 'go_to' ? target : undefined
  flushSync(() => {
    if (destination !== undefined) viewer.goToPage(destination)
    else if (action === 'next_page' || action === 'next_slide') viewer.nextPage()
    else viewer.previousPage()
  })
  const actual = read()?.state.pageNumber
  if (!actual) return unavailable
  if (destination !== undefined ? actual !== destination : actual === pageNumber) {
    return 'Navigation not confirmed. ' + position(actual)
  }
  return position(actual)
}

export function useDocumentCommands(file: File | null, module: DocumentCommand['module']) {
  const current = useRef<PdfViewerHandle | null>(null)
  const [ready, setReady] = useState(false)
  const attach = useCallback((viewer: PdfViewerHandle | null) => {
    current.current = viewer
    setReady(Boolean(viewer?.state.numPages))
  }, [])

  useLayoutEffect(() => {
    if (!file || !ready) return
    const read = () => current.current?.state.file === file ? current.current : null
    const release = interactionEngine.registerHandler(module, command => {
      if (command.module === module) return executeDocumentCommand(command, read)
    })
    interactionEngine.setActiveModule(module)
    return release
  }, [file, module, ready])
  return attach
}
