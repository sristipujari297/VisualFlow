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
  Hand,
  Crosshair,
  Settings,
  Square,
  X,
} from 'lucide-react'
import { stopSpeaking } from '../../inputs/voice/TextToSpeech'
import type { ReactNode } from 'react'

interface SidebarProps {
  collapsed?: boolean
  onToggleCollapse?: () => void
  isOpen?: boolean
  onClose?: () => void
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
    to: '/web',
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
    to: '/dashboard#search',
  },
  {
    id: 'media',
    label: 'Media',
    icon: <Play />,
    to: '/dashboard#media',
  },
]

const utilityNavItems: NavItem[] = [
  {
    id: 'gesture-lab',
    label: 'Gesture Lab',
    icon: <Hand />,
    to: '/gesture-lab',
  },
  {
    id: 'calibration',
    label: 'Calibration',
    icon: <Crosshair />,
    to: '/calibration',
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: <Settings />,
    to: '/dashboard#settings',
  },
]

function renderNavItem(
  { id, label, icon, to, disabled }: NavItem,
  pathname: string,
  hash: string,
  collapsed: boolean,
  onClose?: () => void
) {
  if (!disabled && to) {
    const isActive = `${pathname}${hash}` === to

    return (
      <Link
        className={`nav-item ${isActive ? 'nav-item--active' : ''}`}
        to={to}
        key={id}
        onClick={onClose}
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

export function Sidebar({
  collapsed = false,
  onToggleCollapse,
  isOpen,
  onClose,
}: SidebarProps) {
  const { pathname, hash } = useLocation()

  const hasMobileControls = isOpen !== undefined

  return (
    <>
      {hasMobileControls && isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/20 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary Sidebar"
        className={[
          'sidebar',
          collapsed ? 'sidebar--collapsed' : '',
          hasMobileControls
            ? `fixed inset-y-0 left-0 z-40 transition-transform duration-300 lg:static lg:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'
            }`
            : '',
        ].join(' ')}
      >
        <div className="sidebar-top">
          <Link
            className="brand"
            to="/dashboard"
            onClick={onClose}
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

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 lg:hidden"
              aria-label="Close navigation menu"
            >
              <X size={20} />
            </button>
          )}
        </div>

        <nav
          className="sidebar-nav"
          aria-label="Dashboard navigation"
        >
          <div className="sidebar-nav__group">
            {primaryNavItems.map((item) =>
              renderNavItem(
                item,
                pathname,
                hash,
                collapsed,
                onClose
              )
            )}
          </div>

          <hr className="sidebar-divider" />

          <div className="sidebar-nav__group">
            {utilityNavItems.map((item) =>
              renderNavItem(
                item,
                pathname,
                hash,
                collapsed,
                onClose
              )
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
    </>
  )
}

export default Sidebar