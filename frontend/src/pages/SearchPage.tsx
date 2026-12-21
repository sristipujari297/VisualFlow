import { useLayoutEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import AccountDropdown from '../components/common/AccountDropdown'
import { services, recognizeSearch, type SearchIntent, type Service } from '../inputs/voice/IntentProcessor'
import { useVoiceRecognition } from '../hooks/useVoiceRecognition'
import { searchUrl, openSearch, copyPhotoQuery, runPhotosSearch } from '../services/search'
import { historyItems, save, savesLocally, useSettings } from '../services/preferences'
import { speakText } from '../inputs/voice/TextToSpeech'
import { useAssist } from '../services/assistant'
import { recognizeCommand } from '../inputs/voice/CommandRecognizer'
import './SearchPage.css'

export default function SearchPage() {
  const assist = useAssist()
  const prefs = useSettings()
  const [service, setService] = useState<Service | ''>('')
  const [text, setText] = useState('')
  const [intent, setIntent] = useState<SearchIntent | null>(null)
  const [notice, setNotice] = useState('')
  const [heard, setHeard] = useState('')
  const recent = historyItems()
  const sequence = useRef(0)
  useLayoutEffect(() => () => { sequence.current++ }, [])
  async function search(input: string, source: SearchIntent['source']) {
    const request = ++sequence.current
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
      setNotice('Waiting for Google Photos...')
      const feedback = await runPhotosSearch(result.query)
      if (request !== sequence.current) return
      setNotice(feedback)
      if (prefs.spoken) speakText(feedback)
    } else {
      setNotice(openSearch(result) ? 'Search link sent to a new tab. Check results there.' :
        'New tab unavailable. Use Open Results below.')
    }
  }
  const mic = useVoiceRecognition(input => search(input, 'voice'))
  return (
    <main className="search-page" aria-labelledby="search-heading">
      <header className="search-page__header">
        <div className="search-page__title-group">
          <div className="search-page__icon" aria-hidden="true">
            <Search size={30} strokeWidth={1.75} />
          </div>
          <div>
            <h1 id="search-heading">Smart <span>Search</span></h1>
            <p>Choose a service or name one in your command. Searches open outside VisualFlow.</p>
          </div>
        </div>
        <AccountDropdown />
      </header>

      <section className="search-panel" aria-label="Search">
        <form onSubmit={event => { event.preventDefault(); mic.stop(); search(text, 'manual') }}>
          <label className="search-service">Search in
            <select value={service} onChange={e => { sequence.current++; setService(e.target.value as Service | ''); setIntent(null); setNotice('') }}>
              <option value="">Auto · default {prefs.service}</option>
              {services.map(s => <option key={s}>{s}</option>)}
            </select>
          </label>
          <div className="search-page__controls">
            <input type="search" aria-label="Search query" placeholder="Search Google for binary trees"
              value={text} onChange={e => { sequence.current++; setText(e.target.value); setIntent(null); setNotice(''); setHeard('') }} />
            <button className="search-page__primary">Search</button>
            <button type="button" aria-pressed={mic.listening} onClick={mic.listening ? mic.stop : mic.start}>
              {mic.listening ? 'Listening · Stop' : 'Speak search'}
            </button>
          </div>
        </form>

        {prefs.transcript && heard && <p className="search-page__detail">Heard “{heard}”</p>}
        {intent && <p className="search-page__detail"><strong>{intent.service}</strong> · {intent.filter === 'from' && 'From '}{intent.query}</p>}
        <p className="search-page__notice" role="status">{mic.message || notice}</p>
        {intent && <div className="search-page__results">
          {intent.service === 'Google Photos' && <button onClick={async () => setNotice(await copyPhotoQuery(intent.query))}>Copy Query</button>}
          <a className="search-page__primary" href={searchUrl(intent)} target="_blank" rel="noopener noreferrer">
            {intent.service === 'Google Photos' ? 'Open Google Photos' : 'Open Results'} ↗</a>
        </div>}

        <div className="search-page__examples">
          <h2>Try a command</h2>
          {['Find videos about React','Find unread emails','Find PDFs in Drive','Find photos of beaches'].map(example =>
          <button key={example} onClick={() => { setHeard(''); setText(example); setIntent(null); setNotice('') }}>{example}</button>)}
        </div>
      </section>

      <section className="search-panel search-page__history" aria-label="Search history">
        <label className="search-page__history-toggle">
          <input type="checkbox" checked={prefs.history} onChange={e => save({ history: e.target.checked })} />
          Save up to eight recent searches on this device
        </label>
        {!savesLocally() && <p className="search-page__detail">Local storage unavailable. Changes may not persist.</p>}
        {prefs.history && <>
          <div className="search-page__history-heading"><h2>Recent searches</h2><button onClick={() => save({}, [])}>Clear history</button></div>
          {recent.map((item, i) => <div className="search-page__history-item" key={i}>
            <button onClick={() => { setHeard(''); setText(item.text); setService(item.service); setIntent(null); setNotice('') }}>
              {item.service} · {item.text}</button>
            <button onClick={() => save({}, recent.filter((_, index) => index !== i))}>Remove</button>
          </div>)}
        </>}
      </section>
    </main>
  )
}
