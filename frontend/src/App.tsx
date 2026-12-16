import Sidebar from './components/layout/Sidebar'
import Dashboard from './pages/Dashboard'
import './dashboard.css'

export default function App() {
  return (
    <div className="app-shell">
      <Sidebar />
      <Dashboard />
    </div>
  )
}