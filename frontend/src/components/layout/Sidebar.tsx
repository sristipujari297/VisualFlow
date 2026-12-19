import { Link, useLocation } from 'react-router-dom'
import {
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Home,
  FileText,
  Globe,
  Mail,
  Image,
  Crosshair,
  Settings,
  Square,
} from 'lucide-react'
import { stopSpeaking } from '../../inputs/voice/TextToSpeech'
import type { ReactNode } from 'react'

interface SidebarProps {
  collapsed?: boolean
  onToggleCollapse?: () => void
}

interface NavItem {
  id: string
  label: string
  icon: ReactNode
  to?: string
  disabled?: boolean
}

const primaryNavItems: NavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    icon: <Home />,
    to: '/dashboard',
  },
  {
    id: 'documents',
    label: 'Documents',
    icon: <FileText />,
    to: '/documents',
  },
  {
    id: 'web-navigator',
    label: 'Web Navigator',
    icon: <Globe />,
    disabled: true,
  },
  {
    id: 'email',
    label: 'Email',
    icon: <Mail />,
    disabled: true,
  },
  {
    id: 'photos',
    label: 'Photos',
    icon: <Image />,
    disabled: true,
  },
  {
    id: 'search',
    label: 'Smart Search',
    icon: <Globe />,
  },
  {
    id: 'media',
    label: 'Media',
    icon: <Play />,
  },
]

const utilityNavItems: NavItem[] = [
  {
    id: 'calibration',
    label: 'Calibration',
    icon: <Crosshair />,
    disabled: true,
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: <Settings />,
  },
]

function renderNavItem(
  { id, label, icon, to, disabled }: NavItem,
  pathname: string,
  hash: string,
  collapsed: boolean
) {
  if (!disabled && to) {
    const isActive = pathname === to && !hash

    return (
      <Link
        className={`nav-item ${isActive ? 'nav-item--active' : ''}`}
        to={to}
        key={id}
        title={collapsed ? label : undefined}
        aria-label={collapsed ? label : undefined}
        aria-current={isActive ? 'page' : undefined}
      >
        <span className="nav-item__icon">{icon}</span>
        <span className="nav-item__label">{label}</span>
      </Link>
    )
  }

  if (!disabled) {
    const isActive =
      pathname === '/dashboard' && hash === `#${id}`

    return (
      <Link
        className={`nav-item ${isActive ? 'nav-item--active' : ''}`}
        to={`/dashboard#${id}`}
        key={id}
        title={collapsed ? label : undefined}
        aria-label={collapsed ? label : undefined}
        aria-current={isActive ? 'page' : undefined}
      >
        <span className="nav-item__icon">{icon}</span>
        <span className="nav-item__label">{label}</span>
      </Link>
    )
  }

  return (
    <button
      className="nav-item nav-item--disabled"
      type="button"
      key={id}
      disabled
      title={`${label} is not wired up yet`}
      aria-label={collapsed ? label : undefined}
    >
      <span className="nav-item__icon">{icon}</span>
      <span className="nav-item__label">{label}</span>
    </button>
  )
}

export default function Sidebar({
  collapsed = false,
  onToggleCollapse,
}: SidebarProps) {
  const { pathname, hash } = useLocation()

  return (
    <aside
      className={`sidebar ${collapsed ? 'sidebar--collapsed' : ''}`}
    >
      <div className="sidebar-top">
        <Link
          className="brand"
          to="/dashboard"
          title={collapsed ? 'VisualFlow' : undefined}
          aria-label="VisualFlow"
        >
          <span className="brand__icon">
            <Play />
          </span>
          <span className="brand__text">VisualFlow</span>
        </Link>

        {onToggleCollapse && (
          <button
            type="button"
            className="sidebar-toggle"
            onClick={onToggleCollapse}
            aria-label={
              collapsed ? 'Expand sidebar' : 'Collapse sidebar'
            }
            title={
              collapsed ? 'Expand sidebar' : 'Collapse sidebar'
            }
          >
            {collapsed ? (
              <PanelLeftOpen size={16} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={16} aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      <nav
        className="sidebar-nav"
        aria-label="Dashboard navigation"
      >
        <div className="sidebar-nav__group">
          {primaryNavItems.map((item) =>
            renderNavItem(item, pathname, hash, collapsed)
          )}
        </div>

        <hr className="sidebar-divider" />

        <div className="sidebar-nav__group">
          {utilityNavItems.map((item) =>
            renderNavItem(item, pathname, hash, collapsed)
          )}
        </div>
      </nav>

      <button
        type="button"
        className="nav-item"
        onClick={() => stopSpeaking()}
        title="Stop speaking"
        aria-label="Stop speaking"
      >
        <span className="nav-item__icon">
          <Square />
        </span>
        <span className="nav-item__label">
          Stop speaking
        </span>
      </button>
    </aside>
  )
}