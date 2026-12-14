import React, { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { BrowserStatus } from './BrowserStatus';
import {
  GestureShortcutsPanel,
  QuickActionItem,
  QuickActionsCard,
} from './WebControls';

export const WebNavigator: React.FC = () => {
  const [liveControlEnabled, setLiveControlEnabled] = useState<boolean>(true);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [lastAction, setLastAction] = useState<string>('Cursor Moved');
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!statusMessage) return;
    const timer = window.setTimeout(() => {
      setStatusMessage(null);
    }, 3400);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  const handleToggleLiveControl = () => {
    if (isPaused) {
      setIsPaused(false);
      setLiveControlEnabled(true);
      setLastAction('Live Control Active');
      setStatusMessage('Simulated Live Control enabled — ready for Chrome Extension.');
      return;
    }

    setLiveControlEnabled((prev) => {
      const next = !prev;
      setLastAction(next ? 'Live Control Active' : 'Live Control Off');
      setStatusMessage(
        next
          ? 'Simulated Live Control enabled — ready for Chrome Extension.'
          : 'Simulated Live Control turned off.'
      );
      return next;
    });
  };

  const handleTogglePause = () => {
    setIsPaused((prev) => {
      const nextPaused = !prev;
      setLastAction(nextPaused ? 'Control Paused' : 'Control Resumed');
      setStatusMessage(
        nextPaused
          ? 'Browser control paused (UI preview state).'
          : 'Browser control resumed (UI preview state).'
      );
      return nextPaused;
    });
  };

  const handleQuickAction = (action: QuickActionItem) => {
    setSelectedActionId(action.id);
    setLastAction(action.previewStatus);
    setStatusMessage(
      `"${action.label}" triggered in UI preview — awaiting Chrome Extension bridge.`
    );
  };

  const controlsDisabled = !liveControlEnabled || isPaused;

  return (
    <div className="space-y-4">
      {/* Subtle toast/status feedback banner when user interacts */}
      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose/25 bg-blush/55 px-4 py-2.5 text-[13.5px] text-burgundy shadow-tile"
        >
          <div className="flex items-center gap-2.5">
            <Info className="h-4 w-4 shrink-0 text-burgundy" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-xs font-medium text-burgundy/80 underline-offset-2 hover:text-burgundy hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Responsive Two-Column Layout: Left wider than Right on desktop */}
      <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
        {/* Left Column (7/12 width on desktop) */}
        <div className="flex flex-col gap-5 xl:col-span-7">
          <BrowserStatus
            isConnected={true}
            liveControlEnabled={liveControlEnabled}
            isPaused={isPaused}
            activeTab="YouTube"
            currentGesture="Pointing"
            lastAction={lastAction}
            onToggleLiveControl={handleToggleLiveControl}
          />

          <QuickActionsCard
            selectedActionId={selectedActionId}
            disabled={controlsDisabled}
            onTriggerAction={handleQuickAction}
          />
        </div>

        {/* Right Column (5/12 width on desktop) */}
        <div className="xl:col-span-5">
          <GestureShortcutsPanel
            isPaused={isPaused}
            onTogglePause={handleTogglePause}
          />
        </div>
      </div>
    </div>
  );
};

export default WebNavigator;
