import React from 'react';

interface LandingNavbarProps {
  onSignIn: () => void;
  onGetStarted: () => void;
}

export const LandingNavbar: React.FC<LandingNavbarProps> = ({
  onSignIn,
  onGetStarted,
}) => {
  const handleFeaturesClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const target = document.getElementById('features');
    if (!target) return;

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    const rect = target.getBoundingClientRect();
    const isAlreadyVisible =
      rect.top >= 0 && rect.bottom <= window.innerHeight;

    target.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });

    if (window.location.hash !== '#features') {
      window.history.replaceState(null, '', '#features');
    }

    if (isAlreadyVisible) {
      target.classList.remove('landing-features--highlight');
      // Force reflow so repeated clicks re-trigger the highlight
      void target.offsetWidth;
      target.classList.add('landing-features--highlight');
      window.setTimeout(() => {
        target.classList.remove('landing-features--highlight');
      }, 900);
    }
  };

  return (
    <header className="landing-navbar">
      <div className="landing-navbar__inner">
        <a href="/" className="landing-logo" aria-label="VisualFlow home">
          <span className="landing-logo__visual">Visual</span>
          <span className="landing-logo__flow">Flow</span>
        </a>

        <nav className="landing-nav-actions" aria-label="Primary navigation">
          <a
            href="#features"
            onClick={handleFeaturesClick}
            className="landing-nav-link"
          >
            Features
          </a>

          <button
            type="button"
            onClick={onSignIn}
            className="landing-btn landing-btn--outline"
          >
            Sign in
          </button>

          <button
            type="button"
            onClick={onGetStarted}
            className="landing-btn landing-btn--primary"
          >
            Get started
          </button>
        </nav>
      </div>
    </header>
  );
};
