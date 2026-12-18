// screen_trial.js: trials of how the page can use a phone's whole screen (the owner's ask of
// 2026-12-17 for a new iPhone). A small panel at the top switches each trial on this device and
// shows the screen's numbers. Each change also goes to the console as ONE warning line that
// holds numbers and fixed words only, which the app keeps with the window's record. Nothing of
// an item is read or written.
// - cover: the viewport covers the whole screen (viewport-fit=cover in the viewport tag)
// - pad: the page pads itself by the screen's safe-area insets
// - nudge: after a turn of the phone the window is scrolled to its place and laid out anew
// - log: writes the numbers now (for a state the panel cannot notice, like an open voice panel)
// The choices are kept in localStorage under one key. Switching all off restores the page as it
// was, and deleting this item ends every trial at the next reload.
// The line: `screen trial: <why> <land|port> inner WxH vv WxH+top scr WxH safe t/r/b/l vh N dvh N
// doc N sy N sa0|1 st0|1 fs0|1 cover0|1 pad0|1 nudge0|1` (inner: the window; vv: the visual
// viewport and its top offset; scr: the screen; safe: the four insets; vh, dvh: 100 of each
// unit in px; doc: the document's top edge; sy: the window's scroll; sa: launched from the Home
// Screen; st, fs: the standalone and fullscreen display modes).

const SCREEN_TRIAL_KEY = 'screen_trial'
const SCREEN_TRIAL_NAMES = ['cover', 'pad', 'nudge']
const SCREEN_TRIAL_CSS = `
.screen-trial-panel { position: fixed; z-index: 2147483000; top: calc(2px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); max-width: 96vw; box-sizing: border-box; padding: 4px 6px; border-radius: 8px; background: rgba(20, 20, 20, 0.88); color: rgb(220, 220, 220); font: 11px/1.3 -apple-system, BlinkMacSystemFont, sans-serif; text-align: center; -webkit-user-select: none; user-select: none }
.screen-trial-panel[hidden] { display: none }
.screen-trial-panel button { margin: 0 2px; padding: 4px 8px; border: 0; border-radius: 6px; background: rgb(60, 60, 60); color: rgb(230, 230, 230); font: inherit; touch-action: manipulation }
.screen-trial-panel button.on { background: rgb(40, 110, 220); color: rgb(255, 255, 255) }
.screen-trial-numbers { margin-top: 3px; font-size: 10px; opacity: 0.85; white-space: normal; word-break: break-word }
`
const SCREEN_TRIAL_PAD_CSS = `
body { box-sizing: border-box; padding-top: env(safe-area-inset-top, 0px); padding-left: env(safe-area-inset-left, 0px); padding-right: env(safe-area-inset-right, 0px) }
`

function screen_trial_load() {
  const on = { cover: false, pad: false, nudge: false }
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

function screen_trial_line(on, why) {
  const r = n => Math.round(n)
  const vv = window.visualViewport
  const mm = q => (typeof window.matchMedia == 'function' && window.matchMedia(q).matches ? 1 : 0)
  const safe = ['top', 'right', 'bottom', 'left'].map(side => screen_trial_px(`env(safe-area-inset-${side}, 0px)`))
  return (
    `screen trial: ${why} ${window.innerWidth > window.innerHeight ? 'land' : 'port'}` +
    ` inner ${r(window.innerWidth)}x${r(window.innerHeight)}` +
    ` vv ${vv ? r(vv.width) + 'x' + r(vv.height) + '+' + r(vv.offsetTop) : 'none'}` +
    ` scr ${r(screen.width)}x${r(screen.height)}` +
    ` safe ${safe.join('/')}` +
    ` vh ${screen_trial_px('100vh')} dvh ${screen_trial_px('100dvh')}` +
    ` doc ${r(document.documentElement.getBoundingClientRect().top)} sy ${r(window.scrollY)}` +
    ` sa${navigator.standalone === true ? 1 : 0} st${mm('(display-mode: standalone)')} fs${mm('(display-mode: fullscreen)')}` +
    ` cover${on.cover ? 1 : 0} pad${on.pad ? 1 : 0} nudge${on.nudge ? 1 : 0}`
  )
}

function screen_trial_create() {
  const self = { on: screen_trial_load(), viewport: undefined, last: '', timer: null }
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
    style.textContent = SCREEN_TRIAL_CSS + (self.on.pad ? SCREEN_TRIAL_PAD_CSS : '')
    for (const name of SCREEN_TRIAL_NAMES) buttons[name].className = self.on[name] ? 'on' : ''
  }
  // the numbers on the panel now, and to the console when they differ from the last line written
  self.report = (why, always = false) => {
    let line = ''
    try {
      line = screen_trial_line(self.on, why)
    } catch (e) {
      line = 'screen trial: numbers failed'
    }
    numbers.textContent = line.replace('screen trial: ', '')
    const body = line.replace(/^screen trial: \S+ /, '')
    if (always || body != self.last) console.warn(line)
    self.last = body
  }
  self.soon = (why, ms = 600) => {
    clearTimeout(self.timer)
    self.timer = setTimeout(() => self.report(why), ms)
  }
  for (const name of SCREEN_TRIAL_NAMES)
    buttons[name].addEventListener('click', () => {
      self.on[name] = !self.on[name]
      screen_trial_save(self.on)
      self.apply()
      self.soon(name, 400)
    })
  buttons.log.addEventListener('click', () => self.report('log', true))
  buttons.hide.addEventListener('click', () => (panel.hidden = true))
  const turned = () => {
    if (self.on.nudge)
      setTimeout(() => {
        try {
          window.scrollTo(0, 0)
          document.documentElement.scrollTop = 0
          void document.body.offsetHeight
          window.dispatchEvent(new Event('resize'))
        } catch {}
      }, 300)
    self.soon('turn', 900)
  }
  window.addEventListener('orientationchange', turned)
  window.addEventListener('resize', () => self.soon('size'))
  self.show = () => (panel.hidden = false)
  self.apply()
  self.soon('start', 1200)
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
