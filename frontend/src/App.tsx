
import { Route, Routes } from 'react-router-dom';

import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import SetupPage from './pages/SetupPage';
import AuthCallbackPage from './pages/AuthCallbackPage';

import Sidebar from './components/layout/Sidebar';
import Dashboard from './pages/Dashboard';
import './dashboard.css';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />

      <Route path="/login" element={<LoginPage />} />

      <Route path="/register" element={<RegisterPage />} />

      <Route path="/setup" element={<SetupPage />} />

      <Route
        path="/auth/callback"
        element={<AuthCallbackPage />}
      />

      <Route
        path="/dashboard"
        element={
          <div className="app-shell">
            <Sidebar />
            <Dashboard />
          </div>
        }
      />
    </Routes>
  );
}

export default App;

