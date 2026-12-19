
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import LoadingScreen from '../components/LoadingScreen';
import { getUserProfile } from '../services/profileService';

export default function AuthCallbackPage() {

    const { user, loading } = useAuth();
    const navigate = useNavigate();

    const [error, setError] = useState('');

    useEffect(() => {
        if (loading || !user) return;

        let cancelled = false;

        const redirectUser = async () => {
            try {
                const profile = await getUserProfile(user.id);

                if (cancelled) return;

                if (profile.calibration_completed) {
                    navigate('/dashboard', { replace: true });
                } else {
                    navigate('/setup', { replace: true });
                }

            } catch (err) {
                console.error(err);

                if (!cancelled) {
                    setError('Unable to retrieve user profile.');
                }
            }
        };

        redirectUser();

        return () => {
            cancelled = true;
        };

    }, [user, loading, navigate]);

    if (loading) {
        return <LoadingScreen message="Signing you in..." />;
    }

    if (!user) {
        return (
            <div>
                <h2>Authentication unsuccessful.</h2>
                <Link to="/login">Return to login</Link>
            </div>
        );
    }

    if (error) {
        return (
            <div>
                <h2>{error}</h2>
                <button onClick={() => window.location.reload()}>
                    Try again
                </button>
            </div>
        );
    }

    return <LoadingScreen message="Preparing your VisualFlow experience..." />;
}
