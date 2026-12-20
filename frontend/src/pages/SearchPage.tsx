import { useState } from 'react'
import { Search } from 'lucide-react'
import AccountDropdown from '../components/common/AccountDropdown'
import { services, recognizeSearch, type SearchIntent, type Service } from '../inputs/voice/IntentProcessor'
import { useVoiceRecognition } from '../hooks/useVoiceRecognition'
import { searchUrl, openSearch, copyPhotoQuery, photosGuidance } from '../services/search'
import { historyItems, save, savesLocally, useSettings } from '../services/preferences'
import { speakText } from '../inputs/voice/TextToSpeech'
import { assist } from '../services/assistant'
import { recognizeCommand } from '../inputs/voice/CommandRecognizer'

export default function SearchPage() {
  const prefs = useSettings()
  const [service, setService] = useState<Service | ''>('')
  const [text, setText] = useState('')
  const [intent, setIntent] = useState<SearchIntent | null>(null)
  const [notice, setNotice] = useState('')
  const [heard, setHeard] = useState('')
  const recent = historyItems()
  function search(input: string, source: SearchIntent['source']) {
    mic.clearMessage()
    setIntent(null)
    setHeard(source === 'voice' ? input : '')
    const answer = source === 'voice' || !service ? assist(input) : null
    if (answer) return setNotice(answer)
    const explicit = recognizeSearch(input, source)
    const result: SearchIntent | null = explicit ?? (service && source === 'manual' && input.trim()
      ? { service, source, intent: 'search', query: input.trim() }
      : recognizeCommand(input, source) ? null : recognizeSearch(input, source, service || prefs.service))
    const missingPhotoQuery = !explicit && result?.service === 'Google Photos' && (
      !/[\p{L}\p{N}\p{So}]/u.test(result.query) ||
      /^(?:search (?:google )?photos for|(?:find|show) (?:pictures|photos) of)\s*[.,!?]*$/i.test(input.trim())
    )
    if (!result || missingPhotoQuery) return setNotice('Enter a query or name a supported service and topic.')
    setIntent(result)
    if (prefs.history && input.length <= 500) {
      save({}, [{ service: result.service, text: input }, ...recent.filter(r => r.text !== input)])
    }
    if (result.service === 'Google Photos') {
      setNotice(photosGuidance)
      if (prefs.spoken) speakText(photosGuidance)
    } else {
      setNotice(openSearch(result) ? 'Search link sent to a new tab. Check results there.' :
        'New tab unavailable. Use Open Results below.')
    }
  }
  const mic = useVoiceRecognition(input => search(input, 'voice'))
  return <main className="vf-page">
    <header className="dashboard-header" style={{ marginBottom: '1.5rem' }}>
      <div className="dashboard-header__top">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div
            style={{
              width: '3.5rem',
              height: '3.5rem',
              borderRadius: '1.1rem',
              background: 'linear-gradient(145deg, #FAF3F6 0%, #F3E5EC 100%)',
              border: '1px solid rgba(255,255,255,0.9)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--burgundy)',
              flexShrink: 0,
            }}
            aria-hidden="true"
          >
            <Search size={24} strokeWidth={1.75} />
          </div>
          <div>
            <h1 className="dashboard-title">
              Smart <span className="dashboard-title__accent">Search</span>
            </h1>
            <p className="dashboard-subtitle">
              Choose a service or name one in your command. Searches open outside VisualFlow.
            </p>
          </div>
        </div>
        <div className="header-actions">
          <AccountDropdown />
        </div>
      </div>
    </header>
    <section>
      <form onSubmit={event => { event.preventDefault(); mic.stop(); search(text, 'manual') }}>
        <label>Search in <select value={service} onChange={e => { setService(e.target.value as Service | ''); setIntent(null); setNotice('') }}>
          <option value="">Auto · default {prefs.service}</option>
          {services.map(s => <option key={s}>{s}</option>)}
        </select></label>
        <input type="search" aria-label="Search query" placeholder="Search Google for binary trees"
          value={text} onChange={e => { setText(e.target.value); setIntent(null); setNotice(''); setHeard('') }} />
        <button className="primary">Search</button>
        <button type="button" aria-pressed={mic.listening} onClick={mic.listening ? mic.stop : mic.start}>
          {mic.listening ? 'Listening · Stop' : 'Speak search'}</button>
      </form>
      {prefs.transcript && heard && <p>Heard “{heard}”</p>}
      {intent && <p><strong>{intent.service}</strong> · {intent.filter === 'from' && 'From '}{intent.query}</p>}
      <p role="status">{mic.message || notice}</p>
      {intent && <>
        {intent.service === 'Google Photos' && <button onClick={async () => setNotice(await copyPhotoQuery(intent.query))}>Copy Query</button>}
        <a className="primary" href={searchUrl(intent)} target="_blank" rel="noopener noreferrer">
          {intent.service === 'Google Photos' ? 'Open Google Photos' : 'Open Results'} ↗</a>
      </>}
      <h2>Try a command</h2>
      {['Find videos about React','Find unread emails','Find PDFs in Drive','Find photos of beaches'].map(example =>
        <button key={example} onClick={() => { setHeard(''); setText(example); setIntent(null); setNotice('') }}>{example}</button>)}
    </section>
    <section>
      <label><input type="checkbox" checked={prefs.history} onChange={e => save({ history: e.target.checked })} />
        Save up to eight recent searches on this device</label>
      {!savesLocally() && <p>Local storage unavailable. Changes may not persist.</p>}
      {prefs.history && <>
        <button onClick={() => save({}, [])}>Clear history</button>
        {recent.map((item, i) => <div key={i}>
          <button onClick={() => { setHeard(''); setText(item.text); setService(item.service); setIntent(null); setNotice('') }}>
            {item.service} · {item.text}</button>
          <button onClick={() => save({}, recent.filter((_, index) => index !== i))}>Remove</button>
        </div>)}
      </>}
    </section>
  </main>
}
