import { useEffect, useState } from 'react'
import Sidebar from './components/layout/Sidebar'
import Dashboard from './pages/Dashboard'
import './dashboard.css'
import MediaPage from './modules/media/MediaPage'

function currentPage() {
  return window.location.hash === '#media' ? 'media' : 'overview'
}

export default function App() {
  const [page, setPage] = useState(currentPage)

  useEffect(() => {
    const navigate = () => setPage(currentPage())
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  return (
    <div className="app-shell">
      <Sidebar page={page} />
      {page === 'media' ? <MediaPage /> : <Dashboard />}
    </div>
  )
}
