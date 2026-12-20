import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  FileText,
  FolderOpen,
  Globe,
  Image,
  Mail,
  Mic,
  PlayCircle,
  Presentation,
  Search,
  Youtube,
} from 'lucide-react';

interface VoiceCommandItem {
  phrase: string;
  action: string;
}

interface VoiceCommandCategory {
  id: string;
  title: string;
  example: string;
  icon: React.ReactNode;
  commands: VoiceCommandItem[];
  note?: string;
}

const VOICE_COMMAND_CATEGORIES: VoiceCommandCategory[] = [
  {
    id: 'website-nav',
    title: 'Website Navigation',
    example: '"Open Documents"',
    icon: <Compass size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Open Dashboard"', action: 'Navigate to the main dashboard.' },
      { phrase: '"Open Documents"', action: 'Open the Documents module.' },
      { phrase: '"Open Media"', action: 'Open the Media Player.' },
      { phrase: '"Open Search"', action: 'Open Smart Search.' },
      { phrase: '"Open Settings"', action: 'Open Accessibility & Voice Settings.' },
    ],
  },
  {
    id: 'media-player',
    title: 'Media Player',
    example: '"Play video" / "Pause"',
    icon: <PlayCircle size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Play" / "Play video" / "Play music" / "Resume"', action: 'Start or resume playback.' },
      { phrase: '"Pause" / "Pause video" / "Pause music"', action: 'Pause playback.' },
      { phrase: '"Stop" / "Stop video" / "Stop playback"', action: 'Stop playback.' },
      { phrase: '"Restart" / "Start over"', action: 'Restart from the beginning.' },
      { phrase: '"Skip forward" / "Rewind" / "Skip forward 10 seconds"', action: 'Seek forward or backward.' },
      { phrase: '"Volume up" / "Volume down" / "Mute" / "Unmute"', action: 'Adjust or mute audio volume.' },
      { phrase: '"Speed up" / "Slow down" / "Normal speed"', action: 'Change playback speed.' },
      { phrase: '"Fullscreen" / "Exit fullscreen"', action: 'Toggle fullscreen mode.' },
    ],
    note: 'Media commands require a loaded audio or video file.',
  },
  {
    id: 'google-search',
    title: 'Google Search',
    example: '"Search Google for [topic]"',
    icon: <Search size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Search Google for [topic]"', action: 'Open a Google search for your topic.' },
      { phrase: '"Google [topic]"', action: 'Quickly search Google for your topic.' },
    ],
    note: 'Replace [topic] with any search term.',
  },
  {
    id: 'youtube',
    title: 'YouTube',
    example: '"Search YouTube for [video]"',
    icon: <Youtube size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Search YouTube for [video]"', action: 'Search YouTube for a video.' },
      { phrase: '"Play [song or video] on YouTube"', action: 'Open YouTube results for your query.' },
    ],
    note: 'Replace [video] or [song or video] with your own query.',
  },
  {
    id: 'gmail',
    title: 'Gmail',
    example: '"Search emails from [name]"',
    icon: <Mail size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Open Gmail"', action: 'Open Gmail in a new tab.' },
      { phrase: '"Search emails from [name]"', action: 'Filter Gmail by sender or keyword.' },
    ],
    note: 'Replace [name] with any contact name or keyword.',
  },
  {
    id: 'google-drive',
    title: 'Google Drive',
    example: '"Search Drive for [filename]"',
    icon: <FolderOpen size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Open Google Drive"', action: 'Open Google Drive in a new tab.' },
      { phrase: '"Search Drive for [filename]"', action: 'Search Drive for a file or folder.' },
    ],
    note: 'Replace [filename] with any file or folder name.',
  },
  {
    id: 'google-photos',
    title: 'Google Photos',
    example: '"Search photos for [subject]"',
    icon: <Image size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Open Google Photos"', action: 'Open Google Photos in a new tab.' },
      { phrase: '"Search photos for [subject]"', action: 'Prepare a photo search query.' },
    ],
    note: 'Google Photos currently requires copying and pasting the search query.',
  },
  {
    id: 'presentation',
    title: 'Presentation Controls',
    example: '"Next slide" / "Previous slide"',
    icon: <Presentation size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Next slide"', action: 'Advance to the next slide.' },
      { phrase: '"Previous slide"', action: 'Return to the previous slide.' },
    ],
    note: 'Presentation navigation is currently supported in the dashboard test presentation.',
  },
  {
    id: 'pdf',
    title: 'PDF Controls',
    example: '"Next page" / "Previous page"',
    icon: <FileText size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Next page"', action: 'Move to the next PDF page.' },
      { phrase: '"Previous page"', action: 'Return to the previous PDF page.' },
    ],
    note: 'Recognised by the parser; full execution through the floating assistant is not yet implemented.',
  },
  {
    id: 'browser',
    title: 'Browser Controls',
    example: '"Scroll down" / "Go back"',
    icon: <Globe size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Scroll up" / "Scroll down"', action: 'Scroll the active webpage.' },
      { phrase: '"Go back" / "Go forward"', action: 'Navigate browser history.' },
    ],
    note: 'Recognised by the parser; full execution through the floating assistant is not yet implemented.',
  },
  {
    id: 'assistant',
    title: 'Voice Assistant Controls',
    example: '"Stop listening" / "Help"',
    icon: <Mic size={16} aria-hidden="true" />,
    commands: [
      { phrase: '"Stop listening"', action: 'Turn off continuous voice listening.' },
      { phrase: '"Help"', action: 'Open or read available voice commands.' },
      { phrase: '"Read this page"', action: 'Read the current page content aloud.' },
    ],
  },
];

export const VoiceCalibrationSection: React.FC = () => {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const allExpanded = expandedIds.size === VOICE_COMMAND_CATEGORIES.length;

  const toggleCategory = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(VOICE_COMMAND_CATEGORIES.map((c) => c.id)));
    }
  };

  return (
    <section className="cal-card" aria-label="Supported Voice Commands">
      <div className="cal-topbar" style={{ marginBottom: 16 }}>
        <div>
          <h2 className="cal-gesture-title">Supported Voice Commands</h2>
          <p className="cal-gesture-instructions" style={{ marginBottom: 0 }}>
            Explore the commands you can use to control VisualFlow. No voice
            calibration is required.
          </p>
        </div>
        <button type="button" onClick={toggleAll} className="cal-btn">
          {allExpanded ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      <div className="cal-summary-list" style={{ marginTop: 0 }}>
        {VOICE_COMMAND_CATEGORIES.map((cat) => {
          const isOpen = expandedIds.has(cat.id);
          return (
            <div
              key={cat.id}
              className="cal-summary-item"
              style={{
                flexDirection: 'column',
                alignItems: 'stretch',
                gap: 10,
              }}
            >
              <button
                type="button"
                onClick={() => toggleCategory(cat.id)}
                aria-expanded={isOpen}
                className="cal-step-item__btn"
                style={{ justifyContent: 'space-between' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="cal-step-item__icon">{cat.icon}</span>
                  <strong>{cat.title}</strong>
                  {!isOpen && (
                    <span className="cal-summary-action">{cat.example}</span>
                  )}
                </div>
                {isOpen ? (
                  <ChevronUp size={16} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} aria-hidden="true" />
                )}
              </button>

              {isOpen && (
                <div
                  style={{
                    paddingTop: 8,
                    borderTop: '1px solid rgba(44, 45, 52, 0.1)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  {cat.commands.map((cmd) => (
                    <div
                      key={cmd.phrase}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                        fontSize: '0.85rem',
                      }}
                    >
                      <strong>{cmd.phrase}</strong>
                      <span className="cal-summary-action">{cmd.action}</span>
                    </div>
                  ))}
                  {cat.note && (
                    <p
                      className="cal-summary-action"
                      style={{ margin: '4px 0 0', fontStyle: 'italic' }}
                    >
                      Note: {cat.note}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
