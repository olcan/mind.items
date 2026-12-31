// talker.js
// First-version in-page voice chat for MindPage (designed for iPhone home-screen WebKit, where no
// browser extension runs). Registers `window._voice_talk` (with `supportsText = true`, and without
// `supportsBackgroundText`) on writable non-shared pages only when no function is already present
// on `window` so an extension wins. Prerequisites (not declared as automatic dependencies so
// `talker` stays standalone): install `chat/vault` for new chats, and an item that defines
// `window._customize_child` (such as `todoer`) for follow-ups.
//
// Pipeline:
// - Toolbar pill and fallback launcher: offers one button as data (`{ name, icon, box, fill,
//   label, title, on, sheet, tint, mark, press, change }`) on `window._key_buttons_pill` and
//   calls `window._key_buttons?.pill?.()` whenever `talker` owns `window._voice_talk` on a
//   writable non-shared page (withdrawing it otherwise or on disposal). `key_buttons` draws the
//   pill in the full-width bottom strip and reports `{ drawn, height, glass, layer, owns, keyboard }`
//   through `change` whenever drawn state, toolbar height (one or two floors), backdrop glass,
//   glass `layer`, or `keyboard` changes (including `drawn: false, keyboard: true` while an
//   on-screen keyboard hides the bar, and `drawn: false, keyboard: false` on desktop lower-right
//   layout, too-narrow width, or disposal). Neither item reads the other's elements or classes.
//   While the pill is drawn or `keyboard` is true, the round launcher hides (and an idle folded
//   panel stays folded across an on-screen keyboard, whereas an active session unfolds so its cue
//   and cancel control remain visible); tapping the pill opens the panel, folds
//   an open panel without closing the session, and restores a folded panel (explicit Close ends
//   the session), and the panel docks full-width on top of the toolbar: while open, expanded and
//   docked, `sheet` is true on the registration and a single `.talker-sheet` element on the
//   reported `layer` carries the unified frosted glass (tint, blur, top border, upward shadow)
//   from the panel's top edge to the window's bottom (following panel height via synchronous
//   measurement and ResizeObserver), while `.talker-panel.docked` sits above it (`layer + 1`)
//   with no fill, blur, border, or shadow of its own and `key_buttons` drops its own glass.
//   The sheet clips its bottom inset with `var(--key-buttons-sheet-trim, <barHeight>px)` so it
//   extends over the toolbar only while a host that gave up its glass publishes
//   `--key-buttons-sheet-trim: 0px` (falling back to ending at the panel's bottom while away
//   or on an older bar).
//   Otherwise the round launcher at the lower right and the floating card stay in use in the
//   same glass.
// - Listening: getUserMedia -> AudioWorklet (ScriptProcessorNode fallback) -> resampled 16 kHz
//   mono PCM s16le -> wss://stt-rt.soniox.com/transcribe-websocket via subprotocol
//   `['soniox-api-key', key]` (no `api_key` in the JSON start frame; model stt-rt-v6). Checks
//   incoming live tokens against both saved keys and the active turn's keys before updating state
//   or the panel; fails without sending if the microphone track ends or is muted involuntarily (a
//   later unmute does not resume the turn); submits only after Soniox returns both its
//   post-finalize final `<fin>` marker and its `finished` response within 6 s, in whichever frames
//   they arrive (with no unfinalized tail and no lost audio; the one exception is an interrupted
//   recording kept only as an in-memory draft requiring a deliberate `Send`).
// - Spoken phrases: ending a sentence with `send message` (or `same message`, as heard for
//   `send message` on spoken send only) followed by a pause sends the message without the phrase;
//   ending with `cancel message` followed by a pause cancels it at once.
// - Sending: narrows transcript strictly to plain single-line text behind the fixed `[voice] `
//   prefix (no bare domains; every slash between letters or digits becomes a space — `and/or` ->
//   `and or`, `24/7` -> `24 7` — and all other slashes are dropped so saved text stays literal
//   regardless of any device's shortcut hosts); drops empty transcripts and transcripts ending in
//   `cancel message`. New chats invoke
//   `window._create('/vault ' + payload, { command: true, edit: false, save: true, return_alerts: true })`
//   without opening the editor. Follow-ups allocate the lowest numeric child label under the
//   targeted item that has neither an exact label nor any surviving descendant (case-insensitively
//   at segment boundaries, duplicates included, collected once at allocation; any saved uniquely
//   named item accepted by `window._customize_child`: a chat, a todo, or a plain named item) only
//   when `window._customize_child` returns a non-empty string for
//   that item. When idle on a target with no draft, `Tell` (`Tell me about this`) asks about the
//   item the panel names as a child chat (with no naming prompt and no fresh chat fallback), and
//   `New` (`New chat`) starts listening for a new chat at once when both keys are saved (and after
//   the keys dialog only on the next tap of `New`).
// - Target selection: when the toolbar pill or round launcher opens, it reads
//   `window._voice_talk_target` — which names any saved uniquely named item accepted by
//   `window._customize_child` (a chat, a todo, or a plain named item) so `Talk` and `Tell` create a
//   child chat under it, or an unnamed todo or vault chat (`unnamed item`, when default naming is
//   ready) without naming it on open (the unnamed pin clears on Close or an empty reopen). While
//   open in idle with no draft, quote, or new-chat choice, `window._voice_talk_target_changed`
//   follows selection changes via the same shared target-reading rule as `openFromLauncher()`; on the first write (`Tell` or a spoken/typed follow-up), `window._voice_talk_name`
//   rechecks that the same item is still selected and silently assigns the default label before
//   creating the child chat. A refused naming creates no child (a cancel observed before child
//   creation prevents the child while leaving the assigned label). Tapping `.talker-target` invokes
//   optional `window._voice_talk_goto(id, opts)` (passing `{ local: true }` while reading; falling
//   back to `MindBox.set(name, { scroll: true })` for unique `#`-named items when absent) without disturbing panel state.
// - Selection quote: exposes `window._voice_talk.selectionQuote()` (synchronous, never throws,
//   excludes selections inside this item's own UI, validates the plain allowlist) beside
//   `supportsText`. At the press that starts a message (`Talk`, `New`, `Tell`, or a
//   `window._voice_talk` call without `text`), a supplied `opts.quote` (including `''`) is final
//   and never triggers a second read; omitting `opts.quote` performs a fresh read. Failing quotes
//   are dropped without repair, and external calls carrying `text` get no quote.
//   Panel buttons and the fallback launcher prevent default on `mousedown` so a press does not
//   clear the page selection before the handler runs. The quote stays with the turn (and any
//   kept draft), renders as text in double quotes before the words, is checked against saved
//   API keys, never triggers spoken phrases or empty-transcript sends, never goes to Soniox or
//   xAI, and composes `[voice] "<quote>" <words>` on both new chats and follow-ups.
// - Interrupted-recording draft: if a recording stops because the page was left or capture failed
//   after words were heard (and none matched a saved API key), keeps the narrowed partial text as
//   an in-memory draft with `Send` (to that recording's destination), `As new` (`Send as new chat`,
//   when the recording targeted a thread), and `Discard` (`Keys` is omitted while a draft is held;
//   never stored; cleared on send, discard, Close, or disposal; never triggered by media commands).
// - Wake lock: requests a screen wake lock (`navigator.wakeLock.request('screen')`) in every
//   active phase (listening, finalizing, waiting, and reading), re-requested if the page
//   becomes visible again and released when idle, closed, or disposed.
// - Reply: while the page is in the foreground (or hidden with Media Session active),
//   polls every 2 s (up to 10 min) for the bridge publisher's canonical reply attached directly
//   after the submitted user turn, reading ONLY the app's validated `vaultScan.candidates` via
//   `window.__item(id)` while showing the item's live status text.
// - Unified reading & live replies: both live chat replies and `Play` use the same reading engine
//   (`phase: 'reading'`, direct mode for voice replies, 12,000-unit cap, timestamped xAI TTS,
//   sentence cues, page clock, CSS highlights, and one in-memory replay slot). When a live reply
//   arrives and `window._voice_ready({ id, saved_id })` says the chat is selected, it starts via
//   `window._voice_press()` so the list hands over the frame and owns its stops (keeping the frame
//   only when the detected reply's cleaned spoken text and raw reply match the arrived reply, else
//   speaking the arrived reply without a frame); otherwise it runs directly without a frame (never
//   unlocking audio or prompting for keys). While a reading has no visible element, it checks
//   optional `window._voice_section(id, value)` (matching the payload's `value` for summarized
//   reads or the arrived/detected reply's value for direct reads) and `window._voice_section.visible(el)`
//   on cue changes/seeks and at most once per second
//   between cues (keeping one scroll guard for the whole summarized reading, showing `No visible
//   passage` when no matching frame is drawn) and cleans whichever element it holds on end. Live readings offer
//   `Talk` alongside reading controls and stop for good on earbud `play`/`pause` (so the next tap
//   talks), whereas `Play`-started readings pause and resume on earbud `play`/`pause`.
// - Keys: `mindpage_soniox_api_key`, `mindpage_xai_api_key`, and `mindpage_gemini_api_key` in
//   localStorage, prompted via one native `window._modal` plain-text dialog per missing key
//   (`autocomplete: 'off'`). Voice chat asks only for Soniox and xAI; direct reading asks only for
//   xAI; summarized reading asks only for Gemini and xAI; the `Keys` button reports and clears all
//   three. Keys are read only on demand, never kept on `window._talker`, never logged, never
//   placed in any URL, and never put into item text or panel messages. Each key travels only to
//   its own service (Soniox subprotocol to `stt-rt.soniox.com`, `Authorization` to `api.x.ai`,
//   `x-goog-api-key` to `generativelanguage.googleapis.com`). After saving keys during a voice
//   talk, tap `Talk` or `New` again so recording starts inside a fresh tap (sending supplied text
//   proceeds immediately); after saving keys during a reading, tap `Play` again.
// - Background: leaving the foreground stops recording without sending (keeping narrowed key-free
//   words as an in-memory draft if any were heard), pauses reply polling, aborts any in-flight
//   speech download, and stops playback (even if the item's code was just updated); pending
//   waiting resumes once visible again. With Media Session available and `Earbuds` or `Pocket` on,
//   a hidden page still stops listening, and goes on waiting for a reply, fetching its speech, and
//   playing it.
// - Feedback sounds (`Sounds` switch, default on, `mindpage_talker_sounds`): low-volume Web Audio
//   tones generated by the page (no sound files, no network) for listening started, message sent,
//   waiting ticks every 4 s after chat creation, cancelled, and failures. The tone AudioContext is
//   created or resumed inside unlock taps (and resumed on Send/Cancel/Stop/Play taps), closed on
//   Sounds off, panel Close, and dispose; tones before unlock or on unavailable/suspended contexts
//   drop silently. While `Earbuds` or `Pocket` is active, waiting ticks play a short generated
//   WAV clip every 4 s on the unlocked `<audio>` element (even while hidden, never via the tone
//   AudioContext), while the keepalive loop stays on the silent clip and is restarted at most
//   once per tick if found paused.
// - Spoken status (while waiting with `Sounds` on and not paused in the background): speaks a
//   status only when it has the form `<name> is <verb> ...` with one of the known verbs (whoever
//   wrote it, with `<name>` left out; Markdown is removed first so words in backticks are spoken
//   as plain words) or is a worker's phase (`reserved`, `queued`, `starting`, `executing`,
//   `finishing`); every other status is shown in the panel but not spoken. At most one at a time,
//   requests start at least 4 s apart, never queued, only an immediate repeat of the same text is
//   skipped (so a status that comes back after another one is spoken again), never cached for
//   `Play`, sent to xAI's speech service without timestamps with fetch and playback errors
//   swallowed, and immediately aborted or stopped when the reply arrives, on `Cancel`/`Stop`/
//   `Close`, or when leaving the page pauses the wait (with `Earbuds` or `Pocket` on it can
//   continue).
// - Earbuds (`Earbuds` switch, default off, `mindpage_talker_earbuds`; hidden when
//   `navigator.mediaSession` is absent): while on and the panel is open, best-effort loops a
//   generated silent WAV on a second `<audio>` element, sets Media Session metadata to
//   `{ title: 'Voice chat' }`, registers `play`/`pause` (running the current state's primary button
//   when no modal is open, the page is writable/non-shared, and this item still owns `_voice_talk`;
//   never starting recording while hidden) and `nexttrack`/`previoustrack`/`togglemicrophone`
//   (no-op handlers that keep `playbackState = 'playing'`). While this switch is on, hiding the
//   page still stops listening but does not pause waiting or stop reading. Turning it off,
//   closing the panel, or disposing releases the silent audio element and removes all Media
//   Session handlers.
// - Pocket mode (`Pocket` switch, in memory only, off whenever the panel opens, offered in every
//   phase; writes no preference unless turning `Media` off):
//   mounts a translucent blurred dark full-viewport cover (60% black with 12 px backdrop blur,
//   falling back to 85% black) above every app layer (z-index 1100) that swallows pointer, touch,
//   mouse, wheel, selection, drag, and context-menu events without capturing the keyboard (earlier
//   page capture listeners can still observe events), displays only the phase word, the panel's
//   status line verbatim (including any names in it, while omitting the thread, transcript, and
//   kept draft; adds no new network send, though existing `Sounds` status speech still runs), and
//   `The screen may lock.` in light grey when wake lock is unavailable or refused, keeps the
//   screen wake lock requested even in idle (leaving releases it only when idle), and activates
//   Media Session and background keepalive as if `Earbuds` were on without changing its
//   switch look or writing its preference (turning `Media` off if it was on).
//   Left from one contact starting inside `Hold or swipe up to leave` by holding 750 ms (cancelled
//   if moved > 10 px or off the button) or swiping up >= 120 px, or by closing or disposal. It
//   cannot stop the phone's own edge swipes, and keeping the screen awake uses more battery.
// - Quiet waiting (`Media` switch, default off, `mindpage_talker_media`, offered in every phase
//   on every device): while on, waiting stays quiet (no 4 s tick of either kind and no spoken
//   status, making no status speech request at all; the panel's status text still updates and
//   `Sounds` still governs the short feedback tones) and the page does not claim the phone's
//   player (no keepalive loop and no Media Session handlers; a hidden page behaves as without
//   `Earbuds` and `Pocket`). Mutually exclusive with `Earbuds` and `Pocket`: turning `Media` on
//   turns `Earbuds` off (its stored state too), leaves pocket mode, stops any playing tick or
//   status announcement, and tears down keepalive and Media Session; turning `Earbuds` on or
//   entering pocket mode turns `Media` off (its stored state too).
// - Item reading aloud (`window._voice`, with `ownsControls = true`): registered on writable
//   non-shared pages whenever no foreign function occupies `window._voice` (an extension wins
//   whether loaded before or after; reconciliation restores it when empty again). Decides the mode
//   first, then prompts only for the missing keys that mode needs (xAI alone for direct reading,
//   Gemini and xAI for summarized reading; starts at the next tap). Voice items (latest
//   canonical agent reply preceded by an agent opener outside scanned regions following a user
//   turn beginning with `[voice`, any case) are cleaned above the first line of dashes and read
//   directly with sentence cues (no summarizer request; an empty cleaned voice reply ends
//   locally with `Nothing to speak.` before keys, cache, or network);
//   any other item sends `arg.prompt` verbatim to Gemini
//   `POST https://generativelanguage.googleapis.com/v1beta/models/<MODEL>:generateContent`
//   (header `x-goog-api-key`, never in the URL; `generationConfig.thinkingConfig.thinkingLevel`
//   set to `'LOW'`; default model `gemini-4-carbon`, overridden by a valid `model` block on
//   `#voice`), joins non-thought `candidates[0].content.parts` text, and parses `SHOW:` cues via
//   `_talker_voice_parse_script`. Both modes cap spoken text at 12,000 UTF-16 code units, check
//   all three saved API keys before every request, apply `_TALKER_SPOKEN_WORDS` (`todo` -> `to-do`,
//   `todos` -> `to-dos`, whole words only, applied only to TTS text and checked against saved keys,
//   with cue offsets shifted into the sent text and restored afterwards), request xAI TTS with
//   `with_timestamps: true`, align cues to timestamps (direct index when characters match, else
//   bounded word-by-word alignment skipping bracket tags; missing or malformed timings play
//   without highlights),
//   and highlight inside `arg.section` using the CSS Custom Highlight API (`talker-voice-dim` /
//   `talker-voice-dim-soft`, `data-talker-voice-dim`, `data-talker-voice-lit`, `data-talker-voice-wait` pulse while preparing
//   summary/speech — removed at `playing` and every pre-play end, never set on cache replay — and
//   `voice-active` on `:scope > .inert-markdown`
//   or the handed frame, removed at end, zero DOM tree mutation; summarized dims to 0.25, shows a
//   hint of what should be lit in `.talker-status.talker-hint` via `textContent` (two reserved
//   lines at <= 600px, single-line ellipsis wider) from dedicated `state.readHint` — never spoken,
//   stored, logged, sent, or shown on the pocket cover, updated only on change — and smoothly
//   scrolls the first range's own rect into `[48, panelTop - 48]` on the document scroller once
//   per cue while no touch is down outside `#talker`'s own UI and 3 s after any wheel, any key
//   except Enter/Space on own UI, or any touch/pointer outside it via passive capture listeners
//   removed at every end of reading; direct dims to 0.50, shows no
//   hint, and never scrolls). Opens the panel in `reading`
//   phase (`Pause`/`Resume` primary weight 2, `Back`, `Next`, `Stop`, plus `Talk` for live replies,
//   and `Close`; only `Stop` [and `Talk` for live] plus `Close` before audio plays). Highlight
//   timing follows a page-owned clock (anchored at `playing`, `seeked`, panel or element `pause`,
//   resume, `waiting`/`stalled`, and end; 50 ms ticker while running; forward-only within 0.5 s lag
//   tolerance;
//   direct mode lights sentence 1 at start before `playing`). `Play` in idle reads the selected
//   item via `window._voice_press()` when `window._voice_ready()` is true, else replays the single
//   in-memory cached entry (highlighting only while its frame stays connected and visible). Maps
//   Media Session `play`/`pause` to toggle on `Play` readings and `read_stop` on live replies, and
//   `nexttrack`/`previoustrack` to `Next`/`Back`. Covers wake lock and hidden-page teardown,
//   settles every non-stale error (including `AbortError` with a live signal and escaping pipeline
//   exceptions), refuses external calls while listening, waiting, or holding a kept draft, and
//   attaches a persistent `play` listener on the main `<audio>` element (removed on disposal) that
//   pauses immediately unless the element is muted or owned by the active reading, wait tick, or
//   spoken status.
// - Wide docked row & folding: when docked (`pillHost.drawn`) and the panel's own width is at
//   least 652 px, CSS switches the reused panel elements into a single 46 px row (actions left,
//   two-line context middle with separate destination and message-review taps, switches right with
//   Keys at the inner edge, Media/Pocket as icons below 760 px and words from 760 px, and Close
//   in a reserved far-right slot; tapping the message area opens `.talker-transcript` above the
//   row from its beginning without sending). While `waiting` in the wide row (`.waiting` on the
//   panel), CSS swaps the first two columns (`minmax(200px, 1fr) auto auto 32px`: both head and
//   status in column 1, `Stop waiting` in column 2) so `Waiting` (`flex-shrink: 0`), target, and
//   status use the left stretch while keeping `Stop waiting` (left >= 224 px) and the live target
//   (`max-width: calc(100% - 200px)`, left >= 212 px) clear of every send control (`Stop and
//   send`, draft `Send`, `As new`, and `Tell` with `Play`) so a quick second tap over a send
//   button neither cancels the wait (preventing creation during naming or ending the local wait
//   while the chat continues) nor navigates away. One `folded` flag separate from `state.open` lets
//   the toolbar voice button fold and restore in any phase without closing or disrupting capture,
//   waiting, reading, drafts, or earbuds; folding hides the panel, unmounts `.talker-sheet`,
//   clears `on` and `sheet`, and sends optional `tint` (`'active'`) and `mark` (`'rec'` only
//   during live capture, `'wait'`, `'read'`, `'pause'`, `'draft'`, `'armed'`) on
//   `window._key_buttons_pill`. A newly interrupted draft or actionable error reveals once (on
//   return if hidden); losing the toolbar pill while folded reveals the floating panel; reading
//   uses the toolbar top as scroll bound while folded.

const _talker_code = typeof _this != 'undefined' ? _this?.deephash ?? null : null
const _talker_id = typeof _this != 'undefined' ? _this?.id ?? null : null

const _TALKER_LABEL = '#' + 'talker'
const _TALKER_VAULT_BASE = '#' + 'chat/vault'
const _TALKER_PREFIX = '[voice] '
// Matches `_talk_notify.prefix` in todoer.js; the watching agent reads this exact sentence.
const _TALKER_TELL_ME_TEXT = '[voice] Tell me about this'
const _TALKER_SONIOX_URL = 'wss://stt-rt.soniox.com/transcribe-websocket'
const _TALKER_SONIOX_MODEL = 'stt-rt-v6'
const _TALKER_SONIOX_CONTEXT = { terms: ['send message', 'cancel message'] }
const _TALKER_XAI_TTS_URL = 'https://api.x.ai/v1/tts'
const _TALKER_XAI_VOICE = 'eve'
const _TALKER_GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/'
const _TALKER_GEMINI_DEFAULT_MODEL = 'gemini-4-carbon'
const _TALKER_GEMINI_THINKING_LEVEL = 'LOW'
const _TALKER_GEMINI_BLOCK_REASONS = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'IMAGE_SAFETY',
  'IMAGE_PROHIBITED_CONTENT',
])
const _TALKER_VOICE_MODEL_RE = /^[a-z0-9][a-z0-9.\-]{0,63}$/
const _TALKER_VOICE_CONFIG_LABEL = '#' + 'voice'
const _TALKER_VOICE_MAX_SPOKEN = 12000
const _TALKER_VOICE_CUT_SUFFIX = ' The rest is in the note.'
const _TALKER_VOICE_SKIP_SECS = 5
const _TALKER_VOICE_PREV_RESTART_SECS = 1.5
const _TALKER_VOICE_TICK_MS = 50
const _TALKER_VOICE_CLOCK_BACK_TOL_SECS = 0.5
const _TALKER_VOICE_SEEK_NEAR_SECS = 0.25
const _TALKER_VOICE_SPOKEN_HEAD = 'agent'
const _TALKER_VOICE_CONTEXT_HEADS = new Set(['parent', 'request'])
const _TALKER_VOICE_AGENT_MARK = '<' + '<agent('
const _TALKER_VOICE_USER_MARK = '<' + '<user>' + '>'
const _TALKER_VOICE_USER_RE = /^\[voice/i
const _TALKER_VOICE_HR_RE = /^\s*---+\s*$/m
const _TALKER_VOICE_FENCE_RE = /```[\s\S]*?```/g
const _TALKER_VOICE_LINK_RE = /\[([^\]]+)\]\([^)]+\)/g
const _TALKER_VOICE_URL_RE = /https?:\/\/\S+/g
const _TALKER_VOICE_INLINE_CODE_RE = /`([^`]+)`/g
const _TALKER_VOICE_HEADING_RE = /^\s{0,3}#{1,6}\s+/gm
const _TALKER_VOICE_BULLET_RE = /^\s*(?:[-*+]|\d+\.)\s+/gm
const _TALKER_VOICE_BLOCKQUOTE_RE = /^\s*>\s?/gm
const _TALKER_VOICE_EMPH_BOLD_RE = /(\*\*|__)(.+?)\1/g
const _TALKER_VOICE_EMPH_ITALIC_RE = /(?<![\p{L}\p{N}_])(\*|_)(?!\s)(.+?)(?<!\s)\1(?![\p{L}\p{N}_])/gu
const _TALKER_VOICE_SHOW_LINE_RE = /^\s*SHOW\s*:\s*(.*)$/i
const _TALKER_VOICE_FENCE_OPEN_RE = /^\s*```[a-zA-Z0-9_-]*\s*$/
const _TALKER_VOICE_FENCE_CLOSE_RE = /^\s*```\s*$/
const _TALKER_VOICE_CLEAR_TOKENS = new Set(['', 'none', 'clear', 'off', '-', '(none)', 'null'])
const _TALKER_VOICE_QUOTE_PAIRS = [
  ['"', '"'],
  ["'", "'"],
  ['\u201c', '\u201d'],
  ['\u2018', '\u2019'],
]
const _TALKER_VOICE_SENTENCE_SPLIT_RE = /(?:\n+|(?<=[.!?\u2026])["'\u201d\u2019)\]]*(?:\s+|$))/g
const _TALKER_VOICE_ABBREV_RE = /(?:^|[\s(["'])(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|e\.g|i\.e|cf|al|fig|no)\.$/i
const _TALKER_VOICE_ENUM_RE = /^\d+\.$/
const _TALKER_VOICE_SENTENCE_CLOSERS = '"\'\u201d\u2019)]'
const _TALKER_HL_DIM = 'talker-voice-dim'
const _TALKER_HL_SOFT = 'talker-voice-dim-soft'
const _TALKER_DIM_ATTR = 'data-talker-voice-dim'
const _TALKER_DIM_MARK_ATTR = 'data-talker-voice-dim-mark'
const _TALKER_LIT_ATTR = 'data-talker-voice-lit'
const _TALKER_DIM_BLK = 'ul, ol, div, p, pre, blockquote, table, hr, h1, h2, h3, h4, h5, h6, section, details, summary'
const _TALKER_DIM_BLK_SET = new Set([
  'UL', 'OL', 'DIV', 'P', 'PRE', 'BLOCKQUOTE', 'TABLE', 'HR',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SECTION', 'DETAILS', 'SUMMARY',
])
const _TALKER_DIM_HOST_TAGS = new Set(['DIV', 'BLOCKQUOTE', 'SECTION', 'DETAILS', 'TD', 'TH', 'LI'])
const _TALKER_LIT_HOST_TAGS = new Set([
  'P', 'LI', 'UL', 'OL', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'BLOCKQUOTE', 'TR', 'TD', 'TH', 'PRE', 'HR', 'TABLE', 'SECTION', 'DETAILS', 'SUMMARY',
])
const _TALKER_WAIT_ATTR = 'data-talker-voice-wait'
const _TALKER_ACTIVE_CLASS = 'voice-active'
const _TALKER_VOICE_ALIGN_WINDOW = 12
const _TALKER_VOICE_MAX_ELLIPSIS_SPAN = 1500
const _TALKER_VOICE_HINT_MAX = 120
const _TALKER_VOICE_HINT_BEFORE = 'Nothing lit (no passage named yet)'
const _TALKER_VOICE_HINT_CLEARED = 'Nothing lit (cleared)'
const _TALKER_VOICE_HINT_AWAY = 'No visible passage'
const _TALKER_VOICE_REBIND_MS = 1000
const _TALKER_VOICE_SCROLL_PAD = 48
const _TALKER_VOICE_MANUAL_SCROLL_MS = 3000
const _TALKER_VOICE_BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BR', 'DD', 'DETAILS', 'DIALOG',
  'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV',
  'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TFOOT',
  'TH', 'THEAD', 'TR', 'UL',
])
const _TALKER_VOICE_SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'SVG'])
const _TALKER_SAMPLE_RATE = 16000
const _TALKER_BATCH_SEC = 0.1
const _TALKER_PREOPEN_MAX_BYTES = 320000 // ~10 s of 16 kHz mono 16-bit PCM while socket opens
const _TALKER_FINALIZE_MS = 6000
const _TALKER_POLL_MS = 2000
const _TALKER_WAIT_TIMEOUT_MS = 10 * 60 * 1000
const _TALKER_SPOKEN_MAX = 1200
const _TALKER_STATUS_SPEAK_MS = 4000
const _TALKER_STATUS_MAX = 100
const _TALKER_STATUS_RAW_MAX = 512
const _TALKER_STATUS_VERBS = new Set([
  'answering',
  'working',
  'thinking',
  'starting',
  'finishing',
  'checking',
  'reading',
  'searching',
  'writing',
  'running',
  'waiting',
  'reviewing',
  'planning',
  'editing',
  'updating',
  'retrying',
])
const _TALKER_STATUS_PRONOUNS = new Set([
  'this',
  'that',
  'it',
  'there',
  'nothing',
  'everything',
  'something',
  'anything',
  'someone',
  'anyone',
  'nobody',
  'everyone',
  'what',
  'which',
  'who',
])
const _TALKER_STATUS_PHASES = new Set(['reserved', 'queued', 'starting', 'executing', 'finishing'])
const _TALKER_STATUS_CMD_RE =
  /^(?:git|ssh|scp|rsync|sed|grep|rg|awk|cat|ls|cd|cp|mv|rm|mkdir|rmdir|chmod|chown|find|fd|python|python3|pytest|pip|uv|node|npm|npx|pnpm|yarn|bash|sh|zsh|curl|wget|jq|tar|docker|sudo|echo|xargs)(?=$|[\s;:|&<>])/i
const _TALKER_STATUS_ACTIVITY_RE =
  /^(?:executing\s+\S[^:]*:|searching\s+web\s*(?:\([^)]+\)\s+)?for(?:\s|$)|reading\s+web\s+page(?:\s|:|$)|(?:reading|creating|deleting)\s+file(?:\s|:|$)|checking\s+(?:\(?existence\s+of\)?\s+)?path(?:\s|:|$)|delete\s+skipped(?:\s|:|$)|terminating\s+command(?:\s|:|$)|offered\s+to(?:\s|$)|[\p{L}_][\p{L}\p{N}_.-]*\()/iu
const _TALKER_TICK_MS = 15000
const _TALKER_KEYS_SAVED_MSG = 'Keys saved. Tap Talk to start.'
const _TALKER_KEYS_SAVED_NEW_MSG = 'Keys saved. Tap New to start a new chat.'
const _TALKER_VOICE_KEY_SAVED_MSG = 'Key saved. Tap Play to start.'
const _TALKER_VOICE_KEYS_SAVED_MSG = 'Keys saved. Tap Play to start.'
const _TALKER_VOICE_BUSY_MSG = 'Cannot read while voice chat is active.'
const _TALKER_VOICE_DRAFT_MSG = 'Cannot read while an unsent recording is kept.'
const _TALKER_VOICE_UNAVAILABLE_MSG = 'Voice reading is unavailable on a read-only or shared page.'
const _TALKER_VOICE_PLAY_BLOCKED_MSG =
  'Playback blocked. Play reads the selected item. With no readable selection, Play retries the last audio.'
const _TALKER_INCOMPLETE_MSG = 'Not sent: the recording did not finish. Try again.'
const _TALKER_UNAVAILABLE_MSG = 'Voice chat is unavailable on a read-only or shared page.'
const _TALKER_PARENT_CHANGED_MSG = 'This item changed. Close the panel and open it on the item again.'
const _TALKER_DRAFT_PARENT_CHANGED_MSG = 'This item changed. Send as new, or discard.'
const _TALKER_NAME_FAILED_MSG = "This item could not be given a label. Select it again, or give it a unique label."
const _TALKER_DRAFT_NAME_FAILED_MSG = 'This item could not be given a label. Select it again, or send as new.'
const _TALKER_DRAFT_STOPPED_MSG = 'Recording stopped. Send what was heard, or discard it.'
const _TALKER_DRAFT_HIDDEN_MSG = 'Recording stopped when the page was left. Send what was heard, or discard it.'

const _TALKER_KEY_SPECS = [
  {
    field: 'soniox',
    storageKey: 'mindpage_soniox_api_key',
    label: 'Soniox',
    purpose: 'speech-to-text',
    url: 'https://console.soniox.com',
    host: 'console.soniox.com',
  },
  {
    field: 'xai',
    storageKey: 'mindpage_xai_api_key',
    label: 'xAI',
    purpose: 'speaking replies and status updates with Eve',
    url: 'https://console.x.ai',
    host: 'console.x.ai',
  },
  {
    field: 'gemini',
    storageKey: 'mindpage_gemini_api_key',
    label: 'Gemini',
    purpose: 'summarizing items to read aloud',
    url: 'https://aistudio.google.com/app/apikey',
    host: 'aistudio.google.com',
  },
]
const _TALKER_CHAT_KEY_FIELDS = ['soniox', 'xai']
const _TALKER_VOICE_DIRECT_KEY_FIELDS = ['xai']
const _TALKER_VOICE_SUMMARY_KEY_FIELDS = ['gemini', 'xai']

// 8 samples (1 ms) of 8 kHz mono 8-bit unsigned PCM silence used to unlock <audio> on a tap.
const _TALKER_SILENT_WAV =
  'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA=='

const _TALKER_SOUNDS_KEY = 'mindpage_talker_sounds'
const _TALKER_EARBUDS_KEY = 'mindpage_talker_earbuds'
const _TALKER_MEDIA_KEY = 'mindpage_talker_media'
const _TALKER_SOUNDS_DEFAULT = true
const _TALKER_EARBUDS_DEFAULT = false
const _TALKER_MEDIA_DEFAULT = false
const _TALKER_WAIT_TICK_MS = 4000
const _TALKER_WAIT_TICK_CLIP_MS = 50
const _TALKER_MEDIA_COMMANDS = ['play', 'pause', 'nexttrack', 'previoustrack', 'togglemicrophone']
const _TALKER_MEDIA_TITLE = 'Voice chat'
const _TALKER_SILENT_LOOP_MS = 1000
const _TALKER_POCKET_HOLD_MS = 750
const _TALKER_POCKET_SWIPE_PX = 120
const _TALKER_POCKET_HOLD_SLOP_PX = 10
const _TALKER_POCKET_LEAVE_LABEL = 'Hold or swipe up to leave'
const _TALKER_POCKET_HOLDING_LABEL = 'Keep holding...'
const _TALKER_POCKET_LEAVE_ARIA = 'Hold or swipe up to leave pocket mode'
const _TALKER_POCKET_WAKE_WARN = 'The screen may lock.'
const _TALKER_POCKET_SWALLOW_EVENTS = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'pointerover',
  'pointerout',
  'touchstart',
  'touchmove',
  'touchend',
  'touchcancel',
  'mousedown',
  'mousemove',
  'mouseup',
  'mouseover',
  'mouseout',
  'click',
  'dblclick',
  'auxclick',
  'wheel',
  'contextmenu',
  'selectstart',
  'dragstart',
]
const _TALKER_B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

// Distinct low-volume Web Audio tones (frequencies in Hz, durations/delays in seconds).
const _TALKER_TONES = {
  listen: [
    { freq: 520, delay: 0, dur: 0.07, gain: 0.1, type: 'sine' },
    { freq: 780, delay: 0.075, dur: 0.09, gain: 0.1, type: 'sine' },
  ],
  sent: [
    { freq: 660, delay: 0, dur: 0.065, gain: 0.094, type: 'triangle' },
    { freq: 880, delay: 0.07, dur: 0.07, gain: 0.094, type: 'triangle' },
    { freq: 1175, delay: 0.145, dur: 0.11, gain: 0.1, type: 'sine' },
  ],
  fail: [
    { freq: 300, delay: 0, dur: 0.11, gain: 0.113, type: 'triangle' },
    { freq: 210, delay: 0.13, dur: 0.16, gain: 0.113, type: 'triangle' },
  ],
  cancel: [{ freq: 440, endFreq: 330, delay: 0, dur: 0.12, gain: 0.081, type: 'sine' }],
  tick: [{ freq: 740, delay: 0, dur: 0.03, gain: 0.075, type: 'sine' }],
}

let _talker_cached_silent_loop = null
let _talker_cached_wait_tick_clip = null

const _TALKER_WORKLET_JS = [
  'class TalkerCaptureProcessor extends AudioWorkletProcessor {',
  '  process(inputs) {',
  '    const ch = inputs[0] && inputs[0][0]',
  '    if (ch && ch.length) {',
  '      const copy = new Float32Array(ch.length)',
  '      copy.set(ch)',
  '      this.port.postMessage(copy.buffer, [copy.buffer])',
  '    }',
  '    return true',
  '  }',
  '}',
  "registerProcessor('talker-capture', TalkerCaptureProcessor)",
].join('\n')

const _TALKER_PHASE_LABEL = {
  idle: 'Voice',
  listening: 'Listening',
  waiting: 'Waiting',
  reading: 'Reading',
}

const _TALKER_WORD_CHAR = /^[\p{L}\p{N}]$/u
const _TALKER_DIGIT_CHAR = /^\p{Nd}$/u
const _TALKER_KEEP_CHAR = /^[\p{L}\p{N} ,;:?!'"()\-+%=]$/u
const _TALKER_QUOTE_MAX = 2000
const _TALKER_QUOTE_RE = /^[\p{L}\p{N} ,;:?!'()\-+%=.]+$/u
const _TALKER_SPACE_RUN = /[\s\u0085\u2028\u2029]+/gu
const _TALKER_TRAIL_PUNCT = /[ .,;:?!'"()\-+%=]+$/g
const _TALKER_CANCEL_RE = /(?:^|[^\p{L}\p{N}])cancel message$/iu
const _TALKER_SEND_RE = /(?:^|[^\p{L}\p{N}])send message$/iu
const _TALKER_SPOKEN_SEND_RE = /(?:^|[^\p{L}\p{N}])(?:send|same) message$/iu
const _TALKER_META_TAG_RE = /^<[^<>]+>$/
const _TALKER_FIN_TAG = '<fin>'
const _TALKER_END_TAG = '<end>'
// Active bridge publisher opener matching FOOTER_NAME_PATTERN (lib/mindpage_inert_bridge.py)
// and _bridge_tail (external/mind.items/pusher.js); quantifier syntax avoids raw macro openers.
const _TALKER_BRIDGE_OPENER_RE =
  /^<{2}agent\('vault\/[a-z0-9_]+ · run [0-9a-f]{8}(?: · \$(?:0|[1-9][0-9]*)\.[0-9][0-9](?: \(sub\))?)? · (?:0|[1-9][0-9]*)s'\)>{2}$/
const _TALKER_ROLE_LINE_RE = /^ *<{2} *(?:system|user|_?agent|tool)(?: *\([^\n]*\))? *>{2}/i
const _TALKER_USER_PREFIX = '<' + '<user>' + '> '
const _TALKER_MIC_PATH =
  'M8 2.2a2.1 2.1 0 0 1 2.1 2.1v3.4a2.1 2.1 0 1 1-4.2 0V4.3A2.1 2.1 0 0 1 8 2.2zM4.4 7.7a3.6 3.6 0 0 0 7.2 0M8 11.3v2.5M6 13.8h4'
const _TALKER_MIC_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="' +
  _TALKER_MIC_PATH +
  '"/></svg>'
const _TALKER_CLOSE_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M4 4l8 8M12 4l-8 8"/></svg>'
const _TALKER_ROW_MIN_W = 652
const _TALKER_WORDS_MIN_W = 760
const _TALKER_ICONS = {
  mic: _TALKER_MIC_PATH,
  send: 'M14 2L7.2 8.8M14 2L9.6 14l-2.4-5.2L2 6.4z',
  cancel: 'M4 4l8 8M12 4l-8 8',
  play: 'M2.5 6.2v3.6H5L8.5 13V3L5 6.2zM11 5.6a3.4 3.4 0 0 1 0 4.8M12.9 3.7a6 6 0 0 1 0 8.6',
  discard: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5',
  pause: 'M5.5 3.5v9M10.5 3.5v9',
  resume: 'M5 3l8 5-8 5z',
  prev: 'M4 3.5v9M12.5 3.5L6.5 8l6 4.5z',
  next: 'M12 3.5v9M3.5 3.5L9.5 8l-6 4.5z',
  stop: 'M4.5 4.5h7v7h-7z',
  sounds: 'M4.5 11V7.5a3.5 3.5 0 0 1 7 0V11l1 1.5h-9zM6.8 14h2.4',
  earbuds: 'M3 10.5V8a5 5 0 0 1 10 0v2.5M3 9.5h2v3.5H3zM11 9.5h2v3.5h-2z',
  media: 'M6 12V4l7-1.5V10.5M6 12a1.8 1.8 0 1 1-3.6 0A1.8 1.8 0 0 1 6 12zM13 10.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0z',
  pocket: 'M4.8 1.8h6.4v12.4H4.8zM4.8 6.2l6.4-3M4.8 9.8l6.4-3M4.8 13.4l6.4-3',
  keys: 'M10.3 7.9a2.6 2.6 0 1 0-2.4-1.6L2.8 11.4v1.9h1.9v-1.3h1.3v-1.3h1.3l.9-.9',
  fold: 'M4 6l4 4 4-4',
  open: 'M4 10l4-4 4 4',
  dots: 'M2.2 8a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0M6.7 8a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0M11.2 8a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0',
}
const _TALKER_ACTION_ICON = {
  talk: 'mic',
  send: 'send',
  send_draft: 'send',
  play: 'play',
  discard_draft: 'discard',
  cancel: 'cancel',
  read_prev: 'prev',
  read_next: 'next',
  read_stop: 'stop',
}
const _talker_svg = path =>
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="' +
  path +
  '"/></svg>'

// Fallback glass constants matching key_buttons's KEY_BUTTONS_LOOK.backdrop when no toolbar hosts the pill.
const _TALKER_GLASS_DEFAULT = {
  fill: 'rgba(17, 17, 17, 0.65)',
  blur: '4px',
  border: 'rgba(255, 255, 255, 0.09)',
  shadow: 'rgba(0, 0, 0, 1)',
  shadow_blur: 12,
}
const _TALKER_CSS_COLOR_RE =
  /^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?(?:\s*,\s*\d*(?:\.\d+)?)?\s*\))$/i
const _TALKER_CSS_PX_RE = /^\d+(?:\.\d+)?px$/

function _talker_sanitize_glass(raw) {
  const d = _TALKER_GLASS_DEFAULT
  if (!raw || typeof raw != 'object') return { ...d }
  const pickColor = (v, fb) => (typeof v == 'string' && _TALKER_CSS_COLOR_RE.test(v.trim()) ? v.trim() : fb)
  const blur = typeof raw.blur == 'string' && _TALKER_CSS_PX_RE.test(raw.blur.trim()) ? raw.blur.trim() : d.blur
  const sb = Number(raw.shadow_blur)
  return {
    fill: pickColor(raw.fill, d.fill),
    blur,
    border: pickColor(raw.border, d.border),
    shadow: pickColor(raw.shadow, d.shadow),
    shadow_blur: Number.isFinite(sb) && sb >= 0 && sb <= 64 ? sb : d.shadow_blur,
  }
}

const _TALKER_LAYER_DEFAULT = 87

function _talker_sanitize_layer(raw) {
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n) : _TALKER_LAYER_DEFAULT
}

function _talker_css(glass = _TALKER_GLASS_DEFAULT, barHeight = 44, sheetLayer = _TALKER_LAYER_DEFAULT) {
  const g = _talker_sanitize_glass(glass)
  const bh = Number.isFinite(barHeight) && barHeight >= 0 && barHeight <= 400 ? Math.round(barHeight) : 44
  const sl = _talker_sanitize_layer(sheetLayer)
  const pad = Math.max(24, Math.ceil(g.shadow_blur * 3))
  return `
.talker-panel {
  position: fixed;
  left: 50%;
  -webkit-transform: translateX(-50%);
  transform: translateX(-50%);
  bottom: calc(56px + env(safe-area-inset-bottom, 0px));
  width: calc(100% - 24px);
  max-width: 460px;
  max-height: calc(100vh - 68px - env(safe-area-inset-bottom, 0px) - env(safe-area-inset-top, 0px));
  max-height: calc(100dvh - 68px - env(safe-area-inset-bottom, 0px) - env(safe-area-inset-top, 0px));
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  box-sizing: border-box;
  z-index: 88;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid ${g.border};
  background: ${g.fill};
  -webkit-backdrop-filter: blur(${g.blur});
  backdrop-filter: blur(${g.blur});
  color: #f2f2f5;
  font: 14px/1.4 -apple-system, BlinkMacSystemFont, sans-serif;
  box-shadow: 0 0 ${g.shadow_blur}px ${g.shadow};
}
@media (pointer: coarse) {
  .talker-panel {
    bottom: calc(88px + env(safe-area-inset-bottom, 0px));
    max-height: calc(100vh - 100px - env(safe-area-inset-bottom, 0px) - env(safe-area-inset-top, 0px));
    max-height: calc(100dvh - 100px - env(safe-area-inset-bottom, 0px) - env(safe-area-inset-top, 0px));
  }
}
.talker-panel.docked {
  left: 0;
  right: 0;
  -webkit-transform: none;
  transform: none;
  bottom: ${bh}px;
  width: 100%;
  max-width: none;
  max-height: calc(100vh - ${bh}px - env(safe-area-inset-top, 0px));
  max-height: calc(100dvh - ${bh}px - env(safe-area-inset-top, 0px));
  z-index: ${sl + 1};
  padding-top: 13px;
  border-radius: 0;
  border: 0;
  background: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: none;
  -webkit-clip-path: none;
  clip-path: none;
}
.talker-sheet {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  width: 100%;
  box-sizing: border-box;
  z-index: ${sl};
  border: 0;
  border-top: 1px solid ${g.border};
  background: ${g.fill};
  -webkit-backdrop-filter: blur(${g.blur});
  backdrop-filter: blur(${g.blur});
  box-shadow: 0 0 ${g.shadow_blur}px ${g.shadow};
  -webkit-clip-path: inset(-${pad}px 0 var(--key-buttons-sheet-trim, ${bh}px) 0);
  clip-path: inset(-${pad}px 0 var(--key-buttons-sheet-trim, ${bh}px) 0);
  pointer-events: none;
}
.talker-panel[hidden] { display: none; }
.talker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 6px 0;
}
.talker-phase { font-weight: 600; font-size: 13px; letter-spacing: 0.02em; flex-shrink: 0; }
.talker-target {
  font-size: 12px;
  opacity: 0.68;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  margin-left: auto;
}
.talker-target.tappable { cursor: pointer; }
.talker-close {
  -webkit-appearance: none;
  appearance: none;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  min-width: 28px;
  min-height: 28px;
  padding: 0;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: rgba(242, 242, 245, 0.78);
  cursor: pointer;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.talker-close > svg { display: block; width: 14px; height: 14px; pointer-events: none; }
.talker-transcript {
  max-height: 120px;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  margin: 4px 0 8px 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.07);
  white-space: pre-wrap;
  word-break: break-word;
}
.talker-transcript[hidden] { display: none; }
.talker-interim { opacity: 0.6; }
.talker-status {
  margin: 2px 0 8px 0;
  font-size: 13px;
  opacity: 0.84;
  word-break: break-word;
}
.talker-status.talker-hint {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@media (max-width: 600px) {
  .talker-status.talker-hint {
    white-space: normal;
    line-height: 1.4;
    min-height: 2.8em;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
}
.talker-status[hidden] { display: none; }
.talker-actions {
  display: grid;
  align-items: stretch;
  gap: 8px;
}
.talker-actions.tight { gap: 5px; }
.talker-actions.tight > button { padding-left: 2px; padding-right: 2px; font-size: 13px; }
.talker-btn {
  box-sizing: border-box;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  -webkit-appearance: none;
  appearance: none;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  min-height: 36px;
  padding: 6px 6px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.12);
  color: #f2f2f5;
  cursor: pointer;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.talker-face { display: contents; }
.talker-ic { display: none; }
.talker-close .talker-face > svg { display: block; width: 14px; height: 14px; pointer-events: none; }
.talker-quote { display: none; }
.talker-review-note { display: block; margin-bottom: 4px; font-size: 12.5px; opacity: 0.84; }
.talker-review-note.warn { color: #ffcf7a; opacity: 1; }
.talker-btn.primary, .talker-btn.send {
  background: #2b7de9;
  border-color: #2b7de9;
  color: #fff;
}
.talker-btn.send.muted {
  background: rgba(43, 125, 233, 0.28);
  border-color: rgba(92, 162, 255, 0.48);
  color: rgba(242, 242, 245, 0.82);
}
.talker-btn.on {
  background: rgba(43, 125, 233, 0.35);
  border-color: #5ca2ff;
  color: #fff;
}
.talker-btn.secondary {
  font-size: 12px;
  opacity: 0.78;
  margin-left: auto;
}
.talker-btn:disabled { opacity: 0.45; cursor: default; }
.talker-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding-top: 8px;
}
.talker-options-end {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: inherit;
  margin-left: auto;
}
.talker-switch {
  -webkit-appearance: none;
  appearance: none;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  min-height: 28px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: rgba(242, 242, 245, 0.78);
  cursor: pointer;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.talker-switch.on {
  background: rgba(43, 125, 233, 0.35);
  border-color: #5ca2ff;
  color: #fff;
}
.talker-switch[hidden] { display: none; }
.talker-launcher {
  position: fixed;
  right: calc(14px + env(safe-area-inset-right, 0px));
  bottom: calc(52px + env(safe-area-inset-bottom, 0px));
  z-index: 88;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin: 0;
  padding: 0;
  -webkit-appearance: none;
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 50%;
  background: rgba(24, 24, 28, 0.88);
  color: rgba(242, 242, 245, 0.85);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
  cursor: pointer;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
@media (pointer: coarse) {
  .talker-close {
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
  }
  .talker-close > svg, .talker-close .talker-face > svg { width: 16px; height: 16px; }
  .talker-btn {
    font-size: 15px;
    min-height: 72px;
    padding: 12px 6px;
  }
  .talker-actions.tight > button {
    font-size: 13px;
    padding: 12px 2px;
  }
  .talker-switch {
    font-size: 13px;
    min-height: 44px;
    padding: 8px 12px;
  }
  .talker-launcher {
    right: calc(10px + env(safe-area-inset-right, 0px));
    bottom: calc(88px + env(safe-area-inset-bottom, 0px));
    width: 36px;
    height: 36px;
  }
}
.talker-launcher[hidden] { display: none; }
.talker-launcher:focus { outline: none; }
.talker-launcher:focus-visible { outline: 1px solid #5ca2ff; }
.talker-launcher > svg { display: block; width: 16px; height: 16px; }
/* Pocket cover sits above every app layer (panel 88, sparkle 90, modal 100, webcam 1001, stop-note 1002). */
.talker-pocket-cover {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 1100;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding:
    calc(24px + env(safe-area-inset-top, 0px))
    calc(24px + env(safe-area-inset-right, 0px))
    calc(148px + env(safe-area-inset-bottom, 0px))
    calc(24px + env(safe-area-inset-left, 0px));
  background: rgba(0, 0, 0, 0.85);
  color: rgba(242, 242, 245, 0.88);
  font: 14px/1.4 -apple-system, BlinkMacSystemFont, sans-serif;
  touch-action: none;
  overscroll-behavior: none;
  pointer-events: auto;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}
@supports ((backdrop-filter: blur(12px)) or (-webkit-backdrop-filter: blur(12px))) {
  .talker-pocket-cover {
    background: rgba(0, 0, 0, 0.6);
    -webkit-backdrop-filter: blur(12px);
    backdrop-filter: blur(12px);
  }
}
.talker-pocket-cover[hidden] { display: none; }
.talker-pocket-info {
  text-align: center;
  max-width: 100%;
  pointer-events: none;
}
.talker-pocket-phase {
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: rgba(242, 242, 245, 0.9);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
}
.talker-pocket-status {
  margin-top: 8px;
  font-size: 12px;
  color: rgba(242, 242, 245, 0.78);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
  word-break: break-word;
}
.talker-pocket-status[hidden] { display: none; }
.talker-pocket-wake {
  margin-top: 10px;
  font-size: 11px;
  color: rgba(242, 242, 245, 0.68);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
}
.talker-pocket-wake[hidden] { display: none; }
/* Kept above safe area and above the bottom navigation glass strip (up to 88 px on phones). */
.talker-pocket-leave {
  position: absolute;
  left: 50%;
  -webkit-transform: translateX(-50%);
  transform: translateX(-50%);
  bottom: calc(96px + env(safe-area-inset-bottom, 0px));
  max-width: calc(100% - 32px);
  box-sizing: border-box;
  -webkit-appearance: none;
  appearance: none;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  min-height: 36px;
  padding: 8px 16px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.34);
  background: rgba(24, 24, 28, 0.55);
  color: rgba(242, 242, 245, 0.88);
  white-space: nowrap;
  cursor: pointer;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}
.talker-pocket-leave.holding {
  border-color: rgba(255, 255, 255, 0.6);
  background: rgba(255, 255, 255, 0.2);
  color: #fff;
}
@media (pointer: coarse) {
  .talker-pocket-leave {
    min-height: 44px;
    min-width: 140px;
    padding: 10px 18px;
    font-size: 14px;
  }
}
.talker-panel.docked.wide {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto 32px;
  grid-template-rows: auto 23px 23px;
  column-gap: 12px;
  row-gap: 0;
  align-items: center;
  padding: 0 12px;
  overflow: hidden;
}
.talker-panel.docked.wide.review-open { overflow-y: auto; }
.talker-panel.docked.wide:not(.review-open) .talker-transcript { display: none; }
.talker-panel.docked.wide.review-open .talker-transcript {
  grid-column: 1 / -1;
  grid-row: 1;
  margin: 8px 0 6px 0;
  max-height: 120px;
  overflow-y: auto;
}
.talker-panel.docked.wide .talker-actions {
  grid-column: 1;
  grid-row: 2 / 4;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 46px;
}
.talker-panel.docked.wide .talker-head {
  grid-column: 2;
  grid-row: 2;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
  min-width: 0;
  height: 23px;
  margin: 0;
}
.talker-panel.docked.wide.one-line .talker-head { grid-row: 2 / 4; height: 46px; }
.talker-panel.docked.wide .talker-phase {
  order: 0;
  font-size: 13px;
  font-weight: 600;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 55%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.talker-panel.docked.wide .talker-phase[hidden] { display: none; }
.talker-panel.docked.wide .talker-phase.warn { color: #ffcf7a; }
.talker-panel.docked.wide .talker-quote {
  display: inline;
  order: 1;
  font-size: 12px;
  opacity: 0.78;
  flex: none;
}
.talker-panel.docked.wide .talker-quote[hidden] { display: none; }
.talker-panel.docked.wide .talker-target {
  order: 2;
  margin-left: auto;
  flex: 0 1 auto;
  min-width: 0;
  font-size: 12px;
  opacity: 0.78;
  line-height: 23px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.talker-panel.docked.wide .talker-target.tappable {
  text-decoration: underline;
  text-decoration-color: rgba(255, 255, 255, 0.38);
  text-underline-offset: 2px;
}
.talker-panel.docked.wide.one-line .talker-target { font-size: 13px; opacity: 0.85; line-height: 46px; }
.talker-panel.docked.wide .talker-status {
  grid-column: 2;
  grid-row: 3;
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: 23px;
  margin: 0;
  font-size: 12.5px;
  line-height: 1.2;
  opacity: 0.92;
  white-space: nowrap;
  overflow: hidden;
  word-break: normal;
}
.talker-panel.docked.wide .talker-status[hidden] { display: none; }
.talker-panel.docked.wide .talker-status.tappable { cursor: pointer; }
.talker-panel.docked.wide .talker-status.detail { opacity: 0.84; }
.talker-panel.docked.wide .talker-status.warn { color: #ffcf7a; opacity: 1; }
.talker-panel.docked.wide .talker-chev {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 11px;
  height: 11px;
  opacity: 0.72;
}
.talker-panel.docked.wide .talker-chev > svg { display: block; width: 11px; height: 11px; pointer-events: none; }
.talker-panel.docked.wide.review-open .talker-chev > svg { -webkit-transform: rotate(180deg); transform: rotate(180deg); }
.talker-panel.docked.wide .talker-l2-quote { flex: none; font-size: 12px; opacity: 0.88; }
.talker-panel.docked.wide .talker-l2-quote[hidden] { display: none; }
.talker-panel.docked.wide .talker-l2-body {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  white-space: nowrap;
}
.talker-panel.docked.wide .talker-l2-body.fade-left {
  justify-content: flex-end;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 24px);
  mask-image: linear-gradient(90deg, transparent, #000 24px);
}
.talker-panel.docked.wide .talker-l2-body.fade-right {
  -webkit-mask-image: linear-gradient(270deg, transparent, #000 24px);
  mask-image: linear-gradient(270deg, transparent, #000 24px);
}
.talker-panel.docked.wide .talker-l2-run, .talker-panel.docked.wide .talker-l2-text { flex: none; white-space: nowrap; }
.talker-panel.docked.wide .talker-l2-interim { opacity: 0.58; }
.talker-panel.docked.wide .talker-options {
  grid-column: 3;
  grid-row: 2 / 4;
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
  height: 46px;
  margin: 0;
  padding: 0;
}
.talker-panel.docked.wide .talker-options-end { display: contents; }
.talker-panel.docked.wide .talker-keys { order: -1; }
.talker-panel.docked.wide .talker-switch[data-talker-switch="pocket"] { order: 1; }
.talker-panel.docked.wide .talker-close {
  position: absolute;
  right: 12px;
  bottom: 0;
  width: 32px;
  min-width: 32px;
  height: 46px;
  min-height: 46px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}
.talker-panel.docked.wide .talker-btn, .talker-panel.docked.wide .talker-switch {
  height: 46px;
  min-height: 46px;
  width: auto;
  min-width: 0;
  padding: 0;
  margin: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  overflow: visible;
  font-size: 12.5px;
}
.talker-panel.docked.wide .talker-face {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  min-width: 32px;
  padding: 0;
  border-radius: 16px;
  border: 0;
  box-sizing: border-box;
  font: 600 12.5px/1 -apple-system, BlinkMacSystemFont, sans-serif;
  color: #f2f2f5;
  background: rgba(255, 255, 255, 0.14);
  pointer-events: none;
}
.talker-panel.docked.wide .talker-ic {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  pointer-events: none;
}
.talker-panel.docked.wide .talker-ic > svg, .talker-panel.docked.wide .talker-close .talker-face > svg {
  display: block;
  width: 16px;
  height: 16px;
  flex: none;
  pointer-events: none;
}
.talker-panel.docked.wide .talker-btn.main .talker-face { min-width: 96px; padding: 0 12px; }
.talker-panel.docked.wide .talker-btn.worded .talker-face { width: auto; padding: 0 12px; }
.talker-panel.docked.wide .talker-btn.icon-only .talker-face { width: 32px; padding: 0; }
.talker-panel.docked.wide .talker-btn.icon-only .talker-lbl { display: none; }
.talker-panel.docked.wide .talker-btn.primary .talker-face, .talker-panel.docked.wide .talker-btn.send .talker-face {
  background: #2b7de9;
  color: #fff;
}
.talker-panel.docked.wide .talker-btn.send.muted .talker-face {
  background: rgba(43, 125, 233, 0.28);
  box-shadow: inset 0 0 0 1px rgba(92, 162, 255, 0.48);
  color: rgba(242, 242, 245, 0.82);
}
.talker-panel.docked.wide .talker-btn.gap-before { margin-left: 10px; }
.talker-panel.docked.wide.waiting {
  grid-template-columns: minmax(200px, 1fr) auto auto 32px;
}
.talker-panel.docked.wide.waiting .talker-head,
.talker-panel.docked.wide.waiting .talker-status {
  grid-column: 1;
}
.talker-panel.docked.wide.waiting .talker-actions {
  grid-column: 2;
}
.talker-panel.docked.wide.waiting .talker-phase {
  flex-shrink: 0;
}
.talker-panel.docked.wide.waiting .talker-target {
  max-width: calc(100% - 200px);
}
.talker-panel.docked.wide .talker-switch .talker-face {
  width: 32px;
  background: rgba(255, 255, 255, 0.11);
  color: rgba(242, 242, 245, 0.86);
  font-weight: 500;
}
.talker-panel.docked.wide .talker-switch .talker-lbl { display: none; }
.talker-panel.docked.wide .talker-switch.on .talker-face {
  background: rgba(43, 125, 233, 0.42);
  box-shadow: inset 0 0 0 1px #5ca2ff;
  color: #fff;
}
.talker-panel.docked.wide .talker-keys .talker-face {
  width: 32px;
  background: rgba(255, 255, 255, 0.12);
  color: rgba(242, 242, 245, 0.88);
}
.talker-panel.docked.wide.wide-words .talker-switch[data-talker-switch="media"] .talker-face,
.talker-panel.docked.wide.wide-words .talker-switch[data-talker-switch="pocket"] .talker-face {
  width: auto;
  padding: 0 12px;
}
.talker-panel.docked.wide.wide-words .talker-switch[data-talker-switch="media"] .talker-ic,
.talker-panel.docked.wide.wide-words .talker-switch[data-talker-switch="pocket"] .talker-ic { display: none; }
.talker-panel.docked.wide.wide-words .talker-switch[data-talker-switch="media"] .talker-lbl,
.talker-panel.docked.wide.wide-words .talker-switch[data-talker-switch="pocket"] .talker-lbl { display: inline; }
.talker-panel.docked.wide .talker-close .talker-face {
  width: 32px;
  background: rgba(255, 255, 255, 0.09);
  color: rgba(242, 242, 245, 0.84);
}

::highlight(${_TALKER_HL_DIM}) { color: rgba(221, 221, 221, 0.25); text-decoration-color: rgba(221, 221, 221, 0.25); }
a::highlight(${_TALKER_HL_DIM}), a ::highlight(${_TALKER_HL_DIM}) { color: rgba(119, 153, 238, 0.25); text-decoration-color: rgba(119, 153, 238, 0.25); }
:is(code.tag-link, code.command-link)::highlight(${_TALKER_HL_DIM}), :is(code.tag-link, code.command-link) ::highlight(${_TALKER_HL_DIM}) { color: rgba(153, 187, 255, 0.25); text-decoration-color: rgba(153, 187, 255, 0.25); }
[${_TALKER_DIM_ATTR}="hard"] li::marker { color: rgba(221, 221, 221, 0.25); }
::highlight(${_TALKER_HL_SOFT}) { color: rgba(221, 221, 221, 0.50); text-decoration-color: rgba(221, 221, 221, 0.50); }
a::highlight(${_TALKER_HL_SOFT}), a ::highlight(${_TALKER_HL_SOFT}) { color: rgba(119, 153, 238, 0.50); text-decoration-color: rgba(119, 153, 238, 0.50); }
:is(code.tag-link, code.command-link)::highlight(${_TALKER_HL_SOFT}), :is(code.tag-link, code.command-link) ::highlight(${_TALKER_HL_SOFT}) { color: rgba(153, 187, 255, 0.50); text-decoration-color: rgba(153, 187, 255, 0.50); }
[${_TALKER_DIM_ATTR}="soft"] li::marker { color: rgba(221, 221, 221, 0.50); }
[${_TALKER_DIM_ATTR}] :is(mark, span.highlight)::highlight(${_TALKER_HL_DIM}), [${_TALKER_DIM_ATTR}] :is(mark, span.highlight) ::highlight(${_TALKER_HL_DIM}), [${_TALKER_DIM_ATTR}] :is(mark, span.highlight)::highlight(${_TALKER_HL_SOFT}), [${_TALKER_DIM_ATTR}] :is(mark, span.highlight) ::highlight(${_TALKER_HL_SOFT}) { color: currentColor; text-decoration-color: currentColor; }
[${_TALKER_DIM_ATTR}="hard"] :is(mark, span.highlight)[${_TALKER_DIM_MARK_ATTR}] { opacity: 0.25; }
[${_TALKER_DIM_ATTR}="soft"] :is(mark, span.highlight)[${_TALKER_DIM_MARK_ATTR}] { opacity: 0.50; }
.content [${_TALKER_DIM_ATTR}="hard"] :is(span.list-item, div, blockquote, section, details, td, th, li):not([${_TALKER_LIT_ATTR}]):has(> :is(${_TALKER_DIM_BLK})) { color: rgba(221, 221, 221, 0.25); }
.content [${_TALKER_DIM_ATTR}="soft"] :is(span.list-item, div, blockquote, section, details, td, th, li):not([${_TALKER_LIT_ATTR}]):has(> :is(${_TALKER_DIM_BLK})) { color: rgba(221, 221, 221, 0.50); }
:where([${_TALKER_DIM_ATTR}] [${_TALKER_LIT_ATTR}]) { color: rgb(221, 221, 221); }
[${_TALKER_DIM_ATTR}] { text-emphasis-color: transparent; box-shadow: 0 0 0 0 transparent; }
@keyframes talker-voice-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.42; } }
[${_TALKER_WAIT_ATTR}] { animation: talker-voice-pulse 1.6s ease-in-out 150ms infinite; }
@media (prefers-reduced-motion: reduce) { [${_TALKER_WAIT_ATTR}] { animation: none; opacity: 0.65; } }
`
}

const _TALKER_CSS = _talker_css()

// ---- pure text helpers

const _talker_ascii_lower = s => s.replace(/[A-Z]/g, c => c.toLowerCase())

// Narrow untrusted transcript text strictly to safe single-line plain text (never escape).
// Full-stop and slash neighborhoods are checked BEFORE dropping disallowed characters so a
// removed character (e.g. `#` or a zero-width space) cannot join punctuation to adjacent words.
// Full stops stay only before a space, at the end, or between two decimal digits so bare host
// forms like `www.example.org` and file extensions like `.png` cannot survive. Slashes strictly
// between two letters or digits become a single ASCII space (`and/or` -> `and or`, `24/7` ->
// `24 7`) so saved text stays literal regardless of any device's shortcut-host configuration;
// all other slashes are dropped.
function _talker_sanitize(raw) {
  if (typeof raw != 'string' || !raw) return ''
  const collapsed = raw.normalize('NFC').replace(_TALKER_SPACE_RUN, ' ')
  const chars = Array.from(collapsed)
  let out = ''
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (_TALKER_KEEP_CHAR.test(ch)) {
      out += ch
    } else if (
      ch === '.' &&
      (i + 1 === chars.length ||
        chars[i + 1] === ' ' ||
        (i > 0 && _TALKER_DIGIT_CHAR.test(chars[i - 1]) && _TALKER_DIGIT_CHAR.test(chars[i + 1])))
    ) {
      out += ch
    } else if (
      ch === '/' &&
      i > 0 &&
      i + 1 < chars.length &&
      _TALKER_WORD_CHAR.test(chars[i - 1]) &&
      _TALKER_WORD_CHAR.test(chars[i + 1])
    ) {
      out += ' '
    }
  }
  return out.replace(/ +/g, ' ').trim()
}

function _talker_is_cancel(clean) {
  if (typeof clean != 'string' || !clean) return false
  const tail = clean.replace(_TALKER_TRAIL_PUNCT, '')
  return _TALKER_CANCEL_RE.test(tail)
}

function _talker_is_spoken_send(clean) {
  if (typeof clean != 'string' || !clean) return false
  const tail = clean.replace(_TALKER_TRAIL_PUNCT, '')
  return _TALKER_SPOKEN_SEND_RE.test(tail)
}

function _talker_strip_send(clean, { spoken = false } = {}) {
  if (typeof clean != 'string' || !clean) return ''
  const re = spoken ? _TALKER_SPOKEN_SEND_RE : _TALKER_SEND_RE
  const tail = clean.replace(_TALKER_TRAIL_PUNCT, '')
  if (!re.test(tail)) return clean
  const cut = tail
    .replace(spoken ? /(?:send|same) message$/iu : /send message$/iu, '')
    .replace(/[ ,;:\-]+$/g, '')
    .trim()
  return cut.replace(_TALKER_TRAIL_PUNCT, '') ? cut : ''
}

function _talker_prepare_clean(text) {
  if (!text) return { ok: false, reason: 'empty', text: '' }
  if (_talker_is_cancel(text)) return { ok: false, reason: 'cancelled', text: '' }
  const trimmed = _talker_strip_send(text)
  if (!trimmed) return { ok: false, reason: 'empty', text: '' }
  return { ok: true, reason: null, text: trimmed }
}

function _talker_prepare_transcript(raw) {
  return _talker_prepare_clean(_talker_sanitize(raw))
}

function _talker_prepare_spoken_segments(segments) {
  if (!Array.isArray(segments) || !segments.length) return { ok: false, reason: 'empty', text: '' }
  const parts = []
  const lastIdx = segments.length - 1
  for (let i = 0; i < lastIdx; i++) {
    if (segments[i]) parts.push(segments[i])
  }
  const tail = _talker_strip_send(segments[lastIdx], { spoken: true })
  if (tail) parts.push(tail)
  const text = _talker_sanitize(parts.join(' '))
  if (!text || !text.replace(_TALKER_TRAIL_PUNCT, '')) return { ok: false, reason: 'empty', text: '' }
  return { ok: true, reason: null, text }
}

function _talker_prepare_input_text(raw) {
  if (typeof raw != 'string') return ''
  return _talker_sanitize(raw.replace(/^\s*\[voice\]\s*/i, ''))
}

function _talker_is_valid_quote(quote) {
  if (typeof quote != 'string' || quote.length < 1 || quote.length > _TALKER_QUOTE_MAX) return false
  if (!_TALKER_QUOTE_RE.test(quote) || quote.trim() !== quote) return false
  const chars = Array.from(quote)
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] !== '.') continue
    const ok =
      i + 1 === chars.length ||
      chars[i + 1] === ' ' ||
      (i > 0 && _TALKER_DIGIT_CHAR.test(chars[i - 1]) && _TALKER_DIGIT_CHAR.test(chars[i + 1]))
    if (!ok) return false
  }
  return true
}

function _talker_compose_payload(cleanText, quote = '') {
  if (_talker_is_valid_quote(quote)) return _TALKER_PREFIX + '"' + quote + '" ' + cleanText
  return _TALKER_PREFIX + cleanText
}

// Reply text above the first line containing only `---`, with light Markdown removed and capped
// at `maxLen` UTF-16 code units (avoiding a trailing lone high surrogate).
function _talker_spoken_text(raw, maxLen = _TALKER_SPOKEN_MAX) {
  if (typeof raw != 'string' || !raw || maxLen <= 0) return ''
  const lines = raw.replace(/\r\n?/g, '\n').split('\n')
  const cutIdx = lines.findIndex(line => line.trim() === '---')
  let text = (cutIdx >= 0 ? lines.slice(0, cutIdx) : lines).join('\n')
  const escaped = []
  let mark = '\uE000'
  while (text.includes(mark)) mark += '\uE001'
  text = text
    .replace(/^ {0,3}(?:`{3,}|~{3,})[^\n]*(?:\n|$)/gm, '')
    .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, (_, ch) => `${mark}${escaped.push(ch) - 1}${mark}`)
    .replace(/!\[([^\]]*)\]\([^)\n]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)\n]*\)/g, '$1')
    .replace(/\[\[([^\]|\n]+)\|([^\]\n]+)\]\]/g, '$2')
    .replace(/\[\[([^\]\n]+)\]\]/g, '$1')
    .replace(/`+([^`\n]+)`+/g, '$1')
    .replace(/^ {0,3}#{1,6}[ \t]+/gm, '')
    .replace(/^ {0,3}>[ \t]?/gm, '')
    .replace(/^ {0,3}[-*+][ \t]+/gm, '')
    .replace(/^ {0,3}\[[ xX]\][ \t]+/gm, '')
    .replace(/\*\*([^\s*](?:[^*]*[^\s*])?)\*\*/g, '$1')
    .replace(/__([^\s_](?:[^_]*[^\s_])?)__/g, '$1')
    .replace(/~~([^\s~](?:[^~]*[^\s~])?)~~/g, '$1')
    .replace(/\*([^\s*](?:[^*]*[^\s*])?)\*/g, '$1')
    .replace(/(^|[^\p{L}\p{N}_])_([^\s_](?:[^_]*[^\s_])?)_(?=[^\p{L}\p{N}_]|$)/gu, '$1$2')
    .replace(/<\/?[a-zA-Z][^>\n]*>/g, '')
  if (escaped.length) {
    const restore = new RegExp(mark + '(\\d+)' + mark, 'g')
    text = text.replace(restore, (_, idx) => escaped[Number(idx)])
  }
  text = text
    .split('\n')
    .map(line => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (text.length <= maxLen) return text
  let end = maxLen
  const code = text.charCodeAt(end - 1)
  if (code >= 0xd800 && code <= 0xdbff) end--
  let out = text.slice(0, end)
  if (end < text.length && !/\s/.test(text[end])) {
    const lastSpace = Math.max(out.lastIndexOf(' '), out.lastIndexOf('\n'))
    if (lastSpace >= Math.floor(maxLen * 0.8)) out = out.slice(0, lastSpace)
  }
  return out.trimEnd()
}

const _TALKER_SPOKEN_WORDS = new Map([['todo', 'to-do'], ['todos', 'to-dos']])
const _TALKER_SPOKEN_WORDS_RE = new RegExp(
  '(?<![\\p{L}\\p{N}_])(?:' +
    [..._TALKER_SPOKEN_WORDS.keys()].sort((a, b) => b.length - a.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
    ')(?![\\p{L}\\p{N}_])',
  'giu'
)

// Replace whole-word entries in `_TALKER_SPOKEN_WORDS` for TTS only, moving cue offsets into the sent text.
function _talker_spoken_words(raw, cues = null) {
  if (typeof raw != 'string' || !raw) return { text: '', cues }
  const shifts = []
  const text = raw.replace(_TALKER_SPOKEN_WORDS_RE, (m, off) => {
    const rep = _TALKER_SPOKEN_WORDS.get(m.toLowerCase())
    if (rep == null) return m
    shifts.push([off, off + m.length, rep.length - m.length])
    return rep
  })
  if (!shifts.length) return { text: raw, cues }
  if (!Array.isArray(cues) || !cues.length) return { text, cues }
  const moved = cues.map(c => {
    if (!Number.isInteger(c?.charIndex)) return c
    const idx = Math.max(0, c.charIndex)
    let delta = 0
    for (const [s, e, d] of shifts) {
      if (e <= idx) delta += d
      else { if (s < idx) delta += s - idx; break }
    }
    return { ...c, charIndex: idx + delta }
  })
  return { text, cues: moved }
}

function _talker_contains_key(text, secrets) {
  if (typeof text != 'string' || !text) return false
  for (const secret of secrets ?? []) {
    if (typeof secret == 'string' && secret.length > 0 && text.includes(secret)) return true
  }
  return false
}

function _talker_soniox_error(code, type) {
  const normCode = Number.isInteger(code) ? code : null
  const normType = typeof type == 'string' ? _talker_ascii_lower(type.trim()) : ''
  if (normCode === 401 || normType === 'unauthenticated') return 'The Soniox key was refused: check it with Keys'
  if (normCode === 402 || normType === 'payment_required' || normType === 'insufficient_credits') {
    return 'Soniox rejected the request: check account billing.'
  }
  if (normCode === 403 || normType === 'permission_denied' || normType === 'forbidden') {
    return 'The Soniox key does not have permission for transcription.'
  }
  if (normCode === 400 || normType === 'invalid_request' || normType === 'bad_request') {
    return 'Soniox rejected the audio request.'
  }
  if (normCode === 408 || normType === 'request_timeout' || normType === 'timeout') {
    return 'Soniox timed out waiting for audio.'
  }
  if (normCode === 429 || normType === 'rate_limit_exceeded' || normType === 'too_many_requests') {
    return 'Soniox rate limit reached. Try again shortly.'
  }
  if (normCode !== null && normCode >= 500 && normCode <= 599) {
    return 'Soniox service error. Try again shortly.'
  }
  return 'Speech transcription failed. Try again.'
}

function _talker_xai_http_error(status) {
  const code = Number.isInteger(status) ? status : null
  if (code === 401) return 'The xAI key was refused: check it with Keys'
  if (code === 402) return 'xAI rejected the request: check account billing.'
  if (code === 403) return 'The xAI key does not have permission for speech.'
  if (code === 400 || code === 422) return 'xAI rejected the speech text.'
  if (code === 429) return 'xAI rate limit reached. Try again shortly.'
  if (code !== null && code >= 500 && code <= 599) return 'xAI service error. Try again shortly.'
  return 'Speech request failed.'
}

function _talker_gemini_http_error(status) {
  const code = Number.isInteger(status) ? status : null
  if (code === 400) return 'Gemini refused the key or request: check your Gemini key with Keys.'
  if (code === 401 || code === 403) return 'The Gemini key does not have permission: check it with Keys.'
  if (code === 404) {
    return 'Gemini could not find the model: check the model block in ' + _TALKER_VOICE_CONFIG_LABEL + '.'
  }
  if (code === 429) return 'Gemini quota reached: check your Gemini key billing or try again shortly.'
  if (code !== null && code >= 500 && code <= 599) return 'Gemini service error. Try again shortly.'
  return 'Summary request failed.'
}

function _talker_gemini_extract_text(obj) {
  if (!obj || typeof obj != 'object') return { ok: false, status: 'Could not read summary.' }
  if (obj.error) return { ok: false, status: 'Summary request failed.' }
  if (obj.promptFeedback && typeof obj.promptFeedback == 'object' && obj.promptFeedback.blockReason) {
    return { ok: false, status: 'Gemini blocked the summary request.' }
  }
  const cand = Array.isArray(obj.candidates) ? obj.candidates[0] : null
  if (!cand || typeof cand != 'object') return { ok: false, status: 'Could not read summary.' }
  if (typeof cand.finishReason == 'string' && _TALKER_GEMINI_BLOCK_REASONS.has(cand.finishReason.toUpperCase())) {
    return { ok: false, status: 'Gemini blocked the summary request.' }
  }
  const content = cand.content
  if (!content || typeof content != 'object' || !Array.isArray(content.parts)) {
    return { ok: false, status: 'Could not read summary.' }
  }
  if (content.role != null && content.role !== 'model') {
    return { ok: false, status: 'Could not read summary.' }
  }
  const chunks = []
  for (const part of content.parts) {
    if (!part || typeof part != 'object') continue
    if (part.thought === true) continue
    if (typeof part.text != 'string') continue
    chunks.push(part.text)
  }
  const text = chunks.join('')
  if (!text.trim()) return { ok: false, status: 'Nothing to speak.' }
  return { ok: true, text }
}

// ---- item reading aloud helpers (window._voice)

function _talker_is_connected_el(el) {
  if (!el || typeof el != 'object') return false
  if (typeof Element == 'function') return el instanceof Element && el.isConnected === true
  return el.nodeType === 1 && el.isConnected === true
}

function _talker_has_highlights() {
  return (
    typeof CSS != 'undefined' &&
    !!CSS &&
    !!CSS.highlights &&
    typeof CSS.highlights.set == 'function' &&
    typeof CSS.highlights.delete == 'function' &&
    typeof Highlight == 'function'
  )
}

function _talker_base64_to_bytes(raw) {
  if (typeof raw != 'string') return null
  const clean = raw.replace(/\s+/g, '')
  if (!clean) return new Uint8Array(0)
  if (clean.length % 4 !== 0) return null
  let pad = 0
  if (clean.endsWith('==')) pad = 2
  else if (clean.endsWith('=')) pad = 1
  const outLen = (clean.length / 4) * 3 - pad
  const out = new Uint8Array(outLen)
  let o = 0
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = _TALKER_B64_CHARS.indexOf(clean[i])
    const c1 = _TALKER_B64_CHARS.indexOf(clean[i + 1])
    const isLast = i + 4 === clean.length
    const p2 = isLast && clean[i + 2] === '=' && clean[i + 3] === '='
    const p3 = isLast && clean[i + 3] === '='
    const c2 = p2 ? 0 : _TALKER_B64_CHARS.indexOf(clean[i + 2])
    const c3 = p3 ? 0 : _TALKER_B64_CHARS.indexOf(clean[i + 3])
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return null
    const n = c0 * 262144 + c1 * 4096 + c2 * 64 + c3
    out[o++] = (n >> 16) & 0xff
    if (!p2) out[o++] = (n >> 8) & 0xff
    if (!p3) out[o++] = n & 0xff
  }
  return out
}

function _talker_voice_model() {
  try {
    const custom = typeof _item == 'function' ? _item(_TALKER_VOICE_CONFIG_LABEL, { silent: true })?.read?.('model') : null
    if (typeof custom == 'string') {
      const trimmed = custom.trim()
      if (_TALKER_VOICE_MODEL_RE.test(trimmed)) return trimmed
    }
  } catch {}
  return _TALKER_GEMINI_DEFAULT_MODEL
}

function _talker_voice_cap_spoken(raw, maxChars = _TALKER_VOICE_MAX_SPOKEN) {
  const text = String(raw ?? '').trim()
  if (!(maxChars > 0) || text.length <= maxChars) return { text, cutLen: text.length, capped: false }
  const suffix = _TALKER_VOICE_CUT_SUFFIX
  if (maxChars <= suffix.length) {
    let hard = text.slice(0, maxChars)
    if (hard.length) {
      const code = hard.charCodeAt(hard.length - 1)
      if (code >= 0xd800 && code <= 0xdbff) hard = hard.slice(0, -1)
    }
    return { text: hard.trim(), cutLen: hard.length, capped: true }
  }
  const budget = maxChars - suffix.length
  let cut = text.slice(0, budget)
  if (cut.length) {
    const code = cut.charCodeAt(cut.length - 1)
    if (code >= 0xd800 && code <= 0xdbff) cut = cut.slice(0, -1)
  }
  const half = Math.floor(budget / 2)
  const sentEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  let kept = cut
  let addDot = false
  if (sentEnd >= half) {
    kept = cut.slice(0, sentEnd + 1)
  } else {
    const sp = cut.lastIndexOf(' ')
    if (sp >= half) {
      kept = cut.slice(0, sp).replace(/[,;:-]+$/, '')
      addDot = true
    }
  }
  const trimmed = kept.trim()
  return { text: (addDot ? trimmed + '.' : trimmed) + suffix, cutLen: trimmed.length, capped: true }
}

function _talker_voice_prepare_reply(raw, maxChars = _TALKER_VOICE_MAX_SPOKEN) {
  let text = String(raw || '').replace(/\r\n/g, '\n').trim()
  const hr = text.match(_TALKER_VOICE_HR_RE)
  if (hr && Number.isInteger(hr.index)) {
    text = text.slice(0, hr.index).trim()
  }
  text = text.replace(_TALKER_VOICE_FENCE_RE, ' Code block omitted. ')
  text = text.replace(_TALKER_VOICE_LINK_RE, '$1')
  text = text.replace(_TALKER_VOICE_URL_RE, '')
  text = text.replace(_TALKER_VOICE_INLINE_CODE_RE, '$1')
  text = text.replace(_TALKER_VOICE_HEADING_RE, '')
  text = text.replace(_TALKER_VOICE_BULLET_RE, '')
  text = text.replace(_TALKER_VOICE_BLOCKQUOTE_RE, '')
  text = text.replace(_TALKER_VOICE_EMPH_BOLD_RE, '$2')
  text = text.replace(_TALKER_VOICE_EMPH_ITALIC_RE, '$2')
  text = text.replace(/\s+/g, ' ').trim()
  return _talker_voice_cap_spoken(text, maxChars).text
}

function _talker_voice_find_marker(rawText, marker, limit, cands, requireBoundary = false) {
  const insideCand = pos => cands.some(c => pos >= c.start && pos < c.end)
  let searchFrom = Math.min(limit, rawText.length) - marker.length
  while (searchFrom >= 0) {
    const idx = rawText.lastIndexOf(marker, searchFrom)
    if (idx < 0) return -1
    const atLineStart = idx === 0 || rawText[idx - 1] === '\n'
    const afterCh = rawText[idx + marker.length]
    const boundaryOk =
      !requireBoundary || afterCh === undefined || afterCh === ' ' || afterCh === '\t' || afterCh === '\r' || afterCh === '\n'
    if (atLineStart && boundaryOk && !insideCand(idx)) return idx
    searchFrom = idx - 1
  }
  return -1
}

function _talker_voice_marker(el) {
  if (!el) return null
  const h = typeof el.getAttribute == 'function' && el.getAttribute('data-vault-marker') ? el : el.closest?.('[data-vault-marker]')
  return h?.getAttribute?.('data-vault-marker') || null
}

function _talker_voice_detect_reply(item, explicitSection = null) {
  if (typeof window == 'undefined' || typeof window.__item != 'function' || !item || typeof item != 'object') return null
  let wantMarker = null
  if (explicitSection) {
    wantMarker = _talker_voice_marker(explicitSection)
    if (!wantMarker) return null
  }
  const refs = [item.id, item.saved_id, item.savedId, ...(Array.isArray(item.ids) ? item.ids : []), item.label].filter(
    v => typeof v == 'string' && v
  )
  const seen = new Set()
  for (const ref of refs) {
    if (seen.has(ref)) continue
    seen.add(ref)
    let rawText
    let cands
    try {
      const raw = window.__item(ref)
      rawText = typeof raw?.text == 'string' ? raw.text : null
      cands = raw?.vaultScan?.candidates
    } catch {
      continue
    }
    if (typeof rawText != 'string' || !Array.isArray(cands) || !cands.length) continue
    let prev = 0
    let valid = true
    for (const c of cands) {
      if (
        !c ||
        typeof c != 'object' ||
        !Number.isInteger(c.start) ||
        !Number.isInteger(c.end) ||
        c.start < prev ||
        c.end < c.start ||
        c.end > rawText.length ||
        typeof c.source != 'string' ||
        rawText.slice(c.start, c.end) !== c.source
      ) {
        valid = false
        break
      }
      prev = c.end
    }
    if (!valid) continue
    let chosen = null
    let chosenUserSlice = ''
    for (const c of cands) {
      if (c.canonical !== true || typeof c.value != 'string') continue
      const nl = c.value.indexOf('\n')
      const head = nl < 0 ? c.value : c.value.slice(0, nl)
      if (head === _TALKER_VOICE_SPOKEN_HEAD || _TALKER_VOICE_CONTEXT_HEADS.has(head)) continue
      const agentIdx = _talker_voice_find_marker(rawText, _TALKER_VOICE_AGENT_MARK, c.start, cands, false)
      if (agentIdx < 0) continue
      const userBeforeCand = _talker_voice_find_marker(rawText, _TALKER_VOICE_USER_MARK, c.start, cands, true)
      if (userBeforeCand < 0 || agentIdx <= userBeforeCand) continue
      if (wantMarker !== null && c.marker !== wantMarker) continue
      chosen = c
      chosenUserSlice = rawText.slice(userBeforeCand + _TALKER_VOICE_USER_MARK.length, agentIdx).trimStart()
    }
    if (!chosen || !_TALKER_VOICE_USER_RE.test(chosenUserSlice)) continue
    const spoken = _talker_voice_prepare_reply(chosen.value)
    return {
      spoken,
      marker: typeof chosen.marker == 'string' && chosen.marker ? chosen.marker : null,
      rawReply: chosen.value,
    }
  }
  return null
}

function _talker_voice_strip_outer_quotes(raw) {
  const s = String(raw ?? '').trim()
  for (const [left, right] of _TALKER_VOICE_QUOTE_PAIRS) {
    if (s.length >= 2 && s.startsWith(left) && s.endsWith(right)) {
      const inner = s.slice(left.length, s.length - right.length).trim()
      if (inner) return inner
    }
  }
  return s
}

function _talker_voice_strip_outer_fence(text) {
  const trimmed = String(text ?? '').trim()
  const lines = trimmed ? trimmed.split(/\r\n|\r|\n/) : []
  if (lines.length >= 2 && _TALKER_VOICE_FENCE_OPEN_RE.test(lines[0]) && _TALKER_VOICE_FENCE_CLOSE_RE.test(lines[lines.length - 1])) {
    return lines.slice(1, -1).join('\n').trim()
  }
  return trimmed
}

function _talker_voice_parse_script(rawText) {
  const cleaned = _talker_voice_strip_outer_fence(rawText)
  const spokenParts = []
  let spokenLen = 0
  const cues = []
  let pendingQuotes = []
  let pendingClear = false

  const flushPending = charIdx => {
    if (pendingQuotes.length) {
      cues.push({
        charIndex: charIdx,
        quote: pendingQuotes[0],
        quotes: [...pendingQuotes],
        clear: false,
      })
      pendingQuotes = []
      pendingClear = false
    } else if (pendingClear) {
      cues.push({
        charIndex: charIdx,
        quote: '',
        quotes: [],
        clear: true,
      })
      pendingClear = false
    }
  }

  for (const rawLine of cleaned ? cleaned.split(/\r\n|\r|\n/) : []) {
    const m = _TALKER_VOICE_SHOW_LINE_RE.exec(rawLine)
    if (m) {
      const arg = m[1].trim()
      if (_TALKER_VOICE_CLEAR_TOKENS.has(_talker_ascii_lower(arg))) {
        pendingQuotes = []
        pendingClear = true
      } else {
        const q = _talker_voice_strip_outer_quotes(arg)
        if (_TALKER_VOICE_CLEAR_TOKENS.has(_talker_ascii_lower(q))) {
          pendingQuotes = []
          pendingClear = true
        } else {
          pendingClear = false
          if (!pendingQuotes.includes(q)) pendingQuotes.push(q)
        }
      }
      continue
    }
    const line = rawLine.trim()
    if (!line) continue
    const sep = spokenParts.length ? ' ' : ''
    const startIdx = spokenLen + sep.length
    flushPending(startIdx)
    spokenParts.push(line)
    spokenLen = startIdx + line.length
  }
  flushPending(spokenLen)
  return { spoken: spokenParts.join(' '), cues }
}

function _talker_voice_sentence_cues(spoken) {
  if (typeof spoken != 'string' || !spoken.trim()) return []
  const spans = []
  let start = 0
  for (const m of spoken.matchAll(_TALKER_VOICE_SENTENCE_SPLIT_RE)) {
    const sep = m[0]
    let closeLen = 0
    while (closeLen < sep.length && _TALKER_VOICE_SENTENCE_CLOSERS.includes(sep[closeLen])) closeLen++
    spans.push([start, m.index + closeLen])
    start = m.index + sep.length
  }
  if (start < spoken.length) spans.push([start, spoken.length])

  const merged = []
  for (let [s, e] of spans) {
    while (s < e && /\s/.test(spoken[s])) s++
    while (e > s && /\s/.test(spoken[e - 1])) e--
    if (s >= e) continue
    if (merged.length) {
      const [ps, pe] = merged[merged.length - 1]
      const prev = spoken.slice(ps, pe)
      if (!spoken.slice(pe, s).includes('\n') && (_TALKER_VOICE_ABBREV_RE.test(prev) || _TALKER_VOICE_ENUM_RE.test(prev))) {
        merged[merged.length - 1] = [ps, e]
        continue
      }
    }
    merged.push([s, e])
  }

  const cues = []
  for (const [s, e] of merged) {
    const quote = spoken.slice(s, e).replace(/\s+/g, ' ').trim()
    if (!/[\p{L}\p{N}]/u.test(quote)) continue
    cues.push({ charIndex: s, quote, quotes: [quote], clear: false })
  }
  return cues
}

function _talker_voice_valid_timings(graphChars, graphTimes) {
  if (!Array.isArray(graphChars) || !Array.isArray(graphTimes)) return false
  const n = Math.min(graphChars.length, graphTimes.length)
  if (n <= 0) return false
  for (let i = 0; i < n; i++) {
    if (typeof graphChars[i] != 'string') return false
    const pair = graphTimes[i]
    if (!Array.isArray(pair) || pair.length < 1) return false
    const start = Number(pair[0])
    if (!Number.isFinite(start) || start < 0) return false
    if (pair.length >= 2) {
      const end = Number(pair[1])
      if (!Number.isFinite(end) || end < 0) return false
    }
  }
  return true
}

function _talker_voice_align_words(str) {
  const list = []
  const re = /\[[a-z][a-z0-9 _-]{0,31}\]|[\p{L}\p{N}]+/giu
  let m
  while ((m = re.exec(str))) {
    if (m[0].charCodeAt(0) === 91) continue
    list.push({ word: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length })
  }
  return list
}

function _talker_voice_pair_words(sWords, aWords, win = _TALKER_VOICE_ALIGN_WINDOW) {
  const ns = sWords.length
  const na = aWords.length
  const pairs = new Int32Array(ns)
  pairs.fill(-1)
  let si = 0
  let ai = 0
  while (si < ns && ai < na) {
    if (sWords[si].word === aWords[ai].word) {
      pairs[si] = ai
      si++
      ai++
      continue
    }
    const sCounts = new Map()
    const sEndWin = Math.min(ns, si + win + 1)
    for (let k = si; k < sEndWin; k++) {
      const w = sWords[k].word
      sCounts.set(w, (sCounts.get(w) || 0) + 1)
    }
    const aCounts = new Map()
    const aEndWin = Math.min(na, ai + win + 1)
    for (let k = ai; k < aEndWin; k++) {
      const w = aWords[k].word
      aCounts.set(w, (aCounts.get(w) || 0) + 1)
    }
    let foundSi = -1
    let foundAi = -1
    const maxD = win * 2
    for (let d = 1; d <= maxD && foundSi < 0; d++) {
      const dsMin = Math.max(0, d - win)
      const dsMax = Math.min(win, d)
      let bestDiff = Infinity
      for (let ds = dsMin; ds <= dsMax; ds++) {
        const da = d - ds
        const si2 = si + ds
        const ai2 = ai + da
        if (si2 >= ns || ai2 >= na) continue
        const w = sWords[si2].word
        if (w !== aWords[ai2].word) continue
        const nextOk = !(si2 + 1 < ns && ai2 + 1 < na) || sWords[si2 + 1].word === aWords[ai2 + 1].word
        const uniqueOk = ds >= 1 && da >= 1 && sCounts.get(w) === 1 && aCounts.get(w) === 1
        if (!nextOk && !uniqueOk) continue
        const diff = Math.abs(ds - da)
        if (diff < bestDiff) {
          bestDiff = diff
          foundSi = si2
          foundAi = ai2
        }
      }
    }
    if (foundSi >= 0) {
      si = foundSi
      ai = foundAi
    } else {
      si++
      ai++
    }
  }
  return pairs
}

function _talker_voice_align_cues(spoken, cues, graphChars, graphTimes, duration) {
  if (typeof spoken != 'string' || !Array.isArray(cues) || !cues.length) return []
  if (!_talker_voice_valid_timings(graphChars, graphTimes)) return []
  const nTimes = Math.min(graphChars.length, graphTimes.length)
  const parts = graphChars.slice(0, nTimes)
  const aligned = parts.join('')
  const dur = Number.isFinite(duration) && duration > 0 ? duration : 0
  const useDirect = aligned === spoken && nTimes === spoken.length

  const advanceStr = (str, idx) => {
    let i = Math.max(0, Math.min(idx, str.length))
    while (i < str.length && /\s/.test(str[i])) i++
    return i
  }
  const advanceParts = idx => {
    let i = Math.max(0, Math.min(idx, nTimes))
    while (i < nTimes && /^\s*$/.test(parts[i])) i++
    return i
  }

  let charStarts = null
  let sWords = null
  let aWords = null
  let nextPaired = null
  const offsetToDst = off => {
    let lo = 0
    let hi = nTimes - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (charStarts[mid] <= off) lo = mid
      else hi = mid - 1
    }
    return lo
  }
  const firstWordAt = off => {
    let lo = 0
    let hi = sWords.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (sWords[mid].end <= off) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  if (!useDirect) {
    charStarts = new Array(nTimes)
    let off = 0
    for (let i = 0; i < nTimes; i++) {
      charStarts[i] = off
      off += parts[i].length
    }
    if (aligned !== spoken) {
      sWords = _talker_voice_align_words(spoken)
      aWords = _talker_voice_align_words(aligned)
      const pairs = _talker_voice_pair_words(sWords, aWords)
      nextPaired = new Int32Array(sWords.length)
      let nxt = -1
      for (let i = sWords.length - 1; i >= 0; i--) {
        if (pairs[i] >= 0) nxt = pairs[i]
        nextPaired[i] = nxt
      }
    }
  }

  const timed = []
  let prevDst = 0
  for (const cue of cues) {
    const rawIdx = Number.isInteger(cue?.charIndex) ? Math.max(0, cue.charIndex) : 0
    let at
    if (rawIdx >= spoken.length) {
      at = Math.round(Math.max(0, dur) * 1000) / 1000
    } else {
      let dstIdx
      if (useDirect) {
        dstIdx = advanceStr(aligned, rawIdx)
      } else {
        const s = advanceStr(spoken, rawIdx)
        if (s >= spoken.length) {
          dstIdx = nTimes
        } else if (aligned === spoken) {
          dstIdx = advanceParts(Math.max(prevDst, offsetToDst(s)))
        } else {
          const wi = firstWordAt(s)
          const ai = wi < sWords.length ? nextPaired[wi] : -1
          dstIdx = ai >= 0 ? advanceParts(Math.max(prevDst, offsetToDst(aWords[ai].start))) : nTimes
        }
        prevDst = Math.min(dstIdx, nTimes)
      }
      if (dstIdx >= nTimes) {
        at = Math.round(Math.max(0, dur) * 1000) / 1000
      } else {
        const startS = Number(graphTimes[dstIdx][0])
        at = Math.round(Math.max(0, dur > 0 ? Math.min(startS, dur) : startS) * 1000) / 1000
      }
    }
    timed.push({
      at,
      end: Math.round(Math.max(at, dur) * 1000) / 1000,
      charIndex: rawIdx,
      quote: String(cue?.quote ?? ''),
      quotes: Array.isArray(cue?.quotes) ? [...cue.quotes] : [],
      clear: !!cue?.clear,
    })
  }
  for (let i = 0; i < timed.length - 1; i++) {
    timed[i].end = Math.max(timed[i].at, timed[i + 1].at)
  }
  return timed
}

function _talker_voice_stop_points(cues, duration) {
  const dur = Number.isFinite(duration) && duration > 0 ? duration : 0
  const pts = []
  for (const c of Array.isArray(cues) ? cues : []) {
    const at = Number(c?.at) || 0
    if (c?.clear && dur > 0 && at >= dur - 0.15) continue
    const val = Math.round(Math.max(0, at) * 1000) / 1000
    if (!pts.length || Math.abs(val - pts[pts.length - 1]) > 0.05) pts.push(val)
  }
  if (pts.length && pts[0] > 0.6) pts.unshift(0)
  return pts
}

function _talker_voice_seek_target(cmd, pos, duration, stopPoints) {
  const cur = Number.isFinite(pos) && pos >= 0 ? pos : 0
  const hasDur = Number.isFinite(duration) && duration > 0
  const maxPos = hasDur ? (duration > 0.2 ? Math.max(0, duration - 0.15) : 0) : Infinity
  const clamp = x => Math.round(Math.max(0, Math.min(maxPos, x)) * 1000) / 1000
  const pts = Array.isArray(stopPoints) ? stopPoints : []
  if (cmd === 'next') {
    for (const pt of pts) {
      if (pt > cur + 0.15) return clamp(pt)
    }
    return clamp(cur + _TALKER_VOICE_SKIP_SECS)
  }
  if (cmd === 'prev') {
    if (!pts.length) return clamp(cur - _TALKER_VOICE_SKIP_SECS)
    let curIdx = -1
    for (let i = 0; i < pts.length; i++) {
      if (pts[i] <= cur + 0.15) curIdx = i
      else break
    }
    if (curIdx < 0) return 0
    if (cur - pts[curIdx] > _TALKER_VOICE_PREV_RESTART_SECS) return clamp(pts[curIdx])
    if (curIdx > 0) return clamp(pts[curIdx - 1])
    return 0
  }
  return clamp(cur)
}

// ---- DOM quote lookup and complement highlight ranges (zero tree mutation)

function _talker_voice_norm_char(ch) {
  if (ch === '\u2018' || ch === '\u2019' || ch === '\u2032') return "'"
  if (ch === '\u201c' || ch === '\u201d' || ch === '\u2033') return '"'
  if (ch === '\u2013' || ch === '\u2014' || ch === '\u2212') return '-'
  if (ch === '\u00a0') return ' '
  return ch.toLowerCase()
}

function _talker_voice_clean_quote(raw) {
  let s = String(raw || '').trim()
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  s = s.replace(/`+/g, '').replace(/\*\*|__|~~/g, '').replace(/^\s*[-*+]\s+/, '')
  let out = ''
  let prevSpace = true
  for (let i = 0; i < s.length; i++) {
    const ch = _talker_voice_norm_char(s[i])
    if (/\s/.test(ch)) {
      if (!prevSpace) {
        out += ' '
        prevSpace = true
      }
    } else {
      out += ch
      prevSpace = false
    }
  }
  return out.trim()
}

function _talker_voice_block_ancestor(node, root) {
  let el = node.parentElement ?? node.parent ?? null
  while (el && el !== root) {
    if (_TALKER_VOICE_BLOCK_TAGS.has(el.tagName)) return el
    el = el.parentElement ?? el.parent ?? null
  }
  return root
}

function _talker_voice_index_text(root) {
  const chars = []
  const nodes = []
  const offsets = []
  let prevBlock = null
  let prevSpace = true

  const visitText = node => {
    const val = node.nodeValue
    if (!val) return
    const blk = _talker_voice_block_ancestor(node, root)
    if (prevBlock && blk !== prevBlock && !prevSpace) {
      chars.push(' ')
      nodes.push(null)
      offsets.push(0)
      prevSpace = true
    }
    prevBlock = blk
    for (let i = 0; i < val.length; i++) {
      const ch = _talker_voice_norm_char(val[i])
      if (/\s/.test(ch)) {
        if (!prevSpace) {
          chars.push(' ')
          nodes.push(node)
          offsets.push(i)
          prevSpace = true
        }
      } else {
        chars.push(ch)
        nodes.push(node)
        offsets.push(i)
        prevSpace = false
      }
    }
  }

  if (typeof document != 'undefined' && typeof document.createTreeWalker == 'function' && typeof NodeFilter != 'undefined') {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue) return NodeFilter.FILTER_REJECT
        const p = node.parentElement
        if (!p) return NodeFilter.FILTER_REJECT
        let cur = p
        while (cur && cur !== root) {
          if (_TALKER_VOICE_SKIP_TAGS.has(cur.tagName)) return NodeFilter.FILTER_REJECT
          cur = cur.parentElement
        }
        return NodeFilter.FILTER_ACCEPT
      },
    })
    let node
    while ((node = walker.nextNode())) visitText(node)
  } else {
    const walk = el => {
      for (const child of el.childNodes ?? el.children ?? []) {
        if (!child) continue
        if (child.nodeType === 3) {
          visitText(child)
        } else if (child.nodeType === 1 && !_TALKER_VOICE_SKIP_TAGS.has(child.tagName)) {
          walk(child)
        }
      }
    }
    walk(root)
  }
  return { text: chars.join(''), nodes, offsets }
}

function _talker_voice_range_from_span(idx, start, end) {
  let s = start
  let e = end - 1
  while (s <= e && !idx.nodes[s]) s++
  while (e >= s && !idx.nodes[e]) e--
  if (s > e) return null
  try {
    const range = document.createRange()
    range.setStart(idx.nodes[s], idx.offsets[s])
    range.setEnd(idx.nodes[e], idx.offsets[e] + 1)
    if (typeof range.getClientRects == 'function' && range.getClientRects().length === 0) return null
    return range
  } catch {
    return null
  }
}

function _talker_voice_find_substr(haystack, needle, fromIdx) {
  if (!needle) return -1
  const pos = haystack.indexOf(needle, Math.max(0, fromIdx))
  if (pos >= 0) return pos
  if (fromIdx > 0) return haystack.indexOf(needle, 0)
  return -1
}

function _talker_voice_tokenize_words(str) {
  const list = []
  const re = /[a-z0-9]+/gi
  let m
  while ((m = re.exec(str))) {
    list.push({ word: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length })
  }
  return list
}

function _talker_voice_find_word_seq(hayWords, needleWords, fromChar, wrap = true) {
  const n = needleWords.length
  if (!n || hayWords.length < n) return null
  const scan = (startW, endW) => {
    for (let i = startW; i <= endW; i++) {
      let ok = true
      for (let j = 0; j < n; j++) {
        if (hayWords[i + j].word !== needleWords[j]) {
          ok = false
          break
        }
      }
      if (ok) return { start: hayWords[i].start, end: hayWords[i + n - 1].end }
    }
    return null
  }
  const firstAfter = hayWords.findIndex(w => w.start >= fromChar)
  const maxStart = hayWords.length - n
  if (firstAfter >= 0 && firstAfter <= maxStart) {
    const hit = scan(firstAfter, maxStart)
    if (hit) return hit
  }
  if (wrap && firstAfter !== 0) {
    return scan(0, Math.min(maxStart, firstAfter > 0 ? firstAfter - 1 : maxStart))
  }
  return null
}

function _talker_voice_find_quote(idx, rawQuote, fromChar = 0) {
  const q = _talker_voice_clean_quote(rawQuote)
  if (!q || !idx.text) return null

  // 1. Exact normalized substring
  let searchAt = Math.max(0, fromChar)
  for (let pass = 0; pass < 2; pass++) {
    let pos = idx.text.indexOf(q, searchAt)
    while (pos >= 0 && (pass === 0 || pos < fromChar)) {
      const r = _talker_voice_range_from_span(idx, pos, pos + q.length)
      if (r) return { range: r, start: pos, end: pos + q.length }
      pos = idx.text.indexOf(q, pos + 1)
    }
    if (fromChar <= 0) break
    searchAt = 0
  }

  // 2. Ellipsis anchor span: `start words ... end words`
  //    Literal match first per half, falling back to word-sequence match per half (second strictly
  //    after first, within the span limit). Never falls through to step 3/4 with halves joined.
  if (/(?:\.{3}|\u2026)/.test(q)) {
    const parts = q.split(/\s*(?:\.{3}|\u2026)\s*/).filter(Boolean)
    if (parts.length >= 2) {
      if (parts.length === 2 && parts[0].length >= 3 && parts[1].length >= 3) {
        let sStart = -1
        let sEnd = -1
        const sPos = _talker_voice_find_substr(idx.text, parts[0], fromChar)
        if (sPos >= 0) {
          sStart = sPos
          sEnd = sPos + parts[0].length
        } else {
          const sWords = _talker_voice_tokenize_words(parts[0]).map(w => w.word)
          if (sWords.length) {
            if (!idx.words) idx.words = _talker_voice_tokenize_words(idx.text)
            const sHit = _talker_voice_find_word_seq(idx.words, sWords, fromChar, true)
            if (sHit) {
              sStart = sHit.start
              sEnd = sHit.end
            }
          }
        }
        if (sStart >= 0) {
          let eStart = -1
          let eEnd = -1
          const ePos = idx.text.indexOf(parts[1], sEnd)
          if (ePos >= 0 && ePos - sStart <= _TALKER_VOICE_MAX_ELLIPSIS_SPAN) {
            eStart = ePos
            eEnd = ePos + parts[1].length
          } else {
            const eWords = _talker_voice_tokenize_words(parts[1]).map(w => w.word)
            if (eWords.length) {
              if (!idx.words) idx.words = _talker_voice_tokenize_words(idx.text)
              const eHit = _talker_voice_find_word_seq(idx.words, eWords, sEnd, false)
              if (eHit) {
                eStart = eHit.start
                eEnd = eHit.end
              }
            }
          }
          if (eStart >= 0 && eStart - sStart <= _TALKER_VOICE_MAX_ELLIPSIS_SPAN) {
            const r = _talker_voice_range_from_span(idx, sStart, eEnd)
            if (r) return { range: r, start: sStart, end: eEnd }
          }
        }
      }
      return null
    }
  }

  // 3. Punctuation-stripped word-sequence match
  const qWords = _talker_voice_tokenize_words(q).map(w => w.word)
  if (!qWords.length) return null
  if (!idx.words) idx.words = _talker_voice_tokenize_words(idx.text)
  const exactW = _talker_voice_find_word_seq(idx.words, qWords, fromChar)
  if (exactW) {
    const r = _talker_voice_range_from_span(idx, exactW.start, exactW.end)
    if (r) return { range: r, start: exactW.start, end: exactW.end }
  }

  // 4. Longest contiguous word run fallback (>= 3 words and >= 60% of quote words)
  const minLen = Math.max(3, Math.ceil(qWords.length * 0.6))
  if (qWords.length >= 4) {
    for (let len = qWords.length - 1; len >= minLen; len--) {
      for (let off = 0; off <= qWords.length - len; off++) {
        const hit = _talker_voice_find_word_seq(idx.words, qWords.slice(off, off + len), fromChar)
        if (hit) {
          const r = _talker_voice_range_from_span(idx, hit.start, hit.end)
          if (r) return { range: r, start: hit.start, end: hit.end }
        }
      }
    }
  }
  return null
}

function _talker_voice_complement_ranges(root, keepRanges, index = null) {
  if (!root || !keepRanges.length) return []
  const idx = index && Array.isArray(index.nodes) && Array.isArray(index.offsets) ? index : _talker_voice_index_text(root)
  const pts = []
  for (let i = 0; i < idx.nodes.length; i++) {
    const node = idx.nodes[i]
    if (node && node.isConnected !== false) {
      pts.push({ node, offset: idx.offsets[i], ws: idx.text[i] === ' ' })
    }
  }
  if (!pts.length) return []

  const S2S = typeof Range != 'undefined' ? Range.START_TO_START : 0
  const S2E = typeof Range != 'undefined' ? Range.START_TO_END : 1
  const E2E = typeof Range != 'undefined' ? Range.END_TO_END : 2
  const sorted = keepRanges
    .map(r => r.cloneRange())
    .filter(r => !r.collapsed && (typeof root.contains != 'function' || root.contains(r.commonAncestorContainer)))
    .sort((a, b) => a.compareBoundaryPoints(S2S, b))
  if (!sorted.length) return []

  const merged = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1]
    const cur = sorted[i]
    if (prev.compareBoundaryPoints(S2E, cur) >= 0) {
      if (cur.compareBoundaryPoints(E2E, prev) > 0) {
        prev.setEnd(cur.endContainer, cur.endOffset)
      }
    } else {
      merged.push(cur)
    }
  }

  const probe = document.createRange()
  const target = document.createRange()
  const cmpPt = (nodeA, offA, nodeB, offB) => {
    probe.setStart(nodeA, offA)
    probe.setEnd(nodeA, offA)
    target.setStart(nodeB, offB)
    target.setEnd(nodeB, offB)
    return probe.compareBoundaryPoints(S2S, target)
  }
  const countBefore = (node, off) => {
    let lo = 0
    let hi = pts.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cmpPt(pts[mid].node, pts[mid].offset + 1, node, off) <= 0) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  const firstAtOrAfter = (node, off) => {
    let lo = 0
    let hi = pts.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cmpPt(pts[mid].node, pts[mid].offset, node, off) < 0) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  const out = []
  const pushSpan = (from, to) => {
    let s = from
    let e = to - 1
    while (s <= e && pts[s].ws) s++
    while (e >= s && pts[e].ws) e--
    if (s > e) return
    try {
      const r = document.createRange()
      r.setStart(pts[s].node, pts[s].offset)
      r.setEnd(pts[e].node, pts[e].offset + 1)
      if (!r.collapsed) out.push(r)
    } catch {}
  }

  let cursor = 0
  for (const kr of merged) {
    try {
      const beforeEnd = countBefore(kr.startContainer, kr.startOffset)
      if (beforeEnd > cursor) pushSpan(cursor, beforeEnd)
      const nextStart = firstAtOrAfter(kr.endContainer, kr.endOffset)
      if (nextStart > cursor) cursor = nextStart
    } catch {}
  }
  if (cursor < pts.length) pushSpan(cursor, pts.length)
  return out
}

// WebKit builds before its fix of bug 290307 skip ::highlight() on text inside an anonymous block
// (text beside a block child such as a nested list); the CSS rules dim those containers by color
// except hosts carrying _TALKER_LIT_ATTR, and restore color on lit hosts nested under a dimmed one.
function _talker_is_dim_container(el) {
  if (!el || el.nodeType !== 1) return false
  if (!((el.tagName === 'SPAN' && el.classList?.contains?.('list-item')) || _TALKER_DIM_HOST_TAGS.has(el.tagName))) return false
  for (const ch of el.childNodes ?? []) {
    if (ch?.nodeType === 1 && _TALKER_DIM_BLK_SET.has(ch.tagName)) return true
  }
  return false
}

function _talker_voice_lit_hosts(scope, spans, idx) {
  if (!scope || !Array.isArray(spans) || !spans.length || !idx || !Array.isArray(idx.nodes)) return []
  const seenNodes = new Set()
  const hosts = new Set()
  const out = []
  for (const sp of spans) {
    const lo = Math.max(0, Number(sp?.start) || 0)
    const hi = Math.min(idx.nodes.length, Number(sp?.end) || 0)
    for (let i = lo; i < hi; i++) {
      const node = idx.nodes[i]
      if (!node || idx.text[i] === ' ' || node.isConnected === false || seenNodes.has(node)) continue
      seenNodes.add(node)
      let host = node.parentElement ?? node.parent ?? null
      while (
        host &&
        host !== scope &&
        !(host.tagName === 'SPAN' && host.classList?.contains?.('list-item')) &&
        !_TALKER_LIT_HOST_TAGS.has(host.tagName)
      ) {
        host = host.parentElement ?? host.parent ?? null
      }
      if (!host || host === scope || hosts.has(host)) continue
      hosts.add(host)
      let cur = host
      let need = false
      while (cur && cur !== scope) {
        if (_talker_is_dim_container(cur)) {
          need = true
          break
        }
        cur = cur.parentElement ?? cur.parent ?? null
      }
      if (need) out.push(host)
    }
  }
  return out
}

function _talker_voice_span_text(idx, start, end) {
  if (!idx || !Array.isArray(idx.nodes) || !Array.isArray(idx.offsets)) return ''
  const lo = Math.max(0, Number(start) || 0), hi = Math.min(idx.nodes.length, Number(end) || 0)
  let out = ''
  for (let i = lo; i < hi; i++) {
    const node = idx.nodes[i]
    out += node && typeof node.nodeValue == 'string' ? node.nodeValue[idx.offsets[i]] ?? '' : ' '
  }
  return out.replace(/\s+/g, ' ').trim()
}

function _talker_voice_clip(str, limit, fromEnd = false) {
  if (str.length <= limit) return str
  const lim = Math.max(0, limit)
  if (!fromEnd) {
    const cut = lim > 0 && str.charCodeAt(lim - 1) >= 0xd800 && str.charCodeAt(lim - 1) <= 0xdbff ? lim - 1 : lim
    return str.slice(0, cut).trimEnd()
  }
  let start = Math.max(0, str.length - lim)
  if (start > 0 && start < str.length && str.charCodeAt(start) >= 0xdc00 && str.charCodeAt(start) <= 0xdfff) start++
  return str.slice(start).trimStart()
}

function _talker_voice_hint_snippet(raw, { mode = 'both', maxChars = 60 } = {}) {
  const clean = String(raw ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  const limit = Math.max(8, Math.floor(maxChars)), words = clean.split(' ')
  if (mode === 'start') {
    if (words.length <= 4 && clean.length <= limit) return clean
    for (let k = Math.min(4, words.length - 1); k >= 1; k--) {
      const cand = words.slice(0, k).join(' ') + ' ...'
      if (cand.length <= limit) return cand
    }
    return _talker_voice_clip(clean, Math.max(1, limit - 4)) + ' ...'
  }
  if (words.length <= 6 && clean.length <= limit) return clean
  for (const [hc, tc] of [[3, 2], [2, 2], [2, 1], [1, 1]]) {
    if (hc + tc >= words.length) continue
    const cand = words.slice(0, hc).join(' ') + ' ... ' + words.slice(-tc).join(' ')
    if (cand.length <= limit) return cand
  }
  const avail = Math.max(2, limit - 5), headLen = Math.ceil(avail / 2)
  return _talker_voice_clip(clean, headLen) + ' ... ' + _talker_voice_clip(clean, Math.max(1, avail - headLen), true)
}

function _talker_voice_format_hint({ beforeFirst = false, clear = false, found = [], missing = [] } = {}) {
  if (beforeFirst) return _TALKER_VOICE_HINT_BEFORE
  if (clear) return _TALKER_VOICE_HINT_CLEARED
  const norm = xs => (Array.isArray(xs) ? xs.map(s => String(s ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean) : [])
  const fList = norm(found), mList = norm(missing)
  if (!fList.length && !mList.length) return _TALKER_VOICE_HINT_CLEARED
  const per = fList.length + mList.length > 1 ? 44 : 72
  const fmt = (xs, cap, mode) =>
    xs.slice(0, cap).map(s => `"${_talker_voice_hint_snippet(s, { mode, maxChars: per })}"`).join(' + ') +
    (xs.length > cap ? ` (+${xs.length - cap} more)` : '')
  const out = !mList.length
    ? `Lit: ${fmt(fList, 2, 'both')}`
    : !fList.length
      ? `Nothing lit (not found: ${fmt(mList, 2, 'start')})`
      : `Lit: ${fmt(fList, 1, 'both')} (not found: ${fmt(mList, 1, 'start')})`
  return out.length > _TALKER_VOICE_HINT_MAX ? _talker_voice_clip(out, _TALKER_VOICE_HINT_MAX - 3) + '...' : out
}

function _talker_voice_scroll_delta(rect, viewH, panelTop = null, pad = _TALKER_VOICE_SCROLL_PAD) {
  if (!rect || !Number.isFinite(rect.top) || !Number.isFinite(rect.bottom) || (rect.width === 0 && rect.height === 0)) return 0
  const vh = Number(viewH)
  if (!Number.isFinite(vh) || vh <= 0) return 0
  const bandTop = pad
  const bandBottom = Math.max(bandTop, (Number.isFinite(panelTop) && panelTop > 0 && panelTop < vh ? panelTop : vh) - pad)
  if (rect.top >= bandTop && rect.bottom <= bandBottom) return 0
  const rectH = Number.isFinite(rect.height) && rect.height >= 0 ? rect.height : Math.max(0, rect.bottom - rect.top)
  const bandH = bandBottom - bandTop
  const targetTop = rectH >= bandH ? bandTop : Math.max(bandTop, Math.min(bandTop + Math.round(bandH * 0.2), bandBottom - rectH))
  const delta = Math.round(rect.top - targetTop)
  return Math.abs(delta) >= 1 ? delta : 0
}

function _talker_voice_scroll_range(range, { panelTop = null } = {}) {
  try {
    if (!range || typeof range.getBoundingClientRect != 'function') return false
    const delta = _talker_voice_scroll_delta(range.getBoundingClientRect(), typeof window != 'undefined' ? window.innerHeight : 0, panelTop)
    if (!delta || typeof document == 'undefined') return false
    const active = typeof window != 'undefined' ? window._scroller?.() : null
    const scroller =
      active && active !== document.body
        ? active
        : document.body?.scrollHeight > document.body?.clientHeight + 1
          ? document.body
          : document.scrollingElement
    if (typeof scroller?.scrollBy != 'function') return false
    scroller.scrollBy({ top: delta, behavior: 'smooth' })
    return true
  } catch {
    return false
  }
}

// App class lookups under the handed section frame: `.inert-markdown` here and `span.highlight` in `syncDimMarks` (which writes `data-talker-voice-dim-mark` on dimmed descendants).
function _talker_voice_scope(section) {
  if (!_talker_is_connected_el(section)) return null
  let md = null
  try {
    if (typeof section.querySelector == 'function') {
      md = section.querySelector(':scope > .inert-markdown')
    }
  } catch {
    md = null
  }
  return md && _talker_is_connected_el(md) ? md : section
}

function _talker_status_text(raw) {
  if (typeof raw != 'string' || !raw) return ''
  const withSpaces = raw.replace(/<br\s*\/?>/gi, ' ')
  if (typeof document != 'undefined' && typeof document.createElement == 'function') {
    const tpl = document.createElement('template')
    if (tpl && tpl.content) {
      tpl.innerHTML = withSpaces
      return String(tpl.content.textContent ?? '').replace(/\s+/g, ' ').trim()
    }
  }
  return withSpaces
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|#x27);/gi, (m, k) => ({
      amp: '&',
      lt: '<',
      gt: '>',
      quot: '"',
      '#39': "'",
      '#x27': "'",
    }[k.toLowerCase()] ?? m))
    .replace(/\s+/g, ' ')
    .trim()
}

// Check whether an agent status rest should stay unspoken (second safety net inside _talker_spoken_status).
function _talker_status_refused(text) {
  if (typeof text != 'string' || !text || text.length > _TALKER_STATUS_MAX) return true
  if (!/\p{L}/u.test(text)) return true
  if (_TALKER_STATUS_ACTIVITY_RE.test(text)) return true
  if (/^[\p{L}\p{N}_.-]+\s*:\s*ok[.!]?$/iu.test(text)) return true
  if (/^[$>./]/.test(text) || _TALKER_STATUS_CMD_RE.test(text)) return true
  if (/&&|\|\||[|;`$<>]/.test(text)) return true
  if (text.includes('/') || text.includes('://')) return true
  if (/[{}]/.test(text)) return true
  if (/[\p{L}\p{N}_]\s*=\s*\S/u.test(text)) return true
  if (/(?:^|\s)--?[a-zA-Z0-9]/.test(text)) return true
  if (/[\[\]]/.test(text) && /['"]/.test(text)) return true
  const odd = text.match(/[^\p{L}\p{N} .,'?!():\-\u2013\u2014]/gu)
  if (odd && odd.length >= 3) return true
  return false
}

// Prepare a narrowed live status for speech while waiting; returns '' unless it is either
// (1) `<agent> is <verb-led rest>` passing every refusal or (2) one of the five worker phases.
function _talker_spoken_status(raw) {
  if (typeof raw != 'string' || !raw) return ''
  let text = raw.replace(/\s+/g, ' ').trim()
  text = text.replace(/^(?:\u2022\s*|[*-]\s+)+/, '').trim()
  if (!text) return ''
  if (_TALKER_STATUS_PHASES.has(_talker_ascii_lower(text))) return text
  const m = text.match(/^(.+?)\s+is\s+(.+)$/i)
  if (!m) return ''
  const subject = m[1].trim()
  const rest = m[2].trim()
  const isSlug = /^[\p{L}\p{N}][\p{L}\p{N}/_.-]{0,63}$/u.test(subject) && /[-_/\d]/.test(subject)
  const isPlainName =
    !isSlug &&
    /^[\p{L}\p{N}][\p{L}\p{N} ._'-]{0,47}$/u.test(subject) &&
    /\p{L}/u.test(subject) &&
    !_TALKER_STATUS_CMD_RE.test(subject) &&
    !_TALKER_STATUS_PRONOUNS.has(_talker_ascii_lower(subject.split(' ')[0]))
  if (!isSlug && !isPlainName) return ''
  const verbMatch = rest.match(/^([a-zA-Z]+)(?![\p{L}\p{N}_])/u)
  const verb = verbMatch ? _talker_ascii_lower(verbMatch[1]) : ''
  if (!_TALKER_STATUS_VERBS.has(verb)) return ''
  return _talker_status_refused(rest) ? '' : rest
}

// ---- pure Soniox transcript accumulator

function _talker_empty_transcript() {
  return {
    finalText: '',
    interimText: '',
    sawFin: false,
    sawEnd: false,
    segmentStart: 0,
    endStart: null,
    endOffset: null,
    endedSegments: [],
    speechAfterEnd: false,
    finished: false,
    error: null,
  }
}

function _talker_apply_soniox_message(acc, raw, { countFin = true } = {}) {
  const base = acc ?? _talker_empty_transcript()
  const noEnd = { sawEnd: false, endStart: null, endOffset: null, endedSegments: [], speechAfterEnd: false }
  let msg
  if (typeof raw == 'string') {
    try {
      msg = JSON.parse(raw)
    } catch {
      return { ...base, ...noEnd, error: 'Speech service sent an unreadable message.' }
    }
  } else if (raw && typeof raw == 'object') {
    msg = raw
  } else {
    return { ...base, ...noEnd }
  }
  if (!msg || typeof msg != 'object') {
    return { ...base, ...noEnd, error: 'Speech service sent an unreadable message.' }
  }
  if (
    msg.error_code != null ||
    (typeof msg.error_type == 'string' && msg.error_type) ||
    (typeof msg.error_message == 'string' && msg.error_message)
  ) {
    return { ...base, ...noEnd, error: _talker_soniox_error(msg.error_code, msg.error_type) }
  }
  let finalText = base.finalText
  let interimText = base.interimText
  let sawFin = base.sawFin === true
  let segmentStart = Number.isInteger(base.segmentStart) && base.segmentStart >= 0 ? base.segmentStart : 0
  let sawEnd = false
  let endStart = null
  let endOffset = null
  let speechAfterEnd = false
  const endedSegments = []
  if (Array.isArray(msg.tokens)) {
    interimText = ''
    for (const tok of msg.tokens) {
      if (!tok || typeof tok.text != 'string') continue
      const trimmed = tok.text.trim()
      if (trimmed === _TALKER_FIN_TAG) {
        if (countFin && tok.is_final === true) sawFin = true
        continue
      }
      if (trimmed === _TALKER_END_TAG) {
        if (tok.is_final === true) {
          sawEnd = true
          endStart = segmentStart
          endOffset = finalText.length
          endedSegments.push([endStart, endOffset])
          segmentStart = finalText.length
          speechAfterEnd = false
        }
        continue
      }
      if (_TALKER_META_TAG_RE.test(trimmed)) continue
      if (tok.is_final) finalText += tok.text
      else interimText += tok.text
      if (sawEnd && tok.text.length > 0) speechAfterEnd = true
    }
  }
  return {
    finalText,
    interimText,
    sawFin,
    sawEnd,
    segmentStart,
    endStart,
    endOffset,
    endedSegments,
    speechAfterEnd,
    finished: base.finished || (countFin && msg.finished === true),
    error: base.error,
  }
}

// ---- pure audio resampling and 16-bit little-endian PCM encoding

function _talker_resample(input, inRate, outRate = _TALKER_SAMPLE_RATE, state = null, flush = false) {
  if (!input || !input.length || !(inRate > 0) || !(outRate > 0)) return new Float32Array(0)
  const n = input.length
  if (inRate === outRate) {
    if (state) {
      state.prev = input[n - 1]
      state.hasPrev = true
      state.pos = 0
    }
    return Float32Array.from(input)
  }
  const ratio = inRate / outRate
  let pos = state ? state.pos : 0
  const out = []
  while (pos < n) {
    const i0 = Math.floor(pos)
    if (state && !flush && i0 + 1 >= n) break
    const s0 = i0 < 0 ? (state?.hasPrev ? state.prev : input[0]) : input[i0]
    const s1 = input[i0 + 1 < n ? i0 + 1 : n - 1]
    const frac = pos - i0
    out.push(s0 + (s1 - s0) * frac)
    pos += ratio
  }
  if (state) {
    state.prev = input[n - 1]
    state.hasPrev = true
    state.pos = pos - n
  }
  return Float32Array.from(out)
}

function _talker_float_to_pcm16(samples) {
  const len = samples?.length ?? 0
  const bytes = new Uint8Array(len * 2)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < len; i++) {
    const raw = samples[i]
    const clamped = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff)
    view.setInt16(i * 2, int16, true)
  }
  return bytes
}

// ---- pure panel state machine

function _talker_initial_state() {
  return {
    open: false,
    phase: 'idle',
    thread: null,
    newChat: false,
    draft: '',
    quote: '',
    finalText: '',
    interimText: '',
    status: '',
    chatName: '',
    chatId: null,
    micReady: false,
    finalizing: false,
    readStage: '',
    readTarget: '',
    readLive: false,
    readHint: '',
    canPlay: false,
  }
}

function _talker_norm_thread(item) {
  if (!item || typeof item != 'object' || Array.isArray(item)) return null
  const out = {
    id: item.id ?? null,
    saved_id: item.saved_id ?? null,
    label: item.label ?? null,
    name: item.unnamed === true ? null : item.name ?? null,
  }
  if (item.unnamed === true) out.unnamed = true
  return out
}

function _talker_is_valid_thread(thread) {
  if (!thread || typeof thread != 'object' || Array.isArray(thread)) return false
  if (thread.unnamed === true) return false
  const hasId = typeof thread.id == 'string' && thread.id.length > 0
  const hasSaved = typeof thread.saved_id == 'string' && thread.saved_id.length > 0
  const hasName = typeof thread.name == 'string' && thread.name.startsWith('#') && thread.name.length > 1
  const hasLabel = typeof thread.label == 'string' && thread.label.length > 0
  return hasId && hasSaved && hasName && hasLabel
}

function _talker_is_unnamed_thread(thread) {
  if (!thread || typeof thread != 'object' || Array.isArray(thread)) return false
  if (thread.unnamed !== true) return false
  const hasId = typeof thread.id == 'string' && thread.id.length > 0
  const hasSaved = typeof thread.saved_id == 'string' && thread.saved_id.length > 0
  return hasId && hasSaved
}

const _talker_thread_key = t =>
  t ? `${t.id ?? ''}|${t.saved_id ?? ''}|${t.label ?? ''}|${t.unnamed === true ? '1' : ''}` : ''

function _talker_transition(state, event) {
  if (!event || typeof event.type != 'string') return state
  const hasThread = Object.prototype.hasOwnProperty.call(event, 'thread')
  const nextThread = hasThread ? _talker_norm_thread(event.thread) : state.thread
  switch (event.type) {
    case 'START_LISTEN':
      return {
        ...state,
        open: true,
        phase: 'listening',
        thread: nextThread,
        newChat: !!event.newChat,
        draft: '',
        quote: _talker_is_valid_quote(event.quote) ? event.quote : '',
        finalText: '',
        interimText: '',
        chatId: null,
        micReady: false,
        finalizing: false,
        readStage: '',
        readTarget: '',
        readLive: false,
        readHint: '',
        status: event.status ?? 'Starting microphone...',
      }
    case 'MIC_READY':
      if (state.phase !== 'listening' || state.finalizing) return state
      return { ...state, micReady: true, status: event.status ?? 'Listening...' }
    case 'OPEN_IDLE':
      return {
        ...state,
        open: true,
        phase: 'idle',
        thread: nextThread,
        newChat: false,
        draft: '',
        quote: '',
        finalText: '',
        interimText: '',
        chatId: null,
        micReady: false,
        finalizing: false,
        readStage: '',
        readTarget: '',
        readLive: false,
        readHint: '',
        status: event.status ?? '',
      }
    case 'SET_THREAD':
      return { ...state, thread: nextThread }
    case 'TRANSCRIPT':
      if (state.phase !== 'listening') return state
      return {
        ...state,
        finalText: typeof event.finalText == 'string' ? event.finalText : state.finalText,
        interimText: typeof event.interimText == 'string' ? event.interimText : state.interimText,
      }
    case 'FINALIZE':
      if (state.phase !== 'listening' || state.finalizing) return state
      return { ...state, finalizing: true, status: event.status ?? 'Finishing...' }
    case 'START_WAIT':
      return {
        ...state,
        open: true,
        phase: 'waiting',
        thread: nextThread,
        newChat: false,
        draft: '',
        quote: '',
        finalText: '',
        interimText: '',
        micReady: false,
        finalizing: false,
        chatId: event.chatId ?? null,
        chatName: event.chatName ?? '',
        readStage: '',
        readTarget: '',
        readLive: false,
        readHint: '',
        status: event.status ?? 'Creating chat...',
      }
    case 'WAIT_STATUS':
      if (state.phase !== 'waiting') return state
      return {
        ...state,
        thread: nextThread,
        chatId: event.chatId !== undefined ? event.chatId : state.chatId,
        chatName: event.chatName !== undefined ? event.chatName : state.chatName,
        status: event.status !== undefined ? event.status : state.status,
      }
    case 'START_READ':
      return {
        ...state,
        open: true,
        phase: 'reading',
        readStage: event.readStage ?? 'summarizing',
        readTarget: typeof event.readTarget == 'string' ? event.readTarget : '',
        readLive: !!event.readLive,
        readHint: typeof event.readHint == 'string' ? event.readHint : '',
        draft: '',
        quote: '',
        finalText: '',
        interimText: '',
        chatId: null,
        micReady: false,
        finalizing: false,
        status: event.status ?? 'Summarizing...',
      }
    case 'READ_STAGE':
      if (state.phase !== 'reading') return state
      return {
        ...state,
        readStage: event.readStage ?? state.readStage,
        readHint: event.readHint !== undefined ? (typeof event.readHint == 'string' ? event.readHint : '') : state.readHint,
        status: event.status !== undefined ? event.status : state.status,
      }
    case 'READ_HINT': {
      if (state.phase !== 'reading') return state
      const nextHint = typeof event.readHint == 'string' ? event.readHint : ''
      return nextHint === state.readHint ? state : { ...state, readHint: nextHint }
    }
    case 'READ_DONE':
      if (state.phase !== 'reading') return state
      return {
        ...state,
        phase: 'idle',
        readStage: '',
        readTarget: '',
        readLive: false,
        readHint: '',
        status: event.status ?? '',
      }
    case 'STOP_READ':
      if (state.phase !== 'reading') return state
      return {
        ...state,
        phase: 'idle',
        readStage: '',
        readTarget: '',
        readLive: false,
        readHint: '',
        status: event.status ?? 'Stopped.',
      }
    case 'DISCARD_DRAFT':
      if (state.phase !== 'idle' || !state.draft) return state
      return { ...state, draft: '', quote: '', newChat: false, status: event.status ?? '' }
    case 'CANCEL': {
      if (state.phase !== 'listening' && state.phase !== 'waiting') return state
      const draft = typeof event.draft == 'string' ? event.draft : ''
      const quote = draft
        ? event.quote !== undefined
          ? _talker_is_valid_quote(event.quote)
            ? event.quote
            : ''
          : _talker_is_valid_quote(state.quote)
            ? state.quote
            : ''
        : ''
      return {
        ...state,
        phase: 'idle',
        draft,
        quote,
        newChat: draft ? (event.newChat !== undefined ? !!event.newChat : state.newChat) : false,
        finalText: '',
        interimText: '',
        chatId: null,
        micReady: false,
        finalizing: false,
        readStage: '',
        readTarget: '',
        readLive: false,
        readHint: '',
        status: event.status ?? 'Cancelled.',
      }
    }
    case 'FAIL': {
      const draft = typeof event.draft == 'string' ? event.draft : ''
      const quote = draft
        ? event.quote !== undefined
          ? _talker_is_valid_quote(event.quote)
            ? event.quote
            : ''
          : _talker_is_valid_quote(state.quote)
            ? state.quote
            : ''
        : ''
      return {
        ...state,
        open: true,
        phase: 'idle',
        draft,
        quote,
        newChat: draft ? (event.newChat !== undefined ? !!event.newChat : state.newChat) : false,
        finalText: '',
        interimText: '',
        chatId: null,
        micReady: false,
        finalizing: false,
        readStage: '',
        readTarget: '',
        readLive: false,
        readHint: '',
        status: event.status ?? 'Error.',
      }
    }
    case 'SET_STATUS':
      return state.open ? { ...state, status: event.status ?? '' } : state
    case 'CLOSE':
      if (state.phase !== 'idle' && state.phase !== 'reading') return state
      return {
        ...state,
        open: false,
        phase: 'idle',
        thread: state.thread?.unnamed === true ? null : state.thread,
        newChat: false,
        draft: '',
        quote: '',
        finalText: '',
        interimText: '',
        chatId: null,
        finalizing: false,
        readStage: '',
        readTarget: '',
        readLive: false,
        readHint: '',
        status: '',
      }
    default:
      return state
  }
}

function _talker_buttons(state) {
  if (!state?.open) return []
  if (state.phase === 'idle') {
    if (state.draft) {
      const out = [{ id: 'send_draft', label: 'Send', weight: 2 }]
      if (state.thread && !state.newChat) {
        out.push({
          id: 'send_draft_new',
          label: 'As new',
          ariaLabel: 'Send as new chat',
          title: 'Send as new chat',
          weight: 1,
        })
      }
      out.push({ id: 'discard_draft', label: 'Discard', weight: 1 })
      out.push({ id: 'close', label: 'Close', place: 'head' })
      return out
    }
    const out = [{ id: 'talk', label: 'Talk', primary: true, weight: 2 }]
    if (state.canPlay) {
      out.push({ id: 'play', label: 'Play', title: 'Read aloud', weight: 1 })
    }
    if (state.thread) {
      out.push({
        id: 'tell_me',
        label: 'Tell',
        ariaLabel: 'Tell me about this',
        title: 'Tell me about this',
        weight: 1,
      })
      out.push({
        id: 'new_chat',
        label: 'New',
        ariaLabel: 'New chat',
        title: 'New chat',
        weight: 1,
      })
    }
    out.push({ id: 'keys', label: 'Keys', secondary: true, place: 'options' })
    out.push({ id: 'close', label: 'Close', place: 'head' })
    return out
  }
  if (state.phase === 'listening') {
    return [
      { id: 'send', label: 'Stop and send', primary: true, disabled: !!state.finalizing, weight: 2 },
      { id: 'cancel', label: 'Cancel', weight: 1 },
    ]
  }
  if (state.phase === 'waiting') {
    return [{ id: 'cancel', label: 'Stop waiting', weight: 1 }]
  }
  if (state.phase === 'reading') {
    const out = []
    if (state.readStage === 'playing' || state.readStage === 'paused') {
      out.push({
        id: 'read_toggle',
        label: state.readStage === 'paused' ? 'Resume' : 'Pause',
        primary: true,
        weight: 2,
      })
      out.push({ id: 'read_prev', label: 'Back', weight: 1 })
      out.push({ id: 'read_next', label: 'Next', weight: 1 })
    }
    out.push({ id: 'read_stop', label: 'Stop', weight: 1 })
    if (state.readLive) {
      out.push({ id: 'talk', label: 'Talk', weight: 1 })
    }
    out.push({ id: 'close', label: 'Close', place: 'head' })
    return out
  }
  return []
}

function _talker_short_target(full, maxLen = 18) {
  if (typeof full != 'string' || full.length <= maxLen || !full.startsWith('#') || !full.includes('/')) return full ?? ''
  const parts = full.split('/')
  let tail = parts[parts.length - 1]
  for (let i = parts.length - 2; i >= 1; i--) {
    const cand = parts[i] + '/' + tail
    if (cand.length + 2 > maxLen) break
    tail = cand
  }
  return '\u2026/' + tail
}

const _talker_listen_word = st => (st?.finalizing ? 'Finishing' : st?.micReady ? 'Listening' : 'Starting')
const _talker_listen_text = st =>
  st.finalText || st.interimText
    ? [st.finalText, st.interimText]
    : ['', st.finalizing ? 'Finishing...' : st.micReady ? 'Speak now...' : 'Starting microphone...']

function _talker_pill_view(state, { folded = false, drawn = false, armed = false } = {}) {
  if (!state?.open) {
    return {
      on: false,
      sheet: false,
      tint: '',
      mark: '',
      icon: _TALKER_MIC_PATH,
      fill: false,
      label: 'Voice',
      title: 'Open voice chat',
    }
  }
  if (!folded) {
    let title = 'Hide voice controls'
    if (state.phase === 'listening') {
      title = state.finalizing
        ? 'Finishing recording, hide voice controls'
        : state.micReady
          ? 'Listening, hide voice controls'
          : 'Starting microphone, hide voice controls'
    } else if (state.phase === 'waiting') {
      title = 'Waiting, hide voice controls'
    } else if (state.phase === 'reading') {
      title = state.readStage === 'paused' ? 'Reading paused, hide voice controls' : 'Reading, hide voice controls'
    } else if (state.draft) {
      title = 'Draft ready, hide voice controls'
    }
    return {
      on: true,
      sheet: !!drawn,
      tint: '',
      mark: '',
      icon: _TALKER_ICONS.fold,
      fill: false,
      label: 'Voice',
      title,
    }
  }
  if (state.phase === 'listening') {
    const live = !!state.micReady && !state.finalizing
    return {
      on: false,
      sheet: false,
      tint: 'active',
      mark: live ? 'rec' : '',
      icon: _TALKER_MIC_PATH,
      fill: false,
      label: _talker_listen_word(state),
      title: state.finalizing
        ? 'Finishing recording, show voice controls'
        : state.micReady
          ? 'Listening, show voice controls'
          : 'Starting microphone, show voice controls',
    }
  }
  if (state.phase === 'waiting') {
    return {
      on: false,
      sheet: false,
      tint: 'active',
      mark: 'wait',
      icon: _TALKER_ICONS.dots,
      fill: true,
      label: 'Waiting',
      title: 'Waiting, show voice controls',
    }
  }
  if (state.phase === 'reading') {
    const paused = state.readStage === 'paused'
    return {
      on: false,
      sheet: false,
      tint: 'active',
      mark: paused ? 'pause' : 'read',
      icon: paused ? _TALKER_ICONS.pause : _TALKER_ICONS.play,
      fill: false,
      label: paused ? 'Paused' : 'Reading',
      title: paused ? 'Reading paused, show voice controls' : 'Reading, show voice controls',
    }
  }
  if (state.draft) {
    return {
      on: false,
      sheet: false,
      tint: '',
      mark: 'draft',
      icon: _TALKER_MIC_PATH,
      fill: false,
      label: 'Draft',
      title: 'Draft ready, show voice controls',
    }
  }
  return {
    on: false,
    sheet: false,
    tint: '',
    mark: armed ? 'armed' : '',
    icon: _TALKER_MIC_PATH,
    fill: false,
    label: 'Voice',
    title: armed ? 'Voice chat (earbuds on), show voice controls' : 'Voice chat hidden, show voice controls',
  }
}

function _talker_offer_pill({
  ownsHook = false,
  readonly = false,
  sharedOrigin = false,
  fixedShared = false,
} = {}) {
  return !!ownsHook && !readonly && !sharedOrigin && !fixedShared
}

function _talker_show_launcher(
  state,
  { ownsHook = false, readonly = false, sharedOrigin = false, fixedShared = false, pillDrawn = false, keyboardUp = false } = {}
) {
  return _talker_offer_pill({ ownsHook, readonly, sharedOrigin, fixedShared }) && !state?.open && !pillDrawn && !keyboardUp
}

// ---- API key helpers (never stored on window or written on Cancel / Escape)

function _talker_default_storage() {
  try {
    return typeof localStorage != 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

// Matches isSharedOrigin (src/host.js) and _notify_fixed_view (todoer.js): an owner's own
// `?shared=...` view stays on their origin with `_readonly === false` yet refuses new items.
function _talker_is_shared_origin() {
  if (typeof window != 'undefined' && window._shared_origin) return true
  try {
    const host = typeof location != 'undefined' ? location.hostname : ''
    return host === 'shared.mind.page' || host === 'shared.localhost'
  } catch {
    return false
  }
}

function _talker_is_fixed_shared_view() {
  try {
    const search = typeof location != 'undefined' ? location.search : ''
    return !!search && !!new URLSearchParams(search).get('shared')
  } catch {
    return false
  }
}

function _talker_is_unavailable() {
  return _talker_is_shared_origin() || _talker_is_fixed_shared_view() || (typeof window != 'undefined' && !!window._readonly)
}

function _talker_read_keys(storage = _talker_default_storage()) {
  if (_talker_is_shared_origin() || !storage) return { soniox: '', xai: '', gemini: '' }
  const read = key => {
    try {
      const val = storage.getItem(key)
      return typeof val == 'string' ? val.trim() : ''
    } catch {
      return ''
    }
  }
  return {
    soniox: read(_TALKER_KEY_SPECS[0].storageKey),
    xai: read(_TALKER_KEY_SPECS[1].storageKey),
    gemini: read(_TALKER_KEY_SPECS[2].storageKey),
  }
}

function _talker_secret_values(storage = _talker_default_storage()) {
  const keys = _talker_read_keys(storage)
  return [keys.soniox, keys.xai, keys.gemini].filter(Boolean)
}

function _talker_forget_keys(storage = _talker_default_storage()) {
  if (_talker_is_shared_origin() || !storage) return false
  try {
    for (const spec of _TALKER_KEY_SPECS) storage.removeItem(spec.storageKey)
    return true
  } catch {
    return false
  }
}

// ---- browser preference switches, Web Audio tones, and Media Session helpers

function _talker_read_bool_pref(key, defaultVal, storage = _talker_default_storage()) {
  if (_talker_is_shared_origin() || !storage) return !!defaultVal
  try {
    const val = storage.getItem(key)
    if (val === '0' || val === 'false') return false
    if (val === '1' || val === 'true') return true
    return !!defaultVal
  } catch {
    return !!defaultVal
  }
}

function _talker_write_bool_pref(key, value, storage = _talker_default_storage()) {
  if (_talker_is_shared_origin() || !storage) return false
  try {
    storage.setItem(key, value ? '1' : '0')
    return true
  } catch {
    return false
  }
}

function _talker_read_sounds_enabled(storage = _talker_default_storage()) {
  return _talker_read_bool_pref(_TALKER_SOUNDS_KEY, _TALKER_SOUNDS_DEFAULT, storage)
}

function _talker_read_earbuds_enabled(storage = _talker_default_storage()) {
  return _talker_read_bool_pref(_TALKER_EARBUDS_KEY, _TALKER_EARBUDS_DEFAULT, storage)
}

function _talker_read_media_enabled(storage = _talker_default_storage()) {
  return _talker_read_bool_pref(_TALKER_MEDIA_KEY, _TALKER_MEDIA_DEFAULT, storage)
}

function _talker_has_media_session() {
  try {
    return (
      typeof navigator != 'undefined' &&
      !!navigator.mediaSession &&
      typeof navigator.mediaSession.setActionHandler == 'function'
    )
  } catch {
    return false
  }
}

function _talker_bytes_to_base64(bytes) {
  let out = ''
  const len = bytes.length
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i]
    const b = i + 1 < len ? bytes[i + 1] : 0
    const c = i + 2 < len ? bytes[i + 2] : 0
    const n = a * 65536 + b * 256 + c
    out += _TALKER_B64_CHARS[(n >>> 18) & 63]
    out += _TALKER_B64_CHARS[(n >>> 12) & 63]
    out += i + 1 < len ? _TALKER_B64_CHARS[(n >>> 6) & 63] : '='
    out += i + 2 < len ? _TALKER_B64_CHARS[n & 63] : '='
  }
  return out
}

function _talker_make_silent_wav_url(durationMs = _TALKER_SILENT_LOOP_MS, sampleRate = 8000) {
  const samples = Math.max(8, Math.round((sampleRate * durationMs) / 1000))
  const bytes = new Uint8Array(44 + samples)
  const view = new DataView(bytes.buffer)
  const put = (offset, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }
  put(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  put(8, 'WAVE')
  put(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  put(36, 'data')
  view.setUint32(40, samples, true)
  bytes.fill(0x80, 44)
  return 'data:audio/wav;base64,' + _talker_bytes_to_base64(bytes)
}

function _talker_silent_loop_url() {
  if (!_talker_cached_silent_loop) _talker_cached_silent_loop = _talker_make_silent_wav_url()
  return _talker_cached_silent_loop
}

function _talker_make_wait_tick_wav_url(durationMs = _TALKER_WAIT_TICK_CLIP_MS, sampleRate = 8000) {
  const note = _TALKER_TONES.tick[0]
  const samples = Math.max(8, Math.round((sampleRate * durationMs) / 1000))
  const dataBytes = samples * 2
  const bytes = new Uint8Array(44 + dataBytes)
  const view = new DataView(bytes.buffer)
  const put = (offset, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }
  put(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  put(8, 'WAVE')
  put(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  put(36, 'data')
  view.setUint32(40, dataBytes, true)
  const dur = note.dur
  const atk = Math.min(0.008, dur * 0.25)
  const blipSamples = Math.min(samples, Math.round(sampleRate * dur))
  for (let i = 0; i < blipSamples; i++) {
    const t = i / sampleRate
    const env = t < atk ? (atk > 0 ? t / atk : 1) : Math.max(0, (dur - t) / (dur - atk))
    const val = Math.sin(2 * Math.PI * note.freq * t) * note.gain * env
    const int16 = Math.max(-0x8000, Math.min(0x7fff, Math.round(val * 0x7fff)))
    view.setInt16(44 + i * 2, int16, true)
  }
  return 'data:audio/wav;base64,' + _talker_bytes_to_base64(bytes)
}

function _talker_wait_tick_clip_url() {
  if (!_talker_cached_wait_tick_clip) _talker_cached_wait_tick_clip = _talker_make_wait_tick_wav_url()
  return _talker_cached_wait_tick_clip
}

function _talker_play_tone_on(ctx, kind) {
  const notes = _TALKER_TONES[kind]
  if (!notes || !ctx || typeof ctx.createOscillator != 'function' || typeof ctx.createGain != 'function') return false
  if (!ctx.destination || (ctx.state && ctx.state !== 'running')) return false
  const base = typeof ctx.currentTime == 'number' && Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0
  try {
    for (const note of notes) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      const t0 = base + note.delay
      const t1 = t0 + note.dur
      const atk = Math.min(0.008, note.dur * 0.25)
      if (note.type) osc.type = note.type
      if (osc.frequency && typeof osc.frequency.setValueAtTime == 'function') {
        osc.frequency.setValueAtTime(note.freq, t0)
        if (typeof note.endFreq == 'number' && typeof osc.frequency.linearRampToValueAtTime == 'function') {
          osc.frequency.linearRampToValueAtTime(note.endFreq, t1)
        }
      } else if (osc.frequency) {
        osc.frequency.value = note.freq
      }
      if (
        g.gain &&
        typeof g.gain.setValueAtTime == 'function' &&
        typeof g.gain.linearRampToValueAtTime == 'function'
      ) {
        g.gain.setValueAtTime(0.0001, t0)
        g.gain.linearRampToValueAtTime(note.gain, t0 + atk)
        g.gain.linearRampToValueAtTime(0.0001, t1)
        g.gain.setValueAtTime(0, t1)
      } else if (g.gain) {
        g.gain.value = note.gain
      }
      osc.connect(g)
      g.connect(ctx.destination)
      osc.onended = () => {
        try {
          osc.disconnect()
        } catch {}
        try {
          g.disconnect()
        } catch {}
      }
      osc.start(t0)
      osc.stop(t1)
    }
    return true
  } catch {
    return false
  }
}

function _talker_media_action(command, state) {
  if (command === 'play' || command === 'pause') {
    if (state?.phase === 'reading' && state.readLive) return 'read_stop'
    const primary = _talker_buttons(state).find(b => b.primary)
    if (!primary || primary.disabled) return null
    return primary.id
  }
  if (command === 'nexttrack' || command === 'previoustrack') {
    const wantId = command === 'nexttrack' ? 'read_next' : 'read_prev'
    const btn = _talker_buttons(state).find(b => b.id === wantId)
    if (!btn || btn.disabled) return null
    return btn.id
  }
  return null
}

// Modal.svelte natively supports one `<input id="modal-input">`, so ask one plain-text dialog per
// missing key (matching updater.js's github_token) and write to storage only once all prompts are
// confirmed with non-empty trimmed values.
async function _talker_ensure_keys(
  storage = _talker_default_storage(),
  modalFn = typeof window != 'undefined' ? window._modal : null,
  { onLastConfirm = null, shouldContinue = null, fields = null } = {}
) {
  if (_talker_is_shared_origin() || _talker_is_fixed_shared_view() || !storage) return null
  const current = _talker_read_keys(storage)
  const wanted = Array.isArray(fields) && fields.length ? fields : _TALKER_CHAT_KEY_FIELDS
  const allowed = new Set(wanted)
  const missing = _TALKER_KEY_SPECS.filter(spec => allowed.has(spec.field) && !current[spec.field])
  if (!missing.length) return current
  if (typeof modalFn != 'function') return null
  const entered = {}
  for (let i = 0; i < missing.length; i++) {
    const spec = missing[i]
    const isLast = i === missing.length - 1
    const subject = spec.field === 'gemini' ? 'Voice reading' : 'Voice chat'
    const content =
      `${subject} needs your ${spec.label} API key for ${spec.purpose}. ` +
      `Create one at <a href="${spec.url}" target="_blank" rel="noopener noreferrer">${spec.host}</a>. ` +
      'Saved only in this browser\'s local storage.'
    const opts = {
      confirm: 'Save',
      cancel: 'Cancel',
      input: '',
      password: false,
      autocomplete: 'off',
      background: 'block',
      canConfirm: v => typeof v == 'string' && v.trim().length > 0,
      ...(isLast && typeof onLastConfirm == 'function' ? { onConfirm: onLastConfirm } : {}),
    }
    const raw = await modalFn(content, opts)
    if (typeof shouldContinue == 'function' && !shouldContinue()) return null
    if (typeof raw != 'string' || !raw.trim()) return null
    entered[spec.field] = raw.trim()
  }
  try {
    for (const spec of missing) storage.setItem(spec.storageKey, entered[spec.field])
  } catch {
    return null
  }
  return {
    soniox: entered.soniox ?? current.soniox,
    xai: entered.xai ?? current.xai,
    gemini: entered.gemini ?? current.gemini,
  }
}

// ---- MindPage chat creation and validated reply reading

function _talker_occupied_child_numbers(baseLabel, labels) {
  const base = (baseLabel.startsWith('#') ? baseLabel : '#' + baseLabel).toLowerCase()
  const prefix = base + '/'
  const taken = new Set()
  if (labels) {
    for (const raw of labels) {
      if (typeof raw != 'string') continue
      const low = raw.toLowerCase()
      if (!low.startsWith(prefix)) continue
      const rest = low.slice(prefix.length)
      const slash = rest.indexOf('/')
      const seg = slash < 0 ? rest : rest.slice(0, slash)
      if (/^(?:0|[1-9]\d*)$/.test(seg)) taken.add(seg)
    }
  }
  return taken
}

function _talker_all_labels() {
  if (typeof _labels == 'function') return _labels()
  if (typeof window != 'undefined' && typeof window._labels == 'function') return window._labels()
  if (typeof window != 'undefined' && Array.isArray(window.__items)) {
    const out = []
    for (const it of window.__items) {
      const lbl = it?.labelText ?? it?.label
      if (typeof lbl == 'string' && lbl) out.push(lbl)
    }
    return out
  }
  return null
}

function _talker_next_child_label(baseLabel, existsFn, labels = _talker_all_labels()) {
  const base = baseLabel.startsWith('#') ? baseLabel : '#' + baseLabel
  const taken = _talker_occupied_child_numbers(base, labels)
  let suffix = 0
  while (taken.has(String(suffix)) || existsFn(base + '/' + suffix)) suffix++
  return base + '/' + suffix
}

function _talker_matches_new_vault_chat(item, payload) {
  const label = String(item?.label ?? item?.labelText ?? '')
  if (!/^#chat\/vault\/\d+$/i.test(label)) return false
  const lines = String(item?.text ?? '').split('\n')
  if (lines.length !== 2) return false
  if (_talker_ascii_lower(lines[0].trim()) !== _talker_ascii_lower(label) + ' #_agent/vault') return false
  return lines[1] === _TALKER_USER_PREFIX + payload
}

function _talker_create_alert_message(alertText, isFollowUp) {
  if (!isFollowUp && /unknown command/i.test(alertText)) {
    return 'Cannot start a new chat: install chat/vault first.'
  }
  if (/shared/i.test(alertText)) return _TALKER_UNAVAILABLE_MSG
  return isFollowUp ? 'Could not create the follow-up chat.' : 'Could not create chat.'
}

async function _talker_create_chat(cleanText, parentThread, { onNamed = null, isAborted = null, quote = '' } = {}) {
  if (_talker_is_unavailable()) {
    return { ok: false, error: _TALKER_UNAVAILABLE_MSG }
  }
  if (typeof window == 'undefined' || typeof window._create != 'function') {
    return { ok: false, error: 'Item creation is unavailable.' }
  }
  const getItem = typeof _item == 'function' ? ref => _item(ref, { silent: true }) : () => null
  const existsFn = typeof _exists == 'function' ? ref => !!_exists(ref) : ref => !!getItem(ref)
  const payload = _talker_compose_payload(cleanText, quote)

  if (!parentThread) {
    const useRawList = Array.isArray(window.__items)
    const getItems = typeof _items == 'function' ? () => _items() : null
    const beforeIds = useRawList
      ? new Set(window.__items.map(it => it.id))
      : getItems
        ? new Set(getItems().map(it => it.id))
        : null
    let res
    try {
      res = await window._create('/vault ' + payload, {
        command: true,
        edit: false,
        save: true,
        return_alerts: true,
      })
    } catch {
      return { ok: false, error: 'Could not create chat.' }
    }
    if (typeof res == 'string') return { ok: false, error: _talker_create_alert_message(res, false) }
    if (res && typeof res == 'object' && res.id != null) {
      return { ok: true, item: res, name: res.name || res.label || '', text: String(res.text ?? '') }
    }
    if (!beforeIds) {
      return { ok: false, error: 'Could not confirm the new chat; it may already exist.' }
    }
    const matches = []
    if (useRawList) {
      for (const raw of window.__items) {
        if (beforeIds.has(raw.id) || !_talker_matches_new_vault_chat(raw, payload)) continue
        const handle = getItem(raw.id)
        if (handle) matches.push(handle)
      }
    } else if (getItems) {
      for (const it of getItems()) {
        if (!beforeIds.has(it.id) && _talker_matches_new_vault_chat(it, payload)) matches.push(it)
      }
    }
    if (matches.length !== 1) {
      return {
        ok: false,
        error:
          matches.length > 1
            ? 'Could not confirm which new chat to follow; the chat may already exist.'
            : 'Could not confirm the new chat; the chat may already exist.',
      }
    }
    const created = matches[0]
    return { ok: true, item: created, name: created.name || created.label || '', text: String(created.text ?? '') }
  }

  // Follow-up creates a child directly without snapshotting the whole notebook.
  if (parentThread.unnamed === true) {
    if (!_talker_is_unnamed_thread(parentThread)) {
      return { ok: false, error: _TALKER_NAME_FAILED_MSG }
    }
    let namedRaw = null
    try {
      const nameFn = window._voice_talk_name
      if (typeof nameFn != 'function') return { ok: false, error: _TALKER_NAME_FAILED_MSG }
      namedRaw = await nameFn({
        id: parentThread.id,
        saved_id: parentThread.saved_id,
        label: parentThread.label,
        name: null,
        unnamed: true,
      })
    } catch {
      return { ok: false, error: _TALKER_NAME_FAILED_MSG }
    }
    const named = _talker_norm_thread(namedRaw)
    if (!_talker_is_valid_thread(named) || named.id !== parentThread.id || named.saved_id !== parentThread.saved_id) {
      return { ok: false, error: _TALKER_NAME_FAILED_MSG }
    }
    if (typeof onNamed == 'function') onNamed(named)
    if (typeof isAborted == 'function' && isAborted()) return { ok: false, error: 'Cancelled.' }
    if (_talker_is_unavailable()) return { ok: false, error: _TALKER_UNAVAILABLE_MSG }
    parentThread = named
  }
  const ref = parentThread.id ?? parentThread.saved_id ?? parentThread.name ?? parentThread.label
  const parent = ref != null ? getItem(ref) : null
  if (parent) {
    const pinnedName =
      typeof parentThread.name == 'string' && parentThread.name
        ? parentThread.name
        : typeof parentThread.label == 'string' && parentThread.label
          ? parentThread.label
          : null
    const pinnedSavedId =
      typeof parentThread.saved_id == 'string' && parentThread.saved_id ? parentThread.saved_id : null
    if ((pinnedName && parent.name !== pinnedName) || (pinnedSavedId && parent.saved_id !== pinnedSavedId)) {
      return { ok: false, error: _TALKER_PARENT_CHANGED_MSG }
    }
  }
  const label = typeof parent?.label == 'string' ? parent.label : ''
  if (!parent || !label || typeof parent.name != 'string' || !parent.name.startsWith('#')) {
    return { ok: false, error: 'Parent chat needs a unique label.' }
  }
  if (!parent.saved_id) {
    return { ok: false, error: 'Parent chat is not saved yet.' }
  }
  const customize = window._customize_child
  if (typeof customize != 'function') {
    return {
      ok: false,
      error: 'Cannot send a follow-up: no child hook is installed.',
    }
  }
  const childLabel = _talker_next_child_label(label, existsFn)
  let appended
  try {
    appended = customize.call(window, parent, childLabel + ' ')
  } catch {
    return { ok: false, error: 'This item cannot take a voice follow-up.' }
  }
  if (typeof appended != 'string' || !appended) {
    return { ok: false, error: 'This item does not accept chat follow-ups.' }
  }
  if (!/^\s/.test(appended)) appended = '\n' + appended
  const fullText = childLabel + appended + payload
  let res
  try {
    res = await window._create(fullText, {
      command: false,
      edit: false,
      save: true,
      mindbox_text: childLabel,
      return_alerts: true,
    })
  } catch {
    return { ok: false, error: 'Could not create the follow-up chat.' }
  }
  if (typeof res == 'string') return { ok: false, error: _talker_create_alert_message(res, true) }
  if (res && typeof res == 'object' && res.id != null) {
    return { ok: true, item: res, name: res.name || res.label || childLabel, text: String(res.text ?? fullText) }
  }
  return { ok: false, error: 'Could not confirm the follow-up chat; it may already exist.' }
}

// Extract the bridge publisher's canonical whole-body reply attached directly after
// `submittedText` using the app's validated `vaultScan.candidates`. Decoded body text is
// returned intact so lines starting with words like `request`, `parent`, or `agent` remain prose.
function _talker_extract_bridge_reply(text, cands, submittedText, grammarText = null) {
  if (
    typeof text != 'string' ||
    typeof submittedText != 'string' ||
    !submittedText ||
    !Array.isArray(cands) ||
    !cands.length
  ) {
    return null
  }
  let prev = 0
  for (const c of cands) {
    if (
      !c ||
      typeof c != 'object' ||
      !Number.isInteger(c.start) ||
      !Number.isInteger(c.end) ||
      c.start < prev ||
      c.end < c.start ||
      c.end > text.length ||
      typeof c.source != 'string' ||
      text.slice(c.start, c.end) !== c.source
    ) {
      return null
    }
    prev = c.end
  }
  const base = submittedText.endsWith('\n') ? submittedText.slice(0, -1) : submittedText
  if (!text.startsWith(base + '\n')) return null
  const afterBase = base.length + 1
  const openerEnd = text.indexOf('\n', afterBase)
  if (openerEnd < 0) return null
  if (!_TALKER_BRIDGE_OPENER_RE.test(text.slice(afterBase, openerEnd))) return null
  const regionStart = openerEnd + 1
  const cand = cands.find(c => c.start === regionStart)
  if (!cand || cand.canonical !== true || typeof cand.value != 'string') return null
  if (typeof grammarText == 'string' && typeof cand.marker == 'string' && cand.marker) {
    if (grammarText.split(cand.marker).length !== 2) return null
  }
  const tail = text.slice(cand.end)
  if (tail !== '' && !(tail.startsWith('\n') && _TALKER_ROLE_LINE_RE.test(tail.slice(1)))) {
    return null
  }
  return cand.value
}

// Read the reply for `submittedText` exclusively through the app's cached `vaultScan`.
function _talker_read_reply(itemId, submittedText) {
  if (itemId == null || typeof window == 'undefined' || typeof window.__item != 'function') return null
  const item = typeof _item == 'function' ? _item(itemId, { silent: true }) : null
  let raw
  try {
    raw = window.__item(item?.id ?? itemId)
  } catch {
    return null
  }
  const text = typeof item?.text == 'string' ? item.text : typeof raw?.text == 'string' ? raw.text : null
  return _talker_extract_bridge_reply(text, raw?.vaultScan?.candidates, submittedText, raw?.vaultScan?.grammarText ?? null)
}

function _talker_live_status(itemId) {
  if (itemId == null || typeof window == 'undefined') return { exists: false, status: '', text: '' }
  const item = typeof _item == 'function' ? _item(itemId, { silent: true }) : null
  let raw = null
  if (typeof window.__item == 'function') {
    try {
      raw = window.__item(item?.id ?? itemId)
    } catch {
      raw = null
    }
  }
  if (!item && !raw) return { exists: false, status: '', text: '' }
  const status = _talker_status_text(typeof raw?.status == 'string' && raw.status ? raw.status : item?.status ?? '')
  return {
    exists: true,
    item,
    status,
    text: status || (raw?.saving ? 'Saving chat...' : 'Waiting for reply...'),
  }
}

// ---- controller lifecycle and page-level panel

const _talker_is_current = () =>
  typeof _item == 'function' && _talker_id != null && _item(_TALKER_LABEL, { silent: true })?.id == _talker_id

function _talker_live() {
  if (_talker_code === null) return true
  try {
    return _this.deephash === _talker_code
  } catch {
    return false
  }
}

function _talker_reconcile() {
  if (typeof window == 'undefined' || typeof document == 'undefined') return
  let held = window._talker
  const foreignHook = typeof window._voice_talk == 'function' && window._voice_talk !== held?.fn
  if (!_talker_is_current() || foreignHook || _talker_is_unavailable()) {
    if (held && held.item === _talker_id) held.dispose()
    return
  }
  if (held && (held.code !== _talker_code || held.item !== _talker_id)) {
    held.dispose()
    held = null
  }
  if (!held) {
    _talker_create()
    return
  }
  if (window._voice_talk !== held.fn) window._voice_talk = held.fn
  if (held.targetChangedFn && window._voice_talk_target_changed !== held.targetChangedFn) {
    window._voice_talk_target_changed = held.targetChangedFn
  }
  if (typeof window._voice != 'function') {
    window._voice = held.voiceFn
  } else if (window._voice !== held.voiceFn) {
    held.withdrawVoice?.()
  }
  held.sync()
}

function _talker_create() {
  const self = {
    code: _talker_code,
    item: _talker_id,
    disposed: false,
    fn: null,
    voiceFn: null,
    targetChangedFn: null,
    state: _talker_initial_state(),
    sync: null,
    withdrawVoice: null,
    dispose: null,
    get folded() {
      return folded
    },
  }

  let gen = 0
  let pendingPromptGen = 0
  let audioGen = 0
  let activeRead = null
  let readCache = null
  let readScrollGuard = null
  let pendingLiveReply = null
  let pendingLiveHandoff = null
  let dimmedEl = null
  let dimmedLitEls = []
  let activeVoiceEl = null
  let waitingVoiceEl = null
  let capture = null
  let pollTimer = null
  let pollFn = null
  let statusGen = 0
  let statusAbort = null
  let statusFetching = false
  let statusAudioUrl = null
  let statusAudioPlayId = null
  let tickAudioPlayId = null
  let renderedBtnKey = ''
  let renderedCssKey = ''
  const placedBtns = []
  let toneCtx = null
  let toneUnlocked = false
  let waitTickTimer = null
  let soundsFallback = _TALKER_SOUNDS_DEFAULT
  let earbudsFallback = _TALKER_EARBUDS_DEFAULT
  let mediaFallback = _TALKER_MEDIA_DEFAULT
  let soundsMemoryOnly = false
  let earbudsMemoryOnly = false
  let mediaMemoryOnly = false
  let keepaliveAudio = null
  let keepaliveStarted = false
  let mediaSessionActive = false
  let earbudsSwitchMounted = false
  let wakeLock = null
  let wakeLockPending = false
  let wakeLockAttempted = false
  let wakeLockReqId = 0
  let pocketOn = false
  let coverMounted = false
  let pocketHoldTimer = null
  let pocketHoldLabelOn = false
  let pocketHoldActive = false
  let pocketHoldSource = null
  let pocketHoldPointerId = null
  let pocketHoldTouchId = null
  let pocketStartX = null
  let pocketStartY = null
  let pillHost = { drawn: false, height: 0, glass: { ..._TALKER_GLASS_DEFAULT }, layer: _TALKER_LAYER_DEFAULT, owns: null, keyboard: false }
  let ownPill = null
  let lastPillSig = ''
  let folded = false
  let pendingReveal = false
  let transcriptOpen = false
  let wideMode = false
  let wideWords = false
  let wideMeasured = false
  let reviewable = false
  let wideStatusMounted = false
  let sheetMounted = false
  let sheetObserver = null

  const style = document.createElement('style')
  style.dataset.talker = 'style'
  style.textContent = _TALKER_CSS
  document.head.appendChild(style)

  const sheet = document.createElement('div')
  sheet.className = 'talker-sheet'
  sheet.dataset.talker = 'sheet'
  sheet.setAttribute('aria-hidden', 'true')

  const panel = document.createElement('div')
  panel.className = 'talker-panel'
  panel.setAttribute('role', 'region')
  panel.setAttribute('aria-label', 'Voice chat')
  panel.setAttribute('_clickable', '')
  panel.hidden = true

  const headEl = document.createElement('div')
  headEl.className = 'talker-head'
  const phaseEl = document.createElement('span')
  phaseEl.className = 'talker-phase'
  const targetEl = document.createElement('span')
  targetEl.className = 'talker-target'
  const hashName = s => (typeof s == 'string' && s.startsWith('#') && s.length > 1 ? s : null)
  const targetNav = st => {
    if (_talker_is_fixed_shared_view()) return null
    const src =
      st.phase === 'reading' ? activeRead?.targetItem
        : st.phase === 'waiting' ? (typeof st.chatId == 'string' && st.chatId ? { id: st.chatId, name: st.chatName } : null)
          : st.thread && !st.newChat ? st.thread : null
    const id = typeof src?.id == 'string' && src.id ? src.id : null
    const name = src?.unnamed === true ? null : hashName(src?.name)
    if (typeof window._voice_talk_goto == 'function') return id || name ? { ref: id || name, hook: true, local: st.phase === 'reading' } : null
    return name && typeof window.MindBox?.set == 'function' ? { ref: name, hook: false } : null
  }
  targetEl.addEventListener('click', e => {
    e.stopPropagation()
    const nav = !self.disposed && _talker_live() ? targetNav(self.state) : null
    if (!nav) return
    try { nav.hook ? (nav.local ? window._voice_talk_goto(nav.ref, { local: true }) : window._voice_talk_goto(nav.ref)) : window.MindBox.set(nav.ref, { scroll: true }) } catch {}
  })
  const quoteEl = document.createElement('span')
  quoteEl.className = 'talker-quote'
  quoteEl.setAttribute('aria-hidden', 'true')
  quoteEl.setAttribute('title', 'With a quote')
  quoteEl.textContent = '\u275D'
  quoteEl.hidden = true
  headEl.appendChild(phaseEl)
  headEl.appendChild(targetEl)
  headEl.appendChild(quoteEl)

  const transcriptEl = document.createElement('div')
  transcriptEl.className = 'talker-transcript'
  transcriptEl.hidden = true
  const reviewNoteEl = document.createElement('div')
  reviewNoteEl.className = 'talker-review-note'
  const finalEl = document.createElement('span')
  const interimEl = document.createElement('span')
  interimEl.className = 'talker-interim'
  transcriptEl.appendChild(finalEl)
  transcriptEl.appendChild(interimEl)

  const statusEl = document.createElement('div')
  statusEl.className = 'talker-status'
  statusEl.hidden = true
  const l2Chev = document.createElement('span')
  l2Chev.className = 'talker-chev'
  l2Chev.setAttribute('aria-hidden', 'true')
  l2Chev.innerHTML = _talker_svg(_TALKER_ICONS.open)
  const l2Quote = document.createElement('span')
  l2Quote.className = 'talker-l2-quote'
  l2Quote.setAttribute('aria-hidden', 'true')
  l2Quote.setAttribute('title', 'With a quote')
  l2Quote.textContent = '\u275D'
  l2Quote.hidden = true
  const l2Body = document.createElement('span')
  l2Body.className = 'talker-l2-body'
  const l2Run = document.createElement('span')
  l2Run.className = 'talker-l2-run'
  const l2Final = document.createElement('span')
  const l2Interim = document.createElement('span')
  l2Interim.className = 'talker-l2-interim'
  l2Run.appendChild(l2Final)
  l2Run.appendChild(l2Interim)
  const l2Text = document.createElement('span')
  l2Text.className = 'talker-l2-text'
  l2Body.appendChild(l2Text)
  const toggleReview = () => {
    if (self.disposed || !_talker_live() || !wideMode || !reviewable) return
    transcriptOpen = !transcriptOpen
    render()
    if (transcriptOpen) {
      try {
        transcriptEl.scrollTop = 0
      } catch {}
    }
  }
  headEl.addEventListener('click', e => {
    if (!wideMode || !reviewable) return
    const t = e.target
    if (t === targetEl || (typeof targetEl.contains == 'function' && targetEl.contains(t))) return
    if (typeof t?.closest == 'function' && t.closest('button')) return
    e.stopPropagation()
    toggleReview()
  })
  statusEl.addEventListener('mousedown', e => {
    if (wideMode && reviewable) {
      e.preventDefault()
      e.stopPropagation()
    }
  })
  statusEl.addEventListener('click', e => {
    if (!wideMode || !reviewable) return
    e.stopPropagation()
    toggleReview()
  })
  statusEl.addEventListener('keydown', e => {
    if (!wideMode || !reviewable || window._modal_visible?.()) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) toggleReview()
    }
  })
  statusEl.addEventListener('keyup', e => {
    if (wideMode && reviewable && (e.key === 'Enter' || e.key === ' ')) e.stopPropagation()
  })

  const actionsEl = document.createElement('div')
  actionsEl.className = 'talker-actions'

  const optionsEl = document.createElement('div')
  optionsEl.className = 'talker-options'

  const fillFace = (btn, label, iconPath) => {
    const face = document.createElement('span')
    face.className = 'talker-face'
    if (iconPath) {
      const ic = document.createElement('span')
      ic.className = 'talker-ic'
      ic.setAttribute('aria-hidden', 'true')
      ic.innerHTML = _talker_svg(iconPath)
      face.appendChild(ic)
    }
    const lbl = document.createElement('span')
    lbl.className = 'talker-lbl'
    lbl.textContent = label
    face.appendChild(lbl)
    btn.appendChild(face)
  }
  const makeSwitch = (label, switchId, title) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'talker-switch'
    btn.dataset.talkerSwitch = switchId
    fillFace(btn, label, _TALKER_ICONS[switchId])
    btn.setAttribute('title', title || label)
    btn.setAttribute('aria-label', label)
    btn.setAttribute('aria-pressed', 'false')
    const runSwitch = () => {
      if (self.disposed || !_talker_live()) return
      handleAction(switchId)
    }
    btn.addEventListener('click', e => {
      e.stopPropagation()
      runSwitch()
    })
    btn.addEventListener('keydown', e => {
      if (window._modal_visible?.()) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) runSwitch()
      }
    })
    btn.addEventListener('keyup', e => {
      if (e.key === 'Enter' || e.key === ' ') e.stopPropagation()
    })
    return btn
  }
  const soundsBtn = makeSwitch('Sounds', 'sounds', 'Sounds')
  const earbudsBtn = makeSwitch('Earbuds', 'earbuds', 'Earbuds')
  const mediaBtn = makeSwitch('Media', 'media', 'Media: quiet waiting')
  const pocketBtn = makeSwitch('Pocket', 'pocket', 'Pocket: cover the screen')
  const optionsEndEl = document.createElement('div')
  optionsEndEl.className = 'talker-options-end'
  optionsEndEl.appendChild(pocketBtn)
  optionsEl.appendChild(soundsBtn)
  optionsEl.appendChild(mediaBtn)
  optionsEl.appendChild(optionsEndEl)

  panel.appendChild(headEl)
  panel.appendChild(transcriptEl)
  panel.appendChild(statusEl)
  panel.appendChild(actionsEl)
  panel.appendChild(optionsEl)
  document.body.appendChild(panel)

  const launcher = document.createElement('button')
  launcher.type = 'button'
  launcher.className = 'talker-launcher'
  launcher.dataset.talker = 'launcher'
  launcher.setAttribute('aria-label', 'Open voice chat')
  launcher.setAttribute('title', 'Voice chat')
  launcher.setAttribute('_clickable', '')
  launcher.hidden = true
  launcher.innerHTML = _TALKER_MIC_SVG
  document.body.appendChild(launcher)

  const cover = document.createElement('div')
  cover.className = 'talker-pocket-cover'
  cover.dataset.talker = 'pocket-cover'
  cover.setAttribute('role', 'region')
  cover.setAttribute('aria-label', 'Pocket mode')
  cover.setAttribute('_clickable', '')

  const coverInfoEl = document.createElement('div')
  coverInfoEl.className = 'talker-pocket-info'
  const coverPhaseEl = document.createElement('div')
  coverPhaseEl.className = 'talker-pocket-phase'
  const coverStatusEl = document.createElement('div')
  coverStatusEl.className = 'talker-pocket-status'
  coverStatusEl.hidden = true
  const coverWakeEl = document.createElement('div')
  coverWakeEl.className = 'talker-pocket-wake'
  coverWakeEl.hidden = true
  coverInfoEl.appendChild(coverPhaseEl)
  coverInfoEl.appendChild(coverStatusEl)
  coverInfoEl.appendChild(coverWakeEl)

  const leaveBtn = document.createElement('button')
  leaveBtn.type = 'button'
  leaveBtn.className = 'talker-pocket-leave'
  leaveBtn.dataset.talker = 'pocket-leave'
  leaveBtn.textContent = _TALKER_POCKET_LEAVE_LABEL
  leaveBtn.setAttribute('aria-label', _TALKER_POCKET_LEAVE_ARIA)
  leaveBtn.setAttribute('_clickable', '')
  leaveBtn.setAttribute('data-haptic', 'off')

  cover.appendChild(coverInfoEl)
  cover.appendChild(leaveBtn)

  const readLeaveBtnRect = () => {
    if (typeof leaveBtn.getBoundingClientRect != 'function') return null
    const r = leaveBtn.getBoundingClientRect()
    return r && r.width > 0 && r.height > 0 ? r : null
  }

  const isInsideLeaveBtn = (x, y, rect = undefined) => {
    if (typeof x != 'number' || typeof y != 'number') return true
    const r = rect !== undefined ? rect : readLeaveBtnRect()
    if (!r) return true
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }

  function cancelPocketHoldTimer() {
    if (pocketHoldTimer == null && !pocketHoldLabelOn) return
    if (pocketHoldTimer != null) {
      clearTimeout(pocketHoldTimer)
      pocketHoldTimer = null
    }
    pocketHoldLabelOn = false
    if (leaveBtn.style) leaveBtn.style.minWidth = ''
    leaveBtn.textContent = _TALKER_POCKET_LEAVE_LABEL
    leaveBtn.className = 'talker-pocket-leave'
  }

  function cancelPocketHold() {
    cancelPocketHoldTimer()
    pocketHoldActive = false
    pocketHoldSource = null
    pocketHoldPointerId = null
    pocketHoldTouchId = null
    pocketStartX = null
    pocketStartY = null
  }

  function exitPocketMode() {
    cancelPocketHold()
    if (!pocketOn) return
    pocketOn = false
    if (!isMediaActive()) {
      teardownMediaSession()
      if (tickAudioPlayId != null) {
        tickAudioPlayId = null
        stopAudio()
      }
      if (self.state.open && self.state.phase === 'waiting') {
        if (pauseForHidden()) stopWaitTick()
        else if (isSoundsOn() && !isMediaSwitchOn() && waitTickTimer == null) startWaitTick()
      }
    }
    render()
  }

  function startPocketHold(source, x = null, y = null, pointerId = null, touchId = null) {
    if (self.disposed || !_talker_live() || !isPocketActive() || pocketHoldActive) return
    const rect = readLeaveBtnRect()
    if (!isInsideLeaveBtn(x, y, rect)) return
    pocketHoldActive = true
    pocketHoldSource = source
    pocketHoldPointerId = pointerId
    pocketHoldTouchId = touchId
    pocketStartX = typeof x == 'number' && Number.isFinite(x) ? x : null
    pocketStartY = typeof y == 'number' && Number.isFinite(y) ? y : null
    if (rect && leaveBtn.style) leaveBtn.style.minWidth = `${rect.width}px`
    pocketHoldLabelOn = true
    leaveBtn.textContent = _TALKER_POCKET_HOLDING_LABEL
    leaveBtn.className = 'talker-pocket-leave holding'
    pocketHoldTimer = setTimeout(() => {
      pocketHoldTimer = null
      if (!pocketHoldActive || self.disposed || !_talker_live() || !isPocketActive()) {
        cancelPocketHold()
        return
      }
      exitPocketMode()
    }, _TALKER_POCKET_HOLD_MS)
  }

  function movePocketHold(x, y) {
    if (!pocketHoldActive || self.disposed || !_talker_live() || !isPocketActive()) return
    if (typeof x != 'number' || typeof y != 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return
    const hasStart = pocketStartX != null && pocketStartY != null
    const dx = hasStart ? x - pocketStartX : 0
    const dy = hasStart ? pocketStartY - y : 0
    if (pocketHoldTimer != null) {
      if ((hasStart && Math.hypot(dx, dy) > _TALKER_POCKET_HOLD_SLOP_PX) || !isInsideLeaveBtn(x, y)) {
        cancelPocketHoldTimer()
      }
    }
    if (hasStart && dy >= _TALKER_POCKET_SWIPE_PX) {
      exitPocketMode()
    }
  }

  const findTouch = (list, id) => {
    if (!list || !list.length) return null
    if (id == null) return list[0]
    for (let i = 0; i < list.length; i++) {
      if (list[i]?.identifier === id) return list[i]
    }
    return null
  }

  const handlePocketMove = (e, type) => {
    if (type === 'pointermove') {
      if (pocketHoldSource === 'pointer') {
        if (pocketHoldPointerId != null && e.pointerId != null && e.pointerId !== pocketHoldPointerId) return
        movePocketHold(e.clientX, e.clientY)
      }
    } else if (type === 'touchmove') {
      if (pocketHoldSource === 'touch') {
        const t = findTouch(e.touches, pocketHoldTouchId) ?? findTouch(e.changedTouches, pocketHoldTouchId)
        if (t) movePocketHold(t.clientX, t.clientY)
      }
    } else if (type === 'mousemove') {
      if (pocketHoldSource === 'mouse') movePocketHold(e.clientX, e.clientY)
    }
  }

  const handlePocketEnd = (e, type) => {
    if (type === 'pointerup' || type === 'pointercancel') {
      if (pocketHoldSource === 'pointer') {
        if (pocketHoldPointerId != null && e.pointerId != null && e.pointerId !== pocketHoldPointerId) return
        cancelPocketHold()
      }
    } else if (type === 'touchend') {
      if (pocketHoldSource === 'touch') {
        if (pocketHoldTouchId == null || !e.changedTouches || findTouch(e.changedTouches, pocketHoldTouchId)) {
          cancelPocketHold()
        }
      }
    } else if (type === 'touchcancel') {
      if (pocketHoldSource === 'touch' || pocketHoldSource === 'pointer') cancelPocketHold()
    } else if (type === 'mouseup') {
      if (pocketHoldSource === 'mouse') cancelPocketHold()
    }
  }

  const makePocketSwallow = type => e => {
    e.preventDefault()
    e.stopPropagation()
    if (!pocketHoldActive) return
    if (type === 'pointermove' || type === 'touchmove' || type === 'mousemove') {
      handlePocketMove(e, type)
    } else if (
      type === 'pointerup' ||
      type === 'pointercancel' ||
      type === 'touchend' ||
      type === 'touchcancel' ||
      type === 'mouseup'
    ) {
      handlePocketEnd(e, type)
    }
  }
  for (const ev of _TALKER_POCKET_SWALLOW_EVENTS) {
    cover.addEventListener(ev, makePocketSwallow(ev), { passive: false })
  }

  leaveBtn.addEventListener(
    'pointerdown',
    e => {
      e.preventDefault()
      e.stopPropagation()
      if (e.pointerType === 'mouse' && typeof e.button == 'number' && e.button !== 0) return
      if (e.isPrimary === false) return
      if (pocketHoldActive) cancelPocketHold()
      startPocketHold('pointer', e.clientX, e.clientY, e.pointerId ?? null, null)
    },
    { passive: false }
  )
  leaveBtn.addEventListener(
    'pointerleave',
    e => {
      e.preventDefault()
      e.stopPropagation()
      if (!pocketHoldActive || pocketHoldSource !== 'pointer') return
      if (pocketHoldPointerId != null && e.pointerId != null && e.pointerId !== pocketHoldPointerId) return
      cancelPocketHoldTimer()
    },
    { passive: false }
  )
  leaveBtn.addEventListener(
    'touchstart',
    e => {
      e.preventDefault()
      e.stopPropagation()
      if (
        (pocketHoldActive && pocketHoldSource === 'pointer') ||
        (e.touches && e.touches.length > 1) ||
        (e.changedTouches && e.changedTouches.length > 1)
      ) {
        return
      }
      if (pocketHoldActive) cancelPocketHold()
      const t = e.changedTouches?.[0] ?? e.touches?.[0] ?? null
      startPocketHold('touch', t?.clientX, t?.clientY, null, t?.identifier ?? null)
    },
    { passive: false }
  )
  leaveBtn.addEventListener(
    'mousedown',
    e => {
      e.preventDefault()
      e.stopPropagation()
      if (pocketHoldActive && pocketHoldSource !== 'mouse') return
      if (typeof e.button == 'number' && e.button !== 0) return
      if (pocketHoldActive) cancelPocketHold()
      startPocketHold('mouse', e.clientX, e.clientY, null, null)
    },
    { passive: false }
  )
  leaveBtn.addEventListener(
    'mouseleave',
    e => {
      e.preventDefault()
      e.stopPropagation()
      if (pocketHoldActive && pocketHoldSource === 'mouse') cancelPocketHoldTimer()
    },
    { passive: false }
  )
  for (const ev of [
    'pointermove',
    'pointerup',
    'pointercancel',
    'touchmove',
    'touchend',
    'touchcancel',
    'mousemove',
    'mouseup',
    'click',
    'dblclick',
    'auxclick',
    'wheel',
    'contextmenu',
    'selectstart',
    'dragstart',
  ]) {
    leaveBtn.addEventListener(ev, makePocketSwallow(ev), { passive: false })
  }

  const audio = document.createElement('audio')
  audio.playsInline = true
  audio.setAttribute('playsinline', '')
  audio.preload = 'auto'
  const onAudioPlay = () => {
    if (
      audio.muted ||
      activeRead?.playId === audioGen ||
      tickAudioPlayId === audioGen ||
      statusAudioPlayId === audioGen
    ) {
      return
    }
    try {
      audio.pause()
    } catch {}
  }
  if (typeof audio.addEventListener == 'function') {
    audio.addEventListener('play', onAudioPlay)
  }

  const stopProp = e => e.stopPropagation()
  const preventTake = e => {
    e.preventDefault()
    e.stopPropagation()
  }
  const isNodeInOwnUi = node => {
    if (!node || node === window || node === document) return false
    if (pillHost.drawn && typeof pillHost.owns == 'function') {
      try {
        if (pillHost.owns(node)) return true
      } catch {}
    }
    for (const root of [panel, launcher, cover]) {
      if (!root) continue
      if (node === root) return true
      if (typeof root.contains == 'function') {
        try {
          if (root.contains(node)) return true
        } catch {}
      }
      let cur = node
      while (cur) {
        if (cur === root) return true
        const next = cur.parentNode ?? cur.parent ?? null
        if (!next || next === cur) break
        cur = next
      }
    }
    return false
  }
  const isSelectionInOwnUi = () => {
    try {
      const sel = typeof window.getSelection == 'function' ? window.getSelection() : null
      if (!sel || sel.isCollapsed) return false
      if (isNodeInOwnUi(sel.anchorNode) || isNodeInOwnUi(sel.focusNode)) return true
      if (typeof sel.rangeCount == 'number' && sel.rangeCount > 0 && typeof sel.getRangeAt == 'function') {
        const range = sel.getRangeAt(0)
        if (
          isNodeInOwnUi(range?.startContainer) ||
          isNodeInOwnUi(range?.endContainer) ||
          isNodeInOwnUi(range?.commonAncestorContainer)
        ) {
          return true
        }
      }
    } catch {
      return false
    }
    return false
  }
  const readSelectionQuote = () => {
    if (self.disposed || !_talker_live()) return ''
    if (isSelectionInOwnUi()) return ''
    let raw = ''
    try {
      const fn = window._selection_quote
      if (typeof fn != 'function') return ''
      raw = fn.call(window)
    } catch {
      return ''
    }
    return _talker_is_valid_quote(raw) ? raw : ''
  }
  for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'click']) {
    panel.addEventListener(ev, stopProp)
  }
  const openFromLauncher = () => {
    if (self.disposed || !_talker_live()) return
    if (self.state.phase === 'listening' || self.state.phase === 'waiting') {
      if (!self.state.open) {
        pocketOn = false
        cancelPocketHold()
        self.state = { ...self.state, open: true }
        render()
      }
      return
    }
    if (
      self.state.open ||
      !_talker_offer_pill({
        ownsHook: window._voice_talk === voiceTalk,
        readonly: !!window._readonly,
        sharedOrigin: _talker_is_shared_origin(),
        fixedShared: _talker_is_fixed_shared_view(),
      })
    ) {
      render()
      return
    }
    dispatch({ type: 'OPEN_IDLE', thread: readSelectedThread(self.state.thread) })
    if (self.state.open && isMediaActive()) startKeepaliveAudio()
  }
  function readSelectedThread(currentThread) {
    let picked = null
    try {
      const targetFn = window._voice_talk_target
      if (typeof targetFn == 'function') {
        const norm = _talker_norm_thread(targetFn())
        if (_talker_is_valid_thread(norm) || _talker_is_unnamed_thread(norm)) picked = norm
      }
    } catch {
      picked = null
    }
    if (picked) return picked
    if (currentThread?.unnamed === true) return null
    return currentThread ?? null
  }
  const threadStamp = t => (t ? `${_talker_thread_key(t)}|${t.name ?? ''}` : '')
  function syncSelectedTarget() {
    if (self.disposed || !_talker_live()) return
    const st = self.state
    if (!st.open || st.phase !== 'idle' || st.finalizing || st.draft || st.quote || st.newChat || (pendingPromptGen && pendingPromptGen === gen)) return
    const nextThread = readSelectedThread(st.thread)
    if (threadStamp(nextThread) !== threadStamp(st.thread)) {
      dispatch({ type: 'SET_THREAD', thread: nextThread })
      return
    }
    if ((readVoiceReady() || !!readCache) !== st.canPlay) render()
  }
  launcher.addEventListener('pointerdown', stopProp)
  launcher.addEventListener('mousedown', preventTake)
  launcher.addEventListener('touchstart', stopProp, { passive: true })
  launcher.addEventListener('contextmenu', preventTake)
  launcher.addEventListener('click', e => {
    e.preventDefault()
    e.stopPropagation()
    openFromLauncher()
  })
  launcher.addEventListener('keydown', e => {
    if (window._modal_visible?.()) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) openFromLauncher()
    }
  })
  launcher.addEventListener('keyup', e => {
    if (e.key === 'Enter' || e.key === ' ') e.stopPropagation()
  })

  function clearStatusAudioUrl() {
    if (!statusAudioUrl) return
    const prev = statusAudioUrl
    statusAudioUrl = null
    try {
      URL.revokeObjectURL(prev)
    } catch {}
  }

  function stopAudio() {
    audioGen++
    statusAudioPlayId = null
    tickAudioPlayId = null
    audio.onplaying = null
    audio.onwaiting = null
    audio.onstalled = null
    audio.onpause = null
    audio.onended = null
    audio.onerror = null
    audio.ontimeupdate = null
    audio.onseeked = null
    try {
      audio.pause()
      audio.currentTime = 0
    } catch {}
    clearStatusAudioUrl()
  }

  function readVoiceReady(ref = null) {
    try {
      return typeof window._voice_ready == 'function' && window._voice_ready(ref) === true
    } catch {
      return false
    }
  }

  function isScopeVisibleOnPage(el) {
    if (!_talker_is_connected_el(el)) return false
    try {
      const drawn = window._voice_section?.visible
      if (typeof drawn == 'function' && !drawn(el)) return false
    } catch {}
    try {
      if (typeof el.closest == 'function' && el.closest('[hidden]')) return false
      if (typeof el.getClientRects == 'function' && el.getClientRects().length === 0) return false
    } catch {}
    return true
  }

  function scheduleCanPlaySync() {
    Promise.resolve().then(() => {
      if (self.disposed || !_talker_live() || !self.state.open || self.state.phase !== 'idle' || self.state.draft) return
      const nextCanPlay = readVoiceReady() || !!readCache
      if (nextCanPlay !== self.state.canPlay) render()
    })
  }

  function clearReadCache() {
    if (!readCache) return
    const prev = readCache
    readCache = null
    try {
      URL.revokeObjectURL(prev.blobUrl)
    } catch {}
  }

  function setReadCache(entry) {
    if (readCache && readCache.blobUrl !== entry?.blobUrl) clearReadCache()
    readCache = entry
  }

  function syncDimMarks(el, keep) {
    try {
      // app search marks carry class `highlight` and no other handle
      for (const m of el?.querySelectorAll?.(':is(mark, span.highlight):not(:scope mark *)') ?? []) {
        if (keep?.length && !keep.some(r => typeof r.intersectsNode != 'function' || r.intersectsNode(m))) m.setAttribute(_TALKER_DIM_MARK_ATTR, '')
        else m.removeAttribute(_TALKER_DIM_MARK_ATTR)
      }
    } catch {}
  }

  function clearDimLit() {
    if (!dimmedLitEls.length) return
    const prev = dimmedLitEls
    dimmedLitEls = []
    for (const el of prev) {
      try {
        el.removeAttribute(_TALKER_LIT_ATTR)
      } catch {}
    }
  }

  function syncDimLit(scope, nextEls) {
    const next = new Set(nextEls ?? [])
    const prev = dimmedLitEls
    dimmedLitEls = []
    for (const el of prev) {
      if (!next.has(el)) {
        try {
          el.removeAttribute(_TALKER_LIT_ATTR)
        } catch {}
      }
    }
    for (const el of next) {
      try {
        if (scope && el && el !== scope) {
          if (el.getAttribute?.(_TALKER_LIT_ATTR) == null) el.setAttribute(_TALKER_LIT_ATTR, '')
          dimmedLitEls.push(el)
        }
      } catch {}
    }
  }

  function clearReadHighlight() {
    try {
      if (typeof CSS != 'undefined' && CSS && CSS.highlights && typeof CSS.highlights.delete == 'function') {
        CSS.highlights.delete(_TALKER_HL_DIM)
        CSS.highlights.delete(_TALKER_HL_SOFT)
      }
    } catch {}
    clearDimLit()
    if (dimmedEl) {
      syncDimMarks(dimmedEl, null)
      try {
        dimmedEl.removeAttribute(_TALKER_DIM_ATTR)
      } catch {}
      dimmedEl = null
    }
  }

  function clearReadActiveClass() {
    if (!activeVoiceEl) return
    const el = activeVoiceEl
    activeVoiceEl = null
    try {
      el.classList?.remove?.(_TALKER_ACTIVE_CLASS)
    } catch {}
  }

  function setReadActiveClass(el) {
    if (activeVoiceEl && activeVoiceEl !== el) clearReadActiveClass()
    if (!el || !_talker_is_connected_el(el)) return
    try {
      el.classList?.add?.(_TALKER_ACTIVE_CLASS)
      activeVoiceEl = el
    } catch {}
  }

  function clearReadWait() {
    if (!waitingVoiceEl) return
    const el = waitingVoiceEl
    waitingVoiceEl = null
    try {
      el.removeAttribute(_TALKER_WAIT_ATTR)
    } catch {}
  }

  function setReadWait(el) {
    if (waitingVoiceEl && waitingVoiceEl !== el) clearReadWait()
    try {
      if (!el || !_talker_is_connected_el(el)) return
      el.setAttribute(_TALKER_WAIT_ATTR, '')
      waitingVoiceEl = el
    } catch {}
  }

  function applyReadDim(scope, dimRanges, softDim, keepRanges = [], litHosts = []) {
    if (dimmedEl && dimmedEl !== scope) {
      clearDimLit()
      syncDimMarks(dimmedEl, null)
      try {
        dimmedEl.removeAttribute(_TALKER_DIM_ATTR)
      } catch {}
      dimmedEl = null
    }
    if (_talker_has_highlights() && scope && _talker_is_connected_el(scope) && dimRanges.length) {
      const hlName = softDim ? _TALKER_HL_SOFT : _TALKER_HL_DIM
      const otherHl = softDim ? _TALKER_HL_DIM : _TALKER_HL_SOFT
      try {
        CSS.highlights.delete(otherHl)
        CSS.highlights.set(hlName, new Highlight(...dimRanges))
        // a workaround for an iPhone, where old dim paint stayed on text that had left the ranges
        // (cause not established): a style cycle on the frame after the new ranges; the read can lay out
        scope.removeAttribute(_TALKER_DIM_ATTR)
        syncDimMarks(scope, keepRanges)
        syncDimLit(scope, litHosts)
        void scope.offsetWidth
        scope.setAttribute(_TALKER_DIM_ATTR, softDim ? 'soft' : 'hard')
        dimmedEl = scope
        return true
      } catch {
        syncDimMarks(scope, null)
        clearReadHighlight()
        return false
      }
    }
    clearReadHighlight()
    return false
  }

  function readPanelTopBound() {
    const vh = Number(window.innerHeight)
    if (!panel.hidden && typeof panel.getBoundingClientRect == 'function') {
      try {
        const r = panel.getBoundingClientRect()
        if (r?.height > 0 && r.top > 0 && (!(vh > 0) || (r.top < vh && r.bottom > vh * 0.5))) return r.top
      } catch {}
    }
    if (panel.hidden && pillHost.drawn && pillHost.height > 0 && vh > pillHost.height) {
      return vh - pillHost.height
    }
    return null
  }

  function detachReadScrollGuard() {
    const g = readScrollGuard
    if (!g) return
    readScrollGuard = null
    for (const [type, fn] of g.entries) {
      try { window.removeEventListener?.(type, fn, g.opts) } catch {}
    }
  }

  function attachReadScrollGuard() {
    detachReadScrollGuard()
    const g = { fingerDown: false, manualAt: null, opts: { capture: true, passive: true }, entries: [] }
    const hasOutsideTouch = touches => {
      if (!touches || typeof touches.length != 'number') return null
      for (let i = 0; i < touches.length; i++) if (!isNodeInOwnUi(touches[i]?.target)) return true
      return false
    }
    const noteInput = () => { g.manualAt = readClockNowMs() }
    const onInput = e => { if (!isNodeInOwnUi(e?.target)) noteInput() }
    const onKey = e => { if ((e?.key !== 'Enter' && e?.key !== ' ') || !isNodeInOwnUi(e?.target)) noteInput() }
    const onTouchStart = e => {
      const out = hasOutsideTouch(e?.touches)
      g.fingerDown = out !== null ? out : !isNodeInOwnUi(e?.target)
      onInput(e)
    }
    const onTouchEnd = e => {
      const out = hasOutsideTouch(e?.touches)
      g.fingerDown = out !== null ? out : false
      if (e?.type === 'touchend') onInput(e)
    }
    g.entries = [
      ['pointerdown', onInput],
      ['touchstart', onTouchStart],
      ['touchmove', onInput],
      ['touchend', onTouchEnd],
      ['touchcancel', onTouchEnd],
      ['wheel', noteInput],
      ['keydown', onKey],
    ]
    for (const [type, fn] of g.entries) {
      try { window.addEventListener?.(type, fn, g.opts) } catch {}
    }
    readScrollGuard = g
  }

  function canAutoScrollRead() {
    const g = readScrollGuard
    if (!g) return true
    if (g.fingerDown) return false
    return g.manualAt == null || readClockNowMs() - g.manualAt >= _TALKER_VOICE_MANUAL_SCROLL_MS || readClockNowMs() < g.manualAt
  }

  function setReadHint(nextHint) {
    const h = typeof nextHint == 'string' ? nextHint : ''
    if (self.state.phase !== 'reading' || self.state.readHint === h) return
    dispatch({ type: 'READ_HINT', readHint: h })
  }

  function createReadCueSync(
    scope,
    cues,
    { softDim = false, autoScroll = true, canScroll = null, getPanelTop = null } = {}
  ) {
    if (!scope || !_talker_is_connected_el(scope) || !_talker_has_highlights() || !Array.isArray(cues) || !cues.length) {
      return null
    }
    const wantHint = !softDim
    let idx, resolved, nodeLens
    const reindex = () => {
      idx = _talker_voice_index_text(scope)
      nodeLens = new Map()
      for (const n of idx.nodes) if (n && !nodeLens.has(n)) nodeLens.set(n, n.nodeValue?.length ?? -1)
      let cursor = 0
      resolved = []
      for (const cue of cues) {
        if (!cue || cue.clear) {
          resolved.push({ clear: true, items: [] })
          continue
        }
        const quotes = Array.isArray(cue.quotes) && cue.quotes.length ? cue.quotes : cue.quote ? [cue.quote] : []
        const items = []
        for (const q of quotes) {
          const hit = _talker_voice_find_quote(idx, q, cursor)
          if (hit) {
            cursor = hit.end
            items.push({ quote: q, range: hit.range, start: hit.start, end: hit.end, text: wantHint ? _talker_voice_span_text(idx, hit.start, hit.end) : '' })
          } else {
            items.push({ quote: q, range: null, start: 0, end: 0, text: '' })
          }
        }
        resolved.push({ clear: false, items })
      }
    }
    const ensureIndex = () => {
      if (!_talker_is_connected_el(scope)) return false
      for (const [n, len] of nodeLens) {
        if (n.isConnected === false || (n.nodeValue?.length ?? -1) !== len) {
          reindex()
          return true
        }
      }
      return false
    }
    reindex()
    const liveFor = cueIdx => {
      const entry = resolved[cueIdx]
      if (!entry || entry.clear) return { clear: true, ranges: [], spans: [], found: [], missing: [] }
      const connected = _talker_is_connected_el(scope)
      const ranges = []
      const spans = []
      const found = []
      const missing = []
      for (const it of entry.items) {
        let ok = false
        if (connected && it.range) {
          try {
            ok =
              it.range.startContainer?.isConnected !== false &&
              it.range.endContainer?.isConnected !== false &&
              (typeof it.range.getClientRects != 'function' || it.range.getClientRects().length > 0)
          } catch {
            ok = false
          }
        }
        if (ok) {
          ranges.push(it.range)
          spans.push(it)
          found.push(it.text)
        } else {
          missing.push(it.quote)
        }
      }
      return { clear: false, ranges, spans, found, missing }
    }
    const scrollFirst = ranges => {
      if (!autoScroll || !ranges.length) return false
      if (typeof canScroll == 'function' && !canScroll()) return false
      const panelTop = typeof getPanelTop == 'function' ? getPanelTop() : null
      return _talker_voice_scroll_range(ranges[0], { panelTop })
    }
    return {
      ensureIndex,
      paint(cueIdx) {
        const cue = cues[cueIdx]
        if (!cue) {
          clearReadHighlight()
          return { count: 0, hint: _TALKER_VOICE_HINT_BEFORE }
        }
        if (cue.clear) {
          clearReadHighlight()
          return { count: 0, hint: _TALKER_VOICE_HINT_CLEARED }
        }
        const live = liveFor(cueIdx)
        const hint = wantHint ? _talker_voice_format_hint({ clear: false, found: live.found, missing: live.missing }) : ''
        if (!live.ranges.length) {
          clearReadHighlight()
          return { count: 0, hint }
        }
        const dimRanges = _talker_voice_complement_ranges(scope, live.ranges, idx)
        const litHosts = _talker_voice_lit_hosts(scope, live.spans, idx)
        applyReadDim(scope, dimRanges, softDim, live.ranges, litHosts)
        scrollFirst(live.ranges)
        return { count: live.ranges.length, hint }
      },
      scrollCue(cueIdx) {
        const cue = cues[cueIdx]
        if (!cue || cue.clear) return false
        const live = liveFor(cueIdx)
        return scrollFirst(live.ranges)
      },
    }
  }

  const readClockNowMs = () => Date.now()

  function createReadClock() {
    return {
      anchorAudio: 0,
      anchorWall: readClockNowMs(),
      running: false,
      pendingSeek: null,
      maxCueIdx: -1,
    }
  }

  function readClockPos(read, now = readClockNowMs()) {
    const c = read?.clock
    if (!c) return 0
    let pos = c.anchorAudio
    if (c.running) {
      pos += Math.max(0, (now - c.anchorWall) / 1000)
    }
    if (!Number.isFinite(pos) || pos < 0) pos = 0
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : read.duration
    if (dur > 0 && pos > dur) pos = dur
    return pos
  }

  function anchorReadClock(read, audioPos, running, now = readClockNowMs()) {
    if (!read?.clock) return
    const safePos = Number.isFinite(audioPos) && audioPos >= 0 ? audioPos : 0
    read.clock.anchorAudio = safePos
    read.clock.anchorWall = now
    read.clock.running = !!running
  }

  function stopReadTicker(read) {
    if (read && read.tickTimer != null) {
      clearInterval(read.tickTimer)
      read.tickTimer = null
    }
  }

  function startReadTicker(read) {
    if (!read || activeRead !== read || self.disposed || !_talker_live()) return
    if (read.tickTimer != null) return
    read.tickTimer = setInterval(() => {
      if (activeRead !== read || self.disposed || !_talker_live()) {
        stopReadTicker(read)
        return
      }
      if (self.state.phase !== 'reading' || self.state.readStage !== 'playing' || !read.clock?.running) {
        stopReadTicker(read)
        return
      }
      syncReadCue(read, readClockPos(read), { monotonic: true, lightFirst: read.isDirect })
    }, _TALKER_VOICE_TICK_MS)
  }

  function cueIndexAt(cues, posSec, { lightFirst = false } = {}) {
    if (!Array.isArray(cues) || !cues.length) return -1
    const pos = Math.max(0, Number(posSec) || 0)
    let activeIdx = -1
    for (let i = 0; i < cues.length; i++) {
      if ((Number(cues[i].at) || 0) <= pos + 0.025) activeIdx = i
      else break
    }
    if (activeIdx < 0 && lightFirst) return 0
    return activeIdx
  }

  const buildReadCueSync = r =>
    createReadCueSync(r.scope, r.cues, { softDim: r.isDirect, autoScroll: !r.isDirect, canScroll: canAutoScrollRead, getPanelTop: readPanelTopBound })
  const awayHint = r =>
    !r.isDirect && _talker_has_highlights() && r.cues.length > 0 &&
    (r.hadScope || (!!r.targetItem?.id && typeof r.sectionValue == 'string' && typeof window._voice_section == 'function'))
  const detachReadScope = r => {
    if (!r.scope && !r.cueSync) return
    r.scope = r.cueSync = null
    clearReadHighlight(); clearReadActiveClass(); clearReadWait()
  }
  function ensureReadScope(read, { force = false } = {}) {
    const now = readClockNowMs()
    const due = force || read.lastProbeAt == null || now - read.lastProbeAt >= _TALKER_VOICE_REBIND_MS
    if (read.scope && (!_talker_is_connected_el(read.scope) || (due && !isScopeVisibleOnPage(read.scope)))) detachReadScope(read)
    if (read.scope) {
      if (due) read.lastProbeAt = now
      return false
    }
    const id = typeof read.targetItem?.id == 'string' && read.targetItem.id ? read.targetItem.id : null
    if (due && _talker_has_highlights() && read.cues.length && id && typeof read.sectionValue == 'string') {
      read.lastProbeAt = now
      let sec = null
      try { if (typeof window._voice_section == 'function') sec = window._voice_section(id, read.sectionValue) } catch {}
      const scope = _talker_voice_scope(sec)
      if (isScopeVisibleOnPage(scope)) {
        read.scope = scope; read.hadScope = true; setReadActiveClass(scope)
        read.cueSync = buildReadCueSync(read)
        return true
      }
    }
    return false
  }

  function syncReadCue(read, posSec, { monotonic = true, lightFirst = false, fromSeek = false } = {}) {
    if (!read || activeRead !== read || self.disposed || !_talker_live()) return
    if (!read.cues.length) {
      clearReadHighlight()
      return
    }
    let activeIdx = cueIndexAt(read.cues, posSec, { lightFirst })
    if (monotonic && activeIdx < read.clock.maxCueIdx) {
      activeIdx = read.clock.maxCueIdx
    }
    if (activeIdx > read.clock.maxCueIdx) {
      read.clock.maxCueIdx = activeIdx
    } else if (!monotonic) {
      read.clock.maxCueIdx = activeIdx
    }
    const cueChanged = activeIdx !== read.lastCueIdx
    const rebound = ensureReadScope(read, { force: cueChanged || fromSeek })
    if (!read.cueSync) {
      read.lastCueIdx = activeIdx
      clearReadHighlight()
      if (awayHint(read)) setReadHint(_TALKER_VOICE_HINT_AWAY)
      return
    }
    const rebuilt = !rebound && (cueChanged || fromSeek) && activeIdx >= 0 &&
      !read.cues[activeIdx]?.clear && read.cueSync.ensureIndex()
    if (cueChanged || rebound || rebuilt) {
      read.lastCueIdx = activeIdx
      if (activeIdx >= 0) {
        const res = read.cueSync.paint(activeIdx)
        if (!read.isDirect) setReadHint(res?.hint ?? '')
      } else {
        clearReadHighlight()
        if (!read.isDirect) setReadHint(_TALKER_VOICE_HINT_BEFORE)
      }
    } else if (fromSeek && activeIdx >= 0) {
      read.cueSync.scrollCue?.(activeIdx)
    }
  }

  function endReading({ outcome = 'resolve', status = '', dispatchState = true } = {}) {
    detachReadScrollGuard()
    const read = activeRead
    if (!read) {
      clearReadWait()
      clearReadHighlight()
      clearReadActiveClass()
      return
    }
    activeRead = null
    stopReadTicker(read)
    anchorReadClock(read, readClockPos(read), false)
    if (read.abortCtrl) {
      const ac = read.abortCtrl
      read.abortCtrl = null
      try {
        ac.abort()
      } catch {}
    }
    if (read.signal && read.onAbort) {
      try {
        read.signal.removeEventListener('abort', read.onAbort)
      } catch {}
    }
    stopAudio()
    clearReadWait()
    clearReadHighlight()
    clearReadActiveClass()
    if (dispatchState && !self.disposed && _talker_live() && self.state.phase === 'reading') {
      if (outcome === 'reject') {
        dispatch({ type: 'FAIL', status: status || 'Voice reading failed.' })
      } else if (status === '') {
        dispatch({ type: 'READ_DONE', status: '' })
      } else {
        dispatch({ type: 'STOP_READ', status })
      }
    }
    if (!read.settled) {
      read.settled = true
      if (outcome === 'reject') read.reject(new Error(status || 'Voice reading failed.'))
      else read.resolve()
      scheduleCanPlaySync()
    }
  }

  function startReadPlayback(read, entry) {
    if (activeRead !== read || self.disposed || !_talker_live()) return
    clearReadWait()
    stopStatusSpeech()
    stopAudio()
    const playId = audioGen
    read.playId = playId
    read.playOp = 0
    read.cues = entry.timedCues
    read.stopPoints = entry.stopPoints
    read.duration = entry.duration
    read.isDirect = !!entry.isDirect
    read.clock = createReadClock()
    read.tickTimer = null
    read.lastCueIdx = -2
    audio.muted = false
    audio.src = entry.blobUrl
    try {
      audio.currentTime = 0
    } catch {}
    audio.onplaying = () => {
      if (activeRead !== read || audioGen !== playId || self.disposed || !_talker_live()) return
      if (self.state.phase !== 'reading') return
      if (audio.paused === true || audio.ended === true) return
      if (self.state.readStage === 'paused') {
        dispatch({ type: 'READ_STAGE', readStage: 'playing', status: 'Playing...' })
        if (activeRead !== read) return
      } else if (self.state.readStage !== 'playing') {
        return
      }
      const now = readClockNowMs()
      const reported = Number.isFinite(audio.currentTime) ? audio.currentTime : 0
      if (read.clock.pendingSeek !== null) {
        if (Math.abs(reported - read.clock.pendingSeek) <= _TALKER_VOICE_SEEK_NEAR_SECS) {
          read.clock.pendingSeek = null
          anchorReadClock(read, reported, true, now)
        } else {
          anchorReadClock(read, read.clock.pendingSeek, true, now)
        }
      } else {
        anchorReadClock(read, reported, true, now)
      }
      startReadTicker(read)
      syncReadCue(read, readClockPos(read, now), { monotonic: true, lightFirst: read.isDirect })
    }
    audio.ontimeupdate = () => {
      if (activeRead !== read || audioGen !== playId || self.disposed || !_talker_live()) return
      const now = readClockNowMs()
      const reported = Number.isFinite(audio.currentTime) ? audio.currentTime : 0
      if (read.clock.pendingSeek !== null) {
        const estNow = readClockPos(read, now)
        const nearTarget =
          Math.abs(reported - read.clock.pendingSeek) <= _TALKER_VOICE_SEEK_NEAR_SECS ||
          (read.clock.running && Math.abs(reported - estNow) <= _TALKER_VOICE_CLOCK_BACK_TOL_SECS)
        if (!nearTarget) return
        read.clock.pendingSeek = null
      }
      if (!read.clock.running) return
      const est = readClockPos(read, now)
      const delta = reported - est
      if (delta > 0 || delta < -_TALKER_VOICE_CLOCK_BACK_TOL_SECS) {
        anchorReadClock(read, reported, true, now)
      }
      syncReadCue(read, readClockPos(read, now), { monotonic: true, lightFirst: read.isDirect })
    }
    audio.onseeked = () => {
      if (activeRead !== read || audioGen !== playId || self.disposed || !_talker_live()) return
      const now = readClockNowMs()
      const reported = Number.isFinite(audio.currentTime) ? audio.currentTime : 0
      const hadPending = read.clock.pendingSeek !== null
      read.clock.pendingSeek = null
      const shouldRun =
        self.state.phase === 'reading' && self.state.readStage === 'playing' && audio.paused !== true && read.clock.running
      anchorReadClock(read, reported, shouldRun, now)
      if (shouldRun) startReadTicker(read)
      else stopReadTicker(read)
      syncReadCue(read, reported, { monotonic: hadPending, lightFirst: read.isDirect })
    }
    const onStallOrWait = () => {
      if (activeRead !== read || audioGen !== playId || self.disposed || !_talker_live()) return
      stopReadTicker(read)
      const reported = Number.isFinite(audio.currentTime) ? audio.currentTime : readClockPos(read)
      anchorReadClock(read, reported, false)
    }
    audio.onwaiting = onStallOrWait
    audio.onstalled = onStallOrWait
    audio.onpause = () => {
      if (activeRead !== read || audioGen !== playId || self.disposed || !_talker_live()) return
      if (self.state.phase !== 'reading' || self.state.readStage !== 'playing') return
      if (audio.paused === false) return
      if (audio.ended === true) return
      const curPos = readClockPos(read)
      const reported = Number.isFinite(audio.currentTime) ? audio.currentTime : curPos
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : read.duration
      if (dur > 0 && reported >= dur - 0.05) return
      stopReadTicker(read)
      anchorReadClock(read, reported, false)
      dispatch({ type: 'READ_STAGE', readStage: 'paused', status: 'Paused.' })
    }
    audio.onended = () => {
      if (activeRead !== read || audioGen !== playId || self.disposed || !_talker_live()) return
      stopReadTicker(read)
      anchorReadClock(read, read.duration || readClockPos(read), false)
      endReading({ outcome: 'resolve', status: '' })
      if (self.state.open && isMediaActive()) startKeepaliveAudio()
    }
    audio.onerror = () => {
      if (activeRead !== read || audioGen !== playId || self.disposed || !_talker_live()) return
      endReading({ outcome: 'reject', status: 'Could not play audio.' })
    }
    if (read.scope && !isScopeVisibleOnPage(read.scope)) detachReadScope(read)
    if (read.scope && !read.cueSync) {
      read.cueSync = buildReadCueSync(read)
      read.lastProbeAt = readClockNowMs()
    }
    if (!read.isDirect) ensureReadScope(read, { force: true })
    if (read.isDirect || !read.cues.length || !_talker_has_highlights()) detachReadScrollGuard()
    dispatch({
      type: 'START_READ',
      readStage: 'playing',
      readTarget: read.targetLabel,
      readLive: read.isLive,
      readHint: !read.isDirect && read.cueSync ? _TALKER_VOICE_HINT_BEFORE : awayHint(read) ? _TALKER_VOICE_HINT_AWAY : '',
      status: 'Playing...',
    })
    if (activeRead !== read) return
    if (read.isDirect) {
      syncReadCue(read, 0, { monotonic: false, lightFirst: true })
    } else {
      read.lastCueIdx = -1
      read.clock.maxCueIdx = -1
      clearReadHighlight()
    }
    const playOp = ++read.playOp
    try {
      const p = audio.play()
      if (p && typeof p.catch == 'function') {
        p.catch(err => {
          if (activeRead !== read || audioGen !== playId || read.playOp !== playOp || self.disposed || !_talker_live()) return
          if (err?.name === 'AbortError' && (audio.paused === true || self.state.readStage !== 'playing')) return
          endReading({ outcome: 'reject', status: _TALKER_VOICE_PLAY_BLOCKED_MSG })
        })
      }
    } catch {
      endReading({ outcome: 'reject', status: _TALKER_VOICE_PLAY_BLOCKED_MSG })
      return
    }
    if (self.state.open && isMediaActive()) setMediaPlaybackPlaying()
  }

  async function runReadingPipeline(read, opts) {
    let xaiKey = opts.xaiKey
    let geminiKey = opts.geminiKey || ''
    const { isDirect, voiceReply, prompt, model, cacheKey } = opts
    const isStale = () =>
      activeRead !== read || self.disposed || !_talker_live() || !!read.abortCtrl?.signal?.aborted
    const liveSecrets = () => [...new Set([..._talker_secret_values(), xaiKey, geminiKey].filter(Boolean))]
    let startedPlayback = false
    try {
      let spoken = ''
      let rawCues = []
      let rawSource = ''
      if (isDirect) {
        rawSource = voiceReply.rawReply
        spoken = voiceReply.spoken
        rawCues = _talker_voice_sentence_cues(spoken)
      } else {
        const secrets = liveSecrets()
        if (_talker_contains_key(prompt, secrets) || _talker_contains_key(model, secrets)) {
          endReading({ outcome: 'reject', status: 'Not sent: text matched a saved API key.' })
          return
        }
        let chatResp
        let chatObj
        let readingChat = false
        try {
          const geminiUrl = _TALKER_GEMINI_API_BASE + model + ':generateContent'
          chatResp = await fetch(geminiUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': geminiKey,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: {
                thinkingConfig: {
                  thinkingLevel: _TALKER_GEMINI_THINKING_LEVEL,
                },
              },
            }),
            ...(read.abortCtrl ? { signal: read.abortCtrl.signal } : {}),
          })
          if (isStale()) return
          if (!chatResp?.ok) {
            endReading({ outcome: 'reject', status: _talker_gemini_http_error(chatResp?.status) })
            return
          }
          readingChat = true
          chatObj = await chatResp.json()
        } catch {
          if (!isStale()) {
            endReading({ outcome: 'reject', status: readingChat ? 'Could not read summary.' : 'Summary request failed.' })
          }
          return
        }
        if (isStale()) return
        const extracted = _talker_gemini_extract_text(chatObj)
        if (!extracted.ok) {
          endReading({ outcome: 'reject', status: extracted.status })
          return
        }
        const rawScript = extracted.text
        rawSource = rawScript
        const parsed = _talker_voice_parse_script(rawScript)
        const capped = _talker_voice_cap_spoken(parsed.spoken, _TALKER_VOICE_MAX_SPOKEN)
        spoken = capped.text
        rawCues = capped.capped ? parsed.cues.filter(c => c.charIndex < capped.cutLen) : parsed.cues
        if (!spoken) {
          endReading({ outcome: 'reject', status: 'Nothing to speak.' })
          return
        }
        const postSecrets = liveSecrets()
        if (_talker_contains_key(rawScript, postSecrets) || _talker_contains_key(spoken, postSecrets) || _talker_contains_key(_talker_spoken_words(spoken).text, postSecrets)) {
          endReading({ outcome: 'reject', status: 'Not spoken: text matched a saved API key.' })
          return
        }
        dispatch({ type: 'READ_STAGE', readStage: 'synthesizing', status: 'Generating speech...' })
        if (isStale()) return
      }

      if (!spoken) {
        endReading({ outcome: 'reject', status: 'Nothing to speak.' })
        return
      }
      const tts = _talker_spoken_words(spoken, rawCues)
      const ttsSecrets = liveSecrets()
      if (_talker_contains_key(rawSource, ttsSecrets) || _talker_contains_key(spoken, ttsSecrets) || _talker_contains_key(tts.text, ttsSecrets)) {
        endReading({ outcome: 'reject', status: 'Not spoken: text matched a saved API key.' })
        return
      }
      let ttsResp
      let ttsObj
      let readingTts = false
      try {
        ttsResp = await fetch(_TALKER_XAI_TTS_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: 'Bearer ' + xaiKey,
          },
          body: JSON.stringify({
            text: tts.text,
            voice_id: _TALKER_XAI_VOICE,
            language: 'auto',
            with_timestamps: true,
            output_format: {
              codec: 'mp3',
              sample_rate: 24000,
              bit_rate: 128000,
            },
          }),
          ...(read.abortCtrl ? { signal: read.abortCtrl.signal } : {}),
        })
        if (isStale()) return
        if (!ttsResp?.ok) {
          endReading({ outcome: 'reject', status: _talker_xai_http_error(ttsResp?.status) })
          return
        }
        const ctype =
          typeof ttsResp.headers?.get == 'function' ? String(ttsResp.headers.get('content-type') || '').toLowerCase() : ''
        if (ctype && !ctype.includes('json')) {
          endReading({ outcome: 'reject', status: 'Could not read audio reply.' })
          return
        }
        readingTts = true
        ttsObj = await ttsResp.json()
      } catch {
        if (!isStale()) {
          endReading({ outcome: 'reject', status: readingTts ? 'Could not read audio reply.' : 'Speech request failed.' })
        }
        return
      }
      if (isStale()) return
      if (!ttsObj || typeof ttsObj != 'object' || typeof ttsObj.audio != 'string') {
        endReading({ outcome: 'reject', status: 'Could not read audio reply.' })
        return
      }
      const bytes = _talker_base64_to_bytes(ttsObj.audio)
      if (!bytes) {
        endReading({ outcome: 'reject', status: 'Could not read audio reply.' })
        return
      }
      if (bytes.length === 0) {
        endReading({ outcome: 'reject', status: 'Empty audio reply.' })
        return
      }
      const ts = ttsObj.audio_timestamps && typeof ttsObj.audio_timestamps == 'object' ? ttsObj.audio_timestamps : null
      const graphChars = Array.isArray(ts?.graph_chars) ? ts.graph_chars : []
      const graphTimes = Array.isArray(ts?.graph_times) ? ts.graph_times : []
      let duration = Number(ttsObj.duration)
      if (!Number.isFinite(duration) || duration <= 0) duration = 0
      if (duration <= 0 && graphTimes.length) {
        const last = graphTimes[graphTimes.length - 1]
        if (Array.isArray(last) && last.length >= 2) {
          const lastEnd = Number(last[1])
          if (Number.isFinite(lastEnd) && lastEnd > 0) duration = lastEnd
        }
      }
      const timedCues = _talker_voice_align_cues(tts.text, tts.cues, graphChars, graphTimes, duration)
        .map((c, i) => ({ ...c, charIndex: rawCues[i]?.charIndex ?? c.charIndex }))
      const stopPoints = _talker_voice_stop_points(timedCues, duration)
      const blob = new Blob([bytes], { type: 'audio/mpeg' })
      const blobUrl = URL.createObjectURL(blob)
      if (isStale()) {
        try {
          URL.revokeObjectURL(blobUrl)
        } catch {}
        return
      }
      const entry = {
        key: cacheKey,
        blobUrl,
        duration,
        timedCues,
        stopPoints,
        isDirect,
        scope: read.scope,
        targetLabel: read.targetLabel,
        targetItem: read.targetItem,
        sectionValue: read.sectionValue,
      }
      setReadCache(entry)
      startReadPlayback(read, entry)
      startedPlayback = true
    } catch {
      if (!isStale()) {
        endReading({ outcome: 'reject', status: 'Voice reading failed.' })
      }
    } finally {
      xaiKey = ''
      geminiKey = ''
      if (!startedPlayback && activeRead === read && !read.settled) {
        endReading({ outcome: 'resolve', status: 'Stopped.', dispatchState: false })
      }
    }
  }

  function stopStatusSpeech() {
    statusGen++
    statusFetching = false
    if (statusAbort) {
      const ac = statusAbort
      statusAbort = null
      try {
        ac.abort()
      } catch {}
    }
    const wasPlaying = statusAudioPlayId != null
    statusAudioPlayId = null
    if (wasPlaying) stopAudio()
    clearStatusAudioUrl()
  }

  // Must run synchronously inside a user tap handler on iOS WebKit so later async playback works.
  function unlockAudio() {
    stopAudio()
    const unlockId = audioGen
    audio.muted = true
    audio.src = _TALKER_SILENT_WAV
    try {
      const p = audio.play()
      if (p && typeof p.then == 'function') {
        p.then(
          () => {
            if (audioGen !== unlockId) return
            try {
              audio.pause()
              audio.currentTime = 0
            } catch {}
            audio.muted = false
          },
          () => {
            if (audioGen === unlockId) audio.muted = false
          }
        )
      } else {
        audio.muted = false
      }
    } catch {
      audio.muted = false
    }
  }

  function setEarbudsEnabled(next) {
    const wrote = _talker_write_bool_pref(_TALKER_EARBUDS_KEY, next)
    earbudsMemoryOnly = !wrote
    if (!wrote) earbudsFallback = next
  }

  function setMediaSwitchEnabled(next) {
    const wrote = _talker_write_bool_pref(_TALKER_MEDIA_KEY, next)
    mediaMemoryOnly = !wrote
    if (!wrote) mediaFallback = next
  }

  function isSoundsOn() {
    if (soundsMemoryOnly) return soundsFallback
    return _talker_read_sounds_enabled()
  }

  function isEarbudsOn() {
    if (earbudsMemoryOnly) return earbudsFallback
    return _talker_read_earbuds_enabled()
  }

  function isMediaSwitchOn() {
    if (mediaMemoryOnly) return mediaFallback
    return _talker_read_media_enabled()
  }

  function isPocketActive() {
    return pocketOn && self.state.open && !self.disposed && _talker_live() && !_talker_is_unavailable()
  }

  function isMediaActive() {
    return !isMediaSwitchOn() && _talker_has_media_session() && (isEarbudsOn() || isPocketActive())
  }

  function keepAliveInBackground() {
    return self.state.open && isMediaActive()
  }

  function pauseForHidden() {
    return document.visibilityState === 'hidden' && !keepAliveInBackground()
  }

  function unlockToneAudio() {
    if (!isSoundsOn()) return
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (typeof AudioCtx != 'function') return
    if (typeof AudioCtx.prototype?.createOscillator != 'function') return
    try {
      if (!toneCtx || toneCtx.state === 'closed') {
        toneCtx = new AudioCtx()
      }
      if (toneCtx.state && toneCtx.state !== 'running' && typeof toneCtx.resume == 'function') {
        const res = toneCtx.resume()
        if (res && typeof res.catch == 'function') res.catch(() => {})
      }
      toneUnlocked = true
    } catch {}
  }

  function resumeToneAudio() {
    if (!toneUnlocked || !toneCtx || !isSoundsOn()) return
    try {
      if (toneCtx.state && toneCtx.state !== 'running' && toneCtx.state !== 'closed' && typeof toneCtx.resume == 'function') {
        const res = toneCtx.resume()
        if (res && typeof res.catch == 'function') res.catch(() => {})
      }
    } catch {}
  }

  function closeToneAudio() {
    toneUnlocked = false
    if (!toneCtx) return
    const ctx = toneCtx
    toneCtx = null
    try {
      const res = ctx.close()
      if (res && typeof res.catch == 'function') res.catch(() => {})
    } catch {}
  }

  function playTone(kind) {
    if (self.disposed || !_talker_live()) return
    if (!toneUnlocked || !toneCtx || !isSoundsOn()) return
    if (toneCtx.state === 'closed') return
    _talker_play_tone_on(toneCtx, kind)
  }

  function stopWaitTick() {
    if (waitTickTimer != null) {
      clearTimeout(waitTickTimer)
      waitTickTimer = null
    }
    if (tickAudioPlayId != null) {
      tickAudioPlayId = null
      stopAudio()
    }
  }

  function setMediaPlaybackPlaying() {
    if (!_talker_has_media_session()) return
    try {
      navigator.mediaSession.playbackState = 'playing'
    } catch {}
  }

  function playWaitTickClip() {
    if (
      self.disposed ||
      !_talker_live() ||
      self.state.phase !== 'waiting' ||
      !isSoundsOn() ||
      isMediaSwitchOn() ||
      !isMediaActive()
    ) {
      return
    }
    // If the silent keepalive loop paused while it should play, restart it once per tick at most.
    if (self.state.open && keepaliveAudio && keepaliveAudio.paused === true) {
      startKeepaliveAudio()
    }
    if (statusAudioPlayId != null) return
    stopAudio()
    const playId = audioGen
    tickAudioPlayId = playId
    audio.muted = false
    audio.src = _talker_wait_tick_clip_url()
    try {
      audio.currentTime = 0
    } catch {}
    audio.onended = () => {
      if (audioGen !== playId) return
      if (tickAudioPlayId === playId) tickAudioPlayId = null
    }
    audio.onerror = () => {
      if (audioGen !== playId) return
      if (tickAudioPlayId === playId) tickAudioPlayId = null
    }
    try {
      const p = audio.play()
      if (p && typeof p.catch == 'function') {
        p.catch(() => {
          if (audioGen !== playId) return
          if (tickAudioPlayId === playId) tickAudioPlayId = null
        })
      }
    } catch {
      if (tickAudioPlayId === playId) tickAudioPlayId = null
    }
  }

  function startWaitTick() {
    stopWaitTick()
    if (
      self.disposed ||
      !_talker_live() ||
      self.state.phase !== 'waiting' ||
      pauseForHidden() ||
      !isSoundsOn() ||
      isMediaSwitchOn()
    ) {
      return
    }
    const tickGen = gen
    waitTickTimer = setTimeout(() => {
      waitTickTimer = null
      if (
        tickGen !== gen ||
        self.disposed ||
        !_talker_live() ||
        self.state.phase !== 'waiting' ||
        pauseForHidden() ||
        !isSoundsOn() ||
        isMediaSwitchOn()
      ) {
        return
      }
      if (self.state.phase === 'waiting' && !pauseForHidden() && isSoundsOn() && !isMediaSwitchOn()) startWaitTick()
      if (isMediaActive()) playWaitTickClip()
      else playTone('tick')
    }, _TALKER_WAIT_TICK_MS)
  }

  function startKeepaliveAudio({ force = false } = {}) {
    if (self.disposed || !_talker_live() || !self.state.open || !isMediaActive() || _talker_is_unavailable()) return
    const wantSrc = _talker_silent_loop_url()
    let srcChanged = false
    if (!keepaliveAudio) {
      const el = document.createElement('audio')
      el.playsInline = true
      el.setAttribute('playsinline', '')
      el.preload = 'auto'
      el.loop = true
      el.muted = false
      el.src = wantSrc
      keepaliveAudio = el
      srcChanged = true
    } else {
      keepaliveAudio.loop = true
      keepaliveAudio.muted = false
      if (keepaliveAudio.src !== wantSrc) {
        keepaliveAudio.src = wantSrc
        srcChanged = true
      }
    }
    if (!force && !srcChanged && keepaliveStarted && keepaliveAudio.paused !== true) return
    const el = keepaliveAudio
    if (force || srcChanged) {
      try {
        el.currentTime = 0
      } catch {}
    }
    keepaliveStarted = true
    try {
      const p = el.play()
      if (p && typeof p.catch == 'function') {
        p.catch(() => {
          if (keepaliveAudio === el) keepaliveStarted = false
        })
      }
    } catch {
      keepaliveStarted = false
    }
  }

  function stopKeepaliveAudio() {
    keepaliveStarted = false
    if (!keepaliveAudio) return
    const el = keepaliveAudio
    keepaliveAudio = null
    try {
      el.loop = false
      el.pause()
      el.currentTime = 0
      el.src = ''
      if (typeof el.removeAttribute == 'function') el.removeAttribute('src')
      if (typeof el.load == 'function') el.load()
    } catch {}
  }

  function teardownMediaSession() {
    if (mediaSessionActive) {
      mediaSessionActive = false
      if (_talker_has_media_session()) {
        for (const cmd of _TALKER_MEDIA_COMMANDS) {
          try {
            navigator.mediaSession.setActionHandler(cmd, null)
          } catch {}
        }
        try {
          navigator.mediaSession.metadata = null
        } catch {}
        try {
          navigator.mediaSession.playbackState = 'none'
        } catch {}
      }
    }
    stopKeepaliveAudio()
  }

  function stopStreamTracks(stream) {
    if (!stream) return
    const seen = new Set()
    for (const fn of ['getAudioTracks', 'getTracks']) {
      if (typeof stream[fn] != 'function') continue
      try {
        for (const track of stream[fn]() ?? []) {
          if (!track || seen.has(track)) continue
          seen.add(track)
          try {
            track.stop()
          } catch {}
        }
      } catch {}
    }
  }

  function handleMediaCommand(command) {
    if (self.disposed || !_talker_live() || !self.state.open || !isMediaActive()) return
    const visible = document.visibilityState !== 'hidden'
    const unavailable = _talker_is_unavailable()
    const ownsHook = window._voice_talk === voiceTalk
    const blocked = !!window._modal_visible?.() || unavailable || !ownsHook
    const action = blocked ? null : _talker_media_action(command, self.state)
    if (action && !(action === 'talk' && !visible)) {
      try {
        handleAction(action)
      } catch {}
    }
    if (!unavailable && ownsHook && self.state.open && isMediaActive()) {
      try {
        navigator.mediaSession.playbackState = 'playing'
      } catch {}
      if (command === 'pause') startKeepaliveAudio()
    }
    render()
  }

  function syncMediaSession() {
    const active = !self.disposed && _talker_live() && self.state.open && isMediaActive()
    if (!active) {
      teardownMediaSession()
      return
    }
    if (!mediaSessionActive) {
      mediaSessionActive = true
      for (const cmd of _TALKER_MEDIA_COMMANDS) {
        try {
          navigator.mediaSession.setActionHandler(cmd, () => handleMediaCommand(cmd))
        } catch {}
      }
      try {
        const MetaCtor =
          typeof window.MediaMetadata == 'function'
            ? window.MediaMetadata
            : typeof MediaMetadata == 'function'
              ? MediaMetadata
              : null
        navigator.mediaSession.metadata = MetaCtor ? new MetaCtor({ title: _TALKER_MEDIA_TITLE }) : { title: _TALKER_MEDIA_TITLE }
      } catch {}
      try {
        navigator.mediaSession.playbackState = 'playing'
      } catch {}
    }
  }

  function audioTracks(stream) {
    if (!stream) return []
    const fn =
      typeof stream.getAudioTracks == 'function'
        ? 'getAudioTracks'
        : typeof stream.getTracks == 'function'
          ? 'getTracks'
          : null
    if (!fn) return []
    try {
      return Array.from(stream[fn]() ?? []).filter(Boolean)
    } catch {
      return []
    }
  }

  function hasLiveTrack(stream) {
    const tracks = audioTracks(stream)
    if (!tracks.length) return false
    return tracks.every(t => (typeof t.readyState != 'string' || t.readyState === 'live') && t.muted !== true)
  }

  function captureSecrets(cap) {
    const live = _talker_secret_values()
    if (!cap || !Array.isArray(cap.turnKeys) || !cap.turnKeys.length) return live
    return [...new Set([...live, ...cap.turnKeys.filter(k => typeof k == 'string' && k.length > 0)])]
  }

  function isCompleteCapture(cap) {
    return (
      !cap.audioLost &&
      !cap.sendFailed &&
      !cap.trackEnded &&
      cap.finalizeSent === true &&
      cap.acc.sawFin === true &&
      cap.acc.finished === true &&
      cap.acc.interimText === ''
    )
  }

  function stopAudioInput(cap) {
    if (!cap) return
    cap.stoppingInput = true
    if (Array.isArray(cap.trackCleanups) && cap.trackCleanups.length) {
      const cleanups = cap.trackCleanups
      cap.trackCleanups = []
      for (const cleanup of cleanups) {
        try {
          cleanup()
        } catch {}
      }
    }
    if (cap.node) {
      try {
        if (cap.node.port) cap.node.port.onmessage = null
        if ('onaudioprocess' in cap.node) cap.node.onaudioprocess = null
        cap.node.disconnect()
      } catch {}
      cap.node = null
    }
    if (cap.source) {
      try {
        cap.source.disconnect()
      } catch {}
      cap.source = null
    }
    if (cap.gain) {
      try {
        cap.gain.disconnect()
      } catch {}
      cap.gain = null
    }
    if (cap.stream) {
      const stream = cap.stream
      cap.stream = null
      stopStreamTracks(stream)
    }
    if (cap.ctx) {
      const ctx = cap.ctx
      cap.ctx = null
      try {
        const res = ctx.close()
        if (res && typeof res.catch == 'function') res.catch(() => {})
      } catch {}
    }
  }

  const needsWakeLock = () =>
    !self.disposed &&
    _talker_live() &&
    self.state.open &&
    (self.state.phase !== 'idle' || isPocketActive()) &&
    document.visibilityState !== 'hidden'

  function releaseWakeLock() {
    wakeLockReqId++
    wakeLockPending = false
    const lock = wakeLock
    wakeLock = null
    if (!lock || typeof lock.release != 'function') return
    try {
      const p = lock.release()
      if (p && typeof p.catch == 'function') p.catch(() => {})
    } catch {}
  }

  function requestWakeLock({ force = false } = {}) {
    if (!needsWakeLock()) return
    if (!force && wakeLock && wakeLock.released !== true) return
    if (wakeLockPending) return
    const reqId = ++wakeLockReqId
    wakeLockPending = true
    try {
      const wl = typeof navigator != 'undefined' ? navigator.wakeLock : null
      if (!wl || typeof wl.request != 'function') {
        wakeLockPending = false
        return
      }
      const p = wl.request('screen')
      if (!p || typeof p.then != 'function') {
        wakeLockPending = false
        return
      }
      p.then(
        sentinel => {
          if (reqId !== wakeLockReqId) {
            if (sentinel && typeof sentinel == 'object') {
              try {
                const r = sentinel.release?.()
                if (r && typeof r.catch == 'function') r.catch(() => {})
              } catch {}
            }
            return
          }
          wakeLockPending = false
          if (!sentinel || typeof sentinel != 'object') {
            if (!self.disposed && _talker_live()) renderCover()
            return
          }
          if (!needsWakeLock()) {
            try {
              const r = sentinel.release?.()
              if (r && typeof r.catch == 'function') r.catch(() => {})
            } catch {}
            if (!self.disposed && _talker_live()) renderCover()
            return
          }
          const prev = wakeLock
          wakeLock = sentinel
          if (prev && prev !== sentinel && prev.released !== true && typeof prev.release == 'function') {
            try {
              const r = prev.release()
              if (r && typeof r.catch == 'function') r.catch(() => {})
            } catch {}
          }
          if (typeof sentinel.addEventListener == 'function') {
            try {
              sentinel.addEventListener('release', () => {
                if (wakeLock === sentinel) {
                  wakeLock = null
                  if (!self.disposed && _talker_live()) renderCover()
                }
              })
            } catch {}
          }
          if (!self.disposed && _talker_live()) renderCover()
        },
        () => {
          if (reqId !== wakeLockReqId) return
          wakeLockPending = false
          if (!self.disposed && _talker_live()) renderCover()
        }
      )
    } catch {
      if (reqId === wakeLockReqId) wakeLockPending = false
    }
  }

  function syncWakeLock({ force = false } = {}) {
    if (!needsWakeLock()) {
      wakeLockAttempted = false
      releaseWakeLock()
      return
    }
    if (!force && wakeLockAttempted) return
    wakeLockAttempted = true
    requestWakeLock({ force })
  }

  function extractCaptureDraft(cap) {
    if (!cap || !cap.acc) return { kind: 'none', text: '', quote: '' }
    const fullText = String(cap.acc.finalText ?? '') + String(cap.acc.interimText ?? '')
    const secrets = captureSecrets(cap)
    const fullSan = _talker_sanitize(fullText)
    const quote = _talker_is_valid_quote(cap.quote) ? cap.quote : ''
    if (
      _talker_contains_key(fullText, secrets) ||
      _talker_contains_key(fullSan, secrets) ||
      _talker_contains_key(quote, secrets)
    ) {
      return { kind: 'key', text: '', quote: '' }
    }
    const prep = cap.spokenSendPrep ?? _talker_prepare_clean(fullSan)
    if (!prep.ok || !prep.text) return { kind: 'none', text: '', quote: '' }
    if (_talker_contains_key(prep.text, secrets)) return { kind: 'key', text: '', quote: '' }
    return { kind: 'draft', text: prep.text, quote }
  }

  function teardownCapture(cap, { reclaimKeepalive = true } = {}) {
    if (!cap) return
    const wasDone = cap.done
    cap.done = true
    if (!needsWakeLock()) syncWakeLock()
    cap.spokenSendPrep = null
    cap.endedSegments = []
    cap.quote = ''
    cap.sonioxKey = ''
    if (Array.isArray(cap.turnKeys)) cap.turnKeys.length = 0
    cap.turnKeys = []
    if (cap.finalizeTimer != null) {
      clearTimeout(cap.finalizeTimer)
      cap.finalizeTimer = null
    }
    cap.pendingPcm = []
    cap.pendingBytes = 0
    cap.rawBuf = []
    cap.rawLen = 0
    stopAudioInput(cap)
    if (cap.ws) {
      const ws = cap.ws
      cap.ws = null
      ws.onopen = null
      ws.onmessage = null
      ws.onerror = null
      ws.onclose = null
      try {
        if (ws.readyState === 0 || ws.readyState === 1) ws.close()
      } catch {}
    }
    if (
      !wasDone &&
      reclaimKeepalive &&
      !self.disposed &&
      _talker_live() &&
      self.state.open &&
      isMediaActive() &&
      !_talker_is_unavailable()
    ) {
      startKeepaliveAudio({ force: true })
      setMediaPlaybackPlaying()
    }
  }

  function stopPoll() {
    if (pollTimer != null) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    pollFn = null
  }

  function stopActivity({ reclaimKeepalive = true } = {}) {
    if (activeRead) {
      endReading({ outcome: 'resolve', dispatchState: false })
    }
    if (capture) {
      teardownCapture(capture, { reclaimKeepalive })
      capture = null
    }
    pendingPromptGen = 0
    pendingLiveReply = null
    pendingLiveHandoff = null
    stopPoll()
    stopWaitTick()
    stopStatusSpeech()
    stopAudio()
  }

  function renderCover() {
    const active = isPocketActive()
    if (!active) {
      if (pocketHoldActive) cancelPocketHold()
      if (coverMounted) {
        cover.remove()
        coverMounted = false
      }
      coverPhaseEl.textContent = ''
      coverStatusEl.textContent = ''
      coverStatusEl.hidden = true
      coverWakeEl.textContent = ''
      coverWakeEl.hidden = true
      return
    }
    const st = self.state
    if (!coverMounted) {
      document.body.appendChild(cover)
      coverMounted = true
    }
    coverPhaseEl.textContent = st.phase === 'listening' ? _talker_listen_word(st) : _TALKER_PHASE_LABEL[st.phase] ?? 'Voice'
    coverStatusEl.hidden = !st.status
    coverStatusEl.textContent = st.status
    const showWakeWarn =
      document.visibilityState !== 'hidden' && !wakeLockPending && (!wakeLock || wakeLock.released === true)
    coverWakeEl.hidden = !showWakeWarn
    coverWakeEl.textContent = showWakeWarn ? _TALKER_POCKET_WAKE_WARN : ''
  }

  function onPillPress() {
    if (self.disposed || !_talker_live() || window._modal_visible?.()) return
    if (!self.state.open) {
      openFromLauncher()
      return
    }
    if (folded) {
      folded = false
      pendingReveal = false
      render()
      return
    }
    if (pocketOn || !pillHost.drawn) return
    folded = true
    pendingReveal = false
    transcriptOpen = false
    render()
  }

  function measurePanelHeight() {
    if (typeof panel.getBoundingClientRect == 'function') {
      const r = panel.getBoundingClientRect()
      if (r && Number.isFinite(r.height) && r.height > 0) return r.height
    }
    const oh = Number(panel.offsetHeight)
    return Number.isFinite(oh) && oh > 0 ? oh : 0
  }

  function measurePanelWidth() {
    if (!panel.hidden) {
      if (typeof panel.getBoundingClientRect == 'function') {
        const r = panel.getBoundingClientRect()
        if (r && Number.isFinite(r.width) && r.width > 0) return r.width
      }
      const cw = Number(panel.clientWidth || panel.offsetWidth)
      if (Number.isFinite(cw) && cw > 0) return cw
    }
    const iw = Number(window.innerWidth)
    return Number.isFinite(iw) && iw > 0 ? iw : 0
  }

  function syncWideFade() {
    if (panel.hidden || !wideMode || statusEl.hidden) return
    const mode = l2Body.dataset.mode || 'from'
    const inner = mode === 'run' ? l2Run : l2Text
    const bw = Number(l2Body.clientWidth || (typeof l2Body.getBoundingClientRect == 'function' ? l2Body.getBoundingClientRect().width : 0))
    const iw = Number(inner.scrollWidth || inner.offsetWidth || (typeof inner.getBoundingClientRect == 'function' ? inner.getBoundingClientRect().width : 0))
    const over = Number.isFinite(bw) && bw > 0 && Number.isFinite(iw) && iw > bw + 1
    l2Body.className = 'talker-l2-body' + (over ? (mode === 'run' ? ' fade-left' : ' fade-right') : '')
  }

  function syncSheetRect() {
    if (!sheetMounted || self.disposed || !self.state.open || folded || !pillHost.drawn) return
    const nextH = pillHost.height + measurePanelHeight() + 'px'
    if (sheet.style && sheet.style.height !== nextH) sheet.style.height = nextH
  }

  function syncPanelLayout() {
    if (self.disposed || !_talker_live() || !self.state.open || folded || panel.hidden) return
    const w = pillHost.drawn ? measurePanelWidth() : 0
    const nextWide = !!(pillHost.drawn && w >= _TALKER_ROW_MIN_W)
    const nextWords = !!(nextWide && w >= _TALKER_WORDS_MIN_W)
    wideMeasured = true
    if (nextWide !== wideMode || nextWords !== wideWords) {
      wideMode = nextWide
      wideWords = nextWords
      render()
      return
    }
    if (wideMode) syncWideFade()
    syncSheetRect()
  }

  function unmountSheet() {
    if (sheetObserver) {
      try {
        sheetObserver.disconnect()
      } catch {}
      sheetObserver = null
    }
    if (sheetMounted) {
      sheet.remove()
      sheetMounted = false
    }
    if (sheet.style) sheet.style.height = ''
  }

  function syncSheet() {
    const active = !self.disposed && _talker_live() && self.state.open && !folded && pillHost.drawn
    if (!active) {
      unmountSheet()
      return
    }
    if (!sheetMounted) {
      if (panel.parentNode === document.body && typeof document.body.insertBefore == 'function') {
        document.body.insertBefore(sheet, panel)
      } else {
        document.body.appendChild(sheet)
      }
      sheetMounted = true
      const RO =
        typeof window.ResizeObserver == 'function'
          ? window.ResizeObserver
          : typeof ResizeObserver == 'function'
            ? ResizeObserver
            : null
      if (RO) {
        try {
          sheetObserver = new RO(() => {
            syncPanelLayout()
          })
          sheetObserver.observe(panel)
        } catch {
          sheetObserver = null
        }
      }
    }
    syncSheetRect()
  }

  function onPillChange(info) {
    if (self.disposed) return
    const drawn = !!info?.drawn
    const rawH = Number(info?.height)
    const height = drawn && Number.isFinite(rawH) && rawH > 0 ? Math.min(400, Math.round(rawH)) : 0
    const glass = _talker_sanitize_glass(info?.glass)
    const layer = _talker_sanitize_layer(info?.layer)
    const owns = drawn && typeof info?.owns == 'function' ? info.owns : null
    const keyboard = !drawn && !!info?.keyboard
    const same =
      pillHost.drawn === drawn &&
      pillHost.height === height &&
      pillHost.layer === layer &&
      pillHost.keyboard === keyboard &&
      pillHost.glass.fill === glass.fill &&
      pillHost.glass.blur === glass.blur &&
      pillHost.glass.border === glass.border &&
      pillHost.glass.shadow === glass.shadow &&
      pillHost.glass.shadow_blur === glass.shadow_blur
    if (same) {
      pillHost.owns = owns
      return
    }
    wideMeasured = false
    pillHost = { drawn, height, glass, layer, owns, keyboard }
    if (_talker_live()) render()
  }

  function withdrawPill() {
    const prev = ownPill
    ownPill = null
    lastPillSig = ''
    wideMeasured = false
    pillHost = { drawn: false, height: 0, glass: pillHost.glass, layer: pillHost.layer, owns: null, keyboard: false }
    if (prev) prev.sheet = false
    if (prev && window._key_buttons_pill === prev) {
      delete window._key_buttons_pill
      try {
        if (!window._key_buttons?.disposed) window._key_buttons?.pill?.()
      } catch {}
    }
    unmountSheet()
  }

  function syncPill() {
    const canOffer =
      !self.disposed &&
      _talker_live() &&
      _talker_offer_pill({
        ownsHook: window._voice_talk === voiceTalk,
        readonly: !!window._readonly,
        sharedOrigin: _talker_is_shared_origin(),
        fixedShared: _talker_is_fixed_shared_view(),
      })
    if (!canOffer) {
      withdrawPill()
      return
    }
    const view = _talker_pill_view(self.state, { folded, drawn: pillHost.drawn, armed: isMediaActive() })
    const sig = `${view.on ? 1 : 0}|${view.sheet ? 1 : 0}|${view.tint}|${view.mark}|${view.icon}|${view.fill ? 1 : 0}|${view.label}|${view.title}`
    if (!ownPill) {
      ownPill = {
        name: 'voice',
        icon: view.icon,
        box: 16,
        fill: view.fill,
        label: view.label,
        title: view.title,
        on: view.on,
        sheet: view.sheet,
        tint: view.tint,
        mark: view.mark,
        press: onPillPress,
        change: onPillChange,
      }
    } else {
      ownPill.icon = view.icon
      ownPill.fill = view.fill
      ownPill.label = view.label
      ownPill.title = view.title
      ownPill.on = view.on
      ownPill.sheet = view.sheet
      ownPill.tint = view.tint
      ownPill.mark = view.mark
    }
    const hostMissing = window._key_buttons_pill !== ownPill
    if (hostMissing) window._key_buttons_pill = ownPill
    if (hostMissing || sig !== lastPillSig) {
      lastPillSig = sig
      try {
        if (!window._key_buttons?.disposed) window._key_buttons?.pill?.()
      } catch {}
    }
  }

  function render() {
    if (self.disposed || !_talker_live()) {
      withdrawPill()
      unmountSheet()
      pocketOn = false
      cancelPocketHold()
      if (coverMounted) {
        cover.remove()
        coverMounted = false
      }
      wakeLockAttempted = false
      releaseWakeLock()
      return
    }
    const st = self.state
    if (!st.open || _talker_is_unavailable()) {
      if (pocketOn || pocketHoldActive) {
        pocketOn = false
        cancelPocketHold()
      }
    }
    if (!st.open || (!pillHost.drawn && (!pillHost.keyboard || st.phase !== 'idle'))) {
      folded = false
      pendingReveal = false
    }
    syncPill()
    syncMediaSession()
    syncWakeLock()
    if (!st.open || !isSoundsOn()) closeToneAudio()
    const g = pillHost.glass
    const barH = pillHost.drawn ? pillHost.height : 44
    const sl = pillHost.layer
    const cssKey = `${g.fill}|${g.blur}|${g.border}|${g.shadow}|${g.shadow_blur}|${barH}|${sl}`
    if (cssKey !== renderedCssKey) {
      renderedCssKey = cssKey
      style.textContent = _talker_css(g, barH, sl)
    }
    if (panel.style) panel.style.bottom = pillHost.drawn ? barH + 'px' : ''
    const panelHidden = !st.open || folded
    panel.hidden = panelHidden
    launcher.hidden = !_talker_show_launcher(st, {
      ownsHook: window._voice_talk === voiceTalk,
      readonly: !!window._readonly,
      sharedOrigin: _talker_is_shared_origin(),
      fixedShared: _talker_is_fixed_shared_view(),
      pillDrawn: pillHost.drawn,
      keyboardUp: pillHost.keyboard,
    })
    renderCover()
    const clearStatusAttrs = () => {
      if (typeof statusEl.removeAttribute == 'function') {
        for (const a of ['role', 'tabindex', 'aria-expanded', 'aria-label', 'title']) statusEl.removeAttribute(a)
      }
      headEl.removeAttribute?.('data-haptic')
    }
    const clearTranscriptView = () => {
      reviewNoteEl.remove()
      reviewNoteEl.textContent = ''
      transcriptEl.hidden = true
      finalEl.textContent = ''
      interimEl.textContent = ''
    }
    const clearWideUi = () => {
      if (wideStatusMounted) {
        while (statusEl.firstChild) statusEl.removeChild(statusEl.firstChild)
        wideStatusMounted = false
      }
      clearStatusAttrs()
      if (typeof targetEl.removeAttribute == 'function') targetEl.removeAttribute('title')
      l2Final.textContent = ''
      l2Interim.textContent = ''
      l2Text.textContent = ''
      quoteEl.hidden = true
      l2Quote.hidden = true
      reviewable = false
      transcriptOpen = false
    }
    if (panelHidden) {
      panel.className = pillHost.drawn ? 'talker-panel docked' : 'talker-panel'
      wideMode = false
      wideWords = false
      wideMeasured = false
      unmountSheet()
      clearWideUi()
      clearTranscriptView()
      statusEl.className = 'talker-status'
      statusEl.hidden = true
      statusEl.textContent = ''
      return
    }
    if (!pillHost.drawn) {
      panel.className = 'talker-panel'
      wideMode = false
      wideWords = false
      wideMeasured = false
    } else if (!wideMeasured) {
      if (!panel.className.includes('docked')) panel.className = 'talker-panel docked'
      const panelW = measurePanelWidth()
      wideMode = panelW >= _TALKER_ROW_MIN_W
      wideWords = wideMode && panelW >= _TALKER_WORDS_MIN_W
      wideMeasured = true
    }
    if (!wideMode) {
      panel.className = pillHost.drawn ? 'talker-panel docked' : 'talker-panel'
      transcriptOpen = false
    }

    const fullTarget =
      st.phase === 'reading'
        ? st.readTarget || 'reading'
        : st.phase === 'waiting' && st.chatName
          ? st.chatName
          : st.thread && !st.newChat
            ? st.thread.unnamed === true
              ? 'unnamed item'
              : st.thread.name || st.thread.label || 'follow-up'
            : 'new chat'
    const nav = targetNav(st)
    targetEl.textContent = wideMode ? _talker_short_target(fullTarget) : fullTarget
    targetEl.className = nav ? 'talker-target tappable' : 'talker-target'
    targetEl.setAttribute?.('data-haptic', nav ? 'tap' : 'off')
    if (wideMode) targetEl.setAttribute('title', nav ? 'Go to ' + fullTarget : fullTarget)

    const hasQuote = _talker_is_valid_quote(st.quote)
    const quotePrefix = hasQuote ? '"' + st.quote + '" ' : ''
    const showHint =
      st.phase === 'reading' &&
      (st.readStage === 'playing' || st.readStage === 'paused') &&
      !!st.readHint &&
      (st.status === 'Playing...' || st.status === 'Paused.')
    const statusText = showHint ? st.readHint : st.status
    const isDraft = st.phase === 'idle' && !!st.draft
    const isDraftMismatch = isDraft && st.status === _TALKER_DRAFT_PARENT_CHANGED_MSG
    const isDraftInstruction =
      isDraft &&
      !!st.status &&
      st.status !== _TALKER_DRAFT_STOPPED_MSG &&
      st.status !== _TALKER_DRAFT_HIDDEN_MSG
    const [listenFinal, listenInterim] = st.phase === 'listening' ? _talker_listen_text(st) : ['', '']

    if (!wideMode) {
      clearWideUi()
      phaseEl.hidden = false
      phaseEl.className = 'talker-phase'
      phaseEl.textContent = st.phase === 'listening' ? _talker_listen_word(st) : _TALKER_PHASE_LABEL[st.phase] ?? 'Voice'
      if (st.phase === 'listening') {
        reviewNoteEl.remove()
        reviewNoteEl.textContent = ''
        transcriptEl.hidden = false
        finalEl.textContent = quotePrefix + listenFinal
        interimEl.textContent = listenInterim
      } else if (isDraft) {
        reviewNoteEl.remove()
        reviewNoteEl.textContent = ''
        transcriptEl.hidden = false
        finalEl.textContent = quotePrefix + st.draft
        interimEl.textContent = ''
      } else {
        clearTranscriptView()
      }
      statusEl.className = showHint ? 'talker-status talker-hint' : 'talker-status'
      statusEl.hidden = !statusText
      statusEl.textContent = statusText
    } else {
      const hasL2 = st.phase === 'listening' || isDraft || !!statusText
      reviewable = hasL2
      if (!reviewable) transcriptOpen = false
      panel.className =
        'talker-panel docked wide' +
        (wideWords ? ' wide-words' : '') +
        (st.phase === 'waiting' ? ' waiting' : '') +
        (!hasL2 ? ' one-line' : '') +
        (transcriptOpen ? ' review-open' : '')
      const stateWord =
        isDraftMismatch
          ? 'Item changed.'
          : isDraft
            ? 'Draft'
            : st.phase === 'listening'
              ? _talker_listen_word(st)
              : st.phase === 'idle'
                ? ''
                : _TALKER_PHASE_LABEL[st.phase] ?? ''
      phaseEl.hidden = !stateWord
      phaseEl.className = isDraftInstruction ? 'talker-phase warn' : 'talker-phase'
      phaseEl.textContent = stateWord
      quoteEl.hidden = !(hasQuote && (st.phase === 'listening' || (isDraft && !isDraftInstruction)))
      if (!wideStatusMounted) {
        statusEl.textContent = ''
        statusEl.appendChild(l2Chev)
        statusEl.appendChild(l2Quote)
        statusEl.appendChild(l2Body)
        wideStatusMounted = true
      }
      statusEl.hidden = !hasL2
      l2Quote.hidden = !(hasQuote && isDraftInstruction)
      if (st.phase === 'listening') {
        l2Body.dataset.mode = 'run'
        if (l2Run.parentNode !== l2Body) {
          l2Text.remove()
          l2Body.appendChild(l2Run)
        }
        l2Text.textContent = ''
        l2Final.textContent = listenFinal
        l2Interim.textContent = listenInterim
        statusEl.className = 'talker-status tappable'
      } else {
        l2Body.dataset.mode = 'from'
        if (l2Text.parentNode !== l2Body) {
          l2Run.remove()
          l2Body.appendChild(l2Text)
        }
        l2Final.textContent = ''
        l2Interim.textContent = ''
        l2Text.textContent = !hasL2
          ? ''
          : isDraftMismatch
            ? 'Send as new, or discard.'
            : isDraftInstruction
              ? st.status
              : isDraft
                ? st.draft
                : statusText
        statusEl.className =
          'talker-status' +
          (isDraftInstruction ? ' warn' : isDraft ? '' : ' detail') +
          (reviewable ? ' tappable' : '')
      }
      if (reviewable) {
        headEl.setAttribute?.('data-haptic', 'tap')
        statusEl.setAttribute('role', 'button')
        statusEl.setAttribute('tabindex', '0')
        statusEl.setAttribute('aria-expanded', transcriptOpen ? 'true' : 'false')
        const tip = transcriptOpen ? 'Hide full message' : 'Show full message'
        const l2Summary = (
          st.phase === 'listening'
            ? listenFinal + listenInterim
            : (l2Quote.hidden ? '' : 'Quoted: ') + l2Text.textContent
        ).trim()
        const cleanSummary = l2Summary.replace(/\.+$/, '')
        statusEl.setAttribute('aria-label', cleanSummary ? `${cleanSummary}. ${tip}` : tip)
        statusEl.setAttribute('title', tip)
      } else {
        clearStatusAttrs()
      }
      if (transcriptOpen) {
        transcriptEl.hidden = false
        if (isDraft && st.status) {
          reviewNoteEl.className = isDraftInstruction ? 'talker-review-note warn' : 'talker-review-note'
          reviewNoteEl.textContent = st.status
          if (reviewNoteEl.parentNode !== transcriptEl) transcriptEl.insertBefore(reviewNoteEl, finalEl)
        } else {
          reviewNoteEl.remove()
          reviewNoteEl.textContent = ''
        }
        if (st.phase === 'listening') {
          finalEl.textContent = quotePrefix + listenFinal
          interimEl.textContent = listenInterim
        } else if (isDraft) {
          finalEl.textContent = quotePrefix + st.draft
          interimEl.textContent = ''
        } else {
          finalEl.textContent = statusText
          interimEl.textContent = ''
        }
      } else {
        clearTranscriptView()
      }
    }

    const soundsOn = isSoundsOn()
    soundsBtn.className = 'talker-switch' + (soundsOn ? ' on' : '')
    soundsBtn.setAttribute('aria-pressed', soundsOn ? 'true' : 'false')
    const hasMedia = _talker_has_media_session()
    if (hasMedia && !earbudsSwitchMounted) {
      optionsEl.insertBefore(earbudsBtn, mediaBtn)
      earbudsSwitchMounted = true
    } else if (!hasMedia && earbudsSwitchMounted) {
      earbudsBtn.remove()
      earbudsSwitchMounted = false
    }
    if (hasMedia) {
      const earbudsOn = isEarbudsOn()
      earbudsBtn.className = 'talker-switch' + (earbudsOn ? ' on' : '')
      earbudsBtn.setAttribute('aria-pressed', earbudsOn ? 'true' : 'false')
    }
    const pocketActive = isPocketActive()
    pocketBtn.className = 'talker-switch' + (pocketActive ? ' on' : '')
    pocketBtn.setAttribute('aria-pressed', pocketActive ? 'true' : 'false')
    const mediaOn = isMediaSwitchOn()
    mediaBtn.className = 'talker-switch' + (mediaOn ? ' on' : '')
    mediaBtn.setAttribute('aria-pressed', mediaOn ? 'true' : 'false')

    const canPlay = st.phase === 'idle' && !st.draft ? readVoiceReady() || !!readCache : false
    const btnState = st.canPlay === canPlay ? st : (self.state = { ...st, canPlay })
    const buttons = _talker_buttons(btnState)
    const idleStamp = btnState.phase === 'idle' ? threadStamp(btnState.thread) : ''
    const key = JSON.stringify([idleStamp, btnState.phase, isDraftMismatch, buttons])
    if (key === renderedBtnKey) {
      if (wideMode) syncWideFade()
      syncSheet()
      return
    }
    renderedBtnKey = key
    while (actionsEl.firstChild) actionsEl.removeChild(actionsEl.firstChild)
    for (const el of placedBtns) el.remove()
    placedBtns.length = 0
    const actionWeights = []
    for (const spec of buttons) {
      const btn = document.createElement('button')
      btn.type = 'button'
      if (spec.place === 'head') {
        btn.className = 'talker-close'
        btn.innerHTML = '<span class="talker-face">' + _TALKER_CLOSE_SVG + '</span>'
        btn.setAttribute('aria-label', spec.label)
        btn.setAttribute('title', spec.title || spec.label)
        btn.dataset.talkerPlace = 'head'
      } else if (spec.place === 'options') {
        btn.className = 'talker-switch talker-keys'
        fillFace(btn, spec.label, _TALKER_ICONS.keys)
        btn.setAttribute('aria-label', spec.ariaLabel || spec.label)
        btn.setAttribute('title', spec.title || spec.label)
        btn.dataset.talkerPlace = 'options'
      } else {
        const weight = Number.isInteger(spec.weight) && spec.weight > 0 ? spec.weight : 1
        actionWeights.push(weight)
        const isSendDraft = spec.id === 'send_draft'
        const isMain = !!spec.primary || isSendDraft
        const isWaitCancel = spec.id === 'cancel' && btnState.phase === 'waiting'
        const isWordOnly = spec.id === 'tell_me' || spec.id === 'new_chat' || spec.id === 'send_draft_new' || isWaitCancel
        const iconKey = isWaitCancel
          ? null
          : spec.id === 'read_toggle'
            ? spec.label === 'Resume'
              ? 'resume'
              : 'pause'
            : _TALKER_ACTION_ICON[spec.id] ?? null
        btn.className =
          'talker-btn' +
          (spec.primary ? ' primary' : '') +
          (isSendDraft ? (isDraftMismatch ? ' send muted' : ' send') : '') +
          (isMain ? ' main' : isWordOnly ? ' worded' : ' icon-only') +
          (spec.id === 'discard_draft' || (spec.id === 'cancel' && !isWaitCancel) ? ' gap-before' : '') +
          (spec.pressed ? ' on' : '') +
          (spec.secondary ? ' secondary' : '')
        fillFace(btn, spec.label, iconKey ? _TALKER_ICONS[iconKey] : null)
        btn.dataset.talkerWeight = String(weight)
        btn.dataset.talkerAction = spec.id
        btn.setAttribute('aria-label', spec.ariaLabel || spec.label)
        btn.setAttribute('title', spec.title || spec.ariaLabel || spec.label)
        if (spec.toggle) btn.setAttribute('aria-pressed', spec.pressed ? 'true' : 'false')
      }
      if (spec.disabled) btn.disabled = true
      const action = spec.id
      const expectedStamp = btnState.phase === 'idle' ? idleStamp : null
      const runAction = () => {
        if (self.disposed || !_talker_live() || btn.disabled) return
        if (expectedStamp !== null && (self.state.phase !== 'idle' || threadStamp(self.state.thread) !== expectedStamp)) return
        handleAction(action)
      }
      btn.addEventListener('mousedown', preventTake)
      btn.addEventListener('touchstart', stopProp, { passive: true })
      btn.addEventListener('contextmenu', preventTake)
      btn.addEventListener('click', e => {
        e.preventDefault()
        e.stopPropagation()
        runAction()
      })
      btn.addEventListener('keydown', e => {
        if (window._modal_visible?.()) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          e.stopPropagation()
          if (!e.repeat) runAction()
        }
      })
      btn.addEventListener('keyup', e => {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation()
      })
      if (spec.place === 'head') {
        headEl.appendChild(btn)
        placedBtns.push(btn)
      } else if (spec.place === 'options') {
        optionsEndEl.insertBefore(btn, pocketBtn)
        placedBtns.push(btn)
      } else {
        actionsEl.appendChild(btn)
      }
    }
    actionsEl.className = actionWeights.length >= 5 ? 'talker-actions tight' : 'talker-actions'
    if (actionsEl.style) {
      actionsEl.style.gridTemplateColumns = actionWeights.map(w => `minmax(0, ${w}fr)`).join(' ')
    }
    if (wideMode) syncWideFade()
    syncSheet()
  }

  function dispatch(event, opts = null) {
    if (self.disposed || !_talker_live()) return
    const prev = self.state
    self.state = _talker_transition(prev, event)
    if (folded && self.state.open && event?.type === 'TRANSCRIPT') return
    if (!self.state.open || (!prev.open && self.state.open)) {
      pocketOn = false
      cancelPocketHold()
      folded = false
      pendingReveal = false
      transcriptOpen = false
    } else if (folded && self.state.open) {
      const shouldReveal =
        (!prev.draft && !!self.state.draft) ||
        event?.type === 'FAIL' ||
        !!opts?.reveal ||
        (event?.type === 'OPEN_IDLE' && opts?.tone === 'fail') ||
        (event?.type === 'READ_STAGE' && event.readStage === 'paused' && event.status === 'Tap Resume to continue.')
      if (shouldReveal) {
        if (document.visibilityState === 'hidden') {
          pendingReveal = true
        } else {
          folded = false
          pendingReveal = false
        }
      }
    }
    if (prev.phase !== self.state.phase || prev.draft !== self.state.draft) {
      transcriptOpen = false
    }
    if (self.state.phase !== 'waiting') {
      stopWaitTick()
      stopStatusSpeech()
    }
    render()
    let tone = opts?.tone ?? null
    if (!tone && event?.type === 'MIC_READY' && prev.phase === 'listening' && !prev.finalizing && self.state.micReady) {
      tone = 'listen'
    } else if (!tone && event?.type === 'FAIL') {
      tone = 'fail'
    } else if (!tone && event?.type === 'CANCEL' && (prev.phase === 'listening' || prev.phase === 'waiting')) {
      tone = 'cancel'
    }
    if (tone) playTone(tone)
  }

  function failIncomplete(cap, runGen) {
    let kept = { kind: 'none', text: '', quote: '' }
    if (cap) {
      kept = extractCaptureDraft(cap)
      teardownCapture(cap)
      if (capture === cap) capture = null
    }
    if (runGen !== gen || self.disposed || !_talker_live()) return
    if (kept.kind === 'key') {
      dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
    } else if (kept.kind === 'draft') {
      dispatch({ type: 'FAIL', draft: kept.text, quote: kept.quote, status: _TALKER_DRAFT_STOPPED_MSG })
    } else {
      dispatch({ type: 'FAIL', status: _TALKER_INCOMPLETE_MSG })
    }
  }

  function startMemoryReplay(entry) {
    if (!entry || self.disposed || !_talker_live() || _talker_is_unavailable()) return
    if (self.state.phase !== 'idle' || self.state.draft) return
    if (activeRead) endReading({ outcome: 'resolve', dispatchState: false })
    const scope = isScopeVisibleOnPage(entry.scope) ? entry.scope : null
    const read = {
      resolve: () => {},
      reject: () => {},
      settled: false,
      abortCtrl: typeof AbortController == 'function' ? new AbortController() : null,
      signal: null,
      onAbort: null,
      scope,
      targetLabel: entry.targetLabel || '',
      targetItem: entry.targetItem ?? null,
      sectionValue: entry.sectionValue ?? null, hadScope: !!scope, lastProbeAt: null,
      isDirect: !!entry.isDirect,
      isLive: false,
      clock: createReadClock(),
      tickTimer: null,
      cueSync: null,
      cues: [],
      stopPoints: [],
      duration: 0,
      lastCueIdx: -2,
      playId: null,
    }
    activeRead = read
    if (scope) setReadActiveClass(scope)
    if (!entry.isDirect && _talker_has_highlights()) attachReadScrollGuard()
    unlockToneAudio()
    startReadPlayback(read, entry)
  }

  async function speakStatus(rawStatus, runGen, waitSpeech) {
    if (
      !rawStatus ||
      runGen !== gen ||
      self.disposed ||
      !_talker_live() ||
      self.state.phase !== 'waiting' ||
      !isSoundsOn() ||
      isMediaSwitchOn() ||
      pauseForHidden() ||
      activeRead ||
      pendingLiveReply ||
      statusFetching ||
      statusAudioPlayId != null
    ) {
      return
    }
    if (rawStatus.length > _TALKER_STATUS_RAW_MAX) return
    const narrowed = _talker_spoken_text(rawStatus)
    if (!narrowed) return
    const spoken = _talker_spoken_status(narrowed)
    if (!spoken) return
    const key = spoken.toLowerCase()
    if (key === waitSpeech.lastKey) return
    const now = Date.now()
    if (waitSpeech.lastAt != null && now - waitSpeech.lastAt < _TALKER_STATUS_SPEAK_MS) return
    const ttsText = _talker_spoken_words(spoken).text
    const keys = _talker_read_keys()
    const secrets = [keys.soniox, keys.xai, keys.gemini].filter(Boolean)
    const xaiKey = keys.xai
    keys.soniox = ''
    keys.xai = ''
    keys.gemini = ''
    if (
      !xaiKey ||
      _talker_contains_key(rawStatus, secrets) ||
      _talker_contains_key(narrowed, secrets) ||
      _talker_contains_key(spoken, secrets) ||
      _talker_contains_key(ttsText, secrets)
    ) {
      return
    }
    waitSpeech.lastKey = key
    waitSpeech.lastAt = now
    const ac = typeof AbortController == 'function' ? new AbortController() : null
    const reqId = ++statusGen
    statusAbort = ac
    statusFetching = true
    let rawBlob = null
    try {
      const resp = await fetch(_TALKER_XAI_TTS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + xaiKey,
        },
        body: JSON.stringify({
          text: ttsText,
          voice_id: _TALKER_XAI_VOICE,
          language: 'auto',
          output_format: {
            codec: 'mp3',
            sample_rate: 24000,
            bit_rate: 128000,
          },
        }),
        ...(ac ? { signal: ac.signal } : {}),
      })
      if (
        reqId !== statusGen ||
        runGen !== gen ||
        self.disposed ||
        !_talker_live() ||
        ac?.signal?.aborted ||
        self.state.phase !== 'waiting' ||
        !isSoundsOn() ||
        isMediaSwitchOn() ||
        pauseForHidden() ||
        activeRead ||
        pendingLiveReply
      ) {
        return
      }
      if (!resp?.ok) return
      rawBlob = await resp.blob()
    } catch {
      return
    } finally {
      if (statusAbort === ac) statusAbort = null
      if (reqId === statusGen) statusFetching = false
    }
    if (
      reqId !== statusGen ||
      runGen !== gen ||
      self.disposed ||
      !_talker_live() ||
      ac?.signal?.aborted ||
      self.state.phase !== 'waiting' ||
      !isSoundsOn() ||
      isMediaSwitchOn() ||
      pauseForHidden() ||
      activeRead ||
      pendingLiveReply ||
      !rawBlob ||
      rawBlob.size === 0
    ) {
      return
    }
    let url = null
    try {
      const typed = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: 'audio/mpeg' })
      url = URL.createObjectURL(typed)
    } catch {
      return
    }
    stopAudio()
    const playId = audioGen
    statusAudioUrl = url
    statusAudioPlayId = playId
    audio.muted = false
    audio.src = url
    try {
      audio.currentTime = 0
    } catch {}
    audio.onended = () => {
      if (audioGen !== playId) return
      if (statusAudioPlayId === playId) statusAudioPlayId = null
      clearStatusAudioUrl()
      if (!self.disposed && _talker_live() && self.state.open && isMediaActive()) startKeepaliveAudio()
    }
    audio.onerror = () => {
      if (audioGen !== playId) return
      if (statusAudioPlayId === playId) statusAudioPlayId = null
      clearStatusAudioUrl()
    }
    try {
      const p = audio.play()
      if (p && typeof p.catch == 'function') {
        p.catch(() => {
          if (audioGen !== playId) return
          if (statusAudioPlayId === playId) statusAudioPlayId = null
          clearStatusAudioUrl()
        })
      }
    } catch {
      if (statusAudioPlayId === playId) statusAudioPlayId = null
      clearStatusAudioUrl()
    }
  }

  function startLiveReplyReading(replyText, thread, runGen) {
    if (runGen !== gen || self.disposed || !_talker_live()) return
    stopStatusSpeech()
    if (pauseForHidden()) {
      pendingLiveReply = { replyText, thread: { ...thread }, runGen }
      return
    }
    pendingLiveReply = null
    // If a Play reading is currently active, the arriving live reply takes over cleanly.
    if (activeRead) {
      endReading({ outcome: 'resolve', dispatchState: false })
      if (typeof window != 'undefined' && window._todoer_voice && typeof window._voice_press == 'function') {
        try {
          window._voice_press()
        } catch {}
      }
    }
    const ref = { id: thread?.id ?? null, saved_id: thread?.saved_id ?? null }
    const canListPress =
      window._voice === voiceRead &&
      typeof window._voice_press == 'function' &&
      readVoiceReady(ref)
    if (canListPress) {
      pendingLiveHandoff = { replyText, thread: { ...thread }, runGen, consumed: false }
      try {
        window._voice_press()
      } catch {}
      const handoff = pendingLiveHandoff
      pendingLiveHandoff = null
      if (handoff?.consumed) return
    }
    startReadingCore(
      { item: { ...thread }, section: null },
      {
        isLive: true,
        liveReplyText: replyText,
        liveThread: { ...thread },
        liveRunGen: runGen,
        skipUnlock: true,
        skipKeyPrompt: true,
      }
    ).catch(() => {})
  }

  async function submitText(
    cleanText,
    parentThread,
    runGen,
    updateThreadEvent = null,
    { restoreDraftOnCreateFail = '', restoreQuoteOnCreateFail = '', restoreNewChatOnCreateFail = false, quote = '' } = {}
  ) {
    const pendingLabel = parentThread
      ? parentThread.unnamed === true
        ? 'unnamed item'
        : parentThread.name || parentThread.label || ''
      : 'new chat'
    if (updateThreadEvent) dispatch({ ...updateThreadEvent, chatName: pendingLabel })
    else dispatch({ type: 'START_WAIT', chatName: pendingLabel, status: 'Creating chat...' })
    const res = await _talker_create_chat(cleanText, parentThread, {
      quote,
      onNamed: named => {
        if (self.disposed || !_talker_live()) return
        if (
          self.state.thread &&
          self.state.thread.unnamed === true &&
          self.state.thread.id === named.id &&
          self.state.thread.saved_id === named.saved_id
        ) {
          self.state = {
            ...self.state,
            thread: { ...named },
            chatName: self.state.phase === 'waiting' ? named.name : self.state.chatName,
          }
          render()
        }
      },
      isAborted: () => runGen !== gen || self.disposed || !_talker_live(),
    })
    if (runGen !== gen || self.disposed || !_talker_live()) return
    if (!res.ok) {
      const failStatus =
        restoreDraftOnCreateFail && res.error === _TALKER_PARENT_CHANGED_MSG
          ? _TALKER_DRAFT_PARENT_CHANGED_MSG
          : restoreDraftOnCreateFail && res.error === _TALKER_NAME_FAILED_MSG
            ? _TALKER_DRAFT_NAME_FAILED_MSG
            : res.error || 'Could not create chat.'
      dispatch({
        type: 'FAIL',
        ...(restoreDraftOnCreateFail
          ? { draft: restoreDraftOnCreateFail, quote: restoreQuoteOnCreateFail, newChat: restoreNewChatOnCreateFail }
          : {}),
        status: failStatus,
      })
      return
    }
    const created = res.item
    const submittedText = typeof res.text == 'string' ? res.text : String(created.text ?? '')
    const thread = {
      id: created.id ?? null,
      saved_id: created.saved_id ?? null,
      label: created.label ?? res.name,
      name: created.name ?? res.name,
    }
    if (thread.name && typeof window.MindBox?.set == 'function') {
      try {
        window.MindBox.set(thread.name, { scroll: true })
      } catch {}
    }
    const startedAt = Date.now()
    const waitSpeech = { lastKey: '', lastAt: null }
    const check = () => {
      if (runGen !== gen || self.disposed || !_talker_live() || pauseForHidden()) return
      const live = _talker_live_status(thread.id)
      if (!live.exists) {
        stopPoll()
        stopStatusSpeech()
        dispatch({ type: 'FAIL', status: 'Chat item was removed.' })
        return
      }
      if (live.item?.saved_id && live.item.saved_id !== thread.saved_id) {
        thread.saved_id = live.item.saved_id
        if (live.item.label) thread.label = live.item.label
        if (live.item.name) thread.name = live.item.name
      }
      const reply = _talker_read_reply(thread.id, submittedText)
      if (reply !== null) {
        stopPoll()
        stopStatusSpeech()
        dispatch({ type: 'WAIT_STATUS', thread: { ...thread }, chatId: thread.id, chatName: thread.name })
        startLiveReplyReading(reply, { ...thread }, runGen)
        return
      }
      if (Date.now() - startedAt >= _TALKER_WAIT_TIMEOUT_MS) {
        stopPoll()
        stopStatusSpeech()
        dispatch({ type: 'FAIL', status: 'Timed out waiting for reply (chat continues).' })
        return
      }
      dispatch({
        type: 'WAIT_STATUS',
        thread: { ...thread },
        chatId: thread.id,
        chatName: thread.name,
        status: live.text,
      })
      speakStatus(live.status, runGen, waitSpeech)
    }
    dispatch(
      {
        type: 'WAIT_STATUS',
        thread: { ...thread },
        chatId: thread.id,
        chatName: thread.name,
        status: 'Waiting for reply...',
      },
      { tone: 'sent' }
    )
    stopPoll()
    pollFn = check
    if (!pauseForHidden()) {
      pollTimer = setInterval(check, _TALKER_POLL_MS)
      startWaitTick()
      check()
    }
  }

  function flushRaw(cap, force, runGen) {
    if (!cap || cap.done || !cap.rawLen) return
    const batch = Math.max(128, Math.round(cap.inRate * _TALKER_BATCH_SEC))
    if (!force && cap.rawLen < batch) return
    const merged = new Float32Array(cap.rawLen)
    let offset = 0
    for (const part of cap.rawBuf) {
      merged.set(part, offset)
      offset += part.length
    }
    cap.rawBuf = []
    cap.rawLen = 0
    const resampled = _talker_resample(merged, cap.inRate, _TALKER_SAMPLE_RATE, cap.resample, force)
    if (!resampled.length) return
    const pcm = _talker_float_to_pcm16(resampled)
    const buf = pcm.buffer
    if (cap.wsOpen && cap.ws && cap.ws.readyState === 1) {
      try {
        cap.ws.send(buf)
      } catch {
        cap.sendFailed = true
        failIncomplete(cap, runGen)
      }
      return
    }
    if (cap.pendingBytes + buf.byteLength > _TALKER_PREOPEN_MAX_BYTES) {
      cap.audioLost = true
      failIncomplete(cap, runGen)
      return
    }
    cap.pendingPcm.push(buf)
    cap.pendingBytes += buf.byteLength
  }

  function sendFinalizeFrames(cap, runGen) {
    flushRaw(cap, true, runGen)
    if (cap.done) return
    while (cap.pendingPcm.length) {
      if (!cap.ws || cap.ws.readyState !== 1) {
        cap.sendFailed = true
        failIncomplete(cap, runGen)
        return
      }
      const buf = cap.pendingPcm.shift()
      cap.pendingBytes -= buf.byteLength
      try {
        cap.ws.send(buf)
      } catch {
        cap.sendFailed = true
        failIncomplete(cap, runGen)
        return
      }
    }
    if (!cap.ws || cap.ws.readyState !== 1) {
      cap.sendFailed = true
      failIncomplete(cap, runGen)
      return
    }
    try {
      cap.finalizeSent = true
      cap.ws.send(JSON.stringify({ type: 'finalize' }))
      cap.ws.send('')
    } catch {
      cap.sendFailed = true
      failIncomplete(cap, runGen)
    }
  }

  // Submit only after Soniox emits both the post-finalize final `<fin>` marker and `finished`,
  // with no unfinalized tail, live input throughout capture, and no lost audio.
  function completeFinalize(cap, runGen) {
    if (!cap || cap.done || runGen !== gen) return
    if (self.disposed || !_talker_live()) {
      teardownCapture(cap)
      if (capture === cap) capture = null
      return
    }
    if (!isCompleteCapture(cap)) {
      failIncomplete(cap, runGen)
      return
    }
    const fullText = cap.acc.finalText
    const spokenPrep = cap.spokenSendPrep
    const turnQuote = _talker_is_valid_quote(cap.quote) ? cap.quote : ''
    const secrets = captureSecrets(cap)
    const parentThread = !self.state.thread || self.state.newChat ? null : { ...self.state.thread }
    teardownCapture(cap)
    if (capture === cap) capture = null
    const fullSan = _talker_sanitize(fullText)
    if (
      _talker_contains_key(fullText, secrets) ||
      _talker_contains_key(fullSan, secrets) ||
      _talker_contains_key(turnQuote, secrets)
    ) {
      dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
      return
    }
    const prep = spokenPrep ?? _talker_prepare_clean(fullSan)
    if (!prep.ok) {
      dispatch({ type: 'CANCEL', status: prep.reason === 'cancelled' ? 'Message cancelled.' : 'Nothing heard.' })
      return
    }
    if (_talker_contains_key(prep.text, secrets)) {
      dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
      return
    }
    submitText(prep.text, parentThread, runGen, null, { quote: turnQuote })
  }

  function finalizeListening() {
    const cap = capture
    const runGen = gen
    if (!cap || cap.done || cap.finalizing) return
    const ready = !!cap.micReady
    const hadDeadTrack = cap.trackEnded || (cap.stream != null && !hasLiveTrack(cap.stream))
    const trackLive = ready && !hadDeadTrack && hasLiveTrack(cap.stream)
    cap.finalizing = true
    stopAudioInput(cap)
    if (!ready) {
      if (hadDeadTrack) {
        cap.trackEnded = true
        failIncomplete(cap, runGen)
        return
      }
      teardownCapture(cap)
      capture = null
      dispatch({ type: 'CANCEL', status: 'Nothing heard.' })
      return
    }
    if (!trackLive || cap.audioLost || cap.sendFailed) {
      if (!trackLive) cap.trackEnded = true
      failIncomplete(cap, runGen)
      return
    }
    dispatch({ type: 'FINALIZE', status: 'Finishing...' })
    if (cap.wsOpen && cap.ws && cap.ws.readyState === 1) {
      sendFinalizeFrames(cap, runGen)
      if (cap.done) return
    } else if (!cap.ws || cap.ws.readyState !== 0) {
      failIncomplete(cap, runGen)
      return
    }
    cap.finalizeTimer = setTimeout(() => failIncomplete(cap, runGen), _TALKER_FINALIZE_MS)
  }

  // Starts audio unlock, AudioContext creation, and getUserMedia synchronously inside the caller's tap.
  function startListeningSync(keys, openEvent) {
    let sonioxKey = typeof keys?.soniox == 'string' ? keys.soniox : ''
    const turnKeys = [sonioxKey, keys?.xai, keys?.gemini].filter(k => typeof k == 'string' && k.length > 0)
    if (keys) {
      keys.soniox = ''
      keys.xai = ''
      keys.gemini = ''
    }
    const dropOpeningKeys = () => {
      sonioxKey = ''
      turnKeys.length = 0
    }
    stopActivity()
    const runGen = ++gen
    const quote = _talker_is_valid_quote(openEvent?.quote) ? openEvent.quote : ''
    if (quote && _talker_contains_key(quote, turnKeys)) {
      dropOpeningKeys()
      unlockToneAudio()
      dispatch(
        { ...openEvent, type: 'OPEN_IDLE', quote: '', status: 'Not sent: message matched a saved API key.' },
        { tone: 'fail' }
      )
      return
    }
    const media = typeof navigator != 'undefined' ? navigator.mediaDevices : null
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!media || typeof media.getUserMedia != 'function') {
      dropOpeningKeys()
      dispatch(
        { ...openEvent, type: 'OPEN_IDLE', status: 'Microphone is unavailable in this browser context.' },
        { tone: 'fail' }
      )
      return
    }
    if (typeof AudioCtx != 'function') {
      dropOpeningKeys()
      dispatch(
        { ...openEvent, type: 'OPEN_IDLE', status: 'Audio capture is unavailable in this browser.' },
        { tone: 'fail' }
      )
      return
    }
    if (typeof window.WebSocket != 'function') {
      dropOpeningKeys()
      dispatch(
        { ...openEvent, type: 'OPEN_IDLE', status: 'WebSocket is unavailable in this browser.' },
        { tone: 'fail' }
      )
      return
    }
    unlockAudio()
    let ctx
    try {
      ctx = new AudioCtx()
      if (ctx.state === 'suspended' && typeof ctx.resume == 'function') {
        ctx.resume().catch(() => {})
      }
    } catch {
      dropOpeningKeys()
      dispatch({ ...openEvent, type: 'OPEN_IDLE', status: 'Could not start audio.' }, { tone: 'fail' })
      return
    }
    let micPromise
    try {
      micPromise = media.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
    } catch {
      dropOpeningKeys()
      try {
        ctx.close()
      } catch {}
      unlockToneAudio()
      dispatch({ ...openEvent, type: 'OPEN_IDLE', status: 'Microphone access denied.' }, { tone: 'fail' })
      return
    }
    unlockToneAudio()
    // Move opening credentials exclusively onto `cap` so teardown wipes them immediately.
    const cap = {
      stream: null,
      ctx,
      source: null,
      node: null,
      gain: null,
      ws: null,
      wsOpen: false,
      micReady: false,
      audioLost: false,
      sendFailed: false,
      trackEnded: false,
      stoppingInput: false,
      trackCleanups: [],
      sonioxKey,
      turnKeys,
      inRate: ctx.sampleRate || 48000,
      finalizing: false,
      finalizeSent: false,
      finalizeTimer: null,
      pendingPcm: [],
      pendingBytes: 0,
      rawBuf: [],
      rawLen: 0,
      resample: { pos: 0, prev: 0, hasPrev: false },
      acc: _talker_empty_transcript(),
      spokenSendPrep: null,
      endedSegments: [],
      quote,
      done: false,
    }
    sonioxKey = ''
    capture = cap
    dispatch({ ...openEvent, type: 'START_LISTEN', quote, status: 'Starting microphone...' })
    if (self.state.open && isMediaActive()) startKeepaliveAudio()

    const abortIfInactive = () => {
      const hidden = document.visibilityState === 'hidden'
      const wasDone = cap.done
      if (!wasDone && !cap.trackEnded && runGen === gen && !self.disposed && _talker_live() && !hidden) {
        return false
      }
      const kept = hidden ? extractCaptureDraft(cap) : { kind: 'none', text: '', quote: '' }
      teardownCapture(cap)
      if (capture === cap) capture = null
      if (!wasDone && !cap.trackEnded && !self.disposed && _talker_live() && runGen === gen && hidden) {
        if (kept.kind === 'key') {
          dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
        } else if (kept.kind === 'draft') {
          dispatch({ type: 'CANCEL', draft: kept.text, quote: kept.quote, status: _TALKER_DRAFT_HIDDEN_MSG })
        } else {
          dispatch({ type: 'CANCEL', status: 'Stopped when leaving the page.' })
        }
      }
      return true
    }

    Promise.resolve(micPromise).then(
      async stream => {
        cap.stream = stream
        if (abortIfInactive()) return
        const tracks = audioTracks(stream)
        if (!hasLiveTrack(stream)) {
          cap.trackEnded = true
          failIncomplete(cap, runGen)
          return
        }
        const onTrackInterrupted = () => {
          if (cap.done || cap.stoppingInput || cap.finalizing) return
          cap.trackEnded = true
          failIncomplete(cap, runGen)
        }
        for (const track of tracks) {
          if (typeof track.addEventListener == 'function') {
            for (const type of ['ended', 'mute']) {
              track.addEventListener(type, onTrackInterrupted)
              cap.trackCleanups.push(() => {
                try {
                  track.removeEventListener(type, onTrackInterrupted)
                } catch {}
              })
            }
          } else {
            for (const prop of ['onended', 'onmute']) {
              const prev = track[prop]
              track[prop] = onTrackInterrupted
              cap.trackCleanups.push(() => {
                try {
                  if (track[prop] === onTrackInterrupted) track[prop] = prev ?? null
                } catch {}
              })
            }
          }
        }
        if (abortIfInactive()) return
        cap.inRate = ctx.sampleRate || 48000
        const onSamples = chunk => {
          if (cap.done || cap.finalizing || cap.trackEnded || !chunk.length) return
          if (self.disposed || !_talker_live() || document.visibilityState === 'hidden') {
            teardownCapture(cap)
            if (capture === cap) capture = null
            return
          }
          cap.rawBuf.push(chunk)
          cap.rawLen += chunk.length
          flushRaw(cap, false, runGen)
        }
        let source
        let node
        let gain
        try {
          source = ctx.createMediaStreamSource(stream)
          gain = ctx.createGain()
          gain.gain.value = 0
          cap.source = source
          cap.gain = gain
          if (
            ctx.audioWorklet &&
            typeof ctx.audioWorklet.addModule == 'function' &&
            typeof window.AudioWorkletNode == 'function'
          ) {
            try {
              const url = URL.createObjectURL(new Blob([_TALKER_WORKLET_JS], { type: 'application/javascript' }))
              try {
                await ctx.audioWorklet.addModule(url)
              } finally {
                URL.revokeObjectURL(url)
              }
              if (abortIfInactive()) return
              node = new window.AudioWorkletNode(ctx, 'talker-capture', {
                numberOfInputs: 1,
                numberOfOutputs: 1,
                channelCount: 1,
              })
              node.port.onmessage = ev => {
                if (ev.data) onSamples(new Float32Array(ev.data))
              }
            } catch {
              if (abortIfInactive()) return
              node = null
            }
          }
          if (!node) {
            if (typeof ctx.createScriptProcessor != 'function') {
              throw new Error('Audio capture node is unsupported')
            }
            node = ctx.createScriptProcessor(4096, 1, 1)
            node.onaudioprocess = ev => {
              const ch = ev.inputBuffer.getChannelData(0)
              onSamples(new Float32Array(ch))
            }
          }
          if (abortIfInactive()) return
          if (!hasLiveTrack(stream)) {
            cap.trackEnded = true
            failIncomplete(cap, runGen)
            return
          }
          cap.node = node
          source.connect(node)
          node.connect(gain)
          gain.connect(ctx.destination)
          cap.micReady = true
          dispatch({ type: 'MIC_READY', status: 'Listening...' })
        } catch {
          const wasActive = !cap.done && runGen === gen && !self.disposed && _talker_live()
          teardownCapture(cap)
          if (capture === cap) capture = null
          if (wasActive) {
            dispatch({ type: 'FAIL', status: 'Could not capture audio.' })
          }
          return
        }

        const apiKey = cap.sonioxKey
        cap.sonioxKey = ''
        if (!apiKey) {
          teardownCapture(cap)
          if (capture === cap) capture = null
          dispatch({ type: 'FAIL', status: 'Missing Soniox API key.' })
          return
        }
        let ws
        try {
          // Soniox documented browser auth: subprotocol pair, never `api_key` in the JSON frame.
          ws = new window.WebSocket(_TALKER_SONIOX_URL, ['soniox-api-key', apiKey])
          ws.binaryType = 'arraybuffer'
        } catch {
          teardownCapture(cap)
          if (capture === cap) capture = null
          dispatch({ type: 'FAIL', status: 'The Soniox key could not be used: check it with Keys' })
          return
        }
        cap.ws = ws
        ws.onopen = () => {
          if (cap.done || runGen !== gen || self.disposed || !_talker_live() || document.visibilityState === 'hidden') {
            teardownCapture(cap)
            if (capture === cap) capture = null
            return
          }
          try {
            ws.send(
              JSON.stringify({
                model: _TALKER_SONIOX_MODEL,
                audio_format: 'pcm_s16le',
                sample_rate: _TALKER_SAMPLE_RATE,
                num_channels: 1,
                enable_endpoint_detection: true,
                context: _TALKER_SONIOX_CONTEXT,
              })
            )
          } catch {
            cap.sendFailed = true
            failIncomplete(cap, runGen)
            return
          }
          cap.wsOpen = true
          while (cap.pendingPcm.length) {
            if (ws.readyState !== 1) {
              cap.sendFailed = true
              failIncomplete(cap, runGen)
              return
            }
            const buf = cap.pendingPcm.shift()
            cap.pendingBytes -= buf.byteLength
            try {
              ws.send(buf)
            } catch {
              cap.sendFailed = true
              failIncomplete(cap, runGen)
              return
            }
          }
          if (cap.finalizing) sendFinalizeFrames(cap, runGen)
        }
        ws.onmessage = ev => {
          if (cap.done || runGen !== gen) return
          if (self.disposed || !_talker_live()) {
            teardownCapture(cap)
            if (capture === cap) capture = null
            return
          }
          const next = _talker_apply_soniox_message(cap.acc, ev.data, { countFin: cap.finalizeSent })
          if (next.error) {
            const kept = extractCaptureDraft(cap)
            teardownCapture(cap)
            if (capture === cap) capture = null
            if (kept.kind === 'key') {
              dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
            } else if (kept.kind === 'draft') {
              dispatch({ type: 'FAIL', draft: kept.text, quote: kept.quote, status: _TALKER_DRAFT_STOPPED_MSG })
            } else {
              dispatch({ type: 'FAIL', status: next.error })
            }
            return
          }
          const combined = next.finalText + next.interimText
          const secrets = captureSecrets(cap)
          if (
            _talker_contains_key(combined, secrets) ||
            _talker_contains_key(_talker_sanitize(combined), secrets) ||
            _talker_contains_key(cap.quote, secrets)
          ) {
            teardownCapture(cap)
            if (capture === cap) capture = null
            dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
            return
          }
          cap.acc = next
          dispatch({ type: 'TRANSCRIPT', finalText: next.finalText, interimText: next.interimText })
          if (
            self.state.phase === 'listening' &&
            !cap.done &&
            cap.spokenSendPrep == null &&
            next.sawEnd
          ) {
            let lastStretch = ''
            for (const [segStart, segEnd] of next.endedSegments) {
              const segText = _talker_sanitize(next.finalText.slice(segStart, segEnd))
              cap.endedSegments.push(segText)
              lastStretch = segText
              if (_talker_is_cancel(segText)) {
                handleAction('cancel', { status: 'Message cancelled.' })
                return
              }
            }
            if (
              !cap.finalizing &&
              !self.state.finalizing &&
              !next.speechAfterEnd &&
              next.interimText === '' &&
              Number.isInteger(next.endStart) &&
              Number.isInteger(next.endOffset) &&
              _talker_is_spoken_send(lastStretch)
            ) {
              cap.spokenSendPrep = _talker_prepare_spoken_segments(cap.endedSegments)
              handleAction('send')
              return
            }
          }
          if (next.finished && cap.finalizing) completeFinalize(cap, runGen)
        }
        ws.onerror = () => {
          if (cap.done || runGen !== gen) return
          const kept = extractCaptureDraft(cap)
          teardownCapture(cap)
          if (capture === cap) capture = null
          if (!self.disposed && _talker_live()) {
            if (kept.kind === 'key') {
              dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
            } else if (kept.kind === 'draft') {
              dispatch({ type: 'FAIL', draft: kept.text, quote: kept.quote, status: _TALKER_DRAFT_STOPPED_MSG })
            } else {
              dispatch({ type: 'FAIL', status: 'Speech connection error.' })
            }
          }
        }
        ws.onclose = () => {
          if (cap.done || runGen !== gen) return
          if (self.disposed || !_talker_live()) {
            teardownCapture(cap)
            if (capture === cap) capture = null
            return
          }
          if (cap.finalizing && isCompleteCapture(cap)) {
            completeFinalize(cap, runGen)
            return
          }
          failIncomplete(cap, runGen)
        }
      },
      () => {
        const wasActive = !cap.done && runGen === gen && !self.disposed && _talker_live()
        teardownCapture(cap)
        if (capture === cap) capture = null
        if (wasActive) {
          dispatch({ type: 'FAIL', status: 'Microphone unavailable.' })
        }
      }
    )
  }

  function startTextSync(rawText, openEvent, parentThread, { skipUnlock = false, quote = '' } = {}) {
    stopActivity()
    const runGen = ++gen
    const secrets = _talker_secret_values()
    const clean = _talker_prepare_input_text(rawText)
    const validQuote = _talker_is_valid_quote(quote) ? quote : ''
    if (
      _talker_contains_key(rawText, secrets) ||
      _talker_contains_key(clean, secrets) ||
      _talker_contains_key(validQuote, secrets)
    ) {
      dispatch(
        { ...openEvent, type: 'OPEN_IDLE', quote: '', status: 'Not sent: message matched a saved API key.' },
        { tone: 'fail' }
      )
      return
    }
    if (!clean) {
      dispatch({ ...openEvent, type: 'OPEN_IDLE', quote: '', status: 'Nothing to send.' }, { tone: 'cancel' })
      return
    }
    if (!skipUnlock) {
      unlockAudio()
      unlockToneAudio()
    }
    submitText(clean, parentThread, runGen, { ...openEvent, type: 'START_WAIT', status: 'Creating chat...' }, {
      quote: validQuote,
    })
    if (self.state.open && isMediaActive()) startKeepaliveAudio()
  }

  function promptKeysThen(openEvent, onReady, { unlockOnConfirm = false, fields = null, status = 'API keys needed.' } = {}) {
    stopActivity()
    const runGen = ++gen
    pendingPromptGen = runGen
    let unlocked = false
    dispatch({ ...openEvent, type: 'OPEN_IDLE', status }, { reveal: true })
    _talker_ensure_keys(_talker_default_storage(), window._modal, {
      ...(unlockOnConfirm
        ? {
            onLastConfirm: () => {
              if (runGen !== gen || self.disposed || !_talker_live()) return
              unlocked = true
              unlockAudio()
              unlockToneAudio()
            },
          }
        : {}),
      ...(fields ? { fields } : {}),
      shouldContinue: () => runGen === gen && !self.disposed && _talker_live(),
    }).then(
      keys => {
        if (pendingPromptGen === runGen) pendingPromptGen = 0
        if (runGen !== gen || self.disposed || !_talker_live()) return
        if (!keys) {
          dispatch({ type: 'SET_STATUS', status: 'Keys not saved.' })
          return
        }
        clearReadCache()
        onReady(keys, { skipUnlock: unlocked })
      },
      () => {
        if (pendingPromptGen === runGen) pendingPromptGen = 0
      }
    )
  }

  function openKeysDialog() {
    if (typeof window._modal != 'function') return
    if (_talker_is_shared_origin() || _talker_is_fixed_shared_view()) {
      dispatch({ type: 'SET_STATUS', status: 'Keys are unavailable on a shared page.' }, { tone: 'fail' })
      return
    }
    const current = _talker_read_keys()
    const anySaved = !!(current.soniox || current.xai || current.gemini)
    const runGen = ++gen
    pendingPromptGen = runGen
    const clearPending = () => {
      if (pendingPromptGen === runGen) pendingPromptGen = 0
    }
    if (anySaved) {
      const summary =
        `Soniox key: ${current.soniox ? 'saved' : 'not set'}. ` +
        `xAI key: ${current.xai ? 'saved' : 'not set'}. ` +
        `Gemini key: ${current.gemini ? 'saved' : 'not set'}. ` +
        'Forget saved voice chat API keys from this browser?'
      window._modal(summary, { confirm: 'Forget keys', cancel: 'Cancel', background: 'cancel' }).then(res => {
        clearPending()
        if (runGen !== gen || self.disposed || !_talker_live()) return
        if (res === true) {
          const ok = _talker_forget_keys()
          if (ok) clearReadCache()
          dispatch(
            { type: 'SET_STATUS', status: ok ? 'Keys forgotten.' : 'Could not clear keys.' },
            ok ? null : { tone: 'fail' }
          )
        }
      }, clearPending)
      return
    }
    window._modal('No voice chat API keys are saved in this browser.', {
      confirm: 'Enter keys',
      cancel: 'Close',
      background: 'cancel',
    }).then(res => {
      clearPending()
      if (runGen !== gen || self.disposed || !_talker_live() || res !== true) return
      promptKeysThen({}, () => dispatch({ type: 'SET_STATUS', status: _TALKER_KEYS_SAVED_MSG }))
    }, clearPending)
  }

  function handleAction(action, opts = null) {
    if (action === 'talk') {
      if (self.state.phase === 'listening' || self.state.phase === 'waiting') {
        if (!self.state.open) {
          pocketOn = false
          cancelPocketHold()
          self.state = { ...self.state, open: true }
        }
        render()
        return
      }
      const quote = readSelectionQuote()
      if (_talker_is_unavailable()) {
        stopActivity()
        dispatch({ type: 'FAIL', status: _TALKER_UNAVAILABLE_MSG })
        return
      }
      const keys = _talker_read_keys()
      if (keys.soniox && keys.xai) {
        startListeningSync(keys, { quote })
      } else {
        // Do not start AudioContext/getUserMedia outside the user's tap after the modal closes.
        promptKeysThen({}, () => dispatch({ type: 'SET_STATUS', status: _TALKER_KEYS_SAVED_MSG }))
      }
    } else if (action === 'play') {
      if (window._modal_visible?.()) return
      if (_talker_is_unavailable()) return
      if (self.state.phase !== 'idle' || self.state.draft) return
      if (readVoiceReady()) {
        try {
          if (typeof window._voice_press == 'function') window._voice_press()
        } catch {}
        return
      }
      if (window._mindboxDebounced) {
        render()
        return
      }
      if (readCache) {
        startMemoryReplay(readCache)
        return
      }
      render()
    } else if (action === 'read_toggle') {
      if (self.state.phase !== 'reading' || !activeRead) return
      resumeToneAudio()
      if (self.state.readStage === 'playing') {
        activeRead.playOp = (activeRead.playOp || 0) + 1
        const curPos = readClockPos(activeRead)
        stopReadTicker(activeRead)
        const reported = Number.isFinite(audio.currentTime) ? audio.currentTime : curPos
        const pausePos =
          reported < curPos && curPos - reported <= _TALKER_VOICE_CLOCK_BACK_TOL_SECS ? curPos : reported
        anchorReadClock(activeRead, pausePos, false)
        dispatch({ type: 'READ_STAGE', readStage: 'paused', status: 'Paused.' })
        try {
          audio.pause()
        } catch {}
        if (self.state.open && isMediaActive()) startKeepaliveAudio()
      } else if (self.state.readStage === 'paused') {
        const read = activeRead
        const playId = read.playId
        const playOp = (read.playOp = (read.playOp || 0) + 1)
        const curPos = readClockPos(read)
        const reported = Number.isFinite(audio.currentTime) ? audio.currentTime : curPos
        const resumePos =
          reported < curPos && curPos - reported <= _TALKER_VOICE_CLOCK_BACK_TOL_SECS ? curPos : reported
        anchorReadClock(read, resumePos, false)
        dispatch({ type: 'READ_STAGE', readStage: 'playing', status: 'Playing...' })
        try {
          const p = audio.play()
          if (p && typeof p.catch == 'function') {
            p.catch(err => {
              if (activeRead !== read || audioGen !== playId || read.playOp !== playOp || self.disposed || !_talker_live()) return
              if (err?.name === 'AbortError' && (audio.paused === true || self.state.readStage !== 'playing')) return
              stopReadTicker(read)
              anchorReadClock(read, readClockPos(read), false)
              dispatch({ type: 'READ_STAGE', readStage: 'paused', status: 'Tap Resume to continue.' })
            })
          }
        } catch {
          stopReadTicker(read)
          anchorReadClock(read, readClockPos(read), false)
          dispatch({ type: 'READ_STAGE', readStage: 'paused', status: 'Tap Resume to continue.' })
        }
      }
    } else if (action === 'read_prev' || action === 'read_next') {
      if (self.state.phase !== 'reading' || !activeRead) return
      if (self.state.readStage !== 'playing' && self.state.readStage !== 'paused') return
      resumeToneAudio()
      const cmd = action === 'read_next' ? 'next' : 'prev'
      const curPos = readClockPos(activeRead)
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : activeRead.duration
      const targetSec = _talker_voice_seek_target(cmd, curPos, dur, activeRead.stopPoints)
      activeRead.clock.pendingSeek = targetSec
      anchorReadClock(activeRead, targetSec, activeRead.clock.running)
      try {
        audio.currentTime = targetSec
      } catch {}
      syncReadCue(activeRead, targetSec, { monotonic: false, lightFirst: activeRead.isDirect, fromSeek: true })
    } else if (action === 'read_stop') {
      if (self.state.phase !== 'reading') return
      resumeToneAudio()
      endReading({ outcome: 'resolve', status: 'Stopped.' })
      if (self.state.open && isMediaActive()) startKeepaliveAudio()
    } else if (action === 'tell_me') {
      if (window._modal_visible?.()) return
      if (_talker_is_unavailable()) return
      if (self.state.phase !== 'idle' || !self.state.thread || self.state.draft) return
      const quote = readSelectionQuote()
      startVoiceTalk({ item: { ...self.state.thread }, text: _TALKER_TELL_ME_TEXT, quote }, { allowTextQuote: true })
    } else if (action === 'new_chat') {
      if (self.state.phase !== 'idle' || self.state.draft || !self.state.thread) return
      const quote = readSelectionQuote()
      if (_talker_is_unavailable()) {
        dispatch({ type: 'FAIL', status: _TALKER_UNAVAILABLE_MSG })
        return
      }
      const keys = _talker_read_keys()
      if (keys.soniox && keys.xai) {
        startListeningSync(keys, { newChat: true, quote })
      } else {
        promptKeysThen({}, () => dispatch({ type: 'SET_STATUS', status: _TALKER_KEYS_SAVED_NEW_MSG }))
      }
    } else if (action === 'send_draft' || action === 'send_draft_new') {
      if (self.state.phase !== 'idle' || !self.state.draft) return
      const draft = self.state.draft
      const draftQuote = _talker_is_valid_quote(self.state.quote) ? self.state.quote : ''
      if (_talker_is_unavailable()) {
        dispatch({ type: 'FAIL', draft, quote: draftQuote, status: _TALKER_UNAVAILABLE_MSG })
        return
      }
      const secrets = _talker_secret_values()
      if (_talker_contains_key(draft, secrets) || _talker_contains_key(draftQuote, secrets)) {
        dispatch({ type: 'FAIL', draft: '', quote: '', status: 'Not sent: transcript matched a saved API key.' })
        return
      }
      const prevNewChat = !!self.state.newChat
      const forceNew = action === 'send_draft_new'
      const parentThread = forceNew || !self.state.thread || prevNewChat ? null : { ...self.state.thread }
      stopActivity()
      unlockAudio()
      unlockToneAudio()
      const runGen = ++gen
      submitText(draft, parentThread, runGen, null, {
        quote: draftQuote,
        restoreDraftOnCreateFail: draft,
        restoreQuoteOnCreateFail: draftQuote,
        restoreNewChatOnCreateFail: prevNewChat,
      })
      if (self.state.open && isMediaActive()) startKeepaliveAudio()
    } else if (action === 'discard_draft') {
      if (self.state.phase !== 'idle' || !self.state.draft) return
      dispatch({ type: 'DISCARD_DRAFT', status: '' })
    } else if (action === 'send') {
      resumeToneAudio()
      finalizeListening()
      if (self.state.open && isMediaActive()) startKeepaliveAudio()
    } else if (action === 'cancel') {
      resumeToneAudio()
      const hadChat = self.state.phase === 'waiting' && !!self.state.chatId
      gen++
      stopActivity()
      dispatch({
        type: 'CANCEL',
        status: typeof opts?.status == 'string' ? opts.status : hadChat ? 'Cancelled (chat continues).' : 'Cancelled.',
      })
      if (self.state.open && isMediaActive()) startKeepaliveAudio()
    } else if (action === 'keys') {
      openKeysDialog()
    } else if (action === 'sounds') {
      const next = !isSoundsOn()
      const wrote = _talker_write_bool_pref(_TALKER_SOUNDS_KEY, next)
      soundsMemoryOnly = !wrote
      if (!wrote) soundsFallback = next
      if (next) {
        unlockToneAudio()
        if (self.state.phase === 'waiting' && !pauseForHidden()) startWaitTick()
      } else {
        stopWaitTick()
        stopStatusSpeech()
        closeToneAudio()
      }
      render()
    } else if (action === 'earbuds') {
      if (!_talker_has_media_session()) {
        render()
        return
      }
      const next = !isEarbudsOn()
      if (next && (isMediaSwitchOn() || _talker_read_media_enabled())) {
        setMediaSwitchEnabled(false)
      }
      setEarbudsEnabled(next)
      if (next) {
        if (self.state.phase !== 'reading' && statusAudioPlayId == null) unlockAudio()
        unlockToneAudio()
        syncMediaSession()
        startKeepaliveAudio()
        if (self.state.phase === 'waiting' && !pauseForHidden() && isSoundsOn() && waitTickTimer == null) {
          startWaitTick()
        }
      } else if (!isMediaActive()) {
        teardownMediaSession()
        if (tickAudioPlayId != null) {
          tickAudioPlayId = null
          stopAudio()
        }
        if (self.state.phase === 'waiting') {
          if (pauseForHidden()) stopWaitTick()
          else if (isSoundsOn() && !isMediaSwitchOn() && waitTickTimer == null) startWaitTick()
        }
      }
      render()
    } else if (action === 'pocket') {
      if (pocketOn) {
        exitPocketMode()
        return
      }
      if (
        self.disposed ||
        !_talker_live() ||
        !self.state.open ||
        _talker_is_unavailable() ||
        window._modal_visible?.()
      ) {
        render()
        return
      }
      const mediaWasOn = isMediaSwitchOn() || _talker_read_media_enabled()
      if (mediaWasOn) setMediaSwitchEnabled(false)
      pocketOn = true
      try {
        if (typeof document.activeElement?.blur == 'function') document.activeElement.blur()
      } catch {}
      if (isMediaActive()) {
        if (self.state.phase !== 'reading' && statusAudioPlayId == null) unlockAudio()
        unlockToneAudio()
        syncMediaSession()
        startKeepaliveAudio()
      } else if (mediaWasOn) {
        unlockToneAudio()
      }
      if (self.state.phase === 'waiting' && !pauseForHidden() && isSoundsOn() && waitTickTimer == null) {
        startWaitTick()
      }
      if (!wakeLock || wakeLock.released === true) syncWakeLock({ force: true })
      render()
    } else if (action === 'media') {
      const next = !isMediaSwitchOn()
      setMediaSwitchEnabled(next)
      if (next) {
        if (isEarbudsOn() || _talker_read_earbuds_enabled()) {
          setEarbudsEnabled(false)
        }
        if (pocketOn) {
          exitPocketMode()
        }
        teardownMediaSession()
        stopWaitTick()
        stopStatusSpeech()
      } else if (self.state.phase === 'waiting' && !pauseForHidden() && isSoundsOn()) {
        unlockToneAudio()
        if (waitTickTimer == null) startWaitTick()
      }
      render()
    } else if (action === 'close') {
      if (self.state.phase !== 'idle' && self.state.phase !== 'reading') return
      folded = false
      pendingReveal = false
      transcriptOpen = false
      cancelPocketHold()
      pocketOn = false
      gen++
      clearReadCache()
      stopActivity({ reclaimKeepalive: false })
      closeToneAudio()
      dispatch({ type: 'CLOSE' })
    }
  }

  function stopForBackground() {
    if (self.disposed) return
    // Even after an item update flips deephash (before deferred disposal), tear down owned resources.
    if (!_talker_live()) {
      self.dispose()
      return
    }
    cancelPocketHold()
    wakeLockAttempted = false
    releaseWakeLock()
    if (isPocketActive()) renderCover()
    if (self.state.phase === 'listening') {
      gen++
      let kept = { kind: 'none', text: '', quote: '' }
      if (capture) {
        kept = extractCaptureDraft(capture)
        teardownCapture(capture)
        capture = null
      }
      if (kept.kind === 'key') {
        dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
      } else if (kept.kind === 'draft') {
        dispatch({ type: 'CANCEL', draft: kept.text, quote: kept.quote, status: _TALKER_DRAFT_HIDDEN_MSG })
      } else {
        dispatch({ type: 'CANCEL', status: 'Stopped when leaving the page.' })
      }
    } else if (self.state.phase === 'reading') {
      if (keepAliveInBackground()) return
      if (
        activeRead &&
        activeRead.isLive &&
        self.state.readStage === 'synthesizing' &&
        typeof activeRead.liveReplyText == 'string' &&
        activeRead.liveThread &&
        activeRead.liveRunGen === gen
      ) {
        const defer = {
          replyText: activeRead.liveReplyText,
          thread: { ...activeRead.liveThread },
          runGen: activeRead.liveRunGen,
        }
        endReading({ outcome: 'resolve', dispatchState: false })
        pendingLiveReply = defer
        dispatch({
          type: 'START_WAIT',
          thread: { ...defer.thread },
          chatId: defer.thread.id ?? null,
          chatName: defer.thread.name || defer.thread.label || '',
          status: 'Waiting to speak reply...',
        })
        return
      }
      endReading({ outcome: 'resolve', status: 'Stopped when leaving the page.' })
    } else if (self.state.phase === 'waiting') {
      if (keepAliveInBackground()) return
      if (pollTimer != null) {
        clearInterval(pollTimer)
        pollTimer = null
      }
      stopWaitTick()
      stopStatusSpeech()
    }
  }

  const onVisibility = () => {
    if (self.disposed) return
    if (document.visibilityState === 'hidden') {
      stopForBackground()
      return
    }
    if (!_talker_live()) {
      self.dispose()
      return
    }
    if (document.visibilityState === 'visible' && needsWakeLock()) {
      syncWakeLock({ force: true })
    }
    if (document.visibilityState === 'visible' && pendingReveal && self.state.open && folded) {
      pendingReveal = false
      folded = false
      render()
    }
    if (isPocketActive()) renderCover()
    if (document.visibilityState === 'visible' && self.state.phase === 'waiting') {
      if (pendingLiveReply && pendingLiveReply.runGen === gen) {
        const next = pendingLiveReply
        pendingLiveReply = null
        startLiveReplyReading(next.replyText, next.thread, next.runGen)
      } else if (pollFn) {
        if (pollTimer == null) pollTimer = setInterval(pollFn, _TALKER_POLL_MS)
        if (waitTickTimer == null) startWaitTick()
        pollFn()
      }
    }
  }
  const onPageHide = () => stopForBackground()
  const onBlur = () => {
    cancelPocketHold()
    if (readScrollGuard) readScrollGuard.fingerDown = false
  }
  const onNavChange = () => {
    if (self.disposed || !_talker_live() || !self.state.open || self.state.phase !== 'idle' || self.state.draft) return
    if ((readVoiceReady() || !!readCache) !== self.state.canPlay) render()
  }
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('blur', onBlur)
  window.addEventListener('hashchange', onNavChange)
  window.addEventListener('popstate', onNavChange)
  window.addEventListener('resize', syncPanelLayout)

  const startVoiceTalk = function (opts = null, { allowTextQuote = false } = {}) {
    if (self.disposed || !_talker_live()) return
    if (self.state.phase === 'listening' || self.state.phase === 'waiting') {
      if (!self.state.open) {
        pocketOn = false
        cancelPocketHold()
        self.state = { ...self.state, open: true }
      }
      render()
      return
    }
    const hasText = typeof opts?.text == 'string'
    let quote = ''
    if (!hasText) {
      if (opts != null && typeof opts == 'object' && opts.quote !== undefined) {
        quote = !isSelectionInOwnUi() && _talker_is_valid_quote(opts.quote) ? opts.quote : ''
      } else {
        quote = readSelectionQuote()
      }
    } else if (allowTextQuote) {
      quote = _talker_is_valid_quote(opts?.quote) ? opts.quote : ''
    }
    const thread = _talker_norm_thread(opts?.item ?? null)
    const openEvent = { thread, quote }
    if (_talker_is_unavailable()) {
      gen++
      stopActivity()
      dispatch({ ...openEvent, type: 'OPEN_IDLE', quote: '', status: _TALKER_UNAVAILABLE_MSG }, { tone: 'fail' })
      return
    }
    const keys = _talker_read_keys()
    if (keys.soniox && keys.xai) {
      if (hasText) startTextSync(opts.text, openEvent, thread, { quote })
      else startListeningSync(keys, openEvent)
      return
    }
    if (hasText) {
      promptKeysThen(
        openEvent,
        (saved, readyOpts) => startTextSync(opts.text, openEvent, thread, { ...readyOpts, quote }),
        { unlockOnConfirm: true }
      )
    } else {
      promptKeysThen(openEvent, () => dispatch({ type: 'SET_STATUS', status: _TALKER_KEYS_SAVED_MSG }))
    }
  }
  const voiceTalk = function (opts = null) {
    return startVoiceTalk(opts, { allowTextQuote: false })
  }
  voiceTalk.supportsText = true
  voiceTalk.selectionQuote = readSelectionQuote
  self.fn = voiceTalk

  function startReadingCore(
    arg = null,
    { isLive = false, liveReplyText = null, liveThread = null, liveRunGen = null, skipUnlock = false, skipKeyPrompt = false } = {}
  ) {
    if (arg?.signal?.aborted) return Promise.resolve()
    if (self.disposed || !_talker_live() || (!isLive && window._voice !== voiceRead)) {
      return Promise.reject(new Error('Voice reading is unavailable.'))
    }
    if (_talker_is_unavailable()) {
      return Promise.reject(new Error(_TALKER_VOICE_UNAVAILABLE_MSG))
    }
    if (self.state.phase === 'listening' || (!isLive && self.state.phase === 'waiting')) {
      return Promise.reject(new Error(_TALKER_VOICE_BUSY_MSG))
    }
    if (!isLive && self.state.draft) {
      return Promise.reject(new Error(_TALKER_VOICE_DRAFT_MSG))
    }
    if (activeRead) {
      endReading({ outcome: 'resolve', dispatchState: false })
    }
    const a = arg && typeof arg == 'object' ? arg : {}
    const explicitSection = _talker_is_connected_el(a.section) ? a.section : null
    let scope = _talker_voice_scope(explicitSection)
    if (scope && !isScopeVisibleOnPage(scope)) scope = null
    let voiceReply = _talker_voice_detect_reply(a.item, explicitSection)
    if (!isLive && typeof a.value === 'string' && voiceReply?.rawReply !== a.value) voiceReply = null
    if (isLive && typeof liveReplyText == 'string') {
      const arrivedSpoken = _talker_voice_prepare_reply(liveReplyText)
      const sameSpoken = !!voiceReply && voiceReply.spoken === arrivedSpoken
      if (!sameSpoken || voiceReply.rawReply !== liveReplyText) scope = null
      voiceReply = {
        spoken: arrivedSpoken,
        candValue: sameSpoken ? liveReplyText : null,
        rawReply: liveReplyText,
      }
    }
    const isDirect = !!voiceReply
    if (isDirect && !voiceReply.spoken) {
      const msg = 'Nothing to speak.'
      dispatch({ type: 'FAIL', status: msg })
      scheduleCanPlaySync()
      return Promise.reject(new Error(msg))
    }
    const keys = _talker_read_keys()
    const xaiKey = keys.xai
    const geminiKey = isDirect ? '' : keys.gemini
    const secrets = [keys.soniox, keys.xai, keys.gemini].filter(Boolean)
    keys.soniox = ''
    keys.xai = ''
    keys.gemini = ''
    const neededFields = isDirect ? _TALKER_VOICE_DIRECT_KEY_FIELDS : _TALKER_VOICE_SUMMARY_KEY_FIELDS
    const missingFields = neededFields.filter(f => (f === 'xai' ? !xaiKey : !geminiKey))
    if (missingFields.length) {
      if (skipKeyPrompt) {
        const msg = missingFields[0] === 'gemini' ? 'Missing Gemini API key.' : 'Missing xAI API key.'
        dispatch({ type: 'FAIL', status: msg })
        scheduleCanPlaySync()
        return Promise.reject(new Error(msg))
      }
      clearReadCache()
      const single = missingFields.length === 1
      const promptStatus = single
        ? missingFields[0] === 'gemini'
          ? 'Gemini API key needed.'
          : 'xAI API key needed.'
        : 'API keys needed.'
      const savedMsg = single ? _TALKER_VOICE_KEY_SAVED_MSG : _TALKER_VOICE_KEYS_SAVED_MSG
      promptKeysThen({}, () => dispatch({ type: 'SET_STATUS', status: savedMsg }), {
        fields: missingFields,
        status: promptStatus,
      })
      return Promise.resolve()
    }
    const targetLabel =
      typeof a.item?.label == 'string' && a.item.label
        ? a.item.label
        : typeof a.item?.name == 'string' && a.item.name
          ? a.item.name
          : ''
    const targetItem = a.item && typeof a.item == 'object' ? { id: a.item.id ?? null, label: a.item.label ?? null, name: a.item.name ?? null } : null
    const sectionValue = isDirect ? (isLive ? voiceReply.candValue : voiceReply.rawReply) : typeof a.value == 'string' ? a.value : null
    let prompt = ''
    let model = ''
    let cacheKey = ''
    if (isDirect) {
      if (_talker_contains_key(voiceReply.rawReply, secrets) || _talker_contains_key(voiceReply.spoken, secrets) || _talker_contains_key(_talker_spoken_words(voiceReply.spoken).text, secrets)) {
        const msg = 'Not spoken: text matched a saved API key.'
        dispatch({ type: 'FAIL', status: msg })
        scheduleCanPlaySync()
        return Promise.reject(new Error(msg))
      }
      cacheKey = 'direct\0' + voiceReply.spoken
    } else {
      prompt = typeof a.prompt == 'string' ? a.prompt : ''
      if (!prompt.trim()) {
        const msg = 'Nothing to summarize.'
        dispatch({ type: 'FAIL', status: msg })
        scheduleCanPlaySync()
        return Promise.reject(new Error(msg))
      }
      model = _talker_voice_model()
      if (_talker_contains_key(prompt, secrets) || _talker_contains_key(model, secrets)) {
        const msg = 'Not sent: text matched a saved API key.'
        dispatch({ type: 'FAIL', status: msg })
        scheduleCanPlaySync()
        return Promise.reject(new Error(msg))
      }
      cacheKey = 'summary\0' + model + '\0' + prompt
    }

    let resolveFn = null
    let rejectFn = null
    const promise = new Promise((resolve, reject) => {
      resolveFn = resolve
      rejectFn = reject
    })
    const signal = a.signal && typeof a.signal.addEventListener == 'function' ? a.signal : null
    const abortCtrl = typeof AbortController == 'function' ? new AbortController() : null
    const read = {
      resolve: resolveFn,
      reject: rejectFn,
      settled: false,
      abortCtrl,
      signal,
      onAbort: null,
      scope,
      targetLabel,
      targetItem,
      sectionValue, hadScope: !!scope, lastProbeAt: null,
      isDirect,
      isLive,
      liveReplyText: isLive && typeof liveReplyText == 'string' ? liveReplyText : null,
      liveThread: isLive && liveThread ? { ...liveThread } : null,
      liveRunGen: isLive ? liveRunGen : null,
      clock: createReadClock(),
      tickTimer: null,
      cueSync: null,
      cues: [],
      stopPoints: [],
      duration: 0,
      lastCueIdx: -2,
      playId: null,
    }
    if (signal) {
      read.onAbort = () => {
        if (activeRead !== read) return
        endReading({ outcome: 'resolve', status: 'Stopped.' })
        if (self.state.open && isMediaActive()) startKeepaliveAudio()
      }
      try {
        signal.addEventListener('abort', read.onAbort, { once: true })
      } catch {}
    }
    activeRead = read
    if (scope) setReadActiveClass(scope)
    if (!isDirect && _talker_has_highlights()) attachReadScrollGuard()

    if (readCache && readCache.key === cacheKey) {
      readCache.scope = scope
      readCache.targetLabel = targetLabel
      readCache.targetItem = targetItem
      readCache.sectionValue = sectionValue
      if (!skipUnlock) unlockToneAudio()
      startReadPlayback(read, readCache)
      return promise
    }

    if (scope) setReadWait(scope)
    if (!skipUnlock) {
      unlockAudio()
      unlockToneAudio()
    }
    dispatch({
      type: 'START_READ',
      readStage: isDirect ? 'synthesizing' : 'summarizing',
      readTarget: targetLabel,
      readLive: isLive,
      status: isDirect ? 'Generating speech...' : 'Summarizing...',
    })
    void runReadingPipeline(read, { isDirect, voiceReply, prompt, model, xaiKey, geminiKey, cacheKey })
    return promise
  }

  const voiceRead = function (arg = null) {
    if (pendingLiveHandoff && !pendingLiveHandoff.consumed) {
      const handoff = pendingLiveHandoff
      handoff.consumed = true
      return startReadingCore(arg, {
        isLive: true,
        liveReplyText: handoff.replyText,
        liveThread: handoff.thread,
        liveRunGen: handoff.runGen,
        skipUnlock: true,
        skipKeyPrompt: true,
      })
    }
    return startReadingCore(arg)
  }
  voiceRead.ownsControls = true
  self.voiceFn = voiceRead
  self.withdrawVoice = () => {
    if (activeRead) endReading({ outcome: 'resolve', status: 'Stopped.' })
  }

  self.dispose = () => {
    if (self.disposed) return
    self.disposed = true
    withdrawPill()
    gen++
    folded = false
    pendingReveal = false
    transcriptOpen = false
    cancelPocketHold()
    pocketOn = false
    wakeLockAttempted = false
    releaseWakeLock()
    self.state = {
      ...self.state,
      draft: '',
      quote: '',
      open: false,
      phase: 'idle',
      readStage: '',
      readTarget: '',
      readLive: false,
      readHint: '',
    }
    detachReadScrollGuard()
    stopActivity()
    clearReadCache()
    clearReadWait()
    clearReadHighlight()
    clearReadActiveClass()
    teardownMediaSession()
    closeToneAudio()
    if (typeof audio.removeEventListener == 'function') {
      audio.removeEventListener('play', onAudioPlay)
    }
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', onPageHide)
    window.removeEventListener('blur', onBlur)
    window.removeEventListener('hashchange', onNavChange)
    window.removeEventListener('popstate', onNavChange)
    window.removeEventListener('resize', syncPanelLayout)
    cover.remove()
    coverMounted = false
    coverPhaseEl.textContent = ''
    coverStatusEl.textContent = ''
    coverWakeEl.textContent = ''
    statusEl.className = 'talker-status'
    statusEl.textContent = ''
    unmountSheet()
    launcher.hidden = true
    launcher.remove()
    panel.remove()
    style.remove()
    if (window._voice === voiceRead) delete window._voice
    if (window._voice_talk_target_changed === syncSelectedTarget) delete window._voice_talk_target_changed
    if (window._voice_talk === voiceTalk) delete window._voice_talk
    if (window._talker === self) delete window._talker
  }
  self.sync = () => {
    wideMeasured = false
    render()
  }
  self.targetChangedFn = syncSelectedTarget

  window._talker = self
  window._voice_talk = voiceTalk
  window._voice_talk_target_changed = syncSelectedTarget
  if (typeof window._voice != 'function') window._voice = voiceRead
  render()
  return self
}

function _talker_watch() {
  if (typeof window == 'undefined' || typeof document == 'undefined') return
  _talker_reconcile()
  if (typeof _this?.dispatch_task == 'function') {
    const task = _this.dispatch_task(
      'talker',
      () => (_talker_live() ? void _talker_reconcile() : null),
      _TALKER_TICK_MS,
      _TALKER_TICK_MS
    )
    if (task) task._on_cancel = _talker_end
  }
}

function _talker_end() {
  if (_talker_live()) return
  const held = typeof window != 'undefined' ? window._talker : null
  if (held?.code === _talker_code && held.item === _talker_id) held.dispose()
}

function _init() {
  _talker_reconcile()
}

function _on_welcome() {
  _talker_watch()
}

function _on_install() {
  _talker_watch()
}

function _on_update() {
  _talker_watch()
}

function _on_item_change(id) {
  if (id == _talker_id) _talker_watch()
}
