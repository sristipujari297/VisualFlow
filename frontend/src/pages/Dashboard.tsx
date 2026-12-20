import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AccountDropdown from '../components/common/AccountDropdown'
import CommandPreview from '../components/controls/CommandPreview'
import { useAuth } from '../contexts/AuthContext'
import { getCalibrationRecords } from '../services/calibrationService'
import { getUserProfile } from '../services/profileService'

import type { ReactNode } from 'react'

interface StatusItem {
  id: string
  label: string
  statusText: 'Not set up' | 'Set up done' | 'Not connected' | 'Checking...' | 'Unavailable'
  isReady?: boolean
  icon: ReactNode
}

interface ModuleItem {
  id: string
  name: string
  description: string
  tone: 'cream' | 'slate' | 'burgundy'
  icon: ReactNode
}

function HeadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a7 7 0 0 0-7 7c0 2.4 1.1 4.2 1.8 5.2.3.5.4 1 .3 1.6L6.6 20h7.9l.5-2.5c1.8-.3 3-1.4 3.2-3.2l.3-1.5 1.2-.8c.4-.3.4-.9 0-1.3L18.5 9A6.8 6.8 0 0 0 12 3Z" />
    </svg>
  )
}

function HandIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 11V6a1.5 1.5 0 0 0-3 0v4" />
      <path d="M15 10V4.5a1.5 1.5 0 0 0-3 0V10" />
      <path d="M12 10V5.5a1.5 1.5 0 0 0-3 0V12" />
      <path d="M9 12.5 7.3 10.8a1.5 1.5 0 0 0-2.1 2.1l3.6 5.2A5 5 0 0 0 13 20h1.5a4.5 4.5 0 0 0 4.5-4.5V11a1.5 1.5 0 0 0-3 0" />
    </svg>
  )
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <line x1="12" y1="18" x2="12" y2="21" />
      <line x1="9" y1="21" x2="15" y2="21" />
    </svg>
  )
}

function ChromeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="#fff" />
      <path d="M12 2.5A9.5 9.5 0 0 1 20.2 7.2H12a4.8 4.8 0 0 0-4.2 2.4L4.7 4.3A9.5 9.5 0 0 1 12 2.5Z" fill="#DB4437" />
      <path d="M4.7 4.3 7.8 9.6A4.8 4.8 0 0 0 12 16.8l-3.1 4.1A9.5 9.5 0 0 1 4.7 4.3Z" fill="#0F9D58" />
      <path d="M20.2 7.2A9.5 9.5 0 0 1 8.9 20.9L12 16.8a4.8 4.8 0 0 0 4.2-7.2h4Z" fill="#F4B400" />
      <circle cx="12" cy="12" r="4.8" fill="#fff" />
      <circle cx="12" cy="12" r="3.6" fill="#4285F4" />
    </svg>
  )
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  )
}

function PlayOutlineIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="6 4 20 12 6 20 6 4" />
    </svg>
  )
}

function ArrowRightIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="13 6 19 12 13 18" />
    </svg>
  )
}

function DocumentCardIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <polyline points="14 3 14 8 19 8" />
      <line x1="9" y1="13" x2="15" y2="13" />
      <line x1="9" y1="17" x2="13" y2="17" />
    </svg>
  )
}

function GlobeCardIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <line x1="3.5" y1="9" x2="20.5" y2="9" />
      <line x1="3.5" y1="15" x2="20.5" y2="15" />
    </svg>
  )
}

function MailCardIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <polyline points="3 7 12 13 21 7" />
    </svg>
  )
}

function PhotosCardIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9" r="1.5" />
      <path d="m21 15-5-5L5 20" />
    </svg>
  )
}

const trackingStatuses: StatusItem[] = [
  { id: 'head', label: 'Head Tracking', statusText: 'Not set up', icon: <HeadIcon /> },
  { id: 'hand', label: 'Hand Tracking', statusText: 'Not set up', icon: <HandIcon /> },
  { id: 'voice', label: 'Voice Control', statusText: 'Not set up', icon: <MicIcon /> },
]

const extensionStatus: StatusItem = {
  id: 'extension',
  label: 'Chrome Extension',
  statusText: 'Not connected',
  icon: <ChromeIcon />,
}

const modules: ModuleItem[] = [
  {
    id: 'documents',
    name: 'Documents',
    description: 'Read and navigate PDFs and presentations.',
    tone: 'cream',
    icon: <DocumentCardIcon />,
  },
  {
    id: 'web',
    name: 'Web Navigation',
    description: 'Browse, scroll and interact with websites.',
    tone: 'slate',
    icon: <GlobeCardIcon />,
  },
  {
    id: 'email',
    name: 'Email',
    description: 'Access, read and manage your emails.',
    tone: 'slate',
    icon: <MailCardIcon />,
  },
  {
    id: 'photos',
    name: 'Visual Discovery',
    description: 'Search and explore your photos.',
    tone: 'cream',
    icon: <PhotosCardIcon />,
  },
  {
    id: 'media',
    name: 'Media',
    description: 'Play, pause and control videos and audio.',
    tone: 'burgundy',
    icon: <PlayOutlineIcon />,
  },
]

function StatusChip({ label, statusText, isReady, icon }: StatusItem) {
  return (
    <div className="status-chip">
      <span className="status-chip__icon">{icon}</span>
      <div className="status-chip__meta">
        <span className="status-chip__label">{label}</span>
        <span
          className={`status-chip__state ${
            isReady ? 'status-chip__value--ready' : ''
          }`}
        >
          <span
            className={`status-dot ${isReady ? 'status-dot--done' : ''}`}
            aria-hidden="true"
          />
          {statusText}
        </span>
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()

  const [setupStatus, setSetupStatus] = useState<{
    loading: boolean
    error: boolean
    headDone: boolean
    handDone: boolean
    voiceDone: boolean
  }>({
    loading: true,
    error: false,
    headDone: false,
    handDone: false,
    voiceDone: false,
  })

  useEffect(() => {
    if (authLoading || !user) return
    let isMounted = true

    const loadStatuses = async () => {
      setSetupStatus((prev) => ({ ...prev, loading: true, error: false }))
      try {
        const [profile, records] = await Promise.all([
          getUserProfile(user.id),
          getCalibrationRecords(user.id),
        ])
        if (!isMounted) return

        const headRec = records.find((r) => r.interaction_type === 'head')
        const handRec = records.find((r) => r.interaction_type === 'hand')

        const headDone = Boolean(
          profile.head_tracking_enabled && headRec?.status === 'completed'
        )
        const handDone = Boolean(
          profile.hand_tracking_enabled && handRec?.status === 'completed'
        )
        const voiceDone = Boolean(profile.voice_control_enabled)

        if (import.meta.env.DEV) {
          console.debug('[Dashboard] Setup status resolved:', {
            authLoading,
            head_tracking_enabled: profile.head_tracking_enabled,
            hand_tracking_enabled: profile.hand_tracking_enabled,
            voice_control_enabled: profile.voice_control_enabled,
            calibration_completed: profile.calibration_completed,
            calibrationRecords: records.map((r) => ({
              type: r.interaction_type,
              status: r.status,
            })),
            calculated: { headDone, handDone, voiceDone },
          })
        }

        setSetupStatus({
          loading: false,
          error: false,
          headDone,
          handDone,
          voiceDone,
        })
      } catch (err) {
        if (!isMounted) return
        if (import.meta.env.DEV) {
          console.error('[Dashboard] Failed to load setup status:', err)
        }
        setSetupStatus({
          loading: false,
          error: true,
          headDone: false,
          handDone: false,
          voiceDone: false,
        })
      }
    }

    void loadStatuses()
    return () => {
      isMounted = false
    }
  }, [authLoading, user])

  const rawFullName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.name as string | undefined) ||
    user?.email?.split('@')[0] ||
    'User'
  const fullName = rawFullName.trim() || 'User'
  const firstName = fullName.split(/\s+/)[0] || 'User'

  return (
    <main className="dashboard" id="overview">
      <header className="dashboard-header">
        <div className="dashboard-header__top">
          <div>
            <h1 className="dashboard-title">
              Welcome, <span className="dashboard-title__accent">{firstName}!</span>
            </h1>
            <p className="dashboard-subtitle">
              Control your digital applications using head movements, hand gestures and voice commands.
            </p>
          </div>

          <div className="header-actions">
            <button
              className="icon-btn"
              type="button"
              disabled
              aria-label="Notifications"
              title="Notifications are not wired up yet"
            >
              <BellIcon />
            </button>
            <AccountDropdown />
          </div>
        </div>

        <div className="status-row" aria-label="System integration status">
          <div className="status-group">
            {trackingStatuses.map((item) => {
              const isReady =
                !setupStatus.loading &&
                !setupStatus.error &&
                ((item.id === 'head' && setupStatus.headDone) ||
                  (item.id === 'hand' && setupStatus.handDone) ||
                  (item.id === 'voice' && setupStatus.voiceDone))
              const statusText = setupStatus.loading
                ? 'Checking...'
                : setupStatus.error
                ? 'Unavailable'
                : isReady
                ? 'Set up done'
                : 'Not set up'
              return (
                <StatusChip
                  key={item.id}
                  {...item}
                  statusText={statusText}
                  isReady={isReady}
                />
              )
            })}
          </div>

          <span className="status-divider" aria-hidden="true" />

          <StatusChip {...extensionStatus} />

          <button
            className="calibrate-btn"
            type="button"
            disabled
            title="Calibration is not wired up yet"
          >
            <span className="calibrate-btn__icon">
              <GearIcon />
            </span>
            <span>Calibrate</span>
          </button>
        </div>
      </header>

      <section className="modules-section" id="modules" aria-labelledby="modules-heading">
        <h2 id="modules-heading" className="modules-heading">
          Choose a Module
        </h2>

        <div className="module-grid">
          {modules.map(({ id, name, description, tone, icon }) => {
            const isDocuments = id === 'documents'
            const isMedia = id === 'media'
            const isWeb = id === 'web'
            const isEnabled = isDocuments || isMedia || isWeb

            return (
              <button
                className={`module-card module-card--${tone}`}
                type="button"
                key={id}
                onClick={
                  isDocuments
                    ? () => navigate('/documents')
                    : isMedia
                      ? () => { window.location.hash = 'media' }
                      : isWeb
                        ? () => navigate('/web')
                        : undefined
                }
                aria-disabled={isEnabled ? undefined : true}
                title={
                  isDocuments
                    ? 'Open Documents'
                    : isMedia
                      ? 'Open Media'
                      : isWeb
                        ? 'Open Web Navigator'
                      : `${name} module is not wired up yet`
                }
              >
                <div className="module-card__body">
                  <span className="module-card__icon">{icon}</span>
                  <h3 className="module-card__title">{name}</h3>
                  <p className="module-card__desc">{description}</p>
                </div>
                <span className="module-card__arrow" aria-hidden="true">
                  <ArrowRightIcon />
                </span>
              </button>
            )
          })}
        </div>
      </section>
      <div className="vf-links"><a href="#search">Smart Search ↗</a><a href="#settings">Settings</a></div>
      <CommandPreview />
    </main>
  )
}
