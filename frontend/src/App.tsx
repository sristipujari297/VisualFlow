import { useVoiceController, VoiceContext } from './hooks/useVoiceRecognition'
import FloatingAssistant from './components/controls/FloatingAssistant'
import { useEffect, useState } from 'react'
import Sidebar from './components/layout/Sidebar'
import Dashboard from './pages/Dashboard'
import './dashboard.css'
import MediaPage from './modules/media/MediaPage'

import SearchPage from './pages/SearchPage'
import SettingsPage from './pages/SettingsPage'
import { currentPage } from './services/assistant'
import { useSettings } from './services/preferences'
import { stopSpeaking } from './inputs/voice/TextToSpeech'
import './preferences.css'

export default function App() {
  const [page, setPage] = useState(currentPage)
  const prefs = useSettings()
  const voice = useVoiceController()
  useEffect(() => {
    const navigate = () => {
      stopSpeaking()
      setPage(currentPage())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    const root = document.documentElement
    root.style.fontSize = prefs.size + '%'
    root.classList.toggle('vf-reduced', prefs.reduced)
    root.classList.toggle('vf-contrast', prefs.contrast)
  }, [prefs.size, prefs.reduced, prefs.contrast])

  return (
    <VoiceContext.Provider value={voice}>
    <div className="app-shell">
      <Sidebar page={page} />
      {page === 'media' ? <MediaPage /> : page === 'search' ? <SearchPage /> :
        page === 'settings' ? <SettingsPage /> : <Dashboard />}
    </div>
    <FloatingAssistant page={page} />
    </VoiceContext.Provider>
  )
}
