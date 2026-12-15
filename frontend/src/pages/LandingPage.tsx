import React, { useCallback, useEffect } from 'react';
import { LandingNavbar } from '../components/landing/LandingNavbar';
import { HeroSection } from '../components/landing/HeroSection';
import { FeatureCards } from '../components/landing/FeatureCards';
import '../components/landing/LandingPage.css';

export const LandingPage: React.FC = () => {
  // Remove default browser body margin only while LandingPage is mounted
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

  // Reusable handlers prepared for future authentication & onboarding integration
  const handleSignIn = useCallback(() => {
    // Authentication will be wired here in a later phase
  }, []);

  const handleGetStarted = useCallback(() => {
    // Onboarding / authentication will be wired here in a later phase
  }, []);

  return (
    <div className="landing-page">
      <LandingNavbar
        onSignIn={handleSignIn}
        onGetStarted={handleGetStarted}
      />

      <main className="landing-main">
        <HeroSection onGetStarted={handleGetStarted} />
        <FeatureCards />
      </main>
    </div>
  );
};

export default LandingPage;
