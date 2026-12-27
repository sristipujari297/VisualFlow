import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { disconnected, voicePacket, type VoiceAction, type VoicePacket, type VoiceSnapshot } from '../../../shared/types/overlayVoice'
import { getExtensionControlState, type ExtensionControlStateSnapshot } from '../services/extensionBridge'
import type { useVoiceRecognition } from './useVoiceRecognition'

function send(packet: VoicePacket | { type: 'detach' }) {
  window.postMessage({ source: 'VF_VOICE_APP', packet }, location.origin)
}

function receive(event: MessageEvent) {
  if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'VF_VOICE_EXTENSION') return
  if (event.data.packet?.type === 'disconnect') return { type: 'disconnect' } as const
  return voicePacket(event.data.packet)
}

export function usePanelVoice(enabled: boolean) {
  const [state, setState] = useState(disconnected)
  useEffect(() => {
    if (!enabled) return
    let expiry: number
    function update(event: MessageEvent) {
      const packet = receive(event)
      if (packet?.type !== 'state') return
      console.log('[VF-VOICE-DEBUG] usePanelVoice state response received', { status: packet.state.status, enabled: packet.state.enabled })
      setState(packet.state)
      clearTimeout(expiry)
      expiry = window.setTimeout(() => setState(disconnected), 4500)
    }
    const request = () => send({ type: 'get' })
    const hide = () => setState(disconnected)
    window.addEventListener('message', update)
    window.addEventListener('pagehide', hide)
    request()
    const timer = window.setInterval(request, 1500)
    return () => {
      clearTimeout(expiry)
      clearInterval(timer)
      window.removeEventListener('message', update)
      window.removeEventListener('pagehide', hide)
      send({ type: 'detach' })
    }
  }, [enabled])
  return {
    state,
    request: (type: VoiceAction) => {
      console.log('[VF-VOICE-DEBUG] usePanelVoice sending request', { type })
      send({ type })
    },
  }
}

type Mic = ReturnType<typeof useVoiceRecognition>
export function useControllerVoice(web: boolean, mic: Mic, processing: boolean, speaking: boolean, transcript: boolean) {
  const [last, setLast] = useState({ label: '', feedback: '' })
  const [blocked, setBlocked] = useState('')
  const [notice, setNotice] = useState('')
  const remote = useRef(false)
  const status: VoiceSnapshot['status'] = blocked ? 'Controls paused' :
    /blocked|denied/i.test(mic.message || notice) ? 'Permission denied' :
    notice || (!mic.listening && mic.message && mic.message !== 'Listening stopped.') ? 'Recognition unavailable' :
    speaking ? 'Speaking' : processing ? 'Processing' : mic.recognizing ? 'Listening' :
    mic.listening ? 'Connecting' : 'Microphone off'
  const snapshot: VoiceSnapshot = {
    status, continuous: mic.continuous, enabled: mic.listening,
    label: transcript ? last.label : '',
    feedback: blocked || notice || (status === 'Permission denied' ? 'Allow microphone access in Web Navigator.' :
      mic.message || last.feedback).slice(0, 300),
  }
  const latest = useRef({ mic, snapshot })
  useLayoutEffect(() => { latest.current = { mic, snapshot } })
  useEffect(() => {
    if (!web || window !== window.top) return
    let generation = 0
    const publish = () => send({ type: 'state', state: latest.current.snapshot })
    function stop() {
      generation++
      remote.current = false
      latest.current.mic.stop()
    }
    function apply(state: ExtensionControlStateSnapshot) {
      const reason = !state.controlsEnabled || state.isPaused ? 'Resume global controls first.' :
        state.inputs?.voiceInput === false ? 'Enable Voice Input in the extension.' : ''
      setBlocked(reason)
      if (reason) stop()
    }
    const sync = (event: Event) => apply((event as CustomEvent).detail)
    async function control(event: MessageEvent) {
      const packet = receive(event)
      if (!packet || packet.type === 'state') return
      const controller = latest.current.mic
      if (packet.type === 'get') return publish()
      if (packet.type === 'disconnect') {
        if (remote.current) stop()
        return
      }
      setNotice('')
      if (packet.type === 'stop') {
        controller.clearMessage()
        setLast({ label: '', feedback: 'Listening stopped.' })
        return stop()
      }
      if (packet.type === 'handsOn' || packet.type === 'handsOff') {
        controller.setContinuous(packet.type === 'handsOn')
        return
      }
      console.log('[VF-VOICE-DEBUG] useControllerVoice start request received', {
        listening: controller.listening,
        status: latest.current.snapshot.status,
        visibilityState: document.visibilityState,
        hasFocus: document.hasFocus(),
        userActivationActive: (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive,
      })
      if (controller.listening || latest.current.snapshot.status === 'Controls paused') {
        console.log('[VF-VOICE-DEBUG] useControllerVoice early return: already listening or controls paused', {
          listening: controller.listening,
          status: latest.current.snapshot.status,
        })
        return
      }
      const ticket = ++generation
      console.log('[VF-VOICE-DEBUG] useControllerVoice before getExtensionControlState', { ticket, generation })
      const state = await getExtensionControlState().catch(() => null)
      console.log('[VF-VOICE-DEBUG] useControllerVoice after getExtensionControlState', { state, ticket, generation })
      if (!state || ticket !== generation) {
        console.log('[VF-VOICE-DEBUG] useControllerVoice early return: !state or ticket mismatch', { hasState: Boolean(state), ticket, generation })
        return
      }
      apply(state)
      if (ticket !== generation) {
        console.log('[VF-VOICE-DEBUG] useControllerVoice early return: ticket mismatch after apply(state)', { ticket, generation })
        return
      }
      const permission = await navigator.permissions?.query({ name: 'microphone' as PermissionName }).catch(() => undefined)
      console.log('[VF-VOICE-DEBUG] useControllerVoice after permissions.query', { permissionState: permission?.state, ticket, generation, listening: latest.current.mic.listening })
      if (ticket !== generation || latest.current.mic.listening) {
        console.log('[VF-VOICE-DEBUG] useControllerVoice early return: ticket mismatch or already listening after permissions.query', { ticket, generation, listening: latest.current.mic.listening })
        return
      }
      if (permission?.state !== 'granted') {
        console.log('[VF-VOICE-DEBUG] useControllerVoice early return: mic permission not granted', { permissionState: permission?.state })
        setNotice(permission?.state === 'denied' ? 'Permission denied. Allow microphone access in Web Navigator.' :
          'Open Web Navigator, click Start listening and allow microphone access.')
        return
      }
      remote.current = true
      setLast({ label: '', feedback: '' })
      console.log('[VF-VOICE-DEBUG] useControllerVoice calling mic.start()')
      latest.current.mic.start()
    }
    const refresh = () => {
      const initial = generation
      void getExtensionControlState().then(state => { if (generation === initial) apply(state) }).catch(() => {})
    }
    const bridge = new MutationObserver(refresh)
    bridge.observe(document.documentElement, { attributes: true, attributeFilter: ['data-visualflow-extension'] })
    refresh()
    window.addEventListener('message', control)
    window.addEventListener('visualflow:extension-state', sync)
    return () => {
      generation++
      bridge.disconnect()
      window.removeEventListener('message', control)
      window.removeEventListener('visualflow:extension-state', sync)
      if (remote.current) stop()
      send({ type: 'detach' })
      setNotice('')
      setBlocked('')
      setLast({ label: '', feedback: '' })
    }
  }, [web])

  useEffect(() => {
    if (mic.listening) setNotice('')
    if (web && window === window.top) send({ type: 'state', state: latest.current.snapshot })
  }, [web, status, snapshot.label, snapshot.feedback, mic.continuous, mic.listening])
  return { setLast, blocked }
}
