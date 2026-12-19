import { useEffect, useState } from 'react';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';

// Authentication and setup pages
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import SetupPage from './pages/SetupPage';
import CalibrationPage from './pages/CalibrationPage';
import AuthCallbackPage from './pages/AuthCallbackPage';

// Layouts and protected routes
import ProtectedRoute from './components/ProtectedRoute';
import Sidebar from './components/layout/Sidebar';
import MainLayout from './components/layout/MainLayout';

// Dashboard and modules
import Dashboard from './pages/Dashboard';
import DocumentsPage from './pages/DocumentsPage';
import HeadTrackingTestPage from './pages/HeadTrackingTestPage';
import MediaPage from './modules/media/MediaPage';
import SearchPage from './pages/SearchPage';
import SettingsPage from './pages/SettingsPage';

// Sristi's web and gesture integration
import { WebPage } from './modules/web/WebPage';
import { GestureIndicator } from './components/tracking/GestureIndicator';
import { FloatingControlPanel } from './components/controls/FloatingControlPanel';

// Arya's voice integration
import {
  useVoiceController,
  VoiceContext,
} from './hooks/useVoiceRecognition';

import FloatingAssistant from './components/controls/FloatingAssistant';
import { currentPage } from './services/assistant';
import { useSettings } from './services/preferences';
import { stopSpeaking } from './inputs/voice/TextToSpeech';

// Styles
import './dashboard.css';
import './preferences.css';

function DashboardLayout() {
  const { hash } = useLocation();

  const [page, setPage] = useState(currentPage);
  const prefs = useSettings();
  const voice = useVoiceController();

  useEffect(() => {
    stopSpeaking();
    setPage(currentPage());
    window.scrollTo(0, 0);
  }, [hash]);

  useEffect(() => {
    const root = document.documentElement;

    root.style.fontSize = prefs.size + '%';
    root.classList.toggle('vf-reduced', prefs.reduced);
    root.classList.toggle('vf-contrast', prefs.contrast);

    return () => {
      root.style.fontSize = '';
      root.classList.remove('vf-reduced', 'vf-contrast');
    };
  }, [prefs.size, prefs.reduced, prefs.contrast]);

  return (
    <VoiceContext.Provider value={voice}>
      <div className="app-shell">
        <Sidebar />

        {page === 'media' ? (
          <MediaPage />
        ) : page === 'search' ? (
          <SearchPage />
        ) : page === 'settings' ? (
          <SettingsPage />
        ) : (
          <Dashboard />
        )}
      </div>

      <FloatingAssistant page={page} />
    </VoiceContext.Provider>
  );
}

export function App() {
  const [isSidebarCollapsed, setIsSidebarCollapsed] =
    useState(false);

  return (
    <Routes>
      {/* Public authentication and landing pages */}

      <Route path="/" element={<LandingPage />} />

      <Route path="/login" element={<LoginPage />} />

      <Route path="/register" element={<RegisterPage />} />

      <Route
        path="/auth/callback"
        element={<AuthCallbackPage />}
      />

      {/* Protected setup and calibration */}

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

      {/* Dashboard with voice integration */}

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      />

      {/* Documents with collapsible sidebar */}

      <Route
        path="/documents"
        element={
          <ProtectedRoute>
            <div className="app-shell">
              <Sidebar
                collapsed={isSidebarCollapsed}
                onToggleCollapse={() =>
                  setIsSidebarCollapsed((c) => !c)
                }
              />

              <DocumentsPage
                onViewerOpenChange={setIsSidebarCollapsed}
              />
            </div>
          </ProtectedRoute>
        }
      />

      {/* Head tracking test */}

      <Route
        path="/head-tracking-test"
        element={
          <ProtectedRoute>
            <HeadTrackingTestPage />
          </ProtectedRoute>
        }
      />

      {/* Sristi's floating control panel */}

      <Route
        path="/floating-control"
        element={<FloatingControlPanel />}
      />

      {/* Sristi's Web Navigator and Gesture Lab */}

      <Route
        element={
          <ProtectedRoute>
            <MainLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/web" element={<WebPage />} />

        <Route
          path="/gesture-lab"
          element={<GestureIndicator />}
        />
      </Route>

      {/* Fallback for invalid URLs */}

      <Route
        path="*"
        element={<Navigate to="/" replace />}
      />
    </Routes>
  );
}

export default App;