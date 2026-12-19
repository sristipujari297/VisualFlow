import React, { useState } from 'react';
import { Bell, ChevronDown, Menu } from 'lucide-react';

interface NavbarProps {
  onOpenSidebar?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenSidebar }) => {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex items-center justify-between gap-3 lg:justify-end">
      {/* Mobile hamburger trigger */}
      <button
        type="button"
        onClick={onOpenSidebar}
        className="inline-flex items-center justify-center rounded-xl border border-line bg-card p-2.5 text-ink shadow-tile transition hover:border-rose/40 hover:text-burgundy lg:hidden"
        aria-label="Open navigation menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Right notification & user profile controls */}
      <div className="relative flex items-center gap-3.5">
        <button
          type="button"
          className="relative flex h-10 w-10 items-center justify-center rounded-full text-ink/85 transition hover:bg-white/70 hover:text-burgundy focus:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40"
          aria-label="Notifications"
        >
          <Bell className="h-[21px] w-[21px]" strokeWidth={1.8} />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="flex items-center gap-2.5 rounded-full border border-white/80 bg-[#FAF9FC]/90 py-1.5 pl-1.5 pr-3.5 text-sm font-medium text-ink shadow-tile transition hover:border-line hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#9D98AE] text-white">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="currentColor"
                aria-hidden="true"
              >
                <circle cx="12" cy="8.5" r="3.5" />
                <path d="M5.5 19.2c0-3.1 2.9-5.2 6.5-5.2s6.5 2.1 6.5 5.2" />
              </svg>
            </span>
            <span className="text-[14px] font-medium text-ink">User</span>
            <ChevronDown className="h-3.5 w-3.5 text-muted" strokeWidth={2} />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 z-30 mt-2 w-44 rounded-2xl border border-line bg-card p-1.5 shadow-soft"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex w-full items-center rounded-xl px-3 py-2 text-left text-sm text-ink transition hover:bg-blush/40 hover:text-burgundy"
              >
                Profile
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex w-full items-center rounded-xl px-3 py-2 text-left text-sm text-muted transition hover:bg-blush/40 hover:text-burgundy"
              >
                Preferences
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Navbar;
