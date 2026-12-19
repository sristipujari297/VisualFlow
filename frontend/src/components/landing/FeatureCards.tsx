import React from 'react';
import { FileText, Globe, Image, Mail, Play } from 'lucide-react';

interface FeatureItem {
  id: string;
  title: string;
  description: string;
  themeClass: string;
  icon: React.ReactNode;
}

const FEATURES: FeatureItem[] = [
  {
    id: 'documents',
    title: 'Documents',
    description: 'Read and navigate PDFs and PPTs.',
    themeClass: 'feature-card--documents',
    icon: <FileText size={22} strokeWidth={1.7} aria-hidden="true" />,
  },
  {
    id: 'web-navigation',
    title: 'Web Navigation',
    description: 'Browse, scroll and interact with websites.',
    themeClass: 'feature-card--web',
    icon: <Globe size={22} strokeWidth={1.7} aria-hidden="true" />,
  },
  {
    id: 'email',
    title: 'Email',
    description: 'Access, read and manage your emails.',
    themeClass: 'feature-card--email',
    icon: <Mail size={22} strokeWidth={1.7} aria-hidden="true" />,
  },
  {
    id: 'visual-discovery',
    title: 'Visual Discovery',
    description: 'Search and explore your photos.',
    themeClass: 'feature-card--visual',
    icon: <Image size={22} strokeWidth={1.7} aria-hidden="true" />,
  },
  {
    id: 'media',
    title: 'Media',
    description: 'Play, pause and control videos and audio.',
    themeClass: 'feature-card--media',
    icon: <Play size={22} strokeWidth={1.8} aria-hidden="true" />,
  },
];

export const FeatureCards: React.FC = () => {
  return (
    <section
      id="features"
      className="landing-features"
      aria-label="Platform features"
    >
      <div className="landing-features__grid">
        {FEATURES.map((feature) => (
          <article
            key={feature.id}
            className={`feature-card ${feature.themeClass}`}
          >
            <div className="feature-card__icon">{feature.icon}</div>
            <div className="feature-card__body">
              <h2 className="feature-card__title">{feature.title}</h2>
              <p className="feature-card__description">{feature.description}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
