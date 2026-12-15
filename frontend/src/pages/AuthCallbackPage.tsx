import { useAuth } from '../contexts/AuthContext';

export default function AuthCallbackPage() {

    const { user, loading, signOut } = useAuth();

    if (loading) {
        return <h2>Signing you in...</h2>;
    }

    if (!user) {
        return <h2>Authentication unsuccessful.</h2>;
    }

    return (
        <div>
            <h1>Authentication successful!</h1>
            <h2>Welcome, {user.user_metadata.full_name}</h2>
            <p>Email: {user.email}</p>
            <button onClick={async () => {
                await signOut();
                window.location.href = '/';
            }}>
                Sign out and return home
            </button>
        </div>
    );
}
