import React from 'react';
import { ArrowRight } from 'lucide-react';
import { DepthCarousel } from './DepthCarousel';

interface HeroSectionProps {
  onGetStarted: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ onGetStarted }) => {
  return (
    <section className="landing-hero" aria-labelledby="hero-heading">
      <div className="landing-hero__content">
        <h1 id="hero-heading" className="landing-hero__title">
          Control your digital
          <br />
          world. <em className="landing-hero__accent">Naturally.</em>
        </h1>

        <p className="landing-hero__description">
          A multimodal interaction platform that lets you navigate, read, browse
          and manage content using head movements, hand gestures and voice
          commands.
        </p>

        <div className="landing-hero__cta">
          <button
            type="button"
            onClick={onGetStarted}
            className="landing-btn landing-btn--primary landing-btn--hero"
          >
            <span>Get started</span>
            <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="landing-hero__visual">
        <DepthCarousel />
      </div>
    </section>
  );
};
