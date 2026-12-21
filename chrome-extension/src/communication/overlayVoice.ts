import { controllerOrigin } from '../../../shared/types/webControl'
import { disconnected, voicePacket } from '../../../shared/types/overlayVoice'

export function installVoiceBridge() {
  if (!controllerOrigin(location.origin)) return
  const panel = window !== window.top
  let port: chrome.runtime.Port | undefined
  const offline = () => window.postMessage({ source: 'VF_VOICE_EXTENSION',
    packet: panel ? { type: 'state', state: disconnected } : { type: 'disconnect' } }, location.origin)
  const close = () => {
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
    if (panel && packet.type !== 'get' && packet.type !== 'stop' && !navigator.userActivation.isActive) return
    try {
      if (!chrome.runtime?.id) throw Error()
      if (!port) {
        const connection = chrome.runtime.connect({ name: panel ? 'vf-voice-panel' : 'vf-voice-controller' })
        port = connection
        connection.onDisconnect.addListener(() => {
          void chrome.runtime.lastError
          if (connection === port) { port = undefined; offline() }
        })
        connection.onMessage.addListener(data => {
          const packet = voicePacket(data)
          if (connection !== port || !packet || panel !== (packet.type === 'state')) return
          window.postMessage({ source: 'VF_VOICE_EXTENSION', packet }, location.origin)
        })
      }
      port.postMessage(packet)
    } catch { close(); offline() }
  })
}
