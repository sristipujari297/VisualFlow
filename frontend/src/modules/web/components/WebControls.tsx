import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Copy,
  Hand,
  LucideIcon,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  Pointer,
  Search,
  AlertCircle,
  X,
} from 'lucide-react';
import type { ClickableElementInfo } from '../../../services/extensionBridge';

export interface QuickActionItem {
  id: 'back' | 'forward' | 'new-tab' | 'close-tab' | 'switch-tab';
  label: string;
  previewStatus: string;
  icon: LucideIcon;
}

const QUICK_BROWSER_ACTIONS: QuickActionItem[] = [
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
    name: 'Swipe Up / Down',
    description: 'Scroll up / down',
    renderIcon: () => <ArrowUp className="h-5 w-5" strokeWidth={1.85} />,
  },
  {
    name: 'Swipe Left / Right',
    description: 'Browser Back / Forward',
    renderIcon: () => <ArrowRight className="h-5 w-5" strokeWidth={1.85} />,
  },
  {
    name: 'Thumbs Up / Fist',
    description: 'Play / Pause video',
    renderIcon: () => <Play className="h-5 w-5" strokeWidth={1.85} />,
  },
  {
    name: 'Point',
    description: 'Move cursor & hold to click / select',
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

export interface WebpageInteractionCardProps {
  disabled?: boolean;
  extensionInstalled: boolean;
  isConnected: boolean;
  clickableElements: ClickableElementInfo[];
  feedback: { type: 'success' | 'error' | 'info'; text: string } | null;
  onGetClickableElements: () => void;
  onScrollUp: () => void;
  onScrollDown: () => void;
  onClickElementByIndex: (index: number) => void;
}

export const WebpageInteractionCard: React.FC<WebpageInteractionCardProps> = ({
  disabled = false,
  extensionInstalled,
  isConnected,
  clickableElements,
  feedback,
  onGetClickableElements,
  onScrollUp,
  onScrollDown,
  onClickElementByIndex,
}) => {
  const [indexInput, setIndexInput] = useState('0');

  const parsedIndex = Number(indexInput);
  const isValidIndex =
    indexInput.trim() !== '' &&
    Number.isInteger(parsedIndex) &&
    parsedIndex >= 0;

  const connectionHint = !extensionInstalled
    ? 'Chrome Extension not detected — load the VisualFlow extension and refresh this page.'
    : !isConnected
      ? 'Extension disconnected — open the VisualFlow extension popup or check connection.'
      : null;

  return (
    <section
      aria-label="Webpage Interaction Controls"
      className="rounded-[26px] border border-white/80 bg-card/95 p-5 shadow-soft sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-[21px] font-semibold text-ink sm:text-[23px]">
            Webpage Interaction Controls
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">
            Test live scrolling, element detection and index clicking on the active webpage tab.
          </p>
        </div>

        {clickableElements.length > 0 && (
          <span className="inline-flex items-center rounded-full bg-blush/65 px-3.5 py-1 text-[12.5px] font-medium text-burgundy">
            {clickableElements.length} clickable elements
          </span>
        )}
      </div>

      {connectionHint && (
        <div className="mt-3.5 flex items-center gap-2.5 rounded-2xl border border-[#EBC5CE] bg-[#FDF1F4] px-3.5 py-2.5 text-[13px] text-[#8E1F3F]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{connectionHint}</span>
        </div>
      )}

      {/* Action Controls */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          disabled={disabled}
          onClick={onGetClickableElements}
          className={`flex items-center justify-center gap-2 rounded-[16px] border px-3.5 py-3 text-[13.5px] font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 ${
            disabled
              ? 'cursor-not-allowed border-line/50 bg-[#F4F2F7] text-muted/60 opacity-70'
              : 'border-white/90 bg-[#FAF9FC] text-ink shadow-tile hover:-translate-y-0.5 hover:border-blush hover:bg-white hover:text-burgundy'
          }`}
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.85} />
          <span>Get Clickable Elements</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={onScrollUp}
          className={`flex items-center justify-center gap-2 rounded-[16px] border px-3.5 py-3 text-[13.5px] font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 ${
            disabled
              ? 'cursor-not-allowed border-line/50 bg-[#F4F2F7] text-muted/60 opacity-70'
              : 'border-white/90 bg-[#FAF9FC] text-ink shadow-tile hover:-translate-y-0.5 hover:border-blush hover:bg-white hover:text-burgundy'
          }`}
        >
          <ArrowUp className="h-4 w-4 shrink-0" strokeWidth={1.85} />
          <span>Scroll Up</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={onScrollDown}
          className={`flex items-center justify-center gap-2 rounded-[16px] border px-3.5 py-3 text-[13.5px] font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 ${
            disabled
              ? 'cursor-not-allowed border-line/50 bg-[#F4F2F7] text-muted/60 opacity-70'
              : 'border-white/90 bg-[#FAF9FC] text-ink shadow-tile hover:-translate-y-0.5 hover:border-blush hover:bg-white hover:text-burgundy'
          }`}
        >
          <ArrowDown className="h-4 w-4 shrink-0" strokeWidth={1.85} />
          <span>Scroll Down</span>
        </button>
      </div>

      {/* Click Element by Index */}
      <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <label
          htmlFor="vf-click-element-index"
          className="text-[13.5px] font-medium text-ink sm:shrink-0"
        >
          Element Index
        </label>
        <input
          id="vf-click-element-index"
          type="number"
          min={0}
          step={1}
          value={indexInput}
          disabled={disabled}
          onChange={(e) => setIndexInput(e.target.value)}
          placeholder="0"
          className="w-full rounded-[14px] border border-line/80 bg-white px-3.5 py-2 text-[13.5px] text-ink focus:border-burgundy focus:outline-none focus:ring-2 focus:ring-burgundy/20 disabled:cursor-not-allowed disabled:bg-[#F4F2F7] sm:w-28"
        />
        <button
          type="button"
          disabled={disabled || !isValidIndex}
          onClick={() => {
            if (isValidIndex) {
              onClickElementByIndex(parsedIndex);
            }
          }}
          className={`inline-flex items-center justify-center gap-2 rounded-[14px] px-4 py-2.5 text-[13.5px] font-medium text-white transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 ${
            disabled || !isValidIndex
              ? 'cursor-not-allowed bg-[#C6BAC3] opacity-75'
              : 'bg-burgundy shadow-tile hover:bg-rose'
          }`}
        >
          <MousePointerClick className="h-4 w-4 shrink-0" strokeWidth={1.85} />
          <span>Click Element</span>
        </button>
      </div>

      {/* Execution Status */}
      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-3.5 flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-[13px] ${
            feedback.type === 'error'
              ? 'border-[#EBC5CE] bg-[#FDF1F4] text-[#8E1F3F]'
              : feedback.type === 'success'
                ? 'border-[#C2E3CB] bg-[#EDF8F0] text-[#1E6A35]'
                : 'border-rose/25 bg-blush/45 text-burgundy'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Preview list of detected clickable elements */}
      {clickableElements.length > 0 && (
        <div className="mt-3.5 max-h-44 overflow-y-auto rounded-2xl border border-line/65 bg-[#FAF9FC] divide-y divide-line/55">
          {clickableElements.slice(0, 25).map((el, idx) => {
            const label =
              el.text || el.ariaLabel || el.title || el.href || `<${el.tag}>`;
            return (
              <div
                key={`${el.tag}-${idx}`}
                className="flex items-center justify-between gap-2 px-3.5 py-2 text-[12.5px]"
              >
                <div className="min-w-0 truncate text-ink">
                  <span className="mr-2 inline-block rounded-md bg-blush/70 px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-burgundy">
                    #{idx}
                  </span>
                  <span className="mr-1.5 font-mono text-[11.5px] text-muted">
                    {el.tag}
                  </span>
                  <span className="font-medium">{label}</span>
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setIndexInput(String(idx));
                    onClickElementByIndex(idx);
                  }}
                  className="shrink-0 rounded-lg border border-rose/30 bg-white px-2.5 py-1 text-[11.5px] font-medium text-burgundy hover:bg-blush/50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Click
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export const WebControls = {
  QuickActionsCard,
  GestureShortcutsPanel,
  WebpageInteractionCard,
};

export default WebControls;
