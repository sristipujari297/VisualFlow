import { useEffect, useState } from 'react'
import { services } from '../inputs/voice/IntentProcessor'
import { speakText, stopSpeaking } from '../inputs/voice/TextToSpeech'
import { useVoiceRecognition } from '../hooks/useVoiceRecognition'
import { useAssist } from '../services/assistant'
import { defaults, languages, save, savesLocally, useSettings, type Settings } from '../services/preferences'

type Keys<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings]

export default function SettingsPage() {
  const assist = useAssist()
  const prefs = useSettings()
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [message, setMessage] = useState('')
  const [heard, setHeard] = useState('')
  const mic = useVoiceRecognition(text => {
    setHeard(text)
    setMessage(assist(text) ?? 'Speech detected.')
  })
  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth) return
    const load = () => setVoices(synth.getVoices())
    load()
    synth.addEventListener('voiceschanged', load)
    return () => synth.removeEventListener('voiceschanged', load)
  }, [])

  function toggle(key: Keys<boolean>, label: string) {
    return <label><input type="checkbox" checked={prefs[key]} onChange={e => {
      if (key === 'spoken') stopSpeaking()
      save({ [key]: e.target.checked })
    }} /> {label}</label>
  }
  function choice<K extends Keys<number | string>>(key: K, label: string, items: readonly Settings[K][], suffix = '') {
    return <label>{label} <select value={prefs[key]} onChange={event => {
      const value = items[event.target.selectedIndex]
      save({ [key]: value })
    }}>{items.map(item => <option value={item} key={item}>{item}{suffix}</option>)}</select></label>
  }
  function slider(key: 'rate' | 'pitch' | 'volume', label: string) {
    return <label>{label} · {prefs[key]} <input type="range" min={key === 'rate' ? .5 : 0}
      max={key === 'volume' ? 1 : 2} step=".1" value={prefs[key]}
      onChange={event => save({ [key]: event.target.valueAsNumber })} /></label>
  }

  return <main className="vf-page">
    <a href="#overview">← Dashboard</a>
    <h1>Settings</h1>
    <p role="status">{savesLocally() ? 'Preferences save automatically on this device.' : 'Storage unavailable. Changes may not persist.'}</p>
    <section>
      <h2>Voice recognition</h2>
      {choice('language', 'English locale', languages)}
      {toggle('continuous', 'Hands-free listening after activation')}
      <p>{'SpeechRecognition' in window || 'webkitSpeechRecognition' in window
        ? 'Recognition supported. Test to check microphone access.' : 'Speech recognition unavailable.'}</p>
      <button aria-pressed={mic.listening} onClick={mic.listening ? mic.stop : mic.start}>
        {mic.listening ? 'Listening · Stop' : 'Test microphone'}</button>
      <span role="status">{mic.message || message}</span>
      {prefs.transcript && heard && <p>Heard “{heard}”</p>}
    </section>
    <section>
      <h2>Spoken assistance</h2>
      {toggle('spoken', 'Speak assistant feedback')}
      <label>Voice <select value={prefs.voice} onChange={e => save({ voice: e.target.value })}>
        <option value="">Browser default</option>
        {voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
      </select></label>
      {slider('rate', 'Speech rate')}{slider('pitch', 'Pitch')}{slider('volume', 'Speech volume')}
      <button onClick={() => {
        mic.stop()
        setMessage(speakText('Welcome to VisualFlow.') ? 'Voice test requested.' : 'Speech unavailable.')
      }}>Test voice</button>
      <button onClick={stopSpeaking}>Stop speaking</button>
    </section>
    <section>
      <h2>Accessibility</h2>
      {toggle('reduced', 'Reduce motion')}{toggle('contrast', 'High contrast')}
      {choice('size', 'Text size', [100,112,125], '%')}
      {toggle('transcript', 'Show command transcript')}{toggle('feedback', 'Show command feedback')}
    </section>
    <section>
      <h2>Media</h2>
      {choice('seek', 'Seek duration', [5,10,15,30], ' s')}
      {choice('step', 'Volume adjustment', [5,10,15], '%')}
      {choice('speed', 'Initial playback speed', Array.from({length:12}, (_, i) => (i+1)/4), '×')}
    </section>
    <section>
      <h2>Search and privacy</h2>
      {choice('service', 'Default service', services)}
      {toggle('history', 'Keep recent searches on this device')}
      <button onClick={() => save({}, [])}>Clear history</button>
    </section>
    <button onClick={() => {
      if (confirm('Restore defaults and clear local search history?')) {
        mic.stop()
        stopSpeaking()
        save(defaults, [])
        setHeard('')
        setMessage('')
      }
    }}>Restore defaults</button>
  </main>
}
