import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MainLayout } from './components/layout/MainLayout';
import { WebPage } from './modules/web/WebPage';
import { GestureIndicator } from './components/tracking/GestureIndicator';
import { FloatingControlPanel } from './components/controls/FloatingControlPanel';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/floating-control" element={<FloatingControlPanel />} />
        <Route element={<MainLayout />}>
          <Route path="/" element={<Navigate to="/web" replace />} />
          <Route path="/web" element={<WebPage />} />
          <Route path="/gesture-lab" element={<GestureIndicator />} />
          {/* Fallback keeps existing navigation paths valid while other module pages remain untouched */}
          <Route path="*" element={<Navigate to="/web" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
};

export default App;
