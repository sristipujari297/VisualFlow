import {
    createContext,
    useContext,
    useEffect,
    useState
} from 'react';

import type { ReactNode } from 'react';
import type { User, Session } from '@supabase/supabase-js';

import { supabase } from '../services/supabase';
import {
  buildPersonalisedGestureConfig,
  type HeadCalibrationSession,
} from '../inputs/head/HeadCalibration';
import {
  getCalibrationRecord,
  validateHeadCalibrationRecord,
} from '../services/calibrationService';
import { publishHeadCalibration } from '../services/extensionBridge';
import { getUserProfile } from '../services/profileService';

interface AuthContextType {
    user: User | null;
    session: Session | null;
    loading: boolean;
    signInWithGoogle: () => Promise<void>;
    signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(
    undefined
);

export function AuthProvider({ children }: { children: ReactNode }) {

    const [user, setUser] = useState<User | null>(null);
    const [session, setSession] = useState<Session | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {

        const { data: { subscription } } =
            supabase.auth.onAuthStateChange((_event, session) => {
                setSession(session);
                setUser(session?.user ?? null);
                setLoading(false);
            });

        return () => {
            subscription.unsubscribe();
        };

    }, []);

    // Centralised calibration sync for the authenticated top-level VisualFlow tab
    useEffect(() => {
        if (loading) return;
        // Never allow the unauthenticated cross-site iframe to clear saved calibration
        if (window.self !== window.top) return;

        if (!user) {
            void publishHeadCalibration({ enabled: false });
            return;
        }

        let cancelled = false;
        const uid = user.id;

        void Promise.all([
            getUserProfile(uid),
            getCalibrationRecord<HeadCalibrationSession>(uid, 'head'),
        ])
            .then(([profile, headRecord]) => {
                if (cancelled) return;
                console.log('[Head Calibration] Calibration record retrieved', {
                    enabled: profile.head_tracking_enabled,
                    status: headRecord?.status ?? 'none',
                });

                if (
                    profile.head_tracking_enabled &&
                    headRecord?.status === 'completed'
                ) {
                    const validated = validateHeadCalibrationRecord(headRecord);
                    if (validated.ok && validated.session.neutral) {
                        console.log('[Head Calibration] Calibration validation successful');
                        const personalised = buildPersonalisedGestureConfig(
                            validated.session
                        );
                        void publishHeadCalibration({
                            enabled: true,
                            neutralAngles: validated.session.neutral.neutralAngles,
                            config: {
                                ...personalised,
                                neutralDeadZone: Math.max(
                                    5,
                                    personalised.neutralDeadZone ?? 5
                                ),
                            },
                        });
                        return;
                    }
                    console.log('[Head Calibration] Calibration validation failed');
                }

                void publishHeadCalibration({ enabled: false });
            })
            .catch((err) => {
                if (cancelled) return;
                console.error(
                    '[Head Calibration] Failed to retrieve calibration from Supabase:',
                    err
                );
            });

        return () => {
            cancelled = true;
        };
    }, [user, loading]);

    const signInWithGoogle = async () => {

        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: `${window.location.origin}/auth/callback`
            }
        });

        if (error) {
            throw error;
        }
    };

    const signOut = async () => {

        const { error } = await supabase.auth.signOut();

        if (error) {
            throw error;
        }
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                session,
                loading,
                signInWithGoogle,
                signOut
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {

    const context = useContext(AuthContext);

    if (!context) {
        throw new Error(
            'useAuth must be used within an AuthProvider'
        );
    }

    return context;
}