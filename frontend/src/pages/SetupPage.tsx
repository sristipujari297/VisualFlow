import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Hand, Mic, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  getUserProfile,
  updateUserPreferences,
} from '../services/profileService';
import type { UserPreferences, UserProfile } from '../services/profileService';
import './SetupPage.css';

interface InteractionOption {
  key: keyof UserPreferences;
  title: string;
  description: string;
  icon: React.ReactNode;
}

const INTERACTION_OPTIONS: InteractionOption[] = [
  {
    key: 'head_tracking_enabled',
    title: 'Head Movements',
    description: 'Navigate and scroll using natural head movements.',
    icon: <User size={22} strokeWidth={1.8} aria-hidden="true" />,
  },
  {
    key: 'hand_tracking_enabled',
    title: 'Hand Gestures',
    description: 'Control your digital content with simple hand gestures.',
    icon: <Hand size={22} strokeWidth={1.8} aria-hidden="true" />,
  },
  {
    key: 'voice_control_enabled',
    title: 'Voice Commands',
    description: 'Use your voice to perform actions hands-free.',
    icon: <Mic size={22} strokeWidth={1.8} aria-hidden="true" />,
  },
];

const DEFAULT_PREFERENCES: UserPreferences = {
  head_tracking_enabled: false,
  hand_tracking_enabled: false,
  voice_control_enabled: false,
};

export const SetupPage: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [preferences, setPreferences] =
    useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [profileLoading, setProfileLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    const prevMargin = document.body.style.margin;
    const prevPadding = document.body.style.padding;
    document.body.style.margin = '0';
    document.body.style.padding = '0';
    return () => {
      document.body.style.margin = prevMargin;
      document.body.style.padding = prevPadding;
    };
  }, []);

  // Redirect unauthenticated users only after auth initialization completes
  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/login', { replace: true });
    }
  }, [authLoading, user, navigate]);

  // Load saved preferences for the authenticated user
  useEffect(() => {
    if (!user) return;

    let isMounted = true;
    const loadProfile = async () => {
      setProfileLoading(true);
      setErrorMessage(null);
      try {
        const data = await getUserProfile(user.id);
        if (!isMounted) return;
        setProfile(data);
        setPreferences({
          head_tracking_enabled: Boolean(data.head_tracking_enabled),
          hand_tracking_enabled: Boolean(data.hand_tracking_enabled),
          voice_control_enabled: Boolean(data.voice_control_enabled),
        });
      } catch (err) {
        if (!isMounted) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load your saved preferences.';
        setErrorMessage(message);
      } finally {
        if (isMounted) {
          setProfileLoading(false);
        }
      }
    };

    loadProfile();
    return () => {
      isMounted = false;
    };
  }, [user]);

  const toggleOption = (key: keyof UserPreferences) => {
    setSuccessMessage(null);
    setErrorMessage(null);
    setPreferences((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const selectedCount = Object.values(preferences).filter(Boolean).length;

  const handleContinue = async () => {
    if (!user || selectedCount === 0 || isSaving) return;

    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const preferencesChanged = profile
      ? profile.head_tracking_enabled !== preferences.head_tracking_enabled ||
        profile.hand_tracking_enabled !== preferences.hand_tracking_enabled ||
        profile.voice_control_enabled !== preferences.voice_control_enabled
      : true;

    const nextCalibrationCompleted = preferencesChanged
      ? false
      : profile?.calibration_completed;

    try {
      const updated = await updateUserPreferences(
        user.id,
        preferences,
        nextCalibrationCompleted
      );
      setProfile(updated);
      setSuccessMessage(
        'Preferences saved! Calibration will be available in the next step.'
      );
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to save your preferences. Please try again.';
      setErrorMessage(message);
    } finally {
      setIsSaving(false);
    }
  };

  if (authLoading || (!user && !authLoading)) {
    return (
      <div className="setup-page">
        <main className="setup-main">
          <div className="setup-loading" role="status" aria-live="polite">
            <span className="setup-spinner" aria-hidden="true" />
            <span>Checking your session...</span>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="setup-page">
      <header className="setup-header">
        <div className="setup-header__inner">
          <Link to="/" className="setup-logo" aria-label="VisualFlow home">
            <span className="setup-logo__visual">Visual</span>
            <span className="setup-logo__flow">Flow</span>
          </Link>

          <ol className="setup-stepper" aria-label="Onboarding progress">
            <li className="setup-step setup-step--completed">
              <span className="setup-step__badge" aria-hidden="true">
                <Check size={13} strokeWidth={2.5} />
              </span>
              <span>Account</span>
            </li>
            <li className="setup-step__divider" aria-hidden="true" />
            <li className="setup-step setup-step--current" aria-current="step">
              <span className="setup-step__badge">2</span>
              <span>Preferences</span>
            </li>
            <li className="setup-step__divider" aria-hidden="true" />
            <li className="setup-step">
              <span className="setup-step__badge">3</span>
              <span>Calibration</span>
            </li>
          </ol>
        </div>
      </header>

      <main className="setup-main">
        {profileLoading ? (
          <div className="setup-loading" role="status" aria-live="polite">
            <span className="setup-spinner" aria-hidden="true" />
            <span>Loading your preferences...</span>
          </div>
        ) : (
          <>
            <div className="setup-intro">
              <p className="setup-eyebrow">PERSONALIZE YOUR EXPERIENCE</p>
              <h1 className="setup-title">How would you like to interact?</h1>
              <p className="setup-subtitle">
                Choose the interaction methods that feel most natural to you.
                You can always change these later.
              </p>
            </div>

            <div className="setup-cards" role="group" aria-label="Interaction methods">
              {INTERACTION_OPTIONS.map((option) => {
                const isSelected = preferences[option.key];
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => toggleOption(option.key)}
                    aria-pressed={isSelected}
                    className={`setup-card ${
                      isSelected ? 'setup-card--selected' : ''
                    }`}
                  >
                    <span className="setup-card__check" aria-hidden="true">
                      {isSelected && <Check size={14} strokeWidth={2.5} />}
                    </span>
                    <div className="setup-card__icon">{option.icon}</div>
                    <h2 className="setup-card__title">{option.title}</h2>
                    <p className="setup-card__description">
                      {option.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="setup-actions">
              <p className="setup-hint">
                You can select multiple interaction methods.
              </p>

              {errorMessage && (
                <div className="setup-status setup-status--error" role="alert">
                  {errorMessage}
                </div>
              )}

              {successMessage && (
                <div
                  className="setup-status setup-status--success"
                  role="status"
                >
                  {successMessage}
                </div>
              )}

              <button
                type="button"
                onClick={handleContinue}
                disabled={selectedCount === 0 || isSaving}
                className="setup-continue-btn"
              >
                <span>
                  {isSaving
                    ? 'Saving preferences...'
                    : 'Continue to calibration'}
                </span>
                {!isSaving && (
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                )}
              </button>

              <p className="setup-count">
                {selectedCount === 0
                  ? 'No interaction methods selected'
                  : `${selectedCount} interaction ${
                      selectedCount === 1 ? 'method' : 'methods'
                    } selected`}
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  );
};

export default SetupPage;
