import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, LogIn, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import './RegisterPage.css';

export const LoginPage: React.FC = () => {
  const { signInWithGoogle } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  const handleGoogleSignIn = async () => {
    if (isSubmitting) return;

    // Supabase OAuth cannot be framed inside an iframe (CSP frame-ancestors).
    // If LoginPage is rendered inside the extension's floating iframe, open /login in a top-level tab.
    if (window.self !== window.top) {
      window.open(`${window.location.origin}/login`, '_blank', 'noopener,noreferrer');
      setErrorMessage(
        'Sign in opened in a new tab. Complete Google sign-in there, then reload this panel.'
      );
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      await signInWithGoogle();
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to sign in with Google right now. Please try again.';
      setErrorMessage(message);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="register-page">
      <header className="register-header">
        <div className="register-header__inner">
          <Link to="/" className="register-logo" aria-label="VisualFlow home">
            <span className="register-logo__visual">Visual</span>
            <span className="register-logo__flow">Flow</span>
          </Link>

          <Link to="/" className="register-back-link">
            <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>Back to home</span>
          </Link>
        </div>
      </header>

      <main className="register-main">
        <section className="register-card" aria-labelledby="login-heading">
          <div className="register-card__icon" aria-hidden="true">
            <LogIn size={22} strokeWidth={1.8} />
          </div>

          <h1 id="login-heading" className="register-card__title">
            Welcome back
          </h1>

          <p className="register-card__subtitle">
            Sign in to continue your hands-free experience.
          </p>

          {errorMessage && (
            <div className="register-error" role="alert">
              {errorMessage}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isSubmitting}
            className="register-google-btn"
          >
            {isSubmitting ? (
              <>
                <span className="register-spinner" aria-hidden="true" />
                <span>Connecting to Google...</span>
              </>
            ) : (
              <>
                <svg
                  className="register-google-icon"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Sign in with Google</span>
              </>
            )}
          </button>

          <p className="register-security-note">
            <ShieldCheck size={15} strokeWidth={1.8} aria-hidden="true" />
            <span>Secure authentication with Google</span>
          </p>

          <div className="register-divider" aria-hidden="true" />

          <p className="register-signin-prompt">
            New to VisualFlow?
            <Link to="/register" className="register-signin-link">
              Get started
            </Link>
          </p>
        </section>
      </main>

      <footer className="register-footer">© VisualFlow</footer>
    </div>
  );
};

export default LoginPage;
