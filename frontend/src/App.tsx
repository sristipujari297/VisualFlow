import { useEffect, useState } from 'react';
import {
  Navigate,
  Outlet,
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
import { FloatingControlPanel } from './components/controls/FloatingControlPanel';

// Arya's voice integration
import {
  useVoiceController,
  VoiceContext,
} from './hooks/useVoiceRecognition';

import FloatingAssistant from './components/controls/FloatingAssistant';
import { currentPage, type DocumentState } from './services/assistant';
import { useSettings } from './services/preferences';
import { stopSpeaking } from './inputs/voice/TextToSpeech';

// Styles
import './dashboard.css';
import './preferences.css';

export function AssistantLayout({ documentState }: { documentState?: DocumentState }) {
  const location = useLocation();
  const page = currentPage(location);
  const voice = useVoiceController(location.pathname + location.hash);

  return (
    <VoiceContext.Provider value={voice}>
      <Outlet />
      <FloatingAssistant page={page} documentState={page === 'documents' ? documentState : undefined} />
    </VoiceContext.Provider>
  );
}

function DashboardLayout() {
  const page = currentPage(useLocation());
  const prefs = useSettings();

  useEffect(() => {
    stopSpeaking();
    window.scrollTo(0, 0);
  }, [page]);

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
  );
}

export function App() {
  const [documentState, setDocumentState] = useState<DocumentState>();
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

      <Route element={
        <ProtectedRoute>
          <AssistantLayout documentState={documentState} />
        </ProtectedRoute>
      }>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/calibration" element={<CalibrationPage />} />
        <Route path="/dashboard" element={<DashboardLayout />} />
        <Route path="/documents" element={
          <div className="app-shell">
            <Sidebar
              collapsed={isSidebarCollapsed}
              onToggleCollapse={() => setIsSidebarCollapsed((c) => !c)}
            />
            <DocumentsPage
              onViewerOpenChange={setIsSidebarCollapsed}
              onDocumentChange={setDocumentState}
            />
          </div>
        } />
        <Route path="/head-tracking-test" element={<HeadTrackingTestPage />} />
        <Route element={<MainLayout />}>
          <Route path="/web" element={<WebPage />} />
        </Route>
      </Route>

      {/* The extension panel is a separate embedded surface. */}
      <Route path="/floating-control" element={<FloatingControlPanel />} />

      {/* Fallback for invalid URLs */}

      <Route
        path="*"
        element={<Navigate to="/" replace />}
      />
    </Routes>
  );
}

export default App;
