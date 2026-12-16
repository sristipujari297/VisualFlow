import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getUserProfile } from '../services/profileService';
import type { UserProfile } from '../services/profileService';

export default function AuthCallbackPage() {

    const { user, loading, signOut } = useAuth();

    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [profileLoading, setProfileLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!user) return;

        const fetchProfile = async () => {
            try {
                const data = await getUserProfile(user.id);
                setProfile(data);
            } catch (err) {
                console.error(err);
                setError('Unable to retrieve user profile.');
            } finally {
                setProfileLoading(false);
            }
        };

        fetchProfile();
    }, [user]);

    if (loading) {
        return <h2>Signing you in...</h2>;
    }

    if (!user) {
        return <h2>Authentication unsuccessful.</h2>;
    }

    if (profileLoading) {
        return <h2>Loading your profile...</h2>;
    }

    return (
        <div>
            <h1>Authentication successful!</h1>

            <h2>Welcome, {user.user_metadata.full_name}</h2>
            <p>Email: {user.email}</p>

            {error && <p>{error}</p>}

            {profile && (
                <div>
                    <h2>Database Profile</h2>

                    <p>Name: {profile.full_name}</p>
                    <p>Email: {profile.email}</p>

                    <p>Head Tracking:
                        {profile.head_tracking_enabled ? ' Yes' : ' No'}
                    </p>

                    <p>Hand Tracking:
                        {profile.hand_tracking_enabled ? ' Yes' : ' No'}
                    </p>

                    <p>Voice Control:
                        {profile.voice_control_enabled ? ' Yes' : ' No'}
                    </p>

                    <p>Calibration Completed:
                        {profile.calibration_completed ? ' Yes' : ' No'}
                    </p>
                </div>
            )}

            <div style={{ margin: '16px 0' }}>
                <Link to="/setup">Continue to setup</Link>
            </div>

            <button onClick={async () => {
                await signOut();
                window.location.href = '/';
            }}>
                Sign out and return home
            </button>
        </div>
    );
}
