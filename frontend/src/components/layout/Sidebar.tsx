
import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Home,
  FileText,
  Globe,
  Mail,
  Image,
  Play,
  Hand,
  Crosshair,
  Settings,
  X,
  type LucideIcon,
} from 'lucide-react';

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
}

const primaryNavItems: NavItem[] = [
  { label: 'Overview', to: '/dashboard', icon: Home },
  { label: 'Documents', to: '/documents', icon: FileText },
  { label: 'Web Navigator', to: '/web', icon: Globe },
  { label: 'Email', to: '/email', icon: Mail },
  { label: 'Photos', to: '/photos', icon: Image },
  { label: 'Media', to: '/media', icon: Play },
];

const secondaryNavItems: NavItem[] = [
  { label: 'Gesture Lab', to: '/gesture-lab', icon: Hand },
  { label: 'Calibration', to: '/calibration', icon: Crosshair },
  { label: 'Settings', to: '/settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen = false,
  onClose,
}) => {
  const renderNavItem = (item: NavItem) => {
    const Icon = item.icon;

    return (
      <NavLink
        key={item.to}
        to={item.to}
        onClick={onClose}
        className={({ isActive }) =>
          `group flex items-center gap-3.5 rounded-full px-4 py-3 text-[15px] font-medium transition-all duration-200 ${
            isActive
              ? 'bg-gradient-to-r from-[#9E2A4B] to-burgundy text-white shadow-pill'
              : 'text-ink/85 hover:bg-blush/50 hover:text-burgundy'
          }`
        }
      >
        {({ isActive }) => (
          <>
            <Icon
              className={`h-[19px] w-[19px] shrink-0 transition-colors ${
                isActive
                  ? 'text-white'
                  : 'text-ink/80 group-hover:text-burgundy'
              }`}
              strokeWidth={1.75}
            />
            <span className="truncate">{item.label}</span>
          </>
        )}
      </NavLink>
    );
  };

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-ink/20 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary Sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex w-[236px] flex-col justify-between overflow-hidden rounded-r-[28px] border-r border-white/70 bg-[#FAF6F8]/95 px-4 py-7 shadow-soft backdrop-blur-sm transition-transform duration-300 lg:static lg:my-3 lg:ml-3 lg:rounded-[28px] lg:border ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Decorative bottom wave */}
        <svg
          className="pointer-events-none absolute bottom-0 left-0 w-full text-[#EAE2EE]"
          viewBox="0 0 240 120"
          fill="none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 64C54 22 118 20 184 68C208 85 226 96 240 100V120H0V64Z"
            fill="currentColor"
            fillOpacity="0.65"
          />
        </svg>

        <div className="relative z-10 flex flex-col">
          {/* Brand Logo */}
          <div className="mb-9 flex items-center justify-between px-3">
            <NavLink to="/web" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center text-burgundy">
                <svg
                  viewBox="0 0 28 28"
                  className="h-7 w-7"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <path
                    d="M6 4.75L23 14L6 23.25V4.75Z"
                    stroke="#8B2242"
                    strokeWidth="2.1"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>

              <span className="font-serif text-[22px] font-semibold tracking-tight">
                <span className="text-ink">Visual</span>
                <span className="text-burgundy">Flow</span>
              </span>
            </NavLink>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-muted hover:bg-blush/50 hover:text-burgundy lg:hidden"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Primary Modules */}
          <nav className="flex flex-col gap-1.5" aria-label="Main Modules">
            {primaryNavItems.map(renderNavItem)}
          </nav>

          {/* Secondary Links */}
          <div className="mt-8 border-t border-line/60 pt-5">
            <nav
              className="flex flex-col gap-1.5"
              aria-label="System Preferences"
            >
              {secondaryNavItems.map(renderNavItem)}
            </nav>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
