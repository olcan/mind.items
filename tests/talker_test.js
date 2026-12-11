#!/usr/bin/env node
// Plain-node table for the #talker item (talker.js and talker.md): hygiene guards, transcript
// narrowing (including hostile cases), "cancel message", spoken reply cleanup/cut/cap, Soniox
// token accumulation, audio resampling and PCM s16le encoding, pure panel state machine, local
// storage key prompts/cancellation/redaction, hook registration & extension precedence, sync tap
// startup, chat creation (new and follow-up), validated vaultScan.candidates reply reading, and
// hiding the page mid-capture or mid-playback. Fakes only; zero network calls.
// run: node external/mind.items/tests/talker_test.js
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const rootDir = path.join(__dirname, '..')
const code = fs.readFileSync(path.join(rootDir, 'talker.js'), 'utf8')
const md = fs.readFileSync(path.join(rootDir, 'talker.md'), 'utf8')
new vm.Script(code, { filename: 'talker.js' })

let failures = 0
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ': ' + JSON.stringify(actual) + ' != ' + JSON.stringify(expected)}`)
}

const makeStorage = (init = {}) => {
  const map = new Map(Object.entries(init))
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(String(k), String(v)),
    removeItem: k => void map.delete(k),
    dump: () => Object.fromEntries([...map.entries()].sort()),
  }
}

const makeEl = tag => {
  const attrs = new Map()
  const listeners = new Map()
  let textContent = ''
  const textWrites = []
  const el = {
    tagName: tag.toUpperCase(),
    className: '',
    textWrites,
    get textContent() {
      return textContent
    },
    set textContent(v) {
      textContent = v
      textWrites.push(String(v ?? ''))
    },
    hidden: false,
    disabled: false,
    type: '',
    src: '',
    muted: false,
    preload: '',
    playsInline: false,
    currentTime: 0,
    dataset: {},
    children: [],
    parent: null,
    get firstChild() {
      return this.children[0] ?? null
    },
    appendChild(child) {
      child.parent = this
      this.children.push(child)
      return child
    },
    removeChild(child) {
      const i = this.children.indexOf(child)
      if (i >= 0) this.children.splice(i, 1)
      child.parent = null
      return child
    },
    remove() {
      if (this.parent) this.parent.removeChild(this)
    },
    setAttribute(k, v) {
      attrs.set(k, String(v))
    },
    getAttribute(k) {
      return attrs.has(k) ? attrs.get(k) : null
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(fn)
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type)
      if (!list) return
      const i = list.indexOf(fn)
      if (i >= 0) list.splice(i, 1)
    },
    emit(type, ev = {}) {
      const event = { stopPropagation() {}, preventDefault() {}, ...ev }
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event)
    },
    listenerCount(type) {
      return (listeners.get(type) ?? []).length
    },
  }
  return el
}

function makeEnv({
  itemId = 'talker-1',
  lookupId = 'talker-1',
  deephash = 'h1',
  existingHook = undefined,
  storageInit = {},
  sharedOrigin = false,
  readonly = false,
  hostname = 'localhost',
  search = '',
  shortcutHosts = [],
} = {}) {
  const location = { hostname, search }
  let itemsCalls = 0
  const events = []
  const storage = makeStorage(storageInit)
  const head = makeEl('head')
  const body = makeEl('body')
  const audios = []
  const createdUrls = []
  const revokedUrls = []
  const sockets = []
  const fetchCalls = []
  const mindboxCalls = []
  const createCalls = []
  const itemsById = new Map()
  const rawById = new Map()
  const docListeners = new Map()
  const winListeners = new Map()
  const intervals = []
  const timeouts = []
  let nextBlob = 1
  let nextTask = null

  const document = {
    head,
    body,
    visibilityState: 'visible',
    createElement(tag) {
      if (tag === 'template') return { content: null }
      const el = makeEl(tag)
      if (tag === 'audio') {
        el.play = () => {
          events.push(`audio.play:${el.muted ? 'muted' : 'audible'}:${el.src.startsWith('data:') ? 'silent' : el.src}`)
          return Promise.resolve()
        }
        el.pause = () => {
          events.push('audio.pause')
        }
        audios.push(el)
      }
      return el
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, [])
      docListeners.get(type).push(fn)
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type)
      if (!list) return
      const i = list.indexOf(fn)
      if (i >= 0) list.splice(i, 1)
    },
    emit(type) {
      for (const fn of [...(docListeners.get(type) ?? [])]) fn({})
    },
  }

  let micResolve = null
  let micReject = null
  let processor = null
  let tracksStopped = 0
  class FakeAudioContext {
    constructor() {
      this.sampleRate = 48000
      this.state = 'suspended'
      this.destination = { kind: 'dest' }
      events.push('audioCtx.new')
    }
    resume() {
      this.state = 'running'
      events.push('audioCtx.resume')
      return Promise.resolve()
    }
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} }
    }
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} }
    }
    createScriptProcessor() {
      processor = { onaudioprocess: null, connect() {}, disconnect() {} }
      return processor
    }
    close() {
      events.push('audioCtx.close')
      return Promise.resolve()
    }
  }

  class FakeWebSocket {
    constructor(url, protocols) {
      if (env.onWsConstruct) env.onWsConstruct(url, protocols)
      this.url = url
      this.protocols = protocols
      this.readyState = 0
      this.sent = []
      this.closed = false
      sockets.push(this)
    }
    send(data) {
      if (env.onWsSend) env.onWsSend(this, data)
      this.sent.push(data)
    }
    close() {
      this.closed = true
      this.readyState = 3
    }
    open() {
      this.readyState = 1
      this.onopen?.()
    }
    receive(obj) {
      this.onmessage?.({ data: typeof obj == 'string' ? obj : JSON.stringify(obj) })
    }
  }

  const window = {
    _shared_origin: sharedOrigin,
    _readonly: readonly,
    _shortcut_hosts: shortcutHosts,
    AudioContext: FakeAudioContext,
    WebSocket: FakeWebSocket,
    MindBox: {
      set(name, opts) {
        mindboxCalls.push({ name, opts })
      },
    },
    _create(text, opts) {
      createCalls.push({ text, opts })
      return env.onCreate ? env.onCreate(text, opts) : undefined
    },
    _customize_child: null,
    __item: id => rawById.get(id) ?? null,
    _modal: async () => null,
    _modal_visible: () => false,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, [])
      winListeners.get(type).push(fn)
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type)
      if (!list) return
      const i = list.indexOf(fn)
      if (i >= 0) list.splice(i, 1)
    },
    emit(type) {
      for (const fn of [...(winListeners.get(type) ?? [])]) fn({})
    },
  }
  if (existingHook !== undefined) window._voice_talk = existingHook

  const navigator = {
    mediaDevices: {
      getUserMedia(constraints) {
        events.push('getUserMedia')
        env.lastConstraints = constraints
        return new Promise((resolve, reject) => {
          micResolve = resolve
          micReject = reject
        })
      },
    },
  }

  const URL = {
    createObjectURL(blob) {
      const u = `blob:fake-${nextBlob++}`
      createdUrls.push({ url: u, type: blob.type, size: blob.size })
      return u
    },
    revokeObjectURL(u) {
      revokedUrls.push(u)
    },
  }

  const thisItem = {
    id: itemId,
    deephash,
    dispatch_task(name, fn, delay, repeat) {
      if (nextTask?._on_cancel) nextTask._on_cancel()
      nextTask = { name, fn, delay, repeat, _on_cancel: null }
      return nextTask
    },
  }

  const lookup = ref => {
    if (ref === '#talker') return lookupId ? { id: lookupId } : null
    if (itemsById.has(ref)) return itemsById.get(ref)
    const low = String(ref ?? '').toLowerCase()
    for (const it of itemsById.values()) {
      if (String(it.label ?? '').toLowerCase() === low || it.saved_id === ref) return it
    }
    return null
  }

  const env = {
    window,
    document,
    storage,
    events,
    head,
    body,
    audios,
    createdUrls,
    revokedUrls,
    sockets,
    fetchCalls,
    mindboxCalls,
    createCalls,
    itemsById,
    rawById,
    docListeners,
    winListeners,
    intervals,
    timeouts,
    thisItem,
    location,
    onCreate: null,
    onWsConstruct: null,
    onWsSend: null,
    get itemsCalls() {
      return itemsCalls
    },
    onFetch: async () => ({ ok: true, status: 200, blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' }) }),
    lastTrack: null,
    resolveMic({ readyState = 'live', muted = false } = {}) {
      const listeners = new Map()
      const dispatchTrackEvent = (type, prop) => {
        for (const fn of [...(listeners.get(type) ?? [])]) fn({})
        if (typeof track[prop] == 'function') track[prop]({})
      }
      const track = {
        readyState,
        muted,
        onended: null,
        onmute: null,
        onunmute: null,
        addEventListener(type, fn) {
          if (!listeners.has(type)) listeners.set(type, [])
          listeners.get(type).push(fn)
        },
        removeEventListener(type, fn) {
          const list = listeners.get(type)
          if (!list) return
          const idx = list.indexOf(fn)
          if (idx >= 0) list.splice(idx, 1)
        },
        stop() {
          tracksStopped++
          this.readyState = 'ended'
        },
        end() {
          this.readyState = 'ended'
          dispatchTrackEvent('ended', 'onended')
        },
        mute() {
          this.muted = true
          dispatchTrackEvent('mute', 'onmute')
        },
        unmute() {
          this.muted = false
          dispatchTrackEvent('unmute', 'onunmute')
        },
      }
      env.lastTrack = track
      micResolve({
        getTracks: () => [track],
        getAudioTracks: () => [track],
      })
      return track
    },
    rejectMic(err = new Error('Permission denied')) {
      micReject(err)
    },
    get tracksStopped() {
      return tracksStopped
    },
    get processor() {
      return processor
    },
    setItem(it, raw = null) {
      itemsById.set(it.id, it)
      rawById.set(it.id, raw ?? { text: it.text, status: it.status ?? '', vaultScan: { candidates: [] } })
    },
    panel() {
      return body.children.find(c => c.className === 'talker-panel') ?? null
    },
    clickButton(label) {
      const panel = env.panel()
      const actions = panel.children[3]
      const btn = actions.children.find(b => b.textContent === label)
      if (!btn) throw new Error(`Button not found: ${label} (have: ${actions.children.map(b => b.textContent).join(', ')})`)
      btn.emit('click')
    },
  }

  const load = (hash = deephash) => {
    thisItem.deephash = hash
    const ctx = vm.createContext({
      window,
      document,
      navigator,
      location,
      URLSearchParams,
      localStorage: storage,
      URL,
      Blob,
      Float32Array,
      Uint8Array,
      DataView,
      AbortController,
      fetch(url, opts) {
        fetchCalls.push({ url, opts })
        return env.onFetch(url, opts)
      },
      setInterval(fn, ms) {
        const rec = { fn, ms, cleared: false }
        intervals.push(rec)
        return rec
      },
      clearInterval(rec) {
        if (rec) rec.cleared = true
      },
      setTimeout(fn, ms) {
        const rec = { fn, ms, cleared: false }
        timeouts.push(rec)
        return rec
      },
      clearTimeout(rec) {
        if (rec) rec.cleared = true
      },
      _this: thisItem,
      _item: ref => lookup(ref),
      _items: () => {
        itemsCalls++
        return [...itemsById.values()]
      },
      _exists: ref => !!lookup(ref),
    })
    vm.runInContext(code, ctx, { filename: 'talker.js' })
    return ctx
  }

  env.load = load
  return env
}

const flush = () => new Promise(r => setImmediate(r))

async function main() {
  // 1. Item-text hygiene guards (matches chat item guards)
  check('talker.js holds no unescaped macro opener', (code.match(/(?<!\\)<</g) ?? []).length, 0)
  check('talker.md holds no unescaped macro opener', (md.match(/(?<!\\)<</g) ?? []).length, 0)
  check('talker.js holds no eval macro opener', code.includes('@{'), false)
  check('talker.md holds no eval macro opener', md.includes('@{'), false)
  check('talker.md embeds talker.js via js_removed', /```js_removed:talker\.js\n[\s\S]*?\n```/.test(md), true)
  const mdStripped = md.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '')
  const mdTags = (mdStripped.match(/(?:^|\s)#[a-zA-Z0-9_/-]+/g) ?? []).map(s => s.trim())
  check('talker.md declares only #talker, #_init, #_welcome tags', mdTags, ['#talker', '#_init', '#_welcome'])

  const pure = makeEnv().load()

  // 2. Transcript narrowing (security rule)
  const allowedPunct = `Hello, world. Semi; colon: ask? bang! 'single' "double" (paren) a-b 50% 1+2=3.`
  check('sanitize keeps letters, digits, spaces, and all allowed punctuation', pure._talker_sanitize(allowedPunct), allowedPunct)
  check('sanitize drops ampersands and breaks HTML entities', pure._talker_sanitize('&lt;script&gt; &amp; &#60; &#x3c; rock & roll'), 'lt;scriptgt; amp; 60; x3c; rock roll')
  check('sanitize leaves no ampersand from named entities', pure._talker_sanitize('&nbsp;&quot;&apos;').includes('&'), false)
  check('sanitize replaces slash between letters or digits with a single space', pure._talker_sanitize('and/or 24/7 a/1 1/b ö/ü'), 'and or 24 7 a 1 1 b ö ü')
  check(
    'sanitize keeps Unicode scripts and NFC-normalizes decomposed letters',
    pure._talker_sanitize('Merhaba dünya Cafe\u0301 こんにちは世界 Привет 42 مرحبا 𐐷'),
    'Merhaba dünya Café こんにちは世界 Привет 42 مرحبا 𐐷'
  )
  check('sanitize drops macro openers and closers', pure._talker_sanitize("<<user>> hi <<agent('x')>> @{ alert(1) }@"), "user hi agent('x') alert(1)")
  check('sanitize drops MindPage tags', pure._talker_sanitize('buy milk #todo #_agent/vault #chat/vault/0'), 'buy milk todo agent vault chat vault 0')
  check('sanitize drops leading command slash', pure._talker_sanitize('/vault run something'), 'vault run something')
  check('sanitize drops install command slash', pure._talker_sanitize('/_install evil'), 'install evil')
  check('sanitize drops trailing directive slash (/land)', pure._talker_sanitize('ship the branch /land\n'), 'ship the branch land')
  check('sanitize drops HTML and Markdown markup', pure._talker_sanitize('<script>alert(1)</script> [click](https://a.test) [[doc/x]] `rm` **bold** _em_ ~~no~~'), 'scriptalert(1)script click(https:atest) doc x rm bold em no')
  check('sanitize keeps full stops before space, at end, and between decimal digits', pure._talker_sanitize('First. Second. Pi is 3.14.'), 'First. Second. Pi is 3.14.')
  check('sanitize strips dots from bare hostnames, file extensions, and smuggling', pure._talker_sanitize('www.example.org WWW.EXAMPLE.ORG/pic.png www.3.14 www.\u200Bexample.org photo.jpeg icon.svg'), 'wwwexampleorg WWWEXAMPLEORG picpng www3.14 wwwexampleorg photojpeg iconsvg')
  check('sanitize turns internal slashes into spaces independent of shortcut hosts', pure._talker_sanitize('go/roadmap open GO/plan see(go/plan) img/cat.png and/or 24/7 İ go/x'), 'go roadmap open GO plan see(go plan) img catpng and or 24 7 İ go x')
  check('sanitize emits no slash characters in any form', pure._talker_sanitize('and/or 24/7 go/x /lead trail/ a//b a/b/c').includes('/'), false)
  check('sanitize collapses all line breaks and tabs to single space', pure._talker_sanitize('a\nb\r\nc\rd\u2028e\u2029f\t\u00A0  g'), 'a b c d e f g')
  check('sanitize drops zero-width, soft hyphen, and bidi chars', pure._talker_sanitize('hel\u200Blo\u200C wor\u200Dld\uFEFF\u2060\u00AD \u202Eok'), 'hello world ok')
  check('sanitize blocks slash smuggling across stripped chars', pure._talker_sanitize('a#/b a\u200B/land a / b a//b / foo/'), 'ab aland a b ab foo')
  check('sanitize drops dollar, backslash, and backtick', pure._talker_sanitize('$id \\n `tick`'), 'id n tick')
  check('sanitize drops curly quotes outside strict allowlist', pure._talker_sanitize('“hi” it’s'), 'hi its')
  check('sanitize empties whitespace, symbols, and zero-width only', pure._talker_sanitize('  \n\t ### <<>> \u200B  '), '')
  check('prepare_transcript rejects empty result', pure._talker_prepare_transcript('### \u200B'), { ok: false, reason: 'empty', text: '' })
  check('prepare_input_text strips single leading [voice] prefix and sanitizes', pure._talker_prepare_input_text('[voice] check #todo /land'), 'check todo land')

  // 3. "cancel message"
  for (const phrase of [
    'cancel message',
    'Cancel Message',
    'CANCEL MESSAGE',
    'send the note cancel message.',
    'wait, cancel message!!!',
    'actually cancel message...)',
    '"cancel message"?',
    'hello   cancel\nmessage!',
    'cancel/message',
  ]) {
    check(`cancel message matches: ${JSON.stringify(phrase)}`, pure._talker_prepare_transcript(phrase), {
      ok: false,
      reason: 'cancelled',
      text: '',
    })
  }
  for (const phrase of ['uncancel message', 'cancel messages', 'cancel message please', 'cancel, message']) {
    check(`cancel message ignores: ${JSON.stringify(phrase)}`, pure._talker_prepare_transcript(phrase).ok, true)
  }

  // 4. Spoken text (cut line, light Markdown, cap)
  check('spoken text cuts above first --- line', pure._talker_spoken_text('Short answer.\n---\nRun details here.\n---\nMore.'), 'Short answer.')
  check('spoken text cuts above padded --- line', pure._talker_spoken_text('Top line.\n  ---  \nBottom.'), 'Top line.')
  check('spoken text returns empty when --- is first line', pure._talker_spoken_text('---\nOnly footer.'), '')
  check('spoken text ignores ---- and --- heading', pure._talker_spoken_text('A\n----\n--- note\nB'), 'A\n----\n--- note\nB')
  check(
    'spoken text removes light Markdown while keeping identifiers',
    pure._talker_spoken_text(
      '# Title\n> Quoted _phrase_ with my_var_name\n- [x] **Done** and ~~old~~ `cmd`\nSee ![pic](u) [docs](https://x.test) [[a/b|label]] [[c/d]] <b>ok</b> \\*lit\\*\n```js\nx = 1\n```'
    ),
    'Title\nQuoted phrase with my_var_name\nDone and old cmd\nSee pic docs label c/d ok *lit*\nx = 1'
  )
  const longWord = 'a'.repeat(1500)
  check('spoken text caps unbroken string at 1200', pure._talker_spoken_text(longWord).length, 1200)
  const longWords = ('hello '.repeat(250)).trim()
  const cappedWords = pure._talker_spoken_text(longWords)
  check('spoken text caps word string at <= 1200 on whole word', cappedWords.length <= 1200 && cappedWords.endsWith('hello'), true)
  const withSurrogate = 'a'.repeat(1199) + '😀tail'
  const cappedSurrogate = pure._talker_spoken_text(withSurrogate)
  check('spoken text avoids dangling high surrogate at cap', cappedSurrogate.length, 1199)

  // 5. Soniox token accumulation
  let acc = pure._talker_empty_transcript()
  acc = pure._talker_apply_soniox_message(
    acc,
    JSON.stringify({
      tokens: [
        { text: 'Hello', is_final: true },
        { text: ' <end> ', is_final: true },
        { text: ' wor', is_final: false },
      ],
    })
  )
  check('soniox appends final, drops metadata tag, sets interim tail', acc, {
    finalText: 'Hello',
    interimText: ' wor',
    sawFin: false,
    finished: false,
    error: null,
  })
  acc = pure._talker_apply_soniox_message(
    acc,
    JSON.stringify({
      tokens: [
        { text: ' ', is_final: true },
        { text: 'world', is_final: true },
        { text: '<spk:1>', is_final: false },
        { text: ' now', is_final: false },
      ],
    })
  )
  check('soniox keeps space token and replaces previous interim tail', acc, {
    finalText: 'Hello world',
    interimText: ' now',
    sawFin: false,
    finished: false,
    error: null,
  })
  const preFin = pure._talker_apply_soniox_message(acc, JSON.stringify({ tokens: [{ text: '<fin>', is_final: true }] }), { countFin: false })
  check('soniox ignores final <fin> marker before finalize is sent', [preFin.sawFin, preFin.finalText], [false, 'Hello world'])
  const nonFinalFin = pure._talker_apply_soniox_message(acc, JSON.stringify({ tokens: [{ text: '<fin>', is_final: false }] }), { countFin: true })
  check('soniox ignores non-final <fin> marker', nonFinalFin.sawFin, false)
  const preDone = pure._talker_apply_soniox_message(acc, JSON.stringify({ tokens: [], finished: true }), { countFin: false })
  check('soniox ignores finished response before finalize is sent', preDone.finished, false)
  acc = pure._talker_apply_soniox_message(acc, JSON.stringify({ tokens: [{ text: '<fin>', is_final: true }] }))
  check('soniox metadata-only <fin> token frame clears interim tail and records sawFin', [acc.interimText, acc.sawFin], ['', true])
  acc = pure._talker_apply_soniox_message(acc, JSON.stringify({ tokens: [], finished: true }))
  check('soniox finished flag sets finished without dropping finals or sawFin', { f: acc.finalText, fin: acc.sawFin, done: acc.finished }, { f: 'Hello world', fin: true, done: true })
  const angleText = pure._talker_apply_soniox_message(null, JSON.stringify({ tokens: [{ text: 'a < b > c', is_final: true }] }))
  check('soniox keeps non-tag text containing angle brackets', angleText.finalText, 'a < b > c')
  check('soniox ignores remote error_message and returns fixed text', pure._talker_apply_soniox_message(acc, JSON.stringify({ error_message: 'bad auth secret-prose' })).error, 'Speech transcription failed. Tap Talk to try again.')
  check('soniox maps 401 unauthenticated to fixed sentence', pure._talker_apply_soniox_message(acc, JSON.stringify({ error_code: 401, error_type: 'unauthenticated', error_message: 'bad key' })).error, 'The Soniox key was refused: check it with Keys')
  check('soniox maps remaining error codes to fixed sentences', [
    pure._talker_soniox_error(402, ''),
    pure._talker_soniox_error(403, 'permission_denied'),
    pure._talker_soniox_error(400, 'invalid_request'),
    pure._talker_soniox_error(408, 'timeout'),
    pure._talker_soniox_error(429, 'rate_limit_exceeded'),
    pure._talker_soniox_error(503, 'internal'),
  ], [
    'Soniox rejected the request: check account billing.',
    'The Soniox key does not have permission for transcription.',
    'Soniox rejected the audio request.',
    'Soniox timed out waiting for audio.',
    'Soniox rate limit reached. Try again shortly.',
    'Soniox service error. Try again shortly.',
  ])
  check('xai maps HTTP statuses to fixed sentences', [
    pure._talker_xai_http_error(401),
    pure._talker_xai_http_error(402),
    pure._talker_xai_http_error(403),
    pure._talker_xai_http_error(422),
    pure._talker_xai_http_error(429),
    pure._talker_xai_http_error(502),
    pure._talker_xai_http_error(418),
  ], [
    'The xAI key was refused: check it with Keys',
    'xAI rejected the request: check account billing.',
    'The xAI key does not have permission for speech.',
    'xAI rejected the speech text.',
    'xAI rate limit reached. Try again shortly.',
    'xAI service error. Try again shortly.',
    'Speech request failed.',
  ])
  check('soniox rejects malformed JSON', pure._talker_apply_soniox_message(acc, '{not json').error, 'Speech service sent an unreadable message.')

  // 6. Resampling and 16-bit LE PCM encoding
  check('resample identity keeps sample values', Array.from(pure._talker_resample(new Float32Array([0.25, -0.5]), 16000, 16000)), [0.25, -0.5])
  const ramp48 = Float32Array.from({ length: 480 }, (_, i) => i / 480)
  const down48 = pure._talker_resample(ramp48, 48000, 16000)
  check('resample 48k -> 16k emits 160 samples from 480', down48.length, 160)
  check('resample 48k -> 16k picks interpolated positions', Math.abs(down48[10] - 30 / 480) < 1e-6, true)
  const ramp441 = Float32Array.from({ length: 441 }, (_, i) => i / 441)
  check('resample 44.1k -> 16k emits 160 samples from 441', pure._talker_resample(ramp441, 44100, 16000).length, 160)
  const full384 = Float32Array.from({ length: 384 }, (_, i) => Math.sin(i * 0.07))
  const oneShot = pure._talker_resample(full384, 48000, 16000)
  const rsState = { pos: 0, prev: 0, hasPrev: false }
  const chunked = [
    ...pure._talker_resample(full384.subarray(0, 128), 48000, 16000, rsState, false),
    ...pure._talker_resample(full384.subarray(128, 256), 48000, 16000, rsState, false),
    ...pure._talker_resample(full384.subarray(256, 384), 48000, 16000, rsState, true),
  ]
  const maxDiff = oneShot.reduce((m, v, i) => Math.max(m, Math.abs(v - chunked[i])), 0)
  check('streaming resample across 3x128 chunks matches single pass', chunked.length === oneShot.length && maxDiff < 1e-6, true)
  check('resample empty or invalid rate returns length 0', [pure._talker_resample([], 48000, 16000).length, pure._talker_resample(ramp48, 0, 16000).length], [0, 0])
  const pcm = pure._talker_float_to_pcm16(new Float32Array([-1, 0, 1, 0.5, 1.8, -1.8, NaN, Infinity]))
  check('pcm16 encodes clamped little-endian bytes', Array.from(pcm), [
    0x00, 0x80,
    0x00, 0x00,
    0xff, 0x7f,
    0x00, 0x40,
    0xff, 0x7f,
    0x00, 0x80,
    0x00, 0x00,
    0x00, 0x00,
  ])

  // 7. Pure panel state machine
  const btnIds = s => pure._talker_buttons(s).map(b => b.id)
  const thA = { id: 'a', saved_id: 'sa', label: '#chat/vault/0', name: '#chat/vault/0' }
  const thB = { id: 'b', saved_id: 'sb', label: '#chat/vault/1', name: '#chat/vault/1' }
  let st = pure._talker_initial_state()
  check('state closed shows no buttons', btnIds(st), [])
  st = pure._talker_transition(st, { type: 'OPEN_IDLE', thread: null })
  check('idle without thread or replay buttons', btnIds(st), ['talk', 'keys', 'close'])
  check('toggle new chat ignored without thread', pure._talker_transition(st, { type: 'TOGGLE_NEW_CHAT' }).newChat, false)
  check('start speak ignored in idle without replay', pure._talker_transition(st, { type: 'START_SPEAK' }).phase, 'idle')
  st = pure._talker_transition(st, { type: 'START_LISTEN', thread: thA })
  check('listening with thread buttons', btnIds(st), ['send', 'cancel', 'new_chat'])
  st = pure._talker_transition(st, { type: 'TOGGLE_NEW_CHAT' })
  check('toggle new chat flips true while listening', st.newChat, true)
  st = pure._talker_transition(st, { type: 'TRANSCRIPT', finalText: 'hi', interimText: ' there' })
  check('transcript updates while listening', [st.finalText, st.interimText], ['hi', ' there'])
  st = pure._talker_transition(st, { type: 'FINALIZE' })
  check('finalize disables send and new_chat', pure._talker_buttons(st).filter(b => b.disabled).map(b => b.id), ['send', 'new_chat'])
  check('toggle new chat ignored while finalizing', pure._talker_transition(st, { type: 'TOGGLE_NEW_CHAT' }).newChat, true)
  check('close ignored while listening', pure._talker_transition(st, { type: 'CLOSE' }).open, true)
  const cancelledListen = pure._talker_transition(st, { type: 'CANCEL' })
  check('cancel while listening returns to idle with thread', [cancelledListen.phase, btnIds(cancelledListen)], ['idle', ['talk', 'new_chat', 'keys', 'close']])
  st = pure._talker_transition(st, { type: 'START_WAIT', chatId: 'a1', chatName: '#chat/vault/0/0' })
  check('waiting buttons and reset newChat', [btnIds(st), st.newChat], [['cancel'], false])
  check('close ignored while waiting', pure._talker_transition(st, { type: 'CLOSE' }).open, true)
  check('cancel while waiting returns to idle', pure._talker_transition(st, { type: 'CANCEL' }).phase, 'idle')
  st = pure._talker_transition(st, { type: 'WAIT_STATUS', status: 'running step 2' })
  check('wait status updates', st.status, 'running step 2')
  st = pure._talker_transition(st, { type: 'START_SPEAK' })
  check('speaking buttons and hasReplay', [btnIds(st), st.hasReplay], [['stop', 'talk'], true])
  check('cancel ignored while speaking', pure._talker_transition(st, { type: 'CANCEL' }).phase, 'speaking')
  check('close ignored while speaking', pure._talker_transition(st, { type: 'CLOSE' }).open, true)
  const stoppedSpeak = pure._talker_transition(st, { type: 'STOP_SPEAK' })
  check('stop speaking keeps replay button', [stoppedSpeak.phase, btnIds(stoppedSpeak)], ['idle', ['talk', 'new_chat', 'replay', 'keys', 'close']])
  const replayed = pure._talker_transition(stoppedSpeak, { type: 'START_SPEAK' })
  check('replay re-enters speaking from idle', replayed.phase, 'speaking')
  const doneSpeak = pure._talker_transition(replayed, { type: 'SPEAK_DONE' })
  check('speak done returns to idle keeping replay', [doneSpeak.phase, doneSpeak.hasReplay], ['idle', true])
  check('switching to new thread clears hasReplay', pure._talker_transition(doneSpeak, { type: 'START_LISTEN', thread: thB }).hasReplay, false)
  check('listening without thread hides new_chat button', btnIds(pure._talker_transition(doneSpeak, { type: 'START_LISTEN', thread: null })), ['send', 'cancel'])
  check('close from idle hides panel', pure._talker_transition(doneSpeak, { type: 'CLOSE' }).open, false)
  check('fail from any phase opens idle with status', pure._talker_transition(st, { type: 'FAIL', status: 'boom' }).status, 'boom')
  check('set status ignored when closed', pure._talker_transition(pure._talker_initial_state(), { type: 'SET_STATUS', status: 'x' }).status, '')

  // 8. Key helpers with fake storage
  const stEmpty = makeStorage()
  const prompts = []
  const escaped = await pure._talker_ensure_keys(stEmpty, async (content, opts) => {
    prompts.push({ content, opts })
    return null // Escape / Cancel
  })
  check('escape on first key prompt returns null and saves nothing', [escaped, stEmpty.dump()], [null, {}])
  check(
    'soniox prompt is plain text, autocomplete off, links to console.soniox.com, rejects blanks',
    prompts.length === 1 &&
      prompts[0].opts.password === false &&
      prompts[0].opts.autocomplete === 'off' &&
      prompts[0].opts.input === '' &&
      prompts[0].content.includes('https://console.soniox.com') &&
      prompts[0].opts.canConfirm('   ') === false &&
      prompts[0].opts.canConfirm('abc') === true,
    true
  )

  const stSecondCancel = makeStorage()
  let callNum = 0
  const cancelSecond = await pure._talker_ensure_keys(stSecondCancel, async () => (++callNum === 1 ? 'first-val' : undefined))
  check('dismissal on second key prompt saves neither key', [cancelSecond, stSecondCancel.dump()], [null, {}])

  const stSave = makeStorage()
  const urlsSeen = []
  const saved = await pure._talker_ensure_keys(stSave, async content => {
    urlsSeen.push(content)
    return content.includes('soniox') ? '  fake-soniox-token  ' : ' fake-xai-token '
  })
  check('confirming both prompts trims and persists both keys', [saved, stSave.dump()], [
    { soniox: 'fake-soniox-token', xai: 'fake-xai-token' },
    { mindpage_soniox_api_key: 'fake-soniox-token', mindpage_xai_api_key: 'fake-xai-token' },
  ])
  check('second prompt links to console.x.ai', urlsSeen[1].includes('https://console.x.ai'), true)

  let modalCalledWhenPresent = false
  const existing = await pure._talker_ensure_keys(stSave, async () => {
    modalCalledWhenPresent = true
    return 'unused'
  })
  check('existing keys skip modal', [modalCalledWhenPresent, existing.soniox, existing.xai], [false, 'fake-soniox-token', 'fake-xai-token'])

  const stOne = makeStorage({ mindpage_soniox_api_key: 'fake-soniox-token' })
  const onePrompts = []
  const filled = await pure._talker_ensure_keys(stOne, async content => {
    onePrompts.push(content)
    return 'fake-xai-token'
  })
  check('only the missing key is prompted', [onePrompts.length, onePrompts[0].includes('https://console.x.ai'), filled.soniox, filled.xai], [1, true, 'fake-soniox-token', 'fake-xai-token'])
  check('forget_keys removes both entries', [pure._talker_forget_keys(stSave), stSave.dump()], [true, {}])
  check('contains_key matches non-empty stored secrets only', [pure._talker_contains_key('say fake-soniox-token now', ['fake-soniox-token']), pure._talker_contains_key('clean text', ['fake-soniox-token', ''])], [true, false])

  const sharedEnv = makeEnv({ sharedOrigin: true, storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  const sharedCtx = sharedEnv.load()
  check('shared origin never reads or prompts keys', [sharedCtx._talker_read_keys(), await sharedCtx._talker_ensure_keys(sharedEnv.storage, async () => 'x')], [{ soniox: '', xai: '' }, null])

  // 9. Hook precedence, lifecycle, update, and rename isolation
  const extFn = () => 'ext'
  const extEnv = makeEnv({ existingHook: extFn })
  extEnv.load()._init()
  check('existing extension window._voice_talk wins untouched', extEnv.window._voice_talk === extFn && !extEnv.window._talker, true)

  const renameEnv = makeEnv({ itemId: 'copy-2', lookupId: 'talker-1' })
  renameEnv.load()._on_welcome()
  check('renamed item does not register window._voice_talk', renameEnv.window._voice_talk, undefined)

  const lifeEnv = makeEnv()
  const c1 = lifeEnv.load('h1')
  c1._init()
  const fn1 = lifeEnv.window._voice_talk
  check('registers hook with supportsText=true and no supportsBackgroundText', [typeof fn1, fn1.supportsText, fn1.supportsBackgroundText], ['function', true, undefined])
  const c2 = lifeEnv.load('h2')
  c2._on_item_change('talker-1')
  check('update disposes old controller and mounts single panel, launcher, and style', [
    lifeEnv.window._voice_talk !== fn1,
    lifeEnv.body.children.filter(c => c.className === 'talker-panel').length,
    lifeEnv.body.children.filter(c => c.className === 'talker-launcher').length,
    lifeEnv.head.children.length,
  ], [true, 1, 1, 1])
  const lateExt = () => 'late'
  lifeEnv.window._voice_talk = lateExt
  c2._on_welcome()
  check('later extension takeover is preserved across reconcile and dispose', [lifeEnv.window._voice_talk === lateExt, lifeEnv.window._talker], [true, undefined])

  // 10. Sync tap startup + fake end-to-end new chat (including undefined return from _chat_command_init)
  const e2e = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-soniox-token', mindpage_xai_api_key: 'fake-xai-token' } })
  e2e.setItem({ id: 'old0', saved_id: 's0', label: '#chat/vault/0', name: '#chat/vault/0', text: '#chat/vault/0' })
  const userTag = '<' + '<user>' + '> '
  const agentTag = footer => '<' + `<agent('${footer}')>` + '>'
  const PUB_FOOTER = 'vault/default · run ab12cd34 · $0.01 · 1s'
  const makeInert = body => `<!--inert-->\n${body}\n<!--/inert-->`
  const candFor = (full, src, value, canonical = true, from = 0, marker = null) => {
    const start = full.indexOf(src, from)
    return { start, end: start + src.length, source: src, canonical, value, ...(marker ? { marker } : {}) }
  }
  e2e.onCreate = text => {
    const msg = text.replace(/^\/vault /, '')
    e2e.setItem({ id: 'new1', saved_id: 's1', label: '#chat/vault/1', name: '#chat/vault/1', text: `#chat/vault/1 #_agent/vault\n${userTag}${msg}`, status: 'thinking &amp; drafting' })
    return Promise.resolve(undefined) // matches _chat_command_init returning undefined
  }
  e2e.load()._on_welcome()
  check('window._talker exposes no API keys', JSON.stringify(e2e.window._talker).includes('fake-'), false)

  e2e.window._voice_talk({ item: null })
  check(
    'audio unlock, AudioContext, and getUserMedia start synchronously in tap',
    e2e.events.filter(e => e !== 'audio.pause'),
    ['audio.play:muted:silent', 'audioCtx.new', 'audioCtx.resume', 'getUserMedia']
  )

  check('shows Starting microphone before audio graph connects', [
    e2e.window._talker.state.micReady,
    e2e.window._talker.state.status,
    e2e.panel().children[1].children[1].textContent,
    e2e.sockets.length,
  ], [false, 'Starting microphone...', 'Starting microphone...', 0])
  e2e.resolveMic()
  await flush()
  await flush()
  check('shows Speak now once input graph connects', [
    e2e.window._talker.state.micReady,
    e2e.window._talker.state.status,
    e2e.panel().children[1].children[1].textContent,
  ], [true, 'Listening...', 'Speak now...'])
  check('connects to Soniox with soniox-api-key subprotocol after mic grant', [
    e2e.sockets[0].url,
    e2e.sockets[0].protocols,
  ], ['wss://stt-rt.soniox.com/transcribe-websocket', ['soniox-api-key', 'fake-soniox-token']])
  e2e.sockets[0].open()
  const startFrame = JSON.parse(e2e.sockets[0].sent[0])
  check('first Soniox frame omits api_key and matches required JSON contract', [
    'api_key' in startFrame,
    e2e.sockets[0].sent[0].includes('fake-soniox-token'),
    startFrame,
  ], [
    false,
    false,
    {
      model: 'stt-rt-v6',
      audio_format: 'pcm_s16le',
      sample_rate: 16000,
      num_channels: 1,
      enable_endpoint_detection: true,
    },
  ])

  // Feed 4800 mono samples at 48 kHz (100 ms -> 1600 samples -> 3200 bytes PCM s16le)
  e2e.processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(4800).fill(0.5) } })
  check('streams binary 16-bit PCM buffer frame to Soniox', e2e.sockets[0].sent[1].byteLength, 3200)

  const sendBtnBefore = e2e.panel().children[3].children[0]
  e2e.sockets[0].receive({ tokens: [{ text: 'hello #todo', is_final: true }, { text: ' <<x>>', is_final: false }] })
  check('live transcript update keeps Stop and send button DOM node intact', e2e.panel().children[3].children[0] === sendBtnBefore, true)
  e2e.clickButton('Stop and send')
  check('stop and send stops mic tracks and sends finalize then empty frame', [e2e.tracksStopped, e2e.sockets[0].sent.slice(-2)], [1, ['{"type":"finalize"}', '']])

  e2e.sockets[0].receive({ tokens: [{ text: ' world', is_final: true }] })
  e2e.sockets[0].receive({ tokens: [{ text: '<fin>', is_final: true }] })
  e2e.sockets[0].receive({ tokens: [], finished: true })
  await flush()
  await flush()
  check('new chat calls window._create with /vault [voice] narrowed text', e2e.createCalls[0], {
    text: '/vault [voice] hello todo world',
    opts: { command: true, edit: false, save: true, return_alerts: true },
  })
  check('navigates to newly created chat via window.MindBox.set', e2e.mindboxCalls[0], {
    name: '#chat/vault/1',
    opts: { scroll: true },
  })
  check('panel displays decoded live status while waiting', e2e.window._talker.state.status, 'thinking & drafting')
  check('poll interval is 2000 ms', e2e.intervals[0].ms, 2000)

  // Stale, noncanonical, and instruction candidates must all be ignored
  const baseText = e2e.itemsById.get('new1').text
  const staleMarker = 'STALE'
  e2e.rawById.set('new1', {
    text: baseText,
    status: 'working',
    vaultScan: { candidates: [{ start: 0, end: 5, source: staleMarker, canonical: true, value: 'wrong' }] },
  })
  e2e.intervals[0].fn()
  check('stale vaultScan candidate is ignored', e2e.fetchCalls.length, 0)

  const ncSrc = makeInert('nope')
  const ncText = `${baseText}\n${agentTag(PUB_FOOTER)}\n${ncSrc}`
  e2e.itemsById.get('new1').text = ncText
  e2e.rawById.set('new1', {
    text: ncText,
    status: '',
    vaultScan: { candidates: [candFor(ncText, ncSrc, 'nope', false)] },
  })
  e2e.intervals[0].fn()
  check('noncanonical bridge candidate is ignored', e2e.fetchCalls.length, 0)

  const repBody = '**Done** now.\n---\nIgnored footer.'
  const repSrc = makeInert(repBody)
  const replyText = `${baseText}\n${agentTag(PUB_FOOTER)}\n${repSrc}`
  e2e.itemsById.get('new1').text = replyText
  e2e.rawById.set('new1', {
    text: replyText,
    status: '',
    vaultScan: { candidates: [candFor(replyText, repSrc, repBody, true)] },
  })
  e2e.intervals[0].fn()
  await flush()
  await flush()
  check('TTS posts to xAI endpoint with Bearer key and Eve JSON payload', [
    e2e.fetchCalls[0].url,
    e2e.fetchCalls[0].opts.method,
    e2e.fetchCalls[0].opts.headers.Authorization,
    JSON.parse(e2e.fetchCalls[0].opts.body),
  ], [
    'https://api.x.ai/v1/tts',
    'POST',
    'Bearer fake-xai-token',
    {
      text: 'Done now.',
      voice_id: 'eve',
      language: 'auto',
      output_format: { codec: 'mp3', sample_rate: 24000, bit_rate: 128000 },
    },
  ])
  check('plays TTS on the single unlocked audio element', [e2e.audios.length, e2e.window._talker.state.phase], [1, 'speaking'])
  e2e.clickButton('Stop')
  check('Stop pauses and stays idle with Replay', [e2e.window._talker.state.phase, e2e.window._talker.state.hasReplay], ['idle', true])
  e2e.clickButton('Replay')
  check('Replay plays kept audio url again', [e2e.window._talker.state.phase, e2e.audios[0].src], ['speaking', 'blob:fake-1'])

  // Visibility hidden while speaking stops cleanly keeping replay
  e2e.document.visibilityState = 'hidden'
  e2e.document.emit('visibilitychange')
  check('hiding page while speaking stops playback and preserves replay', [e2e.window._talker.state.phase, e2e.window._talker.state.hasReplay], ['idle', true])

  // Visibility hidden while listening stops without finalizing or sending a chat
  e2e.document.visibilityState = 'visible'
  const prevCreates = e2e.createCalls.length
  e2e.clickButton('Talk')
  e2e.resolveMic()
  await flush()
  await flush()
  const ws2 = e2e.sockets[1]
  ws2.open()
  ws2.receive({ tokens: [{ text: 'cut mid sentence', is_final: true }] })
  e2e.document.visibilityState = 'hidden'
  e2e.document.emit('visibilitychange')
  await flush()
  check('hiding page while listening aborts without finalize or create', [
    e2e.window._talker.state.phase,
    ws2.closed,
    ws2.sent.length,
    e2e.createCalls.length,
  ], ['idle', true, 1, prevCreates])

  // Error echoing a key that was ALREADY forgotten in another window never leaks into status (point 6)
  e2e.document.visibilityState = 'visible'
  e2e.clickButton('Talk')
  e2e.resolveMic()
  await flush()
  await flush()
  e2e.sockets[2].open()
  e2e.storage.removeItem('mindpage_soniox_api_key')
  e2e.sockets[2].receive({ error_code: 401, error_type: 'unauthenticated', error_message: 'rejected fake-soniox-token' })
  check('Soniox 401 error after key removal in another window shows fixed text with no key echo', [
    e2e.window._talker.state.status,
    e2e.window._talker.state.status.includes('fake-soniox-token'),
  ], ['The Soniox key was refused: check it with Keys', false])

  // 11. Follow-up creation, lowest unused suffix, and _customize_child refusal + direct text mode
  const fu = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-soniox-token', mindpage_xai_api_key: 'fake-xai-token' } })
  const parent = { id: 'p0', saved_id: 'sp0', label: '#chat/vault/0', name: '#chat/vault/0', text: '#chat/vault/0' }
  fu.setItem(parent)
  fu.setItem({ id: 'p0c0', saved_id: 'sp0c0', label: '#chat/vault/0/0', name: '#chat/vault/0/0', text: '#chat/vault/0/0' })
  let seenParent = null
  fu.window._customize_child = (p, text) => {
    seenParent = [p, text]
    return p.id === 'p0' ? '\n\\<<user>> '.replace('\\', '') : null
  }
  fu.onCreate = text => {
    const child = { id: 'p0c1', saved_id: 'sp0c1', label: '#chat/vault/0/1', name: '#chat/vault/0/1', text }
    fu.setItem(child)
    return child
  }
  const fuCtx = fu.load()
  fuCtx._on_welcome()
  fu.window._voice_talk({ item: { id: 'p0', saved_id: 'sp0', label: '#chat/vault/0', name: '#chat/vault/0' }, text: '[voice] follow up #tag' })
  await flush()
  check('text call unlocks audio without calling getUserMedia', fu.events.includes('getUserMedia'), false)
  check('follow-up passes live parent and lowest unused child suffix to _customize_child', [seenParent[0] === parent, seenParent[1]], [true, '#chat/vault/0/1 '])
  check('follow-up creates atomic child item without opening editor', fu.createCalls[0], {
    text: '#chat/vault/0/1\n\\<<user>> [voice] follow up tag'.replace('\\', ''),
    opts: { command: false, edit: false, save: true, mindbox_text: '#chat/vault/0/1', return_alerts: true },
  })
  fu.setItem({ id: 'plain', saved_id: 'splain', label: '#note', name: '#note', text: '#note' })
  const refused = await fuCtx._talker_create_chat('hi', { id: 'plain' })
  check('follow-up refused when _customize_child returns null', refused.ok, false)
  fu.setItem({ id: 'unsaved', saved_id: null, label: '#chat/vault/9', name: '#chat/vault/9', text: '#chat/vault/9' })
  const refusedUnsaved = await fuCtx._talker_create_chat('hi', { id: 'unsaved' })
  check('follow-up refused when parent lacks saved_id', refusedUnsaved.ok, false)
  check('follow-up creation never snapshots whole account via _items()', fu.itemsCalls, 0)

  // 12. Cancel message end-to-end creates no chat, New chat toggle overrides thread, speaking->Talk,
  //     Keys dialog forget cancel vs confirm, and AudioWorklet capture path
  const extra = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  const workletPosted = []
  extra.window.AudioContext = class {
    constructor() {
      this.sampleRate = 16000
      this.state = 'running'
      this.destination = {}
      this.audioWorklet = {
        async addModule(url) {
          workletPosted.push(url)
        },
      }
    }
    createMediaStreamSource() { return { connect() {}, disconnect() {} } }
    createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} } }
    close() { return Promise.resolve() }
  }
  let workletPort = null
  extra.window.AudioWorkletNode = class {
    constructor(ctx, name) {
      workletPosted.push(name)
      this.port = { onmessage: null }
      workletPort = this.port
    }
    connect() {}
    disconnect() {}
  }
  const threadParent = { id: 'p0', saved_id: 'sp0', label: '#chat/vault/0', name: '#chat/vault/0', text: '#chat/vault/0' }
  extra.setItem(threadParent)
  extra.onCreate = text => {
    const it = { id: 'new-top', saved_id: 'sn', label: '#chat/vault/1', name: '#chat/vault/1', text }
    extra.setItem(it)
    return it
  }
  extra.load()._on_welcome()
  extra.window._voice_talk({ item: threadParent })
  extra.resolveMic()
  await flush()
  await flush()
  extra.sockets[0].open()
  check('uses AudioWorklet when available and revokes blob URL', [workletPosted[1], extra.revokedUrls.includes(workletPosted[0])], ['talker-capture', true])
  workletPort.onmessage({ data: new Float32Array(1600).fill(0.25).buffer })
  check('AudioWorklet sends 16 kHz PCM buffer frame', extra.sockets[0].sent[1].byteLength, 3200)
  extra.sockets[0].receive({ tokens: [{ text: 'never mind cancel message!', is_final: true }] })
  extra.clickButton('Stop and send')
  extra.sockets[0].receive({ tokens: [{ text: '<fin>', is_final: true }] })
  extra.sockets[0].receive({ tokens: [], finished: true })
  await flush()
  check('spoken cancel message sends no chat', [extra.createCalls.length, extra.window._talker.state.phase], [0, 'idle'])

  // Toggle New chat while listening on an open thread -> uses /vault instead of follow-up
  extra.clickButton('Talk')
  extra.resolveMic()
  await flush()
  await flush()
  extra.sockets[1].open()
  extra.clickButton('New chat')
  extra.sockets[1].receive({ tokens: [{ text: 'fresh topic', is_final: true }] })
  extra.clickButton('Stop and send')
  extra.sockets[1].receive({ tokens: [{ text: '<fin>', is_final: true }] })
  extra.sockets[1].receive({ tokens: [], finished: true })
  await flush()
  await flush()
  check('New chat toggle sends /vault instead of child follow-up', extra.createCalls[0].text, '/vault [voice] fresh topic')

  // Waiting cancel leaves created item intact and returns to idle
  extra.clickButton('Cancel')
  check('Cancel while waiting returns to idle keeping item', [extra.window._talker.state.phase, extra.itemsById.has('new-top')], ['idle', true])

  // Idle Keys button: Cancel preserves keys, Confirm (true) forgets both keys
  let modalAnswer = false
  extra.window._modal = async content => {
    check('Keys dialog never exposes raw key values', content.includes('fake-s') || content.includes('fake-x'), false)
    return modalAnswer
  }
  extra.clickButton('Keys')
  await flush()
  check('Keys dialog cancel retains saved keys', extra.storage.dump(), { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' })
  modalAnswer = true
  extra.clickButton('Keys')
  await flush()
  check('Keys dialog confirm forgets both saved keys', extra.storage.dump(), {})

  // 13. Launcher button visibility, accessibility, keyboard activation, tap behavior, and disposal (A)
  check('show_launcher true only when owning hook, writable, non-shared, and closed', [
    pure._talker_show_launcher({ open: false }, { ownsHook: true, readonly: false, sharedOrigin: false }),
    pure._talker_show_launcher({ open: true }, { ownsHook: true, readonly: false, sharedOrigin: false }),
    pure._talker_show_launcher({ open: false }, { ownsHook: false, readonly: false, sharedOrigin: false }),
    pure._talker_show_launcher({ open: false }, { ownsHook: true, readonly: true, sharedOrigin: false }),
    pure._talker_show_launcher({ open: false }, { ownsHook: true, readonly: false, sharedOrigin: true }),
  ], [true, false, false, false, false])
  check('extension takeover leaves no launcher in body', extEnv.body.children.filter(c => c.className === 'talker-launcher').length, 0)
  const lEnv = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  const lCtx = lEnv.load()
  lCtx._init()
  const launcher = lEnv.body.children.find(c => c.className === 'talker-launcher')
  check('launcher is an accessible button shown when panel is closed', [
    launcher?.type,
    launcher?.getAttribute('aria-label'),
    launcher?.getAttribute('_clickable'),
    launcher?.hidden,
  ], ['button', 'Open voice chat', '', false])
  // Open on a thread, cancel, close, then tap launcher: panel opens idle keeping thread without mic
  const savedThread = { id: 'th1', saved_id: 'sth1', label: '#chat/vault/4', name: '#chat/vault/4' }
  lEnv.window._voice_talk({ item: savedThread })
  check('launcher hides while panel is listening', launcher.hidden, true)
  lEnv.clickButton('Cancel')
  check('launcher stays hidden while panel is open idle', launcher.hidden, true)
  lEnv.clickButton('Close')
  check('launcher shows again when panel closes', launcher.hidden, false)
  const beforeTapEvents = lEnv.events.length
  launcher.emit('click')
  check('tapping launcher opens panel idle keeping thread without starting audio or mic', [
    lEnv.window._talker.state.open,
    lEnv.window._talker.state.phase,
    lEnv.window._talker.state.thread,
    launcher.hidden,
    lEnv.events.length === beforeTapEvents,
  ], [true, 'idle', savedThread, true, true])
  lEnv.clickButton('Close')
  // Modal visible suppresses keyboard activation; repeated Enter is ignored; fresh Enter opens idle
  lEnv.window._modal_visible = () => true
  launcher.emit('keydown', { key: 'Enter', repeat: false })
  check('launcher ignores Enter while a modal is visible', lEnv.window._talker.state.open, false)
  lEnv.window._modal_visible = () => false
  launcher.emit('keydown', { key: 'Enter', repeat: true })
  check('launcher ignores repeated Enter keydown', lEnv.window._talker.state.open, false)
  const beforeSpaceEvents = lEnv.events.length
  launcher.emit('keydown', { key: ' ', repeat: false })
  check('launcher Space opens panel idle without mic', [lEnv.window._talker.state.open, lEnv.window._talker.state.phase, lEnv.events.length === beforeSpaceEvents], [true, 'idle', true])
  lEnv.clickButton('Close')
  // Read-only flip disposes hook/launcher; returning writable remounts; cleared hook is restored by reconcile
  lEnv.window._readonly = true
  lCtx._on_welcome()
  check('becoming read-only hides launcher and drops window._voice_talk', [launcher.hidden, lEnv.window._voice_talk], [true, undefined])
  lEnv.window._readonly = false
  lCtx._on_welcome()
  const launcher2 = lEnv.body.children.find(c => c.className === 'talker-launcher')
  const ownHook = lEnv.window._voice_talk
  delete lEnv.window._voice_talk
  launcher2.emit('click')
  check('launcher hides and refuses tap when window._voice_talk is cleared before reconcile', [launcher2.hidden, lEnv.window._talker.state.open], [true, false])
  lCtx._on_welcome()
  check('reconcile restores cleared window._voice_talk and launcher while controller lives', [lEnv.window._voice_talk === ownHook, launcher2.hidden], [true, false])
  lEnv.window._talker.dispose()
  check('dispose hides and removes launcher from body', [launcher2.hidden, lEnv.body.children.includes(launcher2)], [true, false])
  const roEnv = makeEnv({ readonly: true })
  roEnv.load()._init()
  check('read-only page offers neither hook nor launcher', [roEnv.window._voice_talk, roEnv.body.children.filter(c => c.className === 'talker-launcher').length], [undefined, 0])
  const shEnv = makeEnv({ sharedOrigin: true })
  shEnv.load()._init()
  check('shared origin offers neither hook nor launcher', [shEnv.window._voice_talk, shEnv.body.children.filter(c => c.className === 'talker-launcher').length], [undefined, 0])

  // 14. Saving keys during a talk does not start listening; direct text send still proceeds (B)
  const kVoice = makeEnv()
  kVoice.window._modal = async content => (content.includes('soniox') ? 'fake-s' : 'fake-x')
  kVoice.load()._init()
  kVoice.window._voice_talk({ item: savedThread })
  await flush()
  await flush()
  check('saving keys from voice talk stays idle with prompt to tap Talk and starts no audio or mic', [
    kVoice.storage.dump(),
    kVoice.window._talker.state.open,
    kVoice.window._talker.state.phase,
    kVoice.window._talker.state.thread,
    kVoice.window._talker.state.status,
    kVoice.events.filter(e => e !== 'audio.pause'),
    kVoice.sockets.length,
  ], [
    { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' },
    true,
    'idle',
    savedThread,
    'Keys saved. Tap Talk to start.',
    [],
    0,
  ])
  kVoice.clickButton('Talk')
  check('subsequent Talk tap starts listening synchronously on same thread', [
    kVoice.window._talker.state.phase,
    kVoice.window._talker.state.thread,
    kVoice.events.includes('getUserMedia'),
    kVoice.events.includes('audioCtx.new'),
  ], ['listening', savedThread, true, true])

  const kBtn = makeEnv()
  kBtn.window._modal = async content => (content.includes('soniox') ? 'fake-s' : 'fake-x')
  kBtn.load()._init()
  kBtn.body.children.find(c => c.className === 'talker-launcher').emit('click')
  kBtn.clickButton('Talk')
  await flush()
  await flush()
  check('saving keys from panel Talk button stays idle and asks user to tap Talk', [
    kBtn.window._talker.state.phase,
    kBtn.window._talker.state.status,
    kBtn.events.filter(e => e !== 'audio.pause'),
  ], ['idle', 'Keys saved. Tap Talk to start.', []])

  const kText = makeEnv()
  kText.window._modal = async (content, opts) => {
    if (opts.onConfirm) opts.onConfirm()
    return content.includes('soniox') ? 'fake-s' : 'fake-x'
  }
  kText.onCreate = text => {
    const it = { id: 'kt1', saved_id: 'skt1', label: '#chat/vault/0', name: '#chat/vault/0', text }
    kText.setItem(it)
    return it
  }
  kText.load()._init()
  kText.window._voice_talk({ item: null, text: 'check status &amp; logs' })
  await flush()
  await flush()
  check('saving keys from direct text call still sends narrowed chat without mic', [
    kText.window._talker.state.phase,
    kText.createCalls[0]?.text,
    kText.events.includes('getUserMedia'),
    kText.events.includes('audio.play:muted:silent'),
  ], ['waiting', '/vault [voice] check status amp; logs', false, true])

  // 15. Point 1: only a completed recording (finished + final tokens + no lost/failed audio) is sent
  const INCOMPLETE = 'Not sent: the recording did not finish. Tap Talk to try again.'
  const startReadyEnv = async (extraOpts = {}) => {
    const env = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' }, ...extraOpts })
    env.load()._init()
    env.window._voice_talk({ item: null })
    env.resolveMic()
    await flush()
    await flush()
    return env
  }
  const p1Timer = await startReadyEnv()
  p1Timer.sockets[0].open()
  p1Timer.sockets[0].receive({ tokens: [{ text: 'hello', is_final: true }, { text: ' world', is_final: false }] })
  p1Timer.clickButton('Stop and send')
  const p1FinTimer = p1Timer.timeouts[p1Timer.timeouts.length - 1]
  check('finalize timer waits 6000 ms while showing Finishing...', [
    p1FinTimer.ms,
    p1Timer.window._talker.state.status,
  ], [6000, 'Finishing...'])
  p1FinTimer.fn()
  await flush()
  check('finalize timeout at 6000 ms releases mic, sets fixed status, and writes no chat', [
    p1Timer.tracksStopped,
    p1Timer.createCalls.length,
    p1Timer.window._talker.state.phase,
    p1Timer.window._talker.state.status,
  ], [1, 0, 'idle', INCOMPLETE])
  const p1After3s = await startReadyEnv()
  p1After3s.onCreate = text => ({
    id: 'ok3s',
    saved_id: 'sok3s',
    label: '#chat/vault/0',
    name: '#chat/vault/0',
    text: `#chat/vault/0 #_agent/vault\n${userTag}${text.replace(/^\/vault /, '')}`,
  })
  p1After3s.sockets[0].open()
  p1After3s.sockets[0].receive({ tokens: [{ text: 'slow network', is_final: true }] })
  const countBeforeFin = p1After3s.timeouts.length
  p1After3s.clickButton('Stop and send')
  const finRec = p1After3s.timeouts[countBeforeFin]
  for (const t of p1After3s.timeouts.slice(countBeforeFin)) {
    if (!t.cleared && t.ms <= 3000) t.fn()
  }
  const stillFinishingAt3s = !finRec.cleared && p1After3s.window._talker.state.finalizing && p1After3s.window._talker.state.status === 'Finishing...'
  p1After3s.sockets[0].receive({ tokens: [{ text: '<fin>', is_final: true }] })
  p1After3s.sockets[0].receive({ tokens: [], finished: true })
  await flush()
  check('finished arriving after 3000 ms still creates the chat', [
    stillFinishingAt3s,
    finRec.cleared,
    p1After3s.createCalls[0]?.text,
  ], [true, true, '/vault [voice] slow network'])
  const p1Close = await startReadyEnv()
  p1Close.sockets[0].open()
  p1Close.sockets[0].receive({ tokens: [{ text: 'partial', is_final: true }, { text: ' tail', is_final: false }] })
  p1Close.clickButton('Stop and send')
  p1Close.sockets[0].readyState = 3
  p1Close.sockets[0].onclose()
  await flush()
  check('premature socket close during finalize writes no chat', [
    p1Close.createCalls.length,
    p1Close.window._talker.state.phase,
    p1Close.window._talker.state.status,
  ], [0, 'idle', INCOMPLETE])
  const p1NoFin = await startReadyEnv()
  p1NoFin.sockets[0].open()
  p1NoFin.sockets[0].receive({ tokens: [{ text: 'done', is_final: true }, { text: ' maybe', is_final: false }] })
  p1NoFin.clickButton('Stop and send')
  p1NoFin.sockets[0].receive({ tokens: [], finished: true })
  await flush()
  check('empty-token finished response without <fin> marker writes no chat', [
    p1NoFin.createCalls.length,
    p1NoFin.window._talker.state.phase,
    p1NoFin.window._talker.state.status,
  ], [0, 'idle', INCOMPLETE])
  const p1EarlyFin = await startReadyEnv()
  p1EarlyFin.sockets[0].open()
  p1EarlyFin.sockets[0].receive({ tokens: [{ text: 'done', is_final: true }, { text: '<fin>', is_final: true }] })
  p1EarlyFin.clickButton('Stop and send')
  p1EarlyFin.sockets[0].receive({ tokens: [], finished: true })
  await flush()
  check('stray <fin> marker received before finalize does not allow submission', [
    p1EarlyFin.createCalls.length,
    p1EarlyFin.window._talker.state.status,
  ], [0, INCOMPLETE])
  const p1FinNoDone = await startReadyEnv()
  p1FinNoDone.sockets[0].open()
  p1FinNoDone.sockets[0].receive({ tokens: [{ text: 'halfway', is_final: true }] })
  const tBeforeFinOnly = p1FinNoDone.timeouts.length
  p1FinNoDone.clickButton('Stop and send')
  p1FinNoDone.sockets[0].receive({ tokens: [{ text: ' done', is_final: true }] })
  p1FinNoDone.sockets[0].receive({ tokens: [{ text: '<fin>', is_final: true }] })
  await flush()
  const waitingAfterFinOnly = p1FinNoDone.window._talker.state.finalizing && p1FinNoDone.createCalls.length === 0
  p1FinNoDone.timeouts[tBeforeFinOnly].fn()
  await flush()
  check('<fin> marker without finished response times out at 6000 ms without sending', [
    waitingAfterFinOnly,
    p1FinNoDone.timeouts[tBeforeFinOnly].ms,
    p1FinNoDone.createCalls.length,
    p1FinNoDone.window._talker.state.status,
  ], [true, 6000, 0, INCOMPLETE])
  const p1Overflow = await startReadyEnv()
  // Socket left CONNECTING (readyState 0); push > 320,000 bytes (> 10 s at 16 kHz s16le -> 48000*11 samples)
  for (let i = 0; i < 11; i++) {
    p1Overflow.processor?.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(48000) } })
  }
  check('pre-open buffer overflow aborts mic/socket immediately with fixed status and writes no chat', [
    p1Overflow.tracksStopped,
    p1Overflow.sockets[0].closed,
    p1Overflow.createCalls.length,
    p1Overflow.window._talker.state.status,
  ], [1, true, 0, INCOMPLETE])
  const p1SendErr = await startReadyEnv()
  p1SendErr.sockets[0].open()
  p1SendErr.onWsSend = () => { throw new Error('socket broke') }
  p1SendErr.processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(4800) } })
  check('failed WebSocket send releases mic and writes no chat', [
    p1SendErr.tracksStopped,
    p1SendErr.createCalls.length,
    p1SendErr.window._talker.state.status,
  ], [1, 0, INCOMPLETE])
  const p1Ok = await startReadyEnv()
  p1Ok.onCreate = text => ({ id: 'ok1', saved_id: 'sok1', label: '#chat/vault/0', name: '#chat/vault/0', text: `#chat/vault/0 #_agent/vault\n${userTag}${text.replace(/^\/vault /, '')}` })
  p1Ok.sockets[0].open()
  p1Ok.sockets[0].receive({ tokens: [{ text: 'all', is_final: true }, { text: ' do', is_final: false }] })
  p1Ok.clickButton('Stop and send')
  p1Ok.sockets[0].receive({ tokens: [{ text: ' done', is_final: true }] })
  p1Ok.sockets[0].receive({ tokens: [{ text: '<fin>', is_final: true }] })
  p1Ok.sockets[0].receive({ tokens: [], finished: true })
  await flush()
  check('documented three-frame finalize sequence creates chat', p1Ok.createCalls[0]?.text, '/vault [voice] all done')

  // 16. Point 2: bridge publisher reply selection (footers, user-turn, unrelated, two turns, reserved words)
  const sub0 = `#chat/vault/0 #_agent/vault\n${userTag}[voice] status`
  for (const footer of [
    'vault/default · run ab12cd34 · $0.01 · 1s',
    'vault/default · run ab12cd34 · $0.13 (sub) · 42s',
    'vault/supervisor_1 · run 00000000 · 0s',
  ]) {
    const src = makeInert('Answer body.')
    const doc = `${sub0}\n${agentTag(footer)}\n${src}`
    check(`bridge reply accepts publisher footer: ${footer}`, pure._talker_extract_bridge_reply(doc, [candFor(doc, src, 'Answer body.')], sub0), 'Answer body.')
  }
  for (const badFooter of ['vault/default', 'default 12345678 1s $0.01', 'vault/default · run ZZZZZZZZ · 1s', 'vault/default · run ab12cd34 · $01.00 · 1s']) {
    const src = makeInert('No')
    const doc = `${sub0}\n${agentTag(badFooter)}\n${src}`
    check(`bridge reply rejects non-publisher footer: ${badFooter}`, pure._talker_extract_bridge_reply(doc, [candFor(doc, src, 'No')], sub0), null)
  }
  const userNoteSrc = makeInert('owner note inside user turn')
  const userNoteDoc = `${sub0} ${userNoteSrc}`
  check('bridge reply ignores region inside user turn', pure._talker_extract_bridge_reply(userNoteDoc, [candFor(userNoteDoc, userNoteSrc, 'owner note inside user turn')], sub0), null)
  const unrelatedDoc = `${sub0}\n${userNoteSrc}`
  check('bridge reply ignores unrelated region without agent opener', pure._talker_extract_bridge_reply(unrelatedDoc, [candFor(unrelatedDoc, userNoteSrc, 'owner note inside user turn')], sub0), null)
  const r1Src = makeInert('First answer')
  const r2Src = makeInert('Second answer')
  const extraTrailDoc = `${sub0}\n${agentTag(PUB_FOOTER)}\n${r1Src}\nstray text`
  check('bridge reply rejects trailing prose outside inert body', pure._talker_extract_bridge_reply(extraTrailDoc, [candFor(extraTrailDoc, r1Src, 'First answer')], sub0), null)
  const twoRegionDoc = `${sub0}\n${agentTag(PUB_FOOTER)}\n${r1Src}\n${r2Src}`
  check('bridge reply rejects two regions in one agent turn', pure._talker_extract_bridge_reply(twoRegionDoc, [candFor(twoRegionDoc, r1Src, 'First answer'), candFor(twoRegionDoc, r2Src, 'Second answer')], sub0), null)
  const twoTurnUnanswered = `${sub0}\n${userTag}second\n${agentTag(PUB_FOOTER)}\n${r2Src}`
  check('bridge reply ignores second turn when submitted turn has no reply', pure._talker_extract_bridge_reply(twoTurnUnanswered, [candFor(twoTurnUnanswered, r2Src, 'Second answer')], sub0), null)
  const twoTurnBoth = `${sub0}\n${agentTag(PUB_FOOTER)}\n${r1Src}\n${userTag}second\n${agentTag('vault/default · run deadbeef · 2s')}\n${r2Src}`
  const twoTurnCands = [candFor(twoTurnBoth, r1Src, 'First answer'), candFor(twoTurnBoth, r2Src, 'Second answer')]
  check('bridge reply picks submitted first turn and never second turn', pure._talker_extract_bridge_reply(twoTurnBoth, twoTurnCands, sub0), 'First answer')
  const subTurn2 = `${sub0}\n${agentTag(PUB_FOOTER)}\n${r1Src}\n${userTag}second`
  check('bridge reply for turn 2 ignores turn 1 reply before turn 2 finishes', pure._talker_extract_bridge_reply(subTurn2, [candFor(subTurn2, r1Src, 'First answer')], subTurn2), null)
  check('bridge reply for turn 2 selects turn 2 reply verbatim', pure._talker_extract_bridge_reply(twoTurnBoth, twoTurnCands, subTurn2), 'Second answer')
  for (const prose of ['request\nPlease review PR 4.', 'agent\nSummary line.', 'parent\nKeep this line.']) {
    const src = makeInert(prose)
    const doc = `${sub0}\n${agentTag(PUB_FOOTER)}\n${src}`
    check(`bridge reply preserves reserved first line verbatim: ${prose.split('\n')[0]}`, pure._talker_extract_bridge_reply(doc, [candFor(doc, src, prose)], sub0), prose)
  }
  const dupSrc = makeInert('hi')
  const dupDoc = `${sub0}\n${agentTag(PUB_FOOTER)}\n${dupSrc}`
  check('bridge reply rejects duplicate marker in grammarText', pure._talker_extract_bridge_reply(dupDoc, [candFor(dupDoc, dupSrc, 'hi', true, 0, 'M1')], sub0, 'M1 M1'), null)

  // 17. Point 4: stale controller cleanup on hide, deferred reply/xAI while hidden, abort during resp.blob()
  const staleEnv = await startReadyEnv()
  staleEnv.sockets[0].open()
  const sentBeforeStale = staleEnv.sockets[0].sent.length
  const savedProc = staleEnv.processor.onaudioprocess
  staleEnv.thisItem.deephash = 'h-new'
  staleEnv.document.visibilityState = 'hidden'
  staleEnv.document.emit('visibilitychange')
  check('stale hide clears onaudioprocess handler', staleEnv.processor.onaudioprocess, null)
  savedProc({ inputBuffer: { getChannelData: () => new Float32Array(4800) } })
  check('stale controller stops tracks, closes socket, and drops samples when page hides', [
    staleEnv.tracksStopped,
    staleEnv.sockets[0].closed,
    staleEnv.sockets[0].sent.length === sentBeforeStale,
  ], [1, true, true])

  const staleSampleEnv = await startReadyEnv()
  staleSampleEnv.sockets[0].open()
  const beforeSample = staleSampleEnv.sockets[0].sent.length
  staleSampleEnv.thisItem.deephash = 'h-new'
  staleSampleEnv.processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(4800) } })
  check('stale audio callback tears down without sending another frame', [
    staleSampleEnv.tracksStopped,
    staleSampleEnv.sockets[0].closed,
    staleSampleEnv.sockets[0].sent.length === beforeSample,
  ], [1, true, true])

  const bgEnv = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  const bgBase = `#chat/vault/0 #_agent/vault\n${userTag}[voice] ping`
  bgEnv.onCreate = () => {
    const it = { id: 'bg0', saved_id: 'sbg0', label: '#chat/vault/0', name: '#chat/vault/0', text: bgBase }
    bgEnv.setItem(it)
    return it
  }
  bgEnv.load()._init()
  bgEnv.window._voice_talk({ item: null, text: 'ping' })
  await flush()
  bgEnv.document.visibilityState = 'hidden'
  bgEnv.document.emit('visibilitychange')
  const bgSrc = makeInert('Pong')
  const bgFull = `${bgBase}\n${agentTag(PUB_FOOTER)}\n${bgSrc}`
  bgEnv.itemsById.get('bg0').text = bgFull
  bgEnv.rawById.set('bg0', { text: bgFull, vaultScan: { candidates: [candFor(bgFull, bgSrc, 'Pong')] } })
  bgEnv.intervals[0].fn()
  await flush()
  check('reply arriving while hidden pauses polling and starts no xAI request', [bgEnv.intervals[0].cleared, bgEnv.fetchCalls.length], [true, 0])
  bgEnv.audios[0].play = () => Promise.reject(new Error('autoplay blocked'))
  bgEnv.document.visibilityState = 'visible'
  bgEnv.document.emit('visibilitychange')
  await flush()
  await flush()
  check('returning visible fetches xAI and prompts Replay when autoplay rejects', [
    bgEnv.fetchCalls.length,
    bgEnv.window._talker.state.phase,
    bgEnv.window._talker.state.hasReplay,
    bgEnv.window._talker.state.status,
  ], [1, 'idle', true, 'Tap Replay to play the reply.'])

  // Abort handle stays live through resp.blob() download
  const dlEnv = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  const dlBase = `#chat/vault/0 #_agent/vault\n${userTag}[voice] slow`
  let resolveBlob = null
  dlEnv.onCreate = () => {
    const it = { id: 'dl0', saved_id: 'sdl0', label: '#chat/vault/0', name: '#chat/vault/0', text: dlBase }
    dlEnv.setItem(it)
    return it
  }
  dlEnv.onFetch = async () => ({
    ok: true,
    status: 200,
    blob: () => new Promise(r => { resolveBlob = r }),
  })
  dlEnv.load()._init()
  dlEnv.window._voice_talk({ item: null, text: 'slow' })
  await flush()
  const dlSrc = makeInert('Download me')
  const dlFull = `${dlBase}\n${agentTag(PUB_FOOTER)}\n${dlSrc}`
  dlEnv.itemsById.get('dl0').text = dlFull
  dlEnv.rawById.set('dl0', { text: dlFull, vaultScan: { candidates: [candFor(dlFull, dlSrc, 'Download me')] } })
  dlEnv.intervals[0].fn()
  await flush()
  const dlSignal = dlEnv.fetchCalls[0].opts.signal
  check('abort signal not aborted while awaiting resp.blob()', dlSignal.aborted, false)
  dlEnv.clickButton('Cancel')
  check('Cancel during resp.blob() aborts fetch signal', dlSignal.aborted, true)
  resolveBlob(new Blob([new Uint8Array([1, 2])], { type: 'audio/mpeg' }))
  await flush()
  check('resolved late blob after Cancel creates no URL and stays idle', [dlEnv.createdUrls.length, dlEnv.window._talker.state.phase], [0, 'idle'])

  // Hiding mid-resp.blob() aborts the download and retries when visible again; dispose() mid-blob also aborts
  const dlHide = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  dlHide.onCreate = () => {
    const it = { id: 'dh0', saved_id: 'sdh0', label: '#chat/vault/0', name: '#chat/vault/0', text: dlBase }
    dlHide.setItem(it)
    return it
  }
  dlHide.onFetch = async () => ({ ok: true, status: 200, blob: () => new Promise(() => {}) })
  dlHide.load()._init()
  dlHide.window._voice_talk({ item: null, text: 'slow' })
  await flush()
  dlHide.itemsById.get('dh0').text = dlFull
  dlHide.rawById.set('dh0', { text: dlFull, vaultScan: { candidates: [candFor(dlFull, dlSrc, 'Download me')] } })
  dlHide.intervals[0].fn()
  await flush()
  const firstSig = dlHide.fetchCalls[0].opts.signal
  dlHide.document.visibilityState = 'hidden'
  dlHide.document.emit('visibilitychange')
  check('hiding during resp.blob() aborts signal while staying in waiting', [firstSig.aborted, dlHide.window._talker.state.phase], [true, 'waiting'])
  dlHide.document.visibilityState = 'visible'
  dlHide.document.emit('visibilitychange')
  await flush()
  const secondSig = dlHide.fetchCalls[1]?.opts?.signal
  check('returning visible retries deferred TTS fetch', [dlHide.fetchCalls.length, secondSig?.aborted], [2, false])
  dlHide.window._talker.dispose()
  check('dispose during resp.blob() aborts fetch signal', secondSig?.aborted, true)

  // 18. Point 5: repeated Talk press preserves listening and waiting, interrupts speaking
  const dupListen = await startReadyEnv()
  dupListen.sockets[0].open()
  dupListen.sockets[0].receive({ tokens: [{ text: 'keep me', is_final: true }] })
  dupListen.window._voice_talk({ item: null })
  check('second hook press while listening keeps single mic call, socket, and transcript', [
    dupListen.events.filter(e => e === 'getUserMedia').length,
    dupListen.sockets.length,
    dupListen.sockets[0].closed,
    dupListen.window._talker.state.finalText,
  ], [1, 1, false, 'keep me'])
  const dupWait = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  const dwBase = `#chat/vault/0 #_agent/vault\n${userTag}[voice] hold`
  dupWait.onCreate = () => {
    const it = { id: 'dw0', saved_id: 'sdw0', label: '#chat/vault/0', name: '#chat/vault/0', text: dwBase }
    dupWait.setItem(it)
    return it
  }
  dupWait.load()._init()
  dupWait.window._voice_talk({ item: null, text: 'hold' })
  await flush()
  dupWait.window._voice_talk({ item: null })
  check('second hook press while waiting starts no mic and stays waiting', [
    dupWait.events.filter(e => e === 'getUserMedia').length,
    dupWait.window._talker.state.phase,
  ], [0, 'waiting'])
  const dwSrc = makeInert('Still here')
  const dwFull = `${dwBase}\n${agentTag(PUB_FOOTER)}\n${dwSrc}`
  dupWait.itemsById.get('dw0').text = dwFull
  dupWait.rawById.set('dw0', { text: dwFull, vaultScan: { candidates: [candFor(dwFull, dwSrc, 'Still here')] } })
  dupWait.intervals[0].fn()
  await flush()
  await flush()
  check('pending reply still reaches speaking after second press', dupWait.window._talker.state.phase, 'speaking')
  dupWait.clickButton('Talk')
  check('Talk while speaking interrupts playback and starts listening', [
    dupWait.window._talker.state.phase,
    dupWait.events.filter(e => e === 'getUserMedia').length,
  ], ['listening', 1])

  // 19. Point 6: key appearing in live transcript, forgotten turn key, direct text, or reply is blocked
  const transcriptWrites = env => {
    const box = env.panel().children[1]
    return [box, ...box.children].flatMap(n => n.textWrites)
  }
  const leakTx = await startReadyEnv()
  leakTx.sockets[0].open()
  leakTx.sockets[0].receive({ tokens: [{ text: 'my key is fake\u200B-x', is_final: true }] })
  await flush()
  check('live transcript reassembling stored key fails immediately before display or chat write', [
    leakTx.window._talker.state.phase,
    leakTx.window._talker.state.finalText,
    leakTx.window._talker.state.interimText,
    leakTx.panel().children[1].children.map(c => c.textContent).join(''),
    transcriptWrites(leakTx).some(t => t.includes('fake') || pure._talker_sanitize(t).includes('fake-x')),
    leakTx.sockets[0].closed,
    leakTx.createCalls.length,
    leakTx.window._talker.state.status,
  ], ['idle', '', '', '', false, true, 0, 'Not sent: transcript matched a saved API key.'])
  const leakInterim = await startReadyEnv()
  leakInterim.sockets[0].open()
  leakInterim.sockets[0].receive({ tokens: [{ text: 'prefix ', is_final: true }] })
  check('active controller state never exposes turn-local key', JSON.stringify(leakInterim.window._talker).includes('fake-s'), false)
  leakInterim.sockets[0].receive({ tokens: [{ text: 'token fake-s tail', is_final: false }] })
  const interimPanelText = leakInterim.panel().children[1].children.map(c => c.textContent).join('')
  check('provisional token holding dummy key never enters state or panel DOM (including transient writes)', [
    leakInterim.window._talker.state.phase,
    leakInterim.window._talker.state.finalText,
    leakInterim.window._talker.state.interimText,
    interimPanelText,
    transcriptWrites(leakInterim).some(t => t.includes('fake-s') || t.includes('token ')),
    leakInterim.sockets[0].closed,
    leakInterim.createCalls.length,
    leakInterim.window._talker.state.status,
  ], ['idle', '', '', '', false, true, 0, 'Not sent: transcript matched a saved API key.'])
  const leakForgotten = await startReadyEnv()
  leakForgotten.sockets[0].open()
  leakForgotten.sockets[0].receive({ tokens: [{ text: 'say fake', is_final: true }] })
  leakForgotten.storage.removeItem('mindpage_soniox_api_key')
  leakForgotten.clickButton('Stop and send')
  leakForgotten.sockets[0].receive({ tokens: [{ text: '-s', is_final: true }] })
  leakForgotten.sockets[0].receive({ tokens: [{ text: '<fin>', is_final: true }] })
  leakForgotten.sockets[0].receive({ tokens: [], finished: true })
  await flush()
  check('turn opening key forgotten from storage before Stop still blocks submission and display', [
    leakForgotten.window._talker.state.phase,
    leakForgotten.window._talker.state.finalText,
    leakForgotten.panel().children[1].children.map(c => c.textContent).join(''),
    transcriptWrites(leakForgotten).some(t => t.includes('fake-s') || t.includes('-s')),
    leakForgotten.createCalls.length,
    leakForgotten.window._talker.state.status,
  ], ['idle', '', '', false, 0, 'Not sent: transcript matched a saved API key.'])
  const leakReplaced = await startReadyEnv()
  leakReplaced.sockets[0].open()
  leakReplaced.sockets[0].receive({ tokens: [{ text: 'say fake', is_final: true }] })
  leakReplaced.storage.setItem('mindpage_soniox_api_key', 'rotated-s')
  leakReplaced.sockets[0].receive({ tokens: [{ text: '-s', is_final: false }] })
  check('turn opening key replaced in storage mid-turn still blocks live provisional match', [
    leakReplaced.window._talker.state.phase,
    leakReplaced.window._talker.state.interimText,
    transcriptWrites(leakReplaced).some(t => t.includes('fake-s') || t.includes('-s')),
    leakReplaced.sockets[0].closed,
    leakReplaced.createCalls.length,
  ], ['idle', '', false, true, 0])
  leakTx.window._voice_talk({ item: null, text: 'send fake-s please' })
  await flush()
  check('direct text containing stored key is never sent as a chat', [
    leakTx.createCalls.length,
    leakTx.window._talker.state.status,
  ], [0, 'Not sent: message matched a saved API key.'])
  const leakRep = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  const lrBase = `#chat/vault/0 #_agent/vault\n${userTag}[voice] check`
  leakRep.onCreate = () => {
    const it = { id: 'lr0', saved_id: 'slr0', label: '#chat/vault/0', name: '#chat/vault/0', text: lrBase }
    leakRep.setItem(it)
    return it
  }
  leakRep.load()._init()
  leakRep.window._voice_talk({ item: null, text: 'check' })
  await flush()
  const lrBody = 'found fake-s in notes'
  const lrSrc = makeInert(lrBody)
  const lrFull = `${lrBase}\n${agentTag(PUB_FOOTER)}\n${lrSrc}`
  leakRep.itemsById.get('lr0').text = lrFull
  leakRep.rawById.set('lr0', { text: lrFull, vaultScan: { candidates: [candFor(lrFull, lrSrc, lrBody)] } })
  leakRep.intervals[0].fn()
  await flush()
  check('reply containing stored key is never posted to xAI', [
    leakRep.fetchCalls.length,
    leakRep.window._talker.state.status,
  ], [0, 'Not spoken: reply matched a saved API key.'])

  // 20. Point 7: WebSocket constructor rejecting invalid subprotocol key gets fixed sentence
  const badProto = makeEnv({ storageInit: { mindpage_soniox_api_key: 'bad key space', mindpage_xai_api_key: 'fake-x' } })
  badProto.onWsConstruct = () => { throw new SyntaxError("The subprotocol 'bad key space' is invalid.") }
  badProto.load()._init()
  badProto.window._voice_talk({ item: null })
  badProto.resolveMic()
  await flush()
  await flush()
  check('invalid WebSocket subprotocol key releases mic and hides raw SyntaxError', [
    badProto.tracksStopped,
    badProto.window._talker.state.status,
    badProto.window._talker.state.status.includes('bad key space'),
  ], [1, 'The Soniox key could not be used: check it with Keys', false])

  // 21. Point 8: fixed shared view (writable owner view), shared hostnames, ambiguous/intervening new chat, missing /vault
  const fxEnv = makeEnv({ readonly: false, sharedOrigin: false, search: '?shared=owner/abc' })
  fxEnv.load()._init()
  check('writable fixed shared view offers neither hook nor launcher', [
    fxEnv.window._voice_talk,
    fxEnv.body.children.filter(c => c.className === 'talker-launcher').length,
  ], [undefined, 0])
  const shHost = makeEnv({ hostname: 'shared.mind.page', storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  const shHostCtx = shHost.load()
  shHostCtx._init()
  check('shared.mind.page host blocks hook and key reads', [shHost.window._voice_talk, shHostCtx._talker_read_keys()], [undefined, { soniox: '', xai: '' }])
  const shLocal = makeEnv({ hostname: 'shared.localhost' })
  shLocal.load()._init()
  check('shared.localhost host blocks hook', shLocal.window._voice_talk, undefined)
  const navFx = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  navFx.load()._init()
  navFx.location.search = '?shared=owner/xyz'
  navFx.window._voice_talk({ item: null })
  check('navigating into fixed shared view refuses recording before getUserMedia', [
    navFx.events.includes('getUserMedia'),
    navFx.window._talker.state.status,
  ], [false, 'Voice chat is unavailable on a read-only or shared page.'])

  const recEnv = makeEnv()
  const recCtx = recEnv.load()
  recEnv.onCreate = () => {
    recEnv.setItem({ id: 'other0', label: '#chat/vault/0', name: '#chat/vault/0', text: `#chat/vault/0 #_agent/vault\n${userTag}from another window` })
    recEnv.setItem({ id: 'mine1', label: '#chat/vault/1', name: '#chat/vault/1', text: `#chat/vault/1 #_agent/vault\n${userTag}[voice] exact turn` })
    return undefined
  }
  const picked = await recCtx._talker_create_chat('exact turn', null)
  check('new-chat recovery skips intervening unrelated item at predicted label', [picked.ok, picked.item?.id], [true, 'mine1'])
  const ambEnv = makeEnv()
  const ambCtx = ambEnv.load()
  ambEnv.onCreate = () => {
    ambEnv.setItem({ id: 'd0', label: '#chat/vault/0', name: '#chat/vault/0', text: `#chat/vault/0 #_agent/vault\n${userTag}[voice] same` })
    ambEnv.setItem({ id: 'd1', label: '#chat/vault/1', name: '#chat/vault/1', text: `#chat/vault/1 #_agent/vault\n${userTag}[voice] same` })
    return undefined
  }
  const ambRes = await ambCtx._talker_create_chat('same', null)
  check('ambiguous new-chat recovery fails mentioning chat may already exist', [ambRes.ok, ambRes.error.includes('may already exist')], [false, true])
  const noneEnv = makeEnv()
  noneEnv.onCreate = () => undefined
  const noneRes = await noneEnv.load()._talker_create_chat('ghost', null)
  check('missing new-chat recovery fails mentioning chat may already exist', [noneRes.ok, noneRes.error.includes('may already exist')], [false, true])
  const missCmd = makeEnv()
  missCmd.onCreate = () => 'unknown command /vault [voice] hi'
  const missRes = await missCmd.load()._talker_create_chat('hi', null)
  check('missing /vault command reports chat/vault install prerequisite', missRes, { ok: false, error: 'Cannot start a new chat: install chat/vault first.' })

  // 22. Review 2 point 1: involuntary microphone track end, Stop on dead track, stale addModule cleanup
  const micDrop = await startReadyEnv()
  micDrop.onCreate = text => ({ id: 'md0', saved_id: 'smd0', label: '#chat/vault/0', name: '#chat/vault/0', text })
  const dropWs = micDrop.sockets[0]
  dropWs.open()
  const savedDropOnMessage = dropWs.onmessage
  dropWs.receive({ tokens: [{ text: 'partial command', is_final: true }] })
  micDrop.lastTrack.end()
  savedDropOnMessage({ data: JSON.stringify({ tokens: [{ text: '<fin>', is_final: true }] }) })
  savedDropOnMessage({ data: JSON.stringify({ tokens: [], finished: true }) })
  await flush()
  check('involuntary track ended closes socket, releases capture, and writes no chat even if completion follows', [
    dropWs.closed,
    micDrop.tracksStopped,
    micDrop.events.includes('audioCtx.close'),
    micDrop.createCalls.length,
    micDrop.window._talker.state.phase,
    micDrop.window._talker.state.status,
  ], [true, 1, true, 0, 'idle', INCOMPLETE])
  const deadStop = await startReadyEnv()
  deadStop.onCreate = text => ({ id: 'ds0', saved_id: 'sds0', label: '#chat/vault/0', name: '#chat/vault/0', text })
  const deadWs = deadStop.sockets[0]
  deadWs.open()
  const savedDeadOnMessage = deadWs.onmessage
  deadWs.receive({ tokens: [{ text: 'cut off silently', is_final: true }] })
  deadStop.lastTrack.readyState = 'ended'
  deadStop.clickButton('Stop and send')
  savedDeadOnMessage({ data: JSON.stringify({ tokens: [{ text: '<fin>', is_final: true }] }) })
  savedDeadOnMessage({ data: JSON.stringify({ tokens: [], finished: true }) })
  await flush()
  check('Stop and send on an already-ended track fails without finalizing or writing a chat', [
    deadWs.sent.includes('{"type":"finalize"}'),
    deadWs.closed,
    deadStop.createCalls.length,
    deadStop.window._talker.state.phase,
    deadStop.window._talker.state.status,
  ], [false, true, 0, 'idle', INCOMPLETE])
  for (const outcome of ['resolve', 'reject']) {
    const staleMod = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
    let settleModule
    const BaseAC = staleMod.window.AudioContext
    staleMod.window.AudioContext = class extends BaseAC {
      constructor() {
        super()
        this.audioWorklet = {
          addModule: () => new Promise((res, rej) => {
            settleModule = outcome === 'resolve' ? res : () => rej(new Error('load failed'))
          }),
        }
      }
    }
    staleMod.window.AudioWorkletNode = class {
      constructor() {
        this.port = { onmessage: null }
      }
      connect() {}
      disconnect() {}
    }
    staleMod.load('hash-a')._init()
    staleMod.window._voice_talk({ item: null })
    staleMod.resolveMic()
    await flush()
    staleMod.thisItem.deephash = 'hash-b'
    settleModule()
    await flush()
    await flush()
    check(`deferred audioWorklet.addModule (${outcome}) on stale controller stops track and closes AudioContext`, [
      staleMod.tracksStopped,
      staleMod.events.includes('audioCtx.close'),
      staleMod.sockets.length,
    ], [1, true, 0])
  }

  // 23. Review 3: track mute/unmute, granted-muted track, Stop while muted, late mic rejection
  const micMute = await startReadyEnv()
  micMute.onCreate = text => ({ id: 'mm0', saved_id: 'smm0', label: '#chat/vault/0', name: '#chat/vault/0', text })
  const muteWs = micMute.sockets[0]
  muteWs.open()
  const savedMuteOnMessage = muteWs.onmessage
  const savedMuteProc = micMute.processor.onaudioprocess
  muteWs.receive({ tokens: [{ text: 'reserve the room', is_final: true }] })
  micMute.lastTrack.mute()
  savedMuteProc({ inputBuffer: { getChannelData: () => new Float32Array(4800) } })
  micMute.lastTrack.unmute()
  savedMuteOnMessage({ data: JSON.stringify({ tokens: [{ text: '<fin>', is_final: true }] }) })
  savedMuteOnMessage({ data: JSON.stringify({ tokens: [], finished: true }) })
  await flush()
  check('track mute followed by unmute and late completion closes socket, releases track, and writes no chat', [
    muteWs.closed,
    micMute.tracksStopped,
    micMute.events.includes('audioCtx.close'),
    micMute.createCalls.length,
    micMute.window._talker.state.phase,
    micMute.window._talker.state.status,
  ], [true, 1, true, 0, 'idle', INCOMPLETE])
  const grantedMuted = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  grantedMuted.load()._init()
  grantedMuted.window._voice_talk({ item: null })
  grantedMuted.resolveMic({ muted: true })
  await flush()
  await flush()
  check('track already muted on grant fails without becoming ready or opening a socket', [
    grantedMuted.tracksStopped,
    grantedMuted.events.includes('audioCtx.close'),
    grantedMuted.sockets.length,
    grantedMuted.window._talker.state.micReady,
    grantedMuted.window._talker.state.phase,
    grantedMuted.window._talker.state.status,
  ], [1, true, 0, false, 'idle', INCOMPLETE])
  const mutedStop = await startReadyEnv()
  const mutedWs = mutedStop.sockets[0]
  mutedWs.open()
  mutedWs.receive({ tokens: [{ text: 'quiet cut', is_final: true }] })
  mutedStop.lastTrack.muted = true
  mutedStop.clickButton('Stop and send')
  await flush()
  check('Stop and send on a muted track fails without finalizing or writing a chat', [
    mutedWs.sent.includes('{"type":"finalize"}'),
    mutedWs.closed,
    mutedStop.createCalls.length,
    mutedStop.window._talker.state.phase,
    mutedStop.window._talker.state.status,
  ], [false, true, 0, 'idle', INCOMPLETE])
  const lateDeny = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  lateDeny.load()._init()
  lateDeny.window._voice_talk({ item: null })
  lateDeny.clickButton('Stop and send')
  const statusAfterEarlyStop = lateDeny.window._talker.state.status
  lateDeny.rejectMic(new Error('NotAllowedError'))
  await flush()
  check('late microphone permission refusal after early Stop leaves Nothing heard intact', [
    statusAfterEarlyStop,
    lateDeny.window._talker.state.phase,
    lateDeny.window._talker.state.status,
    lateDeny.sockets.length,
    lateDeny.createCalls.length,
  ], ['Nothing heard.', 'idle', 'Nothing heard.', 0, 0])
  const lateGrant = makeEnv({ storageInit: { mindpage_soniox_api_key: 'fake-s', mindpage_xai_api_key: 'fake-x' } })
  lateGrant.load()._init()
  lateGrant.window._voice_talk({ item: null })
  lateGrant.clickButton('Stop and send')
  lateGrant.resolveMic()
  await flush()
  await flush()
  check('late microphone grant after early Stop stops track, opens no socket, and leaves Nothing heard', [
    lateGrant.tracksStopped,
    lateGrant.events.includes('audioCtx.close'),
    lateGrant.sockets.length,
    lateGrant.window._talker.state.status,
  ], [1, true, 0, 'Nothing heard.'])

  console.log(`\n${failures ? `${failures} FAILED` : 'all ok'}`)
  process.exit(failures ? 1 : 0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
