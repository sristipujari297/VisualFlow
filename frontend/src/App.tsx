
import { Navigate, Route, Routes } from 'react-router-dom';

import MainLayout from './components/layout/MainLayout';
import ProtectedRoute from './components/ProtectedRoute';
import Sidebar from './components/layout/Sidebar';

import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import SetupPage from './pages/SetupPage';
import AuthCallbackPage from './pages/AuthCallbackPage';
import Dashboard from './pages/Dashboard';
import DocumentsPage from './pages/DocumentsPage';

import { WebPage } from './modules/web/WebPage';
import { GestureIndicator } from './components/tracking/GestureIndicator';
import { FloatingControlPanel } from './components/controls/FloatingControlPanel';

import './dashboard.css';

export function App() {
  return (
    <Routes>
      {/* Prisha's public authentication and landing pages */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />

      {/* Protected setup */}
      <Route
        path="/setup"
        element={
          <ProtectedRoute>
            <SetupPage />
          </ProtectedRoute>
        }
      />

      {/* Prisha's protected dashboard pages */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <div className="app-shell">
              <Sidebar />
              <Dashboard />
            </div>
          </ProtectedRoute>
        }
      />

      <Route
        path="/documents"
        element={
          <ProtectedRoute>
            <div className="app-shell">
              <Sidebar />
              <DocumentsPage />
            </div>
          </ProtectedRoute>
        }
      />

      {/* Your existing VisualFlow functionality */}
      <Route
        path="/floating-control"
        element={<FloatingControlPanel />}
      />

      <Route element={<MainLayout />}>
        <Route path="/web" element={<WebPage />} />
        <Route path="/gesture-lab" element={<GestureIndicator />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
