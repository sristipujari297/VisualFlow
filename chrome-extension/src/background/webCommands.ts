import { controllerOrigin, validWebRequest, type WebResult } from '../../../shared/types/webControl'
import type { ExtensionRuntimeMessage } from '../communication/messageTypes'
import { executeBrowserCommand } from './tabManager'

type Request = Extract<ExtensionRuntimeMessage, { type: 'VF_WEB_COMMAND' }>
type Send = <T>(id: number, message: ExtensionRuntimeMessage) => Promise<T>
const fail = (feedback: string): WebResult => ({ success: false, feedback })
const ok = (feedback: string, selected?: number): WebResult => ({ success: true, feedback, selected })
const seen = new Set<string>()
const pending = new Map<number, {
  token: string; id: number; index: number; windowId: number; active: number; expires: number
}>()

// A confirmation is valid for one unchanged tab in one controller window only.
chrome.tabs.onActivated.addListener(({ windowId }) => {
  for (const [owner, item] of pending) if (item.windowId === windowId) pending.delete(owner)
})
function invalidate(id: number) {
  for (const [owner, item] of pending) if (owner === id || item.id === id) pending.delete(owner)
}
chrome.tabs.onRemoved.addListener(invalidate)
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.url || change.status === 'loading') invalidate(id)
})

export async function handleWebCommand(message: Request, sender: chrome.runtime.MessageSender,
  controllable: (url?: string) => boolean, send: Send): Promise<WebResult> {
  const owner = sender.tab?.id
  const windowId = sender.tab?.windowId
  const { requestId, payload } = message
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || owner == null || windowId == null ||
      !sender.origin || !controllerOrigin(sender.origin) || !sender.url?.startsWith(sender.origin + '/') ||
      !validWebRequest(payload) || typeof requestId !== 'string' || !/^[\w.-]{1,128}$/.test(requestId)) {
    return fail('Invalid web command or sender.')
  }
  if (seen.has(requestId)) return fail('Repeated web request ignored.')
  seen.add(requestId)
  setTimeout(() => seen.delete(requestId), 30000)
  const { action, target, selected } = payload
  const closing = pending.get(owner)
  if (action !== 'confirm_close') pending.delete(owner)
  try {
    const tabs = (await chrome.tabs.query({ windowId })).sort((a, b) => a.index - b.index)
    const controller = tabs.find(t => t.id === owner)
    if (!controller?.url || new URL(controller.url).origin !== sender.origin ||
        !/^\/web\/?$/.test(new URL(controller.url).pathname)) return fail('Open Web Navigator first.')
    const active = tabs.find(t => t.active)
    if (!active?.id) return fail('No active tab in this window.')
    const external = (t: chrome.tabs.Tab) => t.id !== owner && !t.pendingUrl &&
      controllable(t.url) && !!t.url && !controllerOrigin(new URL(t.url).origin)
    if (action === 'cancel_close') return ok('Close cancelled.', selected)
    if (action === 'reopen_tab') return fail('Use Ctrl+Shift+T to reopen the last closed tab.')
    if (action === 'new_tab') {
      const created = await chrome.tabs.create({ windowId, active: true })
      return created.id ? ok('Opened a new tab.') : fail('Could not open a tab.')
    }

    if (['next_tab','previous_tab','first_tab','last_tab','switch_tab','select_tab'].includes(action)) {
      const index = action === 'next_tab' ? active.index + 1 : action === 'previous_tab' ? active.index - 1 :
        action === 'first_tab' ? 0 : action === 'last_tab' ? tabs.length - 1 : Number(target) - 1
      const tab = tabs.find(t => t.index === index)
      if (!tab?.id) return fail('Choose a tab from 1 to ' + tabs.length + '.')
      if (action === 'select_tab') {
        if (!external(tab)) return fail('Select an external HTTP or HTTPS webpage.')
        return ok('Selected tab ' + (index + 1) + ' for webpage commands.', tab.id)
      }
      const result = await executeBrowserCommand({ type: 'SWITCH_TAB', tabId: tab.id }, owner)
      return result.success ? ok('Switched to tab ' + (index + 1) + '.', external(tab) ? tab.id : undefined)
        : fail('Could not switch tabs.')
    }

    // Never fall back to the first or most recently accessed external tab.
    const tab = active.id === owner ? tabs.find(t => t.id === selected) : active
    if (!tab?.id) return fail('Please select a webpage first. Say Select tab three, for example.')
    const id = tab.id
    if (!external(tab)) return fail('This page is restricted or loading. Select an external webpage.')
    if (action === 'close_tab') {
      const confirmation = crypto.randomUUID()
      pending.set(owner, { token: confirmation, id, index: tab.index, windowId, active: active.id,
        expires: Date.now() + 15000 })
      setTimeout(() => {
        if (pending.get(owner)?.token === confirmation) pending.delete(owner)
      }, 15000)
      return { ...ok('Close tab ' + (tab.index + 1) + '? Say Confirm close within 15 seconds or Cancel.', id), confirmation }
    }
    if (action === 'confirm_close') {
      const current = await chrome.tabs.get(id)
      if (!closing || pending.get(owner) !== closing || closing.token !== payload.confirmation ||
          closing.expires <= Date.now() || closing.id !== id || closing.index !== current.index ||
          current.windowId !== closing.windowId || active.id !== closing.active || !external(current)) {
        return fail('Tab changed or confirmation expired. Nothing closed.')
      }
      pending.delete(owner)
      await chrome.tabs.remove(id)
      return ok('Closed tab ' + (tab.index + 1) + '.')
    }
    if (action === 'go_back' || action === 'go_forward' || action === 'reload') {
      const type = action === 'go_back' ? 'GO_BACK' : action === 'go_forward' ? 'GO_FORWARD' : 'RELOAD'
      const result = await executeBrowserCommand({ type, tabId: id }, owner)
      if (!result.success) return fail('Navigation unavailable. Check the tab and its history.')
      return ok(action === 'reload' ? 'Reload requested.' : action === 'go_back' ? 'Went back.' : 'Went forward.', id)
    }

    const { protocol, hostname } = new URL(tab.url!)
    if (!await chrome.permissions.contains({ origins: [protocol + '//' + hostname + '/*'] })) {
      return fail('Enable Website Access in the VisualFlow extension popup.')
    }
    // Probe before injection. Never retry an action after a lost acknowledgement.
    try {
      await chrome.tabs.sendMessage(id, { type: 'VF_PING_CONTENT' }, { frameId: 0 })
    } catch {
      await chrome.scripting.executeScript({ target: { tabId: id }, files: ['content/content.js'] })
    }
    const current = await chrome.tabs.get(id)
    if (!external(current) || current.url !== tab.url || current.windowId !== windowId) return fail('Webpage changed. Try again.')
    const response = await send<WebResult>(id, { type: 'VF_WEB_PAGE', requestId,
      payload: { action, seconds: payload.seconds }, pauseEpoch: message.pauseEpoch })
    if (typeof response?.feedback !== 'string') return fail('Webpage did not confirm execution.')
    return response.success ? ok(response.feedback, id) : fail(response.feedback)
  } catch {
    return fail('Tab or content script unavailable. Refresh the webpage and check extension access.')
  }
}
