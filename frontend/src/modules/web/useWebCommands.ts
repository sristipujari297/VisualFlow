import { useLayoutEffect } from 'react'
import type { WebCommand } from '../../../../shared/types/command.types'
import { interactionEngine } from '../../interaction/InteractionEngine'
import { getExtensionControlState, sendWebCommand, type ActiveTabInfo } from '../../services/extensionBridge'

export function useWebCommands() {
  useLayoutEffect(() => {
    let active = true
    let selected: number | undefined
    let confirmation: string | undefined

    // Remember only the tab ID announced while this controller is in the background.
    // The extension rechecks the window, protocol and tab identity on every action.
    function rememberTarget(event: Event) {
      const tab = (event as CustomEvent<ActiveTabInfo>).detail
      if (!document.hidden || !tab || !Number.isSafeInteger(tab.tabId)) return
      selected = tab.isControllable ? tab.tabId : undefined
    }
    window.addEventListener('visualflow:active-tab-changed', rememberTarget)

    async function execute({ action, target, seconds }: WebCommand) {
      const token = confirmation
      confirmation = undefined
      if (action === 'reopen_tab') return 'Reopening tabs is unavailable. Use Ctrl+Shift+T in Chrome.'
      if (action === 'confirm_close' && !token) return 'No tab is awaiting confirmation.'
      if ((action === 'switch_tab' || action === 'select_tab') && (!Number.isSafeInteger(target) || !target || target < 1)) {
        return 'Choose a positive whole tab number.'
      }
      try {
        const state = await getExtensionControlState()
        if (!active) return
        if (!state.controlsEnabled || state.isPaused) return 'Resume VisualFlow controls first.'
        const result = await sendWebCommand({ action, target, seconds, selected,
          confirmation: action === 'confirm_close' ? token : undefined })
        if (!active) return
        if (result.success) {
          selected = result.selected
          confirmation = result.confirmation
        }
        return result.feedback
      } catch (error) {
        return error instanceof Error ? error.message : 'Check the VisualFlow extension connection.'
      }
    }

    const release = interactionEngine.registerHandler('web', command => {
      if (command.module === 'web') return execute(command)
    })
    interactionEngine.setActiveModule('web')
    return () => {
      active = false
      window.removeEventListener('visualflow:active-tab-changed', rememberTarget)
      release()
    }
  }, [])
}
