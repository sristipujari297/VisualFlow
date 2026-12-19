
import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';

import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import SetupPage from './pages/SetupPage';
import CalibrationPage from './pages/CalibrationPage';
import AuthCallbackPage from './pages/AuthCallbackPage';

import ProtectedRoute from './components/ProtectedRoute';

import Sidebar from './components/layout/Sidebar';
import Dashboard from './pages/Dashboard';
import DocumentsPage from './pages/DocumentsPage';
import HeadTrackingTestPage from './pages/HeadTrackingTestPage';
import './dashboard.css';

export function App() {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />

      <Route path="/login" element={<LoginPage />} />

      <Route path="/register" element={<RegisterPage />} />

      <Route
        path="/setup"
        element={
          <ProtectedRoute>
            <SetupPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/calibration"
        element={
          <ProtectedRoute>
            <CalibrationPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/auth/callback"
        element={<AuthCallbackPage />}
      />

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
              <Sidebar
                collapsed={isSidebarCollapsed}
                onToggleCollapse={() => setIsSidebarCollapsed((c) => !c)}
              />
              <DocumentsPage onViewerOpenChange={setIsSidebarCollapsed} />
            </div>
          </ProtectedRoute>
        }
      />

      <Route
        path="/head-tracking-test"
        element={
          <ProtectedRoute>
            <HeadTrackingTestPage />
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

export default App;
