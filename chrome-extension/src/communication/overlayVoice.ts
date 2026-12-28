import { controllerOrigin } from '../../../shared/types/webControl'
import { disconnected, voicePacket } from '../../../shared/types/overlayVoice'

export function installVoiceBridge() {
  if (!controllerOrigin(location.origin)) return
  const panel = window !== window.top
  let port: chrome.runtime.Port | undefined
  let reconnectTimer: number | undefined
  let reconnectDelay = 250
  let closing = false
  const requestControllerState = () => {
    if (panel || closing || reconnectTimer !== undefined) return
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = undefined
      console.debug('[VF voice bridge] Requesting controller state after port disconnect')
      window.postMessage({ source: 'VF_VOICE_EXTENSION', packet: { type: 'get' } }, location.origin)
      reconnectDelay = Math.min(reconnectDelay * 2, 5000)
    }, reconnectDelay)
  }
  const offline = () => window.postMessage({ source: 'VF_VOICE_EXTENSION',
    packet: panel ? { type: 'state', state: disconnected } : { type: 'disconnect' } }, location.origin)
  const close = () => {
    closing = true
    if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer)
    reconnectTimer = undefined
    const previous = port
    port = undefined
    previous?.disconnect()
  }
  window.addEventListener('pagehide', close)
  if (!panel) window.postMessage({ source: 'VF_VOICE_EXTENSION', packet: { type: 'get' } }, location.origin)
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin ||
        event.data?.source !== 'VF_VOICE_APP') return
    if (event.data.packet?.type === 'detach') return close()
    const packet = voicePacket(event.data.packet)
    if (!packet || (panel ? location.pathname !== '/floating-control' || packet.type === 'state'
      : !/^\/web\/?$/.test(location.pathname) || packet.type !== 'state')) return
    if (panel && packet.type !== 'get' && packet.type !== 'stop' && !navigator.userActivation.isActive) {
      console.debug('[VF voice bridge] Ignored panel action without active user gesture', { type: packet.type })
      return
    }
    try {
      if (!chrome.runtime?.id) throw Error()
      if (!port) {
        const connection = chrome.runtime.connect({ name: panel ? 'vf-voice-panel' : 'vf-voice-controller' })
        port = connection
        console.debug('[VF voice bridge] Connected voice port', { panel, tabPath: location.pathname })
        connection.onDisconnect.addListener(() => {
          void chrome.runtime.lastError
          if (connection === port) {
            port = undefined
            console.debug('[VF voice bridge] Voice port disconnected', { panel })
            if (panel) offline()
            else requestControllerState()
          }
        })
        connection.onMessage.addListener(data => {
          const packet = voicePacket(data)
          if (connection !== port || !packet || panel !== (packet.type === 'state')) return
          if (!panel) reconnectDelay = 250
          window.postMessage({ source: 'VF_VOICE_EXTENSION', packet }, location.origin)
        })
      }
      port.postMessage(packet)
    } catch {
      close()
      if (panel) offline()
      else {
        closing = false
        requestControllerState()
      }
    }
  })
}
