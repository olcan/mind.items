// screen_trial.js: trials of how the page can use a phone's whole screen (the owner's ask of
// 2026-12-17 for a new iPhone). A small panel at the top switches each trial on this device and
// shows the screen's numbers. Each change also goes to the console as ONE warning line that
// holds numbers and fixed words only, which the app keeps with the window's record. Nothing of
// an item is read or written.
// - cover: the viewport covers the whole screen (viewport-fit=cover in the viewport tag)
// - pad: the page pads itself by the screen's safe-area insets
// - fix: after a turn of the phone, when the page is left displaced (the window scrolled although it
//   cannot scroll, or reported shorter than the screen while sideways), corrections are tried one
//   after another until the page sits right, and ONE line says which was tried and what it gave
//   (scroll: the window scrolled back; meta1, meta: the viewport tag's fit changed and restored one
//   frame or two later, which worked on the owner's phone on 2026-12-17, 8 times of 8, where
//   scrolling, a scrollable document, a taller page and a hair's change of the largest scale did
//   nothing). The window is looked at 60 to 1,500 ms after a turn, and the line gives the times.
//   Only in a Home Screen app, and never while the keyboard is up.
// - tall: the page as tall as the whole screen (for a Home Screen icon whose status bar is drawn over
//   the page: the phone leaves a strip of the bar's size at the bottom otherwise)
// - nofill, search: the page's text boxes say that they want no autofill (nofill: autocomplete off and
//   a plain name) or are named as a search field (search), for the owner's report of 2026-12-17 that
//   the phone's keyboard offers credit cards in the app's boxes. Tap outside a box and into it again
//   after a switch: the keyboard decides when a box takes the focus.
// - veil, frost: a blurred glass layer over the status bar's strip (as high as the top inset; veil
//   with the toolbar's dark tint, lighter; frost with a white tint; frost wins), for a Home
//   Screen icon whose bar is drawn over the page: the phone keeps taps on that strip for itself, and
//   the layer shows that what lies under it is out of reach. The line's `tap N` is the highest
//   point (px from the window's top) that any tap reached since the start, `-` before the first
// - box: under a Home Screen icon of the `t` address, where the app rests the box below the status
//   bar: the strip above the box is the page's own padding above the box (the header is pulled up
//   over it and lets taps through, so the padding takes them and the history shows over it), and
//   the Create and Clear buttons are cut by the bar's lower edge as they move, as the screen's edge
//   cuts them elsewhere. Does nothing under another icon or in a tab. Reload after switching.
// - log: writes the numbers now (for a state the panel cannot notice, like an open voice panel)
// The choices are kept in localStorage under one key. Switching all off restores the page as it
// was, and deleting this item ends every trial at the next reload.
// The line: `screen trial: <why> <land|port> inner WxH vv WxH+top sc <scale> bh <the body's height> scr WxH safe t/r/b/l vh N dvh N
// doc N sy N sa0|1 st0|1 fs0|1 cover0|1 pad0|1 fix0|1 tall0|1 nofill0|1 search0|1 veil0|1 frost0|1 box0|1 tap N` (inner: the window; vv: the visual
// viewport and its top offset; scr: the screen; safe: the four insets; vh, dvh: 100 of each
// unit in px; doc: the document's top edge; sy: the window's scroll; sa: launched from the Home
// Screen; st, fs: the standalone and fullscreen display modes).
// The fix line: `screen trial: fix was <what was off> at N ms <step>=<what is off after it, or ok> ... by N ms now
// <land|port> inner WxH vv WxH+top safe t/r/b/l vh N dvh N sy N cover0|1 pad0|1`.
// A loading overlay that still covers the page 8 and 20 s after this item started is reported as
// `screen trial: over N s <opaque|translucent> st <the body's scroll> ht <the header's offset> hr
// <its place in the window> max <the furthest scroll> sc <scale> dpr N in N out N cw N zoom <the
// app's own zoom, or -> rows N flat <rows without height>`.
// The panel shows on a phone or a tablet only; `window._screen_trial.show()` shows it elsewhere.

const SCREEN_TRIAL_KEY = 'screen_trial'
const SCREEN_TRIAL_NAMES = ['cover', 'pad', 'fix', 'tall', 'nofill', 'search', 'veil', 'frost', 'box']
const SCREEN_TRIAL_FIXES = ['scroll', 'meta1', 'meta']
const SCREEN_TRIAL_LOOKS = [60, 200, 450, 900, 1500] // ms after a turn or a resize at which the window is looked at
const SCREEN_TRIAL_CSS = `
.screen-trial-panel { position: fixed; z-index: 2147483000; top: calc(2px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); max-width: 96vw; box-sizing: border-box; padding: 4px 6px; border-radius: 8px; background: rgba(20, 20, 20, 0.88); color: rgb(220, 220, 220); font: 11px/1.3 -apple-system, BlinkMacSystemFont, sans-serif; text-align: center; -webkit-user-select: none; user-select: none }
.screen-trial-panel[hidden] { display: none }
.screen-trial-panel button { margin: 0 2px; padding: 4px 8px; border: 0; border-radius: 6px; background: rgb(60, 60, 60); color: rgb(230, 230, 230); font: inherit; touch-action: manipulation }
.screen-trial-panel button.on { background: rgb(40, 110, 220); color: rgb(255, 255, 255) }
.screen-trial-numbers { margin-top: 3px; font-size: 10px; opacity: 0.85; white-space: normal; word-break: break-word }
`
// the page as tall as the whole screen: under a status bar drawn over the page, the phone still gives
// the page the height below that bar, which leaves a strip of the bar's size at the bottom
const SCREEN_TRIAL_TALL_CSS = `
html, body { height: 100vh !important }
`
// the status bar's strip veiled: no pointer is caught (the phone keeps the strip's taps anyway)
const SCREEN_TRIAL_VEIL_CSS = `
body::before { content: ''; position: fixed; z-index: 2147482000; top: 0; left: 0; right: 0; height: env(safe-area-inset-top, 0px); background: rgba(17, 17, 17, 0.35); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); pointer-events: none }
`
const SCREEN_TRIAL_FROST_CSS = `
body::before { content: ''; position: fixed; z-index: 2147482000; top: 0; left: 0; right: 0; height: env(safe-area-inset-top, 0px); background: rgba(255, 255, 255, 0.08); -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px); pointer-events: none }
`
// the header pulled up over the page's own padding above it by the bar's height (the app's padding
// of that height stays), with taps passing through its own area to that padding; the history hangs
// from the box's frame again. The two buttons' cut moves with them: see `cut` below
const SCREEN_TRIAL_BOX_CSS = `
html[data-translucent='active'] .header { margin-top: calc(-1 * env(safe-area-inset-top, 0px)) !important; padding-top: env(safe-area-inset-top, 0px) !important; pointer-events: none !important }
html[data-translucent='active'] .header > * { pointer-events: auto }
html[data-translucent='active'] .header .history { top: env(safe-area-inset-top, 0px) !important }
`
const SCREEN_TRIAL_PAD_CSS = `
body { box-sizing: border-box; padding-top: env(safe-area-inset-top, 0px); padding-left: env(safe-area-inset-left, 0px); padding-right: env(safe-area-inset-right, 0px) }
`

function screen_trial_load() {
  const on = { cover: false, pad: false, fix: false, tall: false, nofill: false, search: false, veil: false, frost: false, box: false }
  try {
    const saved = JSON.parse(localStorage.getItem(SCREEN_TRIAL_KEY) || '{}')
    for (const name of SCREEN_TRIAL_NAMES) on[name] = saved?.[name] === true
  } catch {}
  return on
}

function screen_trial_save(on) {
  try {
    localStorage.setItem(SCREEN_TRIAL_KEY, JSON.stringify(on))
  } catch {}
}

// px of a CSS length on this page (an environment variable or a viewport unit), by a probe element
function screen_trial_px(value) {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;visibility:hidden;pointer-events:none;height:' + value
  document.body.appendChild(probe)
  const px = Math.round(probe.getBoundingClientRect().height)
  probe.remove()
  return px
}

function screen_trial_line(on, why, tap = null) {
  const r = n => Math.round(n)
  const vv = window.visualViewport
  const mm = q => (typeof window.matchMedia == 'function' && window.matchMedia(q).matches ? 1 : 0)
  const safe = ['top', 'right', 'bottom', 'left'].map(side => screen_trial_px(`env(safe-area-inset-${side}, 0px)`))
  return (
    `screen trial: ${why} ${window.innerWidth > window.innerHeight ? 'land' : 'port'}` +
    ` inner ${r(window.innerWidth)}x${r(window.innerHeight)}` +
    ` vv ${vv ? r(vv.width) + 'x' + r(vv.height) + '+' + r(vv.offsetTop) : 'none'}` +
    ` sc ${vv ? Math.round(vv.scale * 1000) / 1000 : 'none'} bh ${r(document.body.offsetHeight)}` +
    ` scr ${r(screen.width)}x${r(screen.height)}` +
    ` safe ${safe.join('/')}` +
    ` vh ${screen_trial_px('100vh')} dvh ${screen_trial_px('100dvh')}` +
    ` doc ${r(document.documentElement.getBoundingClientRect().top)} sy ${r(window.scrollY)}` +
    ` sa${navigator.standalone === true ? 1 : 0} st${mm('(display-mode: standalone)')} fs${mm('(display-mode: fullscreen)')}` +
    ` cover${on.cover ? 1 : 0} pad${on.pad ? 1 : 0} fix${on.fix ? 1 : 0} tall${on.tall ? 1 : 0}` +
    ` nofill${on.nofill ? 1 : 0} search${on.search ? 1 : 0} veil${on.veil ? 1 : 0} frost${on.frost ? 1 : 0} box${on.box ? 1 : 0} tap ${tap == null ? '-' : Math.round(tap)}`
  )
}

// each text box's own autocomplete and name, kept to give them back when both switches are off
const SCREEN_TRIAL_BOXES = new WeakMap()

// the page's text boxes told what the two switches say; a box made later gets it before it takes the focus
function screen_trial_hint(on) {
  const want = on.nofill || on.search
  for (const box of document.querySelectorAll('textarea')) {
    let own = SCREEN_TRIAL_BOXES.get(box)
    if (!want && !own) continue
    if (!own) SCREEN_TRIAL_BOXES.set(box, (own = { autocomplete: box.getAttribute('autocomplete'), name: box.getAttribute('name') }))
    const wanted = want ? { autocomplete: on.nofill ? 'off' : own.autocomplete, name: on.search ? 'search' : 'note' } : own
    for (const [name, value] of Object.entries(wanted)) {
      if (value === null) box.removeAttribute(name)
      else if (box.getAttribute(name) != value) box.setAttribute(name, value)
    }
    if (!want) SCREEN_TRIAL_BOXES.delete(box)
  }
}

// what is off about the page's place, as fixed words and numbers ('' when nothing is): the window
// scrolled (`sy`), the visual viewport shifted (`vv`), or, in a Home Screen app held sideways, the
// window reported shorter than the screen (`short`)
function screen_trial_off() {
  const vv = window.visualViewport
  const off = []
  const sy = Math.round(window.scrollY)
  if (sy) off.push('sy' + sy)
  const top = vv ? Math.round(vv.offsetTop) : 0
  if (top) off.push('vv' + top)
  const side = typeof window.orientation != 'number' || Math.abs(window.orientation) == 90
  if (navigator.standalone === true && side && window.innerWidth > window.innerHeight) {
    const short = screen_trial_px('100vh') - Math.round(window.innerHeight)
    if (short > 1) off.push('short' + short)
  }
  return off.join(',')
}

// whether the on-screen keyboard is up (it shrinks the visual viewport, not the window)
function screen_trial_keyboard() {
  const vv = window.visualViewport
  return !!vv && window.innerHeight - vv.height > 120
}

function screen_trial_frame() {
  return new Promise(resolve => requestAnimationFrame(() => resolve()))
}

function screen_trial_wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// one correction of a displaced page; each leaves the page as it found it but for the window's scroll
async function screen_trial_step(name) {
  if (name == 'scroll') {
    window.scrollTo(0, 0)
  } else if (name == 'meta1' || name == 'meta') {
    // the viewport tag's fit changed, and restored one frame later (meta1) or two (meta): the page's
    // width changes for that moment
    const meta = document.querySelector('meta[name="viewport"]')
    if (!meta) return
    const now = meta.getAttribute('content') || ''
    const cover = /,?\s*viewport-fit=cover/
    meta.setAttribute('content', cover.test(now) ? now.replace(cover, '') : now + ',viewport-fit=cover')
    try {
      await screen_trial_frame()
      if (name == 'meta') await screen_trial_frame()
    } finally {
      meta.setAttribute('content', now)
    }
    await screen_trial_frame()
    window.scrollTo(0, 0)
  }
}

// a loading overlay that stays (the owner's report of 2026-12-17: stuck on reload in iPhone Safari
// at a zoom under 100%): what holds it, as numbers. '' when the overlay is gone
function screen_trial_overlay_line(after) {
  const over = document.querySelector('.loading')
  if (!over || !over.classList.contains('visible')) return ''
  const r = n => Math.round(n * 100) / 100
  const body = document.body
  const head = document.querySelector('.header')
  const vv = window.visualViewport
  let zoom = '-'
  try {
    zoom = String(localStorage.getItem('mindpage_zoom') || '').replace(/[^0-9.]/g, '').slice(0, 6) || '-'
  } catch {}
  const rows = document.querySelectorAll('[id^="super-container-"]')
  let flat = 0
  for (const row of rows) if (!row.offsetHeight) flat++
  return (
    `screen trial: over ${after} s ${over.classList.contains('translucent') ? 'translucent' : 'opaque'}` +
    ` st ${r(body.scrollTop)} ht ${head ? head.offsetTop : 'none'} hr ${head ? r(head.getBoundingClientRect().top) : 'none'}` +
    ` max ${r(body.scrollHeight - body.clientHeight)} sc ${vv ? r(vv.scale) : 'none'} dpr ${r(window.devicePixelRatio)}` +
    ` in ${window.innerWidth} out ${window.outerWidth} cw ${document.documentElement.clientWidth} zoom ${zoom}` +
    ` rows ${rows.length} flat ${flat}`
  )
}

function screen_trial_create() {
  const self = { on: screen_trial_load(), viewport: undefined, last: '', timer: null, looks: [], at: Date.now(), runs: 0, fixing: false, fixed: 0, tap: null }
  const style = document.createElement('style')
  document.head.appendChild(style)
  const panel = document.createElement('div')
  panel.className = 'screen-trial-panel'
  const buttons = {}
  for (const name of [...SCREEN_TRIAL_NAMES, 'log', 'hide']) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = name
    panel.appendChild(button)
    buttons[name] = button
  }
  const numbers = document.createElement('div')
  numbers.className = 'screen-trial-numbers'
  panel.appendChild(numbers)
  document.body.appendChild(panel)

  self.apply = () => {
    const meta = document.querySelector('meta[name="viewport"]')
    if (meta) {
      if (self.viewport === undefined) self.viewport = meta.getAttribute('content') || ''
      const base = self.viewport.replace(/,?\s*viewport-fit=[a-z]+/g, '')
      const want = self.on.cover ? base + ',viewport-fit=cover' : self.viewport
      if (meta.getAttribute('content') != want) meta.setAttribute('content', want)
    }
    style.textContent =
      SCREEN_TRIAL_CSS + (self.on.pad ? SCREEN_TRIAL_PAD_CSS : '') + (self.on.tall ? SCREEN_TRIAL_TALL_CSS : '') + (self.on.frost ? SCREEN_TRIAL_FROST_CSS : self.on.veil ? SCREEN_TRIAL_VEIL_CSS : '') + (self.on.box ? SCREEN_TRIAL_BOX_CSS : '')
    for (const name of SCREEN_TRIAL_NAMES) buttons[name].className = self.on[name] ? 'on' : ''
    self.hint()
    self.inset = null
    self.cut()
  }
  // the box's two buttons cut by the bar's lower edge wherever they are (box): what lies above that
  // line is clipped off them, as the screen's edge clips them where no bar lies over the page
  self.cut = () => {
    try {
      const row = document.querySelector('.header .editor .buttons')
      if (!row) return
      let cut = 0
      if (self.on.box && document.documentElement.dataset.translucent === 'active') {
        if (self.inset == null) self.inset = screen_trial_px('env(safe-area-inset-top, 0px)')
        const rect = row.getBoundingClientRect()
        cut = Math.max(0, Math.min(rect.height, self.inset - rect.top))
      }
      const want = cut > 0 ? `inset(${Math.round(cut * 10) / 10}px 0 0 0)` : ''
      if (row.__screen_trial_cut === want) return
      row.__screen_trial_cut = want
      row.style.setProperty('-webkit-clip-path', want)
      row.style.setProperty('clip-path', want)
    } catch {}
  }
  // (box) the header's own top moves with the switch: a page that rested at the header is put there again
  self.rest = () => {
    try {
      const header = document.querySelector('.header')
      if (!header || document.documentElement.dataset.translucent !== 'active') return
      if (self.inset == null) self.inset = screen_trial_px('env(safe-area-inset-top, 0px)')
      const top = header.offsetTop
      const now = document.body.scrollTop
      if (now != top && Math.abs(now - top) <= self.inset + 2) document.body.scrollTo(0, top)
      self.cut()
    } catch {}
  }
  self.hint = () => {
    try {
      screen_trial_hint(self.on)
    } catch {}
  }
  // the numbers on the panel now, and to the console when they differ from the last line written
  self.report = (why, always = false) => {
    let line = ''
    try {
      line = screen_trial_line(self.on, why, self.tap)
    } catch (e) {
      line = 'screen trial: numbers failed'
    }
    numbers.textContent = line.replace('screen trial: ', '')
    const body = line.replace(/^screen trial: \S+ /, '')
    if (always || body != self.last) console.warn(line)
    self.last = body
  }
  // a displaced page put right when `fix` is on: one run at a time, none right after a run (whose own
  // steps resize the window), and two at most per turn; otherwise, at a last look, the numbers
  self.check = async (why, last = true) => {
    if (self.fixing) return
    const was = screen_trial_off()
    const run = self.on.fix && was && navigator.standalone === true && !screen_trial_keyboard()
    if (!run || self.runs >= 2 || Date.now() - self.fixed < 800) return last ? self.report(why) : undefined
    self.fixing = true
    self.runs++
    const began = Date.now() - self.at
    const tried = []
    try {
      // a scroll cannot help a window that is only reported short
      for (const name of SCREEN_TRIAL_FIXES.filter(name => name != 'scroll' || /sy|vv/.test(was))) {
        await screen_trial_step(name)
        await screen_trial_wait(200)
        const now = screen_trial_off()
        tried.push(name + '=' + (now || 'ok'))
        if (!now) break
      }
    } catch (e) {
      tried.push('failed')
    }
    self.fixing = false
    self.fixed = Date.now()
    const now = screen_trial_line(self.on, 'fix', self.tap)
      .replace(/^screen trial: fix /, '')
      .replace(/ scr \S+/, '')
      .replace(/ sc \S+ bh \S+/, '')
      .replace(/ doc \S+/, '')
      .replace(/ sa\d st\d fs\d/, '')
      .replace(/ fix\d tall\d nofill\d search\d veil\d frost\d box\d tap \S+$/, '')
    console.warn(`screen trial: fix was ${was} at ${began} ms ${tried.join(' ')} by ${Date.now() - self.at} ms now ${now}`)
  }
  // after a turn or a resize the window is looked at several times, so that a displaced page is put
  // right early; only the last look writes the numbers
  self.watch = why => {
    if (self.fixing) return
    self.at = Date.now()
    clearTimeout(self.timer)
    for (const look of self.looks) clearTimeout(look)
    self.looks = SCREEN_TRIAL_LOOKS.map((ms, i) => setTimeout(() => self.check(why, i == SCREEN_TRIAL_LOOKS.length - 1), ms))
  }
  self.step = screen_trial_step
  self.soon = (why, ms = 600) => {
    if (self.fixing) return
    clearTimeout(self.timer)
    self.timer = setTimeout(() => self.check(why), ms)
  }
  for (const name of SCREEN_TRIAL_NAMES)
    buttons[name].addEventListener('click', () => {
      self.on[name] = !self.on[name]
      screen_trial_save(self.on)
      self.apply()
      if (name == 'box') setTimeout(self.rest, 50)
      self.runs = 0
      self.soon(name, 400)
    })
  buttons.log.addEventListener('click', () => self.report('log', true))
  buttons.hide.addEventListener('click', () => (panel.hidden = true))
  window.addEventListener('orientationchange', () => {
    self.runs = 0
    self.watch('turn')
  })
  window.addEventListener('resize', () => self.watch('size'))
  // the buttons' cut follows every scroll of the page and every change of the window
  document.addEventListener('scroll', () => self.cut(), { capture: true, passive: true })
  window.addEventListener('resize', () => ((self.inset = null), self.cut()))
  // the app brought back to the front: the owner found the page displaced also without a turn
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState != 'visible') return
    self.runs = 0
    self.watch('show')
  })
  // the highest point a tap reached: where the strip that the phone keeps for itself ends
  document.addEventListener(
    'pointerdown',
    e => {
      if (panel.contains(e.target) || (self.tap != null && e.clientY >= self.tap)) return
      self.tap = e.clientY
      self.soon('tap', 300)
    },
    { capture: true, passive: true },
  )
  // a box made after the switch (an item opened for editing) is told before it takes the focus
  for (const type of ['pointerdown', 'focusin'])
    document.addEventListener(type, () => (self.on.nofill || self.on.search) && self.hint(), { capture: true, passive: true })
  self.show = () => (panel.hidden = false)
  // a phone or a tablet only: elsewhere the panel waits for `show()`
  const coarse = typeof window.matchMedia == 'function' && window.matchMedia('(pointer: coarse)').matches
  if (navigator.standalone === undefined && !coarse) panel.hidden = true
  self.apply()
  if (self.on.box) for (const after of [300, 1500]) setTimeout(self.rest, after)
  self.watch('start')
  for (const after of [8, 20])
    setTimeout(() => {
      try {
        const line = screen_trial_overlay_line(after)
        if (line) console.warn(line)
      } catch {}
    }, after * 1000)
  return self
}

function _on_welcome() {
  if (typeof window == 'undefined' || typeof document == 'undefined' || window._screen_trial) return
  try {
    window._screen_trial = screen_trial_create()
  } catch (e) {
    console.error('screen trial: could not start: ' + (e?.message ?? e))
  }
}
