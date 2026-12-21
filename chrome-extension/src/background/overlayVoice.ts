import { controllerOrigin } from '../../../shared/types/webControl'
import { disconnected, voicePacket, type VoicePacket } from '../../../shared/types/overlayVoice'

type Port = chrome.runtime.Port
const controllers = new Set<Port>()
const panels = new Set<Port>()
const offline = { type: 'state', state: disconnected } as const

function post(port: Port, packet: VoicePacket) {
  try { port.postMessage(packet) } catch { /* Port closed during tab navigation. */ }
}

function owner(panel: Port) {
  const candidates = [...controllers].filter(p => p.sender?.origin === panel.sender?.origin &&
    p.sender?.tab?.windowId === panel.sender?.tab?.windowId)
  return candidates.length === 1 ? candidates[0] : undefined
}

function refresh() {
  for (const panel of panels) {
    const controller = owner(panel)
    if (controller) post(controller, { type: 'get' })
    else post(panel, offline)
  }
}

export function stopPanelVoice() {
  for (const panel of panels) {
    const controller = owner(panel)
    if (controller) post(controller, { type: 'stop' })
  }
}

export function connectVoice(port: Port) {
  if (port.name !== 'vf-voice-controller' && port.name !== 'vf-voice-panel') return
  const sender = port.sender
  if (!sender?.tab?.id || !sender.origin || sender.id !== chrome.runtime.id ||
      !controllerOrigin(sender.origin) || !sender.url?.startsWith(sender.origin + '/')) return port.disconnect()
  const id = sender.tab.id
  const url = new URL(sender.url)
  const panel = port.name === 'vf-voice-panel'
  if (panel ? !sender.frameId || url.pathname !== '/floating-control' || !url.searchParams.get('panel')
    : sender.frameId !== 0) return port.disconnect()

  let closed = false
  port.onDisconnect.addListener(() => {
    closed = true
    controllers.delete(port)
    panels.delete(port)
    refresh()
  })

  // A site embedding the public panel URL cannot nominate itself as our overlay.
  const authorized = async () => {
    if (!panel) {
      const tab = await chrome.tabs.get(id)
      return tab.url && new URL(tab.url).origin === sender.origin && /^\/web\/?$/.test(new URL(tab.url).pathname)
    }
    const stored = await chrome.storage.local.get('visualflow_floating_tab_id')
    if (stored.visualflow_floating_tab_id !== id) return false
    return await chrome.tabs.sendMessage(id, {
      type: 'VF_VERIFY_PANEL', panel: url.searchParams.get('panel')
    }, { frameId: 0 }) === true
  }

  const ready = authorized().then(valid => {
    if (closed) return false
    if (!valid) { port.disconnect(); return false }
    const group = panel ? panels : controllers
    group.add(port)
    refresh()
    return true
  }).catch(() => { if (!closed) port.disconnect(); return false })

  port.onMessage.addListener(async raw => {
    const packet = voicePacket(raw)
    if (!packet || !await ready || closed) return
    if (!panel) {
      if (packet.type === 'state') {
        for (const dest of panels) if (owner(dest) === port) post(dest, packet)
      }
      return
    }
    if (packet.type === 'state') return
    const controller = owner(port)
    if (!controller) return post(port, offline)
    if (packet.type !== 'get' && packet.type !== 'stop') {
      const tab = await chrome.tabs.get(id).catch(() => null)
      if (!tab?.active || !await authorized().catch(() => false) || closed || controller !== owner(port)) return
    }
    post(controller, packet)
  })
}
