// talker.js
// First-version in-page voice chat for MindPage (designed for iPhone home-screen WebKit, where no
// browser extension runs). Registers `window._voice_talk` (with `supportsText = true`, and without
// `supportsBackgroundText`) on writable non-shared pages only when no function is already present
// on `window` so an extension wins. Prerequisites (not declared as automatic dependencies so
// `talker` stays standalone): install `chat/vault` for new chats, and an item that defines
// `window._customize_child` (such as `todoer`) for follow-ups.
//
// Pipeline:
// - Toolbar pill and fallback launcher: offers one button as data (`{ name, icon, box, label,
//   title, on, sheet, press, change }`) on `window._key_buttons_pill` and calls
//   `window._key_buttons?.pill?.()` whenever `talker` owns `window._voice_talk` on a writable
//   non-shared page (withdrawing it otherwise or on disposal). `key_buttons` draws the pill in
//   the full-width bottom strip and reports `{ drawn, height, glass, layer }` through `change`
//   whenever drawn state, toolbar height (one or two floors), backdrop glass, or glass `layer`
//   changes (including `drawn: false` on desktop lower-right layout, keyboard up, too-narrow
//   width, or disposal). Neither item reads the other's elements or classes. While the pill is
//   drawn, the round launcher hides, the pill lights while open and closes an idle panel by the
//   same path as Close, and the panel docks full-width on top of the toolbar: while open and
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
//   without opening the editor. Follow-ups allocate the lowest unused `/<n>` child label under the
//   thread's last chat only when `window._customize_child` returns a non-empty string for that
//   item. When idle on a thread with no draft, `Tell` (`Tell me about this`) asks about the item
//   the panel names as a child chat (with no naming prompt and no fresh chat fallback), and `New`
//   (`New chat`) starts listening for a new chat at once when both keys are saved (and after the
//   keys dialog only on the next tap of `New`).
// - Unnamed target: when the round launcher opens on a selected item that accepts chat children
//   but has no unique label yet (and default naming is ready), the panel shows
//   `item selected on open` without naming it on open (the unnamed pin clears on Close or an empty
//   reopen); on the first write (`Tell` or a spoken/typed follow-up), `window._voice_talk_name`
//   rechecks that the same item is still selected and silently assigns the default label before
//   creating the child chat. A refused naming creates no child (a cancel observed before child
//   creation prevents the child while leaving the assigned label).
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
//   active phase (listening, finalizing, waiting, speaking, and replay), re-requested if the page
//   becomes visible again and released when idle, closed, or disposed.
// - Reply: while the page is in the foreground (or hidden with Media Session active),
//   polls every 2 s (up to 10 min) for the bridge publisher's canonical reply attached directly
//   after the submitted user turn, reading ONLY the app's validated `vaultScan.candidates` via
//   `window.__item(id)` while showing the item's live status text.
// - Speaking: takes text above the first line containing only `---`, strips light Markdown, caps
//   at 1,200 UTF-16 code units, posts JSON to https://api.x.ai/v1/tts (voice `eve`), and plays
//   through the single <audio> element unlocked synchronously during the user's tap.
// - Keys: `mindpage_soniox_api_key` and `mindpage_xai_api_key` in localStorage, prompted via one
//   native `window._modal` plain-text dialog per missing key (`autocomplete: 'off'`). Keys are
//   read only on demand, never kept on `window._talker`, never logged, and never put into item
//   text or panel messages. After saving keys during a voice talk, tap `Talk` or `New` again so
//   recording starts inside a fresh tap (sending supplied text proceeds immediately); use `Keys`
//   when idle to inspect or forget saved keys.
// - Background: leaving the foreground stops recording without sending (keeping narrowed key-free
//   words as an in-memory draft if any were heard), pauses reply polling, aborts any in-flight
//   speech download, and stops playback (even if the item's code was just updated); pending
//   waiting resumes once visible again. With Media Session available and `Earbuds` or `Pocket` on, a hidden page still
//   stops listening, and goes on waiting for a reply, fetching its speech, and playing it.
// - Feedback sounds (`Sounds` switch, default on, `mindpage_talker_sounds`): low-volume Web Audio
//   tones generated by the page (no sound files, no network) for listening started, message sent,
//   waiting ticks every 4 s after chat creation, cancelled, and failures. The tone AudioContext is
//   created or resumed inside unlock taps (and resumed on Send/Cancel/Stop/Replay taps), closed on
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
//   skipped (so a status that comes back after another one is spoken again), never stored for
//   `Replay`, sent to xAI's speech service like a reply's text with fetch and playback errors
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
//   page still stops listening but does not pause waiting or stop speaking. Turning it off,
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
const _TALKER_INCOMPLETE_MSG = 'Not sent: the recording did not finish. Try again.'
const _TALKER_UNAVAILABLE_MSG = 'Voice chat is unavailable on a read-only or shared page.'
const _TALKER_PARENT_CHANGED_MSG = 'This item changed. Close the panel and open it on the item again.'
const _TALKER_DRAFT_PARENT_CHANGED_MSG = 'This item changed. Send as new, or discard.'
const _TALKER_NAME_FAILED_MSG = "This item could not be given a label. Use the list's talk button."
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
]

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
  speaking: 'Speaking',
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
.talker-status[hidden] { display: none; }
.talker-actions {
  display: grid;
  align-items: stretch;
  gap: 8px;
}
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
.talker-btn.primary {
  background: #2b7de9;
  border-color: #2b7de9;
  color: #fff;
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
  .talker-close > svg { width: 16px; height: 16px; }
  .talker-btn {
    font-size: 15px;
    min-height: 72px;
    padding: 12px 6px;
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
    hasReplay: false,
    draft: '',
    quote: '',
    finalText: '',
    interimText: '',
    status: '',
    chatName: '',
    chatId: null,
    micReady: false,
    finalizing: false,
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
  const threadChanged = hasThread && _talker_thread_key(nextThread) !== _talker_thread_key(state.thread)
  switch (event.type) {
    case 'START_LISTEN':
      return {
        ...state,
        open: true,
        phase: 'listening',
        thread: nextThread,
        newChat: !!event.newChat,
        hasReplay: threadChanged ? false : state.hasReplay,
        draft: '',
        quote: _talker_is_valid_quote(event.quote) ? event.quote : '',
        finalText: '',
        interimText: '',
        chatId: null,
        micReady: false,
        finalizing: false,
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
        hasReplay: threadChanged ? false : state.hasReplay,
        draft: '',
        quote: '',
        finalText: '',
        interimText: '',
        chatId: null,
        micReady: false,
        finalizing: false,
        status: event.status ?? '',
      }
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
        hasReplay: threadChanged ? false : state.hasReplay,
        draft: '',
        quote: '',
        finalText: '',
        interimText: '',
        micReady: false,
        finalizing: false,
        chatId: event.chatId ?? null,
        chatName: event.chatName ?? '',
        status: event.status ?? 'Creating chat...',
      }
    case 'WAIT_STATUS':
      if (state.phase !== 'waiting') return state
      return {
        ...state,
        thread: nextThread,
        hasReplay: event.hasReplay !== undefined ? !!event.hasReplay : state.hasReplay,
        chatId: event.chatId !== undefined ? event.chatId : state.chatId,
        chatName: event.chatName !== undefined ? event.chatName : state.chatName,
        status: event.status !== undefined ? event.status : state.status,
      }
    case 'START_SPEAK':
      if (state.phase !== 'waiting' && !(state.phase === 'idle' && state.hasReplay)) return state
      return {
        ...state,
        open: true,
        phase: 'speaking',
        chatId: null,
        finalizing: false,
        hasReplay: event.hasReplay !== undefined ? !!event.hasReplay : true,
        status: event.status ?? 'Speaking...',
      }
    case 'SPEAK_DONE':
      if (state.phase !== 'speaking') return state
      return { ...state, phase: 'idle', status: event.status ?? '' }
    case 'STOP_SPEAK':
      if (state.phase !== 'speaking') return state
      return { ...state, phase: 'idle', status: event.status ?? 'Stopped.' }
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
        hasReplay: event.hasReplay !== undefined ? !!event.hasReplay : state.hasReplay,
        status: event.status ?? 'Error.',
      }
    }
    case 'SET_STATUS':
      return state.open ? { ...state, status: event.status ?? '' } : state
    case 'CLOSE':
      if (state.phase !== 'idle') return state
      return {
        ...state,
        open: false,
        thread: state.thread?.unnamed === true ? null : state.thread,
        newChat: false,
        draft: '',
        quote: '',
        finalText: '',
        interimText: '',
        chatId: null,
        finalizing: false,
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
    if (state.hasReplay) out.push({ id: 'replay', label: 'Replay', weight: 1 })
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
    return [{ id: 'cancel', label: 'Cancel', weight: 1 }]
  }
  if (state.phase === 'speaking') {
    return [
      { id: 'stop', label: 'Stop', primary: true, weight: 2 },
      { id: 'talk', label: 'Talk', weight: 1 },
    ]
  }
  return []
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
  { ownsHook = false, readonly = false, sharedOrigin = false, fixedShared = false, pillDrawn = false } = {}
) {
  return _talker_offer_pill({ ownsHook, readonly, sharedOrigin, fixedShared }) && !state?.open && !pillDrawn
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
  if (_talker_is_shared_origin() || !storage) return { soniox: '', xai: '' }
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
  }
}

function _talker_secret_values(storage = _talker_default_storage()) {
  const keys = _talker_read_keys(storage)
  return [keys.soniox, keys.xai].filter(Boolean)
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
  if (command !== 'play' && command !== 'pause') return null
  const primary = _talker_buttons(state).find(b => b.primary)
  if (!primary || primary.disabled) return null
  return primary.id
}

// Modal.svelte natively supports one `<input id="modal-input">`, so ask one plain-text dialog per
// missing key (matching updater.js's github_token) and write to storage only once all prompts are
// confirmed with non-empty trimmed values.
async function _talker_ensure_keys(
  storage = _talker_default_storage(),
  modalFn = typeof window != 'undefined' ? window._modal : null,
  { onLastConfirm = null, shouldContinue = null } = {}
) {
  if (_talker_is_shared_origin() || _talker_is_fixed_shared_view() || !storage) return null
  const current = _talker_read_keys(storage)
  const missing = _TALKER_KEY_SPECS.filter(spec => !current[spec.field])
  if (!missing.length) return current
  if (typeof modalFn != 'function') return null
  const entered = {}
  for (let i = 0; i < missing.length; i++) {
    const spec = missing[i]
    const isLast = i === missing.length - 1
    const content =
      `Voice chat needs your ${spec.label} API key for ${spec.purpose}. ` +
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
  }
}

// ---- MindPage chat creation and validated reply reading

function _talker_next_child_label(baseLabel, existsFn) {
  const base = baseLabel.startsWith('#') ? baseLabel : '#' + baseLabel
  let suffix = 0
  while (existsFn(base + '/' + suffix)) suffix++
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
  held.sync()
}

function _talker_create() {
  const self = {
    code: _talker_code,
    item: _talker_id,
    disposed: false,
    fn: null,
    state: _talker_initial_state(),
    sync: null,
    dispose: null,
  }

  let gen = 0
  let audioGen = 0
  let audioUrl = null
  let capture = null
  let pollTimer = null
  let pollFn = null
  let ttsAbort = null
  let activeSpeak = null
  let pendingSpeak = null
  let pendingPlayGen = null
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
  let pillHost = { drawn: false, height: 0, glass: { ..._TALKER_GLASS_DEFAULT }, layer: _TALKER_LAYER_DEFAULT }
  let ownPill = null
  let lastPillSig = ''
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
  headEl.appendChild(phaseEl)
  headEl.appendChild(targetEl)

  const transcriptEl = document.createElement('div')
  transcriptEl.className = 'talker-transcript'
  transcriptEl.hidden = true
  const finalEl = document.createElement('span')
  const interimEl = document.createElement('span')
  interimEl.className = 'talker-interim'
  transcriptEl.appendChild(finalEl)
  transcriptEl.appendChild(interimEl)

  const statusEl = document.createElement('div')
  statusEl.className = 'talker-status'
  statusEl.hidden = true

  const actionsEl = document.createElement('div')
  actionsEl.className = 'talker-actions'

  const optionsEl = document.createElement('div')
  optionsEl.className = 'talker-options'

  const makeSwitch = (label, switchId) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'talker-switch'
    btn.dataset.talkerSwitch = switchId
    btn.textContent = label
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
  const soundsBtn = makeSwitch('Sounds', 'sounds')
  const earbudsBtn = makeSwitch('Earbuds', 'earbuds')
  const mediaBtn = makeSwitch('Media', 'media')
  const pocketBtn = makeSwitch('Pocket', 'pocket')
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

  const stopProp = e => e.stopPropagation()
  const preventTake = e => {
    e.preventDefault()
    e.stopPropagation()
  }
  const isNodeInOwnUi = node => {
    if (!node) return false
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
        cur = cur.parentNode ?? cur.parent ?? null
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
    dispatch(
      picked
        ? { type: 'OPEN_IDLE', thread: picked }
        : self.state.thread?.unnamed === true
          ? { type: 'OPEN_IDLE', thread: null }
          : { type: 'OPEN_IDLE' }
    )
    if (self.state.open && isMediaActive()) startKeepaliveAudio()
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

  function clearAudioUrl() {
    if (!audioUrl) return
    const prev = audioUrl
    audioUrl = null
    try {
      URL.revokeObjectURL(prev)
    } catch {}
  }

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
    audio.onended = null
    audio.onerror = null
    try {
      audio.pause()
      audio.currentTime = 0
    } catch {}
    clearStatusAudioUrl()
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

  function stopTtsFetch() {
    if (!ttsAbort) return
    const ac = ttsAbort
    ttsAbort = null
    try {
      ac.abort()
    } catch {}
  }

  function stopActivity({ reclaimKeepalive = true } = {}) {
    if (capture) {
      teardownCapture(capture, { reclaimKeepalive })
      capture = null
    }
    activeSpeak = null
    pendingSpeak = null
    pendingPlayGen = null
    stopPoll()
    stopWaitTick()
    stopStatusSpeech()
    stopTtsFetch()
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
    coverPhaseEl.textContent = _TALKER_PHASE_LABEL[st.phase] ?? 'Voice'
    coverStatusEl.hidden = !st.status
    coverStatusEl.textContent = st.status
    const showWakeWarn =
      document.visibilityState !== 'hidden' && !wakeLockPending && (!wakeLock || wakeLock.released === true)
    coverWakeEl.hidden = !showWakeWarn
    coverWakeEl.textContent = showWakeWarn ? _TALKER_POCKET_WAKE_WARN : ''
  }

  function onPillPress() {
    if (self.disposed || !_talker_live() || window._modal_visible?.()) return
    if (self.state.open) {
      if (self.state.phase === 'idle') handleAction('close')
      return
    }
    openFromLauncher()
  }

  function measurePanelHeight() {
    if (typeof panel.getBoundingClientRect == 'function') {
      const r = panel.getBoundingClientRect()
      if (r && Number.isFinite(r.height) && r.height > 0) return r.height
    }
    const oh = Number(panel.offsetHeight)
    return Number.isFinite(oh) && oh > 0 ? oh : 0
  }

  function syncSheetRect() {
    if (!sheetMounted || self.disposed || !self.state.open || !pillHost.drawn) return
    const nextH = pillHost.height + measurePanelHeight() + 'px'
    if (sheet.style && sheet.style.height !== nextH) sheet.style.height = nextH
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
    const active = !self.disposed && _talker_live() && self.state.open && pillHost.drawn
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
            syncSheetRect()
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
    const same =
      pillHost.drawn === drawn &&
      pillHost.height === height &&
      pillHost.layer === layer &&
      pillHost.glass.fill === glass.fill &&
      pillHost.glass.blur === glass.blur &&
      pillHost.glass.border === glass.border &&
      pillHost.glass.shadow === glass.shadow &&
      pillHost.glass.shadow_blur === glass.shadow_blur
    if (same) return
    pillHost = { drawn, height, glass, layer }
    if (_talker_live()) render()
  }

  function withdrawPill() {
    const prev = ownPill
    ownPill = null
    lastPillSig = ''
    pillHost = { drawn: false, height: 0, glass: pillHost.glass, layer: pillHost.layer }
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
    const on = !!self.state.open
    const sheetOn = !!(on && pillHost.drawn)
    const title = !on ? 'Open voice chat' : self.state.phase === 'idle' ? 'Close voice chat' : 'Voice chat'
    const sig = `${on ? 1 : 0}|${sheetOn ? 1 : 0}|${title}`
    if (!ownPill) {
      ownPill = {
        name: 'voice',
        icon: _TALKER_MIC_PATH,
        box: 16,
        label: 'Voice',
        title,
        on,
        sheet: sheetOn,
        press: onPillPress,
        change: onPillChange,
      }
    } else {
      ownPill.title = title
      ownPill.on = on
      ownPill.sheet = sheetOn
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
    panel.className = pillHost.drawn ? 'talker-panel docked' : 'talker-panel'
    if (panel.style) panel.style.bottom = pillHost.drawn ? barH + 'px' : ''
    panel.hidden = !st.open
    launcher.hidden = !_talker_show_launcher(st, {
      ownsHook: window._voice_talk === voiceTalk,
      readonly: !!window._readonly,
      sharedOrigin: _talker_is_shared_origin(),
      fixedShared: _talker_is_fixed_shared_view(),
      pillDrawn: pillHost.drawn,
    })
    renderCover()
    if (!st.open) {
      unmountSheet()
      transcriptEl.hidden = true
      finalEl.textContent = ''
      interimEl.textContent = ''
      return
    }
    phaseEl.textContent = _TALKER_PHASE_LABEL[st.phase] ?? 'Voice'
    targetEl.textContent =
      st.phase === 'waiting' && st.chatName
        ? st.chatName
        : st.thread && !st.newChat
          ? st.thread.unnamed === true
            ? 'item selected on open'
            : st.thread.name || st.thread.label || 'follow-up'
          : 'new chat'
    const quotePrefix = _talker_is_valid_quote(st.quote) ? '"' + st.quote + '" ' : ''
    if (st.phase === 'listening') {
      transcriptEl.hidden = false
      if (st.finalText || st.interimText) {
        finalEl.textContent = quotePrefix + st.finalText
        interimEl.textContent = st.interimText
      } else {
        finalEl.textContent = quotePrefix
        interimEl.textContent = st.micReady ? 'Speak now...' : 'Starting microphone...'
      }
    } else if (st.phase === 'idle' && st.draft) {
      transcriptEl.hidden = false
      finalEl.textContent = quotePrefix + st.draft
      interimEl.textContent = ''
    } else {
      transcriptEl.hidden = true
      finalEl.textContent = ''
      interimEl.textContent = ''
    }
    statusEl.hidden = !st.status
    statusEl.textContent = st.status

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

    const buttons = _talker_buttons(st)
    const key = JSON.stringify(buttons)
    if (key === renderedBtnKey) {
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
        btn.innerHTML = _TALKER_CLOSE_SVG
        btn.setAttribute('aria-label', spec.label)
        btn.setAttribute('title', spec.title || spec.label)
        btn.dataset.talkerPlace = 'head'
      } else if (spec.place === 'options') {
        btn.className = 'talker-switch talker-keys'
        btn.textContent = spec.label
        if (spec.title) btn.setAttribute('title', spec.title)
        btn.dataset.talkerPlace = 'options'
      } else {
        const weight = Number.isInteger(spec.weight) && spec.weight > 0 ? spec.weight : 1
        actionWeights.push(weight)
        btn.className =
          'talker-btn' +
          (spec.primary ? ' primary' : '') +
          (spec.pressed ? ' on' : '') +
          (spec.secondary ? ' secondary' : '')
        btn.textContent = spec.label
        btn.dataset.talkerWeight = String(weight)
        if (spec.ariaLabel) btn.setAttribute('aria-label', spec.ariaLabel)
        if (spec.title) btn.setAttribute('title', spec.title)
        if (spec.toggle) btn.setAttribute('aria-pressed', spec.pressed ? 'true' : 'false')
      }
      if (spec.disabled) btn.disabled = true
      const action = spec.id
      const runAction = () => {
        if (self.disposed || !_talker_live() || btn.disabled) return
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
    if (actionsEl.style) {
      actionsEl.style.gridTemplateColumns = actionWeights.map(w => `minmax(0, ${w}fr)`).join(' ')
    }
    syncSheet()
  }

  function dispatch(event, opts = null) {
    if (self.disposed || !_talker_live()) return
    const prev = self.state
    const hadReplay = prev.hasReplay
    self.state = _talker_transition(prev, event)
    if (!self.state.open || (!prev.open && self.state.open)) {
      pocketOn = false
      cancelPocketHold()
    }
    if (hadReplay && !self.state.hasReplay) clearAudioUrl()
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

  function playStoredAudio() {
    if (self.disposed || !_talker_live() || !audioUrl) return
    stopStatusSpeech()
    stopAudio()
    const playId = audioGen
    audio.muted = false
    audio.src = audioUrl
    try {
      audio.currentTime = 0
    } catch {}
    audio.onended = () => {
      if (audioGen !== playId || self.disposed || !_talker_live()) return
      dispatch({ type: 'SPEAK_DONE', status: '' })
      if (self.state.open && isMediaActive()) startKeepaliveAudio()
    }
    audio.onerror = () => {
      if (audioGen !== playId || self.disposed || !_talker_live()) return
      dispatch({ type: 'FAIL', hasReplay: true, status: 'Could not play audio reply.' })
    }
    dispatch({ type: 'START_SPEAK', hasReplay: true, status: 'Speaking...' })
    try {
      const p = audio.play()
      if (p && typeof p.catch == 'function') {
        p.catch(() => {
          if (audioGen !== playId || self.disposed || !_talker_live()) return
          dispatch({ type: 'FAIL', hasReplay: true, status: 'Tap Replay to play the reply.' })
        })
      }
    } catch {
      dispatch({ type: 'FAIL', hasReplay: true, status: 'Tap Replay to play the reply.' })
    }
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
      activeSpeak ||
      pendingSpeak ||
      pendingPlayGen != null ||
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
    const keys = _talker_read_keys()
    const secrets = [keys.soniox, keys.xai].filter(Boolean)
    const xaiKey = keys.xai
    keys.soniox = ''
    keys.xai = ''
    if (
      !xaiKey ||
      _talker_contains_key(rawStatus, secrets) ||
      _talker_contains_key(narrowed, secrets) ||
      _talker_contains_key(spoken, secrets)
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
          text: spoken,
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
        activeSpeak ||
        pendingSpeak ||
        pendingPlayGen != null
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
      activeSpeak ||
      pendingSpeak ||
      pendingPlayGen != null ||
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

  async function speakReply(replyText, runGen) {
    if (runGen !== gen || self.disposed || !_talker_live()) return
    stopStatusSpeech()
    if (pauseForHidden()) {
      pendingSpeak = { text: replyText, runGen }
      return
    }
    const spoken = _talker_spoken_text(replyText)
    if (!spoken) {
      dispatch({ type: 'FAIL', status: 'Reply had no speakable text.' })
      return
    }
    const keys = _talker_read_keys()
    const secrets = [keys.soniox, keys.xai].filter(Boolean)
    const xaiKey = keys.xai
    keys.soniox = ''
    keys.xai = ''
    if (_talker_contains_key(replyText, secrets) || _talker_contains_key(spoken, secrets)) {
      dispatch({ type: 'FAIL', status: 'Not spoken: reply matched a saved API key.' })
      return
    }
    if (!xaiKey) {
      dispatch({ type: 'FAIL', status: 'Missing xAI API key.' })
      return
    }
    stopTtsFetch()
    const ac = typeof AbortController == 'function' ? new AbortController() : null
    const entry = { text: replyText, runGen }
    activeSpeak = entry
    pendingSpeak = null
    pendingPlayGen = null
    ttsAbort = ac
    dispatch({ type: 'WAIT_STATUS', status: 'Generating speech...' })
    let resp
    let rawBlob
    let readingBody = false
    try {
      resp = await fetch(_TALKER_XAI_TTS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + xaiKey,
        },
        body: JSON.stringify({
          text: spoken,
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
      if (runGen !== gen || self.disposed || !_talker_live() || ac?.signal?.aborted) return
      if (!resp?.ok) {
        dispatch({ type: 'FAIL', status: _talker_xai_http_error(resp?.status) })
        return
      }
      readingBody = true
      rawBlob = await resp.blob()
    } catch (err) {
      if (!self.disposed && _talker_live() && runGen === gen && err?.name !== 'AbortError' && !ac?.signal?.aborted) {
        dispatch({ type: 'FAIL', status: readingBody ? 'Could not read audio reply.' : 'Speech request failed.' })
      }
      return
    } finally {
      if (ttsAbort === ac) ttsAbort = null
      if (activeSpeak === entry) activeSpeak = null
    }
    if (runGen !== gen || self.disposed || !_talker_live() || ac?.signal?.aborted) return
    if (!rawBlob || rawBlob.size === 0) {
      dispatch({ type: 'FAIL', status: 'Empty audio reply.' })
      return
    }
    const typed = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: 'audio/mpeg' })
    clearAudioUrl()
    audioUrl = URL.createObjectURL(typed)
    if (pauseForHidden()) {
      pendingPlayGen = runGen
      dispatch({ type: 'WAIT_STATUS', hasReplay: true, status: 'Reply ready.' })
      return
    }
    playStoredAudio()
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
        ? 'item selected on open'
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
        speakReply(reply, runGen)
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
        hasReplay: false,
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
    const turnKeys = [sonioxKey, keys?.xai].filter(k => typeof k == 'string' && k.length > 0)
    if (keys) {
      keys.soniox = ''
      keys.xai = ''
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

  function promptKeysThen(openEvent, onReady, { unlockOnConfirm = false } = {}) {
    stopActivity()
    const runGen = ++gen
    let unlocked = false
    dispatch({ ...openEvent, type: 'OPEN_IDLE', status: 'API keys needed.' })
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
      shouldContinue: () => runGen === gen && !self.disposed && _talker_live(),
    }).then(keys => {
      if (runGen !== gen || self.disposed || !_talker_live()) return
      if (!keys) {
        dispatch({ type: 'SET_STATUS', status: 'Keys not saved.' })
        return
      }
      onReady(keys, { skipUnlock: unlocked })
    })
  }

  function openKeysDialog() {
    if (typeof window._modal != 'function') return
    if (_talker_is_shared_origin() || _talker_is_fixed_shared_view()) {
      dispatch({ type: 'SET_STATUS', status: 'Keys are unavailable on a shared page.' }, { tone: 'fail' })
      return
    }
    const current = _talker_read_keys()
    const anySaved = !!(current.soniox || current.xai)
    const runGen = gen
    if (anySaved) {
      const summary =
        `Soniox key: ${current.soniox ? 'saved' : 'not set'}. ` +
        `xAI key: ${current.xai ? 'saved' : 'not set'}. ` +
        'Forget saved voice chat API keys from this browser?'
      window._modal(summary, { confirm: 'Forget keys', cancel: 'Cancel', background: 'cancel' }).then(res => {
        if (runGen !== gen || self.disposed || !_talker_live()) return
        if (res === true) {
          const ok = _talker_forget_keys()
          dispatch(
            { type: 'SET_STATUS', status: ok ? 'Keys forgotten.' : 'Could not clear keys.' },
            ok ? null : { tone: 'fail' }
          )
        }
      })
      return
    }
    window._modal('No voice chat API keys are saved in this browser.', {
      confirm: 'Enter keys',
      cancel: 'Close',
      background: 'cancel',
    }).then(res => {
      if (runGen !== gen || self.disposed || !_talker_live() || res !== true) return
      promptKeysThen({}, () => dispatch({ type: 'SET_STATUS', status: _TALKER_KEYS_SAVED_MSG }))
    })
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
      const wasWaiting = self.state.phase === 'waiting'
      gen++
      stopActivity()
      dispatch({
        type: 'CANCEL',
        status: typeof opts?.status == 'string' ? opts.status : wasWaiting ? 'Cancelled (chat continues).' : 'Cancelled.',
      })
      if (self.state.open && isMediaActive()) startKeepaliveAudio()
    } else if (action === 'stop') {
      resumeToneAudio()
      stopStatusSpeech()
      stopAudio()
      dispatch({ type: 'STOP_SPEAK', status: 'Stopped.' })
      if (self.state.open && isMediaActive()) startKeepaliveAudio()
    } else if (action === 'replay') {
      resumeToneAudio()
      playStoredAudio()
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
        if (self.state.phase !== 'speaking' && statusAudioPlayId == null) unlockAudio()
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
        if (self.state.phase !== 'speaking' && statusAudioPlayId == null) unlockAudio()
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
      if (self.state.phase !== 'idle') return
      cancelPocketHold()
      pocketOn = false
      gen++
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
    } else if (self.state.phase === 'speaking') {
      if (keepAliveInBackground()) return
      stopAudio()
      dispatch({ type: 'STOP_SPEAK', status: 'Stopped when leaving the page.' })
    } else if (self.state.phase === 'waiting') {
      if (keepAliveInBackground()) return
      if (pollTimer != null) {
        clearInterval(pollTimer)
        pollTimer = null
      }
      stopWaitTick()
      stopStatusSpeech()
      if (activeSpeak && activeSpeak.runGen === gen) {
        pendingSpeak = activeSpeak
        stopTtsFetch()
      }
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
    if (isPocketActive()) renderCover()
    if (document.visibilityState === 'visible' && self.state.phase === 'waiting') {
      if (pendingPlayGen === gen && audioUrl) {
        pendingPlayGen = null
        playStoredAudio()
      } else if (pendingSpeak && pendingSpeak.runGen === gen) {
        const next = pendingSpeak
        pendingSpeak = null
        if (waitTickTimer == null) startWaitTick()
        speakReply(next.text, next.runGen)
      } else if (pollFn) {
        if (pollTimer == null) pollTimer = setInterval(pollFn, _TALKER_POLL_MS)
        if (waitTickTimer == null) startWaitTick()
        pollFn()
      }
    }
  }
  const onPageHide = () => stopForBackground()
  const onBlur = () => cancelPocketHold()
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('blur', onBlur)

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

  self.dispose = () => {
    if (self.disposed) return
    self.disposed = true
    withdrawPill()
    gen++
    cancelPocketHold()
    pocketOn = false
    wakeLockAttempted = false
    releaseWakeLock()
    self.state = { ...self.state, draft: '', quote: '', open: false, phase: 'idle' }
    stopActivity()
    teardownMediaSession()
    closeToneAudio()
    clearAudioUrl()
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', onPageHide)
    window.removeEventListener('blur', onBlur)
    cover.remove()
    coverMounted = false
    coverPhaseEl.textContent = ''
    coverStatusEl.textContent = ''
    coverWakeEl.textContent = ''
    unmountSheet()
    launcher.hidden = true
    launcher.remove()
    panel.remove()
    style.remove()
    if (window._voice_talk === voiceTalk) delete window._voice_talk
    if (window._talker === self) delete window._talker
  }
  self.sync = render

  window._talker = self
  window._voice_talk = voiceTalk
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
