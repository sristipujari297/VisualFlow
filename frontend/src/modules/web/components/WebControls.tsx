import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Hand,
  LucideIcon,
  Pause,
  Play,
  Plus,
  Pointer,
  X,
} from 'lucide-react';

export interface QuickActionItem {
  id: 'back' | 'forward' | 'new-tab' | 'close-tab' | 'switch-tab';
  label: string;
  previewStatus: string;
  icon: LucideIcon;
}

export const QUICK_BROWSER_ACTIONS: QuickActionItem[] = [
  {
    id: 'back',
    label: 'Back',
    previewStatus: 'Back Queued',
    icon: ArrowLeft,
  },
  {
    id: 'forward',
    label: 'Forward',
    previewStatus: 'Forward Queued',
    icon: ArrowRight,
  },
  {
    id: 'new-tab',
    label: 'New Tab',
    previewStatus: 'New Tab Queued',
    icon: Plus,
  },
  {
    id: 'close-tab',
    label: 'Close Tab',
    previewStatus: 'Close Tab Queued',
    icon: X,
  },
  {
    id: 'switch-tab',
    label: 'Switch Tab',
    previewStatus: 'Switch Tab Queued',
    icon: Copy,
  },
];

interface PinchGestureIconProps {
  className?: string;
}

const PinchGestureIcon: React.FC<PinchGestureIconProps> = ({ className = 'h-5 w-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M8.5 14.5c-1.8-1.4-2.3-3.9-.9-5.7 1.2-1.6 3.5-2.1 5.3-1.1l3.6 2c1.4.8 2 2.5 1.4 4l-1.3 3.3c-.6 1.5-2.1 2.5-3.7 2.5H10c-1.5 0-2.8-.9-3.3-2.3" />
    <circle cx="14.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
    <circle cx="11.5" cy="13.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);

interface QuickActionsCardProps {
  selectedActionId: string | null;
  disabled?: boolean;
  onTriggerAction: (action: QuickActionItem) => void;
}

export const QuickActionsCard: React.FC<QuickActionsCardProps> = ({
  selectedActionId,
  disabled = false,
  onTriggerAction,
}) => {
  return (
    <section
      aria-label="Quick Browser Actions"
      className="rounded-[26px] border border-white/80 bg-card/95 p-5 shadow-soft sm:p-6"
    >
      <h2 className="font-serif text-[21px] font-semibold text-ink sm:text-[23px]">
        Quick Browser Actions
      </h2>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5 sm:gap-3.5">
        {QUICK_BROWSER_ACTIONS.map((action) => {
          const Icon = action.icon;
          const isSelected = selectedActionId === action.id;

          return (
            <button
              key={action.id}
              type="button"
              disabled={disabled}
              onClick={() => onTriggerAction(action)}
              className={`group flex flex-col items-center justify-center gap-2 rounded-[18px] border px-3 py-4 text-center transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 ${
                disabled
                  ? 'cursor-not-allowed border-line/50 bg-[#F4F2F7] text-muted/60 opacity-70'
                  : isSelected
                    ? 'border-rose/60 bg-blush/55 text-burgundy shadow-tile'
                    : 'border-white/90 bg-[#FAF9FC] text-ink shadow-tile hover:-translate-y-0.5 hover:border-blush hover:bg-white hover:text-burgundy'
              }`}
            >
              <Icon
                className={`h-[21px] w-[21px] transition-colors ${
                  disabled
                    ? 'text-muted/50'
                    : isSelected
                      ? 'text-burgundy'
                      : 'text-ink/85 group-hover:text-burgundy'
                }`}
                strokeWidth={1.8}
              />
              <span className="text-[13.5px] font-medium leading-tight">{action.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};

interface GestureShortcutRow {
  name: string;
  description: string;
  renderIcon: () => React.ReactNode;
}

const GESTURE_SHORTCUTS: GestureShortcutRow[] = [
  {
    name: 'Swipe Right',
    description: 'Next tab / Forward',
    renderIcon: () => <ArrowRight className="h-5 w-5" strokeWidth={1.85} />,
  },
  {
    name: 'Swipe Left',
    description: 'Previous tab / Back',
    renderIcon: () => <ArrowLeft className="h-5 w-5" strokeWidth={1.85} />,
  },
  {
    name: 'Pinch',
    description: 'Click / Select',
    renderIcon: () => <PinchGestureIcon className="h-5 w-5" />,
  },
  {
    name: 'Point',
    description: 'Move cursor',
    renderIcon: () => <Pointer className="h-5 w-5" strokeWidth={1.8} />,
  },
  {
    name: 'Open Palm',
    description: 'Pause browser control',
    renderIcon: () => <Hand className="h-5 w-5" strokeWidth={1.8} />,
  },
];

interface GestureShortcutsPanelProps {
  isPaused: boolean;
  onTogglePause: () => void;
}

export const GestureShortcutsPanel: React.FC<GestureShortcutsPanelProps> = ({
  isPaused,
  onTogglePause,
}) => {
  return (
    <div className="flex h-full flex-col justify-between gap-4 rounded-[26px] border border-white/80 bg-card/95 p-4 shadow-soft sm:p-5">
      {/* 5. Gesture Shortcuts Card */}
      <section
        aria-label="Gesture Shortcuts"
        className="rounded-[22px] border border-line/60 bg-[#FAF7F9] px-5 py-5 shadow-tile"
      >
        <div className="mb-3 flex items-center gap-2.5">
          <Hand className="h-[22px] w-[22px] text-burgundy" strokeWidth={1.85} />
          <h2 className="font-serif text-[21px] font-semibold text-ink sm:text-[23px]">
            Gesture Shortcuts
          </h2>
        </div>

        <div className="divide-y divide-line/70">
          {GESTURE_SHORTCUTS.map((shortcut) => (
            <div key={shortcut.name} className="flex items-center gap-3.5 py-3.5 first:pt-2.5 last:pb-1">
              <span className="flex h-11 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#F3E2E7] text-burgundy">
                {shortcut.renderIcon()}
              </span>
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold leading-snug text-ink">
                  {shortcut.name}
                </p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted">
                  {shortcut.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Pause / Resume Browser Control Button */}
      <div className="pt-1">
        <button
          type="button"
          onClick={onTogglePause}
          aria-pressed={isPaused}
          className={`flex w-full items-center justify-center gap-3 rounded-[20px] px-6 py-4 text-[15.5px] font-medium text-white shadow-pill transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/50 ${
            isPaused
              ? 'bg-rose hover:bg-burgundy'
              : 'bg-gradient-to-r from-[#982949] to-burgundy hover:brightness-105'
          }`}
        >
          {isPaused ? (
            <>
              <Play className="h-5 w-5 fill-current" strokeWidth={2} />
              <span>Resume Browser Control</span>
            </>
          ) : (
            <>
              <Pause className="h-5 w-5" strokeWidth={2.2} />
              <span>Pause Browser Control</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export const WebControls = {
  QuickActionsCard,
  GestureShortcutsPanel,
};

export default WebControls;
