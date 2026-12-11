// talker.js
// First-version in-page voice chat for MindPage (designed for iPhone home-screen WebKit, where no
// browser extension runs). Registers `window._voice_talk` (with `supportsText = true`, and without
// `supportsBackgroundText`) when no function is already present on `window` so an extension wins.
//
// Pipeline:
// - Listening: getUserMedia -> AudioWorklet (ScriptProcessorNode fallback) -> resampled 16 kHz
//   mono PCM s16le -> wss://stt-rt.soniox.com/transcribe-websocket via subprotocol
//   `['soniox-api-key', key]` (no `api_key` in the JSON start frame; model stt-rt-v6).
// - Sending: narrows transcript strictly to plain single-line text behind the fixed `[voice] `
//   prefix; drops empty transcripts and transcripts ending in "cancel message". New chats invoke
//   `window._create('/vault ' + payload, { command: true, edit: false, save: true, return_alerts: true })`.
//   Follow-ups allocate the lowest unused `/<n>` child label under the thread's last chat only
//   when `window._customize_child` returns a non-empty string for that item.
// - Reply: polls every 2 s (up to 10 min) reading ONLY the app's validated `vaultScan.candidates`
//   via `window.__item(id)` while showing the item's live status text.
// - Speaking: takes text above the first line containing only `---`, strips light Markdown, caps
//   at 1,200 UTF-16 code units, posts JSON to https://api.x.ai/v1/tts (voice `eve`), and plays
//   through the single <audio> element unlocked synchronously during the user's tap.
// - Keys: `mindpage_soniox_api_key` and `mindpage_xai_api_key` in localStorage, prompted via one
//   native `window._modal` plain-text dialog per missing key (`autocomplete: 'off'`). Keys are
//   read only on demand, never kept on `window._talker`, never logged, and never put into item
//   text or panel messages.

const _talker_code = typeof _this != 'undefined' ? _this?.deephash ?? null : null
const _talker_id = typeof _this != 'undefined' ? _this?.id ?? null : null

const _TALKER_LABEL = '#' + 'talker'
const _TALKER_VAULT_BASE = '#' + 'chat/vault'
const _TALKER_PREFIX = '[voice] '
const _TALKER_SONIOX_URL = 'wss://stt-rt.soniox.com/transcribe-websocket'
const _TALKER_SONIOX_MODEL = 'stt-rt-v6'
const _TALKER_XAI_TTS_URL = 'https://api.x.ai/v1/tts'
const _TALKER_XAI_VOICE = 'eve'
const _TALKER_SAMPLE_RATE = 16000
const _TALKER_BATCH_SEC = 0.1
const _TALKER_PREOPEN_MAX_BYTES = 320000 // ~10 s of 16 kHz mono 16-bit PCM while socket opens
const _TALKER_FINALIZE_MS = 6000
const _TALKER_POLL_MS = 2000
const _TALKER_WAIT_TIMEOUT_MS = 10 * 60 * 1000
const _TALKER_SPOKEN_MAX = 1200
const _TALKER_TICK_MS = 15000
const _TALKER_KEYS_SAVED_MSG = 'Keys saved. Tap Talk to start.'
const _TALKER_INCOMPLETE_MSG = 'Not sent: the recording did not finish. Tap Talk to try again.'
const _TALKER_UNAVAILABLE_MSG = 'Voice chat is unavailable on a read-only or shared page.'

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
    purpose: 'speaking replies with Eve',
    url: 'https://console.x.ai',
    host: 'console.x.ai',
  },
]

// 8 samples (1 ms) of 8 kHz mono 8-bit unsigned PCM silence used to unlock <audio> on a tap.
const _TALKER_SILENT_WAV =
  'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA=='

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
const _TALKER_SPACE_RUN = /[\s\u0085\u2028\u2029]+/gu
const _TALKER_TRAIL_PUNCT = /[ .,;:?!'"()\-+%=]+$/g
const _TALKER_CANCEL_RE = /(?:^|[^\p{L}\p{N}])cancel message$/iu
const _TALKER_META_TAG_RE = /^<[^<>]+>$/
const _TALKER_FIN_TAG = '<fin>'
// Active bridge publisher opener matching FOOTER_NAME_PATTERN (lib/mindpage_inert_bridge.py)
// and _bridge_tail (external/mind.items/pusher.js); quantifier syntax avoids raw macro openers.
const _TALKER_BRIDGE_OPENER_RE =
  /^<{2}agent\('vault\/[a-z0-9_]+ · run [0-9a-f]{8}(?: · \$(?:0|[1-9][0-9]*)\.[0-9][0-9](?: \(sub\))?)? · (?:0|[1-9][0-9]*)s'\)>{2}$/
const _TALKER_ROLE_LINE_RE = /^ *<{2} *(?:system|user|_?agent|tool)(?: *\([^\n]*\))? *>{2}/i
const _TALKER_USER_PREFIX = '<' + '<user>' + '> '
const _TALKER_MIC_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="M8 2.2a2.1 2.1 0 0 1 2.1 2.1v3.4a2.1 2.1 0 1 1-4.2 0V4.3A2.1 2.1 0 0 1 8 2.2zM4.4 7.7a3.6 3.6 0 0 0 7.2 0M8 11.3v2.5M6 13.8h4"/></svg>'

const _TALKER_CSS = `
.talker-panel {
  position: fixed;
  left: 50%;
  -webkit-transform: translateX(-50%);
  transform: translateX(-50%);
  bottom: calc(56px + env(safe-area-inset-bottom, 0px));
  width: calc(100% - 24px);
  max-width: 460px;
  box-sizing: border-box;
  z-index: 88;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(24, 24, 28, 0.92);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  color: #f2f2f5;
  font: 14px/1.4 -apple-system, BlinkMacSystemFont, sans-serif;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
}
@media (pointer: coarse) {
  .talker-panel { bottom: calc(88px + env(safe-area-inset-bottom, 0px)); }
}
.talker-panel[hidden] { display: none; }
.talker-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 6px 0;
}
.talker-phase { font-weight: 600; font-size: 13px; letter-spacing: 0.02em; }
.talker-target {
  font-size: 12px;
  opacity: 0.68;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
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
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.talker-btn {
  -webkit-appearance: none;
  appearance: none;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  min-height: 36px;
  padding: 6px 12px;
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
`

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

function _talker_prepare_transcript(raw) {
  const text = _talker_sanitize(raw)
  if (!text) return { ok: false, reason: 'empty', text: '' }
  if (_talker_is_cancel(text)) return { ok: false, reason: 'cancelled', text: '' }
  return { ok: true, reason: null, text }
}

function _talker_prepare_input_text(raw) {
  if (typeof raw != 'string') return ''
  return _talker_sanitize(raw.replace(/^\s*\[voice\]\s*/i, ''))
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
  return 'Speech transcription failed. Tap Talk to try again.'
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

// ---- pure Soniox transcript accumulator

function _talker_empty_transcript() {
  return { finalText: '', interimText: '', sawFin: false, finished: false, error: null }
}

function _talker_apply_soniox_message(acc, raw, { countFin = true } = {}) {
  const base = acc ?? _talker_empty_transcript()
  let msg
  if (typeof raw == 'string') {
    try {
      msg = JSON.parse(raw)
    } catch {
      return { ...base, error: 'Speech service sent an unreadable message.' }
    }
  } else if (raw && typeof raw == 'object') {
    msg = raw
  } else {
    return base
  }
  if (!msg || typeof msg != 'object') return { ...base, error: 'Speech service sent an unreadable message.' }
  if (
    msg.error_code != null ||
    (typeof msg.error_type == 'string' && msg.error_type) ||
    (typeof msg.error_message == 'string' && msg.error_message)
  ) {
    return { ...base, error: _talker_soniox_error(msg.error_code, msg.error_type) }
  }
  let finalText = base.finalText
  let interimText = base.interimText
  let sawFin = base.sawFin === true
  if (Array.isArray(msg.tokens)) {
    interimText = ''
    for (const tok of msg.tokens) {
      if (!tok || typeof tok.text != 'string') continue
      const trimmed = tok.text.trim()
      if (trimmed === _TALKER_FIN_TAG) {
        if (countFin && tok.is_final === true) sawFin = true
        continue
      }
      if (_TALKER_META_TAG_RE.test(trimmed)) continue
      if (tok.is_final) finalText += tok.text
      else interimText += tok.text
    }
  }
  return {
    finalText,
    interimText,
    sawFin,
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
  if (!item || typeof item != 'object') return null
  return {
    id: item.id ?? null,
    saved_id: item.saved_id ?? null,
    label: item.label ?? null,
    name: item.name ?? null,
  }
}

const _talker_thread_key = t => (t ? `${t.id ?? ''}|${t.saved_id ?? ''}|${t.label ?? ''}` : '')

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
        newChat: hasThread ? false : state.newChat,
        hasReplay: threadChanged ? false : state.hasReplay,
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
        newChat: hasThread ? false : state.newChat,
        hasReplay: threadChanged ? false : state.hasReplay,
        finalText: '',
        interimText: '',
        chatId: null,
        micReady: false,
        finalizing: false,
        status: event.status ?? '',
      }
    case 'TOGGLE_NEW_CHAT':
      if (!state.open || !state.thread) return state
      if (state.phase !== 'idle' && (state.phase !== 'listening' || state.finalizing)) return state
      return { ...state, newChat: !state.newChat }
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
    case 'CANCEL':
      if (state.phase !== 'listening' && state.phase !== 'waiting') return state
      return {
        ...state,
        phase: 'idle',
        finalText: '',
        interimText: '',
        chatId: null,
        micReady: false,
        finalizing: false,
        status: event.status ?? 'Cancelled.',
      }
    case 'FAIL':
      return {
        ...state,
        open: true,
        phase: 'idle',
        finalText: '',
        interimText: '',
        chatId: null,
        micReady: false,
        finalizing: false,
        hasReplay: event.hasReplay !== undefined ? !!event.hasReplay : state.hasReplay,
        status: event.status ?? 'Error.',
      }
    case 'SET_STATUS':
      return state.open ? { ...state, status: event.status ?? '' } : state
    case 'CLOSE':
      if (state.phase !== 'idle') return state
      return {
        ...state,
        open: false,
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
    const out = [{ id: 'talk', label: 'Talk', primary: true }]
    if (state.thread) out.push({ id: 'new_chat', label: 'New chat', toggle: true, pressed: !!state.newChat })
    if (state.hasReplay) out.push({ id: 'replay', label: 'Replay' })
    out.push({ id: 'keys', label: 'Keys', secondary: true })
    out.push({ id: 'close', label: 'Close' })
    return out
  }
  if (state.phase === 'listening') {
    const out = [
      { id: 'send', label: 'Stop and send', primary: true, disabled: !!state.finalizing },
      { id: 'cancel', label: 'Cancel' },
    ]
    if (state.thread) {
      out.push({
        id: 'new_chat',
        label: 'New chat',
        toggle: true,
        pressed: !!state.newChat,
        disabled: !!state.finalizing,
      })
    }
    return out
  }
  if (state.phase === 'waiting') {
    return [{ id: 'cancel', label: 'Cancel' }]
  }
  if (state.phase === 'speaking') {
    return [
      { id: 'stop', label: 'Stop', primary: true },
      { id: 'talk', label: 'Talk' },
    ]
  }
  return []
}

function _talker_show_launcher(
  state,
  { ownsHook = false, readonly = false, sharedOrigin = false, fixedShared = false } = {}
) {
  return !!ownsHook && !readonly && !sharedOrigin && !fixedShared && !state?.open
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

async function _talker_create_chat(cleanText, parentThread) {
  if (_talker_is_unavailable()) {
    return { ok: false, error: _TALKER_UNAVAILABLE_MSG }
  }
  if (typeof window == 'undefined' || typeof window._create != 'function') {
    return { ok: false, error: 'Item creation is unavailable.' }
  }
  const getItem = typeof _item == 'function' ? ref => _item(ref, { silent: true }) : () => null
  const existsFn = typeof _exists == 'function' ? ref => !!_exists(ref) : ref => !!getItem(ref)
  const payload = _TALKER_PREFIX + cleanText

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
  const ref = parentThread.id ?? parentThread.saved_id ?? parentThread.name ?? parentThread.label
  const parent = ref != null ? getItem(ref) : null
  const label = typeof parent?.label == 'string' ? parent.label : ''
  if (!parent || !label || typeof parent.name != 'string' || !parent.name.startsWith('#')) {
    return { ok: false, error: 'Parent chat needs a unique label. Toggle New chat to start a fresh thread.' }
  }
  if (!parent.saved_id) {
    return { ok: false, error: 'Parent chat is not saved yet. Toggle New chat to start a fresh thread.' }
  }
  const customize = window._customize_child
  if (typeof customize != 'function') {
    return {
      ok: false,
      error: 'Cannot send a follow-up: no child hook is installed. Toggle New chat to start a fresh thread.',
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
    return { ok: false, error: 'This item does not accept chat follow-ups. Toggle New chat to start one.' }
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
  if (itemId == null || typeof window == 'undefined') return { exists: false, text: '' }
  const item = typeof _item == 'function' ? _item(itemId, { silent: true }) : null
  let raw = null
  if (typeof window.__item == 'function') {
    try {
      raw = window.__item(item?.id ?? itemId)
    } catch {
      raw = null
    }
  }
  if (!item && !raw) return { exists: false, text: '' }
  const status = _talker_status_text(typeof raw?.status == 'string' && raw.status ? raw.status : item?.status ?? '')
  return {
    exists: true,
    item,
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
  let renderedBtnKey = ''

  const style = document.createElement('style')
  style.dataset.talker = 'style'
  style.textContent = _TALKER_CSS
  document.head.appendChild(style)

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

  panel.appendChild(headEl)
  panel.appendChild(transcriptEl)
  panel.appendChild(statusEl)
  panel.appendChild(actionsEl)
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

  const audio = document.createElement('audio')
  audio.playsInline = true
  audio.setAttribute('playsinline', '')
  audio.preload = 'auto'

  const stopProp = e => e.stopPropagation()
  for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'click']) {
    panel.addEventListener(ev, stopProp)
  }
  const openFromLauncher = () => {
    if (self.disposed || !_talker_live()) return
    if (self.state.phase === 'listening' || self.state.phase === 'waiting') {
      if (!self.state.open) {
        self.state = { ...self.state, open: true }
        render()
      }
      return
    }
    if (
      !_talker_show_launcher(self.state, {
        ownsHook: window._voice_talk === voiceTalk,
        readonly: !!window._readonly,
        sharedOrigin: _talker_is_shared_origin(),
        fixedShared: _talker_is_fixed_shared_view(),
      })
    ) {
      render()
      return
    }
    dispatch({ type: 'OPEN_IDLE' })
  }
  for (const ev of ['pointerdown', 'mousedown', 'touchstart']) {
    launcher.addEventListener(ev, stopProp)
  }
  launcher.addEventListener('click', e => {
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

  function stopAudio() {
    audioGen++
    audio.onended = null
    audio.onerror = null
    try {
      audio.pause()
      audio.currentTime = 0
    } catch {}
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
    if (cap.ctx) {
      const ctx = cap.ctx
      cap.ctx = null
      try {
        const res = ctx.close()
        if (res && typeof res.catch == 'function') res.catch(() => {})
      } catch {}
    }
  }

  function teardownCapture(cap) {
    if (!cap) return
    cap.done = true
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

  function stopActivity() {
    if (capture) {
      teardownCapture(capture)
      capture = null
    }
    activeSpeak = null
    pendingSpeak = null
    pendingPlayGen = null
    stopPoll()
    stopTtsFetch()
    stopAudio()
  }

  function render() {
    if (self.disposed || !_talker_live()) return
    const st = self.state
    panel.hidden = !st.open
    launcher.hidden = !_talker_show_launcher(st, {
      ownsHook: window._voice_talk === voiceTalk,
      readonly: !!window._readonly,
      sharedOrigin: _talker_is_shared_origin(),
      fixedShared: _talker_is_fixed_shared_view(),
    })
    if (!st.open) return
    phaseEl.textContent = _TALKER_PHASE_LABEL[st.phase] ?? 'Voice'
    targetEl.textContent =
      st.phase === 'waiting' && st.chatName
        ? st.chatName
        : st.thread && !st.newChat
          ? st.thread.name || st.thread.label || 'follow-up'
          : 'new chat'
    if (st.phase === 'listening') {
      transcriptEl.hidden = false
      if (st.finalText || st.interimText) {
        finalEl.textContent = st.finalText
        interimEl.textContent = st.interimText
      } else {
        finalEl.textContent = ''
        interimEl.textContent = st.micReady ? 'Speak now...' : 'Starting microphone...'
      }
    } else {
      transcriptEl.hidden = true
      finalEl.textContent = ''
      interimEl.textContent = ''
    }
    statusEl.hidden = !st.status
    statusEl.textContent = st.status

    const buttons = _talker_buttons(st)
    const key = JSON.stringify(buttons)
    if (key === renderedBtnKey) return
    renderedBtnKey = key
    while (actionsEl.firstChild) actionsEl.removeChild(actionsEl.firstChild)
    for (const spec of buttons) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className =
        'talker-btn' +
        (spec.primary ? ' primary' : '') +
        (spec.pressed ? ' on' : '') +
        (spec.secondary ? ' secondary' : '')
      btn.textContent = spec.label
      if (spec.toggle) btn.setAttribute('aria-pressed', spec.pressed ? 'true' : 'false')
      if (spec.disabled) btn.disabled = true
      const action = spec.id
      const runAction = () => {
        if (self.disposed || !_talker_live() || btn.disabled) return
        handleAction(action)
      }
      btn.addEventListener('click', e => {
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
      actionsEl.appendChild(btn)
    }
  }

  function dispatch(event) {
    if (self.disposed || !_talker_live()) return
    const hadReplay = self.state.hasReplay
    self.state = _talker_transition(self.state, event)
    if (hadReplay && !self.state.hasReplay) clearAudioUrl()
    render()
  }

  function failIncomplete(cap, runGen) {
    if (cap) {
      teardownCapture(cap)
      if (capture === cap) capture = null
    }
    if (runGen !== gen || self.disposed || !_talker_live()) return
    dispatch({ type: 'FAIL', status: _TALKER_INCOMPLETE_MSG })
  }

  function playStoredAudio() {
    if (self.disposed || !_talker_live() || !audioUrl) return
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

  async function speakReply(replyText, runGen) {
    if (runGen !== gen || self.disposed || !_talker_live()) return
    if (document.visibilityState === 'hidden') {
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
    if (document.visibilityState === 'hidden') {
      pendingPlayGen = runGen
      dispatch({ type: 'WAIT_STATUS', hasReplay: true, status: 'Reply ready.' })
      return
    }
    playStoredAudio()
  }

  async function submitText(cleanText, parentThread, runGen, updateThreadEvent = null) {
    const pendingLabel = parentThread ? parentThread.name || parentThread.label || '' : 'new chat'
    if (updateThreadEvent) dispatch({ ...updateThreadEvent, chatName: pendingLabel })
    else dispatch({ type: 'START_WAIT', chatName: pendingLabel, status: 'Creating chat...' })
    const res = await _talker_create_chat(cleanText, parentThread)
    if (runGen !== gen || self.disposed || !_talker_live()) return
    if (!res.ok) {
      dispatch({ type: 'FAIL', status: res.error || 'Could not create chat.' })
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
    const check = () => {
      if (runGen !== gen || self.disposed || !_talker_live() || document.visibilityState === 'hidden') return
      const live = _talker_live_status(thread.id)
      if (!live.exists) {
        stopPoll()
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
        dispatch({ type: 'WAIT_STATUS', thread: { ...thread }, chatId: thread.id, chatName: thread.name })
        speakReply(reply, runGen)
        return
      }
      if (Date.now() - startedAt >= _TALKER_WAIT_TIMEOUT_MS) {
        stopPoll()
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
    }
    dispatch({
      type: 'WAIT_STATUS',
      thread: { ...thread },
      hasReplay: false,
      chatId: thread.id,
      chatName: thread.name,
      status: 'Waiting for reply...',
    })
    stopPoll()
    pollFn = check
    if (document.visibilityState !== 'hidden') {
      pollTimer = setInterval(check, _TALKER_POLL_MS)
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
    const rawText = cap.acc.finalText
    const secrets = captureSecrets(cap)
    const parentThread = !self.state.thread || self.state.newChat ? null : { ...self.state.thread }
    teardownCapture(cap)
    if (capture === cap) capture = null
    if (_talker_contains_key(rawText, secrets)) {
      dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
      return
    }
    const prep = _talker_prepare_transcript(rawText)
    if (!prep.ok) {
      dispatch({ type: 'CANCEL', status: prep.reason === 'cancelled' ? 'Message cancelled.' : 'Nothing heard.' })
      return
    }
    if (_talker_contains_key(prep.text, secrets)) {
      dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
      return
    }
    submitText(prep.text, parentThread, runGen)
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
    const media = typeof navigator != 'undefined' ? navigator.mediaDevices : null
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!media || typeof media.getUserMedia != 'function') {
      dropOpeningKeys()
      dispatch({ ...openEvent, type: 'OPEN_IDLE', status: 'Microphone is unavailable in this browser context.' })
      return
    }
    if (typeof AudioCtx != 'function') {
      dropOpeningKeys()
      dispatch({ ...openEvent, type: 'OPEN_IDLE', status: 'Audio capture is unavailable in this browser.' })
      return
    }
    if (typeof window.WebSocket != 'function') {
      dropOpeningKeys()
      dispatch({ ...openEvent, type: 'OPEN_IDLE', status: 'WebSocket is unavailable in this browser.' })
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
      dispatch({ ...openEvent, type: 'OPEN_IDLE', status: 'Could not start audio.' })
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
      dispatch({ ...openEvent, type: 'OPEN_IDLE', status: 'Microphone access denied.' })
      return
    }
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
      done: false,
    }
    sonioxKey = ''
    capture = cap
    dispatch({ ...openEvent, type: 'START_LISTEN', status: 'Starting microphone...' })

    const abortIfInactive = () => {
      const hidden = document.visibilityState === 'hidden'
      const wasDone = cap.done
      if (!wasDone && !cap.trackEnded && runGen === gen && !self.disposed && _talker_live() && !hidden) {
        return false
      }
      teardownCapture(cap)
      if (capture === cap) capture = null
      if (!wasDone && !cap.trackEnded && !self.disposed && _talker_live() && runGen === gen && hidden) {
        dispatch({ type: 'CANCEL', status: 'Stopped when leaving the page.' })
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
            teardownCapture(cap)
            if (capture === cap) capture = null
            dispatch({ type: 'FAIL', status: next.error })
            return
          }
          const combined = next.finalText + next.interimText
          const secrets = captureSecrets(cap)
          if (_talker_contains_key(combined, secrets) || _talker_contains_key(_talker_sanitize(combined), secrets)) {
            teardownCapture(cap)
            if (capture === cap) capture = null
            dispatch({ type: 'FAIL', status: 'Not sent: transcript matched a saved API key.' })
            return
          }
          cap.acc = next
          dispatch({ type: 'TRANSCRIPT', finalText: next.finalText, interimText: next.interimText })
          if (next.finished && cap.finalizing) completeFinalize(cap, runGen)
        }
        ws.onerror = () => {
          if (cap.done || runGen !== gen) return
          teardownCapture(cap)
          if (capture === cap) capture = null
          if (!self.disposed && _talker_live()) dispatch({ type: 'FAIL', status: 'Speech connection error.' })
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

  function startTextSync(rawText, openEvent, parentThread, { skipUnlock = false } = {}) {
    stopActivity()
    const runGen = ++gen
    const secrets = _talker_secret_values()
    const clean = _talker_prepare_input_text(rawText)
    if (_talker_contains_key(rawText, secrets) || _talker_contains_key(clean, secrets)) {
      dispatch({ ...openEvent, type: 'OPEN_IDLE', status: 'Not sent: message matched a saved API key.' })
      return
    }
    if (!clean) {
      dispatch({ ...openEvent, type: 'OPEN_IDLE', status: 'Nothing to send.' })
      return
    }
    if (!skipUnlock) unlockAudio()
    submitText(clean, parentThread, runGen, { ...openEvent, type: 'START_WAIT', status: 'Creating chat...' })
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
              unlocked = true
              unlockAudio()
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
      dispatch({ type: 'SET_STATUS', status: 'Keys are unavailable on a shared page.' })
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
          dispatch({ type: 'SET_STATUS', status: ok ? 'Keys forgotten.' : 'Could not clear keys.' })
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

  function handleAction(action) {
    if (action === 'talk') {
      if (self.state.phase === 'listening' || self.state.phase === 'waiting') {
        if (!self.state.open) self.state = { ...self.state, open: true }
        render()
        return
      }
      if (_talker_is_unavailable()) {
        dispatch({ type: 'FAIL', status: _TALKER_UNAVAILABLE_MSG })
        return
      }
      const keys = _talker_read_keys()
      if (keys.soniox && keys.xai) {
        startListeningSync(keys, {})
      } else {
        // Do not start AudioContext/getUserMedia outside the user's tap after the modal closes.
        promptKeysThen({}, () => dispatch({ type: 'SET_STATUS', status: _TALKER_KEYS_SAVED_MSG }))
      }
    } else if (action === 'new_chat') {
      dispatch({ type: 'TOGGLE_NEW_CHAT' })
    } else if (action === 'send') {
      finalizeListening()
    } else if (action === 'cancel') {
      const wasWaiting = self.state.phase === 'waiting'
      gen++
      stopActivity()
      dispatch({ type: 'CANCEL', status: wasWaiting ? 'Cancelled (chat continues).' : 'Cancelled.' })
    } else if (action === 'stop') {
      stopAudio()
      dispatch({ type: 'STOP_SPEAK', status: 'Stopped.' })
    } else if (action === 'replay') {
      playStoredAudio()
    } else if (action === 'keys') {
      openKeysDialog()
    } else if (action === 'close') {
      gen++
      stopActivity()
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
    if (self.state.phase === 'listening') {
      gen++
      if (capture) {
        teardownCapture(capture)
        capture = null
      }
      dispatch({ type: 'CANCEL', status: 'Stopped when leaving the page.' })
    } else if (self.state.phase === 'speaking') {
      stopAudio()
      dispatch({ type: 'STOP_SPEAK', status: 'Stopped when leaving the page.' })
    } else if (self.state.phase === 'waiting') {
      if (pollTimer != null) {
        clearInterval(pollTimer)
        pollTimer = null
      }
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
    if (document.visibilityState === 'visible' && self.state.phase === 'waiting') {
      if (pendingPlayGen === gen && audioUrl) {
        pendingPlayGen = null
        playStoredAudio()
      } else if (pendingSpeak && pendingSpeak.runGen === gen) {
        const next = pendingSpeak
        pendingSpeak = null
        speakReply(next.text, next.runGen)
      } else if (pollFn) {
        if (pollTimer == null) pollTimer = setInterval(pollFn, _TALKER_POLL_MS)
        pollFn()
      }
    }
  }
  const onPageHide = () => stopForBackground()
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onPageHide)

  const voiceTalk = function (opts = null) {
    if (self.disposed || !_talker_live()) return
    if (self.state.phase === 'listening' || self.state.phase === 'waiting') {
      if (!self.state.open) self.state = { ...self.state, open: true }
      render()
      return
    }
    const thread = _talker_norm_thread(opts?.item ?? null)
    const openEvent = { thread }
    if (_talker_is_unavailable()) {
      gen++
      stopActivity()
      dispatch({ ...openEvent, type: 'OPEN_IDLE', status: _TALKER_UNAVAILABLE_MSG })
      return
    }
    const keys = _talker_read_keys()
    const hasText = typeof opts?.text == 'string'
    if (keys.soniox && keys.xai) {
      if (hasText) startTextSync(opts.text, openEvent, thread)
      else startListeningSync(keys, openEvent)
      return
    }
    if (hasText) {
      promptKeysThen(openEvent, (saved, readyOpts) => startTextSync(opts.text, openEvent, thread, readyOpts), {
        unlockOnConfirm: true,
      })
    } else {
      promptKeysThen(openEvent, () => dispatch({ type: 'SET_STATUS', status: _TALKER_KEYS_SAVED_MSG }))
    }
  }
  voiceTalk.supportsText = true
  self.fn = voiceTalk

  self.dispose = () => {
    if (self.disposed) return
    self.disposed = true
    gen++
    stopActivity()
    clearAudioUrl()
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', onPageHide)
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
