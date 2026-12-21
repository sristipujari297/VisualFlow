import { useWebCommands } from './useWebCommands';
import React from 'react';
import { Globe } from 'lucide-react';
import AccountDropdown from '../../components/common/AccountDropdown';
import { WebNavigator } from './components/WebNavigator';

export const WebPage: React.FC = () => {
  useWebCommands();
  return (
    <div className="pb-6">
      {/* 1. Page Header */}
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4 sm:items-center">
          {/* Globe icon inside rounded pastel icon container */}
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[20px] border border-white/90 bg-gradient-to-br from-[#FAF3F6] to-[#F3E5EC] text-burgundy shadow-soft">
            <Globe className="h-8 w-8" strokeWidth={1.75} />
          </div>

          <div className="min-w-0">
            <h1 className="font-serif text-[34px] font-semibold leading-tight tracking-tight text-ink sm:text-[42px]">
              Web <span className="italic text-burgundy">Navigator</span>
            </h1>
            <p className="mt-1 max-w-2xl text-[14.5px] leading-relaxed text-muted sm:text-[15px]">
              Control and navigate your Chrome browser using head movements, hand gestures and voice
              commands.
            </p>
          </div>
        </div>
        <AccountDropdown />
      </header>

      {/* Main Web Navigator Dashboard Content */}
      <WebNavigator />
    </div>
  );
};

export default WebPage;
