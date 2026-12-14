import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';

interface MainLayoutProps {
  children?: React.ReactNode;
}

export const MainLayout: React.FC<MainLayoutProps> = ({ children }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="relative flex min-h-screen w-full overflow-x-hidden bg-gradient-to-br from-[#F7EFF4] via-[#F2EFF7] to-[#ECE7F3] text-ink">
      {/* Subtle ambient background wave at bottom right */}
      <svg
        className="pointer-events-none fixed bottom-0 right-0 z-0 h-36 w-full text-[#E5DFEE]"
        viewBox="0 0 1440 160"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0 128C260 156 520 84 820 108C1080 129 1260 64 1440 92V160H0V128Z"
          fill="currentColor"
          fillOpacity="0.65"
        />
      </svg>

      {/* Shared Left Sidebar */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col px-4 py-5 sm:px-7 lg:px-9 lg:py-6">
        {/* Top utility bar on mobile; floats neatly aligned with page header on desktop */}
        <div className="mb-4 lg:hidden">
          <Navbar onOpenSidebar={() => setSidebarOpen(true)} />
        </div>

        <div className="relative mx-auto w-full max-w-[1260px] flex-1">
          {/* Desktop top-right notification & user pill aligned with page header */}
          <div className="hidden lg:absolute lg:right-0 lg:top-1 lg:z-20 lg:block">
            <Navbar />
          </div>

          <main className="w-full">{children ?? <Outlet />}</main>
        </div>
      </div>
    </div>
  );
};

export default MainLayout;
