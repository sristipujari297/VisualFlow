import React, { useCallback, useEffect, useRef, useState } from 'react';

interface CarouselCard {
  id: string;
  title: string;
  themeClass: string;
  renderIllustration: () => React.ReactNode;
  renderBadgeIcon: () => React.ReactNode;
}

const CARDS: CarouselCard[] = [
  {
    id: 'head-movements',
    title: 'Head Movements',
    themeClass: 'depth-card--head',
    renderIllustration: () => (
      <svg
        viewBox="0 0 180 180"
        className="depth-card__svg"
        aria-hidden="true"
      >
        {/* Head silhouette */}
        <path
          d="M96 48c-22 0-38 16-38 38 0 10 4 19 9 25l-4 15c-1 4 2 8 6 8h33c5 0 9-4 9-9v-12c9-7 15-18 15-31 0-19-13-34-30-34z"
          fill="rgba(54, 72, 92, 0.55)"
        />
        {/* Profile nose & chin accent */}
        <path
          d="M58 84l-6 9 6 4"
          fill="none"
          stroke="rgba(54, 72, 92, 0.65)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Curved movement indicator */}
        <path
          d="M72 34c26-10 56 2 64 28"
          fill="none"
          stroke="#ffffff"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.9"
        />
        <path
          d="M130 56l7 8 5-9"
          fill="none"
          stroke="#ffffff"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.9"
        />
      </svg>
    ),
    renderBadgeIcon: () => (
      <svg viewBox="0 0 24 24" className="depth-card__badge-svg" aria-hidden="true">
        <path
          d="M12 4a6 6 0 0 0-6 6c0 2 .8 3.6 2 4.7V18a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-3.3c1.2-1.1 2-2.7 2-4.7a6 6 0 0 0-6-6Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      </svg>
    ),
  },
  {
    id: 'hand-gestures',
    title: 'Hand Gestures',
    themeClass: 'depth-card--hand',
    renderIllustration: () => (
      <svg
        viewBox="0 0 180 180"
        className="depth-card__svg"
        aria-hidden="true"
      >
        {/* Framing brackets */}
        <path
          d="M46 62V46h16M118 46h16v16M46 118v16h16M118 134h16v-16"
          fill="none"
          stroke="rgba(85, 72, 60, 0.55)"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Stylized open hand */}
        <path
          d="M84 128c-14 0-24-10-24-24V85c0-3.5 2.8-6 6-6s6 2.5 6 6v12h3V63c0-3.5 2.8-6 6-6s6 2.5 6 6v28h3V57c0-3.5 2.8-6 6-6s6 2.5 6 6v34h3V65c0-3.5 2.8-6 6-6s6 2.5 6 6v39c0 14-11 24-25 24h-8z"
          fill="rgba(78, 66, 56, 0.72)"
        />
      </svg>
    ),
    renderBadgeIcon: () => (
      <svg viewBox="0 0 24 24" className="depth-card__badge-svg" aria-hidden="true">
        <path
          d="M8 13V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V12m0-3.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1.5A5.5 5.5 0 0 1 7 14.5V11a1.5 1.5 0 0 1 3 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'voice-commands',
    title: 'Voice Commands',
    themeClass: 'depth-card--voice',
    renderIllustration: () => (
      <svg
        viewBox="0 0 180 180"
        className="depth-card__svg"
        aria-hidden="true"
      >
        {/* Microphone capsule */}
        <rect
          x="74"
          y="42"
          width="32"
          height="54"
          rx="16"
          fill="rgba(64, 82, 102, 0.72)"
        />
        {/* Cradle & stand */}
        <path
          d="M62 82c0 15.5 12.5 28 28 28s28-12.5 28-28"
          fill="none"
          stroke="rgba(64, 82, 102, 0.72)"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M90 110v22M74 132h32"
          fill="none"
          stroke="rgba(64, 82, 102, 0.72)"
          strokeWidth="4"
          strokeLinecap="round"
        />
        {/* Sound waves */}
        <path
          d="M52 68c-6 7-6 21 0 28M42 60c-10 12-10 32 0 44M128 68c6 7 6 21 0 28M138 60c10 12 10 32 0 44"
          fill="none"
          stroke="rgba(64, 82, 102, 0.55)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    ),
    renderBadgeIcon: () => (
      <svg viewBox="0 0 24 24" className="depth-card__badge-svg" aria-hidden="true">
        <rect
          x="9"
          y="3"
          width="6"
          height="11"
          rx="3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path
          d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
];

const AUTOPLAY_INTERVAL_MS = 3500;

export const DepthCarousel: React.FC = () => {
  // Start with Hand Gestures (index 1) centered, matching the reference image
  const [activeIndex, setActiveIndex] = useState(1);
  const [isInteracting, setIsInteracting] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const dragStartX = useRef<number | null>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mediaQuery.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const goToNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % CARDS.length);
  }, []);

  const goToPrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + CARDS.length) % CARDS.length);
  }, []);

  useEffect(() => {
    if (isInteracting || prefersReducedMotion) {
      return;
    }
    const timer = window.setInterval(goToNext, AUTOPLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [goToNext, isInteracting, prefersReducedMotion]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartX.current = e.clientX;
    setIsInteracting(true);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartX.current !== null) {
      const deltaX = e.clientX - dragStartX.current;
      if (deltaX > 40) {
        goToPrev();
      } else if (deltaX < -40) {
        goToNext();
      }
    }
    dragStartX.current = null;
    setIsInteracting(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToPrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goToNext();
    }
  };

  const getRelativePosition = (index: number): 'center' | 'left' | 'right' => {
    const diff = (index - activeIndex + CARDS.length) % CARDS.length;
    if (diff === 0) return 'center';
    if (diff === 1) return 'right';
    return 'left';
  };

  return (
    <div
      className="depth-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label="Multimodal interaction methods"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsInteracting(true)}
      onMouseLeave={() => {
        dragStartX.current = null;
        setIsInteracting(false);
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragStartX.current = null;
        setIsInteracting(false);
      }}
    >
      {/* Subtle elliptical orbit ring behind cards */}
      <div className="depth-carousel__orbit" aria-hidden="true" />

      <div className="depth-carousel__stage">
        {CARDS.map((card, index) => {
          const position = getRelativePosition(index);
          const isCenter = position === 'center';

          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setActiveIndex(index)}
              className={`depth-card ${card.themeClass} depth-card--${position}`}
              aria-pressed={isCenter}
              aria-label={`${card.title}${isCenter ? ' (active)' : ''}`}
            >
              <div className="depth-card__illustration">
                {card.renderIllustration()}
              </div>
              <div className="depth-card__footer">
                <span className="depth-card__badge">
                  {card.renderBadgeIcon()}
                </span>
                <span className="depth-card__title">{card.title}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
