import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Hand, Mic, User } from 'lucide-react';
import LoadingScreen from '../components/LoadingScreen';
import { HandCalibrationSection } from '../components/calibration/HandCalibrationSection';
import { HeadCalibrationSection } from '../components/calibration/HeadCalibrationSection';
import type { SaveStatus } from '../components/calibration/HeadCalibrationSection';
import { VoiceCalibrationSection } from '../components/calibration/VoiceCalibrationSection';
import { useAuth } from '../contexts/AuthContext';
import type { HeadCalibrationSession } from '../inputs/head/HeadCalibration';
import {
  deleteCalibrationRecord,
  getCalibrationRecord,
  HEAD_CALIBRATION_SCHEMA_VERSION,
  upsertCalibrationRecord,
  validateHeadCalibrationRecord,
} from '../services/calibrationService';
import { getUserProfile } from '../services/profileService';
import type { UserProfile } from '../services/profileService';
import './CalibrationPage.css';

type CalibrationMethodId = 'head' | 'hand' | 'voice';

interface MethodTab {
  id: CalibrationMethodId;
  label: string;
  icon: React.ReactNode;
}

export const CalibrationPage: React.FC = () => {
  const { user } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CalibrationMethodId>('head');
  const [overallProgress, setOverallProgress] = useState<number>(0);

  const [restoredHeadSession, setRestoredHeadSession] =
    useState<HeadCalibrationSession | null>(null);
  const [restoredHeadCompleted, setRestoredHeadCompleted] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const isSavingRef = useRef(false);
  const pendingSaveRef = useRef<{
    userId: string;
    session: HeadCalibrationSession;
    isCompleted: boolean;
  } | null>(null);
  const lastAttemptedSaveRef = useRef<{
    userId: string;
    session: HeadCalibrationSession;
    isCompleted: boolean;
  } | null>(null);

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

  useEffect(() => {
    if (!user) return;
    let isMounted = true;
    const currentUserId = user.id;

    const loadProfileAndCalibration = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const [data, headRecord] = await Promise.all([
          getUserProfile(currentUserId),
          getCalibrationRecord<HeadCalibrationSession>(currentUserId, 'head'),
        ]);
        if (!isMounted) return;

        if (headRecord) {
          const validated = validateHeadCalibrationRecord(headRecord);
          if (!validated.ok) {
            setErrorMessage(validated.reason);
            setProfile(data);
            return;
          }
          setRestoredHeadSession(validated.session);
          setRestoredHeadCompleted(headRecord.status === 'completed');
        } else {
          setRestoredHeadSession(null);
          setRestoredHeadCompleted(false);
        }

        setProfile(data);
        if (data.head_tracking_enabled) {
          setActiveTab('head');
        } else if (data.hand_tracking_enabled) {
          setActiveTab('hand');
        } else if (data.voice_control_enabled) {
          setActiveTab('voice');
        }
      } catch (err) {
        if (!isMounted) return;
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load your calibration preferences.'
        );
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadProfileAndCalibration();
    return () => {
      isMounted = false;
    };
  }, [user]);

  useEffect(() => {
    if (saveStatus !== 'saving' && saveStatus !== 'error') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveStatus]);

  const flushSaveQueue = useCallback(async () => {
    if (isSavingRef.current) return;
    const next = pendingSaveRef.current;
    if (!next) return;

    pendingSaveRef.current = null;
    isSavingRef.current = true;
    setSaveStatus('saving');
    setSaveError(null);

    try {
      if (import.meta.env.DEV) {
        console.debug('[CalibrationPage] Saving Supabase payload:', {
          status: next.isCompleted ? 'completed' : 'in_progress',
          completedGestures: Object.entries(next.session.gestures)
            .filter(([, r]) => r?.status === 'completed')
            .map(([id]) => id),
        });
      }
      await upsertCalibrationRecord({
        userId: next.userId,
        interactionType: 'head',
        status: next.isCompleted ? 'completed' : 'in_progress',
        calibrationData: next.session,
        schemaVersion: HEAD_CALIBRATION_SCHEMA_VERSION,
        calibratedAt: next.isCompleted ? new Date().toISOString() : null,
      });
      if (import.meta.env.DEV) {
        console.debug('[CalibrationPage] Supabase save succeeded');
      }
      setSaveStatus('saved');
    } catch (err) {
      if (import.meta.env.DEV) {
        console.error('[CalibrationPage] Supabase save failed');
      }
      setSaveStatus('error');
      setSaveError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to save progress.'
      );
    } finally {
      isSavingRef.current = false;
      if (pendingSaveRef.current) {
        void flushSaveQueue();
      }
    }
  }, []);

  const handleSaveHeadSession = useCallback(
    (session: HeadCalibrationSession, isCompleted: boolean) => {
      if (!user) return;
      const payload = { userId: user.id, session, isCompleted };
      lastAttemptedSaveRef.current = payload;
      pendingSaveRef.current = payload;
      void flushSaveQueue();
    },
    [user, flushSaveQueue]
  );

  const handleRetrySave = useCallback(() => {
    if (!lastAttemptedSaveRef.current) return;
    pendingSaveRef.current = lastAttemptedSaveRef.current;
    void flushSaveQueue();
  }, [flushSaveQueue]);

  const handleResetCorruptedCalibration = async () => {
    if (!user) return;
    setLoading(true);
    try {
      await deleteCalibrationRecord(user.id, 'head');
      setRestoredHeadSession(null);
      setRestoredHeadCompleted(false);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to reset saved calibration.'
      );
    } finally {
      setLoading(false);
    }
  };

  const enabledTabs = useMemo<MethodTab[]>(() => {
    if (!profile) return [];
    const tabs: MethodTab[] = [];
    if (profile.head_tracking_enabled) {
      tabs.push({
        id: 'head',
        label: 'Head Movements',
        icon: <User size={15} aria-hidden="true" />,
      });
    }
    if (profile.hand_tracking_enabled) {
      tabs.push({
        id: 'hand',
        label: 'Hand Gestures',
        icon: <Hand size={15} aria-hidden="true" />,
      });
    }
    if (profile.voice_control_enabled) {
      tabs.push({
        id: 'voice',
        label: 'Voice Commands',
        icon: <Mic size={15} aria-hidden="true" />,
      });
    }
    return tabs;
  }, [profile]);

  if (loading) {
    return <LoadingScreen message="Loading your calibration setup..." />;
  }

  return (
    <div className="calibration-page">
      <header className="cal-header">
        <div className="cal-header__inner">
          <Link to="/" className="cal-logo" aria-label="VisualFlow home">
            <span className="cal-logo__visual">Visual</span>
            <span className="cal-logo__flow">Flow</span>
          </Link>

          <ol className="cal-stepper" aria-label="Onboarding progress">
            <li className="cal-step cal-step--completed">
              <span className="cal-step__badge" aria-hidden="true">
                <Check size={13} strokeWidth={2.5} />
              </span>
              <span>Account</span>
            </li>
            <li className="cal-step__divider" aria-hidden="true" />
            <li className="cal-step cal-step--completed">
              <span className="cal-step__badge" aria-hidden="true">
                <Check size={13} strokeWidth={2.5} />
              </span>
              <span>Preferences</span>
            </li>
            <li className="cal-step__divider" aria-hidden="true" />
            <li className="cal-step cal-step--current" aria-current="step">
              <span className="cal-step__badge">3</span>
              <span>Calibration</span>
            </li>
          </ol>
        </div>
      </header>

      <main className="cal-main">
        <div className="cal-intro">
          <h1 className="cal-title">Let&apos;s make it yours.</h1>
          <p className="cal-subtitle">
            Calibrate your controls to suit your natural movements.
          </p>
        </div>

        {errorMessage ? (
          <section className="cal-card cal-error-card" role="alert">
            <h2 className="cal-gesture-title">Could not load calibration</h2>
            <p className="cal-gesture-instructions">{errorMessage}</p>
            <div className="cal-action-row">
              <button
                type="button"
                onClick={handleResetCorruptedCalibration}
                className="cal-btn"
              >
                Reset saved calibration
              </button>
              <Link to="/setup" className="cal-btn cal-btn--primary">
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Back to preferences</span>
              </Link>
            </div>
          </section>
        ) : enabledTabs.length === 0 ? (
          <section className="cal-card cal-error-card">
            <h2 className="cal-gesture-title">No interaction methods selected</h2>
            <p className="cal-gesture-instructions">
              Please select at least one interaction method before calibrating.
            </p>
            <Link to="/setup" className="cal-btn cal-btn--primary">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Back to preferences</span>
            </Link>
          </section>
        ) : (
          <>
            <div className="cal-topbar">
              <div className="cal-tabs" role="tablist" aria-label="Selected interaction methods">
                {enabledTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`cal-tab ${
                      activeTab === tab.id ? 'cal-tab--active' : ''
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>

              <div className="cal-overall-progress">
                <span>Overall progress: {overallProgress}%</span>
                <div className="cal-overall-bar" aria-hidden="true">
                  <div
                    className="cal-overall-fill"
                    style={{ width: `${overallProgress}%` }}
                  />
                </div>
              </div>
            </div>

            {activeTab === 'head' && profile?.head_tracking_enabled && (
              <HeadCalibrationSection
                onProgressChange={setOverallProgress}
                initialSession={restoredHeadSession}
                initialCompleted={restoredHeadCompleted}
                onSaveSession={handleSaveHeadSession}
                saveStatus={saveStatus}
                saveError={saveError}
                onRetrySave={handleRetrySave}
              />
            )}
            {activeTab === 'hand' && profile?.hand_tracking_enabled && (
              <HandCalibrationSection />
            )}
            {activeTab === 'voice' && profile?.voice_control_enabled && (
              <VoiceCalibrationSection />
            )}

            <div className="cal-footer-actions">
              <Link to="/setup" className="cal-btn">
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Back to preferences</span>
              </Link>

              <button
                type="button"
                disabled
                className="cal-btn cal-btn--primary"
                title="Complete calibration before continuing"
              >
                <span>Continue</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
};

export default CalibrationPage;
