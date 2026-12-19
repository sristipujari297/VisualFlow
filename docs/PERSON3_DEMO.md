# VisualFlow · Person 3 demo and integration guide

## Start and verify

From VisualFlow/frontend with the locked dependencies installed, run `npm.cmd run dev` and use the URL printed by Vite. Use `npm.cmd run build` for TypeScript and production bundling, and `node person3.test.mjs` for offline checks. No backend is required for this branch.

## Commands and demo

1. Dashboard — type “next slide”, run the test presentation, then preview “search YouTube for jazz”. This preview never controls a real presentation.
2. Media — open a local MP4 or WAV, start playback with a click, then try “pause”, “play”, “restart”, “stop”, “mute”, “unmute”, “volume up”, “volume down”, “forward”, “rewind”, “forward ten seconds”, “go back 10 seconds”, “speed up”, “slow down”, “normal speed”, “enter fullscreen” and “exit fullscreen”. Check toolbar state and remove the file to stop playback.
3. Smart Search — try “Google binary trees”, “find videos about React”, “search Gmail for internship”, “find emails from Rahul”, “find unread emails”, “show starred emails”, “find emails with attachments”, “find files named report”, “find PDFs in Drive”, “find presentations in Drive”, “find spreadsheets in Drive” and “find photos of beaches”. Choose a service for plain text. Verify links before opening. Use demo data.
4. Settings — change language, test the microphone and voice, change text size and contrast, choose a 15-second seek and reload. Verify forward moves 15 seconds on a long clip and explicit ten seconds still moves ten. Enable history, search, remove one entry, clear history and reset defaults.
5. Assistance — say “help”, “what can I say”, “show available commands”, “read available commands”, “how do I use this page”, “what can you do”, “where am I”, “stop speaking”, “enable voice feedback” or “disable voice feedback”. Use “open dashboard”, “open media”, “open smart search” and “open settings” to navigate.

The bottom-right assistant accepts typed commands and shares one microphone with the active page. Turn on Hands-free and start listening to continue across pages. Escape minimises the panel. Say “stop listening” or use the visible stop control to end the session.

## Google Photos handoff

Try “Show pictures of sunsets”. Both Smart Search and the assistant display the query. Choose Copy Query, then Open Google Photos, paste in the [Photos search bar](https://support.google.com/photos/answer/6220402) and press Enter. Copy manually if clipboard access is denied. Spoken guidance omits the query. No signed-in deep link has been verified. Future extension work needs explicit user permission, a validated Photos tab and query, a user-triggered search, and an acknowledgement or manual fallback if the page changes. Do not read photo contents.

## Limits and privacy

Speech availability depends on browser, permission, installed voices and sometimes network services. Browser speech recognition may process speech remotely. VisualFlow stores no recordings. Hands-free requires activation each visit. Click Stop speaking to interrupt narration. Browser policies may require a direct Play, Fullscreen or Open Results click.

Search builds links and does not read results. Google services may require sign-in. Photos uses copy and open. Search history is optional, limited to eight on-device entries and separate from browser and Google history. Avoid private queries on shared devices. See [Gmail filters](https://support.google.com/mail/answer/7190), [Drive filters](https://support.google.com/drive/answer/2375114) and [Photos search](https://support.google.com/photos/answer/6220402).

## Team integration contract

Use `shared/types/command.types.ts` and the singleton in `frontend/src/interaction/InteractionEngine.ts`. Each Command has module, action and source (voice, manual, head or hand). Register one handler per active module only when ready, setActiveModule, dispatch and handle handled, duplicate, inactive, busy, unavailable or rejected promises. Release the handler and clear its active ownership on exit. Avoid competing handlers and stale refs. Identical actions within 350 ms can be suppressed.

- Person 1 viewer — map pdf next_page / previous_page and ppt next_slide / previous_slide to the loaded viewer ref nextPage() / previousPage(). Disable on load failure, close and conversion.
- Person 1 head and Person 2 hand tracking — translate deliberate gestures to the same typed commands with head or hand source. Debounce sustained gestures and check active context.
- Person 2 extension — route web scroll_up, scroll_down, go_back and go_forward to the intended tab. Browser contexts need explicit messaging.
- External player — reuse executeMediaCommand with the selected HTMLMediaElement, optional fullscreen container and seek/step preferences. Actions are play, pause, mute, unmute, seek_forward, seek_backward, volume_up, volume_down, speed_up, speed_down, normal_speed, enter_fullscreen, exit_fullscreen, restart and stop. Optional positive finite seconds overrides seek duration.

### Future messaging checks

Validate sender, origin, schema, source and action allowlist. Check tab targeting, missing content scripts, duplicate IDs, acknowledgements, timeouts and reconnects. Test multiple players, closed tabs, unsupported pages, playback rejection and fullscreen restrictions. Verify no double execution after navigation and no credentials or private query logging. Run real cross-module tests with teammates.
