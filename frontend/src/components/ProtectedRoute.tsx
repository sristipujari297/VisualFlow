
import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import LoadingScreen from './LoadingScreen';

interface ProtectedRouteProps {
    children: ReactNode;
}

export default function ProtectedRoute({
    children
}: ProtectedRouteProps) {

    const { user, loading } = useAuth();

    if (loading) {
        return <LoadingScreen message="Checking your session..." />;
    }

    if (!user) {
        return <Navigate to="/login" replace />;
    }

    return <>{children}</>;
}
