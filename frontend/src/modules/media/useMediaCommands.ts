import { preferences } from '../../services/preferences'
import { useAssist } from '../../services/assistant'
import { useEffect, useState, type RefObject } from 'react'
import { interactionEngine } from '../../interaction/InteractionEngine'
import { recognizeCommand } from '../../inputs/voice/CommandRecognizer'
import { executeMediaCommand } from './actions/MediaActions'
import type { MediaCommand } from '../../../../shared/types/command.types'

export function useMediaCommands(ref: RefObject<HTMLMediaElement | null>,
  panel: RefObject<HTMLElement | null>, ready: HTMLMediaElement | null) {
  const assist = useAssist()
  const [feedback, setFeedback] = useState('')
  const [last, setLast] = useState('')

  useEffect(() => {
    if (!ready) return
    let active = true
    interactionEngine.setActiveModule('media')
    const release = interactionEngine.registerHandler('media', async command => {
      if (command.module !== 'media' || ref.current !== ready) throw Error('Player unavailable.')
      const result = await executeMediaCommand(ready, command, panel.current, preferences())
      if (!active || ref.current !== ready) throw Error('The media changed.')
      setFeedback(result)
    })
    return () => {
      active = false
      release()
      interactionEngine.setActiveModule(null)
    }
  }, [ready, ref, panel])

  async function dispatch(command: MediaCommand) {
    if (!ready || ready !== ref.current) {
      setFeedback(ref.current ? 'Wait for media to load.' : 'Please load a media file first.')
      return
    }
    try {
      const result = await interactionEngine.dispatch(command)
      if (ready !== ref.current || result === 'handled') return
      setFeedback(result === 'duplicate' ? 'Repeated command ignored.' :
        result === 'busy' ? 'Another action is in progress.' : 'Player unavailable.')
    } catch (error) {
      if (ready === ref.current) setFeedback(error instanceof Error ? error.message : 'Playback action failed.')
    }
  }

  function submit(phrase: string, source: 'voice' | 'manual') {
    setLast(phrase)
    const answer = assist(phrase)
    if (answer) return setFeedback(answer)
    const command = recognizeCommand(phrase, source)
    if (command?.module !== 'media') return setFeedback('Media command not recognised.')
    void dispatch(command)
  }

  function run(action: MediaCommand['action']) {
    setLast(action.replace(/_/g, ' '))
    void dispatch({ module: 'media', action, source: 'manual' })
  }

  return { feedback, last, submit, run, clear() { setFeedback(''); setLast('') } }
}
