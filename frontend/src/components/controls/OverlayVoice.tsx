import { Mic, MicOff } from 'lucide-react'
import type { usePanelVoice } from '../../hooks/useOverlayVoice'

const groups = {
  Navigation: 'Go back / forward, previous / next webpage, refresh or reload page.',
  Scrolling: 'Scroll up, down, left or right. Move up / down. Scroll or go to the top / bottom.',
  Tabs: 'Select tab three, switch to tab 3, open new tab, next / previous tab, first / last tab, close current tab, confirm close or cancel. Reopen closed tab requires Ctrl+Shift+T.',
  Media: 'Play, pause or resume video. Mute / unmute, increase / decrease volume, skip forward / backward, forward / rewind 10 seconds, increase / decrease playback speed, normal speed.',
}

export function OverlayVoice({ state, request }: ReturnType<typeof usePanelVoice>) {
  const listening = state.status === 'Listening'
  const offline = state.status === 'Controller disconnected'
  const Icon = state.enabled ? Mic : MicOff
  return <section aria-label="Voice Control" className="mt-1.5 rounded-lg bg-white/90 p-2 text-[11px] leading-4">
    <div className="flex items-center justify-between gap-1">
      <strong className="flex items-center gap-1 text-burgundy">
        <Icon size={14} className={listening ? 'motion-safe:animate-pulse' : ''}/> Voice Control
      </strong>
      <span role="status" className="font-semibold text-burgundy">{state.status}</span>
    </div>
    <div className="my-1 flex items-center justify-between">
      <button type="button" className="rounded-lg bg-burgundy px-3 py-1 font-semibold text-white disabled:opacity-50"
        disabled={offline || (!state.enabled && state.status === 'Controls paused')}
        onClick={e => {
          const action = state.enabled ? 'stop' : 'start'
          console.log('[VF-VOICE-DEBUG] OverlayVoice button clicked', { isTrusted: e.isTrusted, action })
          if (e.isTrusted) request(action)
        }}>
        {state.enabled ? 'Stop Voice' : 'Start Voice'}
      </button>
      <label className="flex items-center gap-1"><input type="checkbox" role="switch"
        className="accent-burgundy" checked={state.continuous} disabled={offline}
        onChange={e => { if (e.isTrusted) request(e.target.checked ? 'handsOn' : 'handsOff') }}/>Hands-free</label>
    </div>
    {state.label && <div className="truncate">Heard: {state.label}</div>}
    <div role="status" className="break-words">{state.feedback}</div>
    <details className="mt-1">
      <summary className="cursor-pointer font-semibold text-burgundy">Available Commands</summary>
      {Object.entries(groups).map(([name, commands]) => <p className="mt-1" key={name}><strong>{name}</strong> {commands}</p>)}
      <p>Say Stop listening to turn off the microphone.</p>
    </details>
  </section>
}
