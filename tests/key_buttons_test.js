#!/usr/bin/env node
// plain-node table for the #key_buttons item (key_buttons.js): the buttons, the look and the
// parts' switches in one place, the keyboard events one press sends and where, the keyboard read
// by two signals and decided from both (the window's is the sparkle's own test, held to the same
// answers as vault.md's), which row shows, the place of the keyboard's row from a visual viewport,
// the scroll that clears the caret's line and its once for each opening of the keyboard, the
// reload button as the sparkle's mirror, and the controller over a fake page.
// What the app does with a sent key is the browser lane's (mind.page tests/e2e/key_buttons.spec.ts).
// run: node external/mind.items/tests/key_buttons_test.js
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const code = fs.readFileSync(path.join(__dirname, '..', 'key_buttons.js'), 'utf8')
const item = fs.readFileSync(path.join(__dirname, '..', 'key_buttons.md'), 'utf8')
const vault = fs.readFileSync(path.join(__dirname, '..', 'vault.md'), 'utf8')

let failures = 0
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ': ' + JSON.stringify(actual) + ' != ' + JSON.stringify(expected)}`)
}

// ---- a fake page: nodes with listeners, the window's viewport and pointer, the app's task seam
const log = []
class FakeNode {
  constructor(tag) { Object.assign(this, { tag, children: [], parent: null, listeners: {}, listenerOpts: {}, dataset: {}, attrs: {}, style: {}, hidden: false, got: [] }) }
  get tagName() { return this.tag.toUpperCase() }
  appendChild(child) { child.parent = this; this.children.push(child); if (child.dataset.keyButtons) log.push('+' + child.dataset.keyButtons + (child.hidden ? ' hidden' : '')); return child }
  remove() { if (!this.parent) return; this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; log.push('-' + this.dataset.keyButtons) }
  get childElementCount() { return this.children.length }
  replaceChildren(...nodes) { for (const child of this.children) child.parent = null; this.children = []; for (const node of nodes) this.appendChild(node) }
  addEventListener(type, fn, opt) { (this.listeners[type] ??= []).push(fn); (this.listenerOpts[type] ??= []).push([fn, opt]) }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter(f => f !== fn); this.listenerOpts[type] = (this.listenerOpts[type] ?? []).filter(([f]) => f !== fn) }
  hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) }
  getAttribute(name) { return this.attrs[name] ?? null }
  setAttribute(name, value) { this.attrs[name] = value }
  removeAttribute(name) { delete this.attrs[name] }
  contains(node) { for (let n = node; n; n = n.parent) if (n === this) return true; return false }
  get classList() {
    const list = () => (this.className ?? '').split(/\s+/).filter(Boolean)
    return {
      contains: c => list().includes(c),
      add: (...cs) => { const set = new Set(list()); cs.forEach(c => set.add(c)); this.className = [...set].join(' ') },
      remove: (...cs) => { this.className = list().filter(c => !cs.includes(c)).join(' ') },
    }
  }
  closest(selector) { for (let n = this; n; n = n.parent) if (selector == '[data-key-buttons]' ? n.dataset.keyButtons : (n.className ?? '').split(' ').includes(selector.slice(1))) return n; return null }
  dispatchEvent(event) { this.got.push(event) } // a key sent here
  fire(type, more = {}) {
    const event = { type, target: this, prevented: 0, stopped: 0, preventDefault() { this.prevented++ }, stopPropagation() { this.stopped++ }, ...more }
    for (const fn of [...(this.listeners[type] ?? [])]) fn(event)
    return event
  }
}
const scrolled = []
const page = Object.assign(new FakeNode('document'), { head: new FakeNode('head'), body: new FakeNode('body'), activeElement: null, createElement: tag => new FakeNode(tag), createElementNS: (space, tag) => new FakeNode(tag) })
page.documentElement = new FakeNode('html')
page.body.scrollBy = (x, y) => scrolled.push([x, y])
const all = () => { const out = []; const walk = n => { out.push(n); n.children.forEach(walk) }; walk(page.head); walk(page.body); return out }
const parts = kind => all().filter(n => n.dataset.keyButtons == kind)
const viewport = Object.assign(new FakeNode('viewport'), { width: 390, height: 800, scale: 1, offsetLeft: 0, offsetTop: 0 })
const pointer = Object.assign(new FakeNode('media'), { matches: false })
const reloads = [] // what was asked to reload
// the app as an item's handles show it: its items (`open.items`) and the editors on the page (`open.fields`, by
// element id), which the item does NOT read for a reload (they are here for what it used to read: a fallback
// that guesses from them again reloads without a question in the last block); its dialog (`asked`: what it was
// asked; `dialog.answer`: what it resolves to, or a function that returns the promise); and its own reload
// (`_reload`, the revised app's: what a press asks for. The released app, which has none, is the last block's)
const open = { items: [], fields: {} }
const asked = []
const dialog = { answer: true }
page.getElementById = id => open.fields[id] ?? null
const win = Object.assign(new FakeNode('window'), {
  innerWidth: 390, innerHeight: 800, visualViewport: viewport, location: { origin: 'https://olcan.com', reload: () => reloads.push('page') }, matchMedia: query => (query == '(pointer: coarse)' ? pointer : { matches: false }),
  _items: () => open.items,
  _reload: () => { reloads.push('page'); return Promise.resolve(true) },
  _modal: text => { asked.push(text); return typeof dialog.answer == 'function' ? dialog.answer() : Promise.resolve(dialog.answer) },
})
// the listeners held: the view's size and place, the pointer, the focus that comes and the focus that leaves
const listening = () => [viewport.listeners.resize, viewport.listeners.scroll, pointer.listeners.change, page.listeners.focusin, page.listeners.focusout].map(list => (list ?? []).length)
class FakeKey { constructor(type, init) { Object.assign(this, { type, ...init }) } }
// two editors of the app, by the names the app gives their textareas (Editor.svelte), each in its .editor box:
// an item's while it is being edited (`textarea-<item id>`) and the MindBox's (`textarea-mindbox`); a textarea
// that is no editor; and a textarea of an item's own markup, in a box of class editor as the app's own are
const boxed = (tag, id) => Object.assign(new FakeNode(tag), { id, parent: Object.assign(new FakeNode('div'), { className: 'editor' }) })
const [editor, box, widget] = [boxed('textarea', 'textarea-item-1'), boxed('textarea', 'textarea-mindbox'), boxed('textarea', 'widget-notes')]
const other = new FakeNode('textarea')
// what the app's _item answers: #key_buttons by its label; an item being edited by its id, and by a label of
// its own; an item that is not being edited
const edited = { id: 'item-1', editing: true }
const items = { '#key_buttons': { id: 'keys-id' }, 'item-1': edited, '#edited': edited, 'item-2': { id: 'item-2', editing: false } }
const tasks = {}
const caret = { line: { top: 100, bottom: 120 } } // the caret's line, as the page would measure it
const low = { top: 700, bottom: 720 }
const clock = { now: 1000000 }
// one evaluation of the item's code, as a hook's: `_this` with the deephash of the text then
// (the app evaluates the item's code afresh at every hook and keeps the tasks per item);
// `source` is the item's code, or the code with a part's switch turned in its table
const evaluation = (deephash, id = 'keys-id', own = tasks, source = code) => {
  const _this = {
    id, deephash,
    dispatch_task(name, fn, delay, repeat) {
      own[name]?._on_cancel?.() // the app: a same-named dispatch cancels the earlier task
      log.push(`task ${name}`)
      return (own[name] = { fn, delay, repeat })
    },
  }
  const context = vm.createContext({ _this, _item: label => items[label] ?? null, document: page, window: win, KeyboardEvent: FakeKey, URL, Date: { now: () => clock.now } })
  vm.runInContext(source, context)
  context.key_buttons_caret_line = () => caret.line // the measuring is the browser lane's
  return Object.assign((src, args) => { context.__args = args; return vm.runInContext(src, context) }, { item: _this })
}
const turned = (part, on) => {
  if (!code.includes(`  ${part}: ${!on},`)) throw new Error(`no switch ${part} to turn`)
  return code.replace(`  ${part}: ${!on},`, `  ${part}: ${on},`)
}
// the focus as the page moves it: to an element at once, away from one with the item's look a moment later
const focus = element => { page.activeElement = element; page.fire('focusin') }
const blur = (own = tasks) => { page.activeElement = null; page.fire('focusout'); own.key_buttons_focus.fn() }
const calm = () => { Object.assign(win, { innerHeight: 800 }); Object.assign(viewport, { height: 800, offsetTop: 0 }); page.activeElement = null; caret.line = { top: 100, bottom: 120 }; scrolled.length = editor.got.length = page.body.got.length = 0 }
const v1 = evaluation(1)

// ---- the tables --------------------------------------------------------------------------------
const buttons = v1('KEY_BUTTONS')
const above = v1('KEY_BUTTONS_KEYBOARD_ROW')
const look = v1('KEY_BUTTONS_LOOK')
const keys_of = table => table.map(b => [b.ctrl && 'Ctrl', b.alt && 'Alt', b.shift && 'Shift', b.key].filter(Boolean).join('+'))
check('buttons: seven, in the row\'s order: the two scrolls, the create, the four arrows', buttons.map(b => b.name), ['top', 'back', 'create', 'left', 'up', 'down', 'right'])
check('buttons: each sends its key: the arrows bare, Shift+Enter, Ctrl+Alt+Up and Ctrl+Alt+Down',
  keys_of(buttons), ['Ctrl+Alt+ArrowUp', 'Ctrl+Alt+ArrowDown', 'Shift+Enter', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'])
check('buttons: the row above the keyboard is eight: the five syntax characters (/, _, #, `, %) in priority order, and the three released keys (outdent, indent, done)',
  [above.map(b => b.name), keys_of(above), above.map(b => b.insert ?? null), above.map(b => !!b.lead)],
  [['slash', 'underscore', 'hash', 'backtick', 'percent', 'outdent', 'indent', 'done'],
    ['/', 'Shift+_', 'Shift+#', '`', 'Shift+%', 'Shift+Tab', 'Tab', 'Shift+Enter'],
    ['/', '_', '#', '`', '%', null, null, null],
    [false, false, false, false, false, true, false, false]])
check('buttons: every button says what it does and draws either an SVG icon path or a single text character (never both)',
  [...buttons, ...above].every(b =>
    b.insert
      ? !b.icon && typeof b.insert == 'string' && b.insert.length == 1 && b.title.endsWith(`(${b.insert})`)
      : /^M[\d\s.,MmLlHhVvAa-]+$/.test(b.icon) && /^\S.* \((Ctrl\+Alt\+)?(Shift\+)?\w+\)$/.test(b.title)
  ), true)
check('source: no unescaped macro opener anywhere in key_buttons.js', /(?<!\\)<</.test(code), false)
const strip = v1('KEY_BUTTONS_STRIP')
const strip_specs = v1('KEY_BUTTONS_STRIP_SPECS')
check('buttons: desktop strip has seven buttons in three groups (top and back, the four arrows, create), group leads on each group\'s first, and back tooltip Scroll back down (Ctrl+Alt+Down)',
  [strip, strip_specs.map(b => [b.name, b.lead]), keys_of(strip_specs), buttons.find(b => b.name == 'back').title],
  [[['top', 'back'], ['left', 'up', 'down', 'right'], ['create']],
    [['top', true], ['back', false], ['left', true], ['up', false], ['down', false], ['right', false], ['create', true]],
    ['Ctrl+Alt+ArrowUp', 'Ctrl+Alt+ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'Shift+Enter'],
    'Scroll back down (Ctrl+Alt+Down)'])
check('parts: the three later parts each have a switch of their own: the row above the keyboard and the reload button on, the caret\'s scroll off',
  [v1('KEY_BUTTONS_PARTS'), v1('KEY_BUTTONS_CARET')], [{ keyboard_row: true, caret_clear: false, reload_button: true }, { margin: 8, settle: 150 }])
// the sparkle's place and look, read from vault.md: the row is laid out against them
const sparkle = vault.match(/\n\.vault-sparkle \{[^}]*right: (\d+)px; bottom: (\d+)px; z-index: (\d+);[^}]*width: (\d+)px; height: (\d+)px;[^}]*background: (#\w+); box-shadow: ([^;]+); color: (#\w+)/)
const layer = vault.match(/\n\.vault-sparkle-backdrop \{[^}]*z-index: (\d+)/)
const [right, bottom, , width, height] = sparkle.slice(1, 6).map(Number)
const row = buttons.length * look.size + (buttons.length - 1) * look.gap
check('look: the row ends left of the sparkle, is centred on it, and fits a 320 px window',
  [look.right >= right + width, look.bottom + look.size / 2 == bottom + height / 2, look.right + row <= 320], [true, true, true])
check('look: the sparkle\'s circle and shadow, white where the sparkle is blue, under the sparkle\'s menu layer',
  [look.background, v1('key_buttons_css(KEY_BUTTONS_LOOK)').includes(`box-shadow: ${sparkle[7]};`), look.color, sparkle[8], look.layer < Number(layer[1])],
  [sparkle[6], true, '#fff', '#6af', true])
const css = v1('key_buttons_css({ ...KEY_BUTTONS_LOOK, size: 40, gap: 9, right: 50, bottom: 3, icon: 20, color: "#eee" })')
check('look: the stylesheet is the table\'s numbers: a changed size, gap, place, icon or colour is the rule\'s; the keyboard\'s row takes its place from the code',
  ['right: 50px; bottom: 3px;', 'gap: 9px;', 'width: 40px; height: 40px;', 'color: #eee;', 'width: 20px; height: 20px;', '.key-buttons.keyboard { right: auto; bottom: auto }'].map(rule => css.includes(rule)), [true, true, true, true, true, true])
const default_lines = v1('key_buttons_css(KEY_BUTTONS_LOOK)').split('\n')
const custom_kb_lines = v1('key_buttons_css({ ...KEY_BUTTONS_LOOK, size: 40, keyboard: { background: "rgba(255, 255, 255, 0.3)", pressed: "rgba(255, 255, 255, 0.4)", color: "#111", filter: "blur(6px)", shadow: "0 1px 2px black" } })').split('\n')
check('look: keyboard row is one translucent glass capsule with webkit and standard backdrop-filter, borderless white-sign buttons and faint pressed shade, while the main row keeps its dark rules untouched',
  [
    look.keyboard,
    default_lines.includes('.key-buttons.keyboard { border-radius: 16px; background: rgba(255, 255, 255, 0.25); -webkit-backdrop-filter: blur(4px) saturate(1.5); backdrop-filter: blur(4px) saturate(1.5); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35), inset 0 0 0 1px rgba(255, 255, 255, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 -1px 0 rgba(255, 255, 255, 0.05) }'),
    default_lines.includes('.key-buttons.keyboard > button { position: relative; isolation: isolate; box-sizing: content-box; border-radius: 0; padding: 0 3px; background: none; color: #fff; box-shadow: none; touch-action: none }'),
    default_lines.includes(".key-buttons.keyboard > button:active::before { content: ''; position: absolute; z-index: -1; top: 0; left: 3px; width: 32px; height: 32px; border-radius: 50%; background: rgba(255, 255, 255, 0.22); pointer-events: none }"),
    default_lines.includes('.key-buttons { position: fixed; right: 46px; bottom: 6px; z-index: 88; display: flex; gap: 6px; margin: 0; padding: 0; pointer-events: none }'),
    default_lines.includes('.key-buttons > button { pointer-events: auto; flex: none; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: #222; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); color: #fff; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent }'),
    default_lines.includes('.key-buttons > button:active { background: #555 }'),
    custom_kb_lines.includes('.key-buttons.keyboard { border-radius: 20px; background: rgba(255, 255, 255, 0.3); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); box-shadow: 0 1px 2px black }'),
    custom_kb_lines.includes('.key-buttons.keyboard > button { position: relative; isolation: isolate; box-sizing: content-box; border-radius: 0; padding: 0 3px; background: none; color: #111; box-shadow: none; touch-action: none }'),
    custom_kb_lines.includes(".key-buttons.keyboard > button:active::before { content: ''; position: absolute; z-index: -1; top: 0; left: 3px; width: 40px; height: 40px; border-radius: 50%; background: rgba(255, 255, 255, 0.4); pointer-events: none }"),
  ],
  [
    {
      background: 'rgba(255, 255, 255, 0.25)',
      pressed: 'rgba(255, 255, 255, 0.22)',
      color: '#fff',
      filter: 'blur(4px) saturate(1.5)',
      shadow: '0 2px 8px rgba(0, 0, 0, 0.35), inset 0 0 0 1px rgba(255, 255, 255, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 -1px 0 rgba(255, 255, 255, 0.05)',
    },
    true, true, true, true, true, true, true, true, true,
  ])

// ---- the reload button: the sparkle's mirror, by the sparkle's own rules in vault.md --------------
const reload = v1('KEY_BUTTONS_RELOAD')
const [idle, hover, ring, drawing] = [/\n\.vault-sparkle\.idle \{ color: rgba\(\d+, \d+, \d+, ([\d.]+)\) \}/, /\.vault-sparkle\.idle:hover \{ color: rgba\(\d+, \d+, \d+, ([\d.]+)\) \}/, /\n\.vault-sparkle:focus-visible \{ outline: (\d+px solid) /, /\n\.vault-sparkle > svg \{ display: block; width: (\d+)px; height: (\d+)px \}/].map(rule => vault.match(rule))
const sheet = v1('key_buttons_css(KEY_BUTTONS_LOOK)')
check('reload: one button, its icon drawn as the others are, that says what it does', [reload.name, reload.title, /^M[\d\s.,MmLlHhVvAa-]+$/.test(reload.icon)], ['reload', 'Reload the page', true])
check('reload: the sparkle\'s mirror: as far from the left as the sparkle is from the right, at its height over the bottom, of its size, its drawing of the sparkle\'s size',
  [look.reload.left, look.reload.bottom, look.reload.size, look.reload.size, look.reload.icon, look.reload.icon], [right, bottom, width, height, Number(drawing[1]), Number(drawing[2])])
const touch_reload = v1('key_buttons_reload_touch(KEY_BUTTONS_LOOK)')
check('reload: its circle, shadow, full touch colour, hover look and focus ring are the sparkle\'s mirror on a phone; its layer is the rows\', under the sparkle\'s menu layer',
  [`.key-buttons-reload { position: fixed; left: ${touch_reload.left}px; bottom: ${touch_reload.bottom}px; z-index: ${look.layer};`,
    `width: ${touch_reload.size}px; height: ${touch_reload.size}px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: ${sparkle[6]}; box-shadow: ${sparkle[7]}; color: ${look.color};`,
    `@media (hover: hover) { .key-buttons-reload:hover { color: rgba(255, 255, 255, ${hover[1]}) } }`,
    `.key-buttons-reload:focus { outline: none }\n.key-buttons-reload:focus-visible { outline: ${ring[1]} #fff }`,
    `.key-buttons-reload > svg { display: block; width: ${drawing[1]}px; height: ${drawing[2]}px;`,
    '.key-buttons-reload[hidden] { display: none }'].map(rule => sheet.includes(rule)).concat(look.layer < Number(layer[1])),
  [true, true, true, true, true, true, true])
const reload_shown = (wide, up, shown_row, switches, coarse = true) =>
  v1('key_buttons_reload_shown(__args.win, __args.keyboard, __args.row, KEY_BUTTONS_LOOK, __args.parts ?? KEY_BUTTONS_PARTS)', {
    win: { innerWidth: wide, matchMedia: q => ({ matches: q == '(pointer: coarse)' && coarse }) },
    keyboard: { up },
    row: shown_row,
    parts: switches,
  })
check('reload: it shows on a touch device alone (never on a device with a keyboard); not while a keyboard is on the screen; not where the main row, while it shows, comes within a gap of it (a window under 354 px, the button being as large as a button of the row on a phone); and never with its part off',
  [reload_shown(1280, false, null, undefined, false), reload_shown(390, false, null, undefined, false), reload_shown(390, false, 'main'), reload_shown(390, true, 'keyboard'), reload_shown(390, true, null), reload_shown(354, false, 'main'), reload_shown(353, false, 'main'), reload_shown(320, false, 'main'), reload_shown(320, false, null), reload_shown(390, false, 'main', { reload_button: false })],
  [false, false, true, false, false, true, false, false, true, false])
// touch size of both corner buttons: the row's 32 px, centred on the desktop 24 px button's point,
// matched against vault.md's @media (pointer: coarse) rule for .vault-sparkle and its menu
const touch_sparkle = vault.match(/@media \(pointer: coarse\) \{ \.vault-sparkle \{ right: (\d+)px; bottom: (\d+)px; width: (\d+)px; height: (\d+)px \} \.vault-sparkle-menu \{ bottom: (\d+)px \} \}/)
const custom_touch = v1('key_buttons_reload_touch({ size: 40, reload: { size: 24, left: 14, bottom: 10 } })')
check('reload touch size: 32 px centred on the desktop point (26, 22), mirrored by vault.md coarse-pointer sparkle (32 px at 10/6, menu bottom 46), and scales with look',
  [
    touch_reload,
    [touch_reload.left + touch_reload.size / 2, touch_reload.bottom + touch_reload.size / 2],
    [look.reload.left + look.reload.size / 2, look.reload.bottom + look.reload.size / 2],
    touch_sparkle?.slice(1, 6).map(Number) ?? null,
    custom_touch,
  ],
  [{ size: 32, left: 10, bottom: 6 }, [26, 22], [26, 22], [10, 6, 32, 32, 46], { size: 40, left: 6, bottom: 2 }])
const geom = v1('key_buttons_backdrop_geom(KEY_BUTTONS_LOOK)')
const frame = v1('key_buttons_backdrop_frame(KEY_BUTTONS_LOOK)')
check("nav look: in a window narrower than the piece plus a pill's smallest room (324 px) the group gaps shrink to the button gap, so the strip's first button stays inside at 280 and 260 px (it began left of the window with the wide gaps)",
  [sheet.includes(`@media (max-width: ${geom.w_piece + look.reload.size + 1}px) { .key-buttons-nav { right: ${right + width + look.gap}px } .key-buttons-nav > button[data-lead]:not(:first-child) { margin-left: 0 } }`),
    geom.w_piece,
    [280, 260].map(vw => vw - (right + width + look.group) - (7 * width + 4 * look.gap + 2 * look.group)),
    [280, 260].map(vw => vw - (right + width + look.gap) - (7 * width + 6 * look.gap))],
  [true, 298, [-4, -24], [32, 12]])
check('nav look: valid arrows are green (#9f9) and invalid arrows dim to look.dim; desktop strip sits a group gap left of the sparkle with no desktop reload rule; raised frosted-glass backdrop (4 px blur, 1 px free-edge border, soft outer shadow) draws one right piece on wide desktop (bg-right never shown) and merges to a strip on narrow desktop and mobile',
  [look.group,
    look.valid,
    look.dim,
    look.backdrop,
    sheet.includes('.key-buttons > button.valid { color: #9f9 }'),
    sheet.includes(`.key-buttons > button.dim > svg { opacity: ${look.dim} }`),
    !sheet.includes('.key-buttons-reload.desktop'),
    !sheet.includes('.key-buttons-reload:not(.desktop)'),
    sheet.includes(`.key-buttons-guests > button:active, .key-buttons-guests > button.busy { background: ${look.pressed} }`),
    sheet.includes(`.key-buttons-nav { position: fixed; right: ${right + width + look.group}px; bottom: ${bottom}px; z-index: ${look.layer}; display: flex; gap: ${look.gap}px;`),
    sheet.includes(`.key-buttons-nav > button[data-lead]:not(:first-child) { margin-left: ${look.group - look.gap}px }`),
    !sheet.includes('.key-buttons-nav.vertical'),
    sheet.includes(`.key-buttons-nav > button { pointer-events: auto; flex: none; display: flex; align-items: center; justify-content: center; width: ${width}px; height: ${height}px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: ${sparkle[6]}; box-shadow: ${sparkle[7]}; color: #fff;`),
    sheet.includes('.key-buttons-nav > button.valid { color: #9f9 }'),
    sheet.includes(`.key-buttons-nav > button.dim > svg { opacity: ${look.dim} }`),
    sheet.includes(`.key-buttons-nav > button > svg { display: block; width: ${drawing[1]}px; height: ${drawing[2]}px;`),
    sheet.includes(`.key-buttons-bg { position: fixed; left: 0; right: 0; bottom: 0; height: 0; z-index: ${look.layer - 1}; pointer-events: none }`),
    sheet.includes(`.key-buttons-bg > .key-buttons-bg-pane { position: absolute; left: 0; right: 0; bottom: 0; height: ${look.size + 2 * look.bottom}px; box-sizing: border-box; background: ${look.backdrop.fill}; -webkit-backdrop-filter: blur(${look.backdrop.blur}); backdrop-filter: blur(${look.backdrop.blur}); border-top: 1px solid ${look.backdrop.border}; box-shadow: 0 0 ${look.backdrop.shadow_blur}px ${look.backdrop.shadow}; pointer-events: none }`),
    sheet.includes(`.key-buttons-bg.desktop > .key-buttons-bg-pane { height: ${geom.h_tot}px; border-top: 0; box-shadow: none; -webkit-clip-path: path('${geom.clip_strip}'); clip-path: path('${geom.clip_strip}') }`),
    sheet.includes(`.key-buttons-bg.desktop.split > .key-buttons-bg-pane { left: auto; right: 0; width: ${geom.w_piece}px; -webkit-clip-path: path('${geom.clip_split}'); clip-path: path('${geom.clip_split}') }`),
    sheet.includes(`.key-buttons-bg-svg { display: none; position: absolute; left: 0; bottom: 0; height: ${geom.h_tot + geom.pad}px; pointer-events: none }`),
    sheet.includes(`.key-buttons-bg.desktop.split .key-buttons-bg-svg.split { display: block; left: auto; right: 0; width: ${geom.w_piece + geom.pad}px }`),
    sheet.includes(`.key-buttons-bg > .key-buttons-bg-right { display: none;`),
    !sheet.includes('body:has(> .vault-sparkle:not([hidden])) .key-buttons-bg.desktop.split > .key-buttons-bg-right'),
    frame.includes(`<feGaussianBlur stdDeviation="${look.backdrop.shadow_blur / 2}"/>`),
    frame.includes(`stroke="${look.backdrop.border}" stroke-width="1"`),
    frame.includes('class="key-buttons-bg-svg split"') && frame.includes('class="key-buttons-bg-svg strip"'),
    look.layer - 1 < look.layer && look.layer < Number(layer[1])],
  [18, '#9f9', 0.25, { fill: 'rgba(17, 17, 17, 0.65)', blur: '4px', border: 'rgba(255, 255, 255, 0.09)', shadow: 'rgba(0, 0, 0, 1)', shadow_blur: 12, merge: 480 }, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true])
const reload_rules = s => s.split('\n').filter(line => line.includes('.key-buttons-reload'))
const custom_reload_sheet = v1('key_buttons_css({ ...KEY_BUTTONS_LOOK, color: "#eee", pressed: "#666" })')
check('reload touch look: reload stylesheet rules are phone-only (32 px at 10/6, full colour at rest, pressed background, no desktop rules) and scale with custom colour and pressed',
  [
    reload_rules(sheet),
    reload_rules(custom_reload_sheet).filter(line => line.startsWith('.key-buttons-reload {') || line.startsWith('.key-buttons-reload:active')),
  ],
  [
    [
      '.key-buttons-away :is(.key-buttons, .key-buttons-reload, .key-buttons-reset, .key-buttons-nav, .key-buttons-guests, .key-buttons-pill, .key-buttons-bg, .vault-sparkle) { display: none }',
      '.key-buttons-reload { position: fixed; left: 10px; bottom: 6px; z-index: 88; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: #222; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); color: #fff; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent }',
      '.key-buttons-reload[hidden] { display: none }',
      '.key-buttons-reload:focus { outline: none }',
      '.key-buttons-reload:focus-visible { outline: 1px solid #fff }',
      '@media (hover: hover) { .key-buttons-reload:hover { color: rgba(255, 255, 255, 0.9) } }',
      '.key-buttons-reload:active { background: #555; color: #fff }',
      '.key-buttons-reload > svg { display: block; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; pointer-events: none }',
    ],
    [
      '.key-buttons-reload { position: fixed; left: 10px; bottom: 6px; z-index: 88; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: #222; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); color: #eee; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent }',
      '.key-buttons-reload:active { background: #666; color: #eee }',
    ],
  ])
check('backdrop geom & frame: one right piece (w_piece 298, h_col 0, h_tot 44, top-left radius 12) and its split and strip clip, shadow-caster and border SVG paths',
  [geom.w_col, geom.h_col, geom.h_row, geom.h_tot, geom.w_piece, geom.r, geom.pad, geom.narrow,
    geom.clip_split, geom.clip_strip, geom.shape_split, geom.border_split, geom.shape_strip, geom.border_strip,
    frame.includes(`<path d="${geom.shape_split}" fill="#000"/>`),
    frame.includes(`<path d="${geom.shape_split}" fill="${look.backdrop.shadow}"`),
    frame.includes(`<path d="${geom.border_split}" fill="none" stroke="${look.backdrop.border}" stroke-width="1"`),
    frame.includes(`<path d="${geom.shape_strip}" fill="${look.backdrop.shadow}"`),
    frame.includes(`<path d="${geom.border_strip}" fill="none" stroke="${look.backdrop.border}" stroke-width="1"`)],
  [52, 0, 44, 44, 298, 12, 36, 480,
    'M 12 0 H 298 V 44 H 0 V 12 A 12 12 0 0 1 12 0 Z',
    'M 0 0 H 480 V 44 H 0 Z',
    'M 48 36 H 370 V 116 H 36 V 48 A 12 12 0 0 1 48 36 Z',
    'M 36.5 80 V 48 A 11.5 11.5 0 0 1 48 36.5 H 334',
    'M -36 36 H 516 V 116 H -36 Z',
    'M 0 36.5 H 480',
    true, true, true, true, true])

// ---- the keyboard's row: its place from a visual viewport -------------------------------------
const place = view => v1('key_buttons_place(__args, 3, KEY_BUTTONS_LOOK)', view)
check('place: above the bottom of what the keyboard leaves in view and in from its right edge: three buttons are 108 px wide',
  [place({ offsetLeft: 0, offsetTop: 0, width: 390, height: 508 }), 3 * look.size + 2 * look.gap, look.edge, look.above], [{ left: 262, top: 476 }, 108, 20, 0])
check('place: a view panned down or across the window takes the row with it, and a view that names no offset is at the window\'s corner',
  [place({ offsetLeft: 20, offsetTop: 336, width: 390, height: 508 }), place({ width: 390, height: 508 }), place({ offsetLeft: 0.4, offsetTop: 0.4, width: 390.3, height: 508.2 })],
  [{ left: 282, top: 812 }, { left: 262, top: 476 }, { left: 263, top: 477 }])

// ---- one press's events ------------------------------------------------------------------------
const spec = name => [...buttons, ...above].find(b => b.name == name)
const events = name => v1('key_buttons_events(__args)', spec(name))
const held = init => ['ctrlKey', 'altKey', 'shiftKey', 'metaKey'].filter(flag => init[flag]).map(flag => flag.slice(0, -3)).join('+')
const told = sent => sent.map(({ type, init }) => `${type} ${init.code}${held(init) ? ' [' + held(init) + ']' : ''}`)
const got = node => told(node.got.map(e => ({ type: e.type, init: e })))
check('press: an arrow is its keydown and its keyup, no modifier held, and so is a Tab', [told(events('down')), told(events('indent'))], [['keydown ArrowDown', 'keyup ArrowDown'], ['keydown Tab', 'keyup Tab']])
check('press: Shift+Enter is a keyboard\'s sequence: Shift down, Enter down and up under it, Shift up naming no modifier; Shift+Tab likewise',
  [told(events('create')), told(events('done')), told(events('outdent'))],
  [['keydown ShiftLeft [shift]', 'keydown Enter [shift]', 'keyup Enter [shift]', 'keyup ShiftLeft'], ['keydown ShiftLeft [shift]', 'keydown Enter [shift]', 'keyup Enter [shift]', 'keyup ShiftLeft'], ['keydown ShiftLeft [shift]', 'keydown Tab [shift]', 'keyup Tab [shift]', 'keyup ShiftLeft']])
check('press: Ctrl+Alt+Up holds both through the arrow and releases them in reverse',
  told(events('top')), ['keydown ControlLeft [ctrl]', 'keydown AltLeft [ctrl+alt]', 'keydown ArrowUp [ctrl+alt]', 'keyup ArrowUp [ctrl+alt]', 'keyup AltLeft [ctrl]', 'keyup ControlLeft'])
check('press: a key\'s name is its code (the app reads the code, and a name as key keeps it from reading a typed character), a modifier\'s is its own',
  events('top').map(({ init }) => init.key), ['Control', 'Alt', 'ArrowUp', 'ArrowUp', 'Alt', 'Control'])
check('press: every event bubbles to the window and can be prevented', [...buttons, ...above].flatMap(b => v1('key_buttons_events(__args)', b)).every(({ init }) => init.bubbles && init.cancelable), true)

// ---- where a press goes ------------------------------------------------------------------------
const target = active => { page.activeElement = active; const to = v1('key_buttons_target(document)'); page.activeElement = null; return to === page.body ? 'body' : to.tag }
const own_button = Object.assign(new FakeNode('button'), { parent: Object.assign(new FakeNode('div'), { className: 'key-buttons keyboard', dataset: { keyButtons: 'keyboard' } }) })
const own_reload = Object.assign(new FakeNode('button'), { className: 'key-buttons-reload', dataset: { keyButtons: 'reload' } })
check('press: it goes where a key would: to the element that has the focus, else to the body (nothing focused, the body, the root, a button of a row, the reload button)',
  [target(editor), target(null), target(page.body), target(page.documentElement), target(own_button), target(own_reload)], ['textarea', 'body', 'body', 'body', 'body', 'body'])
page.activeElement = editor
const sent = v1('key_buttons_press(__args, document)', spec('create'))
page.activeElement = null
check('press: the events are real keyboard events, dispatched in order on the one target the press began on',
  [editor.got.every(e => e instanceof FakeKey), got(editor), page.body.got.length], [true, told(sent), 0])
editor.got.length = 0

// ---- the keyboard: two signals and the decision ------------------------------------------------
// the window's signal is the sparkle's own test, extracted from vault.md, over the same viewports: one answer
const theirs = vm.createContext({})
vm.runInContext(vault.match(/\nconst VAULT_KEYBOARD_PX = [^\n]*\n/)[0] + vault.match(/\nconst vault_keyboard_open = win => \{[\s\S]*?\n\}\n/)[0], theirs)
const views = [null, { height: 800, scale: 1 }, { height: 650, scale: 1 }, { height: 649, scale: 1 }, { height: 400, scale: 1 }, { height: 400, scale: 2 }, { height: 400, scale: 1.01 }]
const answers = (context, name) => views.map(view => { context.__win = { innerHeight: 800, visualViewport: view }; return vm.runInContext(`${name}(__win)`, context) })
const ours = vm.createContext({ _this: { deephash: 0 } })
vm.runInContext(code, ours)
check('keyboard: the window\'s signal is the sparkle\'s own test: a visual viewport over 150 px shorter than the window, a pinch zoom is not',
  [answers(ours, 'key_buttons_keyboard_open'), answers(theirs, 'vault_keyboard_open')], [[false, false, false, true, true, false, true], [false, false, false, true, true, false, true]])
const a_window = (inner, height, more = {}) => ({ innerHeight: inner, visualViewport: { width: 390, height, scale: 1, ...more } })
const reads = (w, active, tallest = {}) => v1('key_buttons_keyboard(__args.w, __args.doc, __args.tallest)', { w, doc: { activeElement: active }, tallest })
const flags = read => [read.up, read.by_window, read.by_view, read.focus]
const seen = {} // the tallest view seen at each width, as a controller keeps it
check('keyboard: with an editor focused and the view at its tallest, none; the view 336 px shorter than the window and than the tallest seen, up by both signals',
  [flags(reads(a_window(844, 844), editor, seen)), flags(reads(a_window(844, 508), editor, seen)), seen], [[false, false, false, true], [true, true, true, true], { 390: 844 }])
check('keyboard: where the window\'s own height follows the keyboard the window reads nothing, and the view against the tallest seen decides: up',
  reads(a_window(508, 508), editor, seen), { up: true, focus: true, editor: true, by_window: false, by_view: true, window: 508, view: 508, width: 390, tallest: 844, scale: 1 })
check('keyboard: a body-focus read at a short follows height between two editors preserves tallest so the second editor stays up', (() => {
  const sw = {}
  reads(a_window(951, 951, { width: 669 }), page.body, sw)
  reads(a_window(646, 556, { width: 669 }), page.body, sw)
  const onSecond = reads(a_window(646, 556, { width: 669 }), editor, sw)
  return [onSecond.up, onSecond.by_view, onSecond.tallest, sw[669]]
})(), [true, true, 951, 951])
check('keyboard: where no taller view has been seen at this width (a page drawn with the keyboard up) the view reads nothing, and the window decides: up',
  flags(reads(a_window(844, 508), editor, {})), [true, true, false, true])
check('keyboard: with no element focused that takes text there is no keyboard, whatever the heights say: nothing focused, the body, a button, a checkbox',
  [null, page.body, new FakeNode('button'), Object.assign(new FakeNode('input'), { type: 'checkbox' })].map(active => flags(reads(a_window(844, 508), active, seen))),
  [[false, true, true, false], [false, true, true, false], [false, true, true, false], [false, true, true, false]])
const iframeInput = Object.assign(new FakeNode('iframe'), { contentDocument: { activeElement: Object.assign(new FakeNode('input'), { type: 'text' }) } })
const iframeChart = Object.assign(new FakeNode('iframe'), { contentDocument: { activeElement: page.body } })
const iframeCross = Object.defineProperty(new FakeNode('iframe'), 'contentDocument', { get() { throw new Error('SecurityError') } })
check('keyboard: an element takes text when it is a textarea, a text input, an editable element, or a same-origin frame with one focused; a chart frame or cross-origin frame does not',
  [editor, other, Object.assign(new FakeNode('input'), { type: 'text' }), new FakeNode('input'), Object.assign(new FakeNode('input'), { type: 'search' }), Object.assign(new FakeNode('div'), { isContentEditable: true }), iframeInput, iframeChart, new FakeNode('iframe'), iframeCross, new FakeNode('div'), Object.assign(new FakeNode('input'), { type: 'RANGE' })].map(element => v1('key_buttons_editable(__args)', element)),
  [true, true, true, true, true, true, true, false, false, false, false, false])
check('keyboard: a stale viewport with a tapped chart or cross-origin frame keeps no keyboard',
  [iframeChart, iframeCross, iframeInput].map(active => reads(a_window(844, 508), active, seen).up),
  [false, false, true])
check('keyboard: a pinch zoom is taken out of the view: zoomed with no keyboard none, zoomed with one up by the view alone (the window\'s test refuses a zoom)',
  [flags(reads({ innerHeight: 422, visualViewport: { width: 195, height: 422, scale: 2 } }, editor, seen)), flags(reads({ innerHeight: 422, visualViewport: { width: 195, height: 254, scale: 2 } }, editor, seen))],
  [[false, false, false, true], [true, false, true, true]])
const turn = more => ({ innerHeight: 390, visualViewport: { width: 844, height: 390, scale: 1, ...more } })
check('keyboard: a turned phone is another width with a tallest view of its own: none at first sight, up with the view much shorter, and the upright record is kept',
  [flags(reads(turn(), editor, seen)), flags(reads(turn({ height: 190 }), editor, seen)), seen], [[false, false, false, true], [true, true, true, true], { 390: 844, 844: 390 }])
check('keyboard: a bar of under 150 px (a hardware keyboard\'s) is no keyboard, and neither is a window without a visual viewport',
  [flags(reads(a_window(844, 784), editor, seen)), reads({ innerHeight: 844 }, editor, seen)], [[false, false, false, true], { up: false, focus: true, editor: true, by_window: false, by_view: false, window: 844, view: null, width: null, tallest: null, scale: null }])
check('keyboard: it also says whether the focused element is an editor of the app: an edited item\'s textarea and the MindBox\'s are; a textarea of an item\'s own markup in a box of class editor, another textarea, an input and a same-origin frame with a text input are fields that take text and no editor; a chart frame is neither',
  [editor, box, widget, other, Object.assign(new FakeNode('input'), { type: 'text' }), iframeInput, iframeChart, null].map(active => (read => [read.focus, read.editor])(reads(a_window(844, 508), active, seen))),
  [[true, true], [true, true], [true, false], [true, false], [true, false], [true, false], [false, false], [false, false]])
check('editor: the app\'s editors are told by the names the app gives their textareas: the MindBox\'s, and the textarea of an item that is being edited; not a textarea of an item\'s own markup in a box of class editor, nor one named for an item that is not being edited, for no item, by an edited item\'s label, by an id: prefix or by nothing, nor another element under the MindBox\'s name, a textarea with no name, or nothing at all',
  [box, editor, widget, boxed('textarea', 'textarea-item-2'), boxed('textarea', 'textarea-item-9'), boxed('textarea', 'textarea-#edited'), boxed('textarea', 'textarea-id:item-1'), boxed('textarea', 'textarea-'), boxed('input', 'textarea-mindbox'), other, null].map(element => v1('key_buttons_editor(__args)', element)),
  [true, true, false, false, false, false, false, false, false, false, false])
const fingers = coarse => ({ matchMedia: () => ({ matches: coarse }) })
const shown = (coarse, up, switches, editor = true) => v1('key_buttons_row(__args.win, __args.keyboard, __args.parts ?? KEY_BUTTONS_PARTS)', { win: fingers(coarse), keyboard: { up, editor }, parts: switches })
check('shown: where the primary pointer is a finger, the main row with no keyboard up and the keyboard\'s row with one; neither on a desktop, nor without the media query',
  [shown(true, false), shown(true, true), shown(false, false), shown(false, true), v1('key_buttons_row({}, { up: true })')], ['main', 'keyboard', null, null, null])
check('shown: with the keyboard\'s row switched off nothing shows while the keyboard is up, and the main row as before', [shown(true, true, { keyboard_row: false }), shown(true, false, { keyboard_row: false })], [null, 'main'])
check('shown: the keyboard\'s row is for an editor of the app alone: with the keyboard up for another field no row shows, the main row hidden all the same; with no keyboard the main row, whatever has the focus',
  [shown(true, true, undefined, false), shown(true, false, undefined, false)], [null, 'main'])
check('says: the row, the decision, each signal with its numbers, the focus and the zoom; then the row\'s last changes with what the signals read at each',
  v1('key_buttons_says(__args.read, "keyboard", __args.changes, 60000)', { read: { up: true, focus: true, editor: true, by_window: false, by_view: true, window: 508, view: 508, width: 390, tallest: 844, scale: 1.004 }, changes: [{ at: 57400, shown: 'keyboard', window: false, view: true, focus: true }, { at: 12000, shown: null, window: true, view: false, focus: false }] }),
  ['keys: row keyboard · keyboard up · by window no (window 508 − view 508 = 0) · by view yes (tallest 844 − view 508 = 336 at width 390) · focus yes · editor yes · scale 1',
    'keys before: 3 s ago keyboard (window no, view yes, focus yes) · 48 s ago none (window yes, view no, focus no)'])
check('says: with no change yet it says so', v1('key_buttons_says(__args, null, [], 0)', { up: false, focus: false, by_window: false, by_view: false, window: 844, view: 844, width: 390, tallest: 844, scale: 1 })[1], 'keys before: nothing yet')

// ---- the caret's line and the keyboard ---------------------------------------------------------
const clear = (line, view, reserve = 44, margin = 8) => v1('key_buttons_clear(__args.line, __args.view, __args.reserve, __args.margin)', { line, view, reserve, margin })
const kept = { offsetTop: 0, height: 508 } // what a keyboard leaves of an 844 px window
check('clear: a line under the keyboard or its row scrolls up by what brings its bottom clear of them, a line in view moves nothing, a line above the view scrolls down into it',
  [clear(low, kept), clear({ top: 440, bottom: 460.2 }, kept), clear({ top: 436, bottom: 456 }, kept), clear({ top: 8, bottom: 28 }, kept), clear({ top: -40.5, bottom: -20.5 }, kept)],
  [264, 5, 0, 0, -49])
check('clear: the view counts where it is in the window (a view panned down the page), and with no row the keyboard alone',
  [clear(low, { offsetTop: 336, height: 508 }), clear({ top: 300, bottom: 320 }, { offsetTop: 336, height: 508 }), clear(low, kept, 0), clear(low, { height: 508 }, 0, 0)],
  [0, -44, 220, 212])

// ---- valid navigation arrows & desktop subset --------------------------------------------------
const nav = (text, list) => v1('key_buttons_nav(__args.box, __args.items)', { box: text, items: list })
const no_nav = { left: false, up: false, down: false, right: false }
const map_tree = [
  { label: '#map', ancestors: [] },
  { label: '#Map/A', ancestors: ['#map'] },
  { label: '#map/a/0', ancestors: ['#map/a', '#map'] },
  { label: '#map/b', ancestors: ['#map'] },
]
check('nav: tree (#map, #map/a, #map/a/0, #map/b): root goes down only; #map/a goes all four ways (case-insensitive, trailing space); #map/a/0 is a lone child (up only); #map/b has sibling and parent but no child',
  [nav('#map', map_tree), nav(' #map/a ', map_tree), nav('#map/a/0', map_tree), nav('#map/b', map_tree)],
  [{ left: false, up: false, down: true, right: false },
    { left: true, up: true, down: true, right: true },
    { left: false, up: true, down: false, right: false },
    { left: true, up: true, down: false, right: true }])
const int_tree = [{ label: '#chat' }, { label: '#chat/0' }, { label: '#chat/1' }, { label: '#solo' }, { label: '#solo/0' }]
check('nav: integer children (and fallback prefixes when ancestors omitted): parent goes down, pair of integer children has siblings, single child has none',
  [nav('#chat', int_tree), nav('#chat/0', int_tree), nav('#solo/0', int_tree)],
  [{ left: false, up: false, down: true, right: false },
    { left: true, up: true, down: false, right: true },
    { left: false, up: true, down: false, right: false }])
const dup_tree = [
  { label: '#map', ancestors: [] },
  { label: '#map/a', ancestors: ['#map'] },
  { label: '#map/dup', ancestors: ['#map'] },
  { label: '#map/dup', ancestors: ['#map'] },
  { label: '#solo_dup', ancestors: [] },
  { label: '#solo_dup/x', ancestors: ['#solo_dup'] },
  { label: '#solo_dup/x', ancestors: ['#solo_dup'] },
  { label: '#dup_parent', ancestors: [] },
  { label: '#dup_parent', ancestors: [] },
  { label: '#dup_parent/a', ancestors: ['#dup_parent'] },
  { label: '#log', ancestors: [] },
]
check('nav: no single unique item named (empty, whitespace, plain search, multi-term, command, id:, #log, missing, duplicate label): nothing lit',
  ['', '   ', 'notes', '#map notes', '/_help', 'id:item-1', '#log', '#missing', '#map/dup'].map(q => nav(q, dup_tree)),
  Array(9).fill(no_nav))
check('nav: duplicate child counts as sibling for Left/Right on #map/a, but untagged duplicate child alone does not light Down; duplicate parent does not light Up or Left/Right',
  [nav('#map/a', dup_tree), nav('#solo_dup', dup_tree), nav('#dup_parent/a', dup_tree)],
  [{ left: true, up: true, down: false, right: true }, no_nav, no_nav])
const tag_and_rename = [
  { label: '#root', ancestors: [], tags_visible: ['#root', '#root/draft'] },
  { label: '#root/a', ancestors: ['#root'] },
  { label: '#sparse', ancestors: [] },
  { label: '#sparse/mid/0', ancestors: ['#sparse/mid', '#sparse'] },
  { label: '#chat', ancestors: [] },
  { label: '#chat/a', ancestors: ['#chat'] },
  { label: '#chat/note', ancestors: ['#chat/a', '#chat'] },
]
check('nav: visible descendant tags (down and sibling), missing intermediate level (down from ancestor, up via ancestor, no sibling), and renamed tag child via ancestors',
  [nav('#root', tag_and_rename.slice(0, 1)), nav('#root/a', tag_and_rename), nav('#sparse', tag_and_rename), nav('#sparse/mid/0', tag_and_rename), nav('#chat/a', tag_and_rename), nav('#chat/note', tag_and_rename), nav('#chat/note', tag_and_rename.concat({ label: '#chat/a/0', ancestors: ['#chat/a', '#chat'] }))],
  [{ left: false, up: false, down: true, right: false },
    { left: true, up: true, down: false, right: true },
    { left: false, up: false, down: true, right: false },
    { left: false, up: true, down: false, right: false },
    { left: false, up: true, down: true, right: false },
    { left: false, up: true, down: false, right: false },
    { left: true, up: true, down: false, right: true }])
// dangling relative references vs existing child vs absolute tags written in full
const dangling_only = [{ label: '#p', ancestors: [], tags_visible: ['#p', '#p/later'], dangling_tags: ['#p/later'] }]
const dangling_live_child = [
  { label: '#p', ancestors: [], tags_visible: ['#p', '#p/later'], dangling_tags: [] },
  { label: '#p/later', ancestors: ['#p'] },
]
const dangling_live_other = [{ label: '#p', ancestors: [], tags_visible: ['#p', '#p/later'], dangling_tags: [] }] // absolute tag written in full, or carried by another item
const dangling_mixed = [{ label: '#p', ancestors: [], tags_visible: ['#p', '#p/later', '#p/full'], dangling_tags: ['#p/later'] }]
const dangling_parent_sib = [
  { label: '#p', ancestors: [], tags_visible: ['#p', '#p/later'], dangling_tags: ['#p/later'] },
  { label: '#p/a', ancestors: ['#p'] },
]
const abs_parent_sib = [
  { label: '#p', ancestors: [], tags_visible: ['#p', '#p/later'], dangling_tags: [] },
  { label: '#p/a', ancestors: ['#p'] },
]
check('nav: dangling relative reference dims Down (and parent sibling Left/Right); once child exists or for a tag written in full, Down (and sibling Left/Right) lights green',
  [nav('#p', dangling_only), nav('#p', dangling_live_child), nav('#p', dangling_live_other), nav('#p', dangling_mixed), nav('#p/a', dangling_parent_sib), nav('#p/a', abs_parent_sib)],
  [{ left: false, up: false, down: false, right: false },
    { left: false, up: false, down: true, right: false },
    { left: false, up: false, down: true, right: false },
    { left: false, up: false, down: true, right: false },
    { left: false, up: true, down: false, right: false },
    { left: true, up: true, down: false, right: true }])
const desktop_shown = (coarse, up) => v1('key_buttons_desktop_shown(__args.win, __args.keyboard)', { win: fingers(coarse), keyboard: { up } })
const bg_shown = (coarse, up, shown_row, wide = 1280) => v1('key_buttons_backdrop(__args.win, __args.keyboard, __args.shown, KEY_BUTTONS_LOOK)', { win: { ...fingers(coarse), innerWidth: wide }, keyboard: { up }, shown: shown_row })
check('desktop nav & backdrop: desktop shows right piece at >= 480 px and merges into a full strip below 480 px (strip always shown); phone shows mobile strip only with the main row (not while keyboard is up)',
  [[desktop_shown(false, false), desktop_shown(false, true), desktop_shown(true, false), desktop_shown(true, true)],
    [bg_shown(true, false, 'main', 390), bg_shown(true, false, 'main', 1280), bg_shown(true, true, 'keyboard', 390), bg_shown(true, true, null, 390), bg_shown(false, false, null, 1280), bg_shown(false, false, null, 480), bg_shown(false, false, null, 479), bg_shown(false, false, null, 390), bg_shown(false, true, null, 1280)]],
  [[true, false, false, false], ['mobile', 'mobile', null, null, 'desktop-split', 'desktop-split', 'desktop-strip', 'desktop-strip', null]])
const in_glass = (x, dy, mode, right_shown = false, vw = 1000, vh = 600) =>
  v1('key_buttons_in_glass(__args.x, __args.y, __args.vw, __args.vh, __args.mode, __args.right, KEY_BUTTONS_LOOK)', { x, y: vh - dy, vw, vh, mode, right: right_shown })
// on vw=1000, vh=600 the split piece sits at the lower right: x 702..1000 (w_piece=298), dy 0..44 (h_row=44),
// top-left corner rounded by r=12 (arc centre at x=714, dy=32)
check('glass hit test: piece at the right (inside, under the sparkle regardless of right_shown, gaps between groups, left of it, lower left has no glass, above the row); merged strip below 480 px; phone strip; none when keyboard up',
  [
    in_glass(800, 22, 'desktop-split'), // inside right piece, under the arrows
    in_glass(974, 22, 'desktop-split', false), // under the sparkle's place (right_shown false: ignored)
    in_glass(974, 22, 'desktop-split', true), // under the sparkle's place (right_shown true)
    in_glass(779, 22, 'desktop-split'), // 18 px gap between back and left (groups 1 and 2)
    in_glass(911, 22, 'desktop-split'), // 18 px gap between right and create (groups 2 and 3)
    in_glass(953, 22, 'desktop-split'), // 18 px gap between create and sparkle
    in_glass(697, 22, 'desktop-split'), // left of the right piece (on its outer shadow)
    in_glass(20, 22, 'desktop-split'), // old lower-left reload place: no glass there now
    in_glass(71, 22, 'desktop-split'), // old lower-left arrow gap: no glass there now
    in_glass(800, 48, 'desktop-split'), // above the row (on its outer shadow)
    in_glass(20, 22, 'desktop-strip', false, 420), // left end of merged strip below 480 px
    in_glass(220, 22, 'desktop-strip', false, 420), // middle of merged strip
    in_glass(5, 43, 'desktop-strip', false, 420), // top-left corner of merged strip (unrounded)
    in_glass(415, 43, 'desktop-strip', false, 420), // top-right corner of merged strip (unrounded)
    in_glass(20, 80, 'desktop-strip', false, 420), // above merged strip (no column now)
    in_glass(220, 48, 'desktop-strip', false, 420), // shadow above merged strip
    in_glass(200, 22, 'mobile', false, 390), // inside phone strip
    in_glass(200, 44, 'mobile', false, 390), // top edge of phone strip
    in_glass(200, 48, 'mobile', false, 390), // shadow above phone strip
    in_glass(800, 22, null), // no glass (keyboard up)
  ],
  [true, true, true, true, true, true, false, false, false, false, true, true, true, true, false, false, true, true, false, false])
check('glass hit test: top-left rounded corner of the right piece excludes its cut-away tip outside the 12 px arc',
  [
    in_glass(706, 38, 'desktop-split'), // inside 12 px top-left arc: (294-286)^2 + (38-32)^2 = 100 <= 144
    in_glass(703, 43, 'desktop-split'), // cut-away tip outside 12 px arc: (297-286)^2 + (43-32)^2 = 242 > 144
    in_glass(702, 44, 'desktop-split'), // outer square corner: outside arc
    in_glass(714, 44, 'desktop-split'), // top tangent of arc: inside
    in_glass(702, 32, 'desktop-split'), // left tangent of arc: inside
  ],
  [true, false, false, true, true])

// ---- measurement over 1,600 items (16 roots x 100 items, and one 1,600-item tree) --------------
{
  const corpus = []
  for (let r = 0; r < 16; r++) {
    const root = `#tree${r}`
    corpus.push({ label: root, ancestors: [] })
    for (let i = 0; i < 99; i++) {
      const mid = `${root}/g${Math.floor(i / 10)}`
      if (i % 10 === 0) corpus.push({ label: mid, ancestors: [root] })
      else corpus.push({ label: `${mid}/${i % 10}`, ancestors: [mid, root] })
    }
  }
  const single_root = [{ label: '#big', ancestors: [] }]
  for (let i = 0; i < 1599; i++) {
    const mid = `#big/g${Math.floor(i / 10)}`
    if (i % 10 === 0) single_root.push({ label: mid, ancestors: ['#big'] })
    else single_root.push({ label: `${mid}/${i % 10}`, ancestors: [mid, '#big'] })
  }
  // warm up JIT then time 50 looks each
  for (let i = 0; i < 10; i++) { nav('#tree0/g0', corpus); nav('#big/g0', single_root) }
  const t0 = performance.now()
  let res_multi
  for (let i = 0; i < 50; i++) res_multi = nav('#tree0/g0', corpus)
  const multi_ms = (performance.now() - t0) / 50
  const t1 = performance.now()
  let res_single
  for (let i = 0; i < 50; i++) res_single = nav('#big/g0', single_root)
  const single_ms = (performance.now() - t1) / 50
  const t2 = performance.now()
  let res_leaf
  for (let i = 0; i < 50; i++) res_leaf = nav('#big/g99/8', single_root) // worst-case leaf: scans all 1,600 to confirm down=false
  const leaf_ms = (performance.now() - t2) / 50
  console.log(`perf: 1,600 items — multi-root ${multi_ms.toFixed(3)} ms, single-root branch ${single_ms.toFixed(3)} ms, single-root leaf (full scan) ${leaf_ms.toFixed(3)} ms`)
  check('perf: 1,600-item looks return the exact arrows (branch: all four; leaf with siblings: left/up/right)',
    [corpus.length, single_root.length, res_multi, res_single, res_leaf],
    [1600, 1600, { left: true, up: true, down: true, right: true }, { left: true, up: true, down: true, right: true }, { left: true, up: true, down: false, right: true }])
}

// ---- the controller ----------------------------------------------------------------------------
v1('_on_welcome()')
const [bg, bar, keys, nav_strip] = [parts('backdrop')[0], parts('bar')[0], parts('keyboard')[0], parts('nav-strip')[0]]
check('controller: the page\'s welcome draws one style, the backdrop (with its pane, SVG frame and unused right piece children), the two rows, the reload button and the one desktop nav strip under the body, each put there hidden; on a narrow (390 px) desktop with empty box the strip and merged desktop backdrop show (arrows dimmed, non-arrows untouched)',
  [log, parts('style').length, parts('nav-vertical').length, parts('nav-horizontal').length, bg.parent === page.body, bg.children.map(c => c.className), bg.children[1].innerHTML === frame, bar.parent === page.body, keys.parent === page.body, nav_strip.parent === page.body, bar.children.map(b => b.dataset.key), keys.children.map(b => b.dataset.key), nav_strip.children.map(b => [b.dataset.key, b.dataset.lead ?? null]), nav_strip.className, bg.className, bg.attrs['aria-hidden'], bg.hidden, bar.hidden, keys.hidden, nav_strip.hidden, nav_strip.children.map(b => [b.dataset.key, b.className ?? '']), tasks.key_buttons.delay, tasks.key_buttons.repeat],
  [['+style', '+backdrop hidden', '+bar hidden', '+keyboard hidden', '+reload hidden', '+reset hidden', '+nav-strip hidden', '+guests hidden', '+pill hidden', 'task key_buttons'], 1, 0, 0, true, ['key-buttons-bg-pane', 'key-buttons-bg-frame', 'key-buttons-bg-right', 'key-buttons-bg-floor'], true, true, true, true, buttons.map(b => b.name), above.map(b => b.name), [['top', '1'], ['back', null], ['left', '1'], ['up', null], ['down', null], ['right', null], ['create', '1']], 'key-buttons-nav', 'key-buttons-bg desktop', 'true', false, true, true, false, [['top', ''], ['back', ''], ['left', 'dim'], ['up', 'dim'], ['down', 'dim'], ['right', 'dim'], ['create', '']], 15000, 15000])
const again = parts('reload')[0]
const desktop_reload_click = again.fire('click')
const desktop_reload_keys = [again.fire('keydown', { key: 'Enter' }), again.fire('keydown', { key: ' ' })]
check('reload: drawn under the body with the rows, hidden on a device with a keyboard (takes no click or key there, carries no desktop class); named for a screen reader, its icon a line drawing, and within the Tab order as the sparkle is',
  [parts('reload').length, again.parent === page.body, again.hidden, again.className, reloads, desktop_reload_click.prevented, desktop_reload_keys.map(e => e.prevented), again.title, again.attrs['aria-label'], again.innerHTML, 'tabIndex' in again],
  [1, true, true, 'key-buttons-reload', [], 1, [1, 1], 'Reload the page', 'Reload the page', `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${reload.icon}"/></svg>`, false])
check('controller: a button is a finger\'s: named for a screen reader by what its key does, outside the Tab order; icon buttons draw SVG and character buttons build a text span from data (no innerHTML)',
  [bar.children[2].attrs['aria-label'], bar.children[2].title, bar.children[2].tabIndex, bar.children[2].innerHTML,
    keys.children[6].title, keys.children[0].title, keys.children[0].innerHTML ?? null,
    keys.children[0].children.map(c => [c.tag, c.className, c.attrs['aria-hidden'], c.textContent]),
    keys.children[0].dataset.lead ?? null, keys.children[5].dataset.lead, keys.className],
  [spec('create').title, spec('create').title, -1, `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${spec('create').icon}"/></svg>`,
    spec('indent').title, spec('slash').title, null,
    [['span', 'key-buttons-char', 'true', '/']],
    null, '1', 'key-buttons keyboard'])
pointer.matches = true
clock.now += 2000
pointer.fire('change')
check('controller: a finger as the primary pointer shows the main row, at the change itself, the reload button beside it', [bar.hidden, keys.hidden, again.hidden, again.className], [false, true, false, 'key-buttons-reload'])
const reloaded = again.fire('click')
check('reload: on a phone, a press reloads the page, once, and is nothing else to the page', [reloads, reloaded.prevented, reloaded.stopped], [['page'], 1, 1])
reloads.length = 0
const keyed = (more = {}) => again.fire('keydown', { key: 'Enter', ...more })
const own_keys = [keyed(), keyed({ key: ' ' }), keyed({ repeat: true }), keyed({ shiftKey: true }), keyed({ ctrlKey: true }), keyed({ key: 'a' })]
win._modal_visible = () => true
own_keys.push(keyed())
delete win._modal_visible
const released = [again.fire('keyup', { key: 'Enter' }), again.fire('keyup', { key: 'a' })]
check('reload: with the focus, Enter and Space are its own: the press reloads, a held key does not; a key with a modifier, any other key and every key under a dialog are the app\'s; its own keyup is kept from the app',
  [reloads, own_keys.map(e => [e.prevented, e.stopped]), released.map(e => [e.prevented, e.stopped])], [['page', 'page'], [[1, 1], [1, 1], [1, 1], [0, 0], [0, 0], [0, 0], [0, 0]], [[1, 1], [0, 0]]])
check('reload: a press takes no focus and is not the app\'s: a mouse press is prevented and stopped, a touch only stopped, a long press opens no menu',
  ['mousedown', 'touchstart', 'contextmenu'].map(type => again.fire(type)).map(e => [e.prevented, e.stopped]), [[1, 1], [0, 1], [1, 1]])
reloads.length = 0
const page_reload = win._key_buttons.reload
win._key_buttons.reload = () => reloads.push('stood in')
again.fire('click')
win._key_buttons.reload = page_reload
check('reload: the press goes through the controller\'s own reload, which a test can stand in for', reloads, ['stood in'])
reloads.length = 0
win.innerWidth = 320
pointer.fire('change')
const narrow = [bar.hidden, again.hidden, again.fire('click').prevented, [...reloads]]
win.innerWidth = 390
pointer.fire('change')
check('reload: where the window is too narrow for the main row and the button, the button gives way, and hidden it reloads nothing; wide again it is back', [narrow, bar.hidden, again.hidden], [[false, true, 1, []], false, false])
focus(editor)
const focused = [bar.hidden, keys.hidden]
clock.now += 3000
viewport.height = 464
viewport.fire('resize')
const up = [bar.hidden, keys.hidden, keys.style.left, keys.style.top]
viewport.offsetTop = 336
viewport.fire('scroll')
check('controller: an editor that takes the focus changes nothing by itself; the keyboard under it hides the main row and shows its own, placed from what is left in view; a view that is panned takes the row along',
  [focused, up, keys.className, keys.style.top], [[false, true], [true, false, '48px', '432px'], 'key-buttons keyboard spaced', '768px'])
check('reload: hidden while the keyboard is up', again.hidden, true)
clock.now += 4000
check('controller: it says what it reads: the row, the two signals, and the row\'s changes since it was drawn',
  v1('window._key_buttons.says()'),
  ['keys: row keyboard · keyboard up · by window yes (window 800 − view 464 = 336) · by view yes (tallest 800 − view 464 = 336 at width 390) · focus yes · editor yes · scale 1',
    'keys before: 4 s ago keyboard (window yes, view yes, focus yes) · 7 s ago main (window no, view no, focus no) · 9 s ago none (window no, view no, focus no)'])
page.activeElement = null
page.fire('focusout')
const at_once = [bar.hidden, keys.hidden, tasks.key_buttons_focus.delay, tasks.key_buttons_focus.repeat]
tasks.key_buttons_focus.fn()
check('controller: a focus that leaves is looked at a moment later, not at once: then no keyboard is read, though the view is still short, and the main row is back',
  [at_once, bar.hidden, keys.hidden], [[true, false, 150, undefined], false, true])
focus(editor)
page.activeElement = null
page.fire('focusout')
const between = [bar.hidden, keys.hidden]
focus(box)
tasks.key_buttons_focus.fn()
check('controller: a focus that moves from one editor to another, the keyboard staying up, flips no row', [between, bar.hidden, keys.hidden], [[true, false], true, false])
Object.assign(viewport, { offsetTop: 0, height: 800 })
viewport.fire('resize')
const gone = [bar.hidden, keys.hidden, page.activeElement === box]
Object.assign(win, { innerHeight: 464 })
viewport.height = 464
viewport.fire('resize')
const followed = [bar.hidden, keys.hidden, v1('window._key_buttons.says()')[0]]
Object.assign(win, { innerHeight: 800 })
viewport.height = 800
viewport.fire('resize')
check('controller: a keyboard that goes while the editor keeps the focus puts the main row back; and where the window\'s own height follows the keyboard, the view alone still brings the keyboard\'s row',
  [gone, followed, bar.hidden], [[false, true, true], [true, false, 'keys: row keyboard · keyboard up · by window no (window 464 − view 464 = 0) · by view yes (tallest 800 − view 464 = 336 at width 390) · focus yes · editor yes · scale 1'], false])
check('reload: back once the keyboard is down', again.hidden, false)
blur()
const button = name => [...bar.children, ...keys.children].find(b => b.dataset.key == name)
const click = button('down').fire('click')
check('controller: a tap sends the button\'s key to the body, and is nothing else to the page', [got(page.body), click.prevented, click.stopped], [told(events('down')), 1, 1])
page.body.got.length = 0
focus(editor)
button('create').fire('click')
check('controller: with an editor focused the key is the editor\'s first, as from a keyboard', [editor.got.length, page.body.got.length], [4, 0])
editor.got.length = 0
viewport.height = 464
viewport.fire('resize')
button('indent').fire('click')
const indented = got(editor)
editor.got.length = 0
button('outdent').fire('click')
button('down').fire('click') // the main row is hidden under the keyboard: nothing
check('controller: above the keyboard a tap sends its key to the editor that has the focus, and the hidden main row sends nothing',
  [indented, got(editor), page.body.got.length, page.activeElement === editor], [told(events('indent')), told(events('outdent')), 0, true])
editor.got.length = 0
page.activeElement = null // the focus has left its editor, and the item has not looked yet: the row still shows
const lingers = keys.hidden
button('done').fire('click')
page.activeElement = widget // a field that is no editor of the app: a textarea of an item's own markup, in a box of class editor
button('done').fire('click')
button('indent').fire('click')
const unsent = [lingers, got(editor), got(widget), page.body.got.length]
focus(widget) // the look at the focus that came: no row for this field, and its keyboard hides the main row all the same
const for_a_field = [bar.hidden, keys.hidden, again.hidden]
focus(editor)
button('indent').fire('click')
check('controller: the keyboard\'s row sends to an editor of the app alone, asked again at the tap: after the focus left, the row still showing, and with the focus in another field a tap sends nothing; for another field\'s keyboard no row shows, the main row and the reload button hidden as for any keyboard; back in an editor it shows and sends',
  [unsent, for_a_field, keys.hidden, got(editor)], [[false, [], [], 0], [true, true, true], false, told(events('indent'))])
editor.got.length = 0
const pressed = name => ['mousedown', 'touchstart', 'contextmenu'].map(type => button(name).fire(type)).map(e => [e.prevented, e.stopped])
check('controller: a press is not the app\'s and takes no focus, in either row: a mouse press is prevented and stopped, a touch only stopped (its tap is the click), a long press opens no menu',
  [pressed('up'), pressed('indent'), editor.got.length], [[[1, 1], [0, 1], [1, 1]], [[1, 1], [0, 1], [1, 1]], 0])

// Shift+Space on a touch device is not intercepted: it reaches the editor as a space and sends no Tab
const space = win.fire('keydown', { code: 'Space', key: ' ', shiftKey: true, target: editor })
check('controller: Shift+Space in an editor on a touch device is not intercepted (types a space, sends no Tab, no window keydown listener)',
  [space.prevented, space.stopped, got(editor), (win.listeners.keydown ?? []).length], [0, 0, [], 0])
editor.got.length = 0

// the caret's line: the part is off
caret.line = low
viewport.height = 800
viewport.fire('resize')
viewport.height = 464
viewport.fire('resize')
check('controller: with the caret\'s part off, a keyboard that comes up over the caret\'s line moves nothing and asks for no look', [scrolled, 'key_buttons_caret' in tasks], [[], false])
check('controller: of the row\'s changes the last five are kept, the latest first', [v1('window._key_buttons.changes.length'), v1('window._key_buttons.changes[0].shown')], [5, 'keyboard'])
viewport.height = 800
viewport.fire('resize')
blur()
caret.line = { top: 100, bottom: 120 }

log.length = 0
pointer.matches = false // unannounced: only a look would notice
v1('_on_item_change("another-id")')
const untouched = bar.hidden
v1('_on_item_change("keys-id")')
const looked = bar.hidden
pointer.matches = true
v1('key_buttons_reconcile()')
check('controller: another item\'s change is no look at all, and a later hook of the same code looks again and keeps the rows it has',
  [log, parts('bar')[0] === bar, untouched, looked, bar.hidden], [[], true, false, true, false])
const v2 = evaluation(2)
v2('_on_item_change("keys-id")')
const [bar2, keys2] = [parts('bar')[0], parts('keyboard')[0]]
check('controller: an update of the item replaces the rows: the earlier ones go before the new ones are drawn, shown at once, and the earlier task is cancelled',
  [log, parts('bar').length, parts('keyboard').length, parts('nav-strip').length, parts('nav-vertical').length, parts('nav-horizontal').length, parts('backdrop').length, bar2 !== bar, bar2.hidden, parts('style').length, parts('reload').length, parts('reload')[0] !== again],
  [['-backdrop', '-bar', '-keyboard', '-reload', '-reset', '-nav-strip', '-guests', '-pill', '-style', '+style', '+backdrop hidden', '+bar hidden', '+keyboard hidden', '+reload hidden', '+reset hidden', '+nav-strip hidden', '+guests hidden', '+pill hidden', 'task key_buttons'], 1, 1, 1, 0, 0, 1, true, false, 1, 1, true])
bar.hidden = false // as if it were still shown: only its disposal keeps a replaced row quiet
button('down').fire('click')
again.hidden = false
again.fire('click')
check('controller: the replaced rows and button send nothing, reload nothing and listen to nothing: one listener each for the view\'s size and place, the pointer and the focus, the new controller\'s',
  [page.body.got.length, reloads, listening()], [0, [], [1, 1, 1, 1, 1]])
focus(editor)
viewport.height = 400
viewport.fire('resize')
bar2.children[5].fire('click')
const quiet = [bar2.hidden, keys2.hidden, editor.got.length, page.body.got.length]
viewport.height = 800
viewport.fire('resize')
bar2.children[5].fire('click')
check('controller: a row the keyboard hid sends nothing, and sends again once it shows', [quiet, bar2.hidden, got(editor)], [[true, false, 0, 0], false, told(events('down'))])
editor.got.length = 0
blur()
// a renamed copy keeps the code and its hooks: it is not the page's #key_buttons
log.length = 0
const copy = evaluation(2, 'copy-id', {})
copy('_on_welcome()')
check('controller: an item that only carries the code draws nothing and leaves the page\'s rows alone', [log, parts('bar')[0] === bar2], [[], true])
// live valid (green) and dim states on mobile and desktop, wide split vs narrow merged backdrop,
// desktop strip order/leads/clicks/editing guard, item-change burst coalescing, and _labels fast path
{
  const bg_now = parts('backdrop')[0]
  const bar_now = parts('bar')[0]
  const reload_now = parts('reload')[0]
  const nav_strip_now = parts('nav-strip')[0]
  const strip_btn = name => nav_strip_now.children.find(b => b.dataset.key == name)
  const states_mobile = () => bar_now.children.slice(3).map(b => [b.dataset.key, b.className])
  const states_desktop = () => ({
    shown: !nav_strip_now.hidden,
    reload_hidden: reload_now.hidden,
    strip: nav_strip_now.children.map(b => [b.dataset.key, b.dataset.lead ?? null, b.hidden, b.className ?? '']),
  })
  const non_arrows_desktop = () => ['top', 'back', 'create'].map(k => [k, strip_btn(k).className ?? ''])
  open.items = map_tree.map(it => ({ ...it }))
  pointer.matches = false
  win.innerWidth = 1024
  pointer.fire('change')
  v2('_on_search("#map/a ")')
  const desk_all = [states_desktop(), bg_now.hidden, bg_now.className]
  const strip_order_leads = nav_strip_now.children.map(b => [b.dataset.key, b.dataset.lead ?? null])
  const non_arrows_all = non_arrows_desktop()
  const reload_desktop = [reload_now.hidden, reload_now.className]
  // resizing below 480 px merges the split desktop backdrop into the full-width strip, and back
  win.innerWidth = 479
  viewport.fire('resize')
  const desk_narrow = bg_now.className
  win.innerWidth = 480
  viewport.fire('resize')
  const desk_wide = bg_now.className
  // clicking any button of the desktop strip (arrows, even dimmed, and top/back/create) sends its
  // key to document.body even while MindBox has focus
  v2('_on_search("#map")') // only down is valid (green); up, left, right are dim; top/back/create untouched
  const desk_down = states_desktop()
  const non_arrows_down = non_arrows_desktop()
  page.body.got.length = box.got.length = 0
  focus(box)
  const up_click = strip_btn('up').fire('click') // dim!
  const right_click = strip_btn('right').fire('click') // dim!
  const sent_dim = [got(page.body), box.got.length, up_click.prevented, up_click.stopped, right_click.prevented, right_click.stopped]
  const strip_action_clicks = ['top', 'back', 'create'].map(name => {
    page.body.got.length = box.got.length = 0
    const ev = strip_btn(name).fire('click')
    return [name, got(page.body), got(box), ev.prevented, ev.stopped]
  })
  blur()
  v2('_on_search("#map/a/0")') // only up valid
  const desk_up = states_desktop()
  v2('_on_search("#map/b")') // left, up, right valid; down dim
  const desk_up_horiz = states_desktop()
  // mobile: main row keeps full-width strip (even at wide width), marks valid green and invalid dim,
  // never changes non-arrows; reload shows on phone; on-screen keyboard hides backdrop with main row
  pointer.matches = true
  pointer.fire('change')
  const reload_phone = [reload_now.hidden, reload_now.className]
  const mob_b = [states_mobile(), bar_now.children.slice(0, 3).map(b => b.className ?? ''), nav_strip_now.hidden, reload_now.className, bg_now.hidden, bg_now.className]
  page.body.got.length = 0
  bar_now.children.find(b => b.dataset.key == 'down').fire('click')
  const mob_dim_sent = got(page.body)
  focus(editor)
  viewport.height = 464
  viewport.fire('resize')
  const mob_kbd_bg = [bar_now.hidden, bg_now.hidden]
  viewport.height = 800
  viewport.fire('resize')
  blur()
  const mob_back_bg = [bar_now.hidden, bg_now.hidden, bg_now.className]
  v2('_on_search("#map/a")')
  const mob_all = states_mobile()
  // each item change restarts the 150 ms task wait so a burst is looked at once quiet (deleting #map/b dims left/right)
  log.length = 0
  open.items = open.items.filter(it => it.label != '#map/b')
  v2('_on_item_change("x1", "#map/b", "#map/b", true, false, false)')
  v2('_on_item_change("x2", "#map/c", "#map/c", false, false, false)')
  v2('_on_item_change("x3", "#map/d", "#map/d", false, false, true)') // dependency-only: ignored
  const burst = [log.filter(e => e == 'task key_buttons_nav').length, tasks.key_buttons_nav.delay, states_mobile()]
  tasks.key_buttons_nav.fn()
  const after_burst = states_mobile()
  // empty box dims all four arrows while desktop keeps the strip shown (non-arrows untouched) and keeps
  // the split desktop backdrop; item change while empty schedules no task
  pointer.matches = false
  pointer.fire('change')
  v2('_on_search("")')
  log.length = 0
  v2('_on_item_change("x4", "#map/z", "", false, false, false)')
  const non_arrows_empty = non_arrows_desktop()
  const empty_state = [states_desktop(), states_mobile(), bg_now.hidden, bg_now.className, log.length]
  // _labels fast path: narrows to root tree without wrapping unrelated roots
  const by_id = { m0: { id: 'm0', label: '#map', ancestors: [] }, m1: { id: 'm1', label: '#map/a', ancestors: ['#map'] }, o0: { id: 'o0', label: '#other', ancestors: [] } }
  const orig_items = { ...items }
  Object.assign(items, { '#map': by_id.m0, '#map/a': by_id.m1, m0: by_id.m0, m1: by_id.m1, o0: by_id.o0 })
  const wrapped = []
  win._labels = fn => {
    for (const [lbl, ids] of [['#map', ['m0']], ['#map/a', ['m1']], ['#other', ['o0']]]) {
      fn(lbl, ids)
    }
    return []
  }
  const orig_item_ref = items.o0
  Object.defineProperty(items, 'o0', { get() { wrapped.push('o0'); return orig_item_ref }, configurable: true })
  v2('_on_search("#map")')
  const via_labels = [states_mobile(), wrapped.length]
  delete win._labels
  for (const k of Object.keys(items)) if (!(k in orig_items)) delete items[k]
  // initial welcome/reconcile before any _on_search reads textarea-mindbox (stripping ZWSPs);
  // with reload_button off, the desktop strip and split desktop backdrop keep their shape
  open.items = map_tree.map(it => ({ ...it }))
  open.fields['textarea-mindbox'] = { value: '#map\u200B/a ' }
  const v3 = evaluation(3, 'keys-id', tasks, turned('reload_button', false))
  v3('_on_item_change("keys-id")')
  const [v3_bg, v3_strip] = [parts('backdrop')[0], parts('nav-strip')[0]]
  const from_box = [v3_bg.hidden, v3_bg.className, v3_strip.children.map(b => b.className ?? ''), v3_strip.style]
  delete open.fields['textarea-mindbox']
  open.items = []
  win.innerWidth = 390
  v2('_on_item_change("keys-id")')
  pointer.matches = true
  pointer.fire('change')
  page.body.got.length = 0
  // editing guard on the desktop strip: window.__items (and _items fallback) blocks the four arrows
  // and create while any item is open for editing (even while saving), taking each click without
  // sending; top and back still dispatch through key_buttons_target (editor, MindBox, or body) while
  // an item is open for editing; once closed, arrows and create resume on body
  pointer.matches = false
  pointer.fire('change')
  const live_strip = parts('nav-strip')[0]
  const live_btn = name => live_strip.children.find(b => b.dataset.key == name)
  win.__items = [{ id: 'e1', editing: true, saving: true }]
  focus(editor)
  page.body.got.length = editor.got.length = box.got.length = 0
  const edit_clicks = ['left', 'up', 'down', 'right', 'create'].map(name => {
    const ev = live_btn(name).fire('click')
    return [name, ev.prevented, ev.stopped]
  })
  const edit_blocked = [got(page.body), got(editor), edit_clicks, v2('key_buttons_any_editing(window)')]
  const edit_scroll_editor = ['top', 'back'].map(name => {
    page.body.got.length = editor.got.length = 0
    const ev = live_btn(name).fire('click')
    return [name, got(page.body), got(editor), ev.prevented, ev.stopped]
  })
  focus(box)
  const edit_scroll_box = ['top', 'back'].map(name => {
    page.body.got.length = box.got.length = 0
    const ev = live_btn(name).fire('click')
    return [name, got(page.body), got(box), ev.prevented, ev.stopped]
  })
  blur()
  const edit_scroll_body = ['top', 'back'].map(name => {
    page.body.got.length = 0
    const ev = live_btn(name).fire('click')
    return [name, got(page.body), ev.prevented, ev.stopped]
  })
  win.__items = [{ id: 'e1', editing: false, saving: false }]
  const after_edit = [v2('key_buttons_any_editing(window)'), ['top', 'back', 'create', 'up'].map(name => {
    page.body.got.length = 0
    const ev = live_btn(name).fire('click')
    return [name, ev.stopped, got(page.body)]
  })]
  delete win.__items
  open.items = [{ id: 'e2', editing: true }]
  const fallback_editing = v2('key_buttons_any_editing(window)')
  open.items = []
  const fallback_clean = v2('key_buttons_any_editing(window)')
  // key_buttons_read_nav reads danglingTags from window.__item(id)
  const raw_d = { p0: { id: 'p0', danglingTags: ['#d/later'] } }
  const d_wrap = { id: 'p0', label: '#d', ancestors: [], tags_visible: ['#d', '#d/later'] }
  win.__item = id => raw_d[id] ?? null
  open.items = [d_wrap]
  const read_dangling = v2('key_buttons_read_nav("#d")')
  raw_d.p0.danglingTags = []
  const read_live = v2('key_buttons_read_nav("#d")')
  delete win.__item
  // desktop strip editing dim: while any item is open for editing, the four arrows and create carry
  // `dim` while top and back stay plain; closing restores each to its target/plain look via focus,
  // item-change (including on an empty box without scheduling a nav task), the 15 s tick and the
  // 200 ms ticker; the phone's main row (`bar`) is untouched by an open edit
  open.items = map_tree.map(it => ({ ...it }))
  pointer.matches = false
  pointer.fire('change')
  const strip_classes = () => live_strip.children.map(b => [b.dataset.key, b.className ?? ''])
  const bar_now_edit = parts('bar')[0]
  const bar_classes = () => bar_now_edit.children.map(b => [b.dataset.key, b.className ?? ''])
  v2('_on_search("#map/a")')
  const dim_idle = strip_classes()
  win.__items = [{ id: 'e1', editing: true }]
  focus(editor)
  const dim_while_editing = strip_classes()
  v2('_on_search("#map")') // target updates while still editing: all five stay dimmed
  const dim_search_while_editing = strip_classes()
  win.__items = [{ id: 'e1', editing: false }]
  blur() // focusout -> 150 ms focus task -> restores target (#map: down valid, others dim, create plain)
  const dim_after_blur = strip_classes()
  // empty box + _on_item_change: restores create without scheduling a key_buttons_nav task
  v2('_on_search("")')
  win.__items = [{ id: 'e1', editing: true }]
  focus(editor)
  const dim_empty_editing = strip_classes()
  win.__items = [{ id: 'e1', editing: false }]
  log.length = 0
  v2('_on_item_change("e1", "", "", false, false, false)')
  const dim_empty_after_item_change = [strip_classes(), log.length]
  // 15 s item task tick reconciles editing open and close with no focus/item-change events
  blur()
  v2('_on_search("#map/a")')
  win.__items = [{ id: 'e1', editing: true }]
  tasks.key_buttons.fn()
  const dim_via_task_open = strip_classes()
  win.__items = [{ id: 'e1', editing: false }]
  tasks.key_buttons.fn()
  const dim_via_task_close = strip_classes()
  // 200 ms ticker catches editing transitions with no focus/search/item-change events
  const tDoc = Object.assign(new FakeNode('document'), {
    documentElement: new FakeNode('html'),
    head: new FakeNode('head'),
    body: new FakeNode('body'),
    activeElement: null,
    visibilityState: 'visible',
    createElement: tag => new FakeNode(tag),
    createElementNS: (_, tag) => new FakeNode(tag),
  })
  const tWin = Object.assign(new FakeNode('window'), {
    innerWidth: 1000,
    innerHeight: 800,
    visualViewport: Object.assign(new FakeNode('viewport'), { width: 1000, height: 800, scale: 1, offsetLeft: 0, offsetTop: 0 }),
    matchMedia: () => Object.assign(new FakeNode('media'), { matches: false }),
    _items: () => map_tree.map(it => ({ ...it })),
    __items: [{ id: 'e1', editing: false }],
  })
  const tIntervals = []
  let tNow = 10_000 // the page's clock, in the test's hand: tTick and tFrame below move it
  const tChannels = []
  const tCtx = vm.createContext({
    _this: { id: 'keys-id', deephash: 40, dispatch_task(name, fn, delay, repeat) { return { name, fn, delay, repeat } } },
    _item: label => (label == '#key_buttons' ? { id: 'keys-id' } : null),
    document: tDoc,
    window: tWin,
    KeyboardEvent: FakeKey,
    Date: { now: () => clock.now },
    performance: { now: () => tNow },
    // (the channel on which windows of the app tell each other of the focus: what this page's
    // controller opened and posted, and its handler, in the test's hand)
    BroadcastChannel: class { constructor(name) { this.name = name; this.posted = []; tChannels.push(this) } postMessage(message) { this.posted.push(message) } close() { this.closed = true } },
    setInterval: (fn, ms) => { const h = { fn, ms, unref() {} }; tIntervals.push(h); return h },
    clearInterval: () => {},
  })
  vm.runInContext(code, tCtx)
  vm.runInContext('_on_welcome(); _on_search("#map/a")', tCtx)
  const tStrip = tDoc.body.children.find(n => n.dataset.keyButtons == 'nav-strip')
  const tClasses = () => tStrip.children.map(b => [b.dataset.key, b.className ?? ''])
  const dim_ticker_idle = tClasses()
  tWin.__items = [{ id: 'e1', editing: true }]
  tIntervals[0].fn()
  const dim_ticker_open = tClasses()
  tWin.__items = [{ id: 'e1', editing: false }]
  tIntervals[0].fn()
  const dim_ticker_close = tClasses()
  // A WINDOW BESIDE THE ONE WITH THE FOCUS SHOWS NO BAR, on this same page (1000 by 800, the
  // desktop's strip; its glass gap between back and left at x 779, 22 px over the bottom), with
  // the page's clock, its timers and its channel to the app's other windows in the test's hand
  // (a tick comes every 200 ms).
  // - With the focus a press in the gap is the glass's: stopped.
  // - A WINDOW THAT LOSES THE FOCUS TO ANYTHING ELSE KEEPS ITS BAR: the blur moves nothing, nor
  //   do two seconds of ticks after it; the glass still takes its presses, and three more ticks
  //   write the root's class not once.
  // - ANOTHER WINDOW OF THE APP THAT GOT THE FOCUS takes the bar away at once: its word heard
  //   without the focus (no tick); there the same press is the page's: nothing stopped, nothing
  //   prevented. Heard 100 ms before this window's own loss, at the loss; heard 400 ms before
  //   it, not, and not in the two seconds after either.
  // - The focus comes back in the middle of that press: the bar stays away over the focus's
  //   timer and three ticks, since it would stand under the press; after the release the next
  //   tick brings it back, and the glass takes its presses again.
  // - IT IS BACK 50 ms AFTER THE FOCUS, by a timer, not at the focus and not only at the next
  //   tick: still away at the focus and 40 ms on, back at 60 ms with no tick between. NOTHING
  //   ELSE BRINGS IT BACK SOONER: a tick 1 ms after the focus, and another window's word right
  //   after that tick, leave it away, and it is back at the 50th ms (the code review of
  //   2026-11-28). Where no event tells of the focus (a phone) a tick brings it back.
  // - A WORD HEARD BEFORE THIS WINDOW'S OWN FOCUS COUNTS NO MORE: away at the other window's
  //   word, the focus back, and the focus lost again 60 ms on (to another workspace): the bar
  //   stays, over two ticks too (the same review).
  // - A PHONE OR A TABLET, where the system's focus stays with this window and the app alone says
  //   that another of its windows is in use, with no blur: the bar goes at the next tick, and
  //   comes back at the tick after the app says otherwise.
  // - This window says so itself at each focus it gets.
  // - Three ticks in a steady state write the root's class not once, with the focus or away.
  // - A controller disposed while its bar is away, the timer of its last focus still to come,
  //   leaves no class, no timer and a closed channel; one that starts in a window without the
  //   focus shows no bar from its start and says nothing, and a word that comes after its end
  //   moves nothing; one that starts in the window with the focus says so once (the same
  //   review: a window opened beside another had the focus before its controller was there)
  const tUnder = new FakeNode('div')
  const tPress = (type, more = {}) => (ev => [ev.prevented, ev.stopped])(tDoc.fire(type, { target: tUnder, clientX: 779, clientY: 800 - 22, ...more }))
  const tAway = () => tDoc.documentElement.classList.contains('key-buttons-away')
  const tPointer = { pointerType: 'mouse', isPrimary: true }
  // (the window's timers: each runs once the clock has passed its time, before a tick)
  const tTimers = new Map()
  let tTimerId = 0
  tWin.setTimeout = (fn, ms) => { tTimers.set(++tTimerId, { fn, at: tNow + ms }); return tTimerId }
  tWin.clearTimeout = id => void tTimers.delete(id)
  const tDue = () => { for (const [id, timer] of [...tTimers]) if (timer.at <= tNow) { tTimers.delete(id); timer.fn() } }
  const tTick = (times = 1) => { const seen = []; for (let n = 0; n < times; n++) { tNow += 200; tDue(); tIntervals[0].fn(); seen.push(tAway()) } return seen }
  // (`ms` on, with no tick: only a timer that is due runs; and a tick with no time passed)
  const tPass = ms => { tNow += ms; tDue(); return tAway() }
  const tTickNow = () => { tIntervals[0].fn(); return tAway() }
  // (the system's focus, as document.hasFocus tells it: lost and got with the window's events)
  let tSystem = true
  tDoc.hasFocus = () => tSystem
  const tFocus = has => { tSystem = tWin._focused = has; tWin.fire(has ? 'focus' : 'blur'); return tAway() }
  // (the app's state changed with no event of the window's, as on a phone: the system's focus stays)
  const tQuiet = has => { tWin._focused = has; return tAway() }
  // (another window's word that it got the focus, `before` ms before what follows)
  const tChannel = tChannels[tChannels.length - 1]
  const tTold = (before = 0) => { tChannel.onmessage({ data: { focus: true } }); tNow += before; return tAway() }
  const tRoot = tDoc.documentElement
  let tRootClass = tRoot.className, tRootWrites = 0
  Object.defineProperty(tRoot, 'className', { get: () => tRootClass, set: value => { tRootWrites++; tRootClass = value } })
  const tSteady = () => { const before = tRootWrites; tTick(3); return tRootWrites - before }
  const tClick = () => [tPress('pointerdown', tPointer), tPress('pointerup', tPointer), tPress('click', { detail: 1, pointerType: 'mouse' })]
  const tBack = () => [tFocus(true), ...tTick(1)]
  const away_run = []
  away_run.push(tAway(), tClick())
  away_run.push(tFocus(false), tTick(10).includes(true), tClick(), tSteady(), tBack())
  away_run.push([tFocus(false), tTold()], [tPress('pointerdown', tPointer), tPress('mousedown')])
  away_run.push(tFocus(true), tTick(3), [tPress('pointerup', tPointer), tPress('click', { detail: 1, pointerType: 'mouse' })])
  away_run.push(tTick(1), tClick(), tSteady())
  away_run.push([tTold(100), tFocus(false)], tSteady(), tBack())
  away_run.push([tTold(400), tFocus(false), tTick(10).includes(true)], tBack())
  away_run.push([tFocus(false), tTold(), ...tTick(1), tFocus(true), tPass(40), tPass(20)], tSteady())
  away_run.push([tFocus(false), tTold(), tFocus(true), tPass(1), tTickNow(), tTold(), tPass(48), tPass(1)], tSteady())
  away_run.push([tFocus(false), tTold(), tFocus(true), tPass(60), tFocus(false), tTick(2).includes(true)], tBack())
  away_run.push([tFocus(false), tTold(), tQuiet(true), tPass(150), ...tTick(1)])
  away_run.push(tBack(), [tQuiet(false), ...tTick(1), tQuiet(true), ...tTick(1)])
  const tPosted = tChannel.posted.length
  away_run.push(tBack(), [tChannel.name, tChannel.posted.length - tPosted, tChannel.posted[0]])
  away_run.push([tFocus(false), tTold(), tFocus(true)], tTimers.size)
  tWin._key_buttons.dispose()
  away_run.push(tAway(), tTimers.size, tChannel.closed === true)
  tSystem = tWin._focused = false
  vm.runInContext('_on_welcome()', tCtx)
  away_run.push(tAway(), tChannels.length)
  tWin._key_buttons.dispose()
  away_run.push(tAway(), (tChannels[1].onmessage({ data: { focus: true } }), tAway()))
  tSystem = tWin._focused = true
  vm.runInContext('_on_welcome()', tCtx)
  away_run.push(tAway(), tChannels.length, tChannels[2].posted, tChannels[1].posted)
  tWin._key_buttons.dispose()
  check('away: with the focus the glass stops a press in its gap; a window that loses the focus to anything else keeps its bar, over two seconds of ticks too, its glass still stops presses and a steady state writes the root\'s class not once; another window\'s word that it got the focus takes the bar away at once, and there the press is the page\'s; the focus back in the middle of a press does not bring the bar under it; after the release a tick does, and the glass stops presses again; the word counts at a loss 100 ms after it and not at one 400 ms after it; the bar is back 50 ms after the focus by a timer, with no tick between, and a tick or another window\'s word inside that time does not bring it back; a word heard before this window\'s own focus does not count at its next loss; the bar is back at a tick where no event told of the focus; on a phone, the system\'s focus kept and the app saying that another window is in use, the bar goes at the next tick and is back at the tick after the app says otherwise; this window says so at its own focus; a controller disposed while away, a focus\'s timer still to come, leaves no class, no timer and a closed channel; one that starts in a window without the focus has the bar away from its start and says nothing, and a word after its end moves nothing; one that starts in the window with the focus says so once',
    away_run,
    [false, [[0, 1], [0, 0], [1, 1]],
      false, false, [[0, 1], [0, 0], [1, 1]], 0, [false, false],
      [false, true], [[0, 0], [0, 0]],
      true, [true, true, true], [[0, 0], [0, 0]],
      [false], [[0, 1], [0, 0], [1, 1]], 0,
      [false, true], 0, [true, false],
      [false, false, false], [false, false],
      [false, true, true, true, true, false], 0,
      [false, true, true, true, true, true, true, false], 0,
      [false, true, true, false, false, false], [false, false],
      [false, true, true, true, false],
      [false, false], [false, true, true, false],
      [false, false], ['mindpage_key_buttons_focus', 1, { focus: true }],
      [false, true, true], 1,
      false, 0, true,
      true, 2,
      false, false,
      false, 3, [{ focus: true }], []])
  // phone's main row (`bar`) is untouched by an open edit and still dispatches directly to the focused editor
  pointer.matches = true
  pointer.fire('change')
  win.__items = [{ id: 'e1', editing: true }]
  focus(editor)
  const phone_bar_while_editing = bar_classes()
  page.body.got.length = editor.got.length = 0
  bar_now_edit.children.find(b => b.dataset.key == 'left').fire('click')
  bar_now_edit.children.find(b => b.dataset.key == 'create').fire('click')
  const phone_bar_sent_while_editing = [got(page.body), got(editor)]
  delete win.__items
  open.items = []
  blur()
  page.body.got.length = editor.got.length = box.got.length = 0
  log.length = 0
  check('desktop strip: seven buttons in order with group leads, arrows alone lit or dimmed (top, back and create never carry valid or dim), reload hidden on a keyboard device and shown on a phone',
    [strip_order_leads, non_arrows_all, non_arrows_down, non_arrows_empty, reload_desktop, reload_phone],
    [[['top', '1'], ['back', null], ['left', '1'], ['up', null], ['down', null], ['right', null], ['create', '1']],
      [['top', ''], ['back', ''], ['create', '']],
      [['top', ''], ['back', ''], ['create', '']],
      [['top', ''], ['back', ''], ['create', '']],
      [true, 'key-buttons-reload'],
      [false, 'key-buttons-reload']])
  check('desktop strip clicks & editing guard: top and back dispatch via key_buttons_target even while an item is editing (editor, MindBox, body); arrows and create dispatch from body and send nothing while any item is editing (including saving), resuming once closed; falls back to _items when __items absent, and read_nav honors __item(id).danglingTags',
    [v2('[...KEY_BUTTONS_SCROLL_NAMES]'), strip_action_clicks, edit_blocked, edit_scroll_editor, edit_scroll_box, edit_scroll_body, after_edit, fallback_editing, fallback_clean, read_dangling, read_live],
    [['top', 'back'],
      [['top', [], told(events('top')), 1, 1], ['back', [], told(events('back')), 1, 1], ['create', told(events('create')), [], 1, 1]],
      [[], [], [['left', 1, 1], ['up', 1, 1], ['down', 1, 1], ['right', 1, 1], ['create', 1, 1]], true],
      [['top', [], told(events('top')), 1, 1], ['back', [], told(events('back')), 1, 1]],
      [['top', [], told(events('top')), 1, 1], ['back', [], told(events('back')), 1, 1]],
      [['top', told(events('top')), 1, 1], ['back', told(events('back')), 1, 1]],
      [false, [['top', 1, told(events('top'))], ['back', 1, told(events('back'))], ['create', 1, told(events('create'))], ['up', 1, told(events('up'))]]],
      true, false,
      { left: false, up: false, down: false, right: false },
      { left: false, up: false, down: true, right: false }])
  const strip_cls = (t, b, l, u, d, r, c) => [['top', t], ['back', b], ['left', l], ['up', u], ['down', d], ['right', r], ['create', c]]
  const bar_cls = (t, b, c, l, u, d, r) => [['top', t], ['back', b], ['create', c], ['left', l], ['up', u], ['down', d], ['right', r]]
  check('desktop strip editing dim: while any item is editing, the four arrows and create carry dim while top and back stay plain; closing restores arrows by target and create plain via focus, item-change (also on empty box), 15 s tick and 200 ms ticker; phone bar is untouched by an open edit',
    [dim_idle, dim_while_editing, dim_search_while_editing, dim_after_blur, dim_empty_editing, dim_empty_after_item_change, dim_via_task_open, dim_via_task_close, dim_ticker_idle, dim_ticker_open, dim_ticker_close, phone_bar_while_editing, phone_bar_sent_while_editing],
    [strip_cls('', '', 'valid', 'valid', 'valid', 'valid', ''),
      strip_cls('', '', 'dim', 'dim', 'dim', 'dim', 'dim'),
      strip_cls('', '', 'dim', 'dim', 'dim', 'dim', 'dim'),
      strip_cls('', '', 'dim', 'dim', 'valid', 'dim', ''),
      strip_cls('', '', 'dim', 'dim', 'dim', 'dim', 'dim'),
      [strip_cls('', '', 'dim', 'dim', 'dim', 'dim', ''), 0],
      strip_cls('', '', 'dim', 'dim', 'dim', 'dim', 'dim'),
      strip_cls('', '', 'valid', 'valid', 'valid', 'valid', ''),
      strip_cls('', '', 'valid', 'valid', 'valid', 'valid', ''),
      strip_cls('', '', 'dim', 'dim', 'dim', 'dim', 'dim'),
      strip_cls('', '', 'valid', 'valid', 'valid', 'valid', ''),
      bar_cls('', '', '', 'valid', 'valid', 'valid', 'valid'),
      [[], [...told(events('left')), ...told(events('create'))]]])
  const strip_expect = (l, u, d, r) => ({
    shown: true,
    reload_hidden: true,
    strip: [['top', '1', false, ''], ['back', null, false, ''], ['left', '1', false, l], ['up', null, false, u], ['down', null, false, d], ['right', null, false, r], ['create', '1', false, '']],
  })
  check('nav live: valid arrows green and invalid dim on mobile and desktop strip; desktop shows right piece at >= 480 px and merges below 480 px; dim arrows still dispatch on body even with MindBox focused; phone keeps full-width strip and hides it under keyboard; item changes restart 150 ms wait; empty schedules none; _labels skips other roots; reconcile reads textarea-mindbox (ZWSP stripped) and keeps shape without reload',
    [desk_all, desk_narrow, desk_wide, desk_down, sent_dim, desk_up, desk_up_horiz, mob_b, mob_dim_sent, mob_kbd_bg, mob_back_bg, mob_all, burst, after_burst, empty_state, via_labels, from_box],
    [[strip_expect('valid', 'valid', 'valid', 'valid'), false, 'key-buttons-bg desktop split'],
      'key-buttons-bg desktop',
      'key-buttons-bg desktop split',
      strip_expect('dim', 'dim', 'valid', 'dim'),
      [['keydown ArrowUp', 'keyup ArrowUp', 'keydown ArrowRight', 'keyup ArrowRight'], 0, 1, 1, 1, 1],
      strip_expect('dim', 'valid', 'dim', 'dim'),
      strip_expect('valid', 'valid', 'dim', 'valid'),
      [[['left', 'valid'], ['up', 'valid'], ['down', 'dim'], ['right', 'valid']], ['', '', ''], true, 'key-buttons-reload', false, 'key-buttons-bg'],
      ['keydown ArrowDown', 'keyup ArrowDown'],
      [true, true],
      [false, false, 'key-buttons-bg'],
      [['left', 'valid'], ['up', 'valid'], ['down', 'valid'], ['right', 'valid']],
      [2, 150, [['left', 'valid'], ['up', 'valid'], ['down', 'valid'], ['right', 'valid']]],
      [['left', 'dim'], ['up', 'valid'], ['down', 'valid'], ['right', 'dim']],
      [strip_expect('dim', 'dim', 'dim', 'dim'), [['left', 'dim'], ['up', 'dim'], ['down', 'dim'], ['right', 'dim']], false, 'key-buttons-bg desktop split', 0],
      [[['left', 'dim'], ['up', 'dim'], ['down', 'valid'], ['right', 'dim']], 0],
      [false, 'key-buttons-bg desktop split', ['', '', 'valid', 'valid', 'valid', 'valid', ''], {}]])
}
// ---- glass click rejection over the fake page: press-start gesture state, button rects, cancel, dispose ----
{
  const glass_events = ['mousedown', 'click', 'dblclick', 'auxclick', 'contextmenu', 'pointerdown', 'touchstart', 'touchend', 'pointerup', 'pointercancel', 'touchcancel']
  const counts = () => glass_events.map(t => (page.listeners[t] ?? []).length)
  const no_scroll_listeners = [(page.listeners.wheel ?? []).length, (page.listeners.touchmove ?? []).length]
  const prev_pointer = pointer.matches
  win.innerWidth = 1000
  win.innerHeight = 600
  pointer.matches = false
  viewport.fire('resize')
  const under = new FakeNode('div')
  const nav_strip_el = parts('nav-strip')[0]
  const left_btn = nav_strip_el.children.find(b => b.dataset.key == 'left')
  const up_btn = nav_strip_el.children.find(b => b.dataset.key == 'up')
  // real bounding rects on vw=1000, vh=600 (right glass piece x 660..1000, dy 0..44 => y 556..600;
  // buttons bottom 10..34 => y 566..590, centre dy=22):
  // back 704..728, 18 px group gap 728..746 (midpoint x=737), left 746..770 (centre x=758),
  // 6 px button gap 770..776 (midpoint x=773), up 776..800 (centre x=788), ..., sparkle 962..986 (centre x=974)
  left_btn.getBoundingClientRect = () => ({ left: 746, right: 770, top: 566, bottom: 590, width: 24, height: 24 })
  up_btn.getBoundingClientRect = () => ({ left: 776, right: 800, top: 566, bottom: 590, width: 24, height: 24 })
  const sparkle_el = Object.assign(new FakeNode('button'), { className: 'vault-sparkle' })
  // the sparkle's own box on this page (24 px, right 14, bottom 10): x 962..986, y 566..590
  sparkle_el.getBoundingClientRect = () => ({ left: 962, right: 986, top: 566, bottom: 590, width: 24, height: 24 })
  const menu_el = Object.assign(new FakeNode('div'), { className: 'vault-sparkle-menu' })
  const menu_item = menu_el.appendChild(new FakeNode('button')) // a press on it is the menu's, by its ancestor
  const fire_doc = (type, target, x, dy, more = {}) => {
    const touch = type == 'touchstart' || type == 'touchend' || type == 'touchcancel'
    const coords = touch
      ? { touches: type == 'touchend' ? [] : [{ clientX: x, clientY: 600 - dy }], changedTouches: [{ clientX: x, clientY: 600 - dy }] }
      : { clientX: x, clientY: 600 - dy }
    const ev = page.fire(type, { target, ...coords, ...more })
    return [ev.prevented, ev.stopped]
  }
  // 1. Mouse press starting on bare glass in the 18 px group gap between back and left (x=737, dy=22)
  //    blocks the entire gesture (mousedown..contextmenu)
  const on_glass = [
    fire_doc('pointerdown', under, 737, 22, { pointerType: 'mouse', isPrimary: true }),
    fire_doc('mousedown', under, 737, 22),
    fire_doc('pointerup', under, 737, 22, { pointerType: 'mouse', isPrimary: true }),
    fire_doc('click', under, 737, 22, { detail: 1, pointerType: 'mouse' }),
    fire_doc('dblclick', under, 737, 22, { detail: 2 }),
    fire_doc('auxclick', under, 737, 22, { detail: 1 }),
    fire_doc('contextmenu', under, 737, 22),
  ]
  // 2. Desktop edge crossing across the 44 px top edge of the right piece (at x=737, back..left gap):
  //    press on glass at dy=43, release off glass at dy=45 still blocks click;
  //    reverse (press off glass at dy=45, release on glass at dy=43) delivers both mousedown and click
  const edge_in_to_out = [
    fire_doc('pointerdown', under, 737, 43, { pointerType: 'mouse', isPrimary: true }),
    fire_doc('mousedown', under, 737, 43),
    fire_doc('pointerup', under, 737, 45, { pointerType: 'mouse', isPrimary: true }),
    fire_doc('click', under, 737, 45, { detail: 1, pointerType: 'mouse' }),
  ]
  const edge_out_to_in = [
    fire_doc('pointerdown', under, 737, 45, { pointerType: 'mouse', isPrimary: true }),
    fire_doc('mousedown', under, 737, 45),
    fire_doc('pointerup', under, 737, 43, { pointerType: 'mouse', isPrimary: true }),
    fire_doc('click', under, 737, 43, { detail: 1, pointerType: 'mouse' }),
  ]
  // 3. Touch gap retargeting: tap in the 6 px gap between left and up (x=773, dy=22) with target snapped
  //    to up_btn, and compatibility mousedown/click snapped to up_btn's centre (x=788, dy=22): all blocked
  //    and button does not fire
  page.body.got.length = 0
  const touch_gap = [
    fire_doc('pointerdown', up_btn, 773, 22, { pointerType: 'touch', isPrimary: true }),
    fire_doc('touchstart', up_btn, 773, 22),
    fire_doc('pointerup', up_btn, 773, 22, { pointerType: 'touch', isPrimary: true }),
    fire_doc('touchend', up_btn, 773, 22),
    fire_doc('mousedown', up_btn, 788, 22),
    fire_doc('click', up_btn, 788, 22, { detail: 1, pointerType: 'touch' }),
  ]
  up_btn.fire('click', { detail: 1, pointerType: 'touch' }) // even if reached directly, own_click_ok rejects it
  const touch_gap_keys = got(page.body)
  // 4. Touch inside left_btn rect (centre x=758, dy=22): not rejected, and left_btn fires (while up_btn does not)
  const touch_btn = [
    fire_doc('pointerdown', left_btn, 758, 22, { pointerType: 'touch', isPrimary: true }),
    fire_doc('touchstart', left_btn, 758, 22),
    fire_doc('pointerup', left_btn, 758, 22, { pointerType: 'touch', isPrimary: true }),
    fire_doc('touchend', left_btn, 758, 22),
    fire_doc('mousedown', left_btn, 758, 22),
    fire_doc('click', left_btn, 758, 22, { detail: 1, pointerType: 'touch' }),
  ]
  up_btn.fire('click', { detail: 1, pointerType: 'touch' }) // wrong button: must not fire
  left_btn.fire('click', { detail: 1, pointerType: 'touch' }) // started inside left_btn: fires!
  const touch_btn_keys = got(page.body)
  page.body.got.length = 0
  // 5. Cancelled gesture (scroll begins on bare glass in back..left gap x=737, dy=22 -> pointercancel)
  //    resets state so next independent click off glass (x=737, dy=45) passes
  fire_doc('pointerdown', under, 737, 22, { pointerType: 'touch', isPrimary: true })
  const cancel_touchstart = fire_doc('touchstart', under, 737, 22)
  fire_doc('pointercancel', under, 0, 600, { pointerType: 'touch', isPrimary: true })
  const after_cancel_click = fire_doc('click', under, 737, 45, { detail: 1 })
  // 6. Bare glass under the sparkle's place (x=974, dy=22) is rejected whether a sparkle shows or not;
  //    bare page target inside left_btn's square box (x=758, dy=22, outside the circle) is rejected;
  //    bypasses: old lower-left place (x=20, dy=22), left of the piece on its shadow (x=655, dy=22),
  //    above the row on its shadow (x=737, dy=48), own button rect (left_btn at x=758, dy=22),
  //    #vault sparkle (x=974, dy=22), and #vault menu over the right glass piece (x=737, dy=22),
  //    the menu itself and a button inside it
  fire_doc('pointerdown', under, 974, 22, { pointerType: 'mouse', isPrimary: true })
  const on_sparkle_glass = fire_doc('click', under, 974, 22, { detail: 1, pointerType: 'mouse' })
  fire_doc('pointerdown', under, 758, 22, { pointerType: 'mouse', isPrimary: true })
  const corner_glass = fire_doc('click', under, 758, 22, { detail: 1, pointerType: 'mouse' })
  const click_gesture = (target, x, dy) => {
    fire_doc('pointerdown', target, x, dy, { pointerType: 'mouse', isPrimary: true })
    fire_doc('pointerup', target, x, dy, { pointerType: 'mouse', isPrimary: true })
    return fire_doc('click', target, x, dy, { detail: 1, pointerType: 'mouse' })
  }
  const bypasses = [
    click_gesture(under, 20, 22), // old lower-left place: no glass there now
    click_gesture(under, 655, 22), // left of the right piece (on outer shadow)
    click_gesture(under, 737, 48), // above the row (on outer shadow)
    click_gesture(left_btn, 758, 22), // inside own button rect (left_btn centre)
    click_gesture(sparkle_el, 974, 22), // #vault sparkle over the right glass piece
    click_gesture(menu_el, 737, 22), // #vault menu over the right glass piece
    click_gesture(menu_item, 737, 22), // a button inside that menu
  ]
  // 7. A touch in the gap beside the sparkle that the browser adjusts onto it (x=961, one pixel
  //    left of its box 962..986, over the right glass piece, dy=22) is a press on the glass, as a
  //    tap between two buttons is: its events are stopped, and the compatibility mousedown and
  //    click prevented too; only its pointerup passes (the release is recorded, nothing more).
  //    A tap at the sparkle's centre (x=974, dy=22) is the sparkle's
  const touch_tap = (target, x, mx) => [
    fire_doc('pointerdown', target, x, 22, { pointerType: 'touch', isPrimary: true }),
    fire_doc('touchstart', target, x, 22),
    fire_doc('pointerup', target, x, 22, { pointerType: 'touch', isPrimary: true }),
    fire_doc('touchend', target, x, 22),
    fire_doc('mousedown', target, mx, 22),
    fire_doc('click', target, mx, 22, { detail: 1, pointerType: 'touch' }),
  ]
  const sparkle_gap = touch_tap(sparkle_el, 961, 974)
  const sparkle_centre = touch_tap(sparkle_el, 974, 974)
  // 8. Events made by code (`isTrusted` false, no `detail`: the app's keyboard shortcuts toggle and
  //    navigate through clicks and mousedowns they dispatch) pass after a rejected physical press
  //    in the back..left gap (x=737, dy=22) and leave its record alone: that press's own late click
  //    is still stopped, and the next real press above the glass (x=737, dy=65) is judged afresh.
  //    After a rejected touch that brings no mouse events of its own, a mousedown made by code is
  //    not taken for that touch's. An own button's click made by code fires whatever the last press was
  click_gesture(under, 737, 22)
  const by_code = [
    fire_doc('click', under, 0, 600, { isTrusted: false }),
    fire_doc('click', under, 0, 600, { isTrusted: false }),
    fire_doc('mousedown', under, 0, 600, { isTrusted: false }),
  ]
  const late_click = fire_doc('click', under, 737, 22, { detail: 1, pointerType: 'mouse' })
  const next_press = click_gesture(under, 737, 65) // above the row, off glass
  fire_doc('pointerdown', under, 737, 22, { pointerType: 'touch', isPrimary: true })
  fire_doc('touchstart', under, 737, 22)
  fire_doc('pointerup', under, 737, 22, { pointerType: 'touch', isPrimary: true })
  fire_doc('touchend', under, 737, 22)
  const code_mousedown_after_touch = fire_doc('mousedown', under, 0, 600, { isTrusted: false })
  page.body.got.length = 0
  left_btn.fire('click', { isTrusted: false })
  const code_click_keys = got(page.body)
  page.body.got.length = 0
  win._modal_visible = () => true
  const under_modal = click_gesture(under, 737, 22)
  delete win._modal_visible
  delete left_btn.getBoundingClientRect
  delete up_btn.getBoundingClientRect
  const before_dispose = counts()
  log.length = 0
  items['#key_buttons'] = { id: 'other-id' }
  v2('_on_item_change("keys-id")')
  const after_dispose = counts()
  check('glass rejection: press-start decision blocks rejected gestures across mouse/touch/retargeted gap/edge crossing on the right piece, admits button rects/sparkle/menu/modal/lower-left/off-glass starts, resets on cancel, keeps wheel/touchmove unattached, and cleans up on dispose',
    [before_dispose, no_scroll_listeners, on_glass, edge_in_to_out, edge_out_to_in, touch_gap, touch_gap_keys, touch_btn, touch_btn_keys, cancel_touchstart, after_cancel_click, on_sparkle_glass, corner_glass, bypasses, under_modal, after_dispose],
    [[1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [0, 0],
      [[0, 1], [1, 1], [0, 0], [1, 1], [1, 1], [1, 1], [1, 1]],
      [[0, 1], [1, 1], [0, 0], [1, 1]],
      [[0, 0], [0, 0], [0, 0], [0, 0]],
      [[0, 1], [0, 1], [0, 0], [0, 1], [1, 1], [1, 1]],
      [],
      [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
      ['keydown ArrowLeft', 'keyup ArrowLeft'],
      [0, 1], [0, 0],
      [1, 1], [1, 1],
      [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
      [0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]])
  check('glass rejection: a touch the browser adjusts onto the sparkle from the gap beside it is a press on the glass; a tap inside its box is the sparkle\'s',
    [sparkle_gap, sparkle_centre],
    [[[0, 1], [0, 1], [0, 0], [0, 1], [1, 1], [1, 1]], [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]])
  check('glass rejection: events made by code pass after a rejected press and leave its record alone; an own button\'s click made by code fires',
    [by_code, late_click, next_press, code_mousedown_after_touch, code_click_keys],
    [[[0, 0], [0, 0], [0, 0]], [1, 1], [0, 0], [0, 0], ['keydown ArrowLeft', 'keyup ArrowLeft']])
  win.innerWidth = 390
  win.innerHeight = 800
  pointer.matches = prev_pointer
}
check('controller: the item renamed, its code kept, takes its rows and its button away', [log, parts('backdrop').length, parts('bar').length, parts('keyboard').length, parts('reload').length, parts('reset').length, parts('nav-strip').length, parts('nav-vertical').length, parts('nav-horizontal').length, parts('style').length, listening(), v2('typeof window._key_buttons')], [['-backdrop', '-bar', '-keyboard', '-reload', '-reset', '-nav-strip', '-guests', '-pill', '-style'], 0, 0, 0, 0, 0, 0, 0, 0, 0, [0, 0, 0, 0, 0], 'undefined'])
items['#key_buttons'] = { id: 'keys-id' }
v2('_on_item_change("keys-id")')
check('controller: named #key_buttons again it draws again', [parts('backdrop').length, parts('bar').length, parts('keyboard').length, parts('reload').length, parts('nav-strip').length, parts('nav-vertical').length, parts('nav-horizontal').length], [1, 1, 1, 1, 1, 0, 0])
log.length = 0
tasks.key_buttons._on_cancel() // the app, at the task's next run after the item's deletion
check('controller: the item\'s deletion removes the rows, their style and the listeners at the task\'s cancel, and its task then ends',
  [log, parts('backdrop').length, parts('bar').length, parts('reload').length, parts('reset').length, parts('nav-strip').length, listening(), tasks.key_buttons.fn()], [['-backdrop', '-bar', '-keyboard', '-reload', '-reset', '-nav-strip', '-guests', '-pill', '-style'], 0, 0, 0, 0, 0, [0, 0, 0, 0, 0], null])

// ---- the caret's scroll, switched on in the table: once for each opening of the keyboard ---------
{
  calm()
  log.length = 0
  const own = {}
  const run = evaluation(9, 'keys-id', own, turned('caret_clear', true))
  run('_on_welcome()')
  const looks = () => log.filter(entry => entry == 'task key_buttons_caret').length
  const resize = height => { viewport.height = height; viewport.fire('resize') }
  focus(editor)
  caret.line = low
  resize(464)
  const asked = [looks(), own.key_buttons_caret.delay, own.key_buttons_caret.repeat, [...scrolled]]
  resize(460)
  resize(464)
  const put_off = [looks(), [...scrolled]]
  own.key_buttons_caret.fn()
  const first = [...scrolled]
  resize(450)
  resize(464)
  viewport.fire('scroll')
  page.fire('focusin')
  own.key_buttons_caret.fn() // even the same look run again
  check('once: a keyboard that opens under a focused editor asks for ONE look, put off while the view still changes; the look scrolls the covered line clear, and no later event of that opening looks or scrolls again, the line still covered or not',
    [asked, put_off, first, looks(), scrolled], [[1, 150, undefined, []], [3, []], [[0, 296]], 3, [[0, 296]]])
  resize(800)
  resize(464)
  own.key_buttons_caret.fn()
  const again = [looks(), [...scrolled]]
  resize(800)
  caret.line = { top: 100, bottom: 120 }
  resize(464)
  own.key_buttons_caret.fn() // the line is clear: nothing to do, and the opening is used all the same
  caret.line = low
  resize(450)
  resize(464)
  const used = [looks(), scrolled.length]
  resize(800)
  resize(464)
  resize(800)
  own.key_buttons_caret.fn() // the keyboard closed before its look: nothing, and nothing used
  const closed = [looks(), scrolled.length]
  resize(464)
  own.key_buttons_caret.fn()
  check('once: the keyboard closed and opened again gets one more look; an opening whose look found the line clear is used all the same; a look that comes after the keyboard closed does nothing',
    [again, used, closed, looks(), scrolled], [[4, [[0, 296], [0, 296]]], [5, 2], [6, 2], 7, [[0, 296], [0, 296], [0, 296]]])
  blur(own)
  pointer.matches = false
  resize(800)
  focus(editor)
  resize(464)
  pointer.matches = true
  check('once: never on a desktop', [looks(), scrolled.length], [7, 3])
  resize(800)
  focus(other) // a field that takes text, and is no editor of the app
  resize(464)
  own.key_buttons_caret.fn()
  resize(800)
  focus(editor)
  caret.line = null // no backdrop to measure in
  resize(464)
  own.key_buttons_caret.fn()
  check('once: a look moves nothing where the focus is in no editor of the app, or where nothing can be measured', [looks(), scrolled.length], [9, 3])
  run('window._key_buttons.dispose()')
}

// ---- a part's switch turned in the table: the code with that one switch turned, over the same page
const scene = source => { // a touch device, an editor focused with its caret low, and the keyboard coming up
  calm()
  const own = {}
  const run = evaluation(9, 'keys-id', own, source)
  run('_on_welcome()')
  focus(editor)
  caret.line = low
  viewport.height = 464
  viewport.fire('resize')
  own.key_buttons_caret?.fn() // the one look, where the part asked for it
  const seen = { rows: [parts('bar')[0].hidden, parts('keyboard')[0].hidden, parts('keyboard')[0].children.length], scrolled: [...scrolled], look: 'key_buttons_caret' in own, reload: parts('reload').map(node => node.hidden), listening: listening() }
  run('window._key_buttons.dispose()')
  return seen
}
const whole = scene(code)
check('parts: as the table has them, the keyboard brings its row and the caret\'s line is left where it is',
  whole, { rows: [true, false, 8], scrolled: [], look: false, reload: [true], listening: [1, 1, 1, 1, 1] })
check('parts: without the reload button none is drawn', scene(turned('reload_button', false)), { ...whole, reload: [] })
check('parts: without the keyboard\'s row nothing shows above the keyboard (the main row hides as before)', scene(turned('keyboard_row', false)), { ...whole, rows: [true, true, 0] })
check('parts: with the caret\'s scroll switched on, the keyboard\'s opening gets its one look and the covered line is scrolled clear', scene(turned('caret_clear', true)), { ...whole, scrolled: [[0, 296]], look: true })
check('parts: with the caret\'s scroll on and no row above the keyboard, the line is cleared of the keyboard alone',
  scene(turned('caret_clear', true).replace('  keyboard_row: true,', '  keyboard_row: false,')), { ...whole, rows: [true, true, 0], scrolled: [[0, 264]], look: true })
calm()

// ---- the item ----------------------------------------------------------------------------------
const prose = item.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
check('item: its label, its code as an embed of key_buttons.js, and the welcome and listener tags (app special tags only, so an install pulls in no other item)',
  [prose.match(/(?:^|\s)#[\w/]+/g).map(tag => tag.trim()), /\n```js_removed:key_buttons\.js\n\/\/ key_buttons\.js\n```\n/.test(item), /<</.test(item), /\n#_welcome #_listen\n$/.test(item)],
  [['#key_buttons', '#_welcome', '#_listen'], true, false, true])

// ---- a controller whose code is no longer the item's: the task retires it --------------------------
{
  calm()
  const own = {}
  const run = evaluation(5, 'keys-id', own)
  run('_on_welcome()')
  const kept = [own.key_buttons.fn(), parts('bar').length, listening()] // a tick with the item as it was
  run.item.deephash = 6 // the item's text saved without this code: no hook of it runs, and its hash is another
  log.length = 0
  const retired = [own.key_buttons.fn(), [...log], ['backdrop', 'bar', 'keyboard', 'reload', 'nav-strip', 'style'].map(kind => parts(kind).length), listening(), run('typeof window._key_buttons')]
  log.length = 0
  check('stale: the task keeps a controller whose code is still the item\'s; once the item\'s hash is another (its code removed, or the app\'s #_debug tag put on it: no hook says so) the next run retires it: the rows, the button, the style and every listener go, the task ends, and a later run does nothing',
    [kept, retired, own.key_buttons.fn(), log], [[undefined, 1, [1, 1, 1, 1, 1]], [null, ['-backdrop', '-bar', '-keyboard', '-reload', '-reset', '-nav-strip', '-guests', '-pill', '-style'], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0], 'undefined'], null, []])
  const theirs = {}
  const gone = evaluation(7, 'keys-id', theirs)
  gone('_on_welcome()')
  Object.defineProperty(gone.item, 'deephash', { get() { throw new Error('item keys-id is deleted') } })
  log.length = 0
  check('stale: a controller whose item can no longer be read (deleted, should the app not have cancelled its task) is retired the same way',
    [theirs.key_buttons.fn(), [...log], listening(), gone('typeof window._key_buttons')], [null, ['-backdrop', '-bar', '-keyboard', '-reload', '-reset', '-nav-strip', '-guests', '-pill', '-style'], [0, 0, 0, 0, 0], 'undefined'])
  log.length = 0
}

;(async () => {
  // ---- the reload: the app's own where there is one, and a question before every reload where there is none
  calm()
  const own = {}
  const run = evaluation(11, 'keys-id', own)
  run('_on_welcome()')
  const again = parts('reload').at(-1)
  const settled = () => new Promise(resolve => setImmediate(resolve)) // the reload is the page's own promise
  const press = async () => { again.fire('click'); await settled() }
  reloads.length = asked.length = 0
  win._reload = () => { asked.push('the app\'s own reload'); return Promise.resolve(true) }
  await press()
  delete win._reload // the released app from here on: it has no reload of its own
  check('reload: where the app has a reload of its own, a press asks for that and for nothing else: the item puts no question and reloads nothing itself', [asked, reloads], [['the app\'s own reload'], []])
  const question = run('KEY_BUTTONS_RELOAD_QUESTION')
  // what an item's handles show of the app, in two states. A draft its owner has just KEPT (the item's close
  // button, then Cancel in the app's question about the discard): the app has copied the draft into the item's
  // text by then, so the item and its editor on the page agree, and nothing is being saved. And a page with
  // nothing open
  const kept = { items: [{ id: 'i1', text: 'the draft', saving: false, editing: true }], fields: { 'textarea-i1': { value: 'the draft' } } }
  const clean = { items: [], fields: {} }
  const tried = []
  for (const [state, answer] of [[kept, false], [kept, undefined], [kept, true], [clean, false], [clean, true]]) {
    Object.assign(open, state)
    dialog.answer = answer
    reloads.length = asked.length = 0
    await press()
    tried.push([[...asked], [...reloads]])
  }
  check('reload: on an app without one of its own every press asks first, in the app\'s dialog, whatever the page shows of its items (a draft kept after its discard was cancelled reads as clean there, as a clean page does): only a confirmed question reloads; a cancelled one, and one closed some other way, do not',
    [question, tried], ['Reload and discard any unsaved changes?', [[[question], []], [[question], []], [[question], ['page']], [[question], []], [[question], ['page']]]])
  let answer = () => {} // (until the question is put: a press that puts none leaves nothing to answer)
  dialog.answer = () => new Promise(resolve => (answer = resolve))
  Object.assign(open, kept)
  reloads.length = asked.length = 0
  again.fire('click')
  again.fire('click')
  await settled()
  const while_open = [asked.length, [...reloads]]
  answer(true)
  await settled()
  check('reload: while its question is open a second press puts no second one; confirmed, the page reloads once', [while_open, asked.length, reloads], [[1, []], 1, ['page']])
  reloads.length = asked.length = 0
  again.fire('click')
  await settled()
  run('window._key_buttons.dispose()')
  answer(true)
  await settled()
  check('reload: a controller that is gone by the time of the answer reloads nothing', [asked.length, reloads], [1, []])
  Object.assign(open, clean)

  // ---- guests' part of the bar: geom, glass hit-testing, inline vs second floor, busy & dropped --
  {
    const g0 = v1('key_buttons_backdrop_geom(KEY_BUTTONS_LOOK, 0)')
    const g4 = v1('key_buttons_backdrop_geom(KEY_BUTTONS_LOOK, 4)')
    const g6 = v1('key_buttons_backdrop_geom(KEY_BUTTONS_LOOK, 6)')
    const css6 = v1('key_buttons_css(KEY_BUTTONS_LOOK, 6)')
    const frame6 = v1('key_buttons_backdrop_frame(KEY_BUTTONS_LOOK, 6)')
    check('guests geom & css: guest group widens split w_piece by n*24 + (n-1)*6 + 18 while keeping narrow-gap @media keyed on own piece (297 px)',
      [
        [g0.w_guests, g0.w_piece],
        [g4.w_guests, g4.w_piece],
        [g6.w_guests, g6.w_piece],
        css6.includes(`@media (max-width: ${g0.w_piece + look.reload.size + 1}px)`),
        css6.includes(`.key-buttons-guests { position: fixed; right: ${g0.w_piece - look.reload.left + look.group}px; bottom: ${look.reload.bottom}px;`),
        css6.includes(`.key-buttons-guests.floor { right: auto; left: ${look.reload.left}px; bottom: ${g0.h_row + look.reload.bottom}px }`),
        css6.includes(`.key-buttons-guests.floor.touch { left: ${touch_reload.left}px; bottom: ${look.size + 3 * look.bottom}px }`) &&
        css6.includes(`.key-buttons-guests.floor.touch.beside { left: ${touch_reload.left + look.size + look.gap}px }`) &&
        css6.includes(`.key-buttons-guests.floor.touch.spaced { left: ${touch_reload.left + look.size + look.group}px }`),
        css6.includes(`width: ${g6.w_piece}px; -webkit-clip-path: path('${g6.clip_split}')`),
        frame6.includes(`<path d="${g6.border_split}"`),
      ],
      [[0, 298], [132, 430], [192, 490], true, true, true, true, true, true])
    // third parameter `strip`: defaults to merge (480); widens narrow, strip paths, CSS clip, and frame SVG
    const gStripDef = v1('key_buttons_backdrop_geom(KEY_BUTTONS_LOOK, 0)')
    const gStripSmall = v1('key_buttons_backdrop_geom(KEY_BUTTONS_LOOK, 0, 400)')
    const gStrip532 = v1('key_buttons_backdrop_geom(KEY_BUTTONS_LOOK, 0, 532)')
    const cssStripDef = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0)')
    const cssStrip532 = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 532)')
    const frameStripDef = v1('key_buttons_backdrop_frame(KEY_BUTTONS_LOOK, 0)')
    const frameStrip532 = v1('key_buttons_backdrop_frame(KEY_BUTTONS_LOOK, 0, 532)')
    check('guests strip geom & frame: third parameter strip widens narrow, clip/shape/border strip paths, CSS clip, and frame strip SVG past merge (480 default)',
      [
        [gStripDef.narrow, gStripDef.clip_strip, gStripDef.shape_strip, gStripDef.border_strip],
        gStripSmall.narrow,
        [gStrip532.narrow, gStrip532.clip_strip, gStrip532.shape_strip, gStrip532.border_strip],
        cssStripDef.includes(`clip-path: path('${gStripDef.clip_strip}')`),
        cssStrip532.includes(`-webkit-clip-path: path('${gStrip532.clip_strip}'); clip-path: path('${gStrip532.clip_strip}')`),
        [
          frameStripDef.includes('<mask id="key-buttons-bg-out-strip" maskUnits="userSpaceOnUse" x="0" y="0" width="480"'),
          frameStripDef.includes(`<path d="${gStripDef.shape_strip}"`),
          frameStripDef.includes(`<path d="${gStripDef.border_strip}"`),
        ],
        [
          frameStrip532.includes('<mask id="key-buttons-bg-out-strip" maskUnits="userSpaceOnUse" x="0" y="0" width="532"'),
          frameStrip532.includes(`<path d="${gStrip532.shape_strip}"`),
          frameStrip532.includes(`<path d="${gStrip532.border_strip}"`),
        ],
      ],
      [
        [480, 'M 0 0 H 480 V 44 H 0 Z', 'M -36 36 H 516 V 116 H -36 Z', 'M 0 36.5 H 480'],
        480,
        [532, 'M 0 0 H 532 V 44 H 0 Z', 'M -36 36 H 568 V 116 H -36 Z', 'M 0 36.5 H 532'],
        true,
        true,
        [true, true, true],
        [true, true, true],
      ])
    const in_glass = (x, y, vw, vh, mode, guests, floor) =>
      v1('key_buttons_in_glass(__args.x, __args.y, __args.vw, __args.vh, __args.mode, false, KEY_BUTTONS_LOOK, __args.guests, __args.floor)', { x, y, vw, vh, mode, guests, floor })
    // vw=1000, vh=600: with 6 guests split extends from x=1000-490=510..1000 (without guests 702..1000);
    // second floor width=202 covers x<=202, dy in (44, 88] => y in [512, 556)
    check('guests in_glass: split piece includes guest extension (and group gap) only when guests > 0; second floor covers x<=floor, row < dy <= 2*row on desktop-strip and mobile',
      [
        in_glass(540, 578, 1000, 600, 'desktop-split', 0, 0),
        in_glass(540, 578, 1000, 600, 'desktop-split', 6, 0),
        in_glass(502, 578, 1000, 600, 'desktop-split', 6, 0),
        in_glass(100, 530, 500, 600, 'desktop-strip', 0, 0),
        in_glass(100, 530, 500, 600, 'desktop-strip', 0, 202),
        in_glass(203, 530, 500, 600, 'desktop-strip', 0, 202),
        in_glass(100, 511, 500, 600, 'desktop-strip', 0, 202),
        in_glass(100, 530, 390, 844, 'mobile', 0, 242),
        in_glass(243, 530, 390, 844, 'mobile', 0, 242),
        in_glass(100, 755, 390, 844, 'mobile', 0, 242), // dy=89 > 88
        in_glass(100, 756, 390, 844, 'mobile', 0, 242), // dy=88 <= 88
      ],
      [false, true, false, false, true, false, false, false, false, false, true])
    // second floor's rounded top-right corner (radius = look.reload.size / 2 = 12):
    // outer sliver is no glass, inside the arc and elsewhere on the floor are glass (desktop and phone)
    check('guests in_glass corner: second floor excludes the 12 px outer sliver of its top-right corner and includes points inside the arc and elsewhere on desktop and phone',
      [
        // desktop floor: vw=500, vh=600, floor=202, row=44, 2*row=88 -> arc centre (190, dy=76 -> y=524)
        in_glass(201, 513, 500, 600, 'desktop-strip', 0, 202), // outer sliver (11^2 + 11^2 = 242 > 144)
        in_glass(199, 515, 500, 600, 'desktop-strip', 0, 202), // outer sliver (9^2 + 9^2 = 162 > 144)
        in_glass(198, 516, 500, 600, 'desktop-strip', 0, 202), // inside arc (8^2 + 8^2 = 128 <= 144)
        in_glass(190, 512, 500, 600, 'desktop-strip', 0, 202), // arc top tangent
        in_glass(10, 513, 500, 600, 'desktop-strip', 0, 202),  // top-left of floor (unrounded)
        in_glass(100, 530, 500, 600, 'desktop-strip', 0, 202), // interior of floor
        // phone floor: vw=390, vh=844, floor=242, row=44, 2*row=88 -> arc centre (230, dy=76 -> y=768)
        in_glass(241, 757, 390, 844, 'mobile', 0, 242),        // outer sliver (11^2 + 11^2 = 242 > 144)
        in_glass(239, 759, 390, 844, 'mobile', 0, 242),        // outer sliver (9^2 + 9^2 = 162 > 144)
        in_glass(238, 760, 390, 844, 'mobile', 0, 242),        // inside arc (8^2 + 8^2 = 128 <= 144)
        in_glass(230, 756, 390, 844, 'mobile', 0, 242),        // arc top tangent
        in_glass(5, 757, 390, 844, 'mobile', 0, 242),          // top-left of floor (unrounded)
        in_glass(100, 778, 390, 844, 'mobile', 0, 242),        // interior of floor
      ],
      [false, false, true, true, true, true, false, false, true, true, true, true])

    // controller lifecycle for guests, inline vs floor vs phone touch vs keyboard-up, busy & dropped
    calm()
    const gWarns = []
    const gErrors = []
    let perfNow = 1000
    const gOwn = {}
    const gContext = vm.createContext({
      _this: {
        id: 'keys-id', deephash: 20,
        dispatch_task(name, fn, delay, repeat) { gOwn[name]?._on_cancel?.(); return (gOwn[name] = { fn, delay, repeat }) },
      },
      _item: label => items[label] ?? null,
      document: page,
      window: win,
      KeyboardEvent: FakeKey,
      Date: { now: () => clock.now },
      performance: { now: () => perfNow },
      console: { warn: m => gWarns.push(m), error: m => gErrors.push(m) },
    })
    vm.runInContext(code, gContext)
    win.innerWidth = 1000
    win.innerHeight = 800
    pointer.matches = false
    let takenCalls = 0
    let resolveAsync
    let asyncPending = false
    const pressed = []
    const makeSpecs = (n = 6) =>
      Array.from({ length: n }, (_, i) => ({
        name: ['up', 'down', 'agent', 'done', 'snooze', 'cancel'][i] ?? 'g' + i,
        title: 'Title ' + i,
        icon: 'M0 0h10',
        box: i == 2 ? 24 : undefined,
        fill: i == 2,
        color: i == 4 ? '#fa4' : '#fff',
        press: () => {
          pressed.push(i)
          if (i == 0) {
            if (asyncPending) return undefined
            asyncPending = true
            return new Promise(r => (resolveAsync = () => { asyncPending = false; r() }))
          }
          if (i == 1) return Promise.reject(new Error('async boom'))
          if (i == 2) throw new Error('sync boom')
        },
      }))
    // hand over BEFORE controller draws: key_buttons_create() calls self.guest() on creation
    win._key_buttons_guests = { buttons: makeSpecs(6), taken: () => takenCalls++ }
    vm.runInContext('_on_welcome()', gContext)
    const ctrl = win._key_buttons
    const gEl = parts('guests')[0]
    const gBg = parts('backdrop')[0]
    const gFloor = gBg.children.find(c => c.className == 'key-buttons-bg-floor')
    const gStyle = parts('style')[0]
    const gFrame = gBg.children.find(c => c.className == 'key-buttons-bg-frame')
    const stripDraw = () => [
      ctrl.guest_strip,
      gStyle.textContent.match(/clip-path: path\('(M 0 0 H \d+ V 44 H 0 Z)'\)/)?.[1] ?? null,
      gFrame.innerHTML.match(/<path d="(M 0 36\.5 H \d+)"/)?.[1] ?? null,
      gFrame.innerHTML.match(/<mask id="key-buttons-bg-out-strip"[^>]*width="(\d+)"/)?.[1] ?? null,
    ]
    const built = gEl.children.map(b => [b.dataset.guest, b.className ?? '', b.style.color, b.title, b.attrs['aria-label'], b.children[0].attrs.viewBox])
    const wideState = [takenCalls, gEl.hidden, gEl.className, gBg.className, ctrl.guest_count, ctrl.guest_floor, gFloor.style]
    const stripWide = stripDraw()
    // narrow desktop between merge (480) and w_piece(6) (490): switches to desktop-strip + second floor
    win.innerWidth = 485
    viewport.fire('resize')
    const midNarrow = [gEl.hidden, gEl.className, gBg.className, ctrl.bg_mode, ctrl.guest_count, ctrl.guest_floor, { ...gFloor.style }]
    const strip500 = stripDraw()
    // narrow desktop below merge (430): stays on desktop floor, strip still drawn to 490
    win.innerWidth = 430
    viewport.fire('resize')
    const belowMerge = [gEl.hidden, gEl.className, gBg.className, ctrl.guest_floor]
    const strip430 = stripDraw()
    // phone touch (390): second floor with touch class, 32 px buttons lined up with touch reload (left 10 -> width 2*10 + 6*32 + 5*6 = 242)
    win.innerWidth = 390
    pointer.matches = true
    pointer.fire('change')
    const phoneFloor = [gEl.hidden, gEl.className, gBg.className, ctrl.bg_mode, ctrl.guest_floor, { ...gFloor.style }]
    const stripPhone = stripDraw()
    // on-screen keyboard up hides guests and backdrop
    focus(editor)
    viewport.height = 464
    viewport.fire('resize')
    const kbdHidden = [gEl.hidden, gBg.hidden, ctrl.guest_floor, { ...gFloor.style }]
    viewport.height = 800
    viewport.fire('resize')
    blur(gOwn)
    // back to wide desktop, test glass rejection on guest extension & second floor, busy class, and dropped warning
    const gUnder = new FakeNode('div')
    // phone floor glass (vw=390, vh=800, floor=292 with reset+spacer+6 guests, row=44 -> dy=66 is y=734): x=100 inside floor rejected, x=310 outside passed
    const floorHit = [
      page.fire('pointerdown', { target: gUnder, clientX: 100, clientY: 734, pointerType: 'touch', isPrimary: true }).stopped,
      page.fire('pointerdown', { target: gUnder, clientX: 310, clientY: 734, pointerType: 'touch', isPrimary: true }).stopped,
    ]
    pointer.matches = false
    win.innerWidth = 1000
    pointer.fire('change')
    // wide desktop split with 6 guests (w_piece=490 -> x in [510, 1000], dy=22 -> y=778): x=542 in guest glass rejected, x=492 outside passed
    const extHit = [
      page.fire('pointerdown', { target: gUnder, clientX: 542, clientY: 778, pointerType: 'mouse', isPrimary: true }).stopped,
      page.fire('pointerdown', { target: gUnder, clientX: 492, clientY: 778, pointerType: 'mouse', isPrimary: true }).stopped,
    ]
    const b0 = gEl.children[0]
    const b1 = gEl.children[1]
    const b2 = gEl.children[2]
    b0.getBoundingClientRect = () => ({ left: 542, right: 566, top: 766, bottom: 790, width: 24, height: 24 })
    // tap started on bare glass beside b0 (x=537, y=778), click arrives on b0 -> rejected and warned
    page.fire('pointerdown', { target: b0, clientX: 537, clientY: 778, pointerType: 'touch', isPrimary: true })
    page.fire('pointerup', { target: b0, clientX: 537, clientY: 778, pointerType: 'touch', isPrimary: true })
    b0.fire('click', { detail: 1, pointerType: 'touch', timeStamp: 990 })
    const droppedWarn = [...gWarns]
    const pressedAfterDrop = [...pressed]
    // valid click on b0 (async promise): stays .busy until resolved
    page.fire('pointerdown', { target: b0, clientX: 554, clientY: 778, pointerType: 'mouse', isPrimary: true })
    page.fire('pointerup', { target: b0, clientX: 554, clientY: 778, pointerType: 'mouse', isPrimary: true })
    b0.fire('click', { detail: 1, pointerType: 'mouse', timeStamp: 990 })
    const busyWhilePending = b0.classList.contains('busy')
    resolveAsync()
    await settled()
    const busyAfterResolve = b0.classList.contains('busy')
    // overlapping second tap on b0 while first promise is pending returns at once: .busy stays lit
    // until the first promise resolves (counted per button)
    pressed.length = 0
    page.fire('pointerdown', { target: b0, clientX: 554, clientY: 778, pointerType: 'mouse', isPrimary: true })
    page.fire('pointerup', { target: b0, clientX: 554, clientY: 778, pointerType: 'mouse', isPrimary: true })
    b0.fire('click', { detail: 1, pointerType: 'mouse', timeStamp: 990 })
    const busyFirstTap = b0.classList.contains('busy')
    page.fire('pointerdown', { target: b0, clientX: 554, clientY: 778, pointerType: 'mouse', isPrimary: true })
    page.fire('pointerup', { target: b0, clientX: 554, clientY: 778, pointerType: 'mouse', isPrimary: true })
    b0.fire('click', { detail: 1, pointerType: 'mouse', timeStamp: 995 })
    await settled()
    const busyAfterSecondTap = b0.classList.contains('busy')
    resolveAsync()
    await settled()
    const busyAfterFirstDone = b0.classList.contains('busy')
    const overlappingPresses = [...pressed]
    // adjusted tap started on bare glass beside b0, dispatched through document capture first:
    // glass_block stops it before b0 sees it and logs one warning (also for its inner svg);
    // scrolling over glass (no click) and clicking bare glass outside any button stay quiet
    gWarns.length = 0
    pressed.length = 0
    page.fire('pointerdown', { target: b0, clientX: 537, clientY: 778, pointerType: 'touch', isPrimary: true })
    page.fire('touchstart', { target: b0, touches: [{ clientX: 537, clientY: 778 }] })
    page.fire('pointerup', { target: b0, clientX: 537, clientY: 778, pointerType: 'touch', isPrimary: true })
    page.fire('touchend', { target: b0, touches: [], changedTouches: [{ clientX: 537, clientY: 778 }] })
    const capBtn = page.fire('click', { target: b0, detail: 1, pointerType: 'touch', timeStamp: 990 })
    if (!capBtn.stopped) b0.fire('click', { detail: 1, pointerType: 'touch', timeStamp: 990 })
    const glassTapBtn = [capBtn.stopped, capBtn.prevented, [...pressed], [...gWarns]]
    gWarns.length = 0
    page.fire('pointerdown', { target: b0.children[0], clientX: 537, clientY: 778, pointerType: 'touch', isPrimary: true })
    page.fire('pointerup', { target: b0.children[0], clientX: 537, clientY: 778, pointerType: 'touch', isPrimary: true })
    const capSvg = page.fire('click', { target: b0.children[0], detail: 1, pointerType: 'touch', timeStamp: 990 })
    if (!capSvg.stopped) b0.fire('click', { detail: 1, pointerType: 'touch', timeStamp: 990 })
    const glassTapSvg = [capSvg.stopped, [...pressed], [...gWarns]]
    gWarns.length = 0
    page.fire('pointerdown', { target: gUnder, clientX: 537, clientY: 778, pointerType: 'touch', isPrimary: true })
    page.fire('touchstart', { target: gUnder, touches: [{ clientX: 537, clientY: 778 }] })
    page.fire('touchmove', { target: gUnder, touches: [{ clientX: 537, clientY: 740 }] })
    page.fire('pointercancel', { target: gUnder, pointerType: 'touch', isPrimary: true })
    page.fire('touchend', { target: gUnder, touches: [], changedTouches: [{ clientX: 537, clientY: 740 }] })
    const glassScroll = [[...pressed], [...gWarns]]
    gWarns.length = 0
    page.fire('pointerdown', { target: gUnder, clientX: 537, clientY: 778, pointerType: 'touch', isPrimary: true })
    page.fire('pointerup', { target: gUnder, clientX: 537, clientY: 778, pointerType: 'touch', isPrimary: true })
    const capBare = page.fire('click', { target: gUnder, detail: 1, pointerType: 'touch', timeStamp: 990 })
    const glassBareClick = [capBare.stopped, [...gWarns]]
    // valid synthetic clicks on b1 (rejects) and b2 (sync throws): both log console.error and clear .busy
    b1.fire('click', { isTrusted: false })
    b2.fire('click', { isTrusted: false })
    await settled()
    const errorsAfterFail = [b1.classList.contains('busy'), b2.classList.contains('busy'), [...gErrors]]
    // returning to 485 px raises guest_strip to 490 again; widening back to 1000 px (room for wider piece) resets to 0
    win.innerWidth = 485
    viewport.fire('resize')
    const stripBack500 = stripDraw()
    win.innerWidth = 1000
    viewport.fire('resize')
    const stripBackWide = stripDraw()
    // clearing guests while at 485 px (no floor stands) also resets guest_strip to 0
    win.innerWidth = 485
    viewport.fire('resize')
    win._key_buttons_guests = { buttons: [] }
    ctrl.guest()
    const stripCleared500 = stripDraw()
    // re-hand over at 1000 px so clearedState tests taken() error isolation on wide desktop
    win.innerWidth = 1000
    win._key_buttons_guests = { buttons: makeSpecs(6) }
    ctrl.guest()
    // taken() throwing is caught and logged; empty buttons hides guests
    gErrors.length = 0
    win._key_buttons_guests = { buttons: [], taken: () => { throw new Error('taken boom') } }
    ctrl.guest()
    const clearedState = [gEl.hidden, ctrl.guest_count, ctrl.guest_floor, gBg.className, [...gErrors]]
    ctrl.dispose()
    delete win._key_buttons_guests
    win.innerWidth = 390
    check('guests controller: builds guest buttons on welcome, places inline on wide desktop, moves to second floor when narrow (485 and 430) and on phone touch (width 292 with reset+spacer), hides under keyboard',
      [built.slice(0, 3), built[4], wideState, midNarrow, belowMerge, phoneFloor, kbdHidden],
      [
        [['up', '', '#fff', 'Title 0', 'Title 0', '0 0 16 16'], ['down', '', '#fff', 'Title 1', 'Title 1', '0 0 16 16'], ['agent', 'fill', '#fff', 'Title 2', 'Title 2', '0 0 24 24']],
        ['snooze', '', '#fa4', 'Title 4', 'Title 4', '0 0 16 16'],
        [1, false, 'key-buttons-guests', 'key-buttons-bg desktop split', 6, 0, { width: '', bottom: '', height: '' }],
        [false, 'key-buttons-guests floor', 'key-buttons-bg desktop floor', 'desktop-strip', 0, 202, { width: '202px', bottom: '44px', height: '44px' }],
        [false, 'key-buttons-guests floor', 'key-buttons-bg desktop floor', 202],
        [false, 'key-buttons-guests floor touch spaced', 'key-buttons-bg floor', 'mobile', 292, { width: '292px', bottom: '44px', height: '44px' }],
        [true, true, 0, { width: '', bottom: '', height: '' }],
      ])
    const STRIP_480 = [0, 'M 0 0 H 480 V 44 H 0 Z', 'M 0 36.5 H 480', '480']
    const STRIP_490 = [490, 'M 0 0 H 490 V 44 H 0 Z', 'M 0 36.5 H 490', '490']
    check('guests controller strip: 485 px and 430 px desktop floors draw strip to w_piece (490) in guest_strip, stylesheet clip, and frame; resets to 0 (480) on mobile, wide desktop, or when floor clears',
      [stripWide, strip500, strip430, stripPhone, stripBack500, stripBackWide, stripCleared500],
      [STRIP_480, STRIP_490, STRIP_490, STRIP_480, STRIP_490, STRIP_480, STRIP_480])
    check('guests controller: rejects bare glass on guest extension and second floor, rejects click started off button with console.warn, keeps .busy until promise settles (resolve, reject, sync throw), logs press/taken errors, hides when cleared',
      [floorHit, extHit, droppedWarn, pressedAfterDrop, busyWhilePending, busyAfterResolve, errorsAfterFail, clearedState],
      [
        [1, 0],
        [1, 0],
        ['key buttons: a tap on "up" was not taken: it did not start on this button'],
        [],
        true,
        false,
        [false, false, ["key buttons: a guest button's press failed: Error: sync boom", "key buttons: a guest button's press failed: Error: async boom"]],
        [true, 0, 0, 'key-buttons-bg desktop split', ["key buttons: a guest's taken() failed: Error: taken boom"]],
      ])
    check('guests controller busy count: second tap returning immediately leaves .busy lit until first pending promise resolves',
      [busyFirstTap, busyAfterSecondTap, busyAfterFirstDone, overlappingPresses],
      [true, true, false, [0, 0]])
    check('guests controller glass capture: adjusted tap onto a button (or its svg) through document capture runs no press and logs one warning; scrolling over glass or clicking bare glass stays quiet',
      [glassTapBtn, glassTapSvg, glassScroll, glassBareClick],
      [
        [1, 1, [], ['key buttons: a tap on "up" was not taken: it began on the glass beside the button']],
        [1, [], ['key buttons: a tap on "up" was not taken: it began on the glass beside the button']],
        [[], []],
        [1, []],
      ])

    // ---- fixed-end guest buttons: placement, wider gap, widths with/without split, glass -------
    const gs = (n, split) => v1('key_buttons_backdrop_geom(KEY_BUTTONS_LOOK, __args.n, 0, __args.split)', { n, split })
    const css6Split = v1('key_buttons_css(KEY_BUTTONS_LOOK, 6, 0, true)')
    const frame6Split = v1('key_buttons_backdrop_frame(KEY_BUTTONS_LOOK, 6, 0, true)')
    const extraGap = look.group - look.gap // 18 - 6 = 12
    check('guests fixed geom & css: split widens w_guests and w_piece by group - gap (12 px) when guests > 1, leaves guests <= 1 or unsplit unchanged, and emits wide/floor order & gap CSS rules',
      [
        [0, 1, 2, 4, 6, 7].map(n => [gs(n, false).w_guests, gs(n, true).w_guests, gs(n, false).w_piece, gs(n, true).w_piece]),
        css6Split.includes(`width: ${gs(6, true).w_piece}px; -webkit-clip-path: path('${gs(6, true).clip_split}')`),
        frame6Split.includes(`<path d="${gs(6, true).border_split}"`),
        css6Split.includes(`.key-buttons-guests > button:not([data-fixed]) + button[data-fixed] { margin-left: ${extraGap}px }`),
        css6Split.includes('.key-buttons-guests.floor > button[data-fixed] { order: -1 }'),
        css6Split.includes('.key-buttons-guests.floor > button:not([data-fixed]) + button[data-fixed] { margin-left: 0 }'),
        css6Split.includes('.key-buttons-guests[hidden], .key-buttons-guests > button[hidden] { display: none }') &&
        css6Split.includes(`.key-buttons-guests.floor > button:not([data-fixed]):not([hidden]) ~ button[data-fixed]:last-child { margin-right: ${extraGap}px }`),
      ],
      [
        [
          [0, 0, 298, 298],
          [42, 42, 340, 340],
          [72, 84, 370, 382],
          [132, 144, 430, 442],
          [192, 204, 490, 502],
          [222, 234, 520, 532],
        ],
        true,
        true,
        true,
        true,
        true,
        true,
      ])
    const in_glass_split = (x, y, vw, vh, mode, guests, floor, split) =>
      v1('key_buttons_in_glass(__args.x, __args.y, __args.vw, __args.vh, __args.mode, false, KEY_BUTTONS_LOOK, __args.guests, __args.floor, __args.split)', { x, y, vw, vh, mode, guests, floor, split })
    // vw=1000, vh=600, guests=6: split widens glass from rx<=490 (x>=510) to rx<=502 (x>=498);
    // top-left corner arc centre (rx=490, dy=32) => (x=510, y=568), radius 12
    check('guests fixed in_glass: split glass includes the extra 12 px extension and rounded corner on wide split, and widened floor on desktop/phone',
      [
        in_glass_split(502, 578, 1000, 600, 'desktop-split', 6, 0, false), // outside 490 without split
        in_glass_split(502, 578, 1000, 600, 'desktop-split', 6, 0, true),  // inside 502 with split
        in_glass_split(497, 578, 1000, 600, 'desktop-split', 6, 0, true),  // 1 px outside 502
        in_glass_split(499, 557, 1000, 600, 'desktop-split', 6, 0, true),  // outer corner sliver (11^2 + 11^2 > 144)
        in_glass_split(502, 560, 1000, 600, 'desktop-split', 6, 0, true),  // inside corner arc (8^2 + 8^2 <= 144)
        in_glass_split(208, 530, 500, 600, 'desktop-strip', 0, 214, false), // widened desktop floor (202 -> 214)
        in_glass_split(215, 530, 500, 600, 'desktop-strip', 0, 214, false), // 1 px outside desktop floor
        in_glass_split(248, 778, 390, 844, 'mobile', 0, 254, false),        // widened phone floor (242 -> 254)
        in_glass_split(255, 778, 390, 844, 'mobile', 0, 254, false),        // 1 px outside phone floor
      ],
      [false, true, false, false, true, true, false, true, false])

    // Controller tests with marked buttons: partitioning regardless of handed order, same-count split rebuild,
    // fixed-only / unmarked-only (no extra gap), mid-narrow threshold (538 px), phone floor width, and bare-glass capture on wider gap & edge
    calm()
    win.innerWidth = 1000
    win.innerHeight = 800
    pointer.matches = false
    gWarns.length = 0
    gErrors.length = 0
    const mkBtn = (name, fixed = false) => ({ name, title: name, icon: 'M0 0h10', color: '#fff', ...(fixed ? { fixed: true } : {}), press: () => {} })
    // start with 6 unmarked buttons (w_piece = 490)
    win._key_buttons_guests = { buttons: ['a', 'b', 'c', 'd', 'e', 'f'].map(n => mkBtn(n, false)) }
    vm.runInContext('_on_welcome()', gContext)
    const fCtrl = win._key_buttons
    const fEl = parts('guests')[0]
    const fBg = parts('backdrop')[0]
    const fFloor = fBg.children.find(c => c.className == 'key-buttons-bg-floor')
    const fStyle = parts('style')[0]
    const fFrame = fBg.children.find(c => c.className == 'key-buttons-bg-frame')
    const splitWidthOf = () => Number(fStyle.textContent.match(/\.key-buttons-bg\.desktop\.split > \.key-buttons-bg-pane \{ left: auto; right: 0; width: (\d+)px;/)?.[1] ?? 0)
    const stripWidthOf = () => Number(fStyle.textContent.match(/clip-path: path\('M 0 0 H (\d+) V 44 H 0 Z'\)/)?.[1] ?? 0)
    const unmarked6 = [fCtrl.guest_count, fCtrl.guest_split, splitWidthOf(), fEl.children.map(b => [b.dataset.guest, b.dataset.fixed ?? null, b.className ?? ''])]
    // same count (6), now with 2 marked handed interleaved/first -> bar places non-fixed first, fixed last, widens to 502
    win._key_buttons_guests = { buttons: [mkBtn('up', true), mkBtn('agent'), mkBtn('done'), mkBtn('down', true), mkBtn('snooze'), mkBtn('cancel')] }
    fCtrl.guest()
    const split6 = [
      fCtrl.guest_count,
      fCtrl.guest_split,
      splitWidthOf(),
      fFrame.innerHTML.includes(`H ${502 + 72}`),
      fEl.children.map(b => [b.dataset.guest, b.dataset.fixed ?? null, b.className ?? '']),
    ]
    // mid-narrow 496 px (between 490 and 502): split 6 goes to floor (width 214, strip 502); unmarked 6 fits inline!
    win.innerWidth = 496
    viewport.fire('resize')
    const splitAt538 = [fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split, fCtrl.guest_floor, fFloor.style.width, fCtrl.guest_strip, stripWidthOf()]
    win._key_buttons_guests = { buttons: ['a', 'b', 'c', 'd', 'e', 'f'].map(n => mkBtn(n, false)) }
    fCtrl.guest()
    const unmarkedAt538 = [fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split, fCtrl.guest_floor, fCtrl.guest_strip]
    // fixed-only (2 marked, 0 other) and unmarked-only (1 unmarked): split is false (no extra 12 px)
    win.innerWidth = 1000
    win._key_buttons_guests = { buttons: [mkBtn('up', true), mkBtn('down', true)] }
    fCtrl.guest()
    const fixedOnlyWide = [fCtrl.guest_count, fCtrl.guest_split, splitWidthOf()]
    win.innerWidth = 390
    pointer.matches = true
    viewport.fire('resize')
    const fixedOnlyPhone = [fEl.className, fCtrl.guest_floor, fFloor.style.width]
    // phone touch with 6 split buttons: floor width 254 (2*10 + 6*32 + 5*6 + 12)
    win._key_buttons_guests = { buttons: [mkBtn('agent'), mkBtn('done'), mkBtn('snooze'), mkBtn('cancel'), mkBtn('up', true), mkBtn('down', true)] }
    fCtrl.guest()
    const split6Phone = [fEl.className, fCtrl.guest_floor, fFloor.style.width]
    // glass capture on phone floor (reset [10..42], 18 px spacer, up [60..92], down [98..130], 18 px gap [130..148], agent..cancel [148..294], floor_w 304)
    const fUnder = new FakeNode('div')
    const fRectsPhone = { up: [60, 92], down: [98, 130], agent: [148, 180], done: [186, 218], snooze: [224, 256], cancel: [262, 294] }
    for (const b of fEl.children) {
      const [l, r] = fRectsPhone[b.dataset.guest]
      b.getBoundingClientRect = () => ({ left: l, right: r, top: 718, bottom: 750, width: 32, height: 32 })
    }
    const probeGlass = (x, y, target = fUnder) => {
      page.fire('pointerdown', { target, clientX: x, clientY: y, pointerType: 'mouse', isPrimary: true })
      page.fire('pointerup', { target, clientX: x, clientY: y, pointerType: 'mouse', isPrimary: true })
      const ev = page.fire('click', { target, detail: 1, pointerType: 'mouse' })
      return ev.stopped
    }
    const phoneGlassHits = [probeGlass(139, 734), probeGlass(298, 734), probeGlass(310, 734)]
    // glass capture on wide desktop (vw=1000, vh=800, 6 split -> w_piece=502, x in [498..1000]):
    // buttons right-aligned at right=302 (x=698): down [674..698], up [644..668], 18 px gap [626..644], cancel [602..626], ..., agent [512..536]
    pointer.matches = false
    win.innerWidth = 1000
    viewport.fire('resize')
    const fRectsWide = { agent: [512, 536], done: [542, 566], snooze: [572, 596], cancel: [602, 626], up: [644, 668], down: [674, 698] }
    for (const b of fEl.children) {
      const [l, r] = fRectsWide[b.dataset.guest]
      b.getBoundingClientRect = () => ({ left: l, right: r, top: 766, bottom: 790, width: 24, height: 24 })
    }
    const wideGlassHits = [
      probeGlass(635, 778), // middle of wider 18 px gap between cancel and up -> blocked
      probeGlass(502, 778), // leftmost widened 12 px edge (490 < rx=498 <= 502) -> blocked
      probeGlass(492, 778), // outside widened 502 px edge -> passes through
    ]
    // adjusted tap starting in the wider 18 px gap onto `up` is dropped with one warning
    gWarns.length = 0
    const upBtn = fEl.children.find(b => b.dataset.guest == 'up')
    const wideGapToUp = [probeGlass(635, 778, upBtn), [...gWarns]]

    // Row choice by handed count: inline whenever innerWidth >= w_piece(handed, split) (and >= merge 480),
    // second row otherwise, ignoring any stale `max` property a caller might leave on `_key_buttons_guests`.
    const setGuests = (btns, max) => {
      win._key_buttons_guests = max === undefined ? { buttons: btns } : { buttons: btns, max }
      fCtrl.guest()
    }
    const reply3 = [mkBtn('bell'), mkBtn('up', true), mkBtn('down', true)]
    const deleg4 = [mkBtn('agent'), mkBtn('owner'), mkBtn('up', true), mkBtn('down', true)]
    const todo6 = [mkBtn('agent'), mkBtn('done'), mkBtn('snooze'), mkBtn('cancel'), mkBtn('up', true), mkBtn('down', true)]
    const winOnly1 = [mkBtn('window')]
    const owner8 = ['bell', 'history', 'talk', 'voice', 'dnd', 'window'].map(n => mkBtn(n)).concat([mkBtn('up', true), mkBtn('down', true)])
    const split11 = ['bell', 'history', 'talk', 'voice', 'agent', 'done', 'snooze', 'cancel', 'dnd'].map(n => mkBtn(n)).concat([mkBtn('up', true), mkBtn('down', true)])
    const full12 = ['bell', 'history', 'talk', 'voice', 'agent', 'done', 'snooze', 'cancel', 'dnd', 'window'].map(n => mkBtn(n)).concat([mkBtn('up', true), mkBtn('down', true)])
    // At 677 px (5 px below w_piece(12, split)=682, 7 px above unsplit 670): 8 split (562) and 11 split (652)
    // stand inline even if a stale `max: 12` is present, while 12 split (682) moves to the second floor
    win.innerWidth = 677
    setGuests(owner8, 12)
    const fit8At677 = [
      fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split,
      fCtrl.guest_floor, fCtrl.guest_strip, splitWidthOf(),
      fFrame.innerHTML.includes(`H ${562 + 72}`),
    ]
    const fit8At677Glass = [
      probeGlass(125, 778), // inside 562 px inline piece (677 - 562 = 115) -> blocked
      probeGlass(100, 778), // outside inline piece -> passes through
    ]
    setGuests(split11, 12)
    const fit11At677 = [fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split, splitWidthOf()]
    setGuests(full12, 12)
    const fit12At677 = [
      fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split,
      fCtrl.guest_floor, fFloor.style.width, fCtrl.guest_strip, stripWidthOf(),
      fFrame.innerHTML.includes('M 0 36.5 H 682'),
    ]
    // 12 split buttons flip from second row at 681 px to inline at 682 px (and stay inline at 719 px)
    win.innerWidth = 681
    viewport.fire('resize')
    const fit12At681 = [fCtrl.bg_mode, fEl.className, fCtrl.guest_floor, fCtrl.guest_strip, stripWidthOf()]
    win.innerWidth = 682
    viewport.fire('resize')
    const fit12At682 = [fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split, fCtrl.guest_floor, fCtrl.guest_strip, splitWidthOf()]
    // At 496 px: short groups (3->412, 4->442, 1->340) fit inline even with max=8; 6 split (502) stays on second row with 502 strip
    win.innerWidth = 496
    setGuests(reply3, 8)
    const fitReply496 = [fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split, fCtrl.guest_floor, splitWidthOf()]
    setGuests(deleg4, 8)
    const fitDeleg496 = [fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split, fCtrl.guest_floor, splitWidthOf()]
    setGuests(winOnly1, 8)
    const fitWinOnly496 = [fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split, fCtrl.guest_floor, splitWidthOf()]
    setGuests(todo6, 8)
    const fitTodo496 = [
      fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split,
      fCtrl.guest_floor, fFloor.style.width, fCtrl.guest_strip, stripWidthOf(),
      fFrame.innerHTML.includes('M 0 36.5 H 502'),
    ]
    win.innerWidth = 502
    viewport.fire('resize')
    const fitTodo502 = [fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_split, fCtrl.guest_floor, fCtrl.guest_strip, splitWidthOf()]
    // Below merge (479 px < 480): even 3 split buttons (412 <= 479) stay on second row over the merged strip
    win.innerWidth = 479
    setGuests(reply3)
    const fitReply479 = [fCtrl.bg_mode, fEl.className, fCtrl.guest_count, fCtrl.guest_floor, fCtrl.guest_strip, stripWidthOf()]
    // Empty group hides guests and keeps normal desktop-split bar at 496 px
    win.innerWidth = 496
    setGuests([], 8)
    const fitEmpty496 = [fCtrl.bg_mode, fEl.hidden, fCtrl.guest_count, fCtrl.guest_floor, fCtrl.guest_strip]

    // optional second-floor guest buttons: when a floor exceeds viewport width, buttons marked
    // `optional: true` hide first (in order), shrinking `guest_floor` and excluding hidden buttons
    // from glass hit-testing; wider views, shorter groups, and required buttons stay visible
    const mkOptBtn = (name, fixed = false, optional = false) => ({ ...mkBtn(name, fixed), ...(optional ? { optional: true } : {}) })
    const max10 = [
      mkOptBtn('bell'), mkOptBtn('history'), mkOptBtn('agent'), mkOptBtn('done'),
      mkOptBtn('snooze'), mkOptBtn('cancel'), mkOptBtn('dnd', false, true), mkOptBtn('window'),
      mkOptBtn('up', true), mkOptBtn('down', true),
    ]
    const visNames = () => fEl.children.filter(b => !b.hidden).map(b => b.dataset.guest)
    const hidNames = () => fEl.children.filter(b => b.hidden).map(b => b.dataset.guest)
    pointer.matches = true
    win.innerWidth = 390
    win.innerHeight = 844
    setGuests(max10)
    const dropPhone390 = [fCtrl.bg_mode, fCtrl.guest_floor, fFloor.style.width, visNames().length, hidNames()]
    // hidden button excluded from own_buttons hit-test even with a non-empty mock rect inside floor glass
    const dndBtn = fEl.children.find(b => b.dataset.guest == 'dnd')
    dndBtn.getBoundingClientRect = () => ({ left: 200, right: 232, top: 762, bottom: 794, width: 32, height: 32 })
    const hiddenHitBlocked = probeGlass(216, 778)
    win.innerWidth = 375
    viewport.fire('resize')
    const dropPhone375 = [fCtrl.guest_floor, visNames().length, hidNames()]
    // 340 px with only dnd optional: drops dnd, keeps all 9 required buttons, and compacts gaps to fit 340 px; with two optional, drops in order
    win.innerWidth = 340
    viewport.fire('resize')
    const dropPhone340One = [fCtrl.guest_floor, visNames().length, hidNames()]
    setGuests(max10.map(b => (b.name == 'history' ? { ...b, optional: true } : b)))
    const dropPhone340Two = [fCtrl.guest_floor, visNames().length, hidNames()]
    // no row selected on 375 px phone: only dnd + window (90 px <= 375) -> dnd stays visible
    win.innerWidth = 375
    setGuests([mkOptBtn('dnd', false, true), mkOptBtn('window')])
    const shortPhone375 = [fCtrl.guest_floor, visNames(), hidNames()]
    // floor fit + CSS refresh on existing controller (reusing max10, setGuests, fStyle):
    // 334 px fits 9 required at full 32 px (width 332, gap 3); fixed 323 px switching 8 -> 9 -> 8
    // keeps guest_floor=323 throughout so ONLY bg_floor_fit refreshes gap/extra/size in fStyle;
    // 320/260/250 px stop shrinking at 24 px with no icon scaling; 669 px and desktop stay unchanged
    const fitCssSnap = () => {
      const s = fStyle.textContent
      const g = s.match(/\.key-buttons-guests\.floor \{ gap: (\d+)px; height: 24px; align-items: center \}/)?.[1]
      const ex = s.match(/\.key-buttons-guests\.floor > button:not\(\[data-fixed\]\):not\(\[hidden\]\) ~ button\[data-fixed\]:last-child \{ margin-right: (\d+)px \}/g)
      const lastEx = ex && ex.length > 1 ? Number(ex[ex.length - 1].match(/margin-right: (\d+)px/)[1]) : null
      const sz = s.match(/\.key-buttons-guests\.floor > button \{ width: (\d+)px; height: (\d+)px \}/)
      return [g ? Number(g) : null, lastEx, sz ? [Number(sz[1]), Number(sz[2])] : null, s.includes('.key-buttons-guests.floor > button > svg')]
    }
    const req9Only = max10.filter(b => b.name != 'dnd')
    const req8Only = req9Only.filter(b => b.name != 'history')
    win.innerWidth = 334
    setGuests(max10)
    const live334 = [fCtrl.reset_shown, fCtrl.guest_floor, visNames(), hidNames(), fitCssSnap()]
    win.innerWidth = 323
    setGuests(req8Only)
    const live323_8a = [fCtrl.guest_floor, fitCssSnap()]
    setGuests(req9Only)
    const live323_9 = [fCtrl.guest_floor, fitCssSnap()]
    setGuests(req8Only)
    const live323_8b = [fCtrl.guest_floor, fitCssSnap()]
    win.innerWidth = 320
    setGuests(max10)
    const live320 = [fCtrl.guest_floor, fitCssSnap()]
    win.innerWidth = 260
    viewport.fire('resize')
    const live260 = [fCtrl.guest_floor, fitCssSnap()]
    win.innerWidth = 250
    viewport.fire('resize')
    const live250 = [fCtrl.guest_floor, fitCssSnap()]
    win.innerWidth = 669
    viewport.fire('resize')
    const plain669Css = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 0, false, 456, 669, 44, false)')
    const live669 = [fCtrl.reset_shown, fCtrl.reset_spaced, fCtrl.guest_floor, hidNames().length, fStyle.textContent === plain669Css, fitCssSnap()]

    // wide desktop unhides all guest buttons
    pointer.matches = false
    win.innerWidth = 1000
    win.innerHeight = 800
    setGuests(max10)
    const restoreDesktop = [fCtrl.bg_mode, fCtrl.guest_count, hidNames()]
    const plainDesk1000Css = v1('key_buttons_css(KEY_BUTTONS_LOOK, 10, 0, true, 0, 0, 0, false)')
    const liveDesk1000 = [fCtrl.bg_mode, fCtrl.guest_count, fCtrl.guest_floor, fStyle.textContent === plainDesk1000Css]
    win.innerWidth = 400
    viewport.fire('resize')
    const plainDesk400Css = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 622, false, 334, 622, 44, false)')
    const liveDesk400 = [fCtrl.bg_mode, fCtrl.guest_floor, fStyle.textContent === plainDesk400Css]

    fCtrl.dispose()
    delete win._key_buttons_guests
    win.innerWidth = 390
    check('guests fixed controller: partitions marked buttons last with data-fixed, widens split/floor/strip by 12 px only when split, flips at 496 px, and blocks bare glass in wider gap and edge',
      [unmarked6, split6, splitAt538, unmarkedAt538, fixedOnlyWide, fixedOnlyPhone, split6Phone, phoneGlassHits, wideGlassHits, wideGapToUp],
      [
        [6, false, 490, ['a', 'b', 'c', 'd', 'e', 'f'].map(n => [n, null, ''])],
        [6, true, 502, true, [['agent', null, ''], ['done', null, ''], ['snooze', null, ''], ['cancel', null, ''], ['up', '1', ''], ['down', '1', '']]],
        ['desktop-strip', 'key-buttons-guests floor', 0, false, 214, '214px', 502, 502],
        ['desktop-split', 'key-buttons-guests', 6, false, 0, 0],
        [2, false, 370],
        ['key-buttons-guests floor touch spaced', 140, '140px'],
        ['key-buttons-guests floor touch spaced', 304, '304px'],
        [1, 1, 0],
        [1, 1, 0],
        [1, ['key buttons: a tap on "up" was not taken: it began on the glass beside the button']],
      ])
    check('guests fit by handed count: places guests inline whenever w_piece(handed, split) fits (8 and 11 at 677 px, 12 at 682 px, 1/3/4 at 496 px), ignores stale max, flips 12 at 681/682 and 6 at 496/502, and keeps merged strip below 480 px',
      [fit8At677, fit8At677Glass, fit11At677, fit12At677, fit12At681, fit12At682, fitReply496, fitDeleg496, fitWinOnly496, fitTodo496, fitTodo502, fitReply479, fitEmpty496],
      [
        ['desktop-split', 'key-buttons-guests', 8, true, 0, 0, 562, true],
        [1, 0],
        ['desktop-split', 'key-buttons-guests', 11, true, 652],
        ['desktop-strip', 'key-buttons-guests floor', 0, false, 394, '394px', 682, 682, true],
        ['desktop-strip', 'key-buttons-guests floor', 394, 682, 682],
        ['desktop-split', 'key-buttons-guests', 12, true, 0, 0, 682],
        ['desktop-split', 'key-buttons-guests', 3, true, 0, 412],
        ['desktop-split', 'key-buttons-guests', 4, true, 0, 442],
        ['desktop-split', 'key-buttons-guests', 1, false, 0, 340],
        ['desktop-strip', 'key-buttons-guests floor', 0, false, 214, '214px', 502, 502, true],
        ['desktop-split', 'key-buttons-guests', 6, true, 0, 0, 502],
        ['desktop-strip', 'key-buttons-guests floor', 0, 124, 412, 480],
        ['desktop-split', true, 0, 0, 0],
      ])
    check('guests floor optional: hides optional guest buttons first (in order) when a second-floor group exceeds viewport width, shrinks floor glass, excludes hidden buttons from hit-testing, stops at required buttons, and keeps short/wide groups intact',
      [dropPhone390, hiddenHitBlocked, dropPhone375, dropPhone340One, dropPhone340Two, shortPhone375, restoreDesktop],
      [
        ['mobile', 368, '368px', 9, ['dnd']],
        1,
        [368, 9, ['dnd']],
        [340, 9, ['dnd']],
        [330, 8, ['history', 'dnd']],
        [140, ['dnd', 'window'], []],
        ['desktop-split', 10, []],
      ])
    const minGap = v1('KEY_BUTTONS_FLOOR_MIN_GAP')
    const minSize = v1('KEY_BUTTONS_FLOOR_MIN_SIZE')
    const fitOf = (count, fixed, left, size, own, spaced, limit) =>
      v1(
        '(() => { const fit = {}; const width = key_buttons_floor_width(__args.count, __args.fixed, __args.left, __args.size, KEY_BUTTONS_LOOK, __args.own, __args.spaced, __args.limit, fit); return { width, ...fit } })()',
        { count, fixed, left, size, own, spaced, limit }
      )
    const f334 = fitOf(9, 2, 10, 32, false, false, 334)
    const f334Right = 10 + 9 * f334.size + 8 * f334.gap + f334.extra
    const f360 = fitOf(9, 2, 10, 32, false, false, 360)
    const f356 = fitOf(9, 2, 10, 32, false, false, 356)
    const f340 = fitOf(9, 2, 10, 32, false, false, 340)
    const f320 = fitOf(9, 2, 10, 32, false, false, 320)
    const f280 = fitOf(9, 2, 10, 32, false, false, 280)
    const f260 = fitOf(9, 2, 10, 32, false, false, 260)
    const f250 = fitOf(9, 2, 10, 32, false, false, 250)
    const f10at334 = fitOf(10, 2, 10, 32, false, false, 334)
    const f669_9 = fitOf(9, 2, 10, 32, false, false, 669)
    const f669_10reset = fitOf(10, 2, 10, 32, true, true, 669)
    const f375_9 = fitOf(9, 2, 10, 32, false, false, 375)
    const fDesk400_6 = fitOf(6, 2, 14, 24, false, false, 400)
    const fDesk400_9 = fitOf(9, 2, 14, 24, false, false, 400)
    const fDesk280_9 = fitOf(9, 2, 14, 24, false, false, 280)
    const fDesk250_9 = fitOf(9, 2, 14, 24, false, false, 250)
    check(
      'floor fit: 9 required buttons fit 334 px (width 332, gap 3, full 32 px boxes, right edge 322), gap never under minGap (3 px), size stops at 24 px with no icon scaling, fixed-323 8->9->8 refreshes style at constant width, and 669 px / 375 px / desktop stay unchanged',
      [
        [minGap, minSize],
        [f334, f334.width <= 334, f334Right <= 334, f334Right],
        [f360, f356, f340],
        [f320, f280, f260, f250, f10at334],
        [f320.gap >= minGap, f280.gap >= minGap, f260.gap >= minGap, f250.gap >= minGap, f10at334.gap >= minGap],
        [f669_9, f669_10reset, f375_9, fDesk400_6, fDesk400_9, fDesk280_9, fDesk250_9],
        live334,
        [live323_8a, live323_9, live323_8b],
        live320,
        live260,
        live250,
        live669,
        liveDesk1000,
        liveDesk400,
      ],
      [
        [3, 24],
        [{ width: 332, gap: 3, extra: 0, size: 32, compact: true }, true, true, 322],
        [
          { width: 360, gap: 6, extra: 4, size: 32, compact: true },
          { width: 356, gap: 6, extra: 0, size: 32, compact: true },
          { width: 340, gap: 4, extra: 0, size: 32, compact: true },
        ],
        [
          { width: 314, gap: 3, extra: 0, size: 30, compact: true },
          { width: 278, gap: 3, extra: 0, size: 26, compact: true },
          { width: 260, gap: 3, extra: 0, size: 24, compact: true },
          { width: 260, gap: 3, extra: 0, size: 24, compact: true },
          { width: 327, gap: 3, extra: 0, size: 28, compact: true },
        ],
        [true, true, true, true, true],
        [
          { width: 368, gap: 6, extra: 12, size: 32, compact: false },
          { width: 456, gap: 6, extra: 12, size: 32, compact: false },
          { width: 368, gap: 6, extra: 12, size: 32, compact: false },
          { width: 214, gap: 6, extra: 12, size: 24, compact: false },
          { width: 304, gap: 6, extra: 12, size: 24, compact: false },
          { width: 276, gap: 4, extra: 0, size: 24, compact: true },
          { width: 268, gap: 3, extra: 0, size: 24, compact: true },
        ],
        [
          false,
          332,
          ['bell', 'history', 'agent', 'done', 'snooze', 'cancel', 'window', 'up', 'down'],
          ['dnd'],
          [3, 0, [32, 32], false],
        ],
        [
          [323, [6, 5, [32, 32], false]],
          [323, [3, 0, [31, 31], false]],
          [323, [6, 5, [32, 32], false]],
        ],
        [314, [3, 0, [30, 30], false]],
        [260, [3, 0, [24, 24], false]],
        [260, [3, 0, [24, 24], false]],
        [true, true, 456, 0, true, [null, null, null, false]],
        ['desktop-split', 10, 0, true],
        ['desktop-strip', 334, true],
      ]
    )
  }

  // ---- timing diagnostics: thresholds, waited/slow_line/timed/down/dropped, and stuck ticker ----
  {
    const slow = v1('KEY_BUTTONS_SLOW')
    check('diagnostics table: thresholds for waited (300 ms), work (1000 ms), stuck (1000 ms) and tick (200 ms)',
      slow, { waited: 300, work: 1000, stuck: 1000, tick: 200 })
    const waited = (e, now) => v1('key_buttons_waited(__args.e, __args.now)', { e, now })
    clock.now = 1_700_000_000_500
    check('diagnostics waited: computes rounded ms for perf stamps and epoch (>1e12) stamps, null for invalid/zero/negative/future stamps',
      [
        waited(null, 1000),
        waited({}, 1000),
        waited({ timeStamp: 0 }, 1000),
        waited({ timeStamp: -5 }, 1000),
        waited({ timeStamp: 1001 }, 1000),
        waited({ timeStamp: 1000 }, 1000),
        waited({ timeStamp: 699.6 }, 1000),
        waited({ timeStamp: 1_700_000_000_120 }, 1000),
        waited({ timeStamp: 1_700_000_000_600 }, 1000),
      ],
      [null, null, null, null, null, 0, 300, 380, null])
    const slow_line = (name, marks, thr) =>
      v1('key_buttons_slow_line(__args.name, __args.marks, __args.thr ?? KEY_BUTTONS_SLOW)', { name, marks, thr })
    check('diagnostics slow_line: null below all thresholds (299/999), warns at exact thresholds (waited 300, down 300, work 1000), formats optional down/work and unknown waited, honors custom thresholds',
      [
        slow_line('done', { down: 299, waited: 299, work: 999 }),
        slow_line('done', { waited: 300 }),
        slow_line('done', { down: 300, waited: 50, work: 12.4 }),
        slow_line('done', { work: 1000 }),
        slow_line('done', { waited: 100 }, { waited: 100, work: 1000 }),
      ],
      [
        null,
        'key buttons: the tap on "done" reached the page 300 ms after the finger left',
        'key buttons: the tap on "done" reached the page 50 ms after the finger left (300 ms after it came down); its work took 12 ms',
        'key buttons: the tap on "done" reached the page ? ms after the finger left; its work took 1000 ms',
        'key buttons: the tap on "done" reached the page 100 ms after the finger left',
      ])

    // timed, down/down_taken, dropped on mobile bar button, and stuck ticker with fake setInterval
    calm()
    const dWarns = []
    let dNow = 5000
    const intervals = []
    const clearedIds = []
    const dDoc = Object.assign(new FakeNode('document'), {
      head: new FakeNode('head'),
      body: new FakeNode('body'),
      documentElement: new FakeNode('html'),
      activeElement: null,
      visibilityState: 'visible',
      createElement: tag => new FakeNode(tag),
      createElementNS: (_, tag) => new FakeNode(tag),
    })
    const dWin = Object.assign(new FakeNode('window'), {
      innerWidth: 390,
      innerHeight: 800,
      visualViewport: Object.assign(new FakeNode('viewport'), { width: 390, height: 800, scale: 1, offsetLeft: 0, offsetTop: 0 }),
      matchMedia: q => (q == '(pointer: coarse)' ? Object.assign(new FakeNode('media'), { matches: true }) : { matches: false }),
      _items: () => [],
    })
    const dTasks = {}
    const dCtx = vm.createContext({
      _this: { id: 'keys-id', deephash: 30, dispatch_task(name, fn, delay, repeat) { return (dTasks[name] = { fn, delay, repeat }) } },
      _item: label => (label == '#key_buttons' ? { id: 'keys-id' } : null),
      document: dDoc,
      window: dWin,
      KeyboardEvent: FakeKey,
      Date: class extends Date {
        static now() { return 1_700_000_000_000 }
        toLocaleTimeString() { return '12:00:00' }
      },
      performance: { now: () => dNow },
      console: { warn: m => dWarns.push(m), error: () => {} },
      setInterval: (fn, ms) => { const h = { id: intervals.length + 1, fn, ms, unref() {} }; intervals.push(h); return h },
      clearInterval: h => clearedIds.push(h.id),
    })
    vm.runInContext(code, dCtx)
    const dEval = (expr, args) => { dCtx.__args = args; return vm.runInContext(expr, dCtx) }
    // key_buttons_down / down_taken + key_buttons_timed (sync fast, sync slow work, async resolve/reject, sync throw)
    const btn = {}
    dNow = 5000
    dEval('key_buttons_down(__args.btn, __args.e)', { btn, e: { timeStamp: 4950 } }) // down_at = 4950
    const takenOnce = dEval('key_buttons_down_taken(__args)', btn)
    const takenTwice = dEval('key_buttons_down_taken(__args)', btn)
    dNow = 5100
    dEval('key_buttons_timed(__args.n, __args.e, __args.d, __args.w)', { n: 'fast', e: { timeStamp: 5050 }, d: 5000, w: () => 42 }) // waited=50, down=100, work=0 -> silent
    const afterFast = dWarns.length
    dEval('key_buttons_timed(__args.n, __args.e, __args.d, __args.w)', { n: 'slow-work', e: { timeStamp: 5080 }, d: 5050, w: () => { dNow += 1000 } }) // work=1000 -> warns
    let resP
    const pSlow = dEval('key_buttons_timed(__args.n, __args.e, __args.d, __args.w)', { n: 'async-ok', e: { timeStamp: dNow - 10 }, d: null, w: () => new Promise(r => (resP = r)) })
    const beforeAsyncSettle = dWarns.length
    dNow += 1050
    resP('ok')
    await pSlow
    let rejP
    const pRej = dEval('key_buttons_timed(__args.n, __args.e, __args.d, __args.w)', { n: 'async-err', e: { timeStamp: dNow - 350 }, d: null, w: () => new Promise((_, r) => (rejP = r)) })
    rejP(new Error('nope'))
    await pRej.catch(() => {})
    let syncErr = null
    try { dEval('key_buttons_timed(__args.n, __args.e, __args.d, __args.w)', { n: 'sync-throw', e: { timeStamp: dNow - 310 }, d: null, w: () => { throw new Error('kaboom') } }) } catch (e) { syncErr = e.message }
    const timedWarns = [...dWarns]
    // bar button dropped tap warning + stuck ticker via controller
    dWarns.length = 0
    dNow = 10_000
    vm.runInContext('_on_welcome()', dCtx)
    const tickFn = intervals[0].fn
    const tickMs = intervals[0].ms
    // normal tick (+200 ms, late=0) and 999 ms late (+1199 ms) -> silent
    dNow += 200; tickFn()
    dNow += 1199; tickFn()
    const tickerSilent = dWarns.length
    // 1000 ms late (+1200 ms) while visible -> warns
    dNow += 1200; tickFn()
    const tickerStuck = [...dWarns]
    dWarns.length = 0
    // page hidden -> visibilitychange resets baseline; waking 5000 ms later must NOT warn
    dDoc.visibilityState = 'hidden'
    dDoc.fire('visibilitychange')
    dNow += 5000
    dDoc.visibilityState = 'visible'
    dDoc.fire('visibilitychange')
    tickFn() // tick_front was false -> no warn, sets tick_front = true
    const afterWake = dWarns.length
    // pageshow also resets baseline
    dWin.fire('pageshow')
    dNow += 3000
    tickFn()
    const afterPageshow = dWarns.length
    // subsequent visible stall warns again
    dNow += 1500
    tickFn()
    const afterSecondStall = [...dWarns]
    // bar button dropped click warns
    dWarns.length = 0
    const mobBar = dDoc.body.children.find(n => n.dataset.keyButtons == 'bar')
    const leftMob = mobBar.children.find(b => b.dataset.key == 'left')
    leftMob.getBoundingClientRect = () => ({ left: 150, right: 182, top: 806, bottom: 838, width: 32, height: 32 })
    dDoc.fire('pointerdown', { target: leftMob, clientX: 145, clientY: 822, pointerType: 'touch', isPrimary: true })
    dDoc.fire('pointerup', { target: leftMob, clientX: 145, clientY: 822, pointerType: 'touch', isPrimary: true })
    leftMob.fire('click', { detail: 1, pointerType: 'touch', timeStamp: dNow - 10 })
    const barDropped = [...dWarns]
    const visBefore = [(dDoc.listeners.visibilitychange ?? []).length, (dWin.listeners.pageshow ?? []).length]
    dWin._key_buttons.dispose()
    const visAfter = [(dDoc.listeners.visibilitychange ?? []).length, (dWin.listeners.pageshow ?? []).length, clearedIds]
    check('diagnostics timed & down: consumes _down_at once, stays quiet when fast, warns on slow sync work, async resolve/reject, and sync throw (rethrowing)',
      [takenOnce, takenTwice, afterFast, beforeAsyncSettle, syncErr, timedWarns],
      [
        4950,
        null,
        0,
        1,
        'kaboom',
        [
          'key buttons: the tap on "slow-work" reached the page 20 ms after the finger left (50 ms after it came down); its work took 1000 ms',
          'key buttons: the tap on "async-ok" reached the page 10 ms after the finger left; its work took 1050 ms',
          'key buttons: the tap on "async-err" reached the page 350 ms after the finger left; its work took 0 ms',
          'key buttons: the tap on "sync-throw" reached the page 310 ms after the finger left; its work took 0 ms',
        ],
      ])
    check('diagnostics ticker & bar drop: ticks every 200 ms, warns at >=1000 ms late when visible, ignores hide/show/pageshow gaps, warns on bar dropped tap, and cleans up on dispose',
      [tickMs, tickerSilent, tickerStuck, afterWake, afterPageshow, afterSecondStall, barDropped, visBefore, visAfter],
      [
        200,
        0,
        ['key buttons: the page did not respond for 1000 ms, until 12:00:00'],
        0,
        0,
        ['key buttons: the page did not respond for 1300 ms, until 12:00:00'],
        ['key buttons: a tap on "left" was not taken: it did not start on this button'],
        [1, 1],
        [0, 0, [1]],
      ])

    // ---- key_buttons_busy (long animation frames) ----
    const busy = (frames, from, to) => v1('key_buttons_busy(__args.frames, __args.from, __args.to)', { frames, from, to })
    check('diagnostics busy overlap: empty on null/empty or non-overlapping frames, strict edges at from and to, includes overlapping frames',
      [
        busy(null, 100, 200),
        busy([], 100, 200),
        busy([
          { startTime: 20, duration: 50, scripts: [{ duration: 50, invokerType: 'event-listener', invoker: 'DIV.onclick' }] },
          { startTime: 50, duration: 50, scripts: [{ duration: 50, invokerType: 'event-listener', invoker: 'SPAN.onclick' }] },
          { startTime: 200, duration: 50, scripts: [{ duration: 50, invokerType: 'event-listener', invoker: 'A.onclick' }] },
          { startTime: 250, duration: 50, scripts: [{ duration: 50, invokerType: 'event-listener', invoker: 'P.onclick' }] },
        ], 100, 200),
        busy([
          { startTime: 50, duration: 51, scripts: [{ duration: 51, invokerType: 'event-listener', invoker: 'BUTTON.onclick' }] },
          { startTime: 199, duration: 50, scripts: [{ duration: 50, invokerType: 'user-callback', invoker: 'FrameRequestCallback' }] },
        ], 100, 200),
      ],
      ['', '', '', '; the browser names 2 long frames: 51 ms event-listener BUTTON.onclick; 50 ms user-callback FrameRequestCallback'])

    check('diagnostics busy scripts: top four longest scripts across frames, the kind and the safe invoker alone (no function, file or place, whatever the address), forced style/layout only from 50 ms',
      [
        busy([
          {
            startTime: 100,
            duration: 900,
            scripts: [
              { duration: 80, invokerType: 'classic-script', invoker: 'https://olcan.com/_app/immutable/chunks/fifth.js', sourceURL: 'https://olcan.com/_app/immutable/chunks/fifth.js', sourceCharPosition: 1 },
              { duration: 450.4, invokerType: 'event-listener', invoker: 'SPAN.onclick', sourceFunctionName: 'onTag', sourceURL: 'https://olcan.com/_app/immutable/nodes/2.DC9Vbosy.js?v=2#frag', sourceCharPosition: 42, forcedStyleAndLayoutDuration: 84.6 },
              { duration: 120, invokerType: 'weird-kind', sourceFunctionName: 'App.fn_1', sourceURL: 'https://olcan.com/_app/immutable/workers/kdf_worker-DhNkOoTV.js?q=1', sourceCharPosition: -1, forcedStyleAndLayoutDuration: 49.9 },
            ],
          },
          {
            startTime: 200,
            duration: 600,
            scripts: [
              { duration: 310, invokerType: 'user-callback', invoker: 'TimerHandler:setTimeout', sourceURL: 'https://olcan.com/_app/immutable/chunks/BTOe9b8E.js#hash', sourceCharPosition: 0, forcedStyleAndLayoutDuration: 50 },
              { duration: 200, invokerType: 'resolve-promise', invoker: 'import.then', sourceFunctionName: 'bad fn name', sourceURL: 'https://olcan.com/_app/immutable/entry/app.BJVqzvZH.js', sourceCharPosition: null },
            ],
          },
        ], 100, 1000),
        busy([
          {
            startTime: 100,
            duration: 400,
            scripts: [
              { duration: 300, invokerType: 'module-script', invoker: 'https://olcan.com/_app/immutable/chunks/BTOe9b8E.js', sourceFunctionName: 'a'.repeat(61), sourceURL: 'https://olcan.com/_app/immutable/chunks/BTOe9b8E.js', sourceCharPosition: 9 },
              { duration: 200, invokerType: 'user-callback', invoker: 'MessagePort.onmessage', sourceFunctionName: 'okFn', sourceURL: `https://olcan.com/_app/immutable/chunks/${'x'.repeat(78)}.js`, sourceCharPosition: 3 },
              { duration: 150, invokerType: 'event-listener', invoker: 'DOMWindow.onkeydown', sourceURL: 'https://olcan.com/_app/immutable/chunks/../../file/secret.js', sourceFunctionName: 'leak', sourceCharPosition: 5 },
              { duration: 120, invokerType: 'user-callback', invoker: 'Window.onmessage', sourceURL: 'blob:https://olcan.com/_app/immutable/chunks/blob.js', sourceFunctionName: 'blobFn', sourceCharPosition: 2 },
            ],
          },
        ], 100, 600),
      ],
      [
        '; the browser names 2 long frames: 450 ms event-listener SPAN.onclick, 85 ms of it forced style/layout; 310 ms user-callback TimerHandler:setTimeout, 50 ms of it forced style/layout; 200 ms resolve-promise; 120 ms script',
        '; the browser names 1 long frame: 300 ms module-script; 200 ms user-callback MessagePort.onmessage; 150 ms event-listener Window.onkeydown; 120 ms user-callback Window.onmessage',
      ])

    // the invoker strings as Chromium 151 gave them in a probe (2026-11-26): a listener on the document
    // carries its node name, the window `DOMWindow`, an SVG element its lowercase tag
    check('diagnostics busy invokers as the browser gives them: the document, the window, an SVG element, a custom element, a message port, and a promise step',
      busy([
        {
          startTime: 100,
          duration: 900,
          scripts: [
            { duration: 160, invokerType: 'event-listener', invoker: '#document.onclick' },
            { duration: 150, invokerType: 'event-listener', invoker: 'DOMWindow.onkeydown' },
            { duration: 140, invokerType: 'event-listener', invoker: 'circle#c.onclick' },
            { duration: 130, invokerType: 'event-listener', invoker: 'MY-WIDGET#w.onclick' },
          ],
        },
        {
          startTime: 1000,
          duration: 400,
          scripts: [
            { duration: 120, invokerType: 'event-listener', invoker: 'MessagePort.onmessage' },
            { duration: 110, invokerType: 'resolve-promise', invoker: 'Window.fetch.then' },
          ],
        },
      ], 100, 1400).replace(/^; the browser names 2 long frames: /, '').split('; ').slice(0, 4).concat(
        busy([{ startTime: 1000, duration: 400, scripts: [{ duration: 120, invokerType: 'event-listener', invoker: 'MessagePort.onmessage' }, { duration: 110, invokerType: 'resolve-promise', invoker: 'Window.fetch.then' }] }], 1000, 1400).replace(/^; the browser names 1 long frame: /, '').split('; ')
      ),
      [
        '160 ms event-listener Document.onclick',
        '150 ms event-listener Window.onkeydown',
        '140 ms event-listener CIRCLE.onclick',
        '130 ms event-listener element.onclick',
        '120 ms event-listener MessagePort.onmessage',
        '110 ms resolve-promise',
      ])

    const loafPrivacyLines = [
      busy([{ startTime: 100, duration: 300, scripts: [
        { duration: 300, invokerType: 'event-listener', invoker: 'H2#quarterly-payroll-s1.onclick', sourceFunctionName: 'fnSecretS1', sourceURL: '', sourceCharPosition: 11 },
        { duration: 250, invokerType: 'event-listener', invoker: 'DIV.secret-class-s2.onclick', sourceFunctionName: 'fnSecretS2', sourceURL: 'https://olcan.com/file/item-secret-s2.js?q=qS2#fS2', sourceCharPosition: 22 },
        { duration: 200, invokerType: 'event-listener', invoker: 'PAYROLL-CARD-S3#id-s3.onclick', sourceFunctionName: 'fnSecretS3', sourceURL: 'https://olcan.com/vendor/cdn.example/secret-s3.js', sourceCharPosition: 33 },
        { duration: 150, invokerType: 'classic-script', invoker: 'https://other.example/file-secret-s4.js?tok=qSecretS4#fragSecretS4', sourceFunctionName: 'fnSecretS4', sourceURL: 'https://other.example/file-secret-s4.js?tok=qSecretS4#fragSecretS4', sourceCharPosition: 44 },
      ] }], 100, 500),
      busy([{ startTime: 100, duration: 300, scripts: [
        { duration: 300, invokerType: 'event-listener', invoker: 'IMG[src="https://secret.example/img-s5.png?tok=qS5#fS5"].onload', sourceFunctionName: 'fnSecretS5', sourceURL: 'https://olcan.com/proxy/http://127.0.0.1/secret-s5.js', sourceCharPosition: 55 },
        { duration: 250, invokerType: 'module-script', invoker: 'https://olcan.com/_app/immutable/nodes/fileShapedS6.js?tok=invQueryS6#invFragS6', sourceFunctionName: 'fnShapedS6', sourceURL: 'https://olcan.com/_app/immutable/nodes/fileShapedS6.js?tok=srcQueryS6#srcFragS6', sourceCharPosition: 15 },
        { duration: 200, invokerType: 'event-listener', invoker: 'BUTTON#idS7.onsecretEventS7', sourceFunctionName: 'fnSecretS7', sourceURL: 'https://olcan.com/', sourceCharPosition: 77 },
        { duration: 150, invokerType: 'user-callback', invoker: 'customCbSecretS8', sourceFunctionName: 'fnSecretS8', sourceURL: 'https://other.example/_app/immutable/chunks/evilS8.js', sourceCharPosition: 88 },
      ] }], 100, 500),
    ]
    const loafSentinels = [
      'quarterly-payroll-s1', 'fnSecretS1', 'secret-class-s2', 'fnSecretS2', 'item-secret-s2', 'qS2', 'fS2',
      'PAYROLL-CARD-S3', 'payroll-card-s3', 'id-s3', 'fnSecretS3', 'secret-s3',
      'file-secret-s4', 'qSecretS4', 'fragSecretS4', 'fnSecretS4', 'other.example',
      'img-s5', 'qS5', 'fS5', 'secret.example', 'fnSecretS5', 'secret-s5',
      'fileShapedS6', 'fnShapedS6', 'invQueryS6', 'invFragS6', 'srcQueryS6', 'srcFragS6', '_app', ':15',
      'idS7', 'secretEventS7', 'fnSecretS7', 'customCbSecretS8', 'fnSecretS8', 'evilS8',
    ]
    const loafAll = loafPrivacyLines.join('\n')
    check('diagnostics busy privacy: never leaks heading ids, classes, custom tags, function or file names (an app-shaped address included), URL queries/fragments, image sources, or raw invokers while keeping safe attribution',
      [loafSentinels.filter(s => loafAll.includes(s)), loafPrivacyLines],
      [
        [],
        [
          '; the browser names 1 long frame: 300 ms event-listener H2.onclick; 250 ms event-listener DIV.onclick; 200 ms event-listener element.onclick; 150 ms classic-script',
          '; the browser names 1 long frame: 300 ms event-listener IMG.onload; 250 ms module-script; 200 ms event-listener; 150 ms user-callback',
        ],
      ])

    check('diagnostics busy render & empty: sums time from style/layout start to frame end only from 50 ms, singular/plural frame, no script when empty',
      [
        busy([{ startTime: 100, duration: 120, scripts: [] }], 100, 250),
        busy([{ startTime: 100, duration: 80, styleAndLayoutStart: 155 }, { startTime: 180, duration: 80, styleAndLayoutStart: 236 }], 100, 300),
        busy([{ startTime: 100, duration: 80, styleAndLayoutStart: 150 }, { startTime: 180, duration: 80, styleAndLayoutStart: 235 }], 100, 300),
        busy([{ startTime: 100, duration: 100, styleAndLayoutStart: 0 }, { startTime: 120, duration: 50, styleAndLayoutStart: 200 }], 100, 300),
      ],
      [
        '; the browser names 1 long frame: no script',
        '; the browser names 2 long frames: no script',
        '; the browser names 2 long frames: no script; 55 ms from style/layout start to frame end',
        '; the browser names 2 long frames: no script',
      ])

    // ---- key_buttons_busy_events (Event Timing fallback: Safari 26.2+, Firefox) ----
    const busyEvents = (events, from, to) => v1('key_buttons_busy_events(__args.events, __args.from, __args.to)', { events, from, to })
    check('diagnostics busy events overlap & order: empty on null/empty/edges, top three longest in order, singular/plural event',
      [
        busyEvents(null, 100, 200),
        busyEvents([], 100, 200),
        busyEvents([
          { name: 'click', startTime: 50, duration: 50, processingStart: 51, processingEnd: 99 },
          { name: 'click', startTime: 200, duration: 50, processingStart: 201, processingEnd: 249 },
        ], 100, 200),
        busyEvents([
          { name: 'click', startTime: 1000, duration: 1650, processingStart: 1012, processingEnd: 2642, target: { tagName: 'SPAN', className: 'tag extra', textContent: 'secret note', value: 'secret val' } },
        ], 900, 2700),
        busyEvents([
          { name: 'keydown', startTime: 50, duration: 51, processingStart: 51, processingEnd: 95, target: { tagName: 'TEXTAREA', id: 'box' } },
          { name: 'click', startTime: 110, duration: 400, processingStart: 120, processingEnd: 500, target: { tagName: 'BUTTON', className: 'go' } },
          { name: 'pointerup', startTime: 115, duration: 300, processingStart: 125, processingEnd: 410, target: { tagName: 'BUTTON' } },
          { name: 'input', startTime: 199, duration: 150, processingStart: 198.5, processingEnd: 340, target: null },
        ], 100, 200),
      ],
      [
        '',
        '',
        '',
        '; the browser names 1 slow event: 1650 ms click on SPAN (waited 12 ms, handled for 1630 ms)',
        '; the browser names 4 slow events: 400 ms click on BUTTON (waited 10 ms, handled for 380 ms); 300 ms pointerup on BUTTON (waited 10 ms, handled for 285 ms); 150 ms input (waited 0 ms, handled for 142 ms)',
      ])
    check('diagnostics busy events ranking: slow handler beats earlier 0 ms hover/pointer events sharing the same delayed paint, and interactionId breaks equal-duration 0 ms ties',
      [
        busyEvents([
          { name: 'pointerover', startTime: 1000, duration: 1512, processingStart: 1000, processingEnd: 1000, interactionId: 0, target: { tagName: 'BUTTON', id: 'go' } },
          { name: 'pointerenter', startTime: 1000, duration: 1504, processingStart: 1000, processingEnd: 1000, interactionId: 0, target: null },
          { name: 'pointerdown', startTime: 1004, duration: 1504, processingStart: 1004, processingEnd: 1004, interactionId: 7, target: { tagName: 'BUTTON', id: 'go' } },
          { name: 'click', startTime: 1004, duration: 1504, processingStart: 1004, processingEnd: 2504, interactionId: 7, target: { tagName: 'BUTTON', id: 'go' } },
        ], 900, 2600),
      ],
      ['; the browser names 4 slow events: 1504 ms click on BUTTON (waited 0 ms, handled for 1500 ms); 1512 ms pointerover on BUTTON (waited 0 ms, handled for 0 ms); 1504 ms pointerdown on BUTTON (waited 0 ms, handled for 0 ms)'])

    const evTargetLines = [
      busyEvents([{ name: 'click', startTime: 100, duration: 200, processingStart: 105, processingEnd: 295, target: { tagName: 'H2', id: 'quarterly-payroll-e1', className: 'cls-secret-e1 other', textContent: 'private diary e1', innerText: 'private diary e1', value: 'secret-val-e1' } }], 100, 300),
      busyEvents([{ name: 'click', startTime: 100, duration: 200, processingStart: 105, processingEnd: 295, target: { tagName: 'SPAN', id: '  ', className: '  cls-secret-e2  other ', textContent: 'private diary e2', value: 'secret-val-e2' } }], 100, 300),
      busyEvents([{ name: 'click', startTime: 100, duration: 200, processingStart: 105, processingEnd: 295, target: { tagName: 'svg', className: { baseVal: 'icon-secret-e3 spin' }, textContent: 'private diary e3' } }], 100, 300),
      busyEvents([{ name: 'click', startTime: 100, duration: 200, processingStart: 105, processingEnd: 295, target: { tagName: 'DIV', classList: ['list-secret-e4', 'second-cls'], className: 'other', textContent: 'private diary e4' } }], 100, 300),
      busyEvents([{ name: 'click', startTime: 100, duration: 200, processingStart: 105, processingEnd: 295, target: { tagName: 'PAYROLL-WIDGET-E5', id: 'id-e5', className: 'cls-e5', textContent: 'private diary e5' } }], 100, 300),
      busyEvents([{ name: 'secret-event-e6', startTime: 100, duration: 200, processingStart: 105, processingEnd: 295, target: { tagName: 'BUTTON', id: 'id-e6', textContent: 'private diary e6' } }], 100, 300),
      busyEvents([{ name: 'click', startTime: 100, duration: 200, processingStart: 105, processingEnd: 295, target: null }], 100, 300),
      busyEvents([{ name: 'click', startTime: 100, duration: 200, processingStart: 105, processingEnd: 295, target: { nodeType: 3, nodeValue: 'private diary e7' } }], 100, 300),
    ]
    const evSentinels = [
      'quarterly-payroll-e1', 'cls-secret-e1', 'private diary', 'secret-val-e1',
      'cls-secret-e2', 'secret-val-e2', 'icon-secret-e3', 'list-secret-e4',
      'PAYROLL-WIDGET-E5', 'payroll-widget-e5', 'id-e5', 'cls-e5', 'secret-event-e6', 'id-e6',
    ]
    const evTargetAll = evTargetLines.join('\n')
    check('diagnostics busy events target: uses standard HTML/SVG tag alone or element fallback, never id, class, custom tag, event name outside list, text, or value, omits target when gone or non-element',
      [evSentinels.filter(s => evTargetAll.includes(s)), evTargetLines],
      [
        [],
        [
          '; the browser names 1 slow event: 200 ms click on H2 (waited 5 ms, handled for 190 ms)',
          '; the browser names 1 slow event: 200 ms click on SPAN (waited 5 ms, handled for 190 ms)',
          '; the browser names 1 slow event: 200 ms click on SVG (waited 5 ms, handled for 190 ms)',
          '; the browser names 1 slow event: 200 ms click on DIV (waited 5 ms, handled for 190 ms)',
          '; the browser names 1 slow event: 200 ms click on element (waited 5 ms, handled for 190 ms)',
          '; the browser names 1 slow event: 200 ms event on BUTTON (waited 5 ms, handled for 190 ms)',
          '; the browser names 1 slow event: 200 ms click (waited 5 ms, handled for 190 ms)',
          '; the browser names 1 slow event: 200 ms click (waited 5 ms, handled for 190 ms)',
        ],
      ])

    // ---- ticker with stand-in PerformanceObserver (long-animation-frame, event, both, none, throwing) ----
    const runClock = ({ supportedEntryTypes, ctorThrows = false, observeThrows = false, dialogMs, warnDiag = false } = {}) => {
      const cWarns = []
      const cDiags = []
      const cIntervals = []
      const cTimers = []
      const cInstances = []
      let cNow = 10_000
      const cDoc = Object.assign(new FakeNode('document'), {
        head: new FakeNode('head'),
        body: new FakeNode('body'),
        documentElement: new FakeNode('html'),
        activeElement: null,
        visibilityState: 'visible',
        createElement: tag => new FakeNode(tag),
        createElementNS: (_, tag) => new FakeNode(tag),
      })
      const cWin = Object.assign(new FakeNode('window'), {
        innerWidth: 1000,
        innerHeight: 800,
        visualViewport: Object.assign(new FakeNode('viewport'), { width: 1000, height: 800, scale: 1, offsetLeft: 0, offsetTop: 0 }),
        matchMedia: () => ({ matches: false }),
        _items: () => [],
      })
      if (dialogMs !== undefined) {
        if (typeof dialogMs == 'function') Object.defineProperty(cWin, '_dialog_ms', { get: dialogMs, configurable: true })
        else cWin._dialog_ms = dialogMs
      }
      if (warnDiag) {
        Object.defineProperty(cWin, '_warn_diagnostic', {
          value: m => {
            if (String(m).startsWith('barfocus ')) return
            if (typeof warnDiag == 'function') return warnDiag(m)
            cDiags.push(m)
          },
          configurable: true,
        })
      }
      class StandInObserver {
        constructor(cb) {
          if (ctorThrows) throw new Error('ctor boom')
          this.cb = cb
          this.observed = []
          this.disconnected = 0
          cInstances.push(this)
        }
        observe(opts) {
          this.observed.push(opts)
          if (observeThrows) throw new Error('observe boom')
        }
        disconnect() {
          this.disconnected++
        }
        emit(entries) {
          this.cb({ getEntries: () => entries })
        }
      }
      if (supportedEntryTypes !== undefined) StandInObserver.supportedEntryTypes = supportedEntryTypes
      const globals = {
        _this: { id: 'keys-id', deephash: 31, dispatch_task(name, fn, delay, repeat) { return { name, fn, delay, repeat } } },
        _item: label => (label == '#key_buttons' ? { id: 'keys-id' } : null),
        document: cDoc,
        window: cWin,
        location: cWin.location,
        URL,
        KeyboardEvent: FakeKey,
        Date: class extends Date {
          static now() { return 1_700_000_000_000 }
          toLocaleTimeString() { return '12:00:00' }
        },
        performance: { now: () => cNow },
        console: { warn: m => cWarns.push(m), error: () => {} },
        setInterval: (fn, ms) => { const h = { fn, ms, unref() {} }; cIntervals.push(h); return h },
        clearInterval: () => {},
        setTimeout: (fn, ms) => { const h = { fn, ms, unref() {} }; cTimers.push(h); return h },
      }
      if (supportedEntryTypes !== undefined) globals.PerformanceObserver = StandInObserver
      const cCtx = vm.createContext(globals)
      vm.runInContext(code, cCtx)
      vm.runInContext('_on_welcome()', cCtx)
      return {
        doc: cDoc,
        win: cWin,
        warns: cWarns,
        diags: cDiags,
        timers: cTimers,
        instances: cInstances,
        now: () => cNow,
        tick(advance) { cNow += advance; cIntervals[0].fn() },
        flushTimers() { while (cTimers.length) cTimers.shift().fn() },
        dispose() { cWin._key_buttons?.dispose() },
      }
    }

    // 1. long-animation-frame: waits 300 ms, includes frames arriving after tick, writes one line, disconnects on dispose
    const loaf = runClock({ supportedEntryTypes: ['long-animation-frame'] })
    loaf.tick(1500) // from 10000 to 11500, deadline 10200, late = 1300 ms
    const loafImmediate = [loaf.warns.length, loaf.timers.map(t => t.ms)]
    // frame arrives AFTER the late tick, during the 300 ms wait
    loaf.instances[0].emit([{ startTime: 10_100, duration: 1300, scripts: [{ duration: 1280, invokerType: 'event-listener', invoker: 'SPAN#secret.onclick', sourceFunctionName: 'openTag', sourceURL: 'https://olcan.com/_app/immutable/nodes/2.DC9Vbosy.js?v=1', sourceCharPosition: 7 }] }])
    loaf.flushTimers()
    const loafAfterWait = [...loaf.warns]
    const loafDiscBefore = loaf.instances[0].disconnected
    loaf.dispose()
    const loafDiscAfter = loaf.instances[0].disconnected
    check('diagnostics clock long-animation-frame: observes loaf, waits 300 ms for late frames, writes one line with the safe attribution, disconnects on dispose',
      [loaf.instances.length, loaf.instances[0].observed, loafImmediate, loafAfterWait, loafDiscBefore, loafDiscAfter],
      [
        1,
        [{ type: 'long-animation-frame', buffered: false }],
        [0, [300]],
        ['key buttons: the page did not respond for 1300 ms, until 12:00:00; the browser names 1 long frame: 1280 ms event-listener SPAN.onclick'],
        0,
        1,
      ])

    // 2. cap of 60 frames kept (fixtures inside the missed window 10200..11500); the five old frames'
    // scripts take 900 ms and the sixty kept ones 100 ms, which tells them apart in the line
    const cap = runClock({ supportedEntryTypes: ['long-animation-frame'] })
    const oldFive = Array.from({ length: 5 }, (_, i) => ({ startTime: 10_210 + i, duration: 900, scripts: [{ duration: 900, invokerType: 'classic-script' }] }))
    const newSixty = Array.from({ length: 60 }, (_, i) => ({ startTime: 10_220 + i, duration: 100, scripts: [{ duration: 100, invokerType: 'classic-script' }] }))
    cap.instances[0].emit(oldFive)
    cap.instances[0].emit(newSixty)
    cap.tick(1500)
    cap.flushTimers()
    cap.dispose()
    check('diagnostics clock cap: more than 60 long frames keep only the last 60',
      [cap.warns.length, cap.warns[0].includes('60 long frames'), cap.warns[0].includes('100 ms classic-script'), cap.warns[0].includes('900 ms')],
      [1, true, true, false])

    // 3. attribution starts at the missed deadline (tick_at + 200), excluding entries ending by it and including entries spanning it
    const dlLoaf = runClock({ supportedEntryTypes: ['long-animation-frame'] })
    dlLoaf.instances[0].emit([
      { startTime: 10_010, duration: 80, scripts: [{ duration: 80, invokerType: 'event-listener', invoker: 'DIV.onclick' }] }, // ends 10090 < 10200
      { startTime: 10_100, duration: 100, scripts: [{ duration: 100, invokerType: 'event-listener', invoker: 'SPAN.onclick' }] }, // ends 10200 == deadline
      { startTime: 10_150, duration: 100, scripts: [{ duration: 100, invokerType: 'event-listener', invoker: 'BUTTON.onclick' }] }, // spans 10200 -> 10250
    ])
    dlLoaf.tick(1500) // deadline 10200..11500
    dlLoaf.flushTimers()
    dlLoaf.dispose()
    const dlEv = runClock({ supportedEntryTypes: ['event'] })
    dlEv.instances[0].emit([
      { name: 'keydown', startTime: 10_010, duration: 104, processingStart: 10_012, processingEnd: 10_110, target: { tagName: 'INPUT' } }, // ends 10114 < 10200
      { name: 'pointerup', startTime: 10_080, duration: 120, processingStart: 10_082, processingEnd: 10_190, target: { tagName: 'DIV' } }, // ends 10200 == deadline
      { name: 'click', startTime: 10_150, duration: 200, processingStart: 10_155, processingEnd: 10_340, target: { tagName: 'BUTTON' } }, // spans 10200 -> 10350
    ])
    dlEv.tick(1500) // deadline 10200..11500
    dlEv.flushTimers()
    dlEv.dispose()
    check('diagnostics clock deadline: starts lookup at missed deadline (tick_at + 200), excludes entries ending by it and includes entries spanning it on both paths',
      [dlLoaf.warns, dlEv.warns],
      [
        ['key buttons: the page did not respond for 1300 ms, until 12:00:00; the browser names 1 long frame: 100 ms event-listener BUTTON.onclick'],
        ['key buttons: the page did not respond for 1300 ms, until 12:00:00; the browser names 1 slow event: 200 ms click on BUTTON (waited 5 ms, handled for 185 ms)'],
      ])

    // 4. disposal before delayed warning timer fires stays silent on both paths
    const dispLoaf = runClock({ supportedEntryTypes: ['long-animation-frame'] })
    dispLoaf.tick(1500)
    dispLoaf.instances[0].emit([{ startTime: 10_250, duration: 400, scripts: [{ duration: 400, invokerType: 'event-listener', invoker: 'BUTTON.onclick' }] }])
    const dispLoafPending = dispLoaf.timers.length
    dispLoaf.dispose()
    dispLoaf.flushTimers()
    const dispEv = runClock({ supportedEntryTypes: ['event'] })
    dispEv.tick(1500)
    dispEv.instances[0].emit([{ name: 'click', startTime: 10_250, duration: 400, processingStart: 10_255, processingEnd: 10_650, target: { tagName: 'BUTTON' } }])
    const dispEvPending = dispEv.timers.length
    dispEv.dispose()
    dispEv.flushTimers()
    check('diagnostics clock dispose before delayed warn: late tick followed by disposal writes nothing when pending timer flushes',
      [dispLoafPending, dispLoaf.warns, dispEvPending, dispEv.warns],
      [1, [], 1, []])

    // 5. unsupported, constructor throws, observe throws -> plain line written at once
    const none = runClock({ supportedEntryTypes: [] })
    none.tick(1500)
    const noneRes = [none.instances.length, none.timers.length, [...none.warns]]
    none.dispose()
    const ctorBad = runClock({ supportedEntryTypes: ['long-animation-frame'], ctorThrows: true })
    ctorBad.tick(1500)
    const ctorRes = [ctorBad.instances.length, ctorBad.timers.length, [...ctorBad.warns]]
    ctorBad.dispose()
    const obsBad = runClock({ supportedEntryTypes: ['long-animation-frame'], observeThrows: true })
    obsBad.tick(1500)
    const obsRes = [obsBad.timers.length, [...obsBad.warns]]
    obsBad.dispose()
    const PLAIN_1300 = ['key buttons: the page did not respond for 1300 ms, until 12:00:00']
    check('diagnostics clock fallback: unsupported or throwing PerformanceObserver/observe writes plain line at once',
      [noneRes, ctorRes, obsRes],
      [[0, 0, PLAIN_1300], [0, 0, PLAIN_1300], [0, PLAIN_1300]])

    // 6. event supported alone (Safari 26.2+, Firefox): observes event with 104 ms threshold, waits 300 ms, caps at 60 inside the missed window, disconnects on dispose
    const ev = runClock({ supportedEntryTypes: ['event'] })
    ev.tick(1800) // from 10000 to 11800, deadline 10200, late = 1600 ms
    const evImmediate = [ev.warns.length, ev.timers.map(t => t.ms)]
    ev.instances[0].emit([
      { name: 'click', startTime: 10_100, duration: 1650, processingStart: 10_112, processingEnd: 11_742, target: { tagName: 'SPAN', id: 'secret-id', className: 'tag', textContent: 'secret' } },
    ])
    ev.flushTimers()
    const evAfterWait = [...ev.warns]
    const evDiscBefore = ev.instances[0].disconnected
    ev.dispose()
    const evDiscAfter = ev.instances[0].disconnected
    const evCap = runClock({ supportedEntryTypes: ['event'] })
    evCap.instances[0].emit(Array.from({ length: 5 }, (_, i) => ({ name: 'keydown', startTime: 10_210 + i, duration: 500, processingStart: 10_211 + i, processingEnd: 10_700 + i, target: { tagName: 'INPUT', id: `old_${i}` } })))
    evCap.instances[0].emit(Array.from({ length: 60 }, (_, i) => ({ name: 'click', startTime: 10_220 + i, duration: 120, processingStart: 10_221 + i, processingEnd: 10_335 + i, target: { tagName: 'BUTTON', id: `new_${i}` } })))
    evCap.tick(1500)
    evCap.flushTimers()
    evCap.dispose()
    check('diagnostics clock event fallback: observes event alone with 104 ms threshold, waits 300 ms, writes safe slow events, keeps last 60, disconnects on dispose',
      [
        ev.instances.length,
        ev.instances[0].observed,
        evImmediate,
        evAfterWait,
        evDiscBefore,
        evDiscAfter,
        evCap.warns.length,
        evCap.warns[0].includes('60 slow events'),
        evCap.warns[0].includes('120 ms click on BUTTON'),
        evCap.warns[0].includes('keydown'),
        evCap.warns[0].includes('old_') || evCap.warns[0].includes('new_'),
      ],
      [
        1,
        [{ type: 'event', buffered: false, durationThreshold: 104 }],
        [0, [300]],
        ['key buttons: the page did not respond for 1600 ms, until 12:00:00; the browser names 1 slow event: 1650 ms click on SPAN (waited 12 ms, handled for 1630 ms)'],
        0,
        1,
        1,
        true,
        true,
        false,
        false,
      ])

    // 7. both supported: long-animation-frame wins and no second observer is made
    const both = runClock({ supportedEntryTypes: ['long-animation-frame', 'event'] })
    both.tick(1500)
    both.instances[0].emit([{ startTime: 10_250, duration: 1200, scripts: [{ duration: 1200, invokerType: 'event-listener', invoker: 'BUTTON#secret.onclick' }] }])
    both.flushTimers()
    both.dispose()
    check('diagnostics clock priority: when both long-animation-frame and event are supported, long frames win and no second observer is made',
      [both.instances.length, both.instances[0].observed, both.warns],
      [
        1,
        [{ type: 'long-animation-frame', buffered: false }],
        ['key buttons: the page did not respond for 1300 ms, until 12:00:00; the browser names 1 long frame: 1200 ms event-listener BUTTON.onclick'],
      ])

    // 8. native dialog duration annotation (_dialog_ms + _warn_diagnostic): nonzero initial baseline,
    // 200 ms discrepancy, silent tick, resets, missing destination fallback (immediate & delayed), bad
    // counters, long detail survival in 200-unit slice, and tick-time capture across 300 ms delay
    let boxMs = 275
    const dlg = runClock({ supportedEntryTypes: [], dialogMs: () => boxMs, warnDiag: true })
    boxMs += 1250
    dlg.tick(1250) // late = 1050 ms; box delta covers whole 1250 ms gap since tick
    boxMs += 900
    dlg.tick(1100) // silent tick (late = 900 ms < 1000) still advances baseline
    dlg.tick(1500) // late = 1300 ms with 0 ms dialog -> explicit box 0 ms
    dlg.doc.visibilityState = 'hidden'
    dlg.doc.fire('visibilitychange')
    boxMs += 2000 // dialog while hidden must not leak after wake
    dlg.doc.visibilityState = 'visible'
    dlg.doc.fire('visibilitychange')
    dlg.tick(200) // first tick after visibilitychange re-arms tick_front
    dlg.tick(1500) // late = 1300 ms, box = 0 ms
    boxMs += 800
    dlg.win.fire('pageshow') // pageshow resets baseline too
    dlg.tick(200)
    dlg.tick(1500)
    dlg.dispose()
    check('diagnostics clock box timing: nonzero baseline, 200 ms discrepancy, silent tick, explicit box 0 ms, resets, routed via _warn_diagnostic only',
      [dlg.warns, dlg.diags],
      [
        [],
        [
          'key buttons: the page did not respond for 1050 ms, until 12:00:00; box 1250 ms since tick',
          'key buttons: the page did not respond for 1300 ms, until 12:00:00; box 0 ms since tick',
          'key buttons: the page did not respond for 1300 ms, until 12:00:00; box 0 ms since tick',
          'key buttons: the page did not respond for 1300 ms, until 12:00:00; box 0 ms since tick',
        ],
      ])

    // Valid counter with NO _warn_diagnostic (immediate & delayed), throwing _warn_diagnostic,
    // old app without _dialog_ms, throwing getter, non-finite, negative->500 late recovery, decreasing + recovery
    let noDiagBox = 275
    const noDiag = runClock({ supportedEntryTypes: [], dialogMs: () => noDiagBox })
    noDiagBox += 1250; noDiag.tick(1250); noDiag.dispose()
    let noDiagEvBox = 275
    const noDiagEv = runClock({ supportedEntryTypes: ['event'], dialogMs: () => noDiagEvBox })
    noDiagEvBox += 1250; noDiagEv.tick(1250)
    noDiagEv.instances[0].emit([{ name: 'click', startTime: 10_150, duration: 200, processingStart: 10_155, processingEnd: 10_340, target: { tagName: 'BUTTON' } }])
    noDiagEv.flushTimers(); noDiagEv.dispose()
    const throwingDiag = runClock({ supportedEntryTypes: [], dialogMs: () => 500, warnDiag: () => { throw new Error('diag boom') } })
    throwingDiag.tick(1500); throwingDiag.dispose()
    const oldApp = runClock({ supportedEntryTypes: [] })
    oldApp.tick(1500); oldApp.dispose()
    const throwingBox = runClock({ supportedEntryTypes: [], dialogMs: () => { throw new Error('accessor boom') }, warnDiag: true })
    throwingBox.tick(1500); throwingBox.dispose()
    let weirdBox = 500
    const weird = runClock({ supportedEntryTypes: [], dialogMs: () => weirdBox, warnDiag: true })
    weirdBox = NaN; weird.tick(1500)       // NaN -> legacy plain warn
    weirdBox = Infinity; weird.tick(1500)  // Infinity -> legacy plain warn
    weirdBox = -5; weird.tick(1500)        // negative -> legacy plain warn, baseline becomes null
    weirdBox = 500; weird.tick(1500)       // late recovery from -5 -> legacy plain warn, sets baseline = 500
    weirdBox = 400; weird.tick(1500)       // decreasing (400 < 500) -> legacy plain warn, baseline = 400
    weirdBox = 650; weird.tick(1500)       // recovers: 650 - 400 = 250 ms -> annotated via _warn_diagnostic
    weird.dispose()
    check('diagnostics clock fallback & bad box counters: missing/throwing destination or bad counter sends legacy plain warning and recovers',
      [
        [noDiag.warns, noDiag.diags],
        [noDiagEv.warns, noDiagEv.diags],
        throwingDiag.warns,
        oldApp.warns,
        [throwingBox.warns, throwingBox.diags],
        [weird.warns, weird.diags],
      ],
      [
        [['key buttons: the page did not respond for 1050 ms, until 12:00:00'], []],
        [['key buttons: the page did not respond for 1050 ms, until 12:00:00; the browser names 1 slow event: 200 ms click on BUTTON (waited 5 ms, handled for 185 ms)'], []],
        PLAIN_1300,
        PLAIN_1300,
        [PLAIN_1300, []],
        [Array(5).fill(PLAIN_1300[0]), ['key buttons: the page did not respond for 1300 ms, until 12:00:00; box 250 ms since tick']],
      ])

    // Delayed tick with long browser detail + second dialog before flushTimers() + dispose check:
    // routed strictly through _warn_diagnostic, survives 200-unit cutoff with first handler, captures at tick
    let evBoxMs = 275
    const evDlg = runClock({ supportedEntryTypes: ['event'], dialogMs: () => evBoxMs, warnDiag: true })
    evBoxMs += 1250
    evDlg.tick(1250) // from 10000 to 11250, deadline 10200, late = 1050 ms
    evDlg.instances[0].emit([
      { name: 'pointerover', startTime: 9_740, duration: 1512, processingStart: 9_740, processingEnd: 9_740, interactionId: 0, target: { tagName: 'BUTTON', id: 'go' } },
      { name: 'pointerenter', startTime: 9_740, duration: 1504, processingStart: 9_740, processingEnd: 9_740, interactionId: 0, target: null },
      { name: 'pointerdown', startTime: 9_744, duration: 1504, processingStart: 9_744, processingEnd: 9_744, interactionId: 7, target: { tagName: 'BUTTON', id: 'go' } },
      { name: 'click', startTime: 9_744, duration: 1504, processingStart: 9_744, processingEnd: 11_244, interactionId: 7, target: { tagName: 'BUTTON', id: 'go' } },
    ])
    evBoxMs += 2000 // second dialog during the 300 ms observer delay must NOT alter the captured line
    evDlg.flushTimers()
    const firstEvCut = evDlg.diags[0].slice(0, 200)
    evDlg.tick(2200) // next late tick picks up the 2000 ms second dialog
    evDlg.flushTimers()
    evDlg.tick(1500) // disposed before flushTimers() must stay silent on both warns and diags
    evDlg.dispose()
    evDlg.flushTimers()
    check('diagnostics clock box placement & capture: delayed annotated line uses _warn_diagnostic only, survives 200-unit cutoff with first handler, ignores later dialog before flushTimers(), and respects dispose',
      [
        evDlg.warns,
        evDlg.diags[0],
        firstEvCut.includes('; box 1250 ms since tick'),
        firstEvCut.includes('handled for 1500 ms'),
        evDlg.diags[1],
        evDlg.diags.length,
      ],
      [
        [],
        'key buttons: the page did not respond for 1050 ms, until 12:00:00; box 1250 ms since tick; the browser names 4 slow events: 1504 ms click on BUTTON (waited 0 ms, handled for 1500 ms); 1512 ms pointerover on BUTTON (waited 0 ms, handled for 0 ms); 1504 ms pointerdown on BUTTON (waited 0 ms, handled for 0 ms)',
        true,
        true,
        'key buttons: the page did not respond for 2000 ms, until 12:00:00; box 2000 ms since tick',
        2,
      ])
  }

  // ---- pill registry (window._key_buttons_pill): geometry across 5 widths, guests, lifecycle, press, messages ----
  {
    const pillBox = (vw, mode, reloadShown) =>
      v1('key_buttons_pill_box(__args.vw, __args.mode, __args.reloadShown)', { vw, mode, reloadShown })
    const reloadShownAt = vw =>
      v1('key_buttons_reload_shown({ innerWidth: __args.vw, matchMedia: q => ({ matches: q == "(pointer: coarse)" }) }, { up: false }, "main", KEY_BUTTONS_LOOK)', { vw })

    // 1. Pure pill box geometry for the five phone widths (320, 390, 420, 430, 844) and desktop modes
    const fiveWidths = [320, 390, 420, 430, 844]
    const mobileBoxes = fiveWidths.map(vw => pillBox(vw, 'mobile', reloadShownAt(vw)))
    check(
      'pill geom (mobile): five widths 320 (none), 390 (32 round), 420 (60 pill), 430 (70 pill), 844 (410 inline pill)',
      mobileBoxes.map(b => (b ? [b.left, b.width, b.bottom, b.height, b.round] : null)),
      [
        null,
        [47, 32, 6, 32, true],
        [48, 60, 6, 32, false],
        [48, 70, 6, 32, false],
        [60, 410, 6, 32, false],
      ]
    )
    const desktopStripBoxes = [290, 320, 323, 324, 390, 420, 430, 538].map(vw => pillBox(vw, 'desktop-strip', false))
    check(
      'pill geom (desktop-strip vs desktop-split/keyboard): strip widths follow nav strip; split and keyboard get null',
      [
        desktopStripBoxes.map(b => (b ? [b.left, b.width, b.bottom, b.height, b.round] : null)),
        pillBox(844, 'desktop-split', false),
        pillBox(420, null, false),
      ],
      [
        [
          [14, 24, 10, 24, true],
          [14, 52, 10, 24, false],
          [14, 55, 10, 24, false],
          [14, 24, 10, 24, true],
          [14, 74, 10, 24, false],
          [14, 104, 10, 24, false],
          [14, 114, 10, 24, false],
          [14, 222, 10, 24, false],
        ],
        null,
        null,
      ]
    )

    // 2. Full controller integration: registered BEFORE controller, 5 widths, no guests / inline guests / floor guests,
    //    label fitting & DOM element building (no markup parsing), press (no focus, lit state, glass rejection),
    //    drawn / no-longer-drawn messages, controller drawn anew (update), and withdrawal
    const pWinListeners = {}
    const pHead = new FakeNode('head')
    const pBody = new FakeNode('body')
    const pDocEl = new FakeNode('html')
    const pDoc = Object.assign(new FakeNode('document'), {
      head: pHead,
      body: pBody,
      documentElement: pDocEl,
      activeElement: null,
      visibilityState: 'visible',
      hasFocus: () => true,
      createElement: tag => new FakeNode(tag),
      createElementNS: (_, tag) => new FakeNode(tag),
      getElementById: () => null,
    })
    const pViewport = {
      width: 420,
      height: 912,
      scale: 1,
      offsetLeft: 0,
      offsetTop: 0,
      listeners: {},
      addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn) },
      removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] ?? []).filter(x => x !== fn) },
      fire(t) { for (const fn of [...(this.listeners[t] ?? [])]) fn() },
    }
    const pPointer = {
      matches: true,
      listeners: {},
      addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn) },
      removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] ?? []).filter(x => x !== fn) },
      fire(t) { for (const fn of [...(this.listeners[t] ?? [])]) fn() },
    }
    const pWin = {
      innerWidth: 420,
      innerHeight: 912,
      visualViewport: pViewport,
      matchMedia: () => pPointer,
      _focused: true,
      _modal_visible: () => false,
      addEventListener(t, fn) { (pWinListeners[t] ??= []).push(fn) },
      removeEventListener(t, fn) { pWinListeners[t] = (pWinListeners[t] ?? []).filter(x => x !== fn) },
      fire(t) { for (const fn of [...(pWinListeners[t] ?? [])]) fn() },
      setTimeout,
      clearTimeout,
    }
    const pTasks = {}
    const pThis = {
      id: 'kb-pill',
      deephash: 'v-pill-1',
      dispatch_task(name, fn, delay, repeat) {
        pTasks[name]?.on_cancel?.()
        return (pTasks[name] = { fn, delay, repeat })
      },
    }
    const pErrors = []
    const pWarns = []
    const loadPillCtrl = deephash => {
      pThis.deephash = deephash
      const ctx = vm.createContext({
        window: pWin,
        document: pDoc,
        console: { error: m => pErrors.push(m), warn: m => pWarns.push(m) },
        _this: pThis,
        _item: ref => (ref == '#key_buttons' ? pThis : null),
        _items: () => [pThis],
        setInterval,
        clearInterval,
        setTimeout,
        clearTimeout,
        Date,
      })
      vm.runInContext(code, ctx)
      return ctx
    }

    // (a) Registered BEFORE key_buttons controller loads
    const changeLog = []
    let pressCount = 0
    const pillReg = {
      name: 'voice',
      icon: 'M8 2v12',
      box: 16,
      label: 'Voice',
      title: 'Open voice chat',
      on: false,
      press: () => { pressCount++ },
      change: info => changeLog.push({ drawn: info.drawn, height: info.height, fill: info.glass?.fill, blur: info.glass?.blur, border: info.glass?.border, shadow: info.glass?.shadow, shadow_blur: info.glass?.shadow_blur }),
    }
    pWin._key_buttons_pill = pillReg
    const pCtx1 = loadPillCtrl('v-pill-1')
    pCtx1._on_welcome()
    const pillEl = () => pBody.children.find(n => n.dataset.keyButtons == 'pill')
    const pCtrl1 = pWin._key_buttons
    const beforeCtrlSnap = [
      !pillEl().hidden,
      pCtrl1.pill_box?.left,
      pCtrl1.pill_box?.width,
      pillEl().style.left,
      pillEl().style.width,
      pillEl().style.bottom,
      pillEl().style.height,
      pillEl().tabIndex,
      pillEl().children.map(c => c.tagName),
      pillEl().children[0]?.children[0]?.attrs?.d,
      pillEl().children[1]?.textContent,
      pillEl().children[1]?.hidden, // at 60 px width, "Voice" does not fit -> hidden
      changeLog.slice(),
    ]
    check(
      'pill registered before controller: drawn at 420 (60 px), built from DOM elements (no innerHTML), label hidden when tight, change reports drawn/height/glass',
      beforeCtrlSnap,
      [
        true,
        48,
        60,
        '48px',
        '60px',
        '6px',
        '32px',
        -1,
        ['SVG', 'SPAN'],
        'M8 2v12',
        'Voice',
        true,
        [
          {
            drawn: true,
            height: 88,
            fill: look.backdrop.fill,
            blur: look.backdrop.blur,
            border: look.backdrop.border,
            shadow: look.backdrop.shadow,
            shadow_blur: look.backdrop.shadow_blur,
          },
        ],
      ]
    )

    // (b) Five widths on live controller via window resize (including 320 -> drawn:false and return -> drawn:true)
    const widthSnaps = []
    for (const vw of [390, 320, 420, 430, 844]) {
      pWin.innerWidth = vw
      pViewport.width = vw
      pWin.fire('resize')
      const el = pillEl()
      widthSnaps.push([
        vw,
        el.hidden,
        pCtrl1.pill_box?.left ?? null,
        pCtrl1.pill_box?.width ?? null,
        el.children[1]?.hidden,
        pCtrl1.pill_drawn,
      ])
    }
    check(
      'pill live controller across five phone widths: 390 round 32 (no label), 320 hidden (not drawn), 420 60 (no label), 430 70 (no label by 7px estimate -> 71 > 70, 844 410 inline labeled)',
      widthSnaps,
      [
        [390, false, 47, 32, true, true],
        [320, true, null, null, true, false],
        [420, false, 48, 60, true, true],
        [430, false, 48, 70, true, true],
        [844, false, 60, 410, false, true],
      ]
    )
    // Verify real DOM measured label width fits at 430 (70 px when "Voice" measures 32 px: 16+4+32+16=68<=70) and hides at 420 (68>60)
    pillEl().children[1].getBoundingClientRect = () => ({ width: 32, height: 12 })
    pWin.innerWidth = 430
    pViewport.width = 430
    pWin.fire('resize')
    const measured430 = [pCtrl1.pill_box.width, pillEl().children[1].hidden, pillEl().classList.contains('labeled')]
    pWin.innerWidth = 420
    pViewport.width = 420
    pWin.fire('resize')
    const measured420 = [pCtrl1.pill_box.width, pillEl().children[1].hidden, pillEl().classList.contains('labeled')]
    delete pillEl().children[1].getBoundingClientRect
    check('pill label measurement: shows at 430 (70 px >= 68 px) and hides at 420 (60 px < 68 px)', [measured430, measured420], [[70, false, true], [60, true, false]])

    // (c) Guests on a second floor (mobile at 420) -> pill keeps 60 px width, toolbar height jumps 44 -> 88 -> 44
    changeLog.length = 0
    const mkGuest = n => ({ name: n, title: n, icon: 'M3 8h10', press: () => {} })
    pWin._key_buttons_guests = { buttons: [mkGuest('a'), mkGuest('b'), mkGuest('c')] }
    pCtrl1.guest()
    const floorOn = [pillEl().hidden, pCtrl1.pill_box?.width, pCtrl1.pill_height, changeLog.map(c => [c.drawn, c.height])]
    pWin._key_buttons_guests = { buttons: [] }
    pCtrl1.guest()
    const floorOff = [pillEl().hidden, pCtrl1.pill_box?.width, pCtrl1.pill_height, changeLog.map(c => [c.drawn, c.height])]
    check(
      'pill with guests on second floor (mobile 420): keeps 60 px width and stays at 2-floor height 88 (reset button already occupies the second floor)',
      [floorOn, floorOff],
      [
        [false, 60, 88, []],
        [false, 60, 88, []],
      ]
    )

    // (d) Desktop with guests inline (wide 844 -> desktop-split -> drawn: false) vs narrow/floor (desktop-strip -> drawn: true, height 88)
    changeLog.length = 0
    pPointer.matches = false
    pWin.innerWidth = 844
    pViewport.width = 844
    pWin._key_buttons_guests = { buttons: ['a', 'b', 'c', 'd', 'e', 'f'].map(mkGuest) }
    pCtrl1.guest()
    const desktopInline = [pCtrl1.bg_mode, pCtrl1.guest_count, pillEl().hidden, pCtrl1.pill_drawn, changeLog.map(c => [c.drawn, c.height])]
    // Narrow to 485 px: 6 guests move to second floor (w_piece 490) -> bg_mode becomes desktop-strip -> pill drawn with height 88!
    pWin.innerWidth = 485
    pViewport.width = 485
    pWin.fire('resize')
    const desktopFloor = [pCtrl1.bg_mode, pCtrl1.guest_count, pillEl().hidden, pCtrl1.pill_box?.width, pCtrl1.pill_height, changeLog.map(c => [c.drawn, c.height])]
    // Clear guests at 485 px -> returns to desktop-split -> pill hidden, drawn: false
    pWin._key_buttons_guests = { buttons: [] }
    pCtrl1.guest()
    const desktopSplitNoGuests = [pCtrl1.bg_mode, pillEl().hidden, pCtrl1.pill_drawn, changeLog.map(c => [c.drawn, c.height])]
    check(
      'pill on desktop: not drawn when guests inline or desktop-split, drawn with height 88 when guests force desktop-strip',
      [desktopInline, desktopFloor, desktopSplitNoGuests],
      [
        ['desktop-split', 6, true, false, [[false, 0]]],
        ['desktop-strip', 0, false, 169, 88, [[false, 0], [true, 88]]],
        ['desktop-split', true, false, [[false, 0], [true, 88], [false, 0]]],
      ]
    )

    // (e) Back to mobile 420: on-screen keyboard up -> drawn: false; keyboard down -> drawn: true
    pPointer.matches = true
    pWin.innerWidth = 420
    pViewport.width = 420
    pPointer.fire('change')
    changeLog.length = 0
    const pEditor = new FakeNode('textarea')
    pEditor.id = 'textarea-mindbox'
    pDoc.activeElement = pEditor
    pViewport.height = 500
    pViewport.fire('resize')
    const kbdUp = [pillEl().hidden, pCtrl1.pill_drawn, changeLog.map(c => [c.drawn, c.height])]
    pViewport.height = 912
    pDoc.activeElement = null
    pViewport.fire('resize')
    const kbdDown = [pillEl().hidden, pCtrl1.pill_drawn, changeLog.map(c => [c.drawn, c.height])]
    check('pill hides under on-screen keyboard and tells caller drawn:false then drawn:true on close', [kbdUp, kbdDown], [[true, false, [[false, 0]]], [false, true, [[false, 0], [true, 88]]]])

    // (f) Press: takes no focus (mousedown preventDefault+stopPropagation), lit state (.on + aria-pressed), glass tap beside pill rejected
    const pBtn = pillEl()
    pBtn.getBoundingClientRect = () => ({ left: 48, right: 108, top: 874, bottom: 906, width: 60, height: 32 })
    const mdEv = pBtn.fire('mousedown')
    const cmEv = pBtn.fire('contextmenu')
    const tsEv = pBtn.fire('touchstart', { touches: [{ clientX: 78, clientY: 890 }] })
    // Tap starting on bare glass beside pill (x=45, y=890) -> rejected
    pressCount = 0
    pDoc.fire('pointerdown', { target: pBtn, clientX: 45, clientY: 890, pointerType: 'touch', isPrimary: true })
    pDoc.fire('pointerup', { target: pBtn, clientX: 45, clientY: 890, pointerType: 'touch', isPrimary: true })
    pBtn.fire('click', { detail: 1, pointerType: 'touch', timeStamp: 100 })
    const afterGlassTap = pressCount
    // Valid tap inside pill (x=78, y=890) -> invokes press
    pDoc.fire('pointerdown', { target: pBtn, clientX: 78, clientY: 890, pointerType: 'touch', isPrimary: true })
    pDoc.fire('pointerup', { target: pBtn, clientX: 78, clientY: 890, pointerType: 'touch', isPrimary: true })
    pBtn.fire('click', { detail: 1, pointerType: 'touch', timeStamp: 105 })
    const afterGoodTap = pressCount
    // Lit state toggle via registry update + pill()
    pillReg.on = true
    pillReg.title = 'Close voice chat'
    pCtrl1.pill()
    const litOn = [pBtn.classList.contains('on'), pBtn.attrs['aria-pressed'], pBtn.title]
    pillReg.on = false
    pillReg.title = 'Open voice chat'
    pCtrl1.pill()
    const litOff = [pBtn.classList.contains('on'), pBtn.attrs['aria-pressed'], pBtn.title]
    check(
      'pill press & lit state: prevents focus/contextmenu, rejects bare-glass tap, runs valid press, toggles .on and aria-pressed',
      [[mdEv.prevented > 0, mdEv.stopped > 0, cmEv.prevented > 0, cmEv.stopped > 0, tsEv.stopped > 0], afterGlassTap, afterGoodTap, litOn, litOff],
      [[true, true, true, true, true], 0, 1, [true, 'true', 'Close voice chat'], [false, 'false', 'Open voice chat']]
    )

    // (g) Controller drawn anew (item update): old controller disposes (drawn:false), new controller picks up registry (drawn:true)
    changeLog.length = 0
    const pCtx2 = loadPillCtrl('v-pill-2')
    pCtx2._on_welcome()
    const pCtrl2 = pWin._key_buttons
    check(
      'pill across controller update: old controller tells drawn:false, new controller redraws pill and tells drawn:true',
      [pCtrl1.disposed, pCtrl2 !== pCtrl1, !pillEl().hidden, pCtrl2.pill_box?.width, changeLog.map(c => [c.drawn, c.height])],
      [true, true, true, 60, [[false, 0], [true, 88]]]
    )

    // (h) Withdrawal (delete window._key_buttons_pill + pill()) hides pill and tells drawn:false
    changeLog.length = 0
    delete pWin._key_buttons_pill
    pCtrl2.pill()
    const afterWithdraw = [pillEl().hidden, pCtrl2.pill_drawn, changeLog.map(c => [c.drawn, c.height])]
    // (i) Registered AFTER controller loads (with markup-like label text: stays literal, zero child elements inside span)
    const afterLog = []
    pWin._key_buttons_pill = {
      name: 'voice',
      icon: 'M8 2v12',
      label: '<img src=x>',
      title: 'Voice',
      on: false,
      press: () => {},
      change: info => afterLog.push([info.drawn, info.height]),
    }
    pCtrl2.pill()
    const afterReg = [!pillEl().hidden, pillEl().children[1].textContent, pillEl().children[1].children.length, afterLog.slice()]
    // Controller disposal tells drawn:false
    pCtrl2.dispose()
    const afterDispose = [pBody.children.filter(n => n.dataset.keyButtons == 'pill').length, afterLog.slice(), pErrors.length]
    delete pWin._key_buttons_pill
    check(
      'pill withdrawal, registration after controller (literal text, no markup parsing), and disposal notification',
      [afterWithdraw, afterReg, afterDispose],
      [
        [true, false, [[false, 0]]],
        [true, '<img src=x>', 0, [[true, 88]]],
        [0, [[true, 88], [false, 0]], 0],
      ]
    )
  }

  // ---- seamless lower toolbar (unified two-floor outline and pill-on docked bar) ----
  {
    const mkGuest = n => ({ name: n, title: n, icon: 'M3 8h10', press: () => {} })
    const fourW = 2 * 10 + 4 * 32 + 3 * 6 // 166 px
    const sixW = 2 * 10 + 6 * 32 + 5 * 6 // 242 px

    // 1. Pure geometry, SVG frame and CSS for (a) at widths 390 and 420 with 4 and 6 buttons
    const gA = (fw, span, row = 44) =>
      v1('key_buttons_backdrop_geom(KEY_BUTTONS_LOOK, 0, 0, false, __args.fw, __args.span, __args.row)', { fw, span, row })
    const [g390_4, g420_4, g390_6, g420_6] = [gA(fourW, 390), gA(fourW, 420), gA(sixW, 390), gA(sixW, 420)]
    const f420_4 = v1('key_buttons_backdrop_frame(KEY_BUTTONS_LOOK, 0, 0, false, __args.fw, __args.span, 44)', { fw: fourW, span: 420 })
    const css420_4 = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 0, false, __args.fw, __args.span, 44)', { fw: fourW, span: 420 })
    // Edge clamps: floor wider than span -> flat 88 px bar; narrow gap < 12 px -> inward radius clamps to gap
    const gFlat = gA(368, 340)
    const gTight = gA(368, 375)
    check(
      'seamless floor geom (a): outline and clip follow piece width (4 buttons = 166, 6 buttons = 242) and viewport width (390, 420) with inward curve and edge clamps',
      [
        [g390_4.r_out, g390_4.r_in, g390_4.clip_floor, g390_4.border_floor],
        [g420_4.r_out, g420_4.r_in, g420_4.clip_floor, g420_4.border_floor],
        [g390_6.r_out, g390_6.r_in, g390_6.clip_floor, g390_6.border_floor],
        [g420_6.r_out, g420_6.r_in, g420_6.clip_floor, g420_6.border_floor],
        [
          f420_4.includes('class="key-buttons-bg-svg floor"'),
          f420_4.includes('<mask id="key-buttons-bg-out-floor" maskUnits="userSpaceOnUse" x="0" y="0" width="420" height="124">'),
          f420_4.includes(`<path d="${g420_4.shape_floor}" fill="#000"/>`),
          f420_4.includes(`<path d="${g420_4.shape_floor}" fill="${look.backdrop.shadow}"`),
          f420_4.includes(`<path d="${g420_4.border_floor}" fill="none" stroke="${look.backdrop.border}" stroke-width="1"`),
        ],
        [
          css420_4.includes('.key-buttons-bg > .key-buttons-bg-floor { display: none; position: absolute; left: 0; box-sizing: border-box; border: 0; background: none; box-shadow: none; pointer-events: none }'),
          css420_4.includes(`.key-buttons-bg.floor > .key-buttons-bg-pane { height: 88px; border-top-width: 0; box-shadow: none; -webkit-clip-path: path('${g420_4.clip_floor}'); clip-path: path('${g420_4.clip_floor}') }`),
          css420_4.includes('.key-buttons-bg.pill-on > .key-buttons-bg-pane { border-top-width: 0; box-shadow: none; -webkit-clip-path: none; clip-path: none }'),
          css420_4.includes('.key-buttons-bg.floor > .key-buttons-bg-frame { display: block }'),
          css420_4.includes('.key-buttons-bg.pill-on > .key-buttons-bg-frame { display: none }'),
          css420_4.includes('.key-buttons-bg.desktop:not(.split):not(.floor) .key-buttons-bg-svg.strip { display: block; right: 0; width: 100% }'),
          css420_4.includes('.key-buttons-bg.floor .key-buttons-bg-svg.floor { display: block; right: 0; width: 100%; height: 124px }'),
        ],
        [gFlat.r_out, gFlat.r_in, gFlat.clip_floor, gFlat.border_floor],
        [gTight.r_out, gTight.r_in, gTight.border_floor],
      ],
      [
        [
          12,
          12,
          'M 0 0 H 154 A 12 12 0 0 1 166 12 V 32 A 12 12 0 0 0 178 44 H 390 V 88 H 0 Z',
          'M 0 36.5 H 154 A 11.5 11.5 0 0 1 165.5 48 V 68 A 12.5 12.5 0 0 0 178 80.5 H 390',
        ],
        [
          12,
          12,
          'M 0 0 H 154 A 12 12 0 0 1 166 12 V 32 A 12 12 0 0 0 178 44 H 420 V 88 H 0 Z',
          'M 0 36.5 H 154 A 11.5 11.5 0 0 1 165.5 48 V 68 A 12.5 12.5 0 0 0 178 80.5 H 420',
        ],
        [
          12,
          12,
          'M 0 0 H 230 A 12 12 0 0 1 242 12 V 32 A 12 12 0 0 0 254 44 H 390 V 88 H 0 Z',
          'M 0 36.5 H 230 A 11.5 11.5 0 0 1 241.5 48 V 68 A 12.5 12.5 0 0 0 254 80.5 H 390',
        ],
        [
          12,
          12,
          'M 0 0 H 230 A 12 12 0 0 1 242 12 V 32 A 12 12 0 0 0 254 44 H 420 V 88 H 0 Z',
          'M 0 36.5 H 230 A 11.5 11.5 0 0 1 241.5 48 V 68 A 12.5 12.5 0 0 0 254 80.5 H 420',
        ],
        [true, true, true, true, true],
        [true, true, true, true, true, true, true],
        [0, 0, 'M 0 0 H 340 V 88 H 0 Z', 'M 0 36.5 H 340'],
        [12, 7, 'M 0 36.5 H 356 A 11.5 11.5 0 0 1 367.5 48 V 73 A 7.5 7.5 0 0 0 375 80.5 H 375'],
      ]
    )

    // 2. key_buttons_in_glass: point right of piece on second floor is off while pill is off and on while pill is on,
    //    plus concave inward fillet and desktop-strip behavior
    const inGlass = (x, y, vw, vh, mode, floor, pillOn) =>
      v1('key_buttons_in_glass(__args.x, __args.y, __args.vw, __args.vh, __args.mode, false, KEY_BUTTONS_LOOK, 0, __args.floor, false, __args.pillOn)', {
        x,
        y,
        vw,
        vh,
        mode,
        floor,
        pillOn,
      })
    check(
      'seamless in_glass: point right of second-floor piece is false while pill is off and true while on; concave fillet matches stepped shape; 1-floor stays 44 px tall',
      [
        // 420x912 mobile, 4-button floor (166 px), point at (300, 846) => dy=66 (mid 2nd floor, right of piece)
        inGlass(300, 846, 420, 912, 'mobile', fourW, false),
        inGlass(300, 846, 420, 912, 'mobile', fourW, true),
        // 6-button floor (242 px), point at (330, 846) => dy=66
        inGlass(330, 846, 420, 912, 'mobile', sixW, false),
        inGlass(330, 846, 420, 912, 'mobile', sixW, true),
        // outer top-right corner sliver (165, 825 => dy=87): false off, true when full-width on
        inGlass(165, 825, 420, 912, 'mobile', fourW, false),
        inGlass(165, 825, 420, 912, 'mobile', fourW, true),
        // top-right edge of viewport on 2nd floor (419, 825): false off, true on
        inGlass(419, 825, 420, 912, 'mobile', fourW, false),
        inGlass(419, 825, 420, 912, 'mobile', fourW, true),
        // concave inward curve at (166, dy=44): (167, 867 => dy=45) inside glass, (172, 862 => dy=50) outside while off / inside while on
        inGlass(167, 867, 420, 912, 'mobile', fourW, false),
        inGlass(172, 862, 420, 912, 'mobile', fourW, false),
        inGlass(172, 862, 420, 912, 'mobile', fourW, true),
        // above 2nd floor (dy=89) stays false even while pill is on; 1-floor (floor=0) stays false at dy=66 while pill is on
        inGlass(300, 823, 420, 912, 'mobile', fourW, true),
        inGlass(300, 846, 420, 912, 'mobile', 0, true),
        // narrow desktop-strip (500x600, floor=202): (350, 530 => dy=70) false off, true on
        inGlass(350, 530, 500, 600, 'desktop-strip', 202, false),
        inGlass(350, 530, 500, 600, 'desktop-strip', 202, true),
      ],
      [false, true, false, true, false, true, false, true, true, false, true, false, false, false, true]
    )

    // 3. Live controller across states (a), (b), (c), (d), in-place `on` redraw without new registration,
    //    bare-glass press capture right of piece, withdrawal of lit pill, and narrow vs wide desktop
    const sHead = new FakeNode('head')
    const sBody = new FakeNode('body')
    const sUnder = new FakeNode('div')
    const sDoc = {
      head: sHead,
      body: sBody,
      activeElement: null,
      createElement: tag => new FakeNode(tag),
      createElementNS: (_ns, tag) => new FakeNode(tag),
      getElementById: () => null,
      querySelector: () => null,
      addEventListener(type, fn) {
        ;(this._ls ??= {})[type] ??= []
        this._ls[type].push(fn)
      },
      removeEventListener(type, fn) {
        const list = this._ls?.[type]
        if (list) this._ls[type] = list.filter(f => f !== fn)
      },
      fire(type, extra = {}) {
        const ev = { type, prevented: 0, stopped: 0, preventDefault() { this.prevented++ }, stopPropagation() { this.stopped++ }, ...extra }
        for (const fn of [...(this._ls?.[type] ?? [])]) fn(ev)
        return ev
      },
    }
    const sViewport = {
      width: 420,
      height: 912,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const sPointer = {
      matches: true,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const sWin = {
      innerWidth: 420,
      innerHeight: 912,
      visualViewport: sViewport,
      matchMedia: () => sPointer,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const sChanges = []
    const sReg = {
      name: 'voice',
      icon: 'M8 2v12',
      box: 16,
      label: 'Voice',
      title: 'Open voice chat',
      on: false,
      press: () => {},
      change: info => sChanges.push([info.drawn, info.height]),
    }
    sWin._key_buttons_pill = sReg
    const sItem = { id: 'kb-seamless', deephash: 'v-seamless-1', dispatch_task: () => ({ _on_cancel() {} }) }
    const sCtx = vm.createContext({
      _this: sItem,
      _item: label => (label == '#key_buttons' ? sItem : null),
      document: sDoc,
      window: sWin,
      KeyboardEvent: FakeKey,
      Date: { now: () => 5000 },
      performance: { now: () => 5000 },
      console: { warn: () => {}, error: () => {} },
    })
    vm.runInContext(code, sCtx)
    sCtx._on_welcome()
    const sCtrl = sWin._key_buttons
    const sBg = sBody.children.find(n => n.dataset.keyButtons == 'backdrop')
    const sFloor = sBg.children.find(n => n.className == 'key-buttons-bg-floor')
    const sFrame = sBg.children.find(n => n.className == 'key-buttons-bg-frame')
    const sStyle = sHead.children.find(n => n.dataset.keyButtons == 'style')
    const sPill = sBody.children.find(n => n.dataset.keyButtons == 'pill')
    const pillSvgBefore = sPill.children[0]
    const probePoint = (x, y) => {
      const ev = sDoc.fire('pointerdown', { target: sUnder, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true })
      sDoc.fire('pointerup', { target: sUnder, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true })
      return ev.stopped > 0
    }

    // (d) 1 floor, pill off: today's values
    const stateD = [
      sBg.className,
      sCtrl.pill_on,
      sCtrl.pill_height,
      sCtrl.guest_floor,
      sFloor.style.width,
      sStyle.textContent.includes(`.key-buttons-bg > .key-buttons-bg-pane { position: absolute; left: 0; right: 0; bottom: 0; height: 44px; box-sizing: border-box; background: ${look.backdrop.fill}; -webkit-backdrop-filter: blur(${look.backdrop.blur}); backdrop-filter: blur(${look.backdrop.blur}); border-top: 1px solid ${look.backdrop.border}; box-shadow: 0 0 ${look.backdrop.shadow_blur}px ${look.backdrop.shadow}; pointer-events: none }`),
    ]

    // (c) 1 floor, pill on (mutated on same registration object, no reassignment!)
    sChanges.length = 0
    sReg.on = true
    sCtrl.pill()
    const stateC = [
      sBg.className,
      sCtrl.pill_on,
      sCtrl.pill_height,
      sWin._key_buttons_pill === sReg,
      sPill.children[0] === pillSvgBefore,
      sChanges.slice(),
      sStyle.textContent.includes('.key-buttons-bg.pill-on > .key-buttons-bg-pane { border-top-width: 0; box-shadow: none; -webkit-clip-path: none; clip-path: none }'),
      sStyle.textContent.includes('.key-buttons-bg.pill-on > .key-buttons-bg-frame { display: none }'),
    ]

    // (a) 2 floors (reset + spacer + 4 unsplit guests = 216 px, then 6 = 292 px at 420 and 390), pill off
    const gPhone4_420 = gA(216, 420)
    const gPhone4_390 = gA(216, 390)
    const gPhone6_390 = gA(292, 390)
    const gPhone6_420 = gA(292, 420)
    sReg.on = false
    sCtrl.pill()
    sWin._key_buttons_guests = { buttons: ['a', 'b', 'c', 'd'].map(mkGuest) }
    sCtrl.guest()
    const stateA420_4 = [
      sBg.className,
      sCtrl.pill_on,
      sCtrl.guest_floor,
      sFloor.style.width,
      sFrame.innerHTML.includes(gPhone4_420.border_floor),
      sStyle.textContent.includes(gPhone4_420.clip_floor),
      probePoint(300, 846),
    ]
    sWin.innerWidth = 390
    sViewport.width = 390
    sWin.fire('resize')
    const stateA390_4 = [sFloor.style.width, sFrame.innerHTML.includes(gPhone4_390.border_floor), sStyle.textContent.includes(gPhone4_390.clip_floor)]
    sWin._key_buttons_guests = { buttons: ['a', 'b', 'c', 'd', 'e', 'f'].map(mkGuest) }
    sCtrl.guest()
    const stateA390_6 = [sFloor.style.width, sFrame.innerHTML.includes(gPhone6_390.border_floor), sStyle.textContent.includes(gPhone6_390.clip_floor)]
    sWin.innerWidth = 420
    sViewport.width = 420
    sWin.fire('resize')
    const stateA420_6 = [sFloor.style.width, sFrame.innerHTML.includes(gPhone6_420.border_floor), sStyle.textContent.includes(gPhone6_420.clip_floor), probePoint(330, 846)]

    // (b) 2 floors, pill on: mutated on the SAME sReg without a new registration!
    sChanges.length = 0
    sReg.on = true
    sCtrl.pill()
    const stateB420_6 = [
      sBg.className,
      sCtrl.pill_on,
      sCtrl.pill_height,
      sFloor.style.width,
      sPill.children[0] === pillSvgBefore,
      sChanges.slice(),
      probePoint(330, 846),
    ]

    // Toggle `on` back to false on same registration -> immediately restores stepped floor and glass hit-testing
    sReg.on = false
    sCtrl.pill()
    const stateBackOff = [sBg.className, sCtrl.pill_on, sFloor.style.width, probePoint(330, 846)]

    // Withdrawing a lit pill restores the stepped floor (no stale pill-on)
    sReg.on = true
    sCtrl.pill()
    delete sWin._key_buttons_pill
    sCtrl.pill()
    const afterLitWithdraw = [sBg.className, sCtrl.pill_on, sFloor.style.width, probePoint(330, 846)]

    // Re-register with on:true: 320 px phone (no pill fits) and wide desktop (desktop-split) never get pill-on;
    // narrow desktop (desktop-strip at 485 px with 6 guests) gets unified stepped floor off and full-width borderless on
    sWin._key_buttons_pill = sReg
    sReg.on = true
    sWin.innerWidth = 320
    sViewport.width = 320
    sCtrl.pill()
    const at320Lit = [sCtrl.pill_drawn, sCtrl.pill_on, sBg.className, sFloor.style.width]
    sPointer.matches = false
    sWin.innerWidth = 1000
    sViewport.width = 1000
    sPointer.fire('change')
    const atWideDesktopLit = [sCtrl.bg_mode, sCtrl.pill_drawn, sCtrl.pill_on, sBg.className]
    sWin.innerWidth = 485
    sViewport.width = 485
    sWin.fire('resize')
    const atDesktopFloorOn = [sCtrl.bg_mode, sCtrl.pill_drawn, sCtrl.pill_on, sBg.className, sFloor.style.width]
    sReg.on = false
    sCtrl.pill()
    const gDesk500 = v1('key_buttons_backdrop_geom(KEY_BUTTONS_LOOK, 0, 490, false, 202, 490, 44)')
    const atDesktopFloorOff = [sBg.className, sFloor.style.width, sFrame.innerHTML.includes(gDesk500.border_floor), sStyle.textContent.includes(gDesk500.clip_floor)]

    // Narrow desktop 12-button main-list group (394 px piece, 12 split -> fit_w=682, equivalent to
    // todoer_test.js lines 39955-40040: 2 fixed up/down, 3 optional talk/voice/dnd, 7 required):
    // when vw < floor_w + r (394 + 12 = 406), floor_span uses vw so emitted CSS clip/SVG frame and
    // key_buttons_in_glass agree at 396x600 (2 px inward turn) and 394x600 (flat rectangle), and
    // across every width from 300 to 683 px
    const mk12 = (name, fixed = false, optional = false) => ({
      name,
      title: name,
      icon: 'M3 8h10',
      ...(fixed ? { fixed: true } : {}),
      ...(optional ? { optional: true } : {}),
      press: () => {},
    })
    const main12 = [
      mk12('bell'),
      mk12('history'),
      mk12('talk', false, true),
      mk12('voice', false, true),
      mk12('agent'),
      mk12('done'),
      mk12('snooze'),
      mk12('cancel'),
      mk12('dnd', false, true),
      mk12('window'),
      mk12('up', true),
      mk12('down', true),
    ]
    const probeMouse = (x, y) => {
      const pd = sDoc.fire('pointerdown', { target: sUnder, clientX: x, clientY: y, pointerType: 'mouse', isPrimary: true })
      sDoc.fire('mousedown', { target: sUnder, clientX: x, clientY: y })
      sDoc.fire('pointerup', { target: sUnder, clientX: x, clientY: y, pointerType: 'mouse', isPrimary: true })
      const cl = sDoc.fire('click', { target: sUnder, clientX: x, clientY: y, detail: 1, pointerType: 'mouse' })
      return [pd.stopped > 0, cl.stopped > 0]
    }
    const readFloorDraw = () => {
      const clip = sStyle.textContent.match(/\.key-buttons-bg\.floor > \.key-buttons-bg-pane \{[^}]*clip-path: path\('([^']+)'\)/)?.[1] ?? ''
      const svg = sFrame.innerHTML.match(/<svg class="key-buttons-bg-svg floor"[^>]*>[\s\S]*?<\/svg>/)?.[0] ?? ''
      const maskW = Number(svg.match(/<mask id="key-buttons-bg-out-floor"[^>]*width="([0-9.]+)"/)?.[1] ?? NaN)
      const border = svg.match(/<path d="([^"]+)" fill="none"/)?.[1] ?? ''
      return { clip, maskW, border }
    }
    const pointInEmittedClip = (clip, x, y, vh) => {
      const flat = clip.match(/^M 0 0 H ([0-9.]+) V ([0-9.]+) H 0 Z$/)
      if (flat) {
        const [W, H2] = [Number(flat[1]), Number(flat[2])]
        const yp = y - (vh - H2)
        return x >= 0 && x <= W && yp >= 0 && yp <= H2
      }
      const step = clip.match(
        /^M 0 0 H ([0-9.]+) A ([0-9.]+) ([0-9.]+) 0 0 1 ([0-9.]+) ([0-9.]+) V ([0-9.]+) A ([0-9.]+) ([0-9.]+) 0 0 0 ([0-9.]+) ([0-9.]+) H ([0-9.]+) V ([0-9.]+) H 0 Z$/
      )
      if (!step) return null
      const [, , rOutS, , fwS, , , rInS, , , hFlS, wS, h2S] = step
      const [rOut, fw, rIn, hFl, W, H2] = [Number(rOutS), Number(fwS), Number(rInS), Number(hFlS), Number(wS), Number(h2S)]
      const yp = y - (vh - H2)
      if (x < 0 || x > W || yp < 0 || yp > H2) return false
      if (yp >= hFl) return true
      if (x <= fw) {
        if (x > fw - rOut && yp < rOut) return (x - (fw - rOut)) ** 2 + (yp - rOut) ** 2 <= rOut ** 2
        return true
      }
      if (rIn > 0 && x <= fw + rIn && yp >= hFl - rIn) {
        return (x - (fw + rIn)) ** 2 + (yp - (hFl - rIn)) ** 2 >= rIn ** 2
      }
      return false
    }

    sWin.innerHeight = 600
    sViewport.height = 600
    sWin._key_buttons_guests = { buttons: main12 }
    sWin.innerWidth = 396
    sViewport.width = 396
    sCtrl.guest()
    const draw396 = readFloorDraw()
    const press396 = {
      outside395_552: [pointInEmittedClip(draw396.clip, 395, 552, 600), probeMouse(395, 552)],
      insideTurn: [pointInEmittedClip(draw396.clip, 394.5, 555.5, 600), probeMouse(394.5, 555.5)],
      outsideTurn: [pointInEmittedClip(draw396.clip, 395, 555, 600), probeMouse(395, 555)],
      outerCornerCut: [pointInEmittedClip(draw396.clip, 393, 513, 600), probeMouse(393, 513)],
      inPiece: [pointInEmittedClip(draw396.clip, 380, 520, 600), probeMouse(380, 520)],
    }

    sWin.innerWidth = 394
    sViewport.width = 394
    sWin.fire('resize')
    const draw394 = readFloorDraw()
    const press394 = {
      corner393_513: [pointInEmittedClip(draw394.clip, 393, 513, 600), probeMouse(393, 513)],
      aboveTop: [pointInEmittedClip(draw394.clip, 393, 511, 600), probeMouse(393, 511)],
    }

    // Sweep every integer width 300..683 px: emitted clip, SVG border, and press test agree everywhere
    const sweepMismatches = []
    const sweepSplitWidths = []
    const sweepExtendedWrong = []
    for (let w = 300; w <= 683; w++) {
      sWin.innerWidth = w
      sViewport.width = w
      sWin.fire('resize')
      if (sCtrl.bg_mode == 'desktop-split') {
        sweepSplitWidths.push(w)
        continue
      }
      const fw = sCtrl.guest_floor
      const { clip, maskW, border } = readFloorDraw()
      const expectSpan = w < fw + 12 ? w : 682
      if (maskW !== expectSpan) sweepExtendedWrong.push([w, fw, maskW, expectSpan])
      const pts = []
      if (fw >= w) {
        if (border !== `M 0 36.5 H ${w}`) sweepMismatches.push([w, 'flat-border', border])
        pts.push([w - 1, 513], [w - 1, 511])
      } else {
        const rInVis = Math.min(12, w - fw)
        const dDiag = rInVis * (1 - 1 / Math.SQRT2)
        const expectedBorder = `M 0 36.5 H ${fw - 12} A 11.5 11.5 0 0 1 ${fw - 0.5} 48 V ${80 - rInVis} A ${rInVis + 0.5} ${rInVis + 0.5} 0 0 0 ${fw + rInVis} 80.5 H ${expectSpan}`
        if (border !== expectedBorder) sweepMismatches.push([w, 'step-border', border, expectedBorder])
        pts.push(
          [fw - 1, 513], // outer top-right corner cutout (open page)
          [fw + dDiag * 0.5, 556 - dDiag * 0.5], // just inside concave turn (glass)
          [fw + Math.min(w - fw - 0.1, dDiag + 0.2), 556 - (dDiag + 0.2)], // just outside concave turn (open page)
        )
        if (w - fw < 12) {
          // point inside a wrong 12 px turn arc but outside the real rInVis turn (open page)
          pts.push([fw + 0.5, 556 - rInVis - 1])
        }
      }
      for (const [px, py] of pts) {
        const drawn = pointInEmittedClip(clip, px, py, 600)
        const [pd, cl] = probeMouse(px, py)
        if (drawn !== pd || drawn !== cl) sweepMismatches.push([w, fw, px, py, drawn, pd, cl])
      }
    }

    sCtrl.dispose()
    delete sWin._key_buttons_pill
    delete sWin._key_buttons_guests
    check(
      'seamless controller: (d) 0-guest phone has 52 px reset tab, (c) pill open widens full-width and drops border, (a) 2-floor closed tracks reset+spacer+guests width, (b) 2-floor open widens full-width and blocks glass right of piece, in-place `on` redraws without re-registering, lit withdrawal and desktop-strip/split/320 behave cleanly',
      [stateD, stateC, stateA420_4, stateA390_4, stateA390_6, stateA420_6, stateB420_6, stateBackOff, afterLitWithdraw, at320Lit, atWideDesktopLit, atDesktopFloorOn, atDesktopFloorOff],
      [
        ['key-buttons-bg floor', false, 88, 52, '52px', true],
        ['key-buttons-bg floor pill-on', true, 88, true, true, [], true, true],
        ['key-buttons-bg floor', false, 216, '216px', true, true, false],
        ['216px', true, true],
        ['292px', true, true],
        ['292px', true, true, false],
        ['key-buttons-bg floor pill-on', true, 88, '100%', true, [], true],
        ['key-buttons-bg floor', false, '292px', false],
        ['key-buttons-bg floor', false, '292px', false],
        [false, false, 'key-buttons-bg floor', '292px'],
        ['desktop-split', false, false, 'key-buttons-bg desktop split'],
        ['desktop-strip', true, true, 'key-buttons-bg desktop floor pill-on', '100%'],
        ['key-buttons-bg desktop floor', '202px', true, true],
      ]
    )
    check(
      'seamless desktop narrow-turn parity: 12-button 394 px piece uses actual viewport span at 396x600 (2 px turn) and 394x600 (flat rect), and emitted clip/SVG agree with presses across 300..683 px',
      [draw396, press396, draw394, press394, sweepMismatches, sweepExtendedWrong, sweepSplitWidths],
      [
        {
          clip: 'M 0 0 H 382 A 12 12 0 0 1 394 12 V 42 A 2 2 0 0 0 396 44 H 396 V 88 H 0 Z',
          maskW: 396,
          border: 'M 0 36.5 H 382 A 11.5 11.5 0 0 1 393.5 48 V 78 A 2.5 2.5 0 0 0 396 80.5 H 396',
        },
        {
          outside395_552: [false, [false, false]],
          insideTurn: [true, [true, true]],
          outsideTurn: [false, [false, false]],
          outerCornerCut: [false, [false, false]],
          inPiece: [true, [true, true]],
        },
        {
          clip: 'M 0 0 H 394 V 88 H 0 Z',
          maskW: 394,
          border: 'M 0 36.5 H 394',
        },
        {
          corner393_513: [true, [true, true]],
          aboveTop: [false, [false, false]],
        },
        [],
        [],
        [682, 683],
      ]
    )
  }

  // ---- unified glass sheet contract (`sheet` on pill registration, `layer` in `change`) ----
  {
    const mkGuest = n => ({ name: n, title: n, icon: 'M3 8h10', press: () => {} })
    const fourW = 2 * 10 + 4 * 32 + 3 * 6 // 166 px

    // 1. Pure CSS: without `sheet` (or with `sheet: false`), output equals seamless bar byte-for-byte;
    //    with `sheet: true`, emits rules clearing fill, blur (-webkit- and standard), border, shadow, clip, and frame
    const css1Default = v1('key_buttons_css(KEY_BUTTONS_LOOK)')
    const css1False = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 0, false, 0, 0, 0, false)')
    const css1True = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 0, false, 0, 0, 0, true)')
    const css2Default = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 0, false, __args.fw, 420, 44)', { fw: fourW })
    const css2False = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 0, false, __args.fw, 420, 44, false)', { fw: fourW })
    const css2True = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 0, false, __args.fw, 420, 44, true)', { fw: fourW })
    const sheetPaneRule =
      '.key-buttons-bg.pill-on.pill-sheet > .key-buttons-bg-pane { background: none; -webkit-backdrop-filter: none; backdrop-filter: none; border-top: 0; box-shadow: none; -webkit-clip-path: none; clip-path: none }'
    const sheetFrameRule = '.key-buttons-bg.pill-on.pill-sheet > .key-buttons-bg-frame { display: none }'
    check(
      'sheet CSS: without sheet or sheet=false equals seamless bar byte-for-byte; sheet=true clears fill, blur, border, shadow, clip, and frame for 1 and 2 floors',
      [
        css1Default === css1False,
        css1Default.includes('pill-sheet'),
        css2Default === css2False,
        css2Default.includes('pill-sheet'),
        css1True.includes(sheetPaneRule),
        css1True.includes(sheetFrameRule),
        css2True.includes(sheetPaneRule),
        css2True.includes(sheetFrameRule),
      ],
      [true, false, true, false, true, true, true, true]
    )

    // 2. Live controller: `layer` in `change`, `sheet` in-place redraw (1 floor, 2 floors, desktop-strip/split, 320),
    //    press rejection preserved on glass area, and exact parity when `sheet` is absent or false
    const uHead = new FakeNode('head')
    const uBody = new FakeNode('body')
    const uUnder = new FakeNode('div')
    const uDoc = {
      head: uHead,
      body: uBody,
      activeElement: null,
      createElement: tag => new FakeNode(tag),
      createElementNS: (_ns, tag) => new FakeNode(tag),
      getElementById: () => null,
      querySelector: () => null,
      addEventListener(type, fn) {
        ;(this._ls ??= {})[type] ??= []
        this._ls[type].push(fn)
      },
      removeEventListener(type, fn) {
        const list = this._ls?.[type]
        if (list) this._ls[type] = list.filter(f => f !== fn)
      },
      fire(type, extra = {}) {
        const ev = { type, prevented: 0, stopped: 0, preventDefault() { this.prevented++ }, stopPropagation() { this.stopped++ }, ...extra }
        for (const fn of [...(this._ls?.[type] ?? [])]) fn(ev)
        return ev
      },
    }
    const uViewport = {
      width: 420,
      height: 912,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const uPointer = {
      matches: true,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const uWin = {
      innerWidth: 420,
      innerHeight: 912,
      visualViewport: uViewport,
      matchMedia: () => uPointer,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const uChanges = []
    const uReg = {
      name: 'voice',
      icon: 'M8 2v12',
      box: 16,
      label: 'Voice',
      title: 'Open voice chat',
      on: false,
      press: () => {},
      change: info => uChanges.push({ drawn: info.drawn, height: info.height, layer: info.layer, fill: info.glass?.fill }),
    }
    uWin._key_buttons_pill = uReg
    const uItem = { id: 'kb-sheet', deephash: 'v-sheet-1', dispatch_task: () => ({ _on_cancel() {} }) }
    const uCtx = vm.createContext({
      _this: uItem,
      _item: label => (label == '#key_buttons' ? uItem : null),
      document: uDoc,
      window: uWin,
      KeyboardEvent: FakeKey,
      Date: { now: () => 5000 },
      performance: { now: () => 5000 },
      console: { warn: () => {}, error: () => {} },
    })
    vm.runInContext(code, uCtx)
    uCtx._on_welcome()
    const uCtrl = uWin._key_buttons
    const uBg = uBody.children.find(n => n.dataset.keyButtons == 'backdrop')
    const uFloor = uBg.children.find(n => n.className == 'key-buttons-bg-floor')
    const uFrame = uBg.children.find(n => n.className == 'key-buttons-bg-frame')
    const uStyle = uHead.children.find(n => n.dataset.keyButtons == 'style')
    const uPill = uBody.children.find(n => n.dataset.keyButtons == 'pill')
    const pillSvgInit = uPill.children[0]
    const probeGlass = (x, y) => {
      const pd = uDoc.fire('pointerdown', { target: uUnder, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true })
      const md = uDoc.fire('mousedown', { target: uUnder, clientX: x, clientY: y, button: 0 })
      const cl = uDoc.fire('click', { target: uUnder, clientX: x, clientY: y, detail: 1, pointerType: 'touch' })
      uDoc.fire('pointerup', { target: uUnder, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true })
      return [pd.stopped > 0, md.prevented > 0 && md.stopped > 0, cl.prevented > 0 && cl.stopped > 0]
    }

    // Initial without `sheet`: reports layer = look.layer - 1 (87), matches seamless bar exactly
    const base1OffCss = uStyle.textContent
    const base1OffFrame = uFrame.innerHTML
    const base1OffCls = uBg.className
    uReg.on = true
    uCtrl.pill()
    const base1OnCss = uStyle.textContent
    const base1OnCls = uBg.className
    // Setting sheet: false explicitly equals omitted sheet byte-for-byte
    uReg.sheet = false
    uCtrl.pill()
    const sheetFalseMatchesBase = [uBg.className === base1OnCls, uStyle.textContent === base1OnCss, uFrame.innerHTML === base1OffFrame]

    // `sheet: true` while `on: false`: bar keeps its glass byte-for-byte
    uReg.on = false
    uReg.sheet = true
    uCtrl.pill()
    const sheetWhileOff = [uCtrl.pill_sheet, uBg.className === base1OffCls, uStyle.textContent === base1OffCss]

    // 0-guest phone (2 floors with reset tab), `on: true` and `sheet: true` in place (same registration object, same SVG element)
    uReg.on = true
    uCtrl.pill()
    const oneFloorSheet = [
      uCtrl.pill_on,
      uCtrl.pill_sheet,
      uCtrl.pill_height,
      uBg.className,
      uStyle.textContent.includes(sheetPaneRule),
      uStyle.textContent.includes(sheetFrameRule),
      uPill.children[0] === pillSvgInit,
      probeGlass(380, 890), // inside 1st-floor glass area -> still blocked
      probeGlass(380, 850), // inside widened 2nd-floor glass while pill is on -> blocked
      probeGlass(380, 820), // above 2nd-floor -> passes
    ]

    // In-place toggle of `sheet` alone (true -> false -> true) redraws without a new registration
    uReg.sheet = false
    uCtrl.pill()
    const afterSheetOffInPlace = [uCtrl.pill_sheet, uBg.className === base1OnCls, uStyle.textContent === base1OnCss]
    uReg.sheet = true
    uCtrl.pill()
    const afterSheetOnInPlace = [uCtrl.pill_sheet, uBg.className, uStyle.textContent.includes(sheetPaneRule)]

    // 2 floors (4 guests at 420 px): height jumps to 88 with layer 87, sheet stays active, glass taps still stopped
    uChanges.length = 0
    uWin._key_buttons_guests = { buttons: ['a', 'b', 'c', 'd'].map(mkGuest) }
    uCtrl.guest()
    const twoFloorSheet = [
      uCtrl.pill_on,
      uCtrl.pill_sheet,
      uCtrl.pill_height,
      uBg.className,
      uFloor.style.width,
      uStyle.textContent.includes(sheetPaneRule),
      uStyle.textContent.includes(sheetFrameRule),
      uStyle.textContent.includes('.key-buttons-bg.floor > .key-buttons-bg-pane { height: 88px;'),
      uChanges.slice(),
      probeGlass(380, 890), // 1st floor glass -> blocked
      probeGlass(300, 846), // widened 2nd floor glass right of buttons -> blocked
      probeGlass(300, 820), // above 2nd floor -> passes
    ]

    // 2 floors: in-place `sheet: false` matches seamless 2-floor open byte-for-byte
    uReg.sheet = false
    uCtrl.pill()
    const twoFloorNoSheetCls = uBg.className
    const twoFloorNoSheetHasRule = uStyle.textContent.includes('pill-sheet')
    uReg.sheet = true
    uCtrl.pill()

    // Narrow to 320 px (pill not drawn) -> reports drawn: false with layer 87, clears pill_sheet & CSS rule
    uChanges.length = 0
    uWin.innerWidth = 320
    uViewport.width = 320
    uWin.fire('resize')
    const at320Undrawn = [uCtrl.pill_drawn, uCtrl.pill_sheet, uBg.className, uStyle.textContent.includes('pill-sheet'), uChanges.slice()]

    // Desktop-strip (485x600 fine pointer, 6 guests) vs desktop-split (1000x600)
    uChanges.length = 0
    uPointer.matches = false
    uWin._key_buttons_guests = { buttons: ['a', 'b', 'c', 'd', 'e', 'f'].map(mkGuest) }
    uWin.innerWidth = 485
    uWin.innerHeight = 600
    uViewport.width = 485
    uViewport.height = 600
    uCtrl.guest()
    const desktopStripSheet = [uCtrl.bg_mode, uCtrl.pill_sheet, uBg.className, uStyle.textContent.includes(sheetPaneRule), uChanges.slice()]
    uChanges.length = 0
    uWin.innerWidth = 1000
    uViewport.width = 1000
    uWin.fire('resize')
    const desktopSplitNoSheet = [uCtrl.bg_mode, uCtrl.pill_sheet, uBg.className, uStyle.textContent.includes('pill-sheet'), uChanges.slice()]

    // Return to mobile 420x912, then withdraw and re-register + dispose -> both notify with layer 87
    uPointer.matches = true
    uWin.innerWidth = 420
    uWin.innerHeight = 912
    uViewport.width = 420
    uViewport.height = 912
    uWin.fire('resize')
    uChanges.length = 0
    delete uWin._key_buttons_pill
    uCtrl.pill()
    const withdrawNotify = [uCtrl.pill_sheet, uBg.className, uStyle.textContent.includes('pill-sheet'), uChanges.slice()]
    uWin._key_buttons_pill = uReg
    uCtrl.pill()
    uChanges.length = 0
    uCtrl.dispose()
    delete uWin._key_buttons_pill
    delete uWin._key_buttons_guests
    const disposeNotify = [uCtrl.pill_sheet, uChanges.slice()]

    check(
      'sheet controller: reports layer 87 in change, clears bar glass on 1 and 2 floors (and desktop-strip) only when drawn+on+sheet, keeps glass press rejection, redraws in-place on sheet toggle, and matches seamless bar byte-for-byte without sheet',
      [
        sheetFalseMatchesBase,
        sheetWhileOff,
        oneFloorSheet,
        afterSheetOffInPlace,
        afterSheetOnInPlace,
        twoFloorSheet,
        [twoFloorNoSheetCls, twoFloorNoSheetHasRule],
        at320Undrawn,
        desktopStripSheet,
        desktopSplitNoSheet,
        withdrawNotify,
        disposeNotify,
      ],
      [
        [true, true, true],
        [false, true, true],
        [true, true, 88, 'key-buttons-bg floor pill-on pill-sheet', true, true, true, [true, true, true], [true, true, true], [false, false, false]],
        [false, true, true],
        [true, 'key-buttons-bg floor pill-on pill-sheet', true],
        [
          true,
          true,
          88,
          'key-buttons-bg floor pill-on pill-sheet',
          '100%',
          true,
          true,
          true,
          [],
          [true, true, true],
          [true, true, true],
          [false, false, false],
        ],
        ['key-buttons-bg floor pill-on', false],
        [false, false, 'key-buttons-bg floor', false, [{ drawn: false, height: 0, layer: look.layer - 1, fill: look.backdrop.fill }]],
        [
          'desktop-strip',
          true,
          'key-buttons-bg desktop floor pill-on pill-sheet',
          true,
          [{ drawn: true, height: 88, layer: look.layer - 1, fill: look.backdrop.fill }],
        ],
        ['desktop-split', false, 'key-buttons-bg desktop split', false, [{ drawn: false, height: 0, layer: look.layer - 1, fill: look.backdrop.fill }]],
        [false, 'key-buttons-bg floor', false, [{ drawn: false, height: 0, layer: look.layer - 1, fill: look.backdrop.fill }]],
        [false, [{ drawn: false, height: 0, layer: look.layer - 1, fill: look.backdrop.fill }]],
      ]
    )
  }

  // ---- sheet-trim custom property ----
  {
    const trimRule = ':root:not(.key-buttons-away) { --key-buttons-sheet-trim: 0px }'

    // --key-buttons-sheet-trim rule appears ONLY in the sheet-on branch and clears on off / withdraw / dispose
    const cssOff = v1('key_buttons_css(KEY_BUTTONS_LOOK)')
    const cssOn = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 0, false, 0, 0, 0, true)')
    const css2On = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 0, false, 166, 420, 44, true)')

    const tHead = new FakeNode('head')
    const tBody = new FakeNode('body')
    const tDocEl = new FakeNode('html')
    const tDoc = {
      head: tHead,
      body: tBody,
      documentElement: tDocEl,
      activeElement: null,
      hasFocus: () => true,
      createElement: tag => new FakeNode(tag),
      createElementNS: (_ns, tag) => new FakeNode(tag),
      getElementById: () => null,
      querySelector: () => null,
      addEventListener() {},
      removeEventListener() {},
    }
    const tViewport = { width: 420, height: 912, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} }
    const tWin = {
      innerWidth: 420,
      innerHeight: 912,
      visualViewport: tViewport,
      _focused: true,
      matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
      addEventListener() {},
      removeEventListener() {},
    }
    const tReg = { name: 'voice', icon: 'M8 2v12', box: 16, label: 'Voice', title: 'Voice', on: false, sheet: false, press: () => {}, change: () => {} }
    tWin._key_buttons_pill = tReg
    const tItem = { id: 'kb-trim', deephash: 'v-trim-1', dispatch_task: () => ({ _on_cancel() {} }) }
    const tCtx = vm.createContext({
      _this: tItem,
      _item: label => (label == '#key_buttons' ? tItem : null),
      document: tDoc,
      window: tWin,
      KeyboardEvent: FakeKey,
      Date: { now: () => 5000 },
      performance: { now: () => 5000 },
      console: { warn: () => {}, error: () => {} },
    })
    vm.runInContext(code, tCtx)
    tCtx._on_welcome()
    const tCtrl = tWin._key_buttons
    const tStyle = () => tHead.children.find(n => n.dataset.keyButtons == 'style') ?? null

    const trimInit = tStyle().textContent.includes(trimRule)
    tReg.on = true
    tReg.sheet = true
    tCtrl.pill()
    const trimSheetOn = tStyle().textContent.includes(trimRule)
    tReg.sheet = false
    tCtrl.pill()
    const trimSheetOff = tStyle().textContent.includes(trimRule)
    tReg.sheet = true
    tCtrl.pill()
    delete tWin._key_buttons_pill
    tCtrl.pill()
    const trimAfterWithdraw = tStyle().textContent.includes(trimRule)
    tWin._key_buttons_pill = tReg
    tCtrl.pill()
    const trimRestored = tStyle().textContent.includes(trimRule)
    tCtrl.dispose()
    const trimAfterDispose = tStyle() === null
    delete tWin._key_buttons_pill

    check(
      'sheet-trim property: emitted only in sheet-on CSS as :root:not(.key-buttons-away) { --key-buttons-sheet-trim: 0px }, cleared on sheet off, withdrawal, and disposal',
      [
        cssOff.includes('--key-buttons-sheet-trim'),
        cssOn.includes(trimRule),
        css2On.includes(trimRule),
        trimInit,
        trimSheetOn,
        trimSheetOff,
        trimAfterWithdraw,
        trimRestored,
        trimAfterDispose,
      ],
      [false, true, true, false, true, false, false, true, true]
    )
  }


  // ---- phone second-row clear-and-top (reset) button: table, action, place, spacer rule, glass ----
  {
    const resetSpec = v1('KEY_BUTTONS_RESET')
    const topSpec = buttons.find(b => b.name == 'top')
    const cssDefault = v1('key_buttons_css(KEY_BUTTONS_LOOK)')
    const touchReload = v1('key_buttons_reload_touch(KEY_BUTTONS_LOOK)')

    check(
      'reset table, icon & CSS: names header clear selector (no nested keys), plain title without Escape, cross-under-bar icon distinct from top, sits on phone second floor far left (10/50, 32 px), shifts phone guests by 0/38/50 px, and hides under key-buttons-away',
      [
        resetSpec.name,
        resetSpec.clear,
        'keys' in resetSpec,
        resetSpec.title,
        /^M[\d\s.,MmLlHhVvAa-]+$/.test(resetSpec.icon),
        resetSpec.icon !== topSpec.icon,
        cssDefault.includes('.key-buttons-away :is(.key-buttons, .key-buttons-reload, .key-buttons-reset,'),
        cssDefault.includes(`.key-buttons-reset { position: fixed; left: ${touchReload.left}px; bottom: ${look.size + 3 * look.bottom}px; z-index: ${look.layer};`),
        cssDefault.includes(`width: ${look.size}px; height: ${look.size}px;`),
        cssDefault.includes('.key-buttons-reset[hidden] { display: none }'),
        cssDefault.includes(`.key-buttons-guests.floor.touch { left: ${touchReload.left}px; bottom: ${look.size + 3 * look.bottom}px }`),
        cssDefault.includes(`.key-buttons-guests.floor.touch.beside { left: ${touchReload.left + look.size + look.gap}px }`),
        cssDefault.includes(`.key-buttons-guests.floor.touch.spaced { left: ${touchReload.left + look.size + look.group}px }`),
      ],
      [
        'reset',
        '.header .editor .buttons > .button.clear',
        false,
        'Clear the box and scroll to the top',
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
      ]
    )

    // key_buttons_reset: dispatches mousedown on header MindBox clear control then Ctrl+Alt+Up;
    // never takes an item editor's clear control; skips step 1 when header control is absent
    const runResetAction = ({ hasHeaderClear, hasItemClear, focusedTarget }) => {
      const order = []
      const selectors = []
      const headerClear = new FakeNode('div')
      headerClear.dispatchEvent = ev => {
        order.push(`header-clear ${ev.type} b=${ev.button} bs=${ev.buttons} bub=${ev.bubbles ? 1 : 0} can=${ev.cancelable ? 1 : 0} comp=${ev.composed ? 1 : 0}`)
      }
      const itemClear = new FakeNode('div')
      itemClear.dispatchEvent = ev => order.push(`item-clear ${ev.type}`)
      const bodyNode = new FakeNode('body')
      bodyNode.dispatchEvent = ev => order.push(`body ${ev.type} ${ev.code} c=${ev.ctrlKey ? 1 : 0} a=${ev.altKey ? 1 : 0}`)
      const activeNode = focusedTarget ? new FakeNode('textarea') : null
      if (activeNode) activeNode.dispatchEvent = ev => order.push(`active ${ev.type} ${ev.code} c=${ev.ctrlKey ? 1 : 0} a=${ev.altKey ? 1 : 0}`)
      const actionDoc = {
        body: bodyNode,
        documentElement: new FakeNode('html'),
        activeElement: activeNode,
        querySelector: sel => {
          selectors.push(sel)
          if (sel === '.header .editor .buttons > .button.clear') return hasHeaderClear ? headerClear : null
          if (sel.includes('.button.clear')) return hasItemClear ? itemClear : null
          return null
        },
      }
      const res = v1(
        'key_buttons_reset(__args.doc, (type, init) => ({ type, ...init }), (type, init) => ({ type, ...init }))',
        { doc: actionDoc }
      )
      return { cleared: res.cleared, sentLen: res.sent.length, selectors, order }
    }
    const topOn = who => [
      `${who} keydown ControlLeft c=1 a=0`,
      `${who} keydown AltLeft c=1 a=1`,
      `${who} keydown ArrowUp c=1 a=1`,
      `${who} keyup ArrowUp c=1 a=1`,
      `${who} keyup AltLeft c=1 a=0`,
      `${who} keyup ControlLeft c=0 a=0`,
    ]
    check(
      'reset action: dispatches header MindBox clear mousedown then Top keys (no Escape), ignores item editor clear control, and sends Top alone when header clear control is absent',
      [
        runResetAction({ hasHeaderClear: true, hasItemClear: true, focusedTarget: false }),
        runResetAction({ hasHeaderClear: false, hasItemClear: true, focusedTarget: false }),
        runResetAction({ hasHeaderClear: true, hasItemClear: false, focusedTarget: true }),
      ],
      [
        {
          cleared: true,
          sentLen: 6,
          selectors: ['.header .editor .buttons > .button.clear'],
          order: ['header-clear mousedown b=0 bs=1 bub=1 can=1 comp=1', ...topOn('body')],
        },
        {
          cleared: false,
          sentLen: 6,
          selectors: ['.header .editor .buttons > .button.clear'],
          order: topOn('body'),
        },
        {
          cleared: true,
          sentLen: 6,
          selectors: ['.header .editor .buttons > .button.clear'],
          order: ['header-clear mousedown b=0 bs=1 bub=1 can=1 comp=1', ...topOn('active')],
        },
      ]
    )

    // Pure floor width math: desktop unaffected, phone with 0/2/6/7/8/9 guests with and without spacer
    const fw = (count, fixed, left, size, own, spaced) =>
      v1('key_buttons_floor_width(__args.count, __args.fixed, __args.left, __args.size, KEY_BUTTONS_LOOK, __args.own, __args.spaced)', {
        count,
        fixed,
        left,
        size,
        own,
        spaced,
      })
    check(
      'reset floor width helper: desktop unchanged; phone counts reset button (52 px alone) and adds 12 px spacer only when spaced && guests > 0',
      [
        fw(6, 2, 14, 24, false, false), // desktop split 6 = 214
        fw(0, 0, 10, 32, true, false),  // phone reset alone = 52
        fw(0, 0, 10, 32, true, true),   // phone reset alone with spaced=true still 52
        fw(2, 2, 10, 32, true, true),   // phone reset + spacer + up/down = 140
        fw(2, 2, 10, 32, true, false),  // phone reset + up/down unspaced = 128
        fw(6, 2, 10, 32, true, true),   // phone reset + spacer + up/down + spacer + 4 bins = 304
        fw(6, 2, 10, 32, true, false),  // phone reset + up/down + spacer + 4 bins unspaced = 292
        fw(7, 0, 10, 32, true, false),  // phone reset + 7 unsplit = 318 (fits 320 without spacer)
        fw(7, 0, 10, 32, true, true),   // phone reset + spacer + 7 unsplit = 330 (> 320)
        fw(8, 2, 10, 32, true, false),  // phone reset + 8 split = 368 (fits 375 without spacer)
        fw(8, 2, 10, 32, true, true),   // phone reset + spacer + 8 split = 380 (fits 390, > 375)
      ],
      [214, 52, 52, 140, 128, 304, 292, 318, 330, 368, 380]
    )

    // Live controller: visibility, placement, spacer rule (with/without room, optional-button priority), tap & glass
    const rHead = new FakeNode('head')
    const rBody = new FakeNode('body')
    const rUnder = new FakeNode('div')
    const rDocEl = new FakeNode('html')
    const rSent = []
    const rHeaderClear = new FakeNode('div')
    rHeaderClear.dispatchEvent = ev => {
      rSent.push(`header-clear ${ev.type} b=${ev.button} bs=${ev.buttons} bub=${ev.bubbles ? 1 : 0} can=${ev.cancelable ? 1 : 0} comp=${ev.composed ? 1 : 0}`)
    }
    const rItemClear = new FakeNode('div')
    rItemClear.dispatchEvent = ev => rSent.push(`item-clear ${ev.type}`)
    let rHasHeaderClear = true
    rBody.dispatchEvent = ev => {
      rSent.push(`${ev.type} ${ev.code} c=${ev.ctrlKey ? 1 : 0} a=${ev.altKey ? 1 : 0}`)
    }
    const rDoc = {
      head: rHead,
      body: rBody,
      documentElement: rDocEl,
      activeElement: null,
      visibilityState: 'visible',
      hasFocus: () => true,
      createElement: tag => new FakeNode(tag),
      createElementNS: (_ns, tag) => new FakeNode(tag),
      getElementById: () => null,
      querySelector: sel =>
        sel === '.header .editor .buttons > .button.clear'
          ? rHasHeaderClear
            ? rHeaderClear
            : null
          : sel.includes('.button.clear')
            ? rItemClear
            : null,
      addEventListener(type, fn) {
        ;(this._ls ??= {})[type] ??= []
        this._ls[type].push(fn)
      },
      removeEventListener(type, fn) {
        if (this._ls?.[type]) this._ls[type] = this._ls[type].filter(f => f !== fn)
      },
      fire(type, extra = {}) {
        const ev = { type, prevented: 0, stopped: 0, preventDefault() { this.prevented++ }, stopPropagation() { this.stopped++ }, ...extra }
        for (const fn of [...(this._ls?.[type] ?? [])]) fn(ev)
        return ev
      },
    }
    const rViewport = {
      width: 390,
      height: 844,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const rPointer = {
      matches: true,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const rWarns = []
    const rWin = {
      innerWidth: 390,
      innerHeight: 844,
      visualViewport: rViewport,
      _focused: true,
      _modal_visible: () => false,
      matchMedia: q => (q == '(pointer: coarse)' ? rPointer : { matches: false }),
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const rItem = { id: 'kb-reset', deephash: 'v-reset-1', dispatch_task: () => ({ _on_cancel() {} }) }
    class FakeMouse {
      constructor(type, init = {}) {
        Object.assign(this, { type, isTrusted: false }, init)
      }
    }
    const rCtx = vm.createContext({
      _this: rItem,
      _item: label => (label == '#key_buttons' ? rItem : null),
      document: rDoc,
      window: rWin,
      KeyboardEvent: FakeKey,
      MouseEvent: FakeMouse,
      Date: { now: () => 5000 },
      performance: { now: () => 5000 },
      console: { warn: m => rWarns.push(m), error: () => {} },
    })
    vm.runInContext(code, rCtx)
    rCtx._on_welcome()
    const rCtrl = rWin._key_buttons
    const rBtn = rBody.children.find(n => n.dataset.keyButtons == 'reset')
    const rGuests = rBody.children.find(n => n.dataset.keyButtons == 'guests')
    const rReload = rBody.children.find(n => n.dataset.keyButtons == 'reload')
    const rBg = rBody.children.find(n => n.dataset.keyButtons == 'backdrop')
    const mkG = (name, fixed = false, optional = false) => ({
      name,
      title: name,
      icon: 'M3 8h10',
      ...(fixed ? { fixed: true } : {}),
      ...(optional ? { optional: true } : {}),
      press: () => {},
    })
    const snap = () => [
      rBtn.hidden,
      rGuests.hidden,
      rGuests.className,
      rCtrl.reset_spaced,
      rCtrl.guest_floor,
      rGuests.children.filter(b => b.hidden).map(b => b.dataset.guest),
    ]

    // 1. Phone 390 px, 0 guests: reset visible at 52 px tab, guests hidden, no spacer
    const phone0 = [snap(), rBg.className, rBtn.tabIndex, rBtn.title, rBtn.attrs['aria-label']]
    // 2. Phone 320 px (narrowest test width), 0 guests: reload hides, reset STILL visible (52 px tab)
    rWin.innerWidth = 320
    rViewport.width = 320
    rWin.fire('resize')
    const phone320_0 = [rReload.hidden, rBtn.hidden, rCtrl.guest_floor, rCtrl.reset_spaced]
    // 3. Phone 320 px + 6 split guests (up, down + 4 bins): fits WITH spacer (304 <= 320)
    rWin._key_buttons_guests = { buttons: [mkG('agent'), mkG('done'), mkG('snooze'), mkG('cancel'), mkG('up', true), mkG('down', true)] }
    rCtrl.guest()
    const phone320_6split = snap()
    // 4. Phone 320 px + 7 unsplit guests: fits WITHOUT spacer (318 <= 320 < 330) -> drops spacer!
    rWin._key_buttons_guests = { buttons: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(n => mkG(n)) }
    rCtrl.guest()
    const phone320_7unsplit = snap()
    // 5. Exact spacer boundary with 8 split guests (up, down + 6 required): 379 -> unspaced (368), 380 -> spaced (380), 390 -> spaced (380)
    const split8Req = [
      mkG('bell'), mkG('history'), mkG('agent'), mkG('done'), mkG('snooze'), mkG('cancel'),
      mkG('up', true), mkG('down', true),
    ]
    rWin._key_buttons_guests = { buttons: split8Req }
    rWin.innerWidth = 379
    rViewport.width = 379
    rCtrl.guest()
    const split8_379 = snap()
    rWin.innerWidth = 380
    rViewport.width = 380
    rWin.fire('resize')
    const split8_380 = snap()
    // 6. Optional button priority: 375 px with 7 required + 1 optional (dnd) = 8 split guests -> drops spacer (368 <= 375 < 380), keeps dnd visible!
    const split7Req1Opt = [
      mkG('bell'), mkG('agent'), mkG('done'), mkG('snooze'), mkG('cancel'), mkG('dnd', false, true),
      mkG('up', true), mkG('down', true),
    ]
    rWin.innerWidth = 375
    rViewport.width = 375
    rWin._key_buttons_guests = { buttons: split7Req1Opt }
    rCtrl.guest()
    const optPriority375 = snap()
    // 7. 390 px with 7 required + 2 optional (voice, dnd) = 9 split guests -> drops voice (406 > 390), then spacer fits for remaining 8 (380 <= 390)!
    const split7Req2Opt = [
      mkG('bell'), mkG('agent'), mkG('done'), mkG('snooze'), mkG('cancel'), mkG('voice', false, true), mkG('dnd', false, true),
      mkG('up', true), mkG('down', true),
    ]
    rWin.innerWidth = 390
    rViewport.width = 390
    rWin._key_buttons_guests = { buttons: split7Req2Opt }
    rCtrl.guest()
    const optThenSpacer390 = snap()
    // 8. 375 px with 8 required + 1 optional (dnd) = 9 split guests -> drops dnd (406 > 375), remaining 8 = 368 <= 375 < 380 -> drops spacer too!
    rWin.innerWidth = 375
    rViewport.width = 375
    rWin._key_buttons_guests = { buttons: [...split8Req.slice(0, 6), mkG('dnd', false, true), ...split8Req.slice(6)] }
    rCtrl.guest()
    const optAndNoSpacer375 = snap()
    // 9. Phone 390 px with up/down only (fixed-only 2 guests): spaced = true, floor_w = 140
    rWin.innerWidth = 390
    rViewport.width = 390
    rWin._key_buttons_guests = { buttons: [mkG('up', true), mkG('down', true)] }
    rCtrl.guest()
    const phone390_upDown = snap()

    // 10. Real tap on reset dispatches header clear mousedown then Ctrl+Alt+Up (or Top alone without header clear; nothing when modal visible); tap in 18 px spacer (x=51) retargeted onto reset is rejected with warning
    rBtn.getBoundingClientRect = () => ({ left: 10, right: 42, top: 762, bottom: 794, width: 32, height: 32 })
    rGuests.children[0].getBoundingClientRect = () => ({ left: 60, right: 92, top: 762, bottom: 794, width: 32, height: 32 })
    const mdR = rBtn.fire('mousedown')
    const cmR = rBtn.fire('contextmenu')
    const tsR = rBtn.fire('touchstart', { touches: [{ clientX: 26, clientY: 778 }] })
    rWarns.length = 0
    rSent.length = 0
    rDoc.fire('pointerdown', { target: rBtn, clientX: 51, clientY: 778, pointerType: 'touch', isPrimary: true })
    rDoc.fire('pointerup', { target: rBtn, clientX: 51, clientY: 778, pointerType: 'touch', isPrimary: true })
    const capSpacer = rDoc.fire('click', { target: rBtn, detail: 1, pointerType: 'touch', timeStamp: 100 })
    if (!capSpacer.stopped) rBtn.fire('click', { detail: 1, pointerType: 'touch', timeStamp: 100 })
    const spacerRejected = [capSpacer.stopped, [...rSent], [...rWarns]]
    rWarns.length = 0
    rSent.length = 0
    rHasHeaderClear = true
    rDoc.fire('pointerdown', { target: rBtn, clientX: 26, clientY: 778, pointerType: 'touch', isPrimary: true })
    rDoc.fire('pointerup', { target: rBtn, clientX: 26, clientY: 778, pointerType: 'touch', isPrimary: true })
    rBtn.fire('click', { detail: 1, pointerType: 'touch', timeStamp: 4995 })
    const goodTap = [[mdR.prevented, mdR.stopped, cmR.prevented, cmR.stopped, tsR.stopped], [...rSent], [...rWarns]]
    rSent.length = 0
    rHasHeaderClear = false
    rDoc.fire('pointerdown', { target: rBtn, clientX: 26, clientY: 778, pointerType: 'touch', isPrimary: true })
    rDoc.fire('pointerup', { target: rBtn, clientX: 26, clientY: 778, pointerType: 'touch', isPrimary: true })
    rBtn.fire('click', { detail: 1, pointerType: 'touch', timeStamp: 4995 })
    const tapNoClear = [...rSent]
    rSent.length = 0
    rHasHeaderClear = true
    rWin._modal_visible = () => true
    rBtn.fire('click', { detail: 1, pointerType: 'touch', timeStamp: 4995 })
    const tapModalOpen = [...rSent]
    rWin._modal_visible = () => false

    // 11. Keyboard up on phone hides reset; desktop (fine pointer, wide and narrow) NEVER shows reset
    const rEd = new FakeNode('textarea')
    rEd.id = 'textarea-mindbox'
    rDoc.activeElement = rEd
    rViewport.height = 500
    rViewport.fire('resize')
    const phoneKbdUp = [rBtn.hidden, rGuests.hidden, rCtrl.guest_floor]
    rViewport.height = 844
    rDoc.activeElement = null
    rPointer.matches = false
    rWin.innerWidth = 1000
    rViewport.width = 1000
    rPointer.fire('change')
    const deskWide = [rBtn.hidden, rCtrl.bg_mode, rCtrl.reset_spaced]
    rWin.innerWidth = 420
    rViewport.width = 420
    rWin._key_buttons_guests = { buttons: [] }
    rCtrl.guest()
    const deskNarrow0 = [rBtn.hidden, rCtrl.bg_mode, rBg.className, rCtrl.guest_floor, rCtrl.reset_spaced]
    rWin._key_buttons_guests = { buttons: [mkG('up', true), mkG('down', true)] }
    rCtrl.guest()
    const deskNarrow2 = [rBtn.hidden, rGuests.className, rCtrl.guest_floor, rCtrl.reset_spaced]
    rCtrl.dispose()
    delete rWin._key_buttons_guests
    const afterDispose = rBody.children.filter(n => n.dataset.keyButtons == 'reset').length

    check(
      'reset controller: place, narrow-phone fit, spacer rule (with/without room & optional priority), glass rejection in spacer, tap keys, keyboard/desktop hiding, and dispose',
      [
        phone0,
        phone320_0,
        phone320_6split,
        phone320_7unsplit,
        split8_379,
        split8_380,
        optPriority375,
        optThenSpacer390,
        optAndNoSpacer375,
        phone390_upDown,
        spacerRejected,
        goodTap,
        tapNoClear,
        tapModalOpen,
        phoneKbdUp,
        deskWide,
        deskNarrow0,
        deskNarrow2,
        afterDispose,
      ],
      [
        [[false, true, 'key-buttons-guests floor touch beside', false, 52, []], 'key-buttons-bg floor', -1, resetSpec.title, resetSpec.title],
        [true, false, 52, false],
        [false, false, 'key-buttons-guests floor touch spaced', true, 304, []],
        [false, false, 'key-buttons-guests floor touch beside', false, 318, []],
        [false, false, 'key-buttons-guests floor touch beside', false, 368, []],
        [false, false, 'key-buttons-guests floor touch spaced', true, 380, []],
        [false, false, 'key-buttons-guests floor touch beside', false, 368, []],
        [false, false, 'key-buttons-guests floor touch spaced', true, 380, ['voice']],
        [false, false, 'key-buttons-guests floor touch beside', false, 368, ['dnd']],
        [false, false, 'key-buttons-guests floor touch spaced', true, 140, []],
        [1, [], ['key buttons: a tap on "reset" was not taken: it began on the glass beside the button']],
        [
          [1, 1, 1, 1, 1],
          [
            'header-clear mousedown b=0 bs=1 bub=1 can=1 comp=1',
            'keydown ControlLeft c=1 a=0',
            'keydown AltLeft c=1 a=1',
            'keydown ArrowUp c=1 a=1',
            'keyup ArrowUp c=1 a=1',
            'keyup AltLeft c=1 a=0',
            'keyup ControlLeft c=0 a=0',
          ],
          [],
        ],
        [
          'keydown ControlLeft c=1 a=0',
          'keydown AltLeft c=1 a=1',
          'keydown ArrowUp c=1 a=1',
          'keyup ArrowUp c=1 a=1',
          'keyup AltLeft c=1 a=0',
          'keyup ControlLeft c=0 a=0',
        ],
        [],
        [true, true, 0],
        [true, 'desktop-split', false],
        [true, 'desktop-strip', 'key-buttons-bg desktop', 0, false],
        [true, 'key-buttons-guests floor', 82, false],
        0,
      ]
    )

    // Rule 1: on a full phone second row, give up spacer -> optional guests -> reset button LAST;
    // when reset steps aside, guests keep their exact pre-change layout and reset returns on resize or guest shrink
    const sHead = new FakeNode('head')
    const sBody = new FakeNode('body')
    const sDocEl = new FakeNode('html')
    const sDoc = {
      head: sHead,
      body: sBody,
      documentElement: sDocEl,
      activeElement: null,
      visibilityState: 'visible',
      hasFocus: () => true,
      createElement: tag => new FakeNode(tag),
      createElementNS: (_ns, tag) => new FakeNode(tag),
      getElementById: () => null,
      querySelector: () => null,
      addEventListener(type, fn) { ;(this._ls ??= {})[type] ??= []; this._ls[type].push(fn) },
      removeEventListener(type, fn) { if (this._ls?.[type]) this._ls[type] = this._ls[type].filter(f => f !== fn) },
      fire(type, extra = {}) {
        const ev = { type, prevented: 0, stopped: 0, preventDefault() { this.prevented++ }, stopPropagation() { this.stopped++ }, ...extra }
        for (const fn of [...(this._ls?.[type] ?? [])]) fn(ev)
        return ev
      },
    }
    const sViewport = {
      width: 390, height: 844, offsetLeft: 0, offsetTop: 0, scale: 1,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const sPointer = {
      matches: true,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const sPillChanges = []
    const sWin = {
      innerWidth: 390, innerHeight: 844, visualViewport: sViewport, _focused: true, _modal_visible: () => false,
      matchMedia: q => (q == '(pointer: coarse)' ? sPointer : { matches: false }),
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
      _key_buttons_pill: {
        name: 'voice', icon: 'M8 2v12', box: 16, label: 'Voice', title: 'Voice', on: false, press: () => {},
        change: info => sPillChanges.push([info.drawn, info.height]),
      },
    }
    const sItem = { id: 'kb-step', deephash: 'v-step-1', dispatch_task: () => ({ _on_cancel() {} }) }
    const sCtx = vm.createContext({
      _this: sItem, _item: label => (label == '#key_buttons' ? sItem : null),
      document: sDoc, window: sWin, KeyboardEvent: FakeKey,
      Date: { now: () => 5000 }, performance: { now: () => 5000 },
      console: { warn: () => {}, error: () => {} },
    })
    vm.runInContext(code, sCtx)
    sCtx._on_welcome()
    const sCtrl = sWin._key_buttons
    const sBtn = sBody.children.find(n => n.dataset.keyButtons == 'reset')
    const sGuests = sBody.children.find(n => n.dataset.keyButtons == 'guests')
    const sBg = sBody.children.find(n => n.dataset.keyButtons == 'backdrop')
    const sFloor = sBg.children.find(n => n.className == 'key-buttons-bg-floor')
    const sSnap = () => [
      sBtn.hidden,
      sCtrl.reset_shown,
      sCtrl.reset_spaced,
      sGuests.className,
      sCtrl.guest_floor,
      sFloor.style.width,
      sGuests.children.filter(c => !c.hidden).length,
      sGuests.children.filter(c => c.hidden).map(c => c.dataset.guest),
      sCtrl.pill_height,
    ]
    const sResize = w => {
      sWin.innerWidth = w
      sViewport.width = w
      sWin.fire('resize')
    }
    const req9 = [
      mkG('bell'), mkG('history'), mkG('agent'), mkG('done'), mkG('snooze'), mkG('cancel'), mkG('window'),
      mkG('up', true), mkG('down', true),
    ]
    const req9WithDnd = [
      mkG('bell'), mkG('history'), mkG('agent'), mkG('done'), mkG('snooze'), mkG('cancel'), mkG('dnd', false, true), mkG('window'),
      mkG('up', true), mkG('down', true),
    ]
    const req9WithVoiceAndDnd = [
      mkG('bell'), mkG('history'), mkG('agent'), mkG('done'), mkG('snooze'), mkG('cancel'), mkG('voice', false, true), mkG('dnd', false, true), mkG('window'),
      mkG('up', true), mkG('down', true),
    ]
    const req8WithVoiceAndDnd = [
      mkG('bell'), mkG('history'), mkG('agent'), mkG('done'), mkG('snooze'), mkG('cancel'), mkG('voice', false, true), mkG('dnd', false, true),
      mkG('up', true), mkG('down', true),
    ]
    sPillChanges.length = 0
    // 9 required guests at 375 and 390: reset steps aside, exact pre-change layout (368 px, plain floor touch)
    sResize(375)
    sWin._key_buttons_guests = { buttons: req9 }
    sCtrl.guest()
    const req9_375 = sSnap()
    sResize(390)
    const req9_390 = sSnap()
    // 9 required + optional dnd (max10) at 390 and 375: matches exact pre-change 368 / 9 / ['dnd']
    sWin._key_buttons_guests = { buttons: req9WithDnd }
    sCtrl.guest()
    const max10_390 = sSnap()
    sResize(375)
    const max10_375 = sSnap()
    // 9 required at 420 (present with spacer, 418 px) and 410 (present without spacer, 406 px)
    sWin._key_buttons_guests = { buttons: req9 }
    sCtrl.guest()
    sResize(420)
    const req9_420 = sSnap()
    sResize(410)
    const req9_410 = sSnap()
    // Resize 420 -> 390 -> 420: present+spaced -> absent+368 -> present+spaced
    sResize(420)
    const r420a = sSnap()
    sResize(390)
    const r390 = sSnap()
    // While stepped aside at 390, hidden reset is excluded from own-button hit-testing (press on its old spot is bare glass)
    sBtn.getBoundingClientRect = () => ({ left: 10, right: 42, top: 762, bottom: 794, width: 32, height: 32 })
    const hiddenResetGlass = sDoc.fire('mousedown', { target: sBtn, clientX: 26, clientY: 778, button: 0 })
    sDoc.fire('pointerup', { target: sBtn, clientX: 26, clientY: 778, pointerType: 'mouse', isPrimary: true })
    sResize(420)
    const r420b = sSnap()
    // Guest shrink at 390 brings reset back via self.guest()
    sResize(390)
    const at390BeforeShrink = sSnap()
    sWin._key_buttons_guests = { buttons: split8Req }
    sCtrl.guest()
    const at390AfterShrink = sSnap()
    // Optional guests dropped BEFORE reset: 9 req + voice + dnd at 410 drops both optionals and keeps reset (406 beside);
    // 8 req + voice + dnd at 410 drops voice alone and keeps dnd + reset (406 beside);
    // 9 req + voice + dnd at 390 drops both optionals and STILL exceeds 390 -> reset steps aside (368 touch)
    sResize(410)
    sWin._key_buttons_guests = { buttons: req9WithVoiceAndDnd }
    sCtrl.guest()
    const optBeforeReset_410_9req = sSnap()
    sWin._key_buttons_guests = { buttons: req8WithVoiceAndDnd }
    sCtrl.guest()
    const optBeforeReset_410_8req = sSnap()
    sWin._key_buttons_guests = { buttons: req9WithVoiceAndDnd }
    sCtrl.guest()
    sResize(390)
    const optThenStepAside_390 = sSnap()
    const pillChangesDuringStepAside = sPillChanges.slice()
    sCtrl.dispose()
    delete sWin._key_buttons_guests
    delete sWin._key_buttons_pill

    check(
      'reset step-aside: 9 required guests hide reset at 375/390 (exact pre-change 368 px touch layout), show it at 420 (spaced 418) and 410 (beside 406), return on resize 420->390->420 or guest shrink, drop optional guests before reset, and keep reported height 88',
      [
        req9_375,
        req9_390,
        max10_390,
        max10_375,
        req9_420,
        req9_410,
        r420a,
        r390,
        hiddenResetGlass.prevented,
        r420b,
        at390BeforeShrink,
        at390AfterShrink,
        optBeforeReset_410_9req,
        optBeforeReset_410_8req,
        optThenStepAside_390,
        pillChangesDuringStepAside,
      ],
      [
        [true, false, false, 'key-buttons-guests floor touch', 368, '368px', 9, [], 0],
        [true, false, false, 'key-buttons-guests floor touch', 368, '368px', 9, [], 88],
        [true, false, false, 'key-buttons-guests floor touch', 368, '368px', 9, ['dnd'], 88],
        [true, false, false, 'key-buttons-guests floor touch', 368, '368px', 9, ['dnd'], 0],
        [false, true, true, 'key-buttons-guests floor touch spaced', 418, '418px', 9, [], 88],
        [false, true, false, 'key-buttons-guests floor touch beside', 406, '406px', 9, [], 88],
        [false, true, true, 'key-buttons-guests floor touch spaced', 418, '418px', 9, [], 88],
        [true, false, false, 'key-buttons-guests floor touch', 368, '368px', 9, [], 88],
        1,
        [false, true, true, 'key-buttons-guests floor touch spaced', 418, '418px', 9, [], 88],
        [true, false, false, 'key-buttons-guests floor touch', 368, '368px', 9, [], 88],
        [false, true, true, 'key-buttons-guests floor touch spaced', 380, '380px', 8, [], 88],
        [false, true, false, 'key-buttons-guests floor touch beside', 406, '406px', 9, ['voice', 'dnd'], 88],
        [false, true, false, 'key-buttons-guests floor touch beside', 406, '406px', 9, ['voice'], 88],
        [true, false, false, 'key-buttons-guests floor touch', 368, '368px', 9, ['voice', 'dnd'], 88],
        [[false, 0], [true, 88], [false, 0], [true, 88]],
      ]
    )
  }


  // ---- wide touch single-row bar: geometry, pill stretching/shrink, CSS cascade, controller & glass ----
  {
    const ti = (guests, split, reloadShown, hasPill) =>
      v1('key_buttons_touch_inline(KEY_BUTTONS_LOOK, __args.guests, __args.split, __args.reloadShown, __args.hasPill)', {
        guests,
        split,
        reloadShown,
        hasPill,
      })
    check(
      'wide touch inline geom: reset_right=324, guests_right=374, exact fit_w across guest counts, split, pill, reload, and 480 merge floor',
      [
        ti(0, false, true, true),
        ti(0, false, true, false),
        ti(1, false, true, true),
        ti(1, false, true, false),
        ti(2, false, true, true),
        ti(3, false, true, true),
        ti(3, true, true, true),
        ti(3, true, true, false),
        ti(3, true, false, true),
        ti(3, true, false, false),
        ti(6, true, true, true),
        ti(8, true, true, true),
        ti(11, true, true, true),
        ti(12, true, true, true),
      ].map(g => [g.reset_right, g.guests_right, g.w_guests, g.right_block, g.pill_left, g.raw_fit, g.fit_w]),
      [
        [324, 374, 0, 356, 60, 466, 480],
        [324, 374, 0, 356, 60, 416, 480],
        [324, 374, 32, 406, 60, 516, 516],
        [324, 374, 32, 406, 60, 466, 480],
        [324, 374, 70, 444, 60, 554, 554],
        [324, 374, 108, 482, 60, 592, 592],
        [324, 374, 120, 494, 60, 604, 604],
        [324, 374, 120, 494, 60, 554, 554],
        [324, 374, 120, 494, 10, 554, 554],
        [324, 374, 120, 494, 10, 504, 504],
        [324, 374, 234, 608, 60, 718, 718],
        [324, 374, 310, 684, 60, 794, 794],
        [324, 374, 424, 798, 60, 908, 908],
        [324, 374, 462, 836, 60, 946, 946],
      ]
    )

    const pBox = (vw, guests, split, reloadShown = true, reloadPart = true) =>
      v1(
        'key_buttons_pill_box(__args.vw, "mobile", __args.reloadShown, KEY_BUTTONS_LOOK, { ...KEY_BUTTONS_PARTS, reload_button: __args.reloadPart }, __args.guests, __args.split)',
        { vw, guests, split, reloadShown, reloadPart }
      )
    const fmt = b => (b ? [b.left, b.width, b.bottom, b.height, b.round] : null)
    check(
      'wide touch pill box: stretches in free room, shrinks to 32 px round at fit_w, falls back to 2-floor box 1 px below',
      [
        fmt(pBox(479, 0, false)),
        fmt(pBox(480, 0, false)),
        fmt(pBox(603, 3, true)),
        fmt(pBox(604, 3, true)),
        fmt(pBox(605, 3, true)),
        fmt(pBox(910, 3, true)),
        fmt(pBox(1024, 3, true)),
        fmt(pBox(717, 6, true)),
        fmt(pBox(718, 6, true)),
        fmt(pBox(910, 6, true)),
        fmt(pBox(910, 12, true)),
        fmt(pBox(1024, 12, true)),
        fmt(pBox(554, 3, true, false, false)),
        fmt(pBox(553, 3, true, false, false)),
      ],
      [
        [48, 119, 6, 32, false],
        [60, 46, 6, 32, false],
        [48, 243, 6, 32, false],
        [60, 32, 6, 32, true],
        [60, 33, 6, 32, false],
        [60, 338, 6, 32, false],
        [60, 452, 6, 32, false],
        [48, 357, 6, 32, false],
        [60, 32, 6, 32, true],
        [60, 224, 6, 32, false],
        [48, 550, 6, 32, false],
        [60, 110, 6, 32, false],
        [10, 32, 6, 32, true],
        [10, 231, 6, 32, false],
      ]
    )

    const cssInline = v1('key_buttons_css(KEY_BUTTONS_LOOK)')
    const idxTouchGuests = cssInline.indexOf('.key-buttons-guests.touch { right: 374px; bottom: 6px }')
    const idxFloorGuests = cssInline.indexOf('.key-buttons-guests.floor { right: auto;')
    check(
      'wide touch CSS: emits inline reset (right 324, bottom 6) and thumb-sized touch guests (right 374, bottom 6, 32 px) before .floor cascade',
      [
        cssInline.includes('.key-buttons-reset.inline { left: auto; right: 324px; bottom: 6px }'),
        idxTouchGuests >= 0,
        cssInline.includes('.key-buttons-guests.touch > button { width: 32px; height: 32px }'),
        cssInline.includes('.key-buttons-guests.touch > button > svg { width: 16px; height: 16px }'),
        idxTouchGuests < idxFloorGuests,
      ],
      [true, true, true, true, true]
    )

    // Controller integration across sideways phone (910x420), panel open/sheet, exact fit boundary (604/603),
    // upright phone (390x844), tablet (1024x768, 1180x820), guest growth, pill toggle at 580, optional guests,
    // on-screen keyboard, bare-glass hit-testing, pointer switching, and dispose
    const wHead = new FakeNode('head')
    const wBody = new FakeNode('body')
    const wDocEl = new FakeNode('html')
    const wUnder = new FakeNode('div')
    const wDoc = {
      head: wHead,
      body: wBody,
      documentElement: wDocEl,
      activeElement: null,
      visibilityState: 'visible',
      hasFocus: () => true,
      createElement: tag => new FakeNode(tag),
      createElementNS: (_ns, tag) => new FakeNode(tag),
      getElementById: () => null,
      querySelector: () => null,
      addEventListener(type, fn) { ;(this._ls ??= {})[type] ??= []; this._ls[type].push(fn) },
      removeEventListener(type, fn) { if (this._ls?.[type]) this._ls[type] = this._ls[type].filter(f => f !== fn) },
      fire(type, extra = {}) {
        const ev = { type, prevented: 0, stopped: 0, preventDefault() { this.prevented++ }, stopPropagation() { this.stopped++ }, ...extra }
        for (const fn of [...(this._ls?.[type] ?? [])]) fn(ev)
        return ev
      },
    }
    const wViewport = {
      width: 910, height: 420, offsetLeft: 0, offsetTop: 0, scale: 1,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const wPointer = {
      matches: true,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const wWin = {
      innerWidth: 910, innerHeight: 420, visualViewport: wViewport, _focused: true, _modal_visible: () => false,
      matchMedia: q => (q == '(pointer: coarse)' ? wPointer : { matches: false }),
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const wPillChanges = []
    let wPillPresses = 0
    const wReg = {
      name: 'voice',
      icon: 'M8 2v12',
      box: 16,
      label: 'Voice',
      title: 'Open voice chat',
      on: false,
      sheet: false,
      press: () => { wPillPresses++ },
      change: info => wPillChanges.push([info.drawn, info.height, info.layer]),
    }
    const mkWG = (name, fixed = false, optional = false) => ({
      name,
      title: name,
      icon: 'M3 8h10',
      ...(fixed ? { fixed: true } : {}),
      ...(optional ? { optional: true } : {}),
      press: () => {},
    })
    const guests3 = [mkWG('bell'), mkWG('up', true), mkWG('down', true)]
    const guests6 = [mkWG('agent'), mkWG('done'), mkWG('snooze'), mkWG('cancel'), mkWG('up', true), mkWG('down', true)]
    const guests11 = [
      mkWG('a'), mkWG('b'), mkWG('c'), mkWG('d'), mkWG('e'), mkWG('f'), mkWG('g'), mkWG('h'), mkWG('dnd', false, true),
      mkWG('up', true), mkWG('down', true),
    ]
    const guests12 = [...guests11.slice(0, 9), mkWG('j'), ...guests11.slice(9)]
    wWin._key_buttons_guests = { buttons: guests3 }
    wWin._key_buttons_pill = wReg
    const wItem = { id: 'kb-wide', deephash: 'v-wide-1', dispatch_task: () => ({ _on_cancel() {} }) }
    const wCtx = vm.createContext({
      _this: wItem,
      _item: label => (label == '#key_buttons' ? wItem : null),
      document: wDoc,
      window: wWin,
      KeyboardEvent: FakeKey,
      Date: { now: () => 5000 },
      performance: { now: () => 5000 },
      console: { warn: () => {}, error: () => {} },
    })
    vm.runInContext(code, wCtx)
    wCtx._on_welcome()
    const wCtrl = wWin._key_buttons
    const wBg = wBody.children.find(n => n.dataset.keyButtons == 'backdrop')
    const wReset = wBody.children.find(n => n.dataset.keyButtons == 'reset')
    const wGuests = wBody.children.find(n => n.dataset.keyButtons == 'guests')
    const wReload = wBody.children.find(n => n.dataset.keyButtons == 'reload')
    const wPill = wBody.children.find(n => n.dataset.keyButtons == 'pill')
    const wBar = wBody.children.find(n => n.dataset.keyButtons == 'bar')
    const wKeys = wBody.children.find(n => n.dataset.keyButtons == 'keyboard')
    const wStyle = () => wHead.children.find(n => n.dataset.keyButtons == 'style')
    const wResize = (w, h = 420) => {
      wWin.innerWidth = w
      wWin.innerHeight = h
      wViewport.width = w
      wViewport.height = h
      wWin.fire('resize')
    }
    const wSnap = () => [
      wCtrl.touch_inline,
      wCtrl.bg_mode,
      wCtrl.guest_floor,
      wBg.className,
      wReset.hidden,
      wReset.className,
      wGuests.hidden,
      wGuests.className,
      wReload.hidden,
      wPill.hidden,
      wCtrl.pill_box ? [wCtrl.pill_box.left, wCtrl.pill_box.width, wCtrl.pill_box.round] : null,
      wPill.children[1]?.hidden ?? true,
      wCtrl.pill_height,
    ]
    const wProbeGlass = (x, y) => {
      const pd = wDoc.fire('pointerdown', { target: wUnder, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true })
      const cl = wDoc.fire('click', { target: wUnder, clientX: x, clientY: y, detail: 1, pointerType: 'touch' })
      wDoc.fire('pointerup', { target: wUnder, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true })
      return pd.stopped > 0 && cl.prevented > 0
    }

    // 1. Sideways phone 910x420 with 3 split guests + pill closed: 1 row, pill 338 px labeled, height 44
    const snap910Closed = wSnap()
    // Glass hit-testing on 910x420: gaps inside 44 px bar rejected, above 44 px passes
    const glass910 = [
      wProbeGlass(51, 398),  // gap between reload (10..42) and pill (60..398)
      wProbeGlass(407, 398), // gap between pill and guests (416..536)
      wProbeGlass(545, 398), // gap between guests and reset (554..586)
      wProbeGlass(595, 398), // gap between reset and 7 keys (604..864)
      wProbeGlass(51, 360),  // above 44 px bar -> passes!
    ]

    // 2. Voice panel open (on: true, sheet: true) at 910x420: stays 1 row, height 44, sheet-trim emitted
    wPillChanges.length = 0
    wReg.on = true
    wReg.sheet = true
    wCtrl.pill()
    const snap910Open = [
      wSnap(),
      wStyle().textContent.includes(':root:not(.key-buttons-away) { --key-buttons-sheet-trim: 0px }'),
      wProbeGlass(51, 398),
      wProbeGlass(51, 360),
      wPillChanges.slice(),
    ]

    // 3. Exact round-pill boundary for 3 split guests: 604 -> 1 row (32 px round, label hidden, height 44); 603 -> 2 floors (height 88)
    wPillChanges.length = 0
    wResize(604, 420)
    const snap604 = wSnap()
    wResize(603, 420)
    const snap603 = [wSnap(), wPillChanges.slice()]
    wReg.on = false
    wReg.sheet = false
    wCtrl.pill()

    // 4. Upright phone 390x844 unchanged (2 floors, floor_w 190, pill 32 round at 47)
    wResize(390, 844)
    const snap390 = wSnap()

    // 5. Tablet 1024x768 (3 guests, 6 guests, 12 guests -> all fit in 1 row!) and 1180x820 (6 guests)
    wResize(1024, 768)
    const snapTablet3 = wSnap()
    wWin._key_buttons_guests = { buttons: guests6 }
    wCtrl.guest()
    const snapTablet6 = wSnap()
    wWin._key_buttons_guests = { buttons: guests12 }
    wCtrl.guest()
    const snapTablet12 = wSnap()
    wResize(1180, 820)
    wWin._key_buttons_guests = { buttons: guests6 }
    wCtrl.guest()
    const snapTablet1180 = wSnap()

    // 6. Dynamic guest growth on 910x420: 11 split (with optional dnd) fits 1 row (pill 34 px, dnd visible!), 12 drops to 2 floors (height 88, dnd still visible on floor!)
    wResize(910, 420)
    wWin._key_buttons_guests = { buttons: guests11 }
    wCtrl.guest()
    const snap910_11 = [wCtrl.touch_inline, wCtrl.pill_box?.width, wCtrl.pill_height, wGuests.children.filter(b => b.hidden).length]
    wWin._key_buttons_guests = { buttons: guests12 }
    wCtrl.guest()
    const snap910_12 = [wCtrl.touch_inline, wCtrl.guest_floor, wCtrl.pill_box?.width, wCtrl.pill_height, wGuests.children.filter(b => b.hidden).length]

    // 7. Pill withdrawal & re-registration at 580 px with 3 split guests: 554 <= 580 < 604 -> 2 floors with pill, 1 row without pill
    wResize(580, 420)
    wWin._key_buttons_guests = { buttons: guests3 }
    wCtrl.guest()
    const at580WithPill = [wCtrl.touch_inline, wCtrl.guest_floor, wReset.className, wGuests.className, wCtrl.pill_drawn]
    delete wWin._key_buttons_pill
    wCtrl.pill()
    const at580NoPill = [wCtrl.touch_inline, wCtrl.guest_floor, wReset.className, wGuests.className, wCtrl.pill_drawn]
    wWin._key_buttons_pill = wReg
    wCtrl.pill()
    const at580PillBack = [wCtrl.touch_inline, wCtrl.guest_floor, wReset.className, wGuests.className, wCtrl.pill_drawn]

    // 8. 0 guests at 479 vs 480 (merge floor clamp): 479 -> 2 floors (52 px reset tab), 480 -> 1 row (reset inline, 46 px pill)
    wWin._key_buttons_guests = { buttons: [] }
    wCtrl.guest()
    wResize(479, 420)
    const zero479 = [wCtrl.touch_inline, wCtrl.guest_floor, wReset.className, wGuests.hidden, wCtrl.pill_box?.width, wCtrl.pill_height]
    wResize(480, 420)
    const zero480 = [wCtrl.touch_inline, wCtrl.guest_floor, wReset.className, wGuests.hidden, wCtrl.pill_box?.width, wCtrl.pill_height]

    // 9. On-screen keyboard up on 910x420 hides bar/reset/guests/reload/pill/backdrop, shows keyboard row; closing restores 1-row bar
    wResize(910, 420)
    wWin._key_buttons_guests = { buttons: guests3 }
    wCtrl.guest()
    wPillChanges.length = 0
    const wEd = new FakeNode('textarea')
    wEd.id = 'textarea-mindbox'
    wDoc.activeElement = wEd
    wViewport.height = 200
    wViewport.fire('resize')
    const kbdUp910 = [wCtrl.touch_inline, wBar.hidden, wKeys.hidden, wReset.hidden, wGuests.hidden, wReload.hidden, wPill.hidden, wBg.hidden, wPillChanges.slice()]
    wViewport.height = 420
    wDoc.activeElement = null
    wViewport.fire('resize')
    const kbdDown910 = [wCtrl.touch_inline, wBar.hidden, wKeys.hidden, wReset.hidden, wReset.className, wGuests.hidden, wGuests.className, wPill.hidden, wCtrl.pill_height]

    // 10. Pointer switch to desktop (fine pointer) at 910 and back to touch
    wPointer.matches = false
    wPointer.fire('change')
    const asDesk910 = [wCtrl.bg_mode, wCtrl.touch_inline, wReset.hidden, wReset.className, wGuests.className, wPill.hidden]
    wPointer.matches = true
    wPointer.fire('change')
    const backTouch910 = [wCtrl.bg_mode, wCtrl.touch_inline, wReset.hidden, wReset.className, wGuests.className, wPill.hidden, wCtrl.pill_height]

    wCtrl.dispose()
    delete wWin._key_buttons_guests
    delete wWin._key_buttons_pill
    const afterDisposeWide = [wCtrl.touch_inline, wBody.children.length]

    check(
      'wide touch controller: 910x420 1-row closed & panel open (sheet, height 44), 604 round vs 603 2-floor, 390 upright unchanged, tablet 1024/1180, guest growth 11/12, 580 pill toggle, 479/480 merge floor, keyboard up/down, pointer switch, glass, and dispose',
      [
        snap910Closed,
        glass910,
        snap910Open,
        snap604,
        snap603,
        snap390,
        snapTablet3,
        snapTablet6,
        snapTablet12,
        snapTablet1180,
        snap910_11,
        snap910_12,
        at580WithPill,
        at580NoPill,
        at580PillBack,
        zero479,
        zero480,
        kbdUp910,
        kbdDown910,
        asDesk910,
        backTouch910,
        afterDisposeWide,
      ],
      [
        [true, 'mobile', 0, 'key-buttons-bg', false, 'key-buttons-reset inline', false, 'key-buttons-guests touch', false, false, [60, 338, false], false, 44],
        [true, true, true, true, false],
        [
          [true, 'mobile', 0, 'key-buttons-bg pill-on pill-sheet', false, 'key-buttons-reset inline', false, 'key-buttons-guests touch', false, false, [60, 338, false], false, 44],
          true,
          true,
          false,
          [],
        ],
        [true, 'mobile', 0, 'key-buttons-bg pill-on pill-sheet', false, 'key-buttons-reset inline', false, 'key-buttons-guests touch', false, false, [60, 32, true], true, 44],
        [
          [false, 'mobile', 190, 'key-buttons-bg floor pill-on pill-sheet', false, 'key-buttons-reset', false, 'key-buttons-guests floor touch spaced', false, false, [48, 243, false], false, 88],
          [[true, 88, 87]],
        ],
        [false, 'mobile', 190, 'key-buttons-bg floor', false, 'key-buttons-reset', false, 'key-buttons-guests floor touch spaced', false, false, [47, 32, true], true, 88],
        [true, 'mobile', 0, 'key-buttons-bg', false, 'key-buttons-reset inline', false, 'key-buttons-guests touch', false, false, [60, 452, false], false, 44],
        [true, 'mobile', 0, 'key-buttons-bg', false, 'key-buttons-reset inline', false, 'key-buttons-guests touch', false, false, [60, 338, false], false, 44],
        [true, 'mobile', 0, 'key-buttons-bg', false, 'key-buttons-reset inline', false, 'key-buttons-guests touch', false, false, [60, 110, false], false, 44],
        [true, 'mobile', 0, 'key-buttons-bg', false, 'key-buttons-reset inline', false, 'key-buttons-guests touch', false, false, [60, 494, false], false, 44],
        [true, 34, 44, 0],
        [false, 532, 550, 88, 0],
        [false, 190, 'key-buttons-reset', 'key-buttons-guests floor touch spaced', true],
        [true, 0, 'key-buttons-reset inline', 'key-buttons-guests touch', false],
        [false, 190, 'key-buttons-reset', 'key-buttons-guests floor touch spaced', true],
        [false, 52, 'key-buttons-reset', true, 119, 88],
        [true, 0, 'key-buttons-reset inline', true, 46, 44],
        [false, true, false, true, true, true, true, true, [[false, 0, 87]]],
        [true, false, true, false, 'key-buttons-reset inline', false, 'key-buttons-guests touch', false, 44],
        ['desktop-split', false, true, 'key-buttons-reset', 'key-buttons-guests', true],
        ['mobile', true, false, 'key-buttons-reset inline', 'key-buttons-guests touch', false, 44],
        [false, 0],
      ]
    )
  }

  // ---- pill tint & mark fields across guest, resize, keyboard, and mixed-pairing changes --------
  {
    const pmHead = new FakeNode('head')
    const pmBody = new FakeNode('body')
    const pmDocEl = new FakeNode('html')
    const pmUnder = new FakeNode('div')
    const pmDoc = {
      head: pmHead,
      body: pmBody,
      documentElement: pmDocEl,
      activeElement: null,
      visibilityState: 'visible',
      hasFocus: () => true,
      createElement: tag => new FakeNode(tag),
      createElementNS: (_ns, tag) => new FakeNode(tag),
      getElementById: () => null,
      querySelector: () => null,
      addEventListener(type, fn) { ;(this._ls ??= {})[type] ??= []; this._ls[type].push(fn) },
      removeEventListener(type, fn) { if (this._ls?.[type]) this._ls[type] = this._ls[type].filter(f => f !== fn) },
      fire(type, extra = {}) {
        const ev = { type, prevented: 0, stopped: 0, preventDefault() { this.prevented++ }, stopPropagation() { this.stopped++ }, ...extra }
        for (const fn of [...(this._ls?.[type] ?? [])]) fn(ev)
        return ev
      },
    }
    const pmViewport = {
      width: 669, height: 844, offsetLeft: 0, offsetTop: 0, scale: 1,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const pmPointer = {
      matches: true,
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const pmWin = {
      innerWidth: 669, innerHeight: 844, visualViewport: pmViewport, _focused: true, _modal_visible: () => false,
      matchMedia: q => (q == '(pointer: coarse)' ? pmPointer : { matches: false }),
      addEventListener(t, fn) { ;(this._ls ??= {})[t] ??= []; this._ls[t].push(fn) },
      removeEventListener(t, fn) { if (this._ls?.[t]) this._ls[t] = this._ls[t].filter(f => f !== fn) },
      fire(t) { for (const fn of [...(this._ls?.[t] ?? [])]) fn() },
    }
    const pmChanges = []
    let pmOwns = null
    let pmOwnsKind = ''
    const mkG = (name, fixed = false) => ({ name, title: name, icon: 'M3 8h10', ...(fixed ? { fixed: true } : {}), press: () => {} })
    const g3 = [mkG('bell'), mkG('up', true), mkG('down', true)]
    const g7 = [mkG('a'), mkG('b'), mkG('c'), mkG('d'), mkG('e'), mkG('up', true), mkG('down', true)]
    const pmReg = {
      name: 'voice',
      icon: 'M8 2v12',
      box: 16,
      label: 'Voice',
      title: 'Open voice chat',
      on: false,
      sheet: false,
      press: () => {},
      change: info => {
        pmOwns = info.owns
        pmOwnsKind = info.owns === null ? 'null' : typeof info.owns
        pmChanges.push([info.drawn, info.height, pmOwnsKind])
      },
    }
    pmWin._key_buttons_guests = { buttons: g3 }
    pmWin._key_buttons_pill = pmReg
    const pmItem = { id: 'kb-pm', deephash: 'v-pm-1', dispatch_task: () => ({ _on_cancel() {} }) }
    const pmCtx = vm.createContext({
      _this: pmItem,
      _item: label => (label == '#key_buttons' ? pmItem : null),
      document: pmDoc,
      window: pmWin,
      KeyboardEvent: FakeKey,
      Date: { now: () => 5000 },
      performance: { now: () => 5000 },
      console: { warn: () => {}, error: () => {} },
    })
    vm.runInContext(code, pmCtx)
    pmCtx._on_welcome()
    const pmCtrl = pmWin._key_buttons
    const pmBg = pmBody.children.find(n => n.dataset.keyButtons == 'backdrop')
    const pmBgFloor = pmBg.children.find(n => n.className == 'key-buttons-bg-floor')
    const pmPill = pmBody.children.find(n => n.dataset.keyButtons == 'pill')
    const pmStyle = () => pmHead.children.find(n => n.dataset.keyButtons == 'style')
    const pmResize = (w, h) => {
      pmWin.innerWidth = w
      pmWin.innerHeight = h
      pmViewport.width = w
      pmViewport.height = h
      pmWin.fire('resize')
    }
    const pmSnap = () => {
      const lbl = pmPill.children[pmPill.children.length - 1]
      const svg = pmPill.children[0]
      const mid = pmPill.children.length === 3 ? pmPill.children[1] : null
      return {
        cls: pmPill.className,
        mark: pmPill.dataset.mark ?? null,
        aria: pmPill.attrs['aria-label'],
        pressed: pmPill.attrs['aria-pressed'],
        svgTags: svg.children.map(c => c.tag + (c.attrs.class ? '.' + c.attrs.class : '')),
        mid: mid ? (mid.tag + '.' + (mid.className || mid.attrs.class || '')) : null,
        lbl: lbl.hidden ? null : lbl.textContent,
        pillOn: pmCtrl.pill_on,
        pillSheet: pmCtrl.pill_sheet,
        bgCls: pmBg.className,
        sheetTrim: pmStyle().textContent.includes('--key-buttons-sheet-trim'),
      }
    }

    // 1. Older talker (no tint/mark fields) and bogus values ignored cleanly; owns recognizes pill + descendants only
    const legacySnap = pmSnap()
    const ownsDrawn = [
      typeof pmOwns,
      pmOwns(pmPill),
      pmOwns(pmPill.children[0]),
      pmOwns(pmUnder),
      pmOwns(null),
    ]
    Object.assign(pmReg, { tint: 'bogus', mark: 'unknown' })
    pmCtrl.pill()
    const bogusSnap = pmSnap()

    // 2. Folded listening (live capture): active tint + rec circle inside SVG, on/sheet/bg glass untouched
    Object.assign(pmReg, { tint: 'active', mark: 'rec', icon: 'M8 2v12', fill: false, label: 'Listening', title: 'Listening, show voice controls', on: false, sheet: false })
    pmCtrl.pill()
    const rec669 = pmSnap()

    // Guest growth at 669 (3 -> 7) flips 1-row (44) -> 2-floor (88): active tint & rec mark persist, floor stays compact (NOT 100% pill-on)
    pmWin._key_buttons_guests = { buttons: g7 }
    pmCtrl.guest()
    const rec669TwoFloor = [pmSnap(), pmCtrl.pill_height, pmBgFloor.style.width]
    // Bare glass above floor-2 piece on right side passes through because pill_on is false even though tint is active!
    const probeRightFloor2 = (() => {
      const pd = pmDoc.fire('pointerdown', { target: pmUnder, clientX: 600, clientY: 844 - 66, pointerType: 'touch', isPrimary: true })
      const cl = pmDoc.fire('click', { target: pmUnder, clientX: 600, clientY: 844 - 66, detail: 1, pointerType: 'touch' })
      pmDoc.fire('pointerup', { target: pmUnder, clientX: 600, clientY: 844 - 66, pointerType: 'touch', isPrimary: true })
      return pd.stopped > 0 && cl.prevented > 0
    })()

    // 3. Folded waiting (3 dots), reading (speaker), paused, draft (amber dot, untinted), armed (headphones cue, untinted)
    pmResize(951, 420)
    pmWin._key_buttons_guests = { buttons: g3 }
    pmCtrl.guest()
    Object.assign(pmReg, { tint: 'active', mark: 'wait', icon: 'M2 8h1', fill: true, label: 'Waiting', title: 'Waiting, show voice controls' })
    pmCtrl.pill()
    const wait951 = pmSnap()

    Object.assign(pmReg, { tint: 'active', mark: 'read', icon: 'M2.5 6.2v3.6', fill: false, label: 'Reading', title: 'Reading, show voice controls' })
    pmCtrl.pill()
    const read951 = pmSnap()

    Object.assign(pmReg, { tint: '', mark: 'draft', icon: 'M8 2v12', fill: false, label: 'Draft', title: 'Draft ready, show voice controls' })
    pmCtrl.pill()
    const draft951 = pmSnap()

    Object.assign(pmReg, { tint: '', mark: 'armed', icon: 'M8 2v12', fill: false, label: 'Voice', title: 'Voice chat (earbuds on), show voice controls' })
    pmCtrl.pill()
    const armed951 = pmSnap()

    // 4. Draft mark through round width (390x844) + keyboard up/down + restore
    Object.assign(pmReg, { tint: '', mark: 'draft', label: 'Draft', title: 'Draft ready, show voice controls' })
    pmCtrl.pill()
    pmResize(390, 844)
    const draftRound390 = pmSnap()

    // Keyboard up hides pill and notifies drawn: false; keyboard down restores pill with draft mark intact
    pmResize(951, 420)
    pmChanges.length = 0
    const pmEd = new FakeNode('textarea')
    pmEd.id = 'textarea-mindbox'
    pmDoc.activeElement = pmEd
    pmViewport.height = 180
    pmViewport.fire('resize')
    const afterKbdUp = [pmPill.hidden, pmChanges.slice()]
    pmViewport.height = 420
    pmDoc.activeElement = null
    pmViewport.fire('resize')
    const afterKbdDown = [pmPill.hidden, pmSnap()]

    // 5. Withdrawal and disposal omit owns (not a function; prior predicate returns false)
    const ownsBeforeWithdraw = pmOwns
    delete pmWin._key_buttons_pill
    pmCtrl.pill()
    const afterWithdraw = [pmPill.hidden, pmPill.dataset.mark ?? null, pmPill.className, pmOwnsKind, ownsBeforeWithdraw(pmPill)]

    pmWin._key_buttons_pill = pmReg
    pmCtrl.pill()
    const ownsBeforeDispose = pmOwns
    pmCtrl.dispose()
    const afterDispose = [pmOwnsKind, ownsBeforeDispose(pmPill)]
    delete pmWin._key_buttons_pill
    delete pmWin._key_buttons_guests

    check(
      'pill tint & mark: legacy/unknown ignored; rec/wait/read/draft/armed draw own classes & SVG/mark nodes without pill_on/sheet/glass expansion; survive guest 1-row<->2-floor, round width, keyboard up/down, and clean up on withdrawal',
      [
        ownsDrawn,
        legacySnap,
        bogusSnap,
        rec669,
        rec669TwoFloor,
        probeRightFloor2,
        wait951,
        read951,
        draft951,
        armed951,
        draftRound390,
        afterKbdUp,
        afterKbdDown,
        afterWithdraw,
        afterDispose,
      ],
      [
        ['function', true, true, false, false],
        { cls: 'key-buttons-pill labeled', mark: null, aria: 'Open voice chat', pressed: 'false', svgTags: ['path'], mid: null, lbl: 'Voice', pillOn: false, pillSheet: false, bgCls: 'key-buttons-bg', sheetTrim: false },
        { cls: 'key-buttons-pill labeled', mark: null, aria: 'Open voice chat', pressed: 'false', svgTags: ['path'], mid: null, lbl: 'Voice', pillOn: false, pillSheet: false, bgCls: 'key-buttons-bg', sheetTrim: false },
        { cls: 'key-buttons-pill active', mark: 'rec', aria: 'Listening, show voice controls', pressed: 'false', svgTags: ['path', 'circle.key-buttons-pill-rec'], mid: null, lbl: null, pillOn: false, pillSheet: false, bgCls: 'key-buttons-bg', sheetTrim: false },
        [
          { cls: 'key-buttons-pill active labeled', mark: 'rec', aria: 'Listening, show voice controls', pressed: 'false', svgTags: ['path', 'circle.key-buttons-pill-rec'], mid: null, lbl: 'Listening', pillOn: false, pillSheet: false, bgCls: 'key-buttons-bg floor', sheetTrim: false },
          88,
          '342px',
        ],
        false,
        { cls: 'key-buttons-pill active fill labeled', mark: 'wait', aria: 'Waiting, show voice controls', pressed: 'false', svgTags: ['path'], mid: null, lbl: 'Waiting', pillOn: false, pillSheet: false, bgCls: 'key-buttons-bg', sheetTrim: false },
        { cls: 'key-buttons-pill active labeled', mark: 'read', aria: 'Reading, show voice controls', pressed: 'false', svgTags: ['path'], mid: null, lbl: 'Reading', pillOn: false, pillSheet: false, bgCls: 'key-buttons-bg', sheetTrim: false },
        { cls: 'key-buttons-pill marked labeled', mark: 'draft', aria: 'Draft ready, show voice controls', pressed: 'false', svgTags: ['path'], mid: 'span.key-buttons-pill-draft', lbl: 'Draft', pillOn: false, pillSheet: false, bgCls: 'key-buttons-bg', sheetTrim: false },
        { cls: 'key-buttons-pill marked labeled', mark: 'armed', aria: 'Voice chat (earbuds on), show voice controls', pressed: 'false', svgTags: ['path'], mid: 'svg.key-buttons-pill-cue', lbl: 'Voice', pillOn: false, pillSheet: false, bgCls: 'key-buttons-bg', sheetTrim: false },
        { cls: 'key-buttons-pill marked round', mark: 'draft', aria: 'Draft ready, show voice controls', pressed: 'false', svgTags: ['path'], mid: 'span.key-buttons-pill-draft', lbl: null, pillOn: false, pillSheet: false, bgCls: 'key-buttons-bg floor', sheetTrim: false },
        [true, [[false, 0, 'null']]],
        [false, { cls: 'key-buttons-pill marked labeled', mark: 'draft', aria: 'Draft ready, show voice controls', pressed: 'false', svgTags: ['path'], mid: 'span.key-buttons-pill-draft', lbl: 'Draft', pillOn: false, pillSheet: false, bgCls: 'key-buttons-bg', sheetTrim: false }],
        [true, null, 'key-buttons-pill', 'undefined', false],
        ['undefined', false],
      ]
    )
  }

  // ---- pill host keyboard flag: distinguishes keyboard-hidden bar from missing pill slot --------
  {
    const kbHead = new FakeNode('head')
    const kbBody = new FakeNode('body')
    const kbHtml = new FakeNode('html')
    const kbDoc = new FakeNode('document')
    kbDoc.head = kbHead
    kbDoc.body = kbBody
    kbDoc.documentElement = kbHtml
    kbDoc.activeElement = kbBody
    kbDoc.visibilityState = 'visible'
    kbDoc.createElement = tag => new FakeNode(tag)
    kbDoc.createElementNS = (_ns, tag) => new FakeNode(tag)
    kbDoc.getElementById = () => null
    const kbViewport = new FakeNode('viewport')
    Object.assign(kbViewport, { width: 669, height: 951, offsetLeft: 0, offsetTop: 0, scale: 1 })
    const kbMedia = new FakeNode('media')
    kbMedia.matches = true
    const kbWin = new FakeNode('window')
    Object.assign(kbWin, {
      innerWidth: 669,
      innerHeight: 951,
      visualViewport: kbViewport,
      _focused: true,
      _modal_visible: () => false,
      matchMedia: q => (q == '(pointer: coarse)' ? kbMedia : { matches: false }),
      setTimeout: () => 0,
      clearTimeout: () => {},
      setInterval: () => 0,
      clearInterval: () => {},
    })
    const events = []
    const reg = {
      name: 'voice',
      icon: 'M8 2v12',
      box: 16,
      label: 'Voice',
      title: 'Open voice chat',
      on: false,
      sheet: false,
      press: () => {},
      change: info => events.push([info.drawn, info.height, info.keyboard]),
    }
    kbWin._key_buttons_pill = reg
    const kbItem = { id: 'kb-kbdflag', deephash: 'v-kbd-1', dispatch_task: () => ({ _on_cancel() {} }) }
    const kbCtx = vm.createContext({
      _this: kbItem,
      _item: label => (label == '#key_buttons' ? kbItem : null),
      document: kbDoc,
      window: kbWin,
      KeyboardEvent: FakeKey,
      Date: { now: () => 5000 },
      performance: { now: () => 5000 },
      console: { warn: () => {}, error: () => {} },
    })
    vm.runInContext(code, kbCtx)
    kbCtx._on_welcome()
    const ctrl = kbWin._key_buttons
    const initial = events.splice(0)

    const ed = new FakeNode('textarea')
    ed.id = 'textarea-mindbox'
    kbDoc.activeElement = ed
    // 1. Keyboard up (visual viewport shrinks) -> drawn: false, keyboard: true
    kbViewport.height = 615
    kbViewport.fire('resize')
    const onUp = events.splice(0)

    // 2. Window height follows keyboard (innerHeight === vv.height === 615) -> stays keyboard: true (no false drop)
    kbWin.innerHeight = 615
    kbWin.fire('resize')
    const onFollows = events.splice(0)

    // 3. Keyboard down -> drawn: true, height: 44, keyboard: false
    kbWin.innerHeight = 951
    kbViewport.height = 951
    kbDoc.activeElement = kbBody
    kbViewport.fire('resize')
    const onDown = events.splice(0)

    // 4. Desktop-split (fine pointer): focused resize 1200x951 -> 1200x615 (equal heights), blur, and refocus never report keyboard: true
    kbMedia.matches = false
    kbWin.innerWidth = 1200
    kbWin.innerHeight = 951
    kbViewport.width = 1200
    kbViewport.height = 951
    kbMedia.fire('change')
    const onDesktop = events.splice(0)
    kbDoc.activeElement = ed
    kbDoc.fire('focusin')
    kbWin.innerHeight = 615
    kbViewport.height = 615
    kbWin.fire('resize')
    kbViewport.fire('resize')
    const onDesktopFocusedResize = events.splice(0)
    kbDoc.activeElement = kbBody
    kbWin.fire('resize')
    const onDesktopBlur = events.splice(0)
    kbDoc.activeElement = ed
    kbDoc.fire('focusin')
    const onDesktopRefocus = events.splice(0)
    kbWin.innerHeight = 951
    kbViewport.height = 951
    kbDoc.activeElement = kbBody
    kbWin.fire('resize')
    events.length = 0

    // 5. Back to narrow 320 px touch (pill not drawn, keyboard: false), then keyboard up -> keyboard: true, then down -> keyboard: false
    kbMedia.matches = true
    kbWin.innerWidth = 320
    kbViewport.width = 320
    kbWin.fire('resize')
    const onNarrow320 = events.splice(0)
    kbDoc.activeElement = ed
    kbViewport.height = 615
    kbViewport.fire('resize')
    const onNarrowKbdUp = events.splice(0)
    kbViewport.height = 951
    kbDoc.activeElement = kbBody
    kbViewport.fire('resize')
    const onNarrowKbdDown = events.splice(0)

    // 6. Callback replacement and explicit withdrawal while keyboard is up both clear keyboard: false on the prior callback
    kbWin.innerWidth = 669
    kbViewport.width = 669
    kbWin.fire('resize')
    events.length = 0
    kbDoc.activeElement = ed
    kbViewport.height = 615
    kbViewport.fire('resize')
    const beforeSwap = events.splice(0)
    const events2 = []
    const reg2 = { ...reg, change: info => events2.push([info.drawn, info.height, info.keyboard]) }
    kbWin._key_buttons_pill = reg2
    ctrl.pill()
    const onCallbackSwap = [events.splice(0), events2.splice(0)]
    delete kbWin._key_buttons_pill
    ctrl.pill()
    const onWithdrawWhileKbd = events2.splice(0)

    // 7. Dispose while keyboard is up -> notifies drawn: false, keyboard: false so caller is never stuck hidden
    kbWin._key_buttons_pill = reg
    ctrl.pill()
    const beforeDispose = events.splice(0)
    ctrl.dispose()
    const onDisposeWhileKbd = events.splice(0)
    delete kbWin._key_buttons_pill

    check(
      'pill keyboard flag: reports keyboard:true on touch (up, follows, narrow undrawn), stays false across desktop focused resize/blur/refocus, and clears on callback swap, withdrawal, and dispose while up',
      [
        initial,
        onUp,
        onFollows,
        onDown,
        onDesktop,
        onDesktopFocusedResize,
        onDesktopBlur,
        onDesktopRefocus,
        onNarrow320,
        onNarrowKbdUp,
        onNarrowKbdDown,
        beforeSwap,
        onCallbackSwap,
        onWithdrawWhileKbd,
        beforeDispose,
        onDisposeWhileKbd,
      ],
      [
        [[true, 44, false]],
        [[false, 0, true]],
        [],
        [[true, 44, false]],
        [[false, 0, false]],
        [],
        [],
        [],
        [],
        [[false, 0, true]],
        [[false, 0, false]],
        [[false, 0, true]],
        [[[false, 0, false]], [[false, 0, true]]],
        [[false, 0, false]],
        [[false, 0, true]],
        [[false, 0, false]],
      ]
    )
  }

  // ---- keyboard row: layout across widths, character key sequences, insertion, guards, editor-change & composition
  {
    const layout = (width, offsetLeft = 0, offsetTop = 0, height = 508) =>
      v1('key_buttons_keyboard_layout(__args, KEY_BUTTONS_KEYBOARD_ROW, KEY_BUTTONS_LOOK)', { width, height, offsetLeft, offsetTop })
    const summary = width => {
      const l = layout(width)
      const released_right = l.left + l.width
      return {
        names: l.kept.map(s => s.name),
        spaced: l.spaced,
        left: l.left,
        top: l.top,
        fits: l.left >= look.edge && released_right === width - look.edge,
        released: [released_right - 108, released_right - 70, released_right - 32],
      }
    }
    const all8 = ['slash', 'underscore', 'hash', 'backtick', 'percent', 'outdent', 'indent', 'done']
    const seven = ['slash', 'underscore', 'hash', 'backtick', 'outdent', 'indent', 'done']
    const six = ['slash', 'underscore', 'hash', 'outdent', 'indent', 'done']
    const five = ['slash', 'underscore', 'outdent', 'indent', 'done']
    const four = ['slash', 'outdent', 'indent', 'done']
    const three = ['outdent', 'indent', 'done']
    check('keyboard layout: all 8 fit spaced at >=350 (402, 390, 350), packed at 338..349 (349, 340, 338); below 338 drops character suffix % -> ` -> # -> _ -> / while pinning outdent/indent/done at exact right-aligned slots at every width',
      [402, 390, 350, 349, 340, 338, 337, 334, 312, 311, 300, 274, 262, 236, 198, 160].map(summary),
      [
        { names: all8, spaced: true, left: 72, top: 476, fits: true, released: [274, 312, 350] },
        { names: all8, spaced: true, left: 60, top: 476, fits: true, released: [262, 300, 338] },
        { names: all8, spaced: true, left: 20, top: 476, fits: true, released: [222, 260, 298] },
        { names: all8, spaced: false, left: 31, top: 476, fits: true, released: [221, 259, 297] },
        { names: all8, spaced: false, left: 22, top: 476, fits: true, released: [212, 250, 288] },
        { names: all8, spaced: false, left: 20, top: 476, fits: true, released: [210, 248, 286] },
        { names: seven, spaced: true, left: 45, top: 476, fits: true, released: [209, 247, 285] },
        { names: seven, spaced: true, left: 42, top: 476, fits: true, released: [206, 244, 282] },
        { names: seven, spaced: true, left: 20, top: 476, fits: true, released: [184, 222, 260] },
        { names: seven, spaced: false, left: 31, top: 476, fits: true, released: [183, 221, 259] },
        { names: seven, spaced: false, left: 20, top: 476, fits: true, released: [172, 210, 248] },
        { names: six, spaced: true, left: 20, top: 476, fits: true, released: [146, 184, 222] },
        { names: six, spaced: false, left: 20, top: 476, fits: true, released: [134, 172, 210] },
        { names: five, spaced: true, left: 20, top: 476, fits: true, released: [108, 146, 184] },
        { names: four, spaced: true, left: 20, top: 476, fits: true, released: [70, 108, 146] },
        { names: three, spaced: true, left: 32, top: 476, fits: true, released: [32, 70, 108] },
      ])

    // each new key's keyboard event sequence (key, code, modifiers, bubbles, cancelable, composed)
    const seq = name => v1('key_buttons_events(__args)', spec(name)).map(({ type, init }) =>
      `${type} ${init.key}/${init.code}${held(init) ? ' [' + held(init) + ']' : ''}`
    )
    check('keyboard row sequences: the five character keys send their exact key/code and modifier order',
      ['slash', 'underscore', 'hash', 'backtick', 'percent'].map(seq),
      [
        ['keydown //Slash', 'keyup //Slash'],
        ['keydown Shift/ShiftLeft [shift]', 'keydown _/Minus [shift]', 'keyup _/Minus [shift]', 'keyup Shift/ShiftLeft'],
        ['keydown Shift/ShiftLeft [shift]', 'keydown #/Digit3 [shift]', 'keyup #/Digit3 [shift]', 'keyup Shift/ShiftLeft'],
        ['keydown `/Backquote', 'keyup `/Backquote'],
        ['keydown Shift/ShiftLeft [shift]', 'keydown %/Digit5 [shift]', 'keyup %/Digit5 [shift]', 'keyup Shift/ShiftLeft'],
      ])

    // interactive fake textarea + document to verify exact ordering of keydown -> insert -> keyup,
    // caret/selection replacement, prevented keydown, refused execCommand (no fallback write, key
    // releases still run), blur during keydown, and disabled/readOnly guards
    const make_field = (value, start, end = start, { disabled = false, readOnly = false } = {}) => {
      const trace = []
      const node = new FakeNode('textarea')
      node.id = 'textarea-mindbox'
      node.value = value
      node.selectionStart = start
      node.selectionEnd = end
      node.disabled = disabled
      node.readOnly = readOnly
      node.dispatchEvent = ev => {
        if (ev.preventDefault == null) {
          ev.defaultPrevented = false
          ev.preventDefault = () => { ev.defaultPrevented = true }
        }
        trace.push(ev.type == 'input' ? `input:${ev.inputType}:${ev.data}` : `${ev.type}:${ev.key}/${ev.code}`)
        for (const fn of [...(node.listeners[ev.type] ?? [])]) fn(ev)
        return !ev.defaultPrevented
      }
      return { node, trace }
    }
    const make_doc = (field, { exec } = {}) => {
      const doc = new FakeNode('document')
      doc.body = new FakeNode('body')
      doc.documentElement = new FakeNode('html')
      doc.activeElement = field.node
      if (exec) doc.execCommand = exec
      return doc
    }
    const press_with = (name, doc) =>
      v1('key_buttons_press(__args.spec, __args.doc, (t, i) => ({ type: t, ...i }))', { spec: spec(name), doc })

    // 1. execCommand path: exact order keydown -> execCommand -> keyup, caret & selection replacement
    const f1 = make_field('ab', 1, 1)
    const d1 = make_doc(f1, {
      exec: (cmd, ui, val) => {
        f1.trace.push(`exec:${cmd}:${val}`)
        const [s, e] = [f1.node.selectionStart, f1.node.selectionEnd]
        f1.node.value = f1.node.value.slice(0, s) + val + f1.node.value.slice(e)
        f1.node.selectionStart = f1.node.selectionEnd = s + val.length
        f1.node.dispatchEvent({ type: 'input', inputType: 'insertText', data: val })
        return true
      },
    })
    press_with('slash', d1)
    // replace a selection with shifted hash
    f1.node.selectionStart = 1
    f1.node.selectionEnd = 3
    press_with('hash', d1)
    check('insert (execCommand): inserts at caret and over selection between keydown and keyup',
      [f1.node.value, f1.node.selectionStart, f1.node.selectionEnd, f1.trace],
      ['a#', 2, 2, [
        'keydown://Slash', 'exec:insertText:/', 'input:insertText:/', 'keyup://Slash',
        'keydown:Shift/ShiftLeft', 'keydown:#/Digit3', 'exec:insertText:#', 'input:insertText:#', 'keyup:#/Digit3', 'keyup:Shift/ShiftLeft',
      ]])

    // 2. prevented keydown inserts nothing and never calls execCommand, while still dispatching keyup & Shift release
    const f2 = make_field('hello', 2, 4)
    let exec_calls = 0
    const d2 = make_doc(f2, { exec: () => { exec_calls++; return true } })
    f2.node.addEventListener('keydown', e => { if (e.code == 'Minus') e.preventDefault() })
    press_with('underscore', d2)
    check('insert (prevented keydown): inserts nothing, skips execCommand, still dispatches keyup and Shift up',
      [f2.node.value, f2.node.selectionStart, f2.node.selectionEnd, exec_calls, f2.trace],
      ['hello', 2, 4, 0, ['keydown:Shift/ShiftLeft', 'keydown:_/Minus', 'keyup:_/Minus', 'keyup:Shift/ShiftLeft']])

    // 3. refused execCommand (returns false, throws, or absent): no fallback write, value & selection stay intact, key & Shift releases still run
    const f3a = make_field('hello', 1, 4)
    const d3a = make_doc(f3a, { exec: () => false })
    press_with('percent', d3a)
    const f3b = make_field('hello', 1, 4)
    const d3b = make_doc(f3b, { exec: () => { throw new Error('blocked') } })
    press_with('percent', d3b)
    const f3c = make_field('hello', 1, 4)
    const d3c = make_doc(f3c) // no execCommand at all
    press_with('percent', d3c)
    const shift_pct_no_input = ['keydown:Shift/ShiftLeft', 'keydown:%/Digit5', 'keyup:%/Digit5', 'keyup:Shift/ShiftLeft']
    check('insert (refused execCommand): missing, throwing or false-returning execCommand writes nothing, leaves hello and selection [1,4] intact, and still releases key and Shift',
      [
        [f3a.node.value, f3a.node.selectionStart, f3a.node.selectionEnd, f3a.trace],
        [f3b.node.value, f3b.node.selectionStart, f3b.node.selectionEnd, f3b.trace],
        [f3c.node.value, f3c.node.selectionStart, f3c.node.selectionEnd, f3c.trace],
      ],
      [
        ['hello', 1, 4, shift_pct_no_input],
        ['hello', 1, 4, shift_pct_no_input],
        ['hello', 1, 4, shift_pct_no_input],
      ])

    // 4. focus moved away in keydown, disabled, or readOnly: inserts nothing
    const f4a = make_field('abc', 1, 1)
    const d4a = make_doc(f4a, { exec: () => { f4a.trace.push('exec'); return true } })
    f4a.node.addEventListener('keydown', () => { d4a.activeElement = d4a.body })
    press_with('slash', d4a)
    const f4b = make_field('abc', 1, 1, { disabled: true })
    const d4b = make_doc(f4b, { exec: () => { f4b.trace.push('exec'); return true } })
    press_with('slash', d4b)
    const f4c = make_field('abc', 1, 1, { readOnly: true })
    const d4c = make_doc(f4c, { exec: () => { f4c.trace.push('exec'); return true } })
    press_with('slash', d4c)
    check('insert guards: focus lost during keydown, disabled, and readOnly all insert nothing',
      [f4a.node.value, f4a.trace, f4b.node.value, f4b.trace, f4c.node.value, f4c.trace],
      ['abc', ['keydown://Slash', 'keyup://Slash'], 'abc', ['keydown://Slash', 'keyup://Slash'], 'abc', ['keydown://Slash', 'keyup://Slash']])

    // 5. controller across widths (390 -> 334 -> 320 -> 310 -> 390): hides dropped buttons, ignores clicks on hidden button,
    //    rejects a physical tap whose focused editor changed before click, skips character taps during active composition,
    //    and retires cleanly (removing composition/blur listeners too)
    calm()
    pointer.matches = true
    const own_k = {}
    const rk = evaluation(42, 'keys-id', own_k)
    rk('_on_welcome()')
    const krow = parts('keyboard')[0]
    const kbtn = name => krow.children.find(b => b.dataset.key == name)
    const visible_names = () => krow.children.filter(b => !b.hidden).map(b => b.dataset.key)
    focus(editor)
    viewport.width = 390
    viewport.height = 464
    viewport.fire('resize')
    const at390 = [visible_names(), krow.className, krow.style.left]
    viewport.width = 334
    viewport.fire('resize')
    const at334 = [visible_names(), krow.className, krow.style.left]
    viewport.width = 320
    viewport.fire('resize')
    const at320 = [visible_names(), krow.className, krow.style.left]
    viewport.width = 310
    viewport.fire('resize')
    editor.got.length = 0
    kbtn('percent').fire('click') // hidden at 310 -> must do nothing
    const at310 = [visible_names(), krow.className, krow.style.left, kbtn('percent').hidden, editor.got.length]
    viewport.width = 390
    viewport.fire('resize')
    const back390 = [visible_names(), krow.className, krow.style.left]

    // 5a. physical tap stays in the editor it began in: two valid editors (box and editor), with a selection in the second
    const slash_btn = kbtn('slash')
    slash_btn.getBoundingClientRect = () => ({ left: 70, right: 102, top: 426, bottom: 458, width: 32, height: 32 })
    let page_exec_count = 0
    page.execCommand = (cmd, ui, val) => {
      if (cmd != 'insertText') return false
      const el = page.activeElement
      if (!el || typeof el.value != 'string') return false
      page_exec_count++
      const s = el.selectionStart ?? el.value.length
      const e = el.selectionEnd ?? s
      el.value = el.value.slice(0, s) + val + el.value.slice(e)
      el.selectionStart = el.selectionEnd = s + val.length
      return true
    }
    const touch_at = (type, target, x, y, more = {}) => {
      const touch = type == 'touchstart' || type == 'touchend' || type == 'touchcancel'
      const coords = touch
        ? { touches: type == 'touchend' ? [] : [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] }
        : { clientX: x, clientY: y }
      return page.fire(type, { target, ...coords, ...more })
    }
    const reset_two_editors = () => {
      box.value = 'box'
      box.selectionStart = box.selectionEnd = 3
      box.got.length = 0
      editor.value = 'keep this draft'
      editor.selectionStart = 0
      editor.selectionEnd = 15
      editor.got.length = 0
      page_exec_count = 0
    }
    // touch (pointerdown -> touchstart -> focus switches to editor -> pointerup -> touchend -> compatibility mousedown -> click): rejected
    reset_two_editors()
    focus(box)
    touch_at('pointerdown', slash_btn, 86, 442, { pointerType: 'touch', isPrimary: true })
    touch_at('touchstart', slash_btn, 86, 442)
    focus(editor)
    touch_at('pointerup', slash_btn, 86, 442, { pointerType: 'touch', isPrimary: true })
    touch_at('touchend', slash_btn, 86, 442)
    touch_at('mousedown', slash_btn, 86, 442)
    slash_btn.fire('click', { detail: 1, pointerType: 'touch' })
    const moved_touch = [editor.value, editor.selectionStart, editor.selectionEnd, editor.got.length, box.value, page_exec_count]

    // touch-only (touchstart -> touchend -> focus switches to editor -> compatibility mousedown -> click): rejected
    reset_two_editors()
    focus(box)
    touch_at('touchstart', slash_btn, 86, 442)
    touch_at('touchend', slash_btn, 86, 442)
    focus(editor)
    touch_at('mousedown', slash_btn, 86, 442)
    slash_btn.fire('click', { detail: 1 })
    const moved_touch_only = [editor.value, editor.selectionStart, editor.selectionEnd, editor.got.length, box.value, page_exec_count]

    // mouse (pointerdown -> mousedown -> focus switches to editor -> pointerup -> click): rejected
    reset_two_editors()
    focus(box)
    touch_at('pointerdown', slash_btn, 86, 442, { pointerType: 'mouse', isPrimary: true })
    touch_at('mousedown', slash_btn, 86, 442)
    focus(editor)
    touch_at('pointerup', slash_btn, 86, 442, { pointerType: 'mouse', isPrimary: true })
    slash_btn.fire('click', { detail: 1, pointerType: 'mouse' })
    const moved_mouse = [editor.value, editor.selectionStart, editor.selectionEnd, editor.got.length, box.value, page_exec_count]

    // unchanged-focus control: physical touch tap starting and ending in box inserts into box, leaving editor untouched
    reset_two_editors()
    focus(box)
    touch_at('pointerdown', slash_btn, 86, 442, { pointerType: 'touch', isPrimary: true })
    touch_at('touchstart', slash_btn, 86, 442)
    touch_at('pointerup', slash_btn, 86, 442, { pointerType: 'touch', isPrimary: true })
    touch_at('touchend', slash_btn, 86, 442)
    touch_at('mousedown', slash_btn, 86, 442)
    slash_btn.fire('click', { detail: 1, pointerType: 'touch' })
    const stayed_box = [box.value, box.selectionStart, box.selectionEnd, editor.value, editor.selectionStart, editor.selectionEnd, page_exec_count]

    check('editor-change guard: a physical tap that starts in MindBox is rejected if focus moves to an item editor before click (leaving its selection untouched), while an unchanged-focus tap still inserts',
      [moved_touch, moved_touch_only, moved_mouse, stayed_box],
      [
        ['keep this draft', 0, 15, 0, 'box', 0],
        ['keep this draft', 0, 15, 0, 'box', 0],
        ['keep this draft', 0, 15, 0, 'box', 0],
        ['box/', 4, 4, 'keep this draft', 0, 15, 1],
      ])

    // 5b. active composition guard: character taps skipped while composing, cleared on compositionend / blur / focusout, no replay, listeners removed on dispose
    const comp_listeners = () => ['compositionstart', 'compositionend', 'blur'].map(t => (page.listeners[t] ?? []).length)
    const comp_before_dispose = comp_listeners()
    page.fire('touchcancel') // clear glass_press before synthetic clicks
    focus(editor)
    editor.value = 'abc'
    editor.selectionStart = editor.selectionEnd = 3
    editor.got.length = 0
    page_exec_count = 0
    page.fire('compositionstart', { target: editor })
    kbtn('slash').fire('click', { isTrusted: false })
    kbtn('underscore').fire('click', { isTrusted: false })
    const during_comp = [editor.value, editor.got.length, page_exec_count]
    page.fire('compositionend', { target: editor })
    const right_after_end = [editor.value, page_exec_count] // no replay of skipped taps
    kbtn('slash').fire('click', { isTrusted: false })
    const next_after_end = [editor.value, page_exec_count] // inserts once
    // blur clears the guard too
    page.fire('compositionstart', { target: editor })
    kbtn('hash').fire('click', { isTrusted: false })
    const skipped_before_blur = [editor.value, page_exec_count]
    page.fire('blur', { target: editor })
    kbtn('hash').fire('click', { isTrusted: false })
    const after_blur = [editor.value, page_exec_count]
    // focusout clears the guard too
    page.fire('compositionstart', { target: editor })
    kbtn('percent').fire('click', { isTrusted: false })
    page.fire('focusout', { target: editor })
    kbtn('percent').fire('click', { isTrusted: false })
    const after_focusout = [editor.value, page_exec_count]

    // retire controller after code change: all keyboard row buttons & composition listeners removed and retained slash button sends nothing
    const old_slash = kbtn('slash')
    rk.item.deephash = 43
    own_k.key_buttons.fn()
    const comp_after_dispose = comp_listeners()
    editor.got.length = 0
    page_exec_count = 0
    old_slash.fire('click', { isTrusted: false })
    delete page.execCommand
    delete slash_btn.getBoundingClientRect
    delete box.value; delete box.selectionStart; delete box.selectionEnd
    delete editor.value; delete editor.selectionStart; delete editor.selectionEnd

    check('composition guard: character taps skip while composing (with no replay), clear on compositionend/blur/focusout so the next tap inserts once, and remove listeners on disposal',
      [comp_before_dispose, during_comp, right_after_end, next_after_end, skipped_before_blur, after_blur, after_focusout, comp_after_dispose],
      [
        [1, 1, 1],
        ['abc', 0, 0],
        ['abc', 0],
        ['abc/', 1],
        ['abc/', 1],
        ['abc/#', 2],
        ['abc/#%', 3],
        [0, 0, 0],
      ])
    check('controller keyboard row: adapts across 390/334/320/310 px, ignores clicks on hidden buttons, and retires cleanly when item code changes',
      [at390, at334, at320, at310, back390, parts('keyboard').length, editor.got.length, page_exec_count],
      [
        [all8, 'key-buttons keyboard spaced', '48px'],
        [seven, 'key-buttons keyboard spaced', '30px'],
        [seven, 'key-buttons keyboard', '28px'],
        [six, 'key-buttons keyboard spaced', '44px', true, 0],
        [all8, 'key-buttons keyboard spaced', '48px'],
        0,
        0,
        0,
      ])
    calm()
  }

  // ---- scroller lookup in self.clear: absent, returning body, and returning a distinct element ---
  {
    calm()
    const own_s = {}
    const rs = evaluation(44, 'keys-id', own_s, turned('caret_clear', true))
    rs('_on_welcome()')
    const alt = new FakeNode('div')
    const altScrolled = []
    alt.scrollTop = 811
    alt.scrollBy = (x, y) => { altScrolled.push([x, y]); alt.scrollTop += y }
    page.body.scrollTop = 500
    pointer.matches = true
    focus(editor)
    caret.line = low
    viewport.height = 464
    rs('window._key_buttons.show()')
    const results = {}
    for (const mode of ['absent', 'body', 'alt']) {
      scrolled.length = 0
      altScrolled.length = 0
      page.body.scrollTop = 500
      alt.scrollTop = 811
      if (mode == 'absent') delete win._scroller
      else if (mode == 'body') win._scroller = () => page.body
      else win._scroller = () => alt
      const moved = rs('window._key_buttons.clear()')
      results[mode] = [moved, [...scrolled], [...altScrolled], page.body.scrollTop, alt.scrollTop]
    }
    delete win._scroller
    rs('window._key_buttons.dispose()')
    calm()
    check(
      'scroller lookup in self.clear: absent and body scroll body alone; distinct scroller scrolls alt alone with zero stray writes to body',
      results,
      {
        absent: [296, [[0, 296]], [], 500, 811],
        body: [296, [[0, 296]], [], 500, 811],
        alt: [296, [], [[0, 296]], 500, 1107],
      }
    )
  }

  // ---- Page mode: toolbar lift (B2/B3/B4, P1, L1-L4, 64px cap, simplifications, mutant pins) and keyboard row ---
  {
    const css = v1('key_buttons_css(KEY_BUTTONS_LOOK)')
    const pcs = 'body > [data-key-buttons]:not([data-key-buttons="keyboard"])'
    check(
      'page mode css: placed uses absolute + negative margin-bottom and away uses display none in key_buttons_css',
      [
        css.includes(
          `html[data-key-buttons-lift="placed"] ${pcs} { position: absolute; margin-bottom: calc(-1 * var(--key-buttons-lift, 0px)) }`
        ),
        css.includes(`html[data-key-buttons-lift="away"] ${pcs} { display: none }`),
      ],
      [true, true]
    )

    const mkPage = (opts = {}) => {
      let now = 100000
      let tid = 0
      let stateWrites = 0
      let propWrites = 0
      let overlayCalls = 0
      let matchMediaCalls = 0
      let inScrollDispatch = 0
      let scrollReads = 0
      const trackProp = (obj, prop, init) => {
        let val = init
        Object.defineProperty(obj, prop, {
          configurable: true,
          enumerable: true,
          get() {
            if (inScrollDispatch > 0) scrollReads++
            return val
          },
          set(v) {
            val = v
          },
        })
      }
      const wrapScrollFire = node => {
        const origFire = node.fire.bind(node)
        node.fire = (type, more) => {
          if (type != 'scroll') return origFire(type, more)
          inScrollDispatch++
          try {
            return origFire(type, more)
          } finally {
            inScrollDispatch--
          }
        }
      }
      let fixedShift = null
      let placeDrift = 0
      let boxless = false
      let modalOpen = false
      let loaderOn = false
      let sparkleMenu = null
      let hasFocus = true
      let itemsH = opts.itemsH ?? 2725
      let natSh = opts.sh ?? 2725
      const timers = new Map()
      const intervals = []
      const obsList = []
      const rootProps = {}
      const raw = {}
      const pTasks = {}
      const warns = []

      const root = Object.assign(new FakeNode('html'), {
        attrs: { 'data-scroller': 'page' },
        getAttribute(k) {
          return this.attrs[k] ?? null
        },
        dataset: new Proxy(raw, {
          set(t, k, v) {
            if (k == 'keyButtonsLift') stateWrites++
            t[k] = v
            return true
          },
          deleteProperty(t, k) {
            if (k == 'keyButtonsLift') stateWrites++
            delete t[k]
            return true
          },
        }),
        style: {
          setProperty(k, v) {
            rootProps[k] = v
            propWrites++
          },
          removeProperty(k) {
            delete rootProps[k]
            propWrites++
          },
        },
      })
      trackProp(root, 'clientWidth', opts.w ?? 669)
      trackProp(root, 'clientHeight', opts.ch ?? 931)
      Object.defineProperty(root, 'scrollHeight', {
        configurable: true,
        get() {
          if (inScrollDispatch > 0) scrollReads++
          if (raw.keyButtonsLift == 'placed') {
            const liftPx = parseFloat(rootProps['--key-buttons-lift'] || '0')
            return Math.max(natSh, root.clientHeight + liftPx)
          }
          return natSh
        },
        set(v) {
          natSh = v
        },
      })

      const itemsEl = Object.assign(new FakeNode('div'), {
        className: 'items',
        getBoundingClientRect: () => ({ height: itemsH }),
      })
      const pDoc = Object.assign(new FakeNode('document'), {
        documentElement: root,
        head: new FakeNode('head'),
        body: new FakeNode('body'),
        activeElement: null,
        visibilityState: 'visible',
        hasFocus: () => hasFocus,
        createElement: tag => new FakeNode(tag),
        createElementNS: (ns, tag) => new FakeNode(tag),
        execCommand(cmd, _ui, textArg) {
          const el = pDoc.activeElement
          if (cmd != 'insertText' || !el || typeof el.value != 'string') return false
          el.value += textArg
          return true
        },
        querySelector: sel => {
          if (sel == '.items') return itemsEl
          if (sel.includes('.loading.visible')) {
            overlayCalls++
            return loaderOn ? { className: 'loading visible' } : sparkleMenu
          }
          return null
        },
      })
      const pView = Object.assign(new FakeNode('viewport'), {
        offsetLeft: 0,
      })
      trackProp(pView, 'width', opts.w ?? 669)
      trackProp(pView, 'height', opts.vh ?? 931)
      trackProp(pView, 'scale', 1)
      trackProp(pView, 'offsetTop', opts.p ?? 0)
      trackProp(pView, 'pageTop', opts.pt ?? 0)
      wrapScrollFire(pView)
      const pPtr = Object.assign(new FakeNode('media'), { matches: opts.coarse ?? true })
      const pWin = Object.assign(new FakeNode('window'), {
        innerWidth: opts.w ?? 669,
        innerHeight: opts.ih ?? 931,
        visualViewport: pView,
        _focused: true,
        location: { origin: 'https://olcan.com', reload: () => {} },
        matchMedia: q => {
          matchMediaCalls++
          return q == '(pointer: coarse)' ? pPtr : { matches: false }
        },
        _modal_visible: () => modalOpen,
        setTimeout: (fn, ms) => {
          const h = { id: ++tid, fn, at: now + (ms || 0), unref() {} }
          timers.set(h.id, h)
          return h
        },
        clearTimeout: h => {
          if (h) timers.delete(h.id ?? h)
        },
      })
      trackProp(pWin, 'scrollY', opts.sy ?? 0)
      wrapScrollFire(pWin)
      const pCtx = vm.createContext({
        _this: {
          id: 'keys-id',
          deephash: 71,
          dispatch_task(name, fn, delay, repeat) {
            pTasks[name]?._on_cancel?.()
            return (pTasks[name] = { fn, delay, repeat })
          },
        },
        _item: l => (l == '#key_buttons' ? { id: 'keys-id' } : l == 'item-1' ? edited : null),
        document: pDoc,
        window: pWin,
        KeyboardEvent: FakeKey,
        URL,
        Date: { now: () => now },
        performance: { now: () => now },
        setTimeout: pWin.setTimeout,
        clearTimeout: pWin.clearTimeout,
        setInterval: (fn, ms) => {
          const h = { fn, ms, unref() {} }
          intervals.push(h)
          return h
        },
        clearInterval: h => {
          const idx = intervals.indexOf(h)
          if (idx >= 0) intervals.splice(idx, 1)
        },
        ResizeObserver: class {
          constructor(cb) {
            this.cb = cb
            this.el = null
            this.gone = false
            obsList.push(this)
          }
          observe(el) {
            this.el = el
          }
          disconnect() {
            this.el = null
            this.gone = true
          }
        },
        console: {
          warn: (...args) => warns.push(args.join(' ')),
          error: () => {},
        },
      })
      vm.runInContext(code, pCtx)
      vm.runInContext('_on_welcome()', pCtx)

      const ctrl = pWin._key_buttons
      const bar = ctrl.bar
      const pane = ctrl.backdrop.children[0]
      const rectOf = (h, pad, extra) => {
        if (inScrollDispatch > 0) scrollReads++
        if (root.classList.contains('key-buttons-away') || raw.keyButtonsLift == 'away' || extra) {
          return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }
        }
        const bot =
          raw.keyButtonsLift == 'placed'
            ? root.clientHeight - pad + parseFloat(rootProps['--key-buttons-lift'] || '0') - (pView.pageTop ?? pWin.scrollY) + placeDrift
            : pWin.innerHeight - pad - (fixedShift == null ? pView.offsetTop : fixedShift)
        return { left: 0, right: pWin.innerWidth, top: bot - h, bottom: bot, width: pWin.innerWidth, height: h }
      }
      bar.getBoundingClientRect = () => rectOf(32, 6, bar.hidden || boxless)
      pane.getBoundingClientRect = () => rectOf(44, 0, ctrl.backdrop.hidden)

      const advance = ms => {
        const end = now + ms
        for (;;) {
          let next = null
          for (const h of timers.values()) {
            if (h.at <= end && (!next || h.at < next.at)) next = h
          }
          if (!next) break
          timers.delete(next.id)
          now = next.at
          next.fn()
        }
        now = end
      }

      return {
        root,
        pDoc,
        pWin,
        pView,
        pPtr,
        ctrl,
        bar,
        pane,
        pTasks,
        obsList,
        timers,
        warns,
        advance,
        scroll: (p, pt = p, sy = pt) => {
          pView.offsetTop = p
          pView.pageTop = pt
          pWin.scrollY = sy
          pView.fire('scroll')
          pWin.fire('scroll')
          advance(0)
        },
        scrollReads: () => scrollReads,
        resetScrollReads: () => {
          scrollReads = 0
        },
        state: () => raw.keyButtonsLift ?? '',
        prop: () => rootProps['--key-buttons-lift'] ?? null,
        writes: () => [stateWrites, propWrites],
        resetWrites: () => {
          stateWrites = 0
          propWrites = 0
        },
        counts: () => [overlayCalls, matchMediaCalls],
        resetCounts: () => {
          overlayCalls = 0
          matchMediaCalls = 0
        },
        tick: () => intervals[0]?.fn(),
        set: s => {
          if ('fixedShift' in s) fixedShift = s.fixedShift
          if ('placeDrift' in s) placeDrift = s.placeDrift
          if ('boxless' in s) boxless = s.boxless
          if ('modalOpen' in s) modalOpen = s.modalOpen
          if ('loaderOn' in s) loaderOn = s.loaderOn
          if ('sparkleMenu' in s) sparkleMenu = s.sparkleMenu
          if ('hasFocus' in s) hasFocus = s.hasFocus
        },
        shrink: (newH, newSh = newH) => {
          itemsH = newH
          natSh = newSh
          for (const o of obsList) {
            if (o.el) o.cb([{ contentRect: { height: newH } }])
          }
        },
      }
    }

    // 1. Nonzero startup, 0->235->469->0, constant-p T move, duplicates, interrupted rest, two fingers,
    //    cancel, immediate & late fix (<=64px / >64px), no stray writes
    {
      const s1 = mkPage({ p: 235, pt: 235, sy: 235, vh: 462 })
      const s1r = [s1.state()]
      s1.advance(400)
      s1r.push([s1.state(), s1.prop()])
      s1.scroll(0, 0, 0)
      s1r.push([s1.state(), s1.prop()])
      s1.resetWrites()
      s1.scroll(0, 100, 100)
      s1r.push(s1.writes())
      s1.scroll(235, 235, 235)
      s1r.push(s1.state())
      s1.resetWrites()
      s1.scroll(469, 600, 600)
      s1r.push(s1.writes())
      s1.advance(250)
      s1.scroll(469, 600, 600)
      s1.advance(100)
      s1r.push(s1.state())
      s1.scroll(469, 640, 640)
      s1.advance(200)
      s1r.push(s1.state())
      s1.pDoc.fire('touchstart', { touches: [{ clientX: 50, clientY: 200 }] })
      s1.pDoc.fire('touchstart', {
        touches: [
          { clientX: 50, clientY: 200 },
          { clientX: 80, clientY: 200 },
        ],
      })
      s1.advance(500)
      s1r.push(s1.state())
      s1.pDoc.fire('touchend', { touches: [{ clientX: 80, clientY: 200 }] })
      s1.advance(500)
      s1r.push(s1.state())
      s1.set({ placeDrift: -5 })
      s1.pDoc.fire('touchend', { touches: [] })
      s1.advance(400)
      s1r.push([s1.state(), s1.prop()])
      s1.resetWrites()
      s1.scroll(469, 640, 640)
      s1r.push(s1.writes())
      s1.set({ placeDrift: -11 })
      s1.advance(400)
      s1r.push([s1.state(), s1.prop()])
      s1.set({ placeDrift: -90 })
      s1.advance(800)
      s1r.push(s1.state())
      s1.set({ placeDrift: 0 })
      s1.scroll(469, 900, 900)
      s1.pDoc.fire('touchstart', { touches: [{ clientX: 20, clientY: 200 }] })
      s1.pDoc.fire('touchcancel', { touches: [] })
      s1.advance(400)
      s1r.push([s1.state(), s1.prop()])
      s1.scroll(469, 1050, 581)
      s1r.push(s1.state())
      s1.advance(400)
      s1r.push([s1.state(), s1.prop()])
      s1.scroll(0, 0, 0)
      s1r.push([s1.state(), s1.prop()])
      s1.ctrl.dispose()
      // Re-pinned for Look 12: returning from placed to p=0 stays away until rest instead of
      // restoring fixed mid-scroll (indices 2 and 17 changed from ['', null] to ['away', null]).
      check(
        'page lift startup & transitions: nonzero startup, 0->235->469->0, constant-p T move, duplicates, interrupted rest, two fingers, cancel, immediate & late fix (<=64px / >64px), no stray writes',
        s1r,
        [
          'away',
          ['placed', '235px'],
          ['away', null],
          [0, 0],
          'away',
          [0, 0],
          'away',
          'away',
          'away',
          'away',
          ['placed', '645px'],
          [0, 0],
          ['placed', '651px'],
          '',
          ['placed', '900px'],
          'away',
          ['placed', '1050px'],
          ['away', null],
        ]
      )
    }

    // 2. B2: hidden glass & Todoer boxes, self.away independent, hidden-page press through zero
    //    (release & cancel), dragged button (scroll/cancel) + delayed click
    {
      const s2 = mkPage({ vh: 462 })
      const under = new FakeNode('div')
      s2.scroll(469, 600, 600)
      const awayRects = [s2.bar.getBoundingClientRect().height, s2.pane.getBoundingClientRect().height, s2.ctrl.away]
      const pd = s2.pDoc.fire('pointerdown', {
        target: under,
        clientX: 200,
        clientY: 910,
        pointerType: 'touch',
        isPrimary: true,
      })
      const ts = s2.pDoc.fire('touchstart', {
        target: under,
        touches: [{ clientX: 200, clientY: 910 }],
      })
      s2.scroll(0, 0, 0)
      const deferredAt0 = s2.state()
      s2.pDoc.fire('pointerup', {
        target: under,
        clientX: 200,
        clientY: 910,
        pointerType: 'touch',
        isPrimary: true,
      })
      s2.pDoc.fire('touchend', { target: under, touches: [] })
      const md = s2.pDoc.fire('mousedown', { target: under, clientX: 200, clientY: 910 })
      const ck = s2.pDoc.fire('click', { target: under, clientX: 200, clientY: 910, detail: 1 })
      const stillAwayClick = s2.state()
      s2.advance(50)
      const restoredRelease = s2.state()

      s2.scroll(469, 600, 600)
      s2.pDoc.fire('pointerdown', {
        target: under,
        clientX: 200,
        clientY: 910,
        pointerType: 'touch',
        isPrimary: true,
      })
      s2.scroll(0, 0, 0)
      const deferredCancel = s2.state()
      s2.pDoc.fire('pointercancel', { target: under, pointerType: 'touch', isPrimary: true })
      const restoredCancel = s2.state()

      s2.scroll(469, 600, 600)
      s2.advance(400)
      const leftBtn = s2.bar.children.find(b => b.dataset.key == 'left')
      leftBtn.getBoundingClientRect = () => ({ left: 150, right: 182, top: 893, bottom: 925, width: 32, height: 32 })
      s2.pDoc.body.got.length = 0
      s2.pDoc.fire('pointerdown', {
        target: leftBtn,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      s2.scroll(469, 650, 650)
      s2.pDoc.fire('pointerup', {
        target: leftBtn,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      leftBtn.fire('click', { detail: 1, pointerType: 'touch' })
      const dragKeys = s2.pDoc.body.got.length

      s2.advance(400)
      s2.pDoc.fire('pointerdown', {
        target: leftBtn,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      s2.pDoc.fire('pointercancel', { target: leftBtn, pointerType: 'touch', isPrimary: true })
      leftBtn.fire('click', { detail: 1, pointerType: 'touch' })
      const cancelKeys = s2.pDoc.body.got.length
      s2.ctrl.dispose()
      // Re-pinned for Look 12: restoredRelease (50 ms after release) and restoredCancel (right
      // after pointercancel) remain away until measured at rest (450 ms / 400 ms).
      check(
        'page lift B2: away hides boxes & glass (self.away independent), hidden-page press defers return to fixed through zero until release/cancel, dragged button (scroll/cancel) blocks delayed click',
        [
          awayRects,
          [pd.stopped, ts.stopped, md.prevented, ck.prevented],
          deferredAt0,
          stillAwayClick,
          restoredRelease,
          deferredCancel,
          restoredCancel,
          dragKeys,
          cancelKeys,
        ],
        [[0, 0, false], [0, 0, 0, 0], 'away', 'away', 'away', 'away', 'away', 0, 0]
      )
    }

    // 3. B3: page's end skipped; .items shrink drops placement past natural height, keeps fit shrink
    {
      const s3 = mkPage({ vh: 462, sh: 2725, itemsH: 2725 })
      s3.scroll(469, 1900, 1900)
      s3.advance(400)
      const pastEnd = [s3.state(), s3.prop()]
      s3.scroll(469, 1200, 1200)
      s3.advance(400)
      const fitPlaced = [s3.state(), s3.prop()]
      s3.shrink(2300, 2300)
      const fitShrink = s3.state()
      s3.shrink(1600, 1600)
      const overShrink = [s3.state(), s3.prop()]
      s3.ctrl.dispose()
      check(
        'page lift B3: skips placement past page end and drops placement when .items shrinks while placed (keeping fit shrinks)',
        [pastEnd, fitPlaced, fitShrink, overShrink],
        [['away', null], ['placed', '1200px'], 'placed', ['away', null]]
      )
    }

    // 4. B4 & overlay decision: Talker sheet fixed together + true backdrop bottom 493 at p=438 + re-place;
    //    modal/loader/sparkle hide with away when frame up (cancelling timers & taking precedence over sheet),
    //    stay fixed when frame down, and sparkle pointerdown blocks close+action
    {
      const s4 = mkPage({ p: 438, pt: 800, sy: 800, vh: 493 })
      const b4Under = new FakeNode('div')
      s4.advance(400)
      const beforeSheet = s4.state()
      const pillSpec = {
        name: 'voice',
        icon: 'M8 2v12',
        on: true,
        sheet: true,
        label: 'Talk',
        title: 'Talk',
        press: () => {},
        change: () => {},
      }
      s4.pWin._key_buttons_pill = pillSpec
      s4.ctrl.pill()
      const withSheet = s4.state()
      const glassAt471 = s4.pDoc.fire('mousedown', { target: b4Under, clientX: 200, clientY: 471 }).prevented
      const pageAt909 = s4.pDoc.fire('mousedown', { target: b4Under, clientX: 200, clientY: 909 }).prevented

      // Input overlay takes precedence over open Talker sheet while frame is up, then restores fixed sheet
      s4.set({ modalOpen: true })
      s4.tick()
      const modalOverSheet = [s4.state(), s4.timers.size]
      s4.set({ modalOpen: false })
      s4.tick()
      const sheetBackAfterModal = s4.state()

      pillSpec.sheet = false
      s4.ctrl.pill()
      s4.advance(400)
      const afterSheet = s4.state()

      s4.set({ modalOpen: true })
      s4.tick()
      const withModal = [s4.state(), s4.timers.size]
      s4.set({ modalOpen: false })
      s4.tick()
      s4.advance(400)
      const afterModal = s4.state()

      s4.set({ loaderOn: true })
      s4.tick()
      const withLoader = [s4.state(), s4.timers.size]
      s4.set({ loaderOn: false })
      s4.tick()
      s4.advance(400)
      const afterLoader = s4.state()

      s4.set({ sparkleMenu: Object.assign(new FakeNode('div'), { className: 'vault-sparkle-menu' }) })
      let menuClosed = 0
      s4.pDoc.addEventListener('pointerdown', () => {
        menuClosed++
        s4.set({ sparkleMenu: null })
      })
      const b4Btn = s4.bar.children.find(b => b.dataset.key == 'left')
      b4Btn.getBoundingClientRect = () => ({ left: 150, right: 182, top: 893, bottom: 925, width: 32, height: 32 })
      s4.pDoc.body.got.length = 0
      s4.pDoc.fire('pointerdown', {
        target: b4Btn,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      s4.pDoc.fire('pointerup', {
        target: b4Btn,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      b4Btn.fire('click', { detail: 1, pointerType: 'touch' })
      const afterSparkle = [menuClosed, s4.pDoc.body.got.length, s4.state()]
      s4.tick()
      s4.advance(400)
      const afterSparkleClose = s4.state()

      // With frame down (p = 0), modal stays fixed as today
      s4.scroll(0, 0, 0)
      s4.set({ modalOpen: true })
      s4.tick()
      const modalFrameDown = s4.state()
      s4.ctrl.dispose()

      check(
        'page lift B4: Talker sheet (immediate fixed + true backdrop bottom 493 at p=438 + re-place on close), modal, blocking loader, and sparkle menu (pointerdown blocks close+action)',
        [
          beforeSheet,
          withSheet,
          [glassAt471, pageAt909],
          modalOverSheet,
          sheetBackAfterModal,
          afterSheet,
          withModal,
          afterModal,
          withLoader,
          afterLoader,
          afterSparkle,
          afterSparkleClose,
          modalFrameDown,
        ],
        [
          'placed',
          '',
          [1, 0],
          ['away', 0],
          '',
          'placed',
          ['away', 0],
          'placed',
          ['away', 0],
          'placed',
          [1, 0, 'away'],
          'placed',
          '',
        ]
      )
    }

    // 5. Late looks without event (600/1500ms), split p=0 scroll, bar without box, 2s post-keyboard hold
    {
      const s5 = mkPage({ p: 0, pt: 500, sy: 500, vh: 931 })
      s5.set({ fixedShift: 469 })
      s5.advance(550)
      const beforeLate = s5.state()
      s5.advance(50)
      const atLate = s5.state()
      s5.advance(200)
      const afterLate = [s5.state(), s5.prop()]

      s5.scroll(0, 500, 500)
      const splitDup = s5.state()
      s5.scroll(0, 700, 700)
      const splitMove = s5.state()
      s5.advance(400)
      const splitRe = [s5.state(), s5.prop()]

      s5.set({ boxless: true })
      s5.scroll(469, 800, 800)
      s5.advance(400)
      const boxlessState = s5.state()

      s5.set({ boxless: false, fixedShift: null })
      s5.pDoc.activeElement = boxed('textarea', 'textarea-item-1')
      s5.pView.height = 460
      s5.pView.offsetTop = 0
      s5.pView.fire('resize')
      s5.pDoc.fire('focusin')
      s5.pDoc.activeElement = null
      s5.pView.height = 931
      s5.pDoc.fire('focusout')
      const duringHold = s5.state()
      s5.pTasks.key_buttons_focus.fn()
      s5.advance(450)
      const afterHoldRest = s5.state()
      s5.ctrl.dispose()
      check(
        'page lift late, boxless & post-kb: 600/1500 ms late look without event, split p=0 scroll, boxless bar never placed, 2 s post-keyboard hold until measured at rest',
        [beforeLate, atLate, afterLate, splitDup, splitMove, splitRe, boxlessState, duringHold, afterHoldRest],
        ['', 'away', ['placed', '500px'], 'placed', 'away', ['placed', '700px'], '', 'away', '']
      )
    }

    // 6. Exclusions, rotation & disposal mid-wait (no late writes, timers, observers or listeners)
    {
      const excl = [
        s => {
          s.pPtr.matches = false
          s.pPtr.fire('change')
        },
        s => {
          s.pDoc.visibilityState = 'hidden'
          s.pDoc.fire('visibilitychange')
        },
        s => {
          s.pView.scale = 1.5
          s.pView.fire('resize')
        },
        s => {
          s.pView.width = 500
          s.pView.fire('resize')
        },
        s => {
          s.pView.offsetTop = NaN
          s.pView.fire('scroll')
          s.advance(0)
        },
        s => {
          s.pView.height = 931
          s.pDoc.activeElement = boxed('textarea', 'textarea-mindbox')
          s.pDoc.fire('focusin')
        },
      ].map(bad => {
        const sx = mkPage({ p: 469, pt: 600, sy: 600, vh: 462 })
        sx.advance(400)
        bad(sx)
        const st = sx.state()
        sx.ctrl.dispose()
        return st
      })
      const sd = mkPage({ p: 469, pt: 600, sy: 600, vh: 462 })
      sd.advance(400)
      sd.pWin.fire('orientationchange')
      const rotPlaced = sd.state()
      sd.scroll(469, 800, 800)
      const midAway = sd.state()
      sd.ctrl.dispose()
      sd.resetWrites()
      sd.advance(5000)
      // Look 17 zoom-out settle: pinch zoom hides to 'away', returning to scale 1 stays 'away'
      // through the 800 ms overshoot guard, then rechecks at 820 ms and settles back to 'placed'.
      const sz = mkPage({ p: 469, pt: 600, sy: 600, vh: 462 })
      sz.advance(400)
      sz.pView.scale = 1.5
      sz.pView.fire('resize')
      const zoomAway = sz.state()
      sz.pView.scale = 1
      sz.pView.fire('resize')
      sz.advance(799)
      sz.pView.fire('resize') // live challenge 1 ms before 800 ms guard ends
      const zoomSettling = sz.state()
      sz.advance(400)
      const zoomReturned = [sz.state(), sz.prop()]
      sz.ctrl.dispose()

      // Re-pinned for Look 13 (editable focus with keyboard down keeps 'placed') and Look 17
      // (touch pinch-zoom hides to 'away' and holds through 800 ms settle after returning to scale 1).
      check(
        'page lift exclusions, rotation & dispose: zoom hides and settles (Look 17), non-coarse/hidden/width/non-finite stay fixed, orientationchange rechecks, dispose mid-wait clears state/observer/timers/listeners',
        [
          excl,
          [zoomAway, zoomSettling, zoomReturned],
          rotPlaced,
          midAway,
          [
            sd.state(),
            sd.prop(),
            sd.timers.size,
            sd.obsList.every(o => o.gone),
            sd.writes(),
            (sd.pWin.listeners.scroll ?? []).length,
            (sd.pWin.listeners.orientationchange ?? []).length,
            (sd.pDoc.listeners.touchstart ?? []).length,
          ],
        ],
        [
          ['', '', 'away', '', '', 'placed'],
          ['away', 'away', ['placed', '600px']],
          'placed',
          'away',
          ['', null, 0, true, [0, 0], 0, 0, 0],
        ]
      )
    }

    // 7. Keyboard row (aside): <1px ignored, >=1px hides until finger lifts & 250+150ms settle +
    //    400ms recheck, 250/600/1200ms late resize looks, clean dispose
    {
      const sk = mkPage({ vh: 460 })
      const keys = sk.ctrl.keys
      sk.pDoc.activeElement = boxed('textarea', 'textarea-item-1')
      sk.pView.fire('resize')
      sk.pDoc.fire('focusin')
      sk.pView.offsetTop = 0.4
      sk.pView.fire('scroll')
      sk.advance(0)
      const subPx = keys.style.visibility ?? ''
      sk.pView.offsetTop = 40
      sk.pView.fire('scroll')
      sk.advance(0)
      const hidOnPx = [keys.style.visibility, keys.style.opacity, keys.style.transition]
      sk.pDoc.fire('touchstart', { touches: [{ clientX: 50, clientY: 200 }] })
      sk.advance(500)
      const stillHidFinger = keys.style.visibility
      sk.pDoc.fire('touchend', { touches: [] })
      sk.advance(399)
      const beforeSettle = keys.style.visibility
      sk.advance(1)
      const afterSettle = [keys.style.visibility, keys.style.opacity, keys.style.transition, keys.style.top]
      sk.pView.offsetTop = 60
      sk.advance(400)
      const afterRecheck = keys.style.top
      const tops = []
      sk.pWin.fire('orientationchange')
      for (const [h, dt] of [
        [420, 250],
        [400, 350],
        [380, 600],
      ]) {
        sk.pView.height = h
        sk.advance(dt)
        tops.push(keys.style.top)
      }
      sk.pView.offsetTop = 90
      sk.pView.fire('scroll')
      sk.ctrl.dispose()
      check(
        'page keyboard row (aside): <1px ignored, >=1px hides until finger lifts & 250+150ms settle + 400ms recheck, 250/600/1200ms late resize looks, clean dispose',
        [
          subPx,
          hidOnPx,
          stillHidFinger,
          beforeSettle,
          afterSettle,
          afterRecheck,
          tops,
          [keys.style.visibility, keys.style.opacity, keys.style.transition, sk.timers.size],
        ],
        [
          '',
          ['hidden', '0', 'none'],
          'hidden',
          'hidden',
          ['', '', 'opacity 150ms ease-out', '468px'],
          '488px',
          ['448px', '428px', '408px'],
          ['', '', '', 0],
        ]
      )
    }

    // 8. P1: physical tap on keyboard row works while main toolbar is away, keeping self.away,
    //    rect/editor checks, and exposed-page press hold
    {
      const sp = mkPage({ w: 669, ih: 931, ch: 931, vh: 931 })
      const mb = Object.assign(boxed('textarea', 'textarea-mindbox'), { value: 'x' })
      sp.pDoc.activeElement = mb
      sp.pView.height = 460
      sp.pView.offsetTop = 40
      sp.pView.fire('resize')
      sp.pDoc.fire('focusin')
      sp.pView.fire('scroll')
      sp.advance(400)
      const slash = sp.ctrl.keys.children.find(b => b.dataset.key == 'slash')
      const indent = sp.ctrl.keys.children.find(b => b.dataset.key == 'indent')
      slash.getBoundingClientRect = () => ({ left: 300, right: 332, top: 460, bottom: 492, width: 32, height: 32 })
      indent.getBoundingClientRect = () => ({ left: 500, right: 532, top: 460, bottom: 492, width: 32, height: 32 })

      const tapPhysical = (btn, target, x, y) => {
        sp.pDoc.fire('pointerdown', { target, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true })
        sp.pDoc.fire('touchstart', { target, touches: [{ clientX: x, clientY: y }] })
        sp.pDoc.fire('pointerup', { target, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true })
        sp.pDoc.fire('touchend', { target, touches: [] })
        sp.pDoc.fire('mousedown', { target, clientX: x, clientY: y })
        sp.pDoc.fire('click', { target, clientX: x, clientY: y, detail: 1, pointerType: 'touch' })
        btn.fire('click', { target, detail: 1, pointerType: 'touch' })
      }

      const liftWhileTyping = sp.state()
      mb.got.length = 0
      sp.warns.length = 0
      tapPhysical(slash, slash.children[0], 316, 476)
      const slashRes = [mb.got.map(e => e.type), mb.value, sp.warns.length]

      // Indent at zero pan
      sp.pView.offsetTop = 0
      sp.pView.fire('scroll')
      sp.advance(400)
      mb.got.length = 0
      tapPhysical(indent, indent, 516, 476)
      const indentRes = mb.got.map(e => `${e.type}:${e.key}`)

      // Original-editor guard still drops if editor switches mid-tap
      const ed2 = Object.assign(boxed('textarea', 'textarea-item-1'), { value: 'y' })
      sp.pDoc.fire('pointerdown', { target: slash, clientX: 316, clientY: 476, pointerType: 'touch', isPrimary: true })
      sp.pDoc.activeElement = ed2
      sp.pDoc.fire('pointerup', { target: slash, clientX: 316, clientY: 476, pointerType: 'touch', isPrimary: true })
      slash.fire('click', { detail: 1, pointerType: 'touch' })
      const switchedVal = ed2.value

      // self.away guard still drops physical tap on a key when window is unfocused
      sp.pDoc.activeElement = mb
      sp.pWin._focused = false
      sp.tick()
      mb.got.length = 0
      tapPhysical(slash, slash, 316, 476)
      const whileWindowAway = [sp.ctrl.away, mb.got.length, mb.value]
      sp.ctrl.dispose()

      check(
        'page lift P1: physical tap on keyboard row sends key and updates text while main toolbar is away, preserving editor and self.away guards',
        [liftWhileTyping, slashRes, indentRes, switchedVal, whileWindowAway],
        ['away', [['keydown', 'keyup'], 'x/', 0], ['keydown:Tab', 'keyup:Tab'], 'y', [true, 0, 'x/']]
      )
    }

    // 9. L1: stale initial resize still detects keyboard via late resize looks and via visual scroll
    {
      const sa = mkPage({ w: 669, ih: 931, ch: 931, vh: 931 })
      sa.pDoc.activeElement = boxed('textarea', 'textarea-mindbox')
      sa.pDoc.fire('focusin')
      sa.pView.fire('resize')
      const beforeSilent = [sa.ctrl.shown, sa.ctrl.keys.hidden]
      sa.pView.height = 460
      sa.advance(250)
      const afterLateResize = [sa.ctrl.shown, sa.ctrl.keys.hidden, sa.state()]
      sa.ctrl.dispose()

      const sb = mkPage({ w: 669, ih: 931, ch: 931, vh: 931 })
      sb.pDoc.activeElement = boxed('textarea', 'textarea-mindbox')
      sb.pDoc.fire('focusin')
      let showCalls = 0
      const origShow = sb.ctrl.show
      sb.ctrl.show = () => {
        showCalls++
        return origShow()
      }
      sb.pView.offsetTop = 0
      sb.pView.fire('scroll')
      sb.advance(0)
      const noChangeCalls = showCalls
      sb.pView.height = 460
      sb.pView.offsetTop = 40
      sb.pView.fire('scroll')
      sb.advance(0)
      const afterScroll = [showCalls, sb.ctrl.shown, sb.ctrl.keys.hidden, sb.state()]
      sb.ctrl.dispose()

      check(
        'page lift L1: stale initial resize detects keyboard on late resize looks and on visual scroll with editable focused (calling show only on change)',
        [beforeSilent, afterLateResize, noChangeCalls, afterScroll],
        [['main', true], ['keyboard', false, 'away'], 0, [1, 'keyboard', false, 'away']]
      )
    }

    // 10. L2: corrected placement bounded by natural page end (initial fix, late fix, shrink, window resize)
    //     and separate observer-only root clientHeight resize
    {
      // Silent jump past natural end before 1200 ms late fix
      const sl2a = mkPage({ ih: 931, ch: 931, sh: 2725, itemsH: 2725, vh: 462 })
      sl2a.scroll(438, 1794, 1794)
      sl2a.advance(400)
      const atEnd = [sl2a.state(), sl2a.prop(), sl2a.root.scrollHeight]
      sl2a.advance(450)
      sl2a.pView.pageTop = 1825
      sl2a.pWin.scrollY = 1825
      sl2a.pView.offsetTop = 469
      sl2a.advance(750)
      const afterSilentJump = [sl2a.state(), sl2a.prop(), sl2a.root.scrollHeight]
      sl2a.scroll(469, 1825, 1825)
      sl2a.advance(400)
      const afterMatchScroll = [sl2a.state(), sl2a.prop(), sl2a.root.scrollHeight]
      sl2a.ctrl.dispose()

      // Small drift with 5 px of room (1789 -> 1794) fits natural 2725; exact end (1794) with -5 drift
      // drops without extra scroll room or retry loop on both initial and late corrections
      const sl2b = mkPage({ ih: 931, ch: 931, sh: 2725, itemsH: 2725, vh: 462 })
      sl2b.set({ placeDrift: -5 })
      sl2b.scroll(438, 1789, 1789)
      sl2b.advance(400)
      const driftWithRoom = [sl2b.state(), sl2b.prop(), sl2b.root.scrollHeight]
      sl2b.scroll(438, 1794, 1794)
      sl2b.advance(400)
      const initOverflow = [sl2b.state(), sl2b.prop(), sl2b.root.scrollHeight, sl2b.timers.size]
      sl2b.advance(2000)
      const initNoRetry = [sl2b.state(), sl2b.root.scrollHeight, sl2b.timers.size]

      sl2b.set({ placeDrift: 0 })
      sl2b.scroll(438, 1794, 1794)
      sl2b.advance(400)
      const exactEndZero = [sl2b.state(), sl2b.prop(), sl2b.root.scrollHeight]
      sl2b.set({ placeDrift: -5 })
      sl2b.advance(400)
      const lateOverflow = [sl2b.state(), sl2b.prop(), sl2b.root.scrollHeight, sl2b.timers.size]
      sl2b.advance(2000)
      const lateNoRetry = [sl2b.state(), sl2b.root.scrollHeight, sl2b.timers.size]

      // Shrink to nominal boundary (2631) after 1700 -> 1705px correction drops instead of holding 2636 open
      sl2b.set({ placeDrift: -5 })
      sl2b.scroll(438, 1700, 1700)
      sl2b.advance(400)
      const placed1705 = [sl2b.state(), sl2b.prop()]
      sl2b.shrink(2631, 2631)
      const shrinkAfterDrift = [sl2b.state(), sl2b.prop(), sl2b.root.scrollHeight, sl2b.timers.size]
      sl2b.advance(2000)
      const shrinkNoRetry = [sl2b.state(), sl2b.root.scrollHeight, sl2b.timers.size]
      sl2b.ctrl.dispose()

      // Window resize growing innerHeight & clientHeight by 100 and content by 85 without scrolling
      const sl2w = mkPage({ ih: 931, ch: 931, sh: 2725, itemsH: 2725, vh: 462 })
      sl2w.scroll(438, 1794, 1794)
      sl2w.advance(2000)
      sl2w.pWin.innerHeight = 1031
      sl2w.root.clientHeight = 1031
      sl2w.root.scrollHeight = 2810
      sl2w.pWin.fire('resize')
      sl2w.advance(400)
      const afterWinResize = [sl2w.state(), sl2w.prop(), sl2w.root.scrollHeight]
      sl2w.ctrl.dispose()

      check(
        'page lift L2: bounds corrected placement by natural end on initial/late fix, shrink after drift, and window resize while keeping drift with room',
        [
          atEnd,
          afterSilentJump,
          afterMatchScroll,
          driftWithRoom,
          initOverflow,
          initNoRetry,
          exactEndZero,
          lateOverflow,
          lateNoRetry,
          placed1705,
          shrinkAfterDrift,
          shrinkNoRetry,
          afterWinResize,
        ],
        [
          ['placed', '1794px', 2725],
          ['away', null, 2725],
          ['away', null, 2725],
          ['placed', '1794px', 2725],
          ['away', null, 2725, 0],
          ['away', 2725, 0],
          ['placed', '1794px', 2725],
          ['away', null, 2725, 0],
          ['away', 2725, 0],
          ['placed', '1705px'],
          ['away', null, 2631, 0],
          ['away', 2631, 0],
          ['away', null, 2810],
        ]
      )

      // Observer-only resize (no window event): after 2 s at exact end with zero drift, only root.clientHeight
      // becomes 1031 and content becomes 2810 -> bar re-places to bottom 925 and extent 2810
      const sl2o = mkPage({ ih: 931, ch: 931, sh: 2725, itemsH: 2725, vh: 462 })
      sl2o.scroll(438, 1794, 1794)
      sl2o.advance(400)
      sl2o.advance(2000)
      sl2o.root.clientHeight = 1031
      sl2o.shrink(2810, 2810)
      sl2o.advance(400)
      const afterObsResize = [
        sl2o.state(),
        sl2o.prop(),
        sl2o.bar.getBoundingClientRect().bottom,
        sl2o.root.scrollHeight,
      ]
      sl2o.ctrl.dispose()
      check(
        'page lift L2 observer resize: root clientHeight change without window event re-places bar to bottom 925 and natural extent 2810',
        afterObsResize,
        ['placed', '1694px', 925, 2810]
      )

      // Zero-offset displaced overlay: retains observed displacement in lift.blind so a press in the loader
      // and subsequent scroll stay away instead of alternating back to displaced fixed bottom 487
      const sl0 = mkPage({ p: 0, pt: 500, sy: 500, vh: 931 })
      const loaderTarget = new FakeNode('div')
      sl0.set({ fixedShift: 438, loaderOn: true })
      sl0.tick()
      const atTick = [sl0.state(), sl0.bar.getBoundingClientRect().bottom]
      sl0.pDoc.fire('pointerdown', {
        target: loaderTarget,
        clientX: 200,
        clientY: 400,
        pointerType: 'touch',
        isPrimary: true,
      })
      const afterLoaderPress = [sl0.state(), sl0.bar.getBoundingClientRect().bottom]
      sl0.scroll(0, 500, 500)
      const afterLoaderScroll = [sl0.state(), sl0.bar.getBoundingClientRect().bottom]
      sl0.set({ loaderOn: false })
      sl0.tick()
      sl0.advance(400)
      const afterLoaderClose = [sl0.state(), sl0.prop(), sl0.bar.getBoundingClientRect().bottom]
      sl0.ctrl.dispose()
      check(
        'page lift zero-offset overlay: displaced frame at p=0 stays away across loader press and scroll until close',
        [atTick, afterLoaderPress, afterLoaderScroll, afterLoaderClose],
        [['away', 0], ['away', 0], ['away', 0], ['placed', '500px', 925]]
      )
    }

    // 11. L3: split-window return via put(false) reconsiders lift after existing press delay
    {
      const sl3 = mkPage({ p: 438, pt: 800, sy: 800, ih: 931, ch: 931, vh: 493 })
      const tapTarget = new FakeNode('div')
      sl3.advance(400)
      const beforeSwitch = [sl3.state(), sl3.bar.getBoundingClientRect().bottom]
      sl3.pWin._focused = false
      sl3.tick()
      sl3.advance(400)
      const whileOtherWindow = [sl3.ctrl.away, sl3.state(), sl3.timers.size]
      sl3.pDoc.fire('pointerdown', {
        target: tapTarget,
        clientX: 200,
        clientY: 200,
        pointerType: 'touch',
        isPrimary: true,
      })
      sl3.pWin._focused = true
      sl3.tick()
      const duringReturnPress = [sl3.ctrl.away, sl3.bar.getBoundingClientRect().bottom]
      sl3.pDoc.fire('pointerup', {
        target: tapTarget,
        clientX: 200,
        clientY: 200,
        pointerType: 'touch',
        isPrimary: true,
      })
      sl3.tick()
      const afterPutFalse = [sl3.ctrl.away, sl3.state()]
      sl3.advance(400)
      const afterReturnSettle = [sl3.state(), sl3.prop(), sl3.bar.getBoundingClientRect().bottom]
      sl3.ctrl.dispose()

      check(
        'page lift L3: split-window return via put(false) reconsiders lift after existing press delay',
        [beforeSwitch, whileOtherWindow, duringReturnPress, afterPutFalse, afterReturnSettle],
        [['placed', 925], [true, '', 0], [true, 0], [false, 'away'], ['placed', '800px', 925]]
      )
    }

    // 12. L4: release restarts placement when no timer is left (preserving touch settle), and
    //     mid-press input overlay blocks activation (with or without ticker)
    {
      const sl4 = mkPage({ vh: 462 })
      const pageEl = new FakeNode('div')
      sl4.scroll(469, 600, 600)
      sl4.pDoc.fire('pointerdown', {
        target: pageEl,
        clientX: 200,
        clientY: 910,
        pointerType: 'mouse',
        isPrimary: true,
      })
      sl4.advance(300)
      const heldNoTimer = [sl4.state(), sl4.timers.size]
      sl4.pDoc.fire('pointerup', {
        target: pageEl,
        clientX: 200,
        clientY: 910,
        pointerType: 'mouse',
        isPrimary: true,
      })
      sl4.advance(50)
      sl4.advance(400)
      const afterMouseRelease = [sl4.state(), sl4.prop()]

      // Touch settle at positive offset is not shifted by lift.back
      sl4.scroll(469, 700, 700)
      sl4.pDoc.fire('pointerdown', {
        target: pageEl,
        clientX: 200,
        clientY: 910,
        pointerType: 'touch',
        isPrimary: true,
      })
      sl4.pDoc.fire('touchstart', { target: pageEl, touches: [{ clientX: 200, clientY: 910 }] })
      sl4.pDoc.fire('pointerup', {
        target: pageEl,
        clientX: 200,
        clientY: 910,
        pointerType: 'touch',
        isPrimary: true,
      })
      sl4.pDoc.fire('touchend', { target: pageEl, touches: [] })
      sl4.advance(399)
      const touchAt399 = sl4.state()
      sl4.advance(1)
      const touchAt400 = [sl4.state(), sl4.prop()]

      // Loader opening during a held button press blocks activation (closed after tick before release, AND open before tick)
      const btn = sl4.bar.children.find(b => b.dataset.key == 'left')
      btn.getBoundingClientRect = () => ({ left: 150, right: 182, top: 893, bottom: 925, width: 32, height: 32 })
      sl4.pDoc.body.got.length = 0
      sl4.pDoc.fire('pointerdown', { target: btn, clientX: 166, clientY: 909, pointerType: 'touch', isPrimary: true })
      sl4.set({ loaderOn: true })
      sl4.tick()
      const stateAtTick = sl4.state()
      sl4.set({ loaderOn: false })
      sl4.pDoc.fire('pointerup', { target: btn, clientX: 166, clientY: 909, pointerType: 'touch', isPrimary: true })
      btn.fire('click', { detail: 1, pointerType: 'touch' })
      const afterTickOverlay = [stateAtTick, sl4.pDoc.body.got.length]

      sl4.tick()
      sl4.advance(400)
      sl4.pDoc.body.got.length = 0
      sl4.pDoc.fire('pointerdown', { target: btn, clientX: 166, clientY: 909, pointerType: 'touch', isPrimary: true })
      sl4.set({ loaderOn: true })
      sl4.pDoc.fire('pointerup', { target: btn, clientX: 166, clientY: 909, pointerType: 'touch', isPrimary: true })
      btn.fire('click', { detail: 1, pointerType: 'touch' })
      const beforeTickOverlay = sl4.pDoc.body.got.length
      sl4.ctrl.dispose()

      check(
        'page lift L4: mouse release restarts placement when timer consumed, touch settle stays 400 ms, and mid-press input overlay blocks activation',
        [heldNoTimer, afterMouseRelease, touchAt399, touchAt400, afterTickOverlay, beforeTickOverlay],
        [['away', 0], ['placed', '600px'], 'away', ['placed', '700px'], ['away', 0], 0]
      )
    }

    // 13. 64 px cap on first + later measures with no repeated retry on identical outlier
    {
      const s64 = mkPage({ vh: 462 })
      s64.set({ placeDrift: -91 })
      s64.scroll(469, 800, 800)
      s64.advance(400)
      const afterFirstOutlier = [s64.state(), s64.prop()]
      s64.resetWrites()
      s64.advance(3000)
      s64.scroll(469, 800, 800)
      s64.advance(1000)
      const noRetryLoop = [s64.state(), s64.prop(), s64.writes(), s64.timers.size]
      s64.set({ placeDrift: 0 })
      s64.scroll(469, 900, 900)
      s64.advance(400)
      const recovered = [s64.state(), s64.prop()]
      s64.set({ placeDrift: -90 })
      s64.advance(400)
      s64.resetWrites()
      s64.advance(3000)
      const lateNoRetry = [s64.state(), s64.writes(), s64.timers.size]
      s64.ctrl.dispose()

      check(
        'page lift 64px cap: guards initial and later measures and never retries identical outlier',
        [afterFirstOutlier, noRetryLoop, recovered, lateNoRetry],
        [['', null], ['', null, [0, 0], 0], ['placed', '900px'], ['', [0, 0], 0]]
      )
    }

    // 14. Simplifications: 120 fixed scrolls do 120 overlay queries and 0 matchMedia; no 300 ms typing loop;
    //     renewed touch clears both seen samples so both rows require a fresh 400 ms settle after release
    {
      const ss = mkPage({ p: 0, pt: 0, sy: 0, vh: 931 })
      ss.resetCounts()
      for (let i = 1; i <= 120; i++) {
        ss.pWin.scrollY = i
        ss.pView.pageTop = i
        ss.pWin.fire('scroll')
        ss.advance(0)
      }
      const scrollCounts = ss.counts()

      // Renewed touch between 250 ms and 400 ms readings clears lift.seen
      ss.scroll(469, 600, 600)
      ss.advance(250)
      ss.pDoc.fire('touchstart', { touches: [{ clientX: 50, clientY: 200 }] })
      ss.advance(200)
      ss.pDoc.fire('touchend', { touches: [] })
      ss.advance(250)
      const liftAt250 = ss.state()
      ss.advance(149)
      const liftAt399 = ss.state()
      ss.advance(1)
      const liftAt400 = ss.state()

      // Keyboard open: zero 300 ms typing loop; renewed touch clears aside.seen
      ss.pDoc.activeElement = boxed('textarea', 'textarea-item-1')
      ss.pView.height = 460
      ss.pView.offsetTop = 0
      ss.pView.fire('resize')
      ss.pDoc.fire('focusin')
      ss.advance(1200)
      const typingTimers = ss.timers.size

      ss.pView.offsetTop = 40
      ss.pView.fire('scroll')
      ss.advance(250)
      ss.pDoc.fire('touchstart', { touches: [{ clientX: 50, clientY: 200 }] })
      ss.advance(200)
      ss.pDoc.fire('touchend', { touches: [] })
      ss.advance(250)
      const asideAt250 = ss.ctrl.keys.style.visibility
      ss.advance(149)
      const asideAt399 = ss.ctrl.keys.style.visibility
      ss.advance(1)
      const asideAt400 = ss.ctrl.keys.style.visibility
      ss.ctrl.dispose()

      check(
        'page lift simplifications: 120 fixed scrolls use 120 overlay queries and 0 matchMedia, zero 300 ms typing loop, renewed touch clears both seen samples',
        [scrollCounts, [liftAt250, liftAt399, liftAt400], typingTimers, [asideAt250, asideAt399, asideAt400]],
        [[120, 0], ['away', 'away', 'placed'], 0, ['hidden', 'hidden', '']]
      )
    }

    // 15. Mutant pins: 1500 ms late look after quiet 600 ms, 2000 ms boxless post-kb hold across
    //     intermediate checks and expiry, exact 1 px keyboard-row movement threshold
    {
      // 1500 ms late look when frame detaches silently after the 600 ms look
      const sm1 = mkPage({ p: 0, pt: 500, sy: 500, vh: 931 })
      sm1.set({ fixedShift: 0 })
      sm1.advance(700)
      const quietAt700 = sm1.state()
      sm1.set({ fixedShift: 469 })
      sm1.advance(750)
      const before1500 = sm1.state()
      sm1.advance(50)
      const at1500 = sm1.state()
      sm1.advance(200)
      const placedAfter1500 = [sm1.state(), sm1.prop()]
      sm1.ctrl.dispose()

      // 2000 ms post-keyboard hold kept while boxless across intermediate checks and cleared on expiry
      const sm2 = mkPage({ p: 0, pt: 0, sy: 0, vh: 931 })
      sm2.pDoc.activeElement = boxed('textarea', 'textarea-item-1')
      sm2.pView.height = 460
      sm2.pView.fire('resize')
      sm2.pDoc.fire('focusin')
      sm2.set({ boxless: true })
      sm2.pDoc.activeElement = null
      sm2.pView.height = 931
      sm2.pDoc.fire('focusout')
      sm2.pTasks.key_buttons_focus.fn()
      sm2.advance(500)
      const holdAt500 = sm2.state()
      sm2.advance(1499)
      const holdAt1999 = sm2.state()
      sm2.advance(1)
      const holdAt2000 = sm2.state()
      sm2.ctrl.dispose()

      // Exact 1 px threshold on keyboard row lower edge
      const sm3 = mkPage({ vh: 460 })
      sm3.pDoc.activeElement = boxed('textarea', 'textarea-item-1')
      sm3.pView.fire('resize')
      sm3.pDoc.fire('focusin')
      sm3.pView.offsetTop = 0.9
      sm3.pView.fire('scroll')
      sm3.advance(0)
      const at09 = sm3.ctrl.keys.style.visibility ?? ''
      sm3.pView.offsetTop = 1
      sm3.pView.fire('scroll')
      sm3.advance(0)
      const at10 = sm3.ctrl.keys.style.visibility
      sm3.ctrl.dispose()

      check(
        'page lift 1500 ms late look: frame detached silently after quiet 600 ms look still places at 1500 ms',
        [quietAt700, before1500, at1500, placedAfter1500],
        ['', '', 'away', ['placed', '500px']]
      )
      check(
        'page lift 2000 ms post-kb hold: boxless bar stays away through 1999 ms and restores fixed at 2000 ms expiry',
        [holdAt500, holdAt1999, holdAt2000],
        ['away', 'away', '']
      )
      check(
        'page keyboard row 1 px threshold: 0.9 px keeps row visible and exact 1 px hides it',
        [at09, at10],
        ['', 'hidden']
      )
    }

    // 16. Zero layout reads inside both scroll dispatches (window & visualViewport), coalescing,
    //     dispose cancel of pending scroll macrotask, and pre-release flush on dragged button
    {
      // Window scroll (fixed and placed -> away) and coalesced burst
      const sd1 = mkPage({ p: 0, pt: 0, sy: 0, vh: 931 })
      sd1.resetCounts()
      sd1.resetScrollReads()
      const baseTimers1 = sd1.timers.size
      for (let i = 1; i <= 10; i++) {
        sd1.pWin.scrollY = i
        sd1.pView.pageTop = i
        sd1.pWin.fire('scroll')
      }
      const fixedBurst = [sd1.scrollReads(), sd1.counts(), sd1.timers.size - baseTimers1]
      sd1.advance(0)
      const fixedFlushed = [sd1.scrollReads(), sd1.counts()]

      sd1.scroll(469, 600, 600)
      sd1.advance(400)
      sd1.resetScrollReads()
      sd1.pView.offsetTop = 469
      sd1.pView.pageTop = 650
      sd1.pWin.scrollY = 650
      sd1.pWin.fire('scroll')
      const placedDuringScroll = [sd1.scrollReads(), sd1.state()]
      sd1.advance(0)
      const placedAfterFlush = [sd1.scrollReads(), sd1.state()]
      sd1.ctrl.dispose()

      // visualViewport scroll (keyboard row aside_slide + aside_probe) makes zero reads in dispatch
      const sd2 = mkPage({ w: 669, ih: 931, ch: 931, vh: 931 })
      sd2.pDoc.activeElement = boxed('textarea', 'textarea-mindbox')
      sd2.pDoc.fire('focusin')
      sd2.resetScrollReads()
      sd2.pView.height = 460
      sd2.pView.offsetTop = 40
      sd2.pView.fire('scroll')
      const probeDuringScroll = [sd2.scrollReads(), sd2.ctrl.shown]
      sd2.advance(0)
      const probeAfterFlush = [sd2.scrollReads(), sd2.ctrl.shown, sd2.state()]
      sd2.pView.offsetTop = 90
      sd2.pView.fire('scroll')
      sd2.pWin.fire('scroll')
      const slideDuringScroll = [sd2.scrollReads(), sd2.ctrl.keys.style.visibility ?? '', sd2.timers.size]
      sd2.advance(0)
      const slideAfterFlush = [sd2.scrollReads(), sd2.ctrl.keys.style.visibility]
      sd2.ctrl.dispose()

      // Dispose before the 0 ms scroll macrotask runs cancels it cleanly with zero late writes/reads
      const sd3 = mkPage({ p: 469, pt: 600, sy: 600, vh: 462 })
      sd3.advance(400)
      sd3.resetWrites()
      sd3.resetScrollReads()
      const baseTimers3 = sd3.timers.size
      sd3.pView.pageTop = 650
      sd3.pWin.scrollY = 650
      sd3.pWin.fire('scroll')
      const beforeDispose = [sd3.scrollReads(), sd3.timers.size - baseTimers3]
      sd3.ctrl.dispose()
      const timersAtDispose3 = sd3.timers.size
      sd3.resetWrites()
      sd3.advance(500)
      const afterDispose = [timersAtDispose3, sd3.timers.size, sd3.writes(), sd3.scrollReads()]

      // Dragged placed button whose pointerup arrives before the 0 ms scroll timer still drops click
      const sd4 = mkPage({ p: 469, pt: 600, sy: 600, vh: 462 })
      sd4.advance(400)
      const leftBtn = sd4.bar.children.find(b => b.dataset.key == 'left')
      leftBtn.getBoundingClientRect = () => ({ left: 150, right: 182, top: 893, bottom: 925, width: 32, height: 32 })
      sd4.pDoc.body.got.length = 0
      sd4.pDoc.fire('pointerdown', {
        target: leftBtn,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      sd4.resetScrollReads()
      sd4.pView.pageTop = 650
      sd4.pWin.scrollY = 650
      sd4.pWin.fire('scroll')
      const dragReadsInScroll = sd4.scrollReads()
      sd4.pDoc.fire('pointerup', {
        target: leftBtn,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      leftBtn.fire('click', { detail: 1, pointerType: 'touch' })
      const dragState4 = sd4.state()
      sd4.ctrl.dispose()
      const dragNoAdvance = [dragReadsInScroll, dragState4, sd4.pDoc.body.got.length, sd4.timers.size]

      check(
        'page lift scroll deferral: zero layout reads inside window & visualViewport scroll dispatches, coalesced burst, clean dispose cancel, and pre-release flush',
        [
          fixedBurst,
          fixedFlushed,
          placedDuringScroll,
          placedAfterFlush,
          probeDuringScroll,
          probeAfterFlush,
          slideDuringScroll,
          slideAfterFlush,
          beforeDispose,
          afterDispose,
          dragNoAdvance,
        ],
        [
          [0, [0, 0], 1],
          [0, [1, 0]],
          [0, 'placed'],
          [0, 'away'],
          [0, 'main'],
          [0, 'keyboard', 'away'],
          [0, '', 1],
          [0, 'hidden'],
          [0, 1],
          [0, 0, [0, 0], 0],
          [0, 'away', 0, 0],
        ]
      )
    }

    // 17. Ordering regressions under deferred scroll (raw fire calls):
    //     M1 exposed-page press while already away, M2a 400 ms lift_fix erasing movement,
    //     M2b resize / 250 ms resize check / 400 ms recheck / orientationchange jumping keys row,
    //     M3 manual flush cancelling its timeout handle before dispose and before the next burst
    {
      // M1: placed at offset 10 -> scroll away -> raw visual scroll to 0 -> press exposed page
      const m1 = mkPage({ p: 10, pt: 10, sy: 10, vh: 931 })
      m1.advance(400)
      const placed1 = m1.state()
      m1.scroll(10, 60, 60)
      const away1 = m1.state()
      m1.pView.offsetTop = 0
      m1.pView.pageTop = 0
      m1.pWin.scrollY = 0
      m1.pView.fire('scroll')
      const glassBefore = m1.pane.getBoundingClientRect().height
      const under = new FakeNode('div')
      const pd = m1.pDoc.fire('pointerdown', {
        target: under,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      const ts = m1.pDoc.fire('touchstart', {
        target: under,
        touches: [{ clientX: 166, clientY: 909 }],
      })
      const stateAtPress = m1.state()
      m1.advance(0)
      const stateAtFlush = m1.state()
      m1.pDoc.fire('pointerup', {
        target: under,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      m1.pDoc.fire('touchend', { target: under, touches: [] })
      const md = m1.pDoc.fire('mousedown', { target: under, clientX: 166, clientY: 909 })
      const ck = m1.pDoc.fire('click', { target: under, clientX: 166, clientY: 909, detail: 1 })
      const stateAtClick = m1.state()
      m1.advance(50)
      const stateAfter50 = m1.state()

      // Companion: a visible placed toolbar with a pending hiding scroll still flushes on press
      m1.scroll(469, 600, 600)
      m1.advance(400)
      m1.pView.pageTop = 650
      m1.pWin.scrollY = 650
      m1.pWin.fire('scroll')
      const pdVis = m1.pDoc.fire('pointerdown', {
        target: under,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      const visStateAtPress = m1.state()
      m1.pDoc.fire('pointerup', {
        target: under,
        clientX: 166,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      const ckVis = m1.pDoc.fire('click', { target: under, clientX: 166, clientY: 909, detail: 1 })
      m1.ctrl.dispose()

      // Re-pinned for Look 12: stateAfter50 stays 'away' because returning to fixed at p=0 waits
      // for rest rather than firing immediately when lift.back runs at 50 ms.
      check(
        'page lift M1: exposed-page press while away records lift_away before pending zero scroll restores glass, while visible toolbar still flushes to hide',
        [
          [placed1, away1, glassBefore],
          [pd.stopped, ts.stopped, md.prevented, ck.prevented],
          [stateAtPress, stateAtFlush, stateAtClick, stateAfter50],
          [visStateAtPress, pdVis.stopped, ckVis.prevented],
        ],
        [
          ['placed', 'away', 0],
          [0, 0, 0, 0],
          ['away', 'away', 'away', 'away'],
          ['away', 0, 0],
        ]
      )

      // M2a: mouse hold on placed Left button + 28 px window scroll queued just before 400 ms lift_fix
      const m2a = mkPage({ p: 469, pt: 600, sy: 600, vh: 462, coarse: true })
      m2a.advance(250)
      m2a.pWin.setTimeout(() => {
        m2a.pWin.scrollY = 628
        m2a.pView.pageTop = 628
        m2a.pWin.fire('scroll')
      }, 550)
      m2a.advance(150)
      const m2aPlaced = m2a.state()
      const m2aLeft = m2a.bar.children.find(b => b.dataset.key == 'left')
      m2aLeft.getBoundingClientRect = () => ({ left: 150, right: 182, top: 893, bottom: 925, width: 32, height: 32 })
      m2a.pDoc.body.got.length = 0
      m2a.pDoc.fire('pointerdown', {
        target: m2aLeft,
        clientX: 166,
        clientY: 909,
        pointerType: 'mouse',
        isPrimary: true,
      })
      m2a.advance(400)
      const m2aAfterFix = m2a.state()
      m2a.pDoc.fire('pointerup', {
        target: m2aLeft,
        clientX: 166,
        clientY: 909,
        pointerType: 'mouse',
        isPrimary: true,
      })
      m2aLeft.fire('click', { detail: 1, pointerType: 'mouse' })
      const m2aSent = m2a.pDoc.body.got.length
      m2a.ctrl.dispose()

      check(
        'page lift M2a: 400 ms lift_fix drains pending 28 px window scroll before rewriting lift.at so held mouse Left hides and drops click',
        [m2aPlaced, m2aAfterFix, m2aSent],
        ['placed', 'away', 0]
      )

      // M2b (i): MindBox focused, vh 460, raw visual scroll 0 -> 30, then resize before advance(0)
      const r1 = mkPage({ vh: 460 })
      r1.pDoc.activeElement = boxed('textarea', 'textarea-mindbox')
      r1.pView.fire('resize')
      r1.pDoc.fire('focusin')
      const r1Before = [r1.ctrl.keys.style.visibility ?? '', r1.ctrl.keys.style.top]
      r1.pView.offsetTop = 30
      r1.pView.fire('scroll')
      r1.pView.fire('resize')
      const r1OnResize = [r1.ctrl.keys.style.visibility, r1.ctrl.keys.style.opacity]
      r1.advance(0)
      const r1After0 = r1.ctrl.keys.style.visibility
      r1.advance(400)
      const r1Settled = [r1.ctrl.keys.style.visibility, r1.ctrl.keys.style.top]
      r1.ctrl.dispose()

      // M2b (ii): 250 ms resize check (aside_sized) fires while visual scroll 0 -> 30 is pending
      const r2 = mkPage({ vh: 460 })
      r2.pDoc.activeElement = boxed('textarea', 'textarea-mindbox')
      r2.pDoc.fire('focusin')
      r2.pWin.setTimeout(() => {
        r2.pView.offsetTop = 30
        r2.pView.fire('scroll')
      }, 250)
      r2.pView.fire('resize')
      r2.advance(250)
      const r2On250 = [r2.ctrl.keys.style.visibility, r2.ctrl.keys.style.opacity]
      r2.advance(400)
      const r2Settled = [r2.ctrl.keys.style.visibility, r2.ctrl.keys.style.top]
      r2.ctrl.dispose()

      // M2b (iii): 400 ms recheck (aside_check) fires while visual scroll 10 -> 40 is pending
      const r3 = mkPage({ vh: 460 })
      r3.pDoc.activeElement = boxed('textarea', 'textarea-mindbox')
      r3.pView.fire('resize')
      r3.pDoc.fire('focusin')
      r3.pView.offsetTop = 10
      r3.pView.fire('scroll')
      r3.advance(250)
      r3.pWin.setTimeout(() => {
        r3.pView.offsetTop = 40
        r3.pView.fire('scroll')
      }, 550)
      r3.advance(150)
      const r3BeforeRecheck = [r3.ctrl.keys.style.visibility, r3.ctrl.keys.style.top]
      r3.advance(400)
      const r3On400 = [r3.ctrl.keys.style.visibility, r3.ctrl.keys.style.opacity]
      r3.advance(400)
      const r3Settled = [r3.ctrl.keys.style.visibility, r3.ctrl.keys.style.top]
      r3.ctrl.dispose()

      // M2b (iv): orientationchange before advance(0) must not overwrite aside.at while visual pass is pending
      const r4 = mkPage({ vh: 460 })
      r4.pDoc.activeElement = boxed('textarea', 'textarea-mindbox')
      r4.pView.fire('resize')
      r4.pDoc.fire('focusin')
      r4.pView.offsetTop = 30
      r4.pView.fire('scroll')
      r4.pWin.fire('orientationchange')
      r4.advance(0)
      const r4OnOrient = [r4.ctrl.keys.style.visibility, r4.ctrl.keys.style.opacity]
      r4.ctrl.dispose()

      check(
        'page lift M2b: pending visual scroll hides visible keys row before resize, 250 ms resize check, 400 ms recheck, and orientationchange',
        [r1Before, r1OnResize, r1After0, r1Settled, r2On250, r2Settled, r3BeforeRecheck, r3On400, r3Settled, r4OnOrient],
        [
          ['', '428px'],
          ['hidden', '0'],
          'hidden',
          ['', '458px'],
          ['hidden', '0'],
          ['', '458px'],
          ['', '438px'],
          ['hidden', '0'],
          ['', '468px'],
          ['hidden', '0'],
        ]
      )

      // M3: manual flush cancels its timeout handle (immediate timer count on press/release flush,
      //     no double overlay check on subsequent burst, and zero timers right after dispose)
      const m3 = mkPage({ p: 0, pt: 0, sy: 0, vh: 931 })
      const baseTimersM3 = m3.timers.size
      const under3 = new FakeNode('div')
      m3.pWin.scrollY = 1
      m3.pView.pageTop = 1
      m3.pWin.fire('scroll')
      m3.pDoc.fire('pointerdown', {
        target: under3,
        clientX: 50,
        clientY: 50,
        pointerType: 'mouse',
        isPrimary: true,
      })
      const m3TimersAfterPress = m3.timers.size - baseTimersM3
      m3.resetCounts()
      m3.pWin.scrollY = 2
      m3.pView.pageTop = 2
      m3.pWin.fire('scroll')
      m3.advance(0)
      const m3NextWinBurst = m3.counts()

      m3.pWin.scrollY = 3
      m3.pView.pageTop = 3
      m3.pWin.fire('scroll')
      m3.pDoc.fire('pointerup', {
        target: under3,
        clientX: 50,
        clientY: 50,
        pointerType: 'mouse',
        isPrimary: true,
      })
      const m3TimersAfterRelease = m3.timers.size - baseTimersM3
      m3.resetCounts()
      m3.pView.fire('scroll')
      m3.advance(0)
      const m3NextVisBurst = m3.counts()

      m3.pWin.scrollY = 4
      m3.pView.pageTop = 4
      m3.pWin.fire('scroll')
      m3.pDoc.fire('pointerdown', {
        target: under3,
        clientX: 50,
        clientY: 50,
        pointerType: 'mouse',
        isPrimary: true,
      })
      m3.ctrl.dispose()
      const m3TimersAtDispose = m3.timers.size

      check(
        'page lift M3: manual flush cancels its timeout handle so timers clear immediately, next burst runs once, and dispose leaves zero timers',
        [m3TimersAfterPress, m3NextWinBurst, m3TimersAfterRelease, m3NextVisBurst, m3TimersAtDispose],
        [0, [1, 0], 0, [1, 0], 0]
      )
    }

    // 18. Look 12 CSS: sparkle follows placed and away via :not([aria-expanded="true"]) (no :has)
    {
      const css = v1('key_buttons_css(KEY_BUTTONS_LOOK)')
      check(
        'page lift Look 12 css: sparkle follows placed and away via aria-expanded (no body :has)',
        [
          css.includes('html[data-key-buttons-lift="placed"] body > .vault-sparkle { position: absolute; margin-bottom: calc(-1 * var(--key-buttons-lift, 0px)) }'),
          css.includes('html[data-key-buttons-lift="away"] body > .vault-sparkle:not([aria-expanded="true"]) { display: none }'),
          css.includes(':has(.vault-sparkle-menu)'),
        ],
        [true, true, false]
      )
    }

    // 19. Look 12 toolbar drag: 8 px boundary (placed & fixed-in-prone), held button & delayed click,
    //     uncancelled move, drag through zero, release vs cancel, rest timing (450/400 ms), fresh
    //     rest on later scroll, unaffected keys/overlays, cheap eligibility (0 overlay queries),
    //     no wasted timer while touching, and touchmove listener disposal
    {
      // Placed bar: 7.9 px keeps placed and allows Left tap; exact 8 px hides immediately, leaves
      // touchmove uncancelled, drops delayed click, holds no settle timer while touching, and
      // returns placed at 400 ms after release (and restarts settling on a later scroll).
      const d1 = mkPage({ p: 469, pt: 600, sy: 600, vh: 462 })
      d1.advance(400)
      const leftBtn = d1.bar.children.find(b => b.dataset.key == 'left')
      leftBtn.getBoundingClientRect = () => ({ left: 150, right: 182, top: 893, bottom: 925, width: 32, height: 32 })
      d1.pDoc.body.got.length = 0
      d1.pDoc.fire('pointerdown', { target: leftBtn, clientX: 166, clientY: 909, pointerType: 'touch', isPrimary: true })
      d1.pDoc.fire('touchstart', { target: leftBtn, touches: [{ clientX: 166, clientY: 909 }] })
      d1.pDoc.fire('touchmove', { target: leftBtn, touches: [{ clientX: 173.9, clientY: 909 }] })
      const at79 = d1.state()
      d1.pDoc.fire('pointerup', { target: leftBtn, clientX: 173.9, clientY: 909, pointerType: 'touch', isPrimary: true })
      d1.pDoc.fire('touchend', { target: leftBtn, touches: [] })
      leftBtn.fire('click', { detail: 1, pointerType: 'touch' })
      const keysAt79 = d1.pDoc.body.got.length

      d1.pDoc.body.got.length = 0
      d1.pDoc.fire('pointerdown', { target: leftBtn, clientX: 166, clientY: 909, pointerType: 'touch', isPrimary: true })
      d1.pDoc.fire('touchstart', { target: leftBtn, touches: [{ clientX: 166, clientY: 909 }] })
      const mv8 = d1.pDoc.fire('touchmove', { target: leftBtn, touches: [{ clientX: 166, clientY: 901 }] })
      const at8 = d1.state()
      const mvPassive = [mv8.prevented, mv8.stopped]
      const timersWhileDown = d1.timers.size
      d1.advance(1000)
      const stillAwayDown = d1.state()
      d1.pDoc.fire('pointerup', { target: leftBtn, clientX: 166, clientY: 901, pointerType: 'touch', isPrimary: true })
      d1.pDoc.fire('touchend', { target: leftBtn, touches: [] })
      leftBtn.fire('click', { detail: 1, pointerType: 'touch' })
      const keysAt8 = d1.pDoc.body.got.length
      d1.advance(399)
      const before400 = d1.state()
      d1.advance(1)
      const at400 = d1.state()

      // Drag through zero + release vs cancel + fresh rest on later scroll
      d1.pDoc.fire('touchstart', { target: d1.pDoc.body, touches: [{ clientX: 50, clientY: 300 }] })
      d1.pDoc.fire('touchmove', { target: d1.pDoc.body, touches: [{ clientX: 50, clientY: 292 }] })
      d1.scroll(0, 0, 0)
      const midZero = d1.state()
      d1.pDoc.fire('touchend', { target: d1.pDoc.body, touches: [] })
      d1.advance(200)
      d1.scroll(0, 10, 10)
      d1.advance(399)
      const freshBefore = d1.state()
      d1.advance(1)
      const freshAfter = d1.state()

      // Cancel variant: placed -> 8 px drag -> pointercancel + touchcancel -> delayed click dropped,
      // returns placed at 400 ms after touchcancel
      d1.scroll(469, 600, 600)
      d1.advance(400)
      d1.pDoc.body.got.length = 0
      d1.pDoc.fire('pointerdown', { target: leftBtn, clientX: 166, clientY: 909, pointerType: 'touch', isPrimary: true })
      d1.pDoc.fire('touchstart', { target: leftBtn, touches: [{ clientX: 166, clientY: 909 }] })
      d1.pDoc.fire('touchmove', { target: leftBtn, touches: [{ clientX: 166, clientY: 901 }] })
      d1.pDoc.fire('pointercancel', { target: leftBtn, pointerType: 'touch', isPrimary: true })
      d1.pDoc.fire('touchcancel', { target: leftBtn, touches: [] })
      leftBtn.fire('click', { detail: 1, pointerType: 'touch' })
      const cancelKeys = d1.pDoc.body.got.length
      d1.advance(399)
      const cancelBefore = d1.state()
      d1.advance(1)
      const cancelAfter = d1.state()

      // Exposed-page press through zero (B2 rest timing: 450 ms after release, 400 ms after cancel)
      const under = new FakeNode('div')
      d1.scroll(469, 650, 650)
      d1.pDoc.fire('pointerdown', { target: under, clientX: 200, clientY: 910, pointerType: 'touch', isPrimary: true })
      d1.pDoc.fire('touchstart', { target: under, touches: [{ clientX: 200, clientY: 910 }] })
      d1.scroll(0, 0, 0)
      d1.pDoc.fire('pointerup', { target: under, clientX: 200, clientY: 910, pointerType: 'touch', isPrimary: true })
      d1.pDoc.fire('touchend', { target: under, touches: [] })
      d1.advance(449)
      const b2At449 = d1.state()
      d1.advance(1)
      const b2At450 = d1.state()

      d1.scroll(469, 650, 650)
      d1.pDoc.fire('pointerdown', { target: under, clientX: 200, clientY: 910, pointerType: 'touch', isPrimary: true })
      d1.scroll(0, 0, 0)
      d1.pDoc.fire('pointercancel', { target: under, pointerType: 'touch', isPrimary: true })
      d1.advance(399)
      const b2Cancel399 = d1.state()
      d1.advance(1)
      const b2Cancel400 = d1.state()

      // Fixed bar in a prone window: 7.9 px stays fixed, 8 px hides; fresh non-prone window stays fixed
      const freshWin = mkPage({ p: 0, pt: 0, sy: 0, vh: 931 })
      freshWin.pDoc.fire('touchstart', { target: freshWin.pDoc.body, touches: [{ clientX: 50, clientY: 300 }] })
      freshWin.pDoc.fire('touchmove', { target: freshWin.pDoc.body, touches: [{ clientX: 50, clientY: 280 }] })
      const freshFixedDrag = freshWin.state()
      freshWin.pDoc.fire('touchend', { target: freshWin.pDoc.body, touches: [] })
      freshWin.ctrl.dispose()

      // d1 is now fixed at p=0 AND still prone (came from p=469): 7.9 px stays '', 8 px hides
      d1.pDoc.fire('touchstart', { target: d1.pDoc.body, touches: [{ clientX: 50, clientY: 300 }] })
      d1.pDoc.fire('touchmove', { target: d1.pDoc.body, touches: [{ clientX: 50, clientY: 292.1 }] })
      const proneFixed79 = d1.state()
      d1.pDoc.fire('touchmove', { target: d1.pDoc.body, touches: [{ clientX: 50, clientY: 292 }] })
      const proneFixed8 = d1.state()
      d1.pDoc.fire('touchend', { target: d1.pDoc.body, touches: [] })
      d1.advance(400)

      // Cheap eligibility before overlay query on fixed drag: with Talker sheet or non-main shown
      // in a prone fixed window, 100 over-threshold touchmoves make 0 overlay queries and leave bar fixed
      d1.scroll(469, 600, 600)
      d1.advance(400)
      d1.scroll(0, 0, 0)
      d1.advance(400)
      d1.pWin._key_buttons_pill = { name: 'voice', icon: 'M8 2v12', on: true, sheet: true, label: 'Talk', press: () => {} }
      d1.ctrl.pill()
      d1.pDoc.fire('touchstart', { target: d1.pDoc.body, touches: [{ clientX: 50, clientY: 300 }] })
      d1.resetCounts()
      for (let i = 0; i < 100; i++) {
        d1.pDoc.fire('touchmove', { target: d1.pDoc.body, touches: [{ clientX: 50, clientY: 280 - i }] })
      }
      const sheetDragOverlays = d1.counts()[0]
      const sheetDragState = d1.state()
      d1.pDoc.fire('touchend', { target: d1.pDoc.body, touches: [] })
      d1.pWin._key_buttons_pill = null
      d1.ctrl.pill()

      // Also non-main shown (non-coarse / hidden): 100 over-threshold moves = 0 overlay queries
      d1.pPtr.matches = false
      d1.pPtr.fire('change')
      d1.pDoc.fire('touchstart', { target: d1.pDoc.body, touches: [{ clientX: 50, clientY: 300 }] })
      d1.resetCounts()
      for (let i = 0; i < 100; i++) {
        d1.pDoc.fire('touchmove', { target: d1.pDoc.body, touches: [{ clientX: 50, clientY: 280 - i }] })
      }
      const nonMainOverlays = d1.counts()[0]
      d1.pDoc.fire('touchend', { target: d1.pDoc.body, touches: [] })

      // Disposal removes touchmove listener and leaves 0 timers on later move
      d1.ctrl.dispose()
      const moveListenersAfterDispose = (d1.pDoc.listeners.touchmove ?? []).length
      d1.pDoc.fire('touchmove', { target: d1.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
      const timersAfterDispose = d1.timers.size

      check(
        'page lift Look 12 drag: 8 px boundary, delayed click, passive move, no mid-touch timer, drag through zero, release vs cancel, fresh rest, fixed prone vs fresh, cheap eligibility (0 overlay queries), dispose',
        [
          [at79, keysAt79, at8, mvPassive, timersWhileDown, stillAwayDown, keysAt8, before400, at400],
          [midZero, freshBefore, freshAfter],
          [cancelKeys, cancelBefore, cancelAfter],
          [b2At449, b2At450, b2Cancel399, b2Cancel400],
          [freshFixedDrag, proneFixed79, proneFixed8],
          [sheetDragOverlays, sheetDragState, nonMainOverlays],
          [moveListenersAfterDispose, timersAfterDispose],
        ],
        [
          ['placed', 2, 'away', [0, 0], 0, 'away', 0, 'away', 'placed'],
          ['away', 'away', ''],
          [0, 'away', 'placed'],
          ['away', '', 'away', ''],
          ['', '', 'away'],
          [0, '', 0],
          [0, 0],
        ]
      )
    }

    // 20. Multi-touch / departed finger & untrusted touch samples (toolbar and keys row)
    {
      // Toolbar: second touch clears origin until all fingers lift; remaining finger moving 1 px
      // (101 px from departed finger) does not hide placed bar; fresh single finger after lift hides.
      const mt = mkPage({ p: 469, pt: 600, sy: 600, vh: 462 })
      mt.advance(400)
      mt.pDoc.fire('touchstart', { target: mt.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
      mt.pDoc.fire('touchstart', {
        target: mt.pDoc.body,
        touches: [
          { clientX: 50, clientY: 200 },
          { clientX: 150, clientY: 200 },
        ],
      })
      mt.pDoc.fire('touchend', { target: mt.pDoc.body, touches: [{ clientX: 150, clientY: 200 }] })
      mt.pDoc.fire('touchmove', { target: mt.pDoc.body, touches: [{ clientX: 151, clientY: 200 }] })
      const barAfterDeparted1px = mt.state()
      mt.pDoc.fire('touchmove', { target: mt.pDoc.body, touches: [{ clientX: 170, clientY: 200 }] })
      const barAfterDeparted20px = mt.state()
      mt.pDoc.fire('touchend', { target: mt.pDoc.body, touches: [] })
      mt.pDoc.fire('touchstart', { target: mt.pDoc.body, touches: [{ clientX: 170, clientY: 200 }] })
      mt.pDoc.fire('touchmove', { target: mt.pDoc.body, touches: [{ clientX: 170, clientY: 192 }] })
      const barAfterFreshDrag = mt.state()
      mt.pDoc.fire('touchend', { target: mt.pDoc.body, touches: [] })
      mt.advance(400)

      // Untrusted touchmove must not hide placed bar or invalidate a real held button press;
      // untrusted touchend must not arm settle while a real finger is still down.
      const leftBtn = mt.bar.children.find(b => b.dataset.key == 'left')
      leftBtn.getBoundingClientRect = () => ({ left: 150, right: 182, top: 893, bottom: 925, width: 32, height: 32 })
      mt.pDoc.body.got.length = 0
      mt.pDoc.fire('pointerdown', { target: leftBtn, clientX: 166, clientY: 909, pointerType: 'touch', isPrimary: true })
      mt.pDoc.fire('touchstart', { target: leftBtn, touches: [{ clientX: 166, clientY: 909 }] })
      mt.pDoc.fire('touchmove', { target: leftBtn, touches: [{ clientX: 166, clientY: 850 }], isTrusted: false })
      const barAfterFakeMove = mt.state()
      mt.pDoc.fire('pointerup', { target: leftBtn, clientX: 166, clientY: 909, pointerType: 'touch', isPrimary: true })
      mt.pDoc.fire('touchend', { target: leftBtn, touches: [] })
      leftBtn.fire('click', { detail: 1, pointerType: 'touch' })
      const keysAfterFakeMove = mt.pDoc.body.got.length

      // Synthetic touchstart ignored, synthetic touchend while real finger down ignored
      mt.pDoc.fire('touchstart', { target: mt.pDoc.body, touches: [{ clientX: 10, clientY: 10 }], isTrusted: false })
      mt.pDoc.fire('touchmove', { target: mt.pDoc.body, touches: [{ clientX: 10, clientY: 50 }] })
      const barAfterFakeStart = mt.state()
      mt.pDoc.fire('touchstart', { target: mt.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
      mt.pDoc.fire('touchmove', { target: mt.pDoc.body, touches: [{ clientX: 50, clientY: 192 }] })
      mt.pDoc.fire('touchend', { target: mt.pDoc.body, touches: [], isTrusted: false })
      mt.advance(500)
      const stillAwayAfterFakeEnd = mt.state()
      mt.pDoc.fire('touchend', { target: mt.pDoc.body, touches: [] })
      mt.advance(400)
      const backAfterRealEnd = mt.state()
      mt.ctrl.dispose()

      check(
        'page lift multi-touch & untrusted: second touch clears origin until all lift, departed finger never compared, untrusted move/start/end ignored and preserves held press',
        [
          [barAfterDeparted1px, barAfterDeparted20px, barAfterFreshDrag],
          [barAfterFakeMove, keysAfterFakeMove, barAfterFakeStart, stillAwayAfterFakeEnd, backAfterRealEnd],
        ],
        [
          ['placed', 'placed', 'away'],
          ['placed', 2, 'placed', 'away', 'placed'],
        ]
      )
    }

    // 21. Look 13 keys row drag hide, key vs page start, departed finger, held key under another
    //     contact (both finger-first and pen-first orders), untrusted move, cancel, fresh rest,
    //     and focused editable with keyboard down (dismissal, early & late reopening)
    {
      const mkKeys = () => {
        const sk = mkPage({ w: 669, ih: 931, ch: 931, vh: 460 })
        const mb = Object.assign(boxed('textarea', 'textarea-mindbox'), { value: 'a' })
        sk.pDoc.activeElement = mb
        sk.pView.fire('resize')
        sk.pDoc.fire('focusin')
        const slash = sk.ctrl.keys.children.find(b => b.dataset.key == 'slash')
        slash.getBoundingClientRect = () => ({ left: 300, right: 332, top: 428, bottom: 460, width: 32, height: 32 })
        return { sk, mb, slash }
      }

      // Off-row threshold (7.9 px stays, 8 px hides with zero scroll), no mid-touch timer,
      // cancel & release return at 400 ms, fresh rest on visual scroll
      const { sk: k1, mb: mb1, slash: slash1 } = mkKeys()
      k1.advance(1200)
      k1.pDoc.fire('touchstart', { target: k1.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
      k1.pDoc.fire('touchmove', { target: k1.pDoc.body, touches: [{ clientX: 57.9, clientY: 200 }] })
      const kAt79 = k1.ctrl.keys.style.visibility ?? ''
      k1.pDoc.fire('touchmove', { target: k1.pDoc.body, touches: [{ clientX: 58, clientY: 200 }] })
      const kAt8 = [k1.ctrl.keys.style.visibility, k1.ctrl.keys.style.opacity, k1.ctrl.keys.style.transition]
      const kTimersDown = k1.timers.size
      k1.pDoc.fire('touchend', { target: k1.pDoc.body, touches: [] })
      k1.advance(399)
      const kBefore400 = k1.ctrl.keys.style.visibility
      k1.advance(1)
      const kAt400 = [k1.ctrl.keys.style.visibility, k1.ctrl.keys.style.opacity, k1.ctrl.keys.style.transition]

      // Cancel + fresh rest on later visual scroll
      k1.pDoc.fire('touchstart', { target: k1.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
      k1.pDoc.fire('touchmove', { target: k1.pDoc.body, touches: [{ clientX: 50, clientY: 192 }] })
      k1.pDoc.fire('touchcancel', { target: k1.pDoc.body, touches: [] })
      k1.advance(200)
      k1.pView.offsetTop = 20
      k1.pView.fire('scroll')
      k1.advance(0)
      k1.advance(399)
      const kFreshBefore = k1.ctrl.keys.style.visibility
      k1.advance(1)
      const kFreshAfter = k1.ctrl.keys.style.visibility

      // Starting on Slash (or its glyph child): an in-bounds 8 px move (with pointermove) keeps
      // row visible and inserts once on release; leaving the original rectangle and returning
      // keeps the row visible (row-start guard) but cancels the insertion.
      k1.pDoc.fire('pointerdown', { target: slash1.children[0], clientX: 316, clientY: 444, pointerType: 'touch', pointerId: 10, isPrimary: true })
      k1.pDoc.fire('touchstart', { target: slash1.children[0], touches: [{ clientX: 316, clientY: 444, identifier: 10 }] })
      k1.pDoc.fire('pointermove', { target: slash1.children[0], clientX: 324, clientY: 444, pointerType: 'touch', pointerId: 10, isPrimary: true })
      k1.pDoc.fire('touchmove', { target: slash1.children[0], touches: [{ clientX: 324, clientY: 444, identifier: 10 }] })
      const onKeyMoveVis = k1.ctrl.keys.style.visibility
      k1.pDoc.fire('pointerup', { target: slash1.children[0], clientX: 324, clientY: 444, pointerType: 'touch', pointerId: 10, isPrimary: true })
      k1.pDoc.fire('touchend', { target: slash1.children[0], touches: [] })
      slash1.fire('click', { target: slash1.children[0], detail: 1, pointerType: 'touch', pointerId: 10 })
      const onKeyVal = mb1.value

      k1.pDoc.fire('pointerdown', { target: slash1.children[0], clientX: 316, clientY: 444, pointerType: 'touch', pointerId: 11, isPrimary: true })
      k1.pDoc.fire('touchstart', { target: slash1.children[0], touches: [{ clientX: 316, clientY: 444, identifier: 11 }] })
      k1.pDoc.fire('pointermove', { target: slash1.children[0], clientX: 316, clientY: 424, pointerType: 'touch', pointerId: 11, isPrimary: true })
      k1.pDoc.fire('touchmove', { target: slash1.children[0], touches: [{ clientX: 316, clientY: 424, identifier: 11 }] })
      const offRectMoveVis = k1.ctrl.keys.style.visibility
      k1.pDoc.fire('pointermove', { target: slash1.children[0], clientX: 316, clientY: 444, pointerType: 'touch', pointerId: 11, isPrimary: true })
      k1.pDoc.fire('touchmove', { target: slash1.children[0], touches: [{ clientX: 316, clientY: 444, identifier: 11 }] })
      k1.pDoc.fire('pointerup', { target: slash1.children[0], clientX: 316, clientY: 444, pointerType: 'touch', pointerId: 11, isPrimary: true })
      k1.pDoc.fire('touchend', { target: slash1.children[0], touches: [] })
      slash1.fire('click', { target: slash1.children[0], detail: 1, pointerType: 'touch', pointerId: 11 })
      const offRectVal = mb1.value

      // Starting on the keys container itself (no held button -> isolates start-target check):
      // 20 px move keeps row visible because keys.contains(e.target) leaves aside.from null
      k1.pDoc.fire('touchstart', { target: k1.ctrl.keys, touches: [{ clientX: 280, clientY: 444 }] })
      k1.pDoc.fire('touchmove', { target: k1.ctrl.keys, touches: [{ clientX: 280, clientY: 424 }] })
      const onRowContainerVis = k1.ctrl.keys.style.visibility
      k1.pDoc.fire('touchend', { target: k1.ctrl.keys, touches: [] })

      // Untrusted touchmove off-row must not hide keys
      k1.pDoc.fire('touchstart', { target: k1.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
      k1.pDoc.fire('touchmove', { target: k1.pDoc.body, touches: [{ clientX: 50, clientY: 150 }], isTrusted: false })
      const kFakeMoveVis = k1.ctrl.keys.style.visibility
      k1.pDoc.fire('touchend', { target: k1.pDoc.body, touches: [] })

      // Departed finger order 1: start on page, add finger on Slash, lift first, move second 1 px
      k1.pDoc.fire('touchstart', { target: k1.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
      k1.pDoc.fire('touchstart', {
        target: slash1,
        touches: [
          { clientX: 50, clientY: 200 },
          { clientX: 316, clientY: 444 },
        ],
      })
      k1.pDoc.fire('touchend', { target: k1.pDoc.body, touches: [{ clientX: 316, clientY: 444 }] })
      k1.pDoc.fire('touchmove', { target: slash1, touches: [{ clientX: 317, clientY: 444 }] })
      const kDeparted1px = k1.ctrl.keys.style.visibility
      k1.pDoc.fire('touchend', { target: slash1, touches: [] })

      // Held key with another contact order 2a: finger on page -> pen holds Slash -> finger moves 8 px
      // (distinct pointerIds; finger lifts before pen -> pen release inserts once, click absorbed)
      mb1.value = 'b'
      k1.pDoc.fire('pointerdown', { target: k1.pDoc.body, clientX: 50, clientY: 200, pointerType: 'touch', pointerId: 21, isPrimary: true })
      k1.pDoc.fire('touchstart', { target: k1.pDoc.body, touches: [{ clientX: 50, clientY: 200, identifier: 21 }] })
      k1.pDoc.fire('pointerdown', { target: slash1, clientX: 316, clientY: 444, pointerType: 'pen', pointerId: 22, isPrimary: true })
      k1.pDoc.fire('pointermove', { target: k1.pDoc.body, clientX: 50, clientY: 192, pointerType: 'touch', pointerId: 21, isPrimary: true })
      k1.pDoc.fire('touchmove', { target: k1.pDoc.body, touches: [{ clientX: 50, clientY: 192, identifier: 21 }] })
      const kPenOrderAVis = k1.ctrl.keys.style.visibility
      k1.pDoc.fire('pointerup', { target: k1.pDoc.body, clientX: 50, clientY: 192, pointerType: 'touch', pointerId: 21, isPrimary: true })
      k1.pDoc.fire('touchend', { target: k1.pDoc.body, touches: [] })
      // A second finger starting and dragging while pen STILL holds Slash also must not hide keys
      k1.pDoc.fire('pointerdown', { target: k1.pDoc.body, clientX: 60, clientY: 200, pointerType: 'touch', pointerId: 23, isPrimary: true })
      k1.pDoc.fire('touchstart', { target: k1.pDoc.body, touches: [{ clientX: 60, clientY: 200, identifier: 23 }] })
      k1.pDoc.fire('pointermove', { target: k1.pDoc.body, clientX: 60, clientY: 180, pointerType: 'touch', pointerId: 23, isPrimary: true })
      k1.pDoc.fire('touchmove', { target: k1.pDoc.body, touches: [{ clientX: 60, clientY: 180, identifier: 23 }] })
      const kPenOrderAStillVis = k1.ctrl.keys.style.visibility
      k1.pDoc.fire('pointerup', { target: k1.pDoc.body, clientX: 60, clientY: 180, pointerType: 'touch', pointerId: 23, isPrimary: true })
      k1.pDoc.fire('touchend', { target: k1.pDoc.body, touches: [] })
      k1.pDoc.fire('pointerup', { target: slash1, clientX: 316, clientY: 444, pointerType: 'pen', pointerId: 22, isPrimary: true })
      slash1.fire('click', { target: slash1, detail: 1, pointerType: 'pen', pointerId: 22 })
      const kPenOrderAVal = mb1.value

      // Held key with another contact order 2b: pen holds Slash FIRST -> finger starts on page
      // (distinct pointerIds: pen 31, touch 32) -> finger moves 8 px -> keys stay visible & pen inserts once
      mb1.value = 'c'
      k1.pDoc.fire('pointerdown', { target: slash1, clientX: 316, clientY: 444, pointerType: 'pen', pointerId: 31, isPrimary: true })
      k1.pDoc.fire('pointerdown', { target: k1.pDoc.body, clientX: 50, clientY: 200, pointerType: 'touch', pointerId: 32, isPrimary: true })
      k1.pDoc.fire('touchstart', { target: k1.pDoc.body, touches: [{ clientX: 50, clientY: 200, identifier: 32 }] })
      k1.pDoc.fire('pointermove', { target: k1.pDoc.body, clientX: 50, clientY: 180, pointerType: 'touch', pointerId: 32, isPrimary: true })
      k1.pDoc.fire('touchmove', { target: k1.pDoc.body, touches: [{ clientX: 50, clientY: 180, identifier: 32 }] })
      const kPenOrderBVis = k1.ctrl.keys.style.visibility
      k1.pDoc.fire('pointerup', { target: k1.pDoc.body, clientX: 50, clientY: 180, pointerType: 'touch', pointerId: 32, isPrimary: true })
      k1.pDoc.fire('touchend', { target: k1.pDoc.body, touches: [] })
      k1.pDoc.fire('pointerup', { target: slash1, clientX: 316, clientY: 444, pointerType: 'pen', pointerId: 31, isPrimary: true })
      slash1.fire('click', { target: slash1, detail: 1, pointerType: 'pen', pointerId: 31 })
      const kPenOrderBVal = mb1.value
      k1.ctrl.dispose()

      // Focused editable with keyboard down: dismissal settles placed at bottom 925 (MindBox &
      // item editor), early reopening at 275 ms restores keys, late reopening after placed hides
      // bar and restores keys; Slash inserts once in each.
      const fd = mkPage({ w: 669, ih: 931, ch: 931, vh: 460 })
      const mbFd = Object.assign(boxed('textarea', 'textarea-mindbox'), { value: 'm' })
      fd.pDoc.activeElement = mbFd
      fd.pView.fire('resize')
      fd.pDoc.fire('focusin')
      // Dismiss keyboard while retaining focus, with displaced frame (vh=863, p=68)
      fd.pView.height = 863
      fd.pView.offsetTop = 68
      fd.pView.pageTop = 68
      fd.pWin.scrollY = 68
      fd.pView.fire('resize')
      const dismissShown = fd.ctrl.shown
      fd.advance(399)
      const dismiss399 = fd.state()
      fd.advance(1)
      const dismiss400 = [fd.state(), Math.round(fd.bar.getBoundingClientRect().bottom)]

      // Late reopening after settled placed: main bar goes away, keys show, Slash inserts once
      fd.pView.height = 460
      fd.pView.offsetTop = 0
      fd.pView.pageTop = 0
      fd.pWin.scrollY = 0
      fd.pView.fire('resize')
      const lateReopen = [fd.state(), fd.ctrl.shown, fd.ctrl.keys.hidden]
      const fdSlash = fd.ctrl.keys.children.find(b => b.dataset.key == 'slash')
      fdSlash.getBoundingClientRect = () => ({ left: 300, right: 332, top: 428, bottom: 460, width: 32, height: 32 })
      fd.pDoc.fire('pointerdown', { target: fdSlash, clientX: 316, clientY: 444, pointerType: 'touch', pointerId: 41, isPrimary: true })
      fd.pDoc.fire('touchstart', { target: fdSlash, touches: [{ clientX: 316, clientY: 444, identifier: 41 }] })
      fd.pDoc.fire('pointerup', { target: fdSlash, clientX: 316, clientY: 444, pointerType: 'touch', pointerId: 41, isPrimary: true })
      fd.pDoc.fire('touchend', { target: fdSlash, touches: [] })
      fdSlash.fire('click', { target: fdSlash, detail: 1, pointerType: 'touch', pointerId: 41 })
      const lateSlashVal = mbFd.value

      // Early reopening at 275 ms during dismissal settle on item editor
      const itemEd = Object.assign(boxed('textarea', 'textarea-item-1'), { value: 'e' })
      fd.pDoc.activeElement = itemEd
      fd.pView.height = 863
      fd.pView.offsetTop = 68
      fd.pView.pageTop = 68
      fd.pWin.scrollY = 68
      fd.pView.fire('resize')
      fd.advance(275)
      const earlyBeforeReopen = fd.state()
      fd.pView.height = 460
      fd.pView.offsetTop = 0
      fd.pView.pageTop = 0
      fd.pWin.scrollY = 0
      fd.pView.fire('resize')
      const earlyReopen = [fd.state(), fd.ctrl.shown, fd.ctrl.keys.hidden]
      fd.pDoc.fire('pointerdown', { target: fdSlash, clientX: 316, clientY: 444, pointerType: 'touch', pointerId: 42, isPrimary: true })
      fd.pDoc.fire('touchstart', { target: fdSlash, touches: [{ clientX: 316, clientY: 444, identifier: 42 }] })
      fd.pDoc.fire('pointerup', { target: fdSlash, clientX: 316, clientY: 444, pointerType: 'touch', pointerId: 42, isPrimary: true })
      fd.pDoc.fire('touchend', { target: fdSlash, touches: [] })
      fdSlash.fire('click', { target: fdSlash, detail: 1, pointerType: 'touch', pointerId: 42 })
      const earlySlashVal = itemEd.value
      fd.ctrl.dispose()

      check(
        'page lift Look 13: keys row 8 px drag hide, key vs page start, departed finger, held key under pen (both orders), untrusted move, cancel, fresh rest, and focused dismissal/early/late reopen',
        [
          [kAt79, kAt8, kTimersDown, kBefore400, kAt400],
          [kFreshBefore, kFreshAfter, onKeyMoveVis, onKeyVal, offRectMoveVis, offRectVal, onRowContainerVis, kFakeMoveVis, kDeparted1px],
          [kPenOrderAVis, kPenOrderAStillVis, kPenOrderAVal, kPenOrderBVis, kPenOrderBVal],
          [dismissShown, dismiss399, dismiss400, lateReopen, lateSlashVal, earlyBeforeReopen, earlyReopen, earlySlashVal],
        ],
        [
          ['', ['hidden', '0', 'none'], 0, 'hidden', ['', '', 'opacity 150ms ease-out']],
          ['hidden', '', '', 'a/', '', 'a/', '', '', ''],
          ['', '', 'b/', '', 'c/'],
          ['main', 'away', ['placed', 925], ['away', 'keyboard', false], 'm/', 'away', ['away', 'keyboard', false], 'e/'],
        ]
      )
    }

    // 22. Look 14: per-window prone boolean, cleared on resize from BOTH placed and already-fixed
    //     paths, preserved while resting in the same prone window without resize, preserved when
    //     a displaced frame or transient p>0.5 occurs, and cleared after a clean fixed drag
    {
      const drag20 = s => {
        s.pDoc.fire('touchstart', { target: s.pDoc.body, touches: [{ clientX: 50, clientY: 300 }] })
        s.pDoc.fire('touchmove', { target: s.pDoc.body, touches: [{ clientX: 50, clientY: 280 }] })
        const st = s.state()
        s.pDoc.fire('touchend', { target: s.pDoc.body, touches: [] })
        return st
      }

      // Path A: directly from placed -> resize to aligned window -> settles fixed -> first drag stays fixed
      const pA = mkPage({ p: 469, pt: 600, sy: 600, vh: 462 })
      pA.advance(400)
      const aPlaced = pA.state()
      pA.pWin.innerWidth = 931
      pA.root.clientWidth = 931
      pA.pView.width = 931
      pA.pView.height = 669
      pA.pWin.innerHeight = 669
      pA.root.clientHeight = 669
      pA.pView.offsetTop = 0
      pA.pView.pageTop = 0
      pA.pWin.scrollY = 0
      pA.pWin.fire('resize')
      pA.pView.fire('resize')
      pA.advance(400)
      const aFixed = pA.state()
      const aFirstDrag = drag20(pA)
      pA.ctrl.dispose()

      // Path B: placed -> scroll through zero -> settle fixed -> STILL in portrait wait 2.2 s ->
      // drag STILL hides (late checks without resize do NOT clear prone); then settle fixed again,
      // resize to aligned window, wait 2.2 s -> first drag STAYS fixed!
      const pB = mkPage({ p: 469, pt: 600, sy: 600, vh: 462 })
      pB.advance(400)
      pB.scroll(0, 0, 0)
      pB.advance(400)
      const bSettledFixed = pB.state()
      pB.advance(2200)
      const bPortraitDragAfter2200 = drag20(pB)
      // Clean fixed drag (no p>0.5, aligned at rest) clears prone on settle: next drag stays fixed
      pB.advance(400)
      const bAfterCleanDrag = drag20(pB)

      // Now make prone again, return through zero, settle fixed, THEN resize to aligned window and wait 2.2 s
      pB.scroll(469, 600, 600)
      pB.advance(400)
      pB.scroll(0, 0, 0)
      pB.advance(400)
      pB.pWin.innerWidth = 931
      pB.root.clientWidth = 931
      pB.pView.width = 931
      pB.pView.height = 669
      pB.pWin.innerHeight = 669
      pB.root.clientHeight = 669
      pB.pWin.fire('resize')
      pB.pView.fire('resize')
      pB.advance(2200)
      const bResizedFirstDrag = drag20(pB)

      // Negative check on Path B: resize to a STILL-displaced p=0 window (fixedShift=68) ->
      // late check catches silent displacement, places bar, and keeps prone
      pB.scroll(469, 600, 600)
      pB.advance(400)
      pB.scroll(0, 0, 0)
      pB.advance(400)
      pB.set({ fixedShift: 68 })
      pB.pWin.innerWidth = 669
      pB.root.clientWidth = 669
      pB.pView.width = 669
      pB.pView.height = 931
      pB.pWin.innerHeight = 931
      pB.root.clientHeight = 931
      pB.pWin.fire('resize')
      pB.pView.fire('resize')
      pB.advance(1000)
      const bStillDisplaced = pB.state()
      pB.ctrl.dispose()

      // Transient p > 0.5 blip during settle after resize keeps prone true
      const pC = mkPage({ p: 469, pt: 600, sy: 600, vh: 462 })
      pC.advance(400)
      pC.pView.offsetTop = 0
      pC.pView.pageTop = 0
      pC.pWin.scrollY = 0
      pC.pWin.fire('resize')
      pC.advance(100)
      pC.scroll(68, 68, 68)
      pC.advance(20)
      pC.scroll(0, 0, 0)
      pC.advance(400)
      const cFixed = pC.state()
      const cDragAfterBlip = drag20(pC)
      pC.ctrl.dispose()

      check(
        'page lift Look 14: prone boolean cleared on resize from placed and already-fixed paths, kept across portrait pause & transient blip & blind displacement, cleared after clean fixed drag',
        [
          [aPlaced, aFixed, aFirstDrag],
          [bSettledFixed, bPortraitDragAfter2200, bAfterCleanDrag, bResizedFirstDrag, bStillDisplaced],
          [cFixed, cDragAfterBlip],
        ],
        [
          ['placed', '', ''],
          ['', 'away', '', '', 'placed'],
          ['', 'away'],
        ]
      )
    }
  }
  // ---- keyboard row release activation, contiguous hits & bar surface (one Node event driver) ----
  {
    // Fixed 402 px spaced-row rectangles (geometry and CSS padding stay in the browser suite)
    const fixedBoxes = {
      slash: { left: 72, right: 107, top: 506, bottom: 538, width: 35, height: 32, cx: 88, cy: 522 },
      underscore: { left: 107, right: 145, top: 506, bottom: 538, width: 38, height: 32, cx: 126, cy: 522 },
      hash: { left: 145, right: 183, top: 506, bottom: 538, width: 38, height: 32, cx: 164, cy: 522 },
      backtick: { left: 183, right: 221, top: 506, bottom: 538, width: 38, height: 32, cx: 202, cy: 522 },
      percent: { left: 221, right: 265, top: 506, bottom: 538, width: 44, height: 32, cx: 240, cy: 522 },
      outdent: { left: 265, right: 309, top: 506, bottom: 538, width: 44, height: 32, cx: 290, cy: 522 },
      indent: { left: 309, right: 347, top: 506, bottom: 538, width: 38, height: 32, cx: 328, cy: 522 },
      done: { left: 347, right: 382, top: 506, bottom: 538, width: 35, height: 32, cx: 366, cy: 522 },
    }
    const barBox = { left: 72, right: 382, top: 506, bottom: 538, width: 310, height: 32 }
    // Fixed 402 px spaced MindBox 9-button rectangles: Clear gets its own rect 309..347 with the
    // 12 px bar-swallowed margin gap at 297..309 between indent and clear
    const mindboxBoxes = {
      slash: { left: 22, right: 57, top: 506, bottom: 538, width: 35, height: 32, cx: 38, cy: 522 },
      underscore: { left: 57, right: 95, top: 506, bottom: 538, width: 38, height: 32, cx: 76, cy: 522 },
      hash: { left: 95, right: 133, top: 506, bottom: 538, width: 38, height: 32, cx: 114, cy: 522 },
      backtick: { left: 133, right: 171, top: 506, bottom: 538, width: 38, height: 32, cx: 152, cy: 522 },
      percent: { left: 171, right: 215, top: 506, bottom: 538, width: 44, height: 32, cx: 190, cy: 522 },
      outdent: { left: 215, right: 259, top: 506, bottom: 538, width: 44, height: 32, cx: 240, cy: 522 },
      indent: { left: 259, right: 297, top: 506, bottom: 538, width: 38, height: 32, cx: 278, cy: 522 },
      clear: { left: 309, right: 347, top: 506, bottom: 538, width: 38, height: 32, cx: 328, cy: 522 },
      done: { left: 347, right: 382, top: 506, bottom: 538, width: 35, height: 32, cx: 366, cy: 522 },
    }
    const mindboxBarBox = { left: 22, right: 382, top: 506, bottom: 538, width: 360, height: 32 }

    const mkFastEnv = (opts = {}) => {
      let now = 10000
      let rectReads = 0
      let clearCalls = 0
      let itemsScans = 0
      let intervalCount = 0
      let tickFn = null
      let modalOn = false
      let overlayOn = false
      let hitOverride = null
      const baseBoxes = opts.hasClear ? mindboxBoxes : fixedBoxes
      const activeBarBox = opts.hasClear ? mindboxBarBox : barBox
      const boxes = Object.fromEntries(Object.entries(baseBoxes).map(([k, r]) => [k, { ...r }]))
      const warns = []
      const timers = new Map()
      let nextTid = 1
      const overlayEl = new FakeNode('div')
      const htmlEl = Object.assign(new FakeNode('html'), {
        clientWidth: 402,
        clientHeight: 874,
        getAttribute: k => (k == 'data-scroller' && opts.pageMode ? 'page' : null),
      })
      const doc = Object.assign(new FakeNode('document'), {
        head: new FakeNode('head'),
        body: new FakeNode('body'),
        documentElement: htmlEl,
        activeElement: null,
        visibilityState: 'visible',
        createElement: tag => new FakeNode(tag),
        createElementNS: (_ns, tag) => new FakeNode(tag),
        querySelector: () => null,
        hasFocus: () => true,
      })
      const view = Object.assign(new FakeNode('viewport'), {
        width: 402,
        height: 538,
        scale: 1,
        offsetLeft: 0,
        offsetTop: 0,
      })
      const coarse = Object.assign(new FakeNode('media'), { matches: true })
      const w = Object.assign(new FakeNode('window'), {
        innerWidth: 402,
        innerHeight: 874,
        visualViewport: view,
        location: { origin: 'https://olcan.com', reload: () => {} },
        matchMedia: q => (q == '(pointer: coarse)' ? coarse : { matches: false }),
        _focused: true,
        _items: () => { itemsScans++; return [] },
        _modal_visible: () => modalOn,
      })
      const boxEd = Object.assign(new FakeNode('textarea'), {
        id: 'textarea-mindbox',
        value: '',
        selectionStart: 0,
        selectionEnd: 0,
        parent: Object.assign(new FakeNode('div'), { className: 'editor' }),
      })
      const itemEd = Object.assign(new FakeNode('textarea'), {
        id: 'textarea-item-1',
        value: '',
        selectionStart: 0,
        selectionEnd: 0,
        parent: Object.assign(new FakeNode('div'), { className: 'editor' }),
      })
      doc.getElementById = id => (id == 'textarea-mindbox' ? boxEd : id == 'textarea-item-1' ? itemEd : null)
      doc.activeElement = boxEd
      if (opts.hasClear) {
        w._mindbox_clear = () => {
          clearCalls++
          if (!boxEd.value) return false
          boxEd.value = ''
          boxEd.selectionStart = boxEd.selectionEnd = 0
          return true
        }
      }
      doc.execCommand = (cmd, _ui, val) => {
        if (cmd != 'insertText') return false
        const el = doc.activeElement
        if (!el || typeof el.value != 'string') return false
        const s = el.selectionStart
        const e = el.selectionEnd
        el.value = el.value.slice(0, s) + val + el.value.slice(e)
        el.selectionStart = el.selectionEnd = s + val.length
        return true
      }
      const envItems = { '#key_buttons': { id: 'keys-id' }, 'item-1': { id: 'item-1', editing: true, saving: false, text: 'stored original' } }
      const sb = {
        window: w,
        document: doc,
        KeyboardEvent: FakeKey,
        MouseEvent: FakeKey,
        _this: { id: 'keys-id', deephash: 1, dispatch_task: () => ({}) },
        _item: k => envItems[k] ?? null,
        _items: () => { itemsScans++; return [] },
        _labels: () => [],
        console: {
          warn: m => warns.push(String(m)),
          error: m => warns.push('ERR:' + String(m)),
          log: () => {},
        },
        performance: { now: () => now },
        Date: Object.assign(function (...a) { return new Date(...a) }, { now: () => now }),
        setTimeout: (fn, ms = 0) => {
          const id = nextTid++
          timers.set(id, { fn, at: now + ms })
          return { id, unref() {} }
        },
        clearTimeout: handle => {
          if (handle?.id != null) timers.delete(handle.id)
          else timers.delete(handle)
        },
        setInterval: fn => {
          intervalCount++
          tickFn = fn
          return { unref() {} }
        },
        clearInterval: () => { tickFn = null },
      }
      w.setTimeout = sb.setTimeout
      w.clearTimeout = sb.clearTimeout
      vm.runInNewContext(code + '\nkey_buttons_reconcile()\n', sb)
      const ctrl = w._key_buttons
      const kbCss = vm.runInNewContext('key_buttons_css(KEY_BUTTONS_LOOK)', sb)
      for (const b of ctrl.keys.children) {
        const box = boxes[b.dataset.key]
        if (!box) continue
        b.getBoundingClientRect = () => {
          rectReads++
          return box
        }
      }
      ctrl.keys.getBoundingClientRect = () => activeBarBox
      doc.elementFromPoint = (x, y) => {
        if (hitOverride) {
          const hit = hitOverride(x, y)
          if (hit !== undefined) return hit
        }
        if (overlayOn) return overlayEl
        if (!ctrl.keys.hidden && ctrl.keys.style.visibility != 'hidden') {
          for (const b of ctrl.keys.children) {
            if (b.hidden) continue
            const r = boxes[b.dataset.key]
            if (r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return b
          }
          if (x >= activeBarBox.left && x <= activeBarBox.right && y >= activeBarBox.top && y <= activeBarBox.bottom) {
            return ctrl.keys
          }
        }
        return doc.body
      }
      const dispatch = (type, target, extra = {}) => {
        const ev = {
          type,
          target,
          isTrusted: true,
          cancelable: true,
          timeStamp: now,
          prevented: 0,
          stopped: 0,
          preventDefault() { this.prevented++ },
          stopPropagation() { this.stopped++ },
          ...extra,
        }
        for (const fn of [...(doc.listeners[type] ?? [])]) fn(ev)
        if (!ev.stopped && target) {
          const ancestors = []
          for (let p = target.parent; p && p !== doc; p = p.parent) ancestors.unshift(p)
          for (const anc of ancestors) {
            if (ev.stopped) break
            for (const [fn, opt] of [...(anc.listenerOpts[type] ?? [])]) {
              if (opt === true || opt?.capture === true) fn(ev)
            }
          }
        }
        if (!ev.stopped && target) {
          for (const fn of [...(target.listeners[type] ?? [])]) fn(ev)
        }
        return ev
      }
      const flushTimers = () => {
        for (const [id, t] of [...timers]) {
          timers.delete(id)
          t.fn()
        }
      }
      const btn = name => ctrl.keys.children.find(b => b.dataset.key == name)
      return {
        ctrl,
        w,
        doc,
        view,
        boxEd,
        itemEd,
        boxes,
        warns,
        kbCss,
        dispatch,
        flushTimers,
        btn,
        setNow: t => { now = t },
        setModal: on => { modalOn = on },
        setOverlay: on => { overlayOn = on },
        setHitOverride: fn => { hitOverride = fn },
        shiftRow: dx => {
          for (const r of Object.values(boxes)) {
            r.left += dx
            r.right += dx
            r.cx += dx
          }
        },
        item: envItems['item-1'],
        tick: () => tickFn?.(),
        intervals: () => intervalCount,
        resetScans: () => { itemsScans = 0 },
        itemsScans: () => itemsScans,
        resetReads: () => { rectReads = 0 },
        reads: () => rectReads,
        clearCalls: () => clearCalls,
      }
    }

    // One unified Node event driver for pointer, legacy touch, mouse, click and inline assertions
    const drive = (env, steps, baseTime = 10000) => {
      const sorted = steps.map((s, idx) => ({ ...s, idx })).sort((a, b) => (a.t ?? 0) - (b.t ?? 0) || (a.ord ?? 0) - (b.ord ?? 0) || a.idx - b.idx)
      const activeTouches = new Map()
      for (const s of sorted) {
        if (s.t != null) env.setNow(baseTime + s.t)
        if (s.fn) {
          s.fn(env)
          continue
        }
        const target = typeof s.target == 'string' ? env.btn(s.target) : (s.target ?? env.doc.body)
        const box = typeof s.key == 'string' ? env.boxes[s.key] : (typeof s.target == 'string' ? env.boxes[s.target] : null)
        const x = s.x ?? box?.cx ?? 0
        const y = s.y ?? box?.cy ?? 0
        const common = {
          ...(s.ts !== undefined ? { timeStamp: s.ts } : {}),
          ...(s.cancelable !== undefined ? { cancelable: s.cancelable } : {}),
        }
        let ev
        if (s.type == 'touchstart' || s.type == 'touchmove' || s.type == 'touchend' || s.type == 'touchcancel') {
          const item = { clientX: x, clientY: y, target }
          if (s.identifier !== null) item.identifier = s.identifier ?? 1
          const key = s.identifier ?? 1
          if (s.type == 'touchstart' || s.type == 'touchmove') activeTouches.set(key, item)
          else activeTouches.delete(key)
          ev = env.dispatch(s.type, target, {
            ...common,
            touches: [...activeTouches.values()],
            changedTouches: s.changedTouches ?? [item],
          })
        } else if (s.type.startsWith('pointer')) {
          ev = env.dispatch(s.type, target, {
            ...common,
            clientX: x,
            clientY: y,
            pointerType: s.pointerType ?? 'touch',
            isPrimary: s.isPrimary ?? true,
            pointerId: s.pointerId ?? 1,
            button: s.button ?? 0,
          })
        } else if (s.type == 'mousedown' || s.type == 'mousemove' || s.type == 'mouseup') {
          ev = env.dispatch(s.type, target, { ...common, clientX: x, clientY: y, detail: 1, button: s.button ?? 0 })
        } else if (s.type == 'click') {
          const extra = { ...common, clientX: x, clientY: y, detail: s.detail ?? 1, ...(s.extra ?? {}) }
          if (s.mode == 'webkit') {
            extra.pointerType = 'mouse'
            extra.pointerId = 1
          } else if (s.mode == 'touch') {
            extra.pointerType = 'touch'
            extra.pointerId = s.pointerId ?? 1
          } else if (s.mode == 'keyboard') {
            extra.detail = 0
            extra.pointerType = ''
          } else if (s.mode == 'assistive') {
            extra.detail = 1
            extra.pointerType = ''
            extra.pointerId = -1
          } else if (s.mode == 'code') {
            extra.isTrusted = false
            extra.detail = 1
            extra.pointerType = 'touch'
          }
          ev = env.dispatch('click', target, extra)
        } else {
          ev = env.dispatch(s.type, target, { ...common, clientX: x, clientY: y, ...(s.extra ?? {}) })
        }
        if (s.out) s.out(ev)
      }
    }

    // 1. One action per valid release, in release order (zero before release, one without click,
    //    unchanged after late physical clicks), plus keyboard, assistive and code clicks
    {
      // Two thumbs + reverse releases on different keys + late physical clicks (same & other key)
      const twoThumbsDiff = (() => {
        const e = mkFastEnv()
        const snap = []
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'slash', pointerId: 1, isPrimary: true },
          { t: 10, type: 'touchstart', target: 'slash', identifier: 0 },
          { t: 20, type: 'pointerdown', target: 'hash', pointerId: 2, isPrimary: false },
          { t: 25, type: 'touchstart', target: 'hash', identifier: 1 },
          { t: 30, fn: () => snap.push(e.boxEd.value) },
          { t: 40, type: 'pointerup', target: 'hash', pointerId: 2, isPrimary: false },
          { t: 45, type: 'touchend', target: 'hash', identifier: 1 },
          { t: 50, fn: () => snap.push(e.boxEd.value) },
          { t: 60, type: 'pointerup', target: 'slash', pointerId: 1, isPrimary: true },
          { t: 65, type: 'touchend', target: 'slash', identifier: 0 },
          { t: 70, fn: () => snap.push(e.boxEd.value) },
          // late physical clicks (touch ID, WebKit mouse-typed, bare detail:1, and another key)
          { t: 120, type: 'mousedown', target: 'hash' },
          { t: 125, type: 'click', target: 'hash', mode: 'touch', pointerId: 2 },
          { t: 130, type: 'click', target: 'slash', mode: 'webkit' },
          { t: 135, type: 'click', target: 'underscore', detail: 1 },
          { t: 140, fn: () => snap.push([e.boxEd.value, e.warns.length]) },
        ])
        e.ctrl.dispose()
        return snap
      })()

      // Reverse releases on the SAME key + paired touchstart delayed 51 ms
      const reverseSameKey = (() => {
        const e = mkFastEnv()
        const snap = []
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'slash', pointerId: 7, isPrimary: true },
          { t: 51, type: 'touchstart', target: 'slash', identifier: 0 },
          { t: 60, type: 'pointerdown', target: 'slash', pointerId: 8, isPrimary: false },
          { t: 65, fn: () => snap.push(e.boxEd.value) },
          { t: 80, type: 'pointerup', target: 'slash', pointerId: 8, isPrimary: false },
          { t: 85, fn: () => snap.push(e.boxEd.value) },
          { t: 100, type: 'pointerup', target: 'slash', pointerId: 7, isPrimary: true },
          { t: 105, type: 'touchend', target: 'slash', identifier: 0 },
          { t: 110, fn: () => snap.push(e.boxEd.value) },
          { t: 160, type: 'click', target: 'slash', mode: 'webkit' },
          { t: 165, type: 'click', target: 'slash', mode: 'touch', pointerId: 7 },
          { t: 170, fn: () => snap.push([e.boxEd.value, e.warns.length]) },
        ])
        e.ctrl.dispose()
        return snap
      })()

      // Reused ID across two taps + one finger cancelled while other completes
      const reuseAndCancel = (() => {
        const e = mkFastEnv()
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'slash', pointerId: 1 },
          { t: 25, type: 'pointerup', target: 'slash', pointerId: 1 },
          { t: 40, type: 'pointerdown', target: 'hash', pointerId: 1 },
          { t: 65, type: 'pointerup', target: 'hash', pointerId: 1 },
          // two fingers down, second cancelled
          { t: 100, type: 'pointerdown', target: 'backtick', pointerId: 3, isPrimary: true },
          { t: 110, type: 'pointerdown', target: 'percent', pointerId: 4, isPrimary: false },
          { t: 120, type: 'pointercancel', target: 'percent', pointerId: 4, isPrimary: false },
          { t: 130, type: 'pointerup', target: 'percent', pointerId: 4, isPrimary: false },
          { t: 140, type: 'pointerup', target: 'backtick', pointerId: 3, isPrimary: true },
          { t: 180, type: 'click', target: 'percent', mode: 'touch', pointerId: 4 },
        ])
        const out = [e.boxEd.value, e.warns.length]
        e.ctrl.dispose()
        return out
      })()

      // Legacy changedTouches by identifier only (no PointerEvent / no pointerdown)
      const legacyTouch = (() => {
        const e = mkFastEnv()
        const snap = []
        drive(e, [
          // touch without numeric identifier is ignored
          { t: 0, type: 'touchstart', target: 'underscore', identifier: null },
          { t: 20, type: 'touchend', target: 'underscore', identifier: null },
          // two valid touches released in reverse order
          { t: 40, type: 'touchstart', target: 'slash', identifier: 10 },
          { t: 50, type: 'touchstart', target: 'hash', identifier: 20 },
          { t: 55, fn: () => snap.push(e.boxEd.value) },
          { t: 70, type: 'touchend', target: 'hash', identifier: 20 },
          { t: 75, fn: () => snap.push(e.boxEd.value) },
          { t: 90, type: 'touchend', target: 'slash', identifier: 10 },
          { t: 95, fn: () => snap.push(e.boxEd.value) },
          // compatibility mouse events must not fire a second action
          { t: 130, type: 'mousedown', target: 'hash' },
          { t: 135, type: 'mouseup', target: 'hash' },
          { t: 140, type: 'click', target: 'hash', detail: 1 },
          { t: 145, fn: () => snap.push([e.boxEd.value, e.warns.length]) },
        ])
        e.ctrl.dispose()
        return snap
      })()

      // Primary mouse & pen via Pointer Events (secondary button ignored)
      const mouseAndPen = (() => {
        const e = mkFastEnv()
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'slash', pointerType: 'mouse', pointerId: 1, button: 2 },
          { t: 20, type: 'pointerup', target: 'slash', pointerType: 'mouse', pointerId: 1, button: 2 },
          { t: 40, type: 'pointerdown', target: 'slash', pointerType: 'mouse', pointerId: 1, button: 0 },
          { t: 60, type: 'pointerup', target: 'slash', pointerType: 'mouse', pointerId: 1, button: 0 },
          { t: 65, type: 'mouseup', target: 'slash', button: 0 },
          { t: 70, type: 'click', target: 'slash', mode: 'webkit' },
          { t: 100, type: 'pointerdown', target: 'hash', pointerType: 'pen', pointerId: 5, button: 0 },
          { t: 120, type: 'pointerup', target: 'hash', pointerType: 'pen', pointerId: 5, button: 0 },
          { t: 125, type: 'click', target: 'hash', extra: { pointerType: 'pen', pointerId: 5, detail: 1 } },
        ])
        const out = [e.boxEd.value, e.warns.length]
        e.ctrl.dispose()
        return out
      })()

      // Guarded mouse-only fallback (no PointerEvent, no touch) + keyboard, assistive & code clicks
      const mouseFallbackAndNonPointer = (() => {
        const e = mkFastEnv()
        const snap = []
        drive(e, [
          { t: 0, type: 'mousedown', target: 'slash', button: 2 },
          { t: 10, type: 'mouseup', target: 'slash', button: 2 },
          { t: 20, type: 'mousedown', target: 'slash', button: 0 },
          { t: 25, fn: () => snap.push(e.boxEd.value) },
          { t: 40, type: 'mouseup', target: 'slash', button: 0 },
          { t: 45, fn: () => snap.push(e.boxEd.value) },
          { t: 50, type: 'click', target: 'slash', detail: 1 },
          { t: 55, fn: () => snap.push(e.boxEd.value) },
          // non-pointer clicks still send once each
          { t: 80, type: 'click', target: 'underscore', mode: 'keyboard' },
          { t: 90, type: 'click', target: 'hash', mode: 'assistive' },
          { t: 100, type: 'click', target: 'percent', mode: 'code' },
          { t: 105, fn: () => snap.push([e.boxEd.value, e.warns.length]) },
        ])
        e.ctrl.dispose()
        return snap
      })()

      check(
        'keyboard row release activation (valid releases): two thumbs, reverse same/different keys, reused ID, single cancel, legacy touch by ID, mouse/pen, mouse fallback, and non-pointer clicks',
        [twoThumbsDiff, reverseSameKey, reuseAndCancel, legacyTouch, mouseAndPen, mouseFallbackAndNonPointer],
        [
          ['', '#', '#/', ['#/', 0]],
          ['', '/', '//', ['//', 0]],
          ['/#`', 0],
          ['', '#', '#/', ['#/', 0]],
          ['/#', 0],
          ['', '/', '/', ['/_#%', 0]],
        ]
      )
    }

    // 2. Zero on every invalid release: Done drag + adjusted clicks, outside-to-inside, adjacent key,
    //    out-and-back, hold, contextmenu, lost editor/focus, composition, hide & re-show, overlay &
    //    occlusion, disposal, and Page scroll before queued 0 ms task (plus post-release scroll stays)
    {
      // Round 2 Done drag (with move, and jumping straight to up under touch capture) + adjusted clicks
      const doneDrag = (() => {
        const e = mkFastEnv()
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'done', pointerId: 1 },
          { t: 20, type: 'pointermove', target: 'done', pointerId: 1, x: 392, y: 522 },
          { t: 40, type: 'pointerup', target: 'done', pointerId: 1, x: 392, y: 522 },
          { t: 60, type: 'mousedown', target: 'done' },
          { t: 65, type: 'click', target: 'done', mode: 'webkit' },
          // no pointermove, touch capture keeps target on done at release outside box
          { t: 100, type: 'pointerdown', target: 'done', pointerId: 2 },
          { t: 120, type: 'pointerup', target: 'done', pointerId: 2, x: 392, y: 522 },
          { t: 140, type: 'click', target: 'done', mode: 'webkit' },
        ])
        const out = [e.boxEd.got.length, e.warns.length]
        e.ctrl.dispose()
        return out
      })()

      // Outside-to-inside, adjacent key, and out-and-back excursion
      const motionRejects = (() => {
        const e = mkFastEnv()
        drive(e, [
          // outside to inside (body target and button target)
          { t: 0, type: 'pointerdown', target: e.doc.body, pointerId: 1, x: 62, y: 522 },
          { t: 20, type: 'pointermove', target: e.doc.body, pointerId: 1, x: 88, y: 522 },
          { t: 30, type: 'pointerup', target: 'slash', pointerId: 1, x: 88, y: 522 },
          { t: 40, type: 'click', target: 'slash', mode: 'webkit' },
          { t: 60, type: 'pointerdown', target: 'slash', pointerId: 2, x: 62, y: 522 },
          { t: 80, type: 'pointerup', target: 'slash', pointerId: 2, x: 88, y: 522 },
          // adjacent key (slash -> underscore)
          { t: 100, type: 'pointerdown', target: 'slash', pointerId: 3 },
          { t: 120, type: 'pointerup', target: 'slash', pointerId: 3, x: 126, y: 522 },
          // out and back (slash -> outside -> slash)
          { t: 160, type: 'pointerdown', target: 'slash', pointerId: 4 },
          { t: 180, type: 'pointermove', target: 'slash', pointerId: 4, x: 126, y: 522 },
          { t: 200, type: 'pointermove', target: 'slash', pointerId: 4, x: 88, y: 522 },
          { t: 220, type: 'pointerup', target: 'slash', pointerId: 4, x: 88, y: 522 },
          { t: 240, type: 'click', target: 'slash', mode: 'webkit' },
        ])
        const out = [e.boxEd.value, e.warns.length]
        e.ctrl.dispose()
        return out
      })()

      // Long hold (>= 500 ms) rejected, 499 ms allowed, contextmenu aborts live press
      const holdAndContext = (() => {
        const e = mkFastEnv()
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'slash', pointerId: 1 },
          { t: 500, type: 'pointerup', target: 'slash', pointerId: 1 },
          { t: 600, type: 'pointerdown', target: 'hash', pointerId: 2 },
          { t: 700, type: 'contextmenu', target: 'hash' },
          { t: 750, type: 'pointerup', target: 'hash', pointerId: 2 },
          { t: 900, type: 'pointerdown', target: 'percent', pointerId: 3 },
          { t: 1399, type: 'pointerup', target: 'percent', pointerId: 3 },
        ])
        const out = [e.boxEd.value, e.warns.filter(m => m.includes('was not taken')).length]
        e.ctrl.dispose()
        return out
      })()

      // Lost editor / focus change + composition guard (new MindBox pair blocks both Clear and box Done)
      const editorAndComp = (() => {
        const e = mkFastEnv({ hasClear: true })
        e.boxEd.value = 'draft'
        e.itemEd.value = 'keep'
        e.itemEd.selectionStart = 0
        e.itemEd.selectionEnd = 4
        drive(e, [
          // editor switch during tap -> declined, 'keep' untouched
          { t: 0, type: 'pointerdown', target: 'slash', pointerId: 1 },
          { t: 20, fn: () => { e.doc.activeElement = e.itemEd } },
          { t: 40, type: 'pointerup', target: 'slash', pointerId: 1 },
          // lost focus -> sends nothing
          { t: 80, type: 'pointerdown', target: 'slash', pointerId: 2 },
          { t: 100, fn: () => { e.doc.activeElement = null } },
          { t: 120, type: 'pointerup', target: 'slash', pointerId: 2 },
          // composition blocks character key AND the new MindBox Clear/Create pair
          { t: 160, fn: () => { e.doc.activeElement = e.boxEd; e.dispatch('compositionstart', e.boxEd) } },
          { t: 170, type: 'pointerdown', target: 'slash', pointerId: 3 },
          { t: 190, type: 'pointerup', target: 'slash', pointerId: 3 },
          { t: 200, type: 'pointerdown', target: 'clear', pointerId: 4 },
          { t: 220, type: 'pointerup', target: 'clear', pointerId: 4 },
          { t: 230, type: 'pointerdown', target: 'done', pointerId: 5 },
          { t: 250, type: 'pointerup', target: 'done', pointerId: 5 },
          { t: 260, fn: () => { e.dispatch('compositionend', e.boxEd) } },
        ])
        const out = [e.boxEd.value, e.itemEd.value, e.boxEd.got.length, e.clearCalls(), e.warns.length]
        e.ctrl.dispose()
        return out
      })()

      // Hide & show again (keys.hidden and put(true)), modal overlay, occlusion, and disposal
      const stateInvalidations = (() => {
        const e = mkFastEnv()
        drive(e, [
          // hide row via self.show then re-show before up
          { t: 0, type: 'pointerdown', target: 'slash', pointerId: 1 },
          { t: 20, fn: () => { e.view.height = 874; e.view.fire('resize') } },
          { t: 30, fn: () => { e.view.height = 538; e.view.fire('resize') } },
          { t: 40, type: 'pointerup', target: 'slash', pointerId: 1 },
          // hide via put(true) (.key-buttons-away) then restore before up
          { t: 80, type: 'pointerdown', target: 'slash', pointerId: 2 },
          { t: 90, fn: () => { e.w._focused = false; e.w.fire('blur') } },
          { t: 100, fn: () => { e.w._focused = true; e.w.fire('focus'); e.flushTimers() } },
          { t: 110, type: 'pointerup', target: 'slash', pointerId: 2 },
          // modal overlay while down
          { t: 150, type: 'pointerdown', target: 'slash', pointerId: 3 },
          { t: 160, fn: () => e.setModal(true) },
          { t: 170, type: 'pointerup', target: 'slash', pointerId: 3 },
          { t: 180, fn: () => e.setModal(false) },
          // visual occlusion over the key at release (elementFromPoint returns overlay)
          { t: 220, type: 'pointerdown', target: 'slash', pointerId: 4 },
          { t: 230, fn: () => e.setOverlay(true) },
          { t: 240, type: 'pointerup', target: 'slash', pointerId: 4 },
          { t: 250, fn: () => e.setOverlay(false) },
          // disposal while down drops live contact and removes move/mouseup listeners
          { t: 300, type: 'pointerdown', target: 'slash', pointerId: 5 },
          { t: 310, fn: () => e.ctrl.dispose() },
          { t: 320, type: 'pointerup', target: 'slash', pointerId: 5 },
        ])
        const leftoverWatch = ['pointermove', 'touchmove', 'mousemove', 'mouseup'].map(t => (e.doc.listeners[t] ?? []).length)
        return [e.boxEd.value, leftoverWatch]
      })()

      // Page mode: scroll between down & up BEFORE queued 0 ms task runs drops start;
      // fresh tap after unhide sends once; scroll after successful up cannot undo it
      const pageScrollRelease = (() => {
        const e = mkFastEnv({ pageMode: true })
        const snap = []
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'slash', pointerId: 1 },
          // queue 0 ms scroll task WITHOUT flushing timers before pointerup
          { t: 15, fn: () => { e.view.offsetTop = 40; e.view.fire('scroll') } },
          { t: 25, type: 'pointerup', target: 'slash', pointerId: 1 },
          { t: 30, fn: () => snap.push([e.ctrl.keys.style.visibility, e.boxEd.value]) },
          // settle & unhide row, then fresh tap sends once
          { t: 300, fn: () => e.flushTimers() },
          { t: 460, fn: () => e.flushTimers() },
          { t: 470, type: 'pointerdown', target: 'slash', pointerId: 2 },
          { t: 495, type: 'pointerup', target: 'slash', pointerId: 2 },
          { t: 500, fn: () => snap.push([e.ctrl.keys.style.visibility ?? '', e.boxEd.value]) },
          // scroll AFTER successful release cannot undo the already-sent key
          { t: 510, fn: () => { e.view.offsetTop = 80; e.view.fire('scroll'); e.flushTimers() } },
          { t: 520, fn: () => snap.push([e.ctrl.keys.style.visibility, e.boxEd.value]) },
        ])
        e.ctrl.dispose()
        return snap
      })()

      check(
        'keyboard row release activation (invalid releases): Done drag, outside-to-inside, adjacent, out-and-back, hold, contextmenu, editor/focus/comp, hide/overlay/occlusion/dispose, and pending Page scroll',
        [doneDrag, motionRejects, holdAndContext, editorAndComp, stateInvalidations, pageScrollRelease],
        [
          [0, 0],
          ['', 0],
          ['%', 0],
          ['draft', 'keep', 0, 0, 4],
          ['', [0, 0, 0, 0]],
          [['hidden', ''], ['', '/'], ['hidden', '/']],
        ]
      )
    }

    // 3. One hostile delayed-click sequence, contiguous former gap/corner hits (M4),
    //    bar surface (passive touchstart stops only), target-first rect reads, and zero idle move listeners
    {
      const e = mkFastEnv()
      const hostile = []
      const keys10 = Array.from({ length: 10 }, (_, i) => (i % 2 == 0 ? 'slash' : 'hash'))
      for (let i = 0; i < 10; i++) {
        const start = i * 30
        const k = keys10[i]
        const pid = i + 1
        hostile.push(
          { t: start, ord: 1, type: 'pointerdown', target: k, pointerId: pid, isPrimary: i % 2 == 0 },
          { t: start + 45, ord: 2, type: 'pointerup', target: k, pointerId: pid, isPrimary: i % 2 == 0 },
          { t: start + 140, ord: 3, type: 'mousedown', target: k },
          { t: start + 150, ord: 4, type: 'click', target: k, mode: i % 2 == 0 ? 'webkit' : 'touch', pointerId: pid }
        )
      }
      // stray physical Done click when no contact remains is absorbed quietly
      hostile.push({ t: 500, ord: 5, type: 'click', target: 'done', mode: 'webkit' })
      drive(e, hostile)
      const hostileRes = [e.boxEd.value, e.boxEd.got.filter(ev => ev.key == 'Enter').length, e.warns.length]

      // M4: former 6 px gap, former 18 px group gap, and former circular corner
      e.boxEd.value = ''
      e.boxEd.selectionStart = 0
      e.boxEd.selectionEnd = 0
      drive(e, [
        { t: 600, type: 'pointerdown', target: 'slash', pointerId: 21, x: 106, y: 522 },
        { t: 620, type: 'pointerup', target: 'slash', pointerId: 21, x: 106, y: 522 },
        { t: 640, type: 'pointerdown', target: 'underscore', pointerId: 22, x: 108, y: 522 },
        { t: 660, type: 'pointerup', target: 'underscore', pointerId: 22, x: 108, y: 522 },
        { t: 680, type: 'pointerdown', target: 'percent', pointerId: 23, x: 264, y: 522 },
        { t: 700, type: 'pointerup', target: 'percent', pointerId: 23, x: 264, y: 522 },
        { t: 720, type: 'pointerdown', target: 'hash', pointerId: 24, x: 150, y: 508 },
        { t: 740, type: 'pointerup', target: 'hash', pointerId: 24, x: 150, y: 508 },
      ])
      const m4Res = [e.boxEd.value, e.warns.length]

      // Bar surface handlers, CSS touch-action: none, target-first rect reads, and zero idle move listeners
      const barCssOk =
        e.kbCss.includes('.key-buttons.keyboard { gap: 0; pointer-events: auto; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; -webkit-tap-highlight-color: transparent }')
      const barMd = e.dispatch('mousedown', e.ctrl.keys, { clientX: 73, clientY: 522, detail: 1, button: 0 })
      const barTs = e.dispatch('touchstart', e.ctrl.keys, { touches: [{ clientX: 73, clientY: 522 }], changedTouches: [{ clientX: 73, clientY: 522 }] })
      const barCl = e.dispatch('click', e.ctrl.keys, { clientX: 73, clientY: 522, detail: 1, pointerType: 'touch' })
      const barCm = e.dispatch('contextmenu', e.ctrl.keys, { clientX: 73, clientY: 522 })
      e.resetReads()
      e.dispatch('pointerdown', e.boxEd, { clientX: 100, clientY: 200, pointerType: 'touch', isPrimary: true, pointerId: 30, button: 0 })
      e.dispatch('touchstart', e.boxEd, { touches: [{ clientX: 100, clientY: 200 }], changedTouches: [{ clientX: 100, clientY: 200 }] })
      const readsTextarea = e.reads()
      e.resetReads()
      const d = e.btn('done')
      e.dispatch('pointerdown', d, { clientX: fixedBoxes.done.cx, clientY: fixedBoxes.done.cy, pointerType: 'touch', isPrimary: true, pointerId: 31, button: 0 })
      e.dispatch('touchstart', d, { touches: [{ clientX: fixedBoxes.done.cx, clientY: fixedBoxes.done.cy }], changedTouches: [{ clientX: fixedBoxes.done.cx, clientY: fixedBoxes.done.cy }] })
      const readsDone = e.reads()
      e.dispatch('pointercancel', d, { pointerType: 'touch', isPrimary: true, pointerId: 31 })
      const idleWatch = ['pointermove', 'touchmove', 'mousemove', 'mouseup'].map(t => (e.doc.listeners[t] ?? []).length)
      e.ctrl.dispose()

      check(
        'keyboard row hostile delayed clicks, contiguous hits (M4), bar surface, target-first rect reads, and zero idle move listeners',
        [
          hostileRes,
          m4Res,
          barCssOk,
          [barMd.prevented, barMd.stopped],
          [barTs.prevented, barTs.stopped],
          [barCl.prevented, barCl.stopped],
          [barCm.prevented, barCm.stopped],
          readsTextarea,
          readsDone >= 1 && readsDone <= 2,
          idleWatch,
        ],
        [
          ['/#/#/#/#/#', 0, 0],
          ['/_%#', 0],
          true,
          [1, 1],
          [0, 1],
          [1, 1],
          [1, 1],
          0,
          true,
          [0, 0, 0, 0],
        ]
      )
    }

    // 4. Row capture touchend cancellation (including bar surface, rejected gestures, hidden row,
    //    and overlapping touches over rejected frosted glass), leaving non-cancelable and off-row untouched
    {
      const e = mkFastEnv()
      const teOpts = e.ctrl.keys.listenerOpts.touchend ?? []
      const optOk = teOpts.length == 1 && teOpts[0][1]?.capture === true && teOpts[0][1]?.passive === false
      const got = []
      const rec = ev => got.push([ev.prevented, ev.stopped])
      drive(e, [
        // normal tap on Done: touchend cancelled even after pointerup consumed contact and hid row
        { t: 0, type: 'pointerdown', target: 'done', pointerId: 1 },
        { t: 5, type: 'touchstart', target: 'done', identifier: 0 },
        { t: 20, type: 'pointerup', target: 'done', pointerId: 1 },
        { t: 21, fn: () => { e.view.height = 874; e.view.fire('resize') } },
        { t: 22, type: 'touchend', target: 'done', identifier: 0, out: rec },
        { t: 30, fn: () => { e.view.height = 538; e.view.fire('resize') } },
        // bar surface touchend cancelled
        { t: 40, type: 'touchend', target: e.ctrl.keys, x: 73, y: 522, identifier: 1, out: rec },
        // rejected drag off key: touchend still cancelled
        { t: 60, type: 'pointerdown', target: 'slash', pointerId: 2 },
        { t: 70, type: 'pointermove', target: 'slash', pointerId: 2, x: 126, y: 522 },
        { t: 80, type: 'pointerup', target: 'slash', pointerId: 2, x: 126, y: 522 },
        { t: 82, type: 'touchend', target: 'slash', identifier: 2, out: rec },
        // non-cancelable touchend left unprevented
        { t: 100, type: 'touchend', target: 'done', identifier: 3, cancelable: false, out: rec },
        // off-row touchend on editor and body left untouched
        { t: 110, type: 'touchend', target: e.boxEd, x: 100, y: 200, identifier: 4, out: rec },
        { t: 120, type: 'touchend', target: e.doc.body, x: 10, y: 10, identifier: 5, out: rec },
      ])

      // Overlapping touches: finger 1 starts on visible frosted glass (glass_press.rejected = true),
      // keyboard rises while finger 1 stays down, finger 2 lifts on Done -> touchend still reaches keys
      const ov = []
      const recOv = ev => ov.push([ev.prevented, ev.stopped])
      drive(e, [
        { t: 200, fn: () => { e.view.height = 874; e.view.fire('resize') } },
        { t: 210, type: 'pointerdown', target: e.doc.body, x: 200, y: 860, pointerId: 10, isPrimary: true },
        { t: 212, type: 'touchstart', target: e.doc.body, x: 200, y: 860, identifier: 10 },
        { t: 220, fn: () => { e.view.height = 538; e.view.fire('resize') } },
        { t: 230, type: 'pointerdown', target: 'slash', pointerId: 11, isPrimary: false },
        { t: 232, type: 'touchstart', target: 'slash', identifier: 11 },
        { t: 250, type: 'pointerup', target: 'slash', pointerId: 11, isPrimary: false },
        { t: 252, type: 'touchend', target: 'slash', identifier: 11, out: recOv },
        { t: 270, type: 'touchend', target: e.doc.body, x: 200, y: 860, identifier: 10, out: recOv },
      ])
      const ovVal = e.boxEd.value
      e.ctrl.dispose()

      check(
        'keyboard row touchend capture: cancels row/bar/rejected/hidden/overlapping-glass touchends while leaving non-cancelable and off-row untouched',
        [optOk, got, ov, ovVal],
        [
          true,
          [[1, 0], [1, 0], [1, 0], [0, 0], [0, 0], [0, 0]],
          [[1, 0], [0, 1]],
          '/',
        ]
      )
    }

    // 5. Hold timing via event.timeStamp (compatible & monotonic), handler-clock fallback, and 499/500 boundary
    {
      const e = mkFastEnv()
      drive(e, [
        // 600 ms hold by timeStamp with handlers 1 ms apart -> rejected
        { t: 0, ts: 100, type: 'pointerdown', target: 'done', pointerId: 1 },
        { t: 1, ts: 700, type: 'pointerup', target: 'done', pointerId: 1 },
        // 50 ms tap by timeStamp with handlers 601 ms apart -> sends
        { t: 10, ts: 100, type: 'pointerdown', target: 'slash', pointerId: 2 },
        { t: 611, ts: 150, type: 'pointerup', target: 'slash', pointerId: 2 },
        // 499 ms sends, 500 ms rejects (by timeStamp regardless of handler arrival gap)
        { t: 700, ts: 100, type: 'pointerdown', target: 'hash', pointerId: 3 },
        { t: 1400, ts: 599, type: 'pointerup', target: 'hash', pointerId: 3 },
        { t: 1500, ts: 100, type: 'pointerdown', target: 'backtick', pointerId: 4 },
        { t: 1510, ts: 600, type: 'pointerup', target: 'backtick', pointerId: 4 },
        // non-monotonic timeStamp falls back to handler clock
        { t: 2000, ts: 500, type: 'pointerdown', target: 'backtick', pointerId: 5 },
        { t: 2600, ts: 400, type: 'pointerup', target: 'backtick', pointerId: 5 },
        { t: 2700, ts: 500, type: 'pointerdown', target: 'percent', pointerId: 6 },
        { t: 2750, ts: 400, type: 'pointerup', target: 'percent', pointerId: 6 },
        // incompatible clock domain (DOMHighRes vs epoch ms) falls back to handler clock
        { t: 3000, ts: 100, type: 'pointerdown', target: 'backtick', pointerId: 7 },
        { t: 3600, ts: 1e12, type: 'pointerup', target: 'backtick', pointerId: 7 },
        { t: 3700, ts: 100, type: 'pointerdown', target: 'underscore', pointerId: 8 },
        { t: 3750, ts: 1e12, type: 'pointerup', target: 'underscore', pointerId: 8 },
        // zero timeStamp placeholder falls back to handler clock
        { t: 4000, ts: 0, type: 'pointerdown', target: 'backtick', pointerId: 9 },
        { t: 4600, ts: 0, type: 'pointerup', target: 'backtick', pointerId: 9 },
      ])
      const out = [e.boxEd.value, e.boxEd.got.filter(ev => ev.key == 'Enter').length]
      e.ctrl.dispose()

      check(
        'keyboard row hold timing: uses compatible monotonic event.timeStamp (499/500 boundary) and falls back to handler clock otherwise',
        out,
        ['/#%_', 0]
      )
    }

    // 6. Hit and relayout: release requires both original bounds and fresh hit; down checks actual hit (rounded corner)
    {
      const e = mkFastEnv()
      drive(e, [
        // Done starts at x=380 (347..382), row shifts +10 px (357..392), up at x=384 (outside start rect) -> rejected
        { t: 0, type: 'pointerdown', target: 'done', pointerId: 1, x: 380, y: 522 },
        { t: 20, fn: () => e.shiftRow(10) },
        { t: 40, type: 'pointerup', target: 'done', pointerId: 1, x: 384, y: 522 },
      ])
      const afterShiftOut = e.boxEd.got.length

      // Reset row, start at x=380, shift +10 px, release at x=380 (valid in both positions) -> sends once
      e.shiftRow(-10)
      drive(e, [
        { t: 100, type: 'pointerdown', target: 'done', pointerId: 2, x: 380, y: 522 },
        { t: 120, fn: () => e.shiftRow(10) },
        { t: 140, type: 'pointerup', target: 'done', pointerId: 2, x: 380, y: 522 },
      ])
      const afterShiftValid = e.boxEd.got.length

      // Rounded-off corner at down: rect contains (380, 508) and target is Done, but elementFromPoint is body -> rejected
      e.shiftRow(-10)
      e.boxEd.got.length = 0
      e.setHitOverride((x, y) => (x == 380 && y == 508 ? e.doc.body : undefined))
      drive(e, [
        { t: 200, type: 'pointerdown', target: 'done', pointerId: 3, x: 380, y: 508 },
        { t: 230, type: 'pointerup', target: 'done', pointerId: 3, x: 366, y: 522 },
      ])
      const afterRoundedCorner = e.boxEd.got.length
      e.ctrl.dispose()

      check(
        'keyboard row hit & relayout: requires start bounds + fresh hit at up and actual hit at down (rounded corner)',
        [afterShiftOut, afterShiftValid, afterRoundedCorner],
        [0, 4, 0]
      )
    }

    // 7. Contact lifetime: terminal secondary up, stale ID discard before down filter, editor focusout, and _down_at backfill
    {
      const watchCounts = env => ['pointermove', 'touchmove', 'mousemove', 'mouseup'].map(t => (env.doc.listeners[t] ?? []).length)

      // Chorded mouse buttons: left-down -> middle-down (pointermove) -> left-up (pointermove) -> terminal middle-up
      // retires ID & all 4 listeners, and reusing ID off-row -> up on Done within 500 ms sends nothing
      const chord = (() => {
        const e = mkFastEnv()
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'done', pointerType: 'mouse', pointerId: 1, button: 0 },
          { t: 20, type: 'pointermove', target: 'done', pointerType: 'mouse', pointerId: 1, button: 1 },
          { t: 40, type: 'pointermove', target: 'done', pointerType: 'mouse', pointerId: 1, button: 0 },
          { t: 60, type: 'pointerup', target: 'done', pointerType: 'mouse', pointerId: 1, button: 1 },
        ])
        const midWatch = watchCounts(e)
        drive(e, [
          { t: 100, type: 'pointerdown', target: e.doc.body, x: 10, y: 10, pointerType: 'mouse', pointerId: 1, button: 0 },
          { t: 140, type: 'pointerup', target: 'done', pointerType: 'mouse', pointerId: 1, button: 0 },
        ])
        const out = [midWatch, watchCounts(e), e.boxEd.got.length]
        e.ctrl.dispose()
        return out
      })()

      // Stale ID discarded before filtering next down (secondary pointerdown and off-row pointerdown)
      const staleId = (() => {
        const e = mkFastEnv()
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'done', pointerType: 'mouse', pointerId: 2, button: 0 },
          { t: 20, type: 'pointerdown', target: 'done', pointerType: 'mouse', pointerId: 2, button: 2 },
        ])
        const afterSecDown = watchCounts(e)
        drive(e, [
          { t: 40, type: 'pointerup', target: 'done', pointerType: 'mouse', pointerId: 2, button: 0 },
          { t: 100, type: 'pointerdown', target: 'done', pointerType: 'mouse', pointerId: 3, button: 0 },
          { t: 120, type: 'pointerdown', target: e.doc.body, x: 10, y: 10, pointerType: 'mouse', pointerId: 3, button: 0 },
        ])
        const afterOffDown = watchCounts(e)
        drive(e, [
          { t: 140, type: 'pointerup', target: 'done', pointerType: 'mouse', pointerId: 3, button: 0 },
        ])
        const out = [afterSecDown, afterOffDown, e.boxEd.got.length]
        e.ctrl.dispose()
        return out
      })()

      // Legacy mouse-only fallback secondary mouseup retires 'm' & listeners
      const legacyMouseChord = (() => {
        const e = mkFastEnv()
        drive(e, [
          { t: 0, type: 'mousedown', target: 'done', button: 0 },
          { t: 30, type: 'mouseup', target: 'done', button: 1 },
        ])
        const afterSecUp = watchCounts(e)
        drive(e, [
          { t: 60, type: 'mouseup', target: 'done', button: 0 },
        ])
        const out = [afterSecUp, e.boxEd.got.length]
        e.ctrl.dispose()
        return out
      })()

      // Editor focusout drops that editor's contacts even if focus switches away and returns before up
      const focusBounce = (() => {
        const e = mkFastEnv()
        let afterFocusOut
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'done', pointerId: 4 },
          { t: 20, type: 'focusout', target: e.boxEd },
          { t: 22, fn: () => { afterFocusOut = watchCounts(e) } },
          { t: 25, fn: () => { e.doc.activeElement = e.itemEd } },
          { t: 35, fn: () => { e.doc.activeElement = e.boxEd; e.dispatch('focusin', e.boxEd) } },
          { t: 50, type: 'pointerup', target: 'done', pointerId: 4 },
        ])
        const out = [afterFocusOut, watchCounts(e), e.boxEd.got.length]
        e.ctrl.dispose()
        return out
      })()

      // Backfill: keyboard-row touchstart does not stamp _down_at, so a later keyboard click inherits no old latency
      const noDownAt = (() => {
        const e = mkFastEnv()
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'slash', pointerId: 5 },
          { t: 2, type: 'touchstart', target: 'slash', identifier: 5 },
          { t: 20, type: 'pointerup', target: 'slash', pointerId: 5 },
          { t: 22, type: 'touchend', target: 'slash', identifier: 5 },
        ])
        const stamped = e.btn('slash')._down_at !== undefined
        drive(e, [
          { t: 600, type: 'click', target: 'slash', mode: 'keyboard' },
        ])
        const out = [stamped, e.boxEd.value, e.warns.length]
        e.ctrl.dispose()
        return out
      })()

      check(
        'keyboard row contact lifetime & _down_at backfill: terminal secondary up, stale ID discard, focusout drop, and clean keyboard click',
        [chord, staleId, legacyMouseChord, focusBounce, noDownAt],
        [
          [[0, 0, 0, 0], [0, 0, 0, 0], 0],
          [[0, 0, 0, 0], [0, 0, 0, 0], 0],
          [[0, 0, 0, 0], 0],
          [[0, 0, 0, 0], [0, 0, 0, 0], 0],
          [false, '//', 0],
        ]
      )
    }

    // 8. Legacy mouse fallback: filtered mousedown after a recent touch still retires stale 'm'
    {
      const watchCounts = env => ['pointermove', 'touchmove', 'mousemove', 'mouseup'].map(t => (env.doc.listeners[t] ?? []).length)
      const e = mkFastEnv()
      let afterFilteredDown
      let afterFilteredSeq
      drive(e, [
        { t: 0, type: 'mousedown', target: 'done', x: 380, y: 522, button: 0 },
        { t: 30, type: 'touchstart', target: e.doc.body, x: 383, y: 522, identifier: 1 },
        { t: 50, type: 'touchend', target: e.doc.body, x: 383, y: 522, identifier: 1 },
        { t: 55, type: 'mousemove', target: 'done', x: 380, y: 522 },
        { t: 60, type: 'mousedown', target: 'done', x: 380, y: 522, button: 0 },
        { t: 61, fn: () => { afterFilteredDown = watchCounts(e) } },
        { t: 70, type: 'mouseup', target: 'done', x: 380, y: 522, button: 0 },
        { t: 72, type: 'click', target: 'done', x: 380, y: 522, detail: 1 },
        { t: 73, fn: () => { afterFilteredSeq = e.boxEd.got.length } },
        { t: 2100, type: 'mousedown', target: 'done', x: 380, y: 522, button: 0 },
        { t: 2130, type: 'mouseup', target: 'done', x: 380, y: 522, button: 0 },
      ])
      const cleanDone = e.boxEd.got.length - afterFilteredSeq
      e.ctrl.dispose()

      check(
        'keyboard row legacy mouse fallback: filtered mousedown after recent touch retires stale contact and leaves later clean press working',
        [afterFilteredDown, afterFilteredSeq, cleanDone],
        [[0, 0, 0, 0], 0, 4]
      )
    }

    // 9. Stacked Looks 12-14 + key_live (reviews 12 & 13): all three concurrent-contact sequences
    //    in Page AND Body (checked before release, at release, and after compatibility events),
    //    unheld off-row drag hiding only in Page, 500 ms hold protecting row until release while
    //    sending nothing, and real lower-edge slide clearing live contacts in Page.
    {
      const watchCounts = env =>
        ['pointermove', 'touchmove', 'mousemove', 'mouseup'].map(t => (env.doc.listeners[t] ?? []).length)

      const runMode = pageMode => {
        // Seq 1 (feedback 12 #1): pen holds Slash in MindBox -> primary touch on Hash -> switch
        // focus to itemEd -> touch release + compat mousedown/mouseup/click -> pen release + compat.
        // Both texts remain intact before release, at release, and after compatibility events.
        const seq1 = (() => {
          const e = mkFastEnv({ pageMode })
          e.boxEd.value = 'box'
          e.boxEd.selectionStart = e.boxEd.selectionEnd = 3
          e.itemEd.value = 'draft'
          e.itemEd.selectionStart = e.itemEd.selectionEnd = 5
          let beforeRel, atTouchRel, afterTouchCompat, atPenRel, afterPenCompat
          drive(e, [
            { t: 0, type: 'pointerdown', target: 'slash', pointerType: 'pen', pointerId: 1 },
            { t: 2, type: 'mousedown', target: 'slash' },
            { t: 10, type: 'pointerdown', target: 'hash', pointerType: 'touch', pointerId: 2 },
            { t: 12, type: 'touchstart', target: 'hash', identifier: 2 },
            { t: 20, fn: () => { e.doc.activeElement = e.itemEd } },
            { t: 25, fn: () => { beforeRel = [e.boxEd.value, e.itemEd.value] } },
            { t: 30, type: 'pointerup', target: 'hash', pointerType: 'touch', pointerId: 2 },
            { t: 32, type: 'touchend', target: 'hash', identifier: 2 },
            { t: 35, fn: () => { atTouchRel = [e.boxEd.value, e.itemEd.value] } },
            { t: 40, type: 'mousedown', target: 'hash' },
            { t: 42, type: 'mouseup', target: 'hash' },
            { t: 44, type: 'click', target: 'hash', mode: 'touch', pointerId: 2 },
            { t: 46, fn: () => { afterTouchCompat = [e.boxEd.value, e.itemEd.value] } },
            { t: 60, type: 'pointerup', target: 'slash', pointerType: 'pen', pointerId: 1 },
            { t: 62, fn: () => { atPenRel = [e.boxEd.value, e.itemEd.value] } },
            { t: 64, type: 'mouseup', target: 'slash' },
            { t: 66, type: 'click', target: 'slash', extra: { pointerType: 'pen', pointerId: 1 } },
            { t: 68, fn: () => { afterPenCompat = [e.boxEd.value, e.itemEd.value] } },
          ])
          e.ctrl.dispose()
          return [beforeRel, atTouchRel, afterTouchCompat, atPenRel, afterPenCompat]
        })()

        // Seq 2 (feedback 12 #2): pen holds Slash inside padded rect (88, 522); touch targeted at
        // Slash from x=71 (1 px outside padded left=72) with NO compat mouse press sends nothing
        // before/at release or after click; only the valid pen release inserts once.
        const seq2 = (() => {
          const e = mkFastEnv({ pageMode })
          e.boxEd.value = 'a'
          e.boxEd.selectionStart = e.boxEd.selectionEnd = 1
          let beforeTouchUp, atTouchUp, afterTouchClick, beforePenUp, atPenUp, afterPenCompat
          drive(e, [
            { t: 0, type: 'pointerdown', target: 'slash', x: 88, y: 522, pointerType: 'pen', pointerId: 1 },
            { t: 10, type: 'pointerdown', target: 'slash', x: 71, y: 522, pointerType: 'touch', pointerId: 2 },
            { t: 12, type: 'touchstart', target: 'slash', x: 71, y: 522, identifier: 2 },
            { t: 15, fn: () => { beforeTouchUp = e.boxEd.value } },
            { t: 20, type: 'pointerup', target: 'slash', x: 71, y: 522, pointerType: 'touch', pointerId: 2 },
            { t: 22, type: 'touchend', target: 'slash', x: 71, y: 522, identifier: 2 },
            { t: 24, fn: () => { atTouchUp = e.boxEd.value } },
            { t: 26, type: 'click', target: 'slash', x: 71, y: 522, mode: 'touch', pointerId: 2 },
            { t: 28, fn: () => { afterTouchClick = e.boxEd.value } },
            { t: 35, fn: () => { beforePenUp = e.boxEd.value } },
            { t: 40, type: 'pointerup', target: 'slash', x: 88, y: 522, pointerType: 'pen', pointerId: 1 },
            { t: 42, fn: () => { atPenUp = e.boxEd.value } },
            { t: 44, type: 'mouseup', target: 'slash', x: 88, y: 522 },
            { t: 46, type: 'click', target: 'slash', x: 88, y: 522, extra: { pointerType: 'pen', pointerId: 1 } },
            { t: 48, fn: () => { afterPenCompat = e.boxEd.value } },
          ])
          e.ctrl.dispose()
          return [beforeTouchUp, atTouchUp, afterTouchClick, beforePenUp, atPenUp, afterPenCompat]
        })()

        // Seq 3 (feedback 12 #3 & feedback 13): pen holds Slash -> intervening page tap with
        // compatibility mousedown/mouseup/click -> fresh 20 px off-row page drag -> row stays
        // visible and nothing inserted before release; pen release at 170 ms inserts once and
        // compatibility click adds nothing.
        const seq3 = (() => {
          const e = mkFastEnv({ pageMode })
          e.boxEd.value = 'p'
          e.boxEd.selectionStart = e.boxEd.selectionEnd = 1
          let duringDrag, atPenUp, afterPenCompat
          drive(e, [
            { t: 0, type: 'pointerdown', target: 'slash', pointerType: 'pen', pointerId: 1 },
            { t: 2, type: 'mousedown', target: 'slash' },
            { t: 20, type: 'pointerdown', target: e.doc.body, x: 200, y: 200, pointerType: 'touch', pointerId: 2 },
            { t: 22, type: 'touchstart', target: e.doc.body, x: 200, y: 200, identifier: 2 },
            { t: 30, type: 'pointerup', target: e.doc.body, x: 200, y: 200, pointerType: 'touch', pointerId: 2 },
            { t: 32, type: 'touchend', target: e.doc.body, x: 200, y: 200, identifier: 2 },
            { t: 35, type: 'mousedown', target: e.doc.body, x: 200, y: 200 },
            { t: 37, type: 'mouseup', target: e.doc.body, x: 200, y: 200 },
            { t: 39, type: 'click', target: e.doc.body, x: 200, y: 200, mode: 'touch', pointerId: 2 },
            { t: 60, type: 'pointerdown', target: e.doc.body, x: 200, y: 200, pointerType: 'touch', pointerId: 3 },
            { t: 62, type: 'touchstart', target: e.doc.body, x: 200, y: 200, identifier: 3 },
            { t: 80, type: 'pointermove', target: e.doc.body, x: 200, y: 180, pointerType: 'touch', pointerId: 3 },
            { t: 82, type: 'touchmove', target: e.doc.body, x: 200, y: 180, identifier: 3 },
            { t: 85, fn: () => { duringDrag = [e.ctrl.keys.style.visibility ?? '', e.boxEd.value] } },
            { t: 100, type: 'pointerup', target: e.doc.body, x: 200, y: 180, pointerType: 'touch', pointerId: 3 },
            { t: 102, type: 'touchend', target: e.doc.body, x: 200, y: 180, identifier: 3 },
            { t: 170, type: 'pointerup', target: 'slash', pointerType: 'pen', pointerId: 1 },
            { t: 172, fn: () => { atPenUp = [e.ctrl.keys.style.visibility ?? '', e.boxEd.value] } },
            { t: 174, type: 'mouseup', target: 'slash' },
            { t: 176, type: 'click', target: 'slash', extra: { pointerType: 'pen', pointerId: 1 } },
            { t: 178, fn: () => { afterPenCompat = e.boxEd.value } },
          ])
          e.ctrl.dispose()
          return [duringDrag, atPenUp, afterPenCompat]
        })()

        // Unheld off-row 20 px drag hides row ONLY in Page, leaving Body visible
        const unheldDrag = (() => {
          const e = mkFastEnv({ pageMode })
          let vis
          drive(e, [
            { t: 0, type: 'pointerdown', target: e.doc.body, x: 200, y: 200, pointerType: 'touch', pointerId: 4 },
            { t: 2, type: 'touchstart', target: e.doc.body, x: 200, y: 200, identifier: 4 },
            { t: 20, type: 'pointermove', target: e.doc.body, x: 200, y: 180, pointerType: 'touch', pointerId: 4 },
            { t: 22, type: 'touchmove', target: e.doc.body, x: 200, y: 180, identifier: 4 },
            { t: 25, fn: () => { vis = e.ctrl.keys.style.visibility ?? '' } },
            { t: 40, type: 'pointerup', target: e.doc.body, x: 200, y: 180, pointerType: 'touch', pointerId: 4 },
            { t: 42, type: 'touchend', target: e.doc.body, x: 200, y: 180, identifier: 4 },
          ])
          e.ctrl.dispose()
          return vis
        })()

        // 500 ms hold still protects row until release, sends nothing at release/compat, and
        // unheld drag after release hides only in Page
        const hold500 = (() => {
          const e = mkFastEnv({ pageMode })
          e.boxEd.value = 'h'
          e.boxEd.selectionStart = e.boxEd.selectionEnd = 1
          let duringHoldDrag, atRelease, afterCompat, afterReleaseDragVis
          drive(e, [
            { t: 0, type: 'pointerdown', target: 'slash', pointerType: 'pen', pointerId: 5 },
            { t: 495, type: 'pointerdown', target: e.doc.body, x: 200, y: 200, pointerType: 'touch', pointerId: 6 },
            { t: 497, type: 'touchstart', target: e.doc.body, x: 200, y: 200, identifier: 6 },
            { t: 505, type: 'pointermove', target: e.doc.body, x: 200, y: 180, pointerType: 'touch', pointerId: 6 },
            { t: 507, type: 'touchmove', target: e.doc.body, x: 200, y: 180, identifier: 6 },
            { t: 508, fn: () => { duringHoldDrag = [e.ctrl.keys.style.visibility ?? '', e.boxEd.value] } },
            { t: 510, type: 'pointerup', target: e.doc.body, x: 200, y: 180, pointerType: 'touch', pointerId: 6 },
            { t: 512, type: 'touchend', target: e.doc.body, x: 200, y: 180, identifier: 6 },
            { t: 520, type: 'pointerup', target: 'slash', pointerType: 'pen', pointerId: 5 },
            { t: 522, fn: () => { atRelease = e.boxEd.value } },
            { t: 524, type: 'mouseup', target: 'slash' },
            { t: 526, type: 'click', target: 'slash', extra: { pointerType: 'pen', pointerId: 5 } },
            { t: 528, fn: () => { afterCompat = e.boxEd.value } },
            { t: 540, type: 'pointerdown', target: e.doc.body, x: 200, y: 200, pointerType: 'touch', pointerId: 7 },
            { t: 542, type: 'touchstart', target: e.doc.body, x: 200, y: 200, identifier: 7 },
            { t: 560, type: 'pointermove', target: e.doc.body, x: 200, y: 180, pointerType: 'touch', pointerId: 7 },
            { t: 562, type: 'touchmove', target: e.doc.body, x: 200, y: 180, identifier: 7 },
            { t: 565, fn: () => { afterReleaseDragVis = e.ctrl.keys.style.visibility ?? '' } },
            { t: 570, type: 'pointerup', target: e.doc.body, x: 200, y: 180, pointerType: 'touch', pointerId: 7 },
            { t: 572, type: 'touchend', target: e.doc.body, x: 200, y: 180, identifier: 7 },
          ])
          e.ctrl.dispose()
          return [duringHoldDrag, atRelease, afterCompat, afterReleaseDragVis]
        })()

        return [seq1, seq2, seq3, unheldDrag, hold500]
      }

      // Page-only real lower-edge slide hides keys AND immediately clears key_live (watch listeners
      // drop to zero, and releasing the formerly held pen afterwards sends nothing)
      const slideClearsLive = (() => {
        const e = mkFastEnv({ pageMode: true })
        e.boxEd.value = 's'
        e.boxEd.selectionStart = e.boxEd.selectionEnd = 1
        const watchesIdle = watchCounts(e)
        let watchesBefore, visAfterSlide, watchesAfterSlide, valAfterPenUp
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'slash', pointerType: 'pen', pointerId: 8 },
          { t: 5, fn: () => { watchesBefore = watchCounts(e) } },
          { t: 20, fn: () => { e.view.offsetTop = 40; e.view.fire('scroll'); e.flushTimers() } },
          { t: 22, fn: () => { visAfterSlide = e.ctrl.keys.style.visibility ?? ''; watchesAfterSlide = watchCounts(e) } },
          { t: 40, type: 'pointerup', target: 'slash', pointerType: 'pen', pointerId: 8 },
          { t: 42, fn: () => { valAfterPenUp = e.boxEd.value } },
        ])
        e.ctrl.dispose()
        return [watchesIdle, watchesBefore, visAfterSlide, watchesAfterSlide, valAfterPenUp]
      })()

      const expMode = pageMode => [
        [['box', 'draft'], ['box', 'draft'], ['box', 'draft'], ['box', 'draft'], ['box', 'draft']],
        ['a', 'a', 'a', 'a', 'a/', 'a/'],
        [['', 'p'], ['', 'p/'], 'p/'],
        pageMode ? 'hidden' : '',
        [['', 'h'], 'h', 'h', pageMode ? 'hidden' : ''],
      ]

      check(
        'stacked Looks 12-14 & key_live (Page + Body): editor switch during Hash, outside-padded Slash touch, intervening page tap + compat mousedown + 20 px drag, unheld Page-only drag, 500 ms hold protection, and lower-edge slide key_clear',
        [runMode(true), runMode(false), slideClearsLive],
        [expMode(true), expMode(false), [[0, 1, 0, 0], [1, 2, 1, 1], 'hidden', [0, 1, 0, 0], 's']]
      )
    }

    // 7. Part B (Sitting four): MindBox Create & Clear layout width table (360@402/430, 348@390/393,
    //    322@375, 272@320, 158@210/198, old row <198 including 160), CSS separation & tints, seam
    //    present/absent, focus swap box<->item, Body & Page layouts
    {
      const mbLayout = width => {
        const l = v1('key_buttons_keyboard_layout(__args, KEY_BUTTONS_KEYBOARD_MINDBOX_ROW, KEY_BUTTONS_LOOK)', {
          width,
          height: 508,
          offsetLeft: 0,
          offsetTop: 0,
        })
        return {
          names: l.kept.map(k => k.name),
          spaced: l.spaced,
          width: l.width,
          left: l.left,
          fits: l.left >= look.edge && l.left + l.width === width - look.edge,
        }
      }
      const mb9 = ['slash', 'underscore', 'hash', 'backtick', 'percent', 'outdent', 'indent', 'clear', 'done']
      const mb8 = ['slash', 'underscore', 'hash', 'backtick', 'outdent', 'indent', 'clear', 'done']
      const mb7 = ['slash', 'underscore', 'hash', 'outdent', 'indent', 'clear', 'done']
      const mb4 = ['outdent', 'indent', 'clear', 'done']
      const old4 = ['slash', 'outdent', 'indent', 'done']
      const old3 = ['outdent', 'indent', 'done']
      const mbCss = v1('key_buttons_css(KEY_BUTTONS_LOOK)')
      const sepCssOk = [
        mbCss.includes('.key-buttons.keyboard > button[data-kb-apart] { margin-left: 12px }'),
        mbCss.includes('.key-buttons.keyboard > button[data-kb-action="clear"] { color: #fbb }'),
        mbCss.includes('.key-buttons.keyboard > button[data-kb-action="create"] { color: #9f9 }'),
      ]

      // Seam present vs absent, Body & Page layouts, focus swap MindBox <-> item, and 160 px fallback
      const inspectModes = (pageMode, hasClear) => {
        const e = mkFastEnv({ pageMode, hasClear })
        const snap = () => {
          const vis = e.ctrl.keys.children.filter(b => !b.hidden).map(b => b.dataset.key)
          const clr = e.btn('clear')
          const dn = e.btn('done')
          return {
            vis,
            left: e.ctrl.keys.style.left,
            hasClearEl: !!clr,
            clearApart: clr?.dataset.kbApart ?? null,
            clearAction: clr?.dataset.kbAction ?? null,
            doneApart: dn.dataset.kbApart ?? null,
            doneAction: dn.dataset.kbAction ?? null,
            doneTitle: dn.title,
            donePlus: dn.innerHTML.includes('M8 3.5v9M3.5 8h9'),
            doneTick: dn.innerHTML.includes('M3 8.5l3.5 3.5L13 4.5'),
          }
        }
        const atBox = snap()
        // Focus swap to item editor -> old 8-button row, Clear hidden, Done tick/label restored
        e.doc.activeElement = e.itemEd
        e.ctrl.show()
        const atItem = snap()
        // Focus swap back to MindBox -> pair returns (when seam present)
        e.doc.activeElement = e.boxEd
        e.ctrl.show()
        const backBox = snap()
        // Narrow 160 px viewport in MindBox -> falls back to old 3-button row (no Clear, Done tick)
        e.view.width = 160
        e.ctrl.show()
        const at160 = snap()
        e.ctrl.dispose()
        return { atBox, atItem, backBox, at160 }
      }
      const bodyWith = inspectModes(false, true)
      const pageWith = inspectModes(true, true)
      const bodyWithout = inspectModes(false, false)
      const pageWithout = inspectModes(true, false)
      const createTitle = 'Create from the box (Shift+Enter)'
      const doneTitle = 'Done: save the item, or create from the box (Shift+Enter)'
      const expBoxWith = { vis: mb9, left: '22px', hasClearEl: true, clearApart: '1', clearAction: 'clear', doneApart: null, doneAction: 'create', doneTitle: createTitle, donePlus: true, doneTick: false }
      const expItemWith = { vis: ['slash', 'underscore', 'hash', 'backtick', 'percent', 'outdent', 'indent', 'done'], left: '60px', hasClearEl: true, clearApart: null, clearAction: null, doneApart: '1', doneAction: 'create', doneTitle, donePlus: false, doneTick: true }
      const exp160With = { vis: old3, left: '32px', hasClearEl: true, clearApart: null, clearAction: null, doneApart: null, doneAction: null, doneTitle, donePlus: false, doneTick: true }
      const expOldNoSeam = { vis: ['slash', 'underscore', 'hash', 'backtick', 'percent', 'outdent', 'indent', 'done'], left: '72px', hasClearEl: false, clearApart: null, clearAction: null, doneApart: null, doneAction: null, doneTitle, donePlus: false, doneTick: true }
      const expItemNoSeam = { vis: ['slash', 'underscore', 'hash', 'backtick', 'percent', 'outdent', 'indent', 'done'], left: '60px', hasClearEl: false, clearApart: null, clearAction: null, doneApart: '1', doneAction: 'create', doneTitle, donePlus: false, doneTick: true }
      const exp160NoSeam = { vis: old3, left: '32px', hasClearEl: false, clearApart: null, clearAction: null, doneApart: null, doneAction: null, doneTitle, donePlus: false, doneTick: true }

      check(
        'MindBox Create & Clear layout & visibility (Body & Page): width table (360@430/402, 348@393/390, 322@375, 284@334, 272@320, 158@210/198, old row at 197/160), 12 px margin & tints, seam present/absent, and box<->item focus swap',
        [
          [430, 402, 393, 390, 375, 334, 320, 210, 198, 197, 160].map(mbLayout),
          sepCssOk,
          bodyWith,
          pageWith,
          bodyWithout,
          pageWithout,
        ],
        [
          [
            { names: mb9, spaced: true, width: 360, left: 50, fits: true },
            { names: mb9, spaced: true, width: 360, left: 22, fits: true },
            { names: mb9, spaced: false, width: 348, left: 25, fits: true },
            { names: mb9, spaced: false, width: 348, left: 22, fits: true },
            { names: mb8, spaced: true, width: 322, left: 33, fits: true },
            { names: mb7, spaced: true, width: 284, left: 30, fits: true },
            { names: mb7, spaced: false, width: 272, left: 28, fits: true },
            { names: mb4, spaced: true, width: 158, left: 32, fits: true },
            { names: mb4, spaced: true, width: 158, left: 20, fits: true },
            { names: old4, spaced: false, width: 146, left: 31, fits: true },
            { names: old3, spaced: true, width: 108, left: 32, fits: true },
          ],
          [true, true, true],
          { atBox: expBoxWith, atItem: expItemWith, backBox: expBoxWith, at160: exp160With },
          { atBox: expBoxWith, atItem: expItemWith, backBox: expBoxWith, at160: exp160With },
          { atBox: expOldNoSeam, atItem: expItemNoSeam, backBox: expOldNoSeam, at160: exp160NoSeam },
          { atBox: expOldNoSeam, atItem: expItemNoSeam, backBox: expOldNoSeam, at160: exp160NoSeam },
        ]
      )
    }

    // 8. Part B (Sitting four): MindBox Create & Clear activation, duplicate end (`key_clear()` before
    //    box Done/Clear), mixed releases, gap tap no-op, focus swap & stale visible Clear guard,
    //    out-and-back, hold, occlusion, Page hiding, composition (box blocked / item allowed),
    //    assistive click, and Reset (`_mindbox_clear` present & empty vs absent)
    {
      const runPairSuite = pageMode => {
        // 8a. Clear tap (non-empty & empty no-op), Create tap, and 12 px gap hit (bar surface, no action)
        const e1 = mkFastEnv({ pageMode, hasClear: true })
        e1.boxEd.value = 'hello'
        const gapHitIsBar = e1.doc.elementFromPoint(303, 522) === e1.ctrl.keys
        const clearHitIsBtn = e1.doc.elementFromPoint(328, 522) === e1.btn('clear')
        drive(e1, [
          // tap on 12 px gap (x=303) -> hits bar, does nothing
          { t: 0, type: 'pointerdown', target: e1.ctrl.keys, x: 303, y: 522, pointerId: 1 },
          { t: 20, type: 'pointerup', target: e1.ctrl.keys, x: 303, y: 522, pointerId: 1 },
        ])
        const afterGap = [e1.boxEd.value, e1.clearCalls(), e1.boxEd.got.length]
        drive(e1, [
          // tap Clear -> empties box
          { t: 40, type: 'pointerdown', target: 'clear', pointerId: 2 },
          { t: 60, type: 'pointerup', target: 'clear', pointerId: 2 },
          // delayed physical click absorbed quietly
          { t: 70, type: 'click', target: 'clear', mode: 'webkit' },
          // tap Clear on empty box -> still calls method once (no-op returning false)
          { t: 100, type: 'pointerdown', target: 'clear', pointerId: 3 },
          { t: 120, type: 'pointerup', target: 'clear', pointerId: 3 },
          // tap Create (done) -> sends one Shift+Enter (4 events: Shift down, Enter down, Enter up, Shift up)
          { t: 150, type: 'pointerdown', target: 'done', pointerId: 4 },
          { t: 170, type: 'pointerup', target: 'done', pointerId: 4 },
          { t: 180, type: 'click', target: 'done', mode: 'webkit' },
        ])
        const basic = [
          gapHitIsBar,
          clearHitIsBtn,
          afterGap,
          e1.boxEd.value,
          e1.clearCalls(),
          e1.boxEd.got.filter(ev => ev.type == 'keydown' && ev.key == 'Enter' && ev.shiftKey).length,
          e1.boxEd.got.length,
        ]
        e1.ctrl.dispose()

        // 8b. Duplicate end: TWO contacts on Done lifted in ONE touchend -> EXACTLY ONE Enter (`key_clear()` before dispatch);
        //     TWO contacts on Clear lifted in ONE touchend -> EXACTLY ONE clear call
        const eDup = mkFastEnv({ pageMode, hasClear: true })
        eDup.boxEd.value = 'dup'
        const dBtn = eDup.btn('done')
        const cBtn = eDup.btn('clear')
        const td1 = { identifier: 1, clientX: eDup.boxes.done.cx, clientY: eDup.boxes.done.cy, target: dBtn }
        const td2 = { identifier: 2, clientX: eDup.boxes.done.cx, clientY: eDup.boxes.done.cy, target: dBtn }
        const tc1 = { identifier: 3, clientX: eDup.boxes.clear.cx, clientY: eDup.boxes.clear.cy, target: cBtn }
        const tc2 = { identifier: 4, clientX: eDup.boxes.clear.cx, clientY: eDup.boxes.clear.cy, target: cBtn }
        drive(eDup, [
          { t: 0, type: 'touchstart', target: 'done', identifier: 1 },
          { t: 10, type: 'touchstart', target: 'done', identifier: 2 },
          { t: 30, type: 'touchend', target: 'done', changedTouches: [td1, td2] },
          { t: 80, type: 'touchstart', target: 'clear', identifier: 3 },
          { t: 90, type: 'touchstart', target: 'clear', identifier: 4 },
          { t: 110, type: 'touchend', target: 'clear', changedTouches: [tc1, tc2] },
        ])
        const dupRes = [
          eDup.boxEd.got.filter(ev => ev.type == 'keydown' && ev.key == 'Enter').length,
          eDup.clearCalls(),
        ]
        eDup.ctrl.dispose()

        // 8c. Mixed releases: Slash released BEFORE Done types '/' then submits; Slash released AFTER Done is dropped;
        //     same for Clear
        const eMix = mkFastEnv({ pageMode, hasClear: true })
        drive(eMix, [
          // Slash first, then Done -> '/' typed, 1 Enter
          { t: 0, type: 'pointerdown', target: 'slash', pointerId: 1, isPrimary: true },
          { t: 10, type: 'pointerdown', target: 'done', pointerId: 2, isPrimary: false },
          { t: 25, type: 'pointerup', target: 'slash', pointerId: 1, isPrimary: true },
          { t: 40, type: 'pointerup', target: 'done', pointerId: 2, isPrimary: false },
        ])
        const mix1 = [eMix.boxEd.value, eMix.boxEd.got.filter(ev => ev.type == 'keydown' && ev.key == 'Enter').length]
        eMix.boxEd.value = ''
        eMix.boxEd.selectionStart = eMix.boxEd.selectionEnd = 0
        eMix.boxEd.got.length = 0
        drive(eMix, [
          // Done first, then Slash -> 1 Enter, held Slash dropped (value stays '')
          { t: 100, type: 'pointerdown', target: 'slash', pointerId: 3, isPrimary: true },
          { t: 110, type: 'pointerdown', target: 'done', pointerId: 4, isPrimary: false },
          { t: 125, type: 'pointerup', target: 'done', pointerId: 4, isPrimary: false },
          { t: 140, type: 'pointerup', target: 'slash', pointerId: 3, isPrimary: true },
        ])
        const mix2 = [eMix.boxEd.value, eMix.boxEd.got.filter(ev => ev.type == 'keydown' && ev.key == 'Enter').length]
        eMix.boxEd.value = 'abc'
        eMix.boxEd.selectionStart = eMix.boxEd.selectionEnd = 3
        drive(eMix, [
          // Clear first, then Slash -> cleared to '', held Slash dropped (stays '')
          { t: 200, type: 'pointerdown', target: 'slash', pointerId: 5, isPrimary: true },
          { t: 210, type: 'pointerdown', target: 'clear', pointerId: 6, isPrimary: false },
          { t: 225, type: 'pointerup', target: 'clear', pointerId: 6, isPrimary: false },
          { t: 240, type: 'pointerup', target: 'slash', pointerId: 5, isPrimary: true },
        ])
        const mix3 = [eMix.boxEd.value, eMix.clearCalls()]
        eMix.ctrl.dispose()

        // 8d. Out-and-back excursion, hold (>=500ms), focus swap mid-tap, stale visible Clear in item focus,
        //     occlusion, modal, Page hiding, assistive click, and item-editor composition
        const eG = mkFastEnv({ pageMode, hasClear: true })
        eG.boxEd.value = 'stay'
        drive(eG, [
          // out-and-back on Clear -> dropped
          { t: 0, type: 'pointerdown', target: 'clear', pointerId: 1 },
          { t: 15, type: 'pointermove', target: 'clear', pointerId: 1, x: 328, y: 460 },
          { t: 25, type: 'pointermove', target: 'clear', pointerId: 1, x: 328, y: 522 },
          { t: 35, type: 'pointerup', target: 'clear', pointerId: 1 },
          // out-and-back on Done -> dropped
          { t: 50, type: 'pointerdown', target: 'done', pointerId: 2 },
          { t: 65, type: 'pointermove', target: 'done', pointerId: 2, x: 366, y: 460 },
          { t: 75, type: 'pointermove', target: 'done', pointerId: 2, x: 366, y: 522 },
          { t: 85, type: 'pointerup', target: 'done', pointerId: 2 },
          // hold >= 500 ms on Clear -> dropped
          { t: 100, type: 'pointerdown', target: 'clear', pointerId: 3 },
          { t: 600, type: 'pointerup', target: 'clear', pointerId: 3 },
          // focus swap mid-tap on Clear -> dropped
          { t: 650, type: 'pointerdown', target: 'clear', pointerId: 4 },
          { t: 660, fn: () => { eG.doc.activeElement = eG.itemEd } },
          { t: 670, type: 'pointerup', target: 'clear', pointerId: 4 },
          // STALE visible Clear button while itemEd has focus (NO self.show() to hide it!):
          // BOTH physical tap AND assistive click must be blocked by release guard!
          { t: 700, type: 'pointerdown', target: 'clear', pointerId: 5 },
          { t: 720, type: 'pointerup', target: 'clear', pointerId: 5 },
          { t: 740, type: 'click', target: 'clear', mode: 'assistive' },
          // Item editor Done during composition is STILL allowed
          { t: 760, fn: () => { eG.itemEd.value = 'draft'; eG.ctrl.show(); eG.dispatch('compositionstart', eG.itemEd) } },
          { t: 770, type: 'pointerdown', target: 'done', pointerId: 6 },
          { t: 790, type: 'pointerup', target: 'done', pointerId: 6 },
          { t: 800, fn: () => { eG.dispatch('compositionend', eG.itemEd); eG.doc.activeElement = eG.boxEd; eG.ctrl.show() } },
          // Assistive click shares composition, modal & Page-hiding guards, then works when clean
          { t: 820, fn: () => eG.dispatch('compositionstart', eG.boxEd) },
          { t: 830, type: 'click', target: 'clear', mode: 'assistive' },
          { t: 840, type: 'click', target: 'done', mode: 'assistive' },
          { t: 850, fn: () => eG.dispatch('compositionend', eG.boxEd) },
          { t: 860, fn: () => eG.setModal(true) },
          { t: 870, type: 'click', target: 'clear', mode: 'assistive' },
          { t: 880, fn: () => eG.setModal(false) },
          { t: 890, fn: () => eG.setOverlay(true) },
          { t: 900, type: 'pointerdown', target: 'clear', pointerId: 7 },
          { t: 920, type: 'pointerup', target: 'clear', pointerId: 7 },
          { t: 930, fn: () => eG.setOverlay(false) },
          // pointercancel on Clear -> dropped
          { t: 935, type: 'pointerdown', target: 'clear', pointerId: 8 },
          { t: 938, type: 'pointercancel', target: 'clear', pointerId: 8 },
          { t: 940, type: 'pointerup', target: 'clear', pointerId: 8 },
          // Page hiding (pending visual scroll hides row before release & blocks assistive click)
          ...(pageMode
            ? [
                { t: 942, type: 'pointerdown', target: 'clear', pointerId: 9 },
                { t: 944, fn: () => { eG.view.offsetTop = 40; eG.view.fire('scroll') } },
                { t: 946, type: 'pointerup', target: 'clear', pointerId: 9 },
                { t: 948, type: 'click', target: 'clear', mode: 'assistive' },
                { t: 1200, fn: () => eG.flushTimers() },
                { t: 1400, fn: () => eG.flushTimers() },
              ]
            : []),
        ])
        const beforeAssistive = [eG.boxEd.value, eG.clearCalls(), eG.boxEd.got.length, eG.itemEd.got.length]
        drive(eG, [
          { t: 1450, type: 'click', target: 'clear', mode: 'assistive' },
          { t: 1460, type: 'click', target: 'done', mode: 'assistive' },
        ])
        const afterAssistive = [eG.boxEd.value, eG.clearCalls(), eG.boxEd.got.filter(ev => ev.type == 'keydown' && ev.key == 'Enter').length]
        eG.ctrl.dispose()

        return { basic, dupRes, mix: [mix1, mix2, mix3], guards: [beforeAssistive, afterAssistive] }
      }

      // 8e. Reset (`key_buttons_reset`): when `window._mindbox_reset` is present (returns true, returns false,
      //     or throws), call it synchronously ONCE with zero `_mindbox_clear` calls, zero `.button.clear`
      //     DOM queries, zero key events, and surface throws without retry; fall back to `_mindbox_clear` + Top
      //     or legacy `.button.clear` + Top ONLY when `_mindbox_reset` is absent.
      const runResetSeam = (mode) => {
        const order = []
        const selectors = []
        let resetCalls = 0
        let clearCalls = 0
        const bodyNode = new FakeNode('body')
        bodyNode.dispatchEvent = ev => order.push(`body ${ev.type} ${ev.code}`)
        const headerClear = new FakeNode('div')
        headerClear.dispatchEvent = ev => order.push(`dom-clear ${ev.type}`)
        const actionDoc = {
          body: bodyNode,
          documentElement: new FakeNode('html'),
          activeElement: null,
          querySelector: sel => {
            selectors.push(sel)
            return headerClear
          },
        }
        const fakeWin =
          mode == 'absent'
            ? {}
            : mode.startsWith('reset-')
              ? {
                  _mindbox_reset: () => {
                    resetCalls++
                    order.push(mode)
                    if (mode == 'reset-throw') throw new Error('reset-boom')
                    return mode == 'reset-true'
                  },
                  _mindbox_clear: () => {
                    clearCalls++
                    order.push('unexpected-clear')
                    return true
                  },
                }
              : {
                  _mindbox_clear: () => {
                    clearCalls++
                    order.push(`seam:${mode}`)
                    if (mode == 'throw') throw new Error('boom')
                    return mode == 'nonempty'
                  },
                }
        let res
        let threw = null
        try {
          res = v1(
            'key_buttons_reset(__args.doc, (type, init) => ({ type, ...init }), (type, init) => ({ type, ...init }), __args.win)',
            { doc: actionDoc, win: fakeWin }
          )
        } catch (err) {
          threw = err?.message ?? String(err)
        }
        if (mode.startsWith('reset-')) {
          return {
            resUndef: res === undefined,
            threw,
            resetCalls,
            clearCalls,
            selectors,
            order,
          }
        }
        return { cleared: res.cleared, sentLen: res.sent.length, selectors, first: order[0] }
      }

      // Also verify the resetter click path calls `_mindbox_reset` synchronously inside click and surfaces a throw
      // without retrying or falling back to Clear or Top keys.
      const runResetClickThrow = () => {
        const e = mkFastEnv({ pageMode: false, hasClear: true })
        let resetCalls = 0
        let threw = null
        e.w._mindbox_reset = () => {
          resetCalls++
          throw new Error('click-reset-boom')
        }
        e.ctrl.resetter.hidden = false
        try {
          e.ctrl.resetter.fire('click', {
            type: 'click',
            isTrusted: true,
            detail: 0,
            timeStamp: 100,
            stopPropagation() {},
            preventDefault() {},
          })
        } catch (err) {
          threw = err?.message ?? String(err)
        }
        const out = [resetCalls, threw, e.clearCalls(), e.boxEd.got.length]
        e.ctrl.dispose()
        return out
      }

      const expSuite = {
        basic: [true, true, ['hello', 0, 0], '', 2, 1, 4],
        dupRes: [1, 1],
        mix: [['/', 1], ['', 1], ['', 1]],
        guards: [['stay', 0, 0, 4], ['', 1, 1]],
      }
      check(
        'MindBox Create & Clear activation & Reset (Body & Page): Clear/Create/gap taps, duplicate-end single Enter via key_clear(), mixed releases, out-and-back, hold, focus swap, stale visible Clear guard, assistive click, composition, and Reset via _mindbox_reset (true/false/throw) with absence fallbacks',
        [
          runPairSuite(false),
          runPairSuite(true),
          [
            runResetSeam('reset-true'),
            runResetSeam('reset-false'),
            runResetSeam('reset-throw'),
            runResetSeam('nonempty'),
            runResetSeam('empty'),
            runResetSeam('throw'),
            runResetSeam('absent'),
            runResetClickThrow(),
          ],
        ],
        [
          expSuite,
          expSuite,
          [
            { resUndef: true, threw: null, resetCalls: 1, clearCalls: 0, selectors: [], order: ['reset-true'] },
            { resUndef: true, threw: null, resetCalls: 1, clearCalls: 0, selectors: [], order: ['reset-false'] },
            { resUndef: true, threw: 'reset-boom', resetCalls: 1, clearCalls: 0, selectors: [], order: ['reset-throw'] },
            { cleared: true, sentLen: 6, selectors: [], first: 'seam:nonempty' },
            { cleared: false, sentLen: 6, selectors: [], first: 'seam:empty' },
            { cleared: false, sentLen: 6, selectors: [], first: 'seam:throw' },
            { cleared: true, sentLen: 6, selectors: ['.header .editor .buttons > .button.clear'], first: 'dom-clear mousedown' },
            [1, 'click-reset-boom', 0, 0],
          ],
        ]
      )

      // 8f. Sitting five (Edit 3): hiding the page clears held keyboard contacts (down -> hide -> show -> up
      //     within 110 ms clears nothing and sends no Create in Body & Page), while a fresh tap after return works
      const hideClearsHeld = pageMode => {
        const e = mkFastEnv({ pageMode, hasClear: true })
        e.boxEd.value = 'keep'
        drive(e, [
          { t: 0, type: 'pointerdown', target: 'clear', pointerId: 1 },
          { t: 30, fn: () => { e.doc.visibilityState = 'hidden'; e.doc.fire('visibilitychange') } },
          { t: 60, fn: () => { e.doc.visibilityState = 'visible'; e.doc.fire('visibilitychange') } },
          { t: 100, type: 'pointerup', target: 'clear', pointerId: 1 },
          { t: 200, type: 'pointerdown', target: 'done', pointerId: 2 },
          { t: 230, fn: () => { e.doc.visibilityState = 'hidden'; e.doc.fire('visibilitychange') } },
          { t: 260, fn: () => { e.doc.visibilityState = 'visible'; e.doc.fire('visibilitychange') } },
          { t: 300, type: 'pointerup', target: 'done', pointerId: 2 },
        ])
        const afterHideUp = [e.boxEd.value, e.clearCalls(), e.boxEd.got.length]
        drive(e, [
          { t: 400, type: 'pointerdown', target: 'clear', pointerId: 3 },
          { t: 420, type: 'pointerup', target: 'clear', pointerId: 3 },
        ])
        const afterFresh = [e.boxEd.value, e.clearCalls()]
        e.ctrl.dispose()
        return [afterHideUp, afterFresh]
      }
      check(
        'page hide clears held keyboard contacts (Edit 3): down, hide, show, up within 110 ms sends nothing for Clear or Create (Body & Page), and a fresh tap afterward works',
        [hideClearsHeld(false), hideClearsHeld(true)],
        [
          [['keep', 0, 0], ['', 1]],
          [['keep', 0, 0], ['', 1]],
        ]
      )
    }

    // 9. Sitting six Part A: editor Done green (reusing shared create tint) and 12 px bar-swallowed
    //    separation gap across width classes; short widths (<160 px) drop ONLY the gap, never Done.
    {
      const edLayout = width => {
        const l = v1('key_buttons_keyboard_layout(__args, KEY_BUTTONS_KEYBOARD_EDITOR_ROW, KEY_BUTTONS_LOOK)', {
          width,
          height: 508,
          offsetLeft: 0,
          offsetTop: 0,
        })
        const last = l.kept[l.kept.length - 1]
        return {
          names: l.kept.map(k => k.name),
          spaced: l.spaced,
          doneApart: !!last?.apart,
          width: l.width,
          left: l.left,
          right: l.left + l.width,
        }
      }
      const ed8 = ['slash', 'underscore', 'hash', 'backtick', 'percent', 'outdent', 'indent', 'done']
      const ed7 = ['slash', 'underscore', 'hash', 'backtick', 'outdent', 'indent', 'done']
      const ed6 = ['slash', 'underscore', 'hash', 'outdent', 'indent', 'done']
      const ed5 = ['slash', 'underscore', 'outdent', 'indent', 'done']
      const ed4 = ['slash', 'outdent', 'indent', 'done']
      const ed3 = ['outdent', 'indent', 'done']

      // 1. Tint check: Done gets shared create green in item editors (Body & Page, seam on & off),
      //    no typing/indent key ever gets kbAction, MindBox without seam stays untinted, and
      //    MindBox with seam keeps red Clear + green Create plus unchanged.
      const inspectTint = (pageMode, hasClear) => {
        const e = mkFastEnv({ pageMode, hasClear })
        const readActions = () =>
          e.ctrl.keys.children
            .filter(b => !b.hidden)
            .map(b => [b.dataset.key, b.dataset.kbAction ?? null, b.dataset.kbApart ?? null])
        const boxActions = readActions()
        e.doc.activeElement = e.itemEd
        e.ctrl.show()
        const itemActions = readActions()
        const doneEl = e.btn('done')
        const itemDoneMeta = [doneEl.title, doneEl.innerHTML.includes('M3 8.5l3.5 3.5L13 4.5')]
        e.doc.activeElement = e.boxEd
        e.ctrl.show()
        const backBoxActions = readActions()
        e.ctrl.dispose()
        return { boxActions, itemActions, itemDoneMeta, backBoxActions }
      }
      const sharedCss = v1('key_buttons_css(KEY_BUTTONS_LOOK)')
      const singleTintLit = (sharedCss.match(/\.key-buttons\.keyboard[^\n]*#9f9/g) ?? []).length === 1
      const singleApartRule = (sharedCss.match(/\[data-kb-apart\]/g) ?? []).length === 1
      const expItemActs = [
        ['slash', null, null],
        ['underscore', null, null],
        ['hash', null, null],
        ['backtick', null, null],
        ['percent', null, null],
        ['outdent', null, null],
        ['indent', null, null],
        ['done', 'create', '1'],
      ]
      const expBoxWithActs = [
        ['slash', null, null],
        ['underscore', null, null],
        ['hash', null, null],
        ['backtick', null, null],
        ['percent', null, null],
        ['outdent', null, null],
        ['indent', null, null],
        ['clear', 'clear', '1'],
        ['done', 'create', null],
      ]
      const expBoxNoSeamActs = [
        ['slash', null, null],
        ['underscore', null, null],
        ['hash', null, null],
        ['backtick', null, null],
        ['percent', null, null],
        ['outdent', null, null],
        ['indent', null, null],
        ['done', null, null],
      ]
      const doneTitle = 'Done: save the item, or create from the box (Shift+Enter)'
      check(
        'editor Done tint (Sitting six, Part A): Done reuses shared create green in item editors (Body & Page, seam on & off), no other editor key tinted, MindBox with/without seam unchanged',
        [
          singleTintLit,
          singleApartRule,
          inspectTint(false, true),
          inspectTint(true, true),
          inspectTint(false, false),
          inspectTint(true, false),
        ],
        [
          true,
          true,
          { boxActions: expBoxWithActs, itemActions: expItemActs, itemDoneMeta: [doneTitle, true], backBoxActions: expBoxWithActs },
          { boxActions: expBoxWithActs, itemActions: expItemActs, itemDoneMeta: [doneTitle, true], backBoxActions: expBoxWithActs },
          { boxActions: expBoxNoSeamActs, itemActions: expItemActs, itemDoneMeta: [doneTitle, true], backBoxActions: expBoxNoSeamActs },
          { boxActions: expBoxNoSeamActs, itemActions: expItemActs, itemDoneMeta: [doneTitle, true], backBoxActions: expBoxNoSeamActs },
        ]
      )

      // 2. Gap & full width classes for item editor (430 down to 160), plus gap tap no-op on bar surface
      const runEditorGapTap = pageMode => {
        const e = mkFastEnv({ pageMode, hasClear: true })
        e.itemEd.value = 'draft'
        e.doc.activeElement = e.itemEd
        e.ctrl.show()
        // At 402 px with editor row: left=60, width=322 (right=382).
        // Align indent/done rects to the editor row: indent 297..335, 12 px gap 335..347, done 347..382.
        Object.assign(e.boxes.indent, { left: 297, right: 335, cx: 316 })
        Object.assign(e.boxes.done, { left: 347, right: 382, cx: 366 })
        const gapX = 341
        const gapHitIsBar = e.doc.elementFromPoint(gapX, 522) === e.ctrl.keys
        const doneHitIsBtn = e.doc.elementFromPoint(366, 522) === e.btn('done')
        drive(e, [
          { t: 0, type: 'pointerdown', target: e.ctrl.keys, x: gapX, y: 522, pointerId: 1 },
          { t: 20, type: 'pointerup', target: e.ctrl.keys, x: gapX, y: 522, pointerId: 1 },
        ])
        const eventsAfterGap = e.itemEd.got.length
        drive(e, [
          { t: 40, type: 'pointerdown', target: 'done', pointerId: 2 },
          { t: 60, type: 'pointerup', target: 'done', pointerId: 2 },
        ])
        const enterCount = e.itemEd.got.filter(ev => ev.type == 'keydown' && ev.key == 'Enter' && ev.shiftKey).length
        e.ctrl.dispose()
        return [gapHitIsBar, doneHitIsBtn, eventsAfterGap, enterCount]
      }
      check(
        'editor Done gap & width classes (Sitting six, Part A): 12 px bar-swallowed gap before Done at every fitting width (430..160) and gap tap does nothing while Done sends Shift+Enter (Body & Page)',
        [
          [430, 402, 390, 362, 361, 350, 349, 324, 323, 320, 312, 286, 274, 248, 236, 210, 198, 197, 160].map(edLayout),
          runEditorGapTap(false),
          runEditorGapTap(true),
        ],
        [
          [
            { names: ed8, spaced: true, doneApart: true, width: 322, left: 88, right: 410 },
            { names: ed8, spaced: true, doneApart: true, width: 322, left: 60, right: 382 },
            { names: ed8, spaced: true, doneApart: true, width: 322, left: 48, right: 370 },
            { names: ed8, spaced: true, doneApart: true, width: 322, left: 20, right: 342 },
            { names: ed8, spaced: false, doneApart: true, width: 310, left: 31, right: 341 },
            { names: ed8, spaced: false, doneApart: true, width: 310, left: 20, right: 330 },
            { names: ed7, spaced: true, doneApart: true, width: 284, left: 45, right: 329 },
            { names: ed7, spaced: true, doneApart: true, width: 284, left: 20, right: 304 },
            { names: ed7, spaced: false, doneApart: true, width: 272, left: 31, right: 303 },
            { names: ed7, spaced: false, doneApart: true, width: 272, left: 28, right: 300 },
            { names: ed7, spaced: false, doneApart: true, width: 272, left: 20, right: 292 },
            { names: ed6, spaced: true, doneApart: true, width: 246, left: 20, right: 266 },
            { names: ed6, spaced: false, doneApart: true, width: 234, left: 20, right: 254 },
            { names: ed5, spaced: true, doneApart: true, width: 208, left: 20, right: 228 },
            { names: ed5, spaced: false, doneApart: true, width: 196, left: 20, right: 216 },
            { names: ed4, spaced: true, doneApart: true, width: 170, left: 20, right: 190 },
            { names: ed4, spaced: false, doneApart: true, width: 158, left: 20, right: 178 },
            { names: ed3, spaced: true, doneApart: true, width: 120, left: 57, right: 177 },
            { names: ed3, spaced: true, doneApart: true, width: 120, left: 20, right: 140 },
          ],
          [true, true, 0, 1],
          [true, true, 0, 1],
        ]
      )

      // 3. Short widths (<160 px): Done must NEVER be dropped — ONLY the 12 px gap drops, while
      //    Done stays visible, green, tick, and right-aligned at W - edge; widening back to 160 restores gap.
      const runShortEditor = pageMode => {
        const e = mkFastEnv({ pageMode, hasClear: true })
        e.doc.activeElement = e.itemEd
        const at = w => {
          e.view.width = w
          e.ctrl.show()
          const vis = e.ctrl.keys.children.filter(b => !b.hidden).map(b => b.dataset.key)
          const dn = e.btn('done')
          return {
            vis,
            left: e.ctrl.keys.style.left,
            doneHidden: dn.hidden,
            doneApart: dn.dataset.kbApart ?? null,
            doneAction: dn.dataset.kbAction ?? null,
            doneTick: dn.innerHTML.includes('M3 8.5l3.5 3.5L13 4.5'),
          }
        }
        const res = [at(160), at(159), at(148), at(120), at(160)]
        e.ctrl.dispose()
        return res
      }
      check(
        'editor Done never dropped at short widths (Sitting six, Part A): below 160 px (159, 148, 120) drops only the 12 px gap while keeping Done visible, green, tick, and rightmost (Body & Page)',
        [
          [159, 148, 120].map(edLayout),
          runShortEditor(false),
          runShortEditor(true),
        ],
        [
          [
            { names: ed3, spaced: true, doneApart: false, width: 108, left: 31, right: 139 },
            { names: ed3, spaced: true, doneApart: false, width: 108, left: 20, right: 128 },
            { names: ed3, spaced: false, doneApart: false, width: 108, left: -8, right: 100 },
          ],
          [
            { vis: ed3, left: '20px', doneHidden: false, doneApart: '1', doneAction: 'create', doneTick: true },
            { vis: ed3, left: '31px', doneHidden: false, doneApart: null, doneAction: 'create', doneTick: true },
            { vis: ed3, left: '20px', doneHidden: false, doneApart: null, doneAction: 'create', doneTick: true },
            { vis: ed3, left: '-8px', doneHidden: false, doneApart: null, doneAction: 'create', doneTick: true },
            { vis: ed3, left: '20px', doneHidden: false, doneApart: '1', doneAction: 'create', doneTick: true },
          ],
          [
            { vis: ed3, left: '20px', doneHidden: false, doneApart: '1', doneAction: 'create', doneTick: true },
            { vis: ed3, left: '31px', doneHidden: false, doneApart: null, doneAction: 'create', doneTick: true },
            { vis: ed3, left: '20px', doneHidden: false, doneApart: null, doneAction: 'create', doneTick: true },
            { vis: ed3, left: '-8px', doneHidden: false, doneApart: null, doneAction: 'create', doneTick: true },
            { vis: ed3, left: '20px', doneHidden: false, doneApart: '1', doneAction: 'create', doneTick: true },
          ],
        ]
      )

      // ---- Item-editor Done mirrors Save (kb_done) ---------------------------------------------
      {
        const doneStateHelper = (() => {
          const items = {
            'item-1': { id: 'item-1', editing: true, saving: false, text: 'stored' },
            'item-save': { id: 'item-save', editing: true, saving: true, text: 'stored' },
            'item-closed': { id: 'item-closed', editing: false, saving: true, text: 'stored' },
            'alias': { id: 'other-id', editing: true, saving: false, text: 'stored' },
          }
          const ctx = vm.createContext({
            _this: { id: 'keys-id', deephash: 1, dispatch_task: () => ({}) },
            _item: k => items[k] ?? null,
          })
          vm.runInContext(code, ctx)
          const evalState = el => {
            ctx.__el = el
            return vm.runInContext('key_buttons_done_state(__el)', ctx)
          }
          const ta = (id, value) => ({ tagName: 'TEXTAREA', id, value })
          return [
            evalState(null),
            evalState({ tagName: 'INPUT', id: 'textarea-item-1', value: '' }),
            evalState(ta('textarea-mindbox', '')),
            evalState(ta('textarea-mindbox', ' \u200B ')),
            evalState(ta('textarea-item-1', '')),
            evalState(ta('textarea-item-1', '  \t\n\r ')),
            evalState(ta('textarea-item-1', '\u200B')),
            evalState(ta('textarea-item-1', ' \u200B\n ')),
            evalState(ta('textarea-item-1', 'x')),
            evalState(ta('textarea-item-1', '\u200Bx')),
            evalState(ta('textarea-item-save', '')),
            evalState(ta('textarea-item-save', ' \u200B ')),
            evalState(ta('textarea-item-save', 'x')),
            evalState(ta('textarea-item-closed', '')),
            evalState(ta('textarea-alias', '')),
          ]
        })()
        check(
          'editor Done helper (kb_done): key_buttons_done_state uses exact /[^\\s\\u200B]/ on focused item value and _item(id).saving, excludes MindBox and non-editing items',
          doneStateHelper,
          [
            { empty: false, dim: false },
            { empty: false, dim: false },
            { empty: false, dim: false },
            { empty: false, dim: false },
            { empty: true, dim: true },
            { empty: true, dim: true },
            { empty: true, dim: true },
            { empty: true, dim: true },
            { empty: false, dim: false },
            { empty: false, dim: false },
            { empty: true, dim: true },
            { empty: true, dim: true },
            { empty: false, dim: true },
            { empty: false, dim: false },
            { empty: false, dim: false },
          ]
        )

        const spyDoneWrites = btn => {
          let classWrites = 0
          let attrWrites = 0
          let cls = btn.className ?? ''
          Object.defineProperty(btn, 'className', {
            configurable: true,
            enumerable: true,
            get: () => cls,
            set: v => { classWrites++; cls = v },
          })
          const origSet = btn.setAttribute.bind(btn)
          const origRem = btn.removeAttribute.bind(btn)
          btn.setAttribute = (k, v) => {
            if (k == 'aria-disabled') attrWrites++
            return origSet(k, v)
          }
          btn.removeAttribute = k => {
            if (k == 'aria-disabled') attrWrites++
            return origRem(k)
          }
          return {
            counts: () => [classWrites, attrWrites],
            reset: () => { classWrites = 0; attrWrites = 0 },
          }
        }

        const runDoneParity = pageMode => {
          const e = mkFastEnv({ pageMode, hasClear: true })
          const dn = e.btn('done')
          const snap = () => [dn.classList.contains('dim'), dn.getAttribute('aria-disabled')]

          // 1. Empty item: dim + aria-disabled='true', inert on pointer, assistive & code activation
          e.doc.activeElement = e.itemEd
          e.itemEd.value = ''
          e.itemEd.selectionStart = e.itemEd.selectionEnd = 0
          e.ctrl.show()
          const emptyLook = snap()
          const md = e.dispatch('mousedown', dn, { clientX: 366, clientY: 522, button: 0 })
          drive(e, [
            { t: 0, type: 'pointerdown', target: 'done', pointerId: 1 },
            { t: 20, type: 'pointerup', target: 'done', pointerId: 1 },
            { t: 40, type: 'click', target: 'done', mode: 'assistive' },
            { t: 60, type: 'click', target: 'done', mode: 'code' },
          ])
          // Whitespace + U+200B also empty and inert on all three paths
          e.itemEd.value = ' \u200B\n\t '
          e.itemEd.selectionStart = 1
          e.itemEd.selectionEnd = 3
          e.dispatch('input', e.itemEd)
          const zwspLook = snap()
          drive(e, [
            { t: 80, type: 'pointerdown', target: 'done', pointerId: 2 },
            { t: 100, type: 'pointerup', target: 'done', pointerId: 2 },
            { t: 120, type: 'click', target: 'done', mode: 'assistive' },
            { t: 140, type: 'click', target: 'done', mode: 'code' },
          ])
          const emptyBlocked = [
            e.itemEd.got.length,
            e.warns.length,
            md.prevented,
            md.stopped,
            e.doc.activeElement === e.itemEd,
            e.itemEd.selectionStart,
            e.itemEd.selectionEnd,
          ]

          // 2. Mid-tap clear to whitespace + U+200B between pointerdown and pointerup (stale bright paint)
          e.itemEd.value = 'text'
          e.ctrl.show()
          const brightLook = snap()
          drive(e, [
            { t: 160, type: 'pointerdown', target: 'done', pointerId: 3 },
            { t: 170, fn: () => { e.itemEd.value = ' \u200B ' } },
            { t: 180, type: 'pointerup', target: 'done', pointerId: 3 },
          ])
          const midTapClear = [snap(), e.itemEd.got.length]

          // 3. Stale-paint Direction A: painted bright, silently emptied -> pointer, assistive & code all send 0
          e.itemEd.value = 'ready'
          e.ctrl.show()
          e.itemEd.value = '' // no input, no show, no tick
          const staleBrightLook = snap()
          drive(e, [
            { t: 200, type: 'pointerdown', target: 'done', pointerId: 4 },
            { t: 220, type: 'pointerup', target: 'done', pointerId: 4 },
            { t: 240, type: 'click', target: 'done', mode: 'assistive' },
            { t: 260, type: 'click', target: 'done', mode: 'code' },
          ])
          const staleBrightSent = e.itemEd.got.length

          // 4. Stale-paint Direction B: painted dim + aria-disabled, silently refilled -> pointer, assistive & code all send 4
          e.itemEd.value = ''
          e.ctrl.show()
          e.itemEd.value = 'refilled' // no input, no show, no tick
          const staleDimLook = snap()
          drive(e, [
            { t: 280, type: 'pointerdown', target: 'done', pointerId: 5 },
            { t: 300, type: 'pointerup', target: 'done', pointerId: 5 },
          ])
          const staleDimPtr = e.itemEd.got.length
          e.itemEd.got.length = 0
          drive(e, [{ t: 320, type: 'click', target: 'done', mode: 'assistive' }])
          const staleDimAssist = e.itemEd.got.length
          e.itemEd.got.length = 0
          drive(e, [{ t: 340, type: 'click', target: 'done', mode: 'code' }])
          const staleDimCode = e.itemEd.got.length
          e.itemEd.got.length = 0

          // 5. Empty while saving: dim + aria-disabled='true', inert
          e.item.saving = true
          e.itemEd.value = ''
          e.ctrl.show()
          const emptySavingLook = snap()
          drive(e, [
            { t: 360, type: 'pointerdown', target: 'done', pointerId: 6 },
            { t: 380, type: 'pointerup', target: 'done', pointerId: 6 },
            { t: 400, type: 'click', target: 'done', mode: 'assistive' },
          ])
          const emptySavingSent = e.itemEd.got.length

          // 6. Non-empty while saving: dim, NO aria-disabled, still sends Shift+Enter once (4 events)
          e.itemEd.value = 'keep saving'
          e.dispatch('input', e.itemEd)
          const nonemptySavingLook = snap()
          drive(e, [
            { t: 420, type: 'pointerdown', target: 'done', pointerId: 7 },
            { t: 440, type: 'pointerup', target: 'done', pointerId: 7 },
          ])
          const nonemptySavingSent = e.itemEd.got.length
          e.itemEd.got.length = 0
          e.item.saving = false

          // 7. Focused input immediate feedback: no show(), zero geometry reads, zero item scans, write-only-changed-state
          e.itemEd.value = 'hello'
          e.ctrl.show()
          const spy = spyDoneWrites(dn)
          let showCalls = 0
          const origShow = e.ctrl.show
          e.ctrl.show = (...a) => { showCalls++; return origShow(...a) }
          e.resetReads()
          e.resetScans()
          spy.reset()

          // Non-empty -> empty via focused input
          e.itemEd.value = ''
          e.dispatch('input', e.itemEd)
          const inToEmpty = [snap(), spy.counts(), showCalls, e.reads(), e.itemsScans()]
          spy.reset()

          // Still empty (whitespace + U+200B) -> 0 DOM writes
          e.itemEd.value = ' \u200B '
          e.dispatch('input', e.itemEd)
          const inStillEmpty = [snap(), spy.counts(), showCalls, e.reads(), e.itemsScans()]
          spy.reset()

          // Empty -> non-empty refill via focused input -> immediately bright and usable
          e.itemEd.value = 'a'
          e.dispatch('input', e.itemEd)
          const inToNonempty = [snap(), spy.counts(), showCalls, e.reads(), e.itemsScans()]
          spy.reset()

          // Still non-empty -> 0 DOM writes
          e.itemEd.value = 'ab'
          e.dispatch('input', e.itemEd)
          const inStillNonempty = [snap(), spy.counts(), showCalls, e.reads(), e.itemsScans()]
          spy.reset()

          // Unfocused input ignored (boxEd fires input while itemEd has focus and empty value)
          e.itemEd.value = ''
          e.dispatch('input', e.boxEd)
          const inUnfocused = [snap(), spy.counts()]
          e.itemEd.value = 'ab'
          spy.reset()

          // Refill control actually sends once
          drive(e, [
            { t: 460, type: 'pointerdown', target: 'done', pointerId: 8 },
            { t: 480, type: 'pointerup', target: 'done', pointerId: 8 },
          ])
          const refillSent = e.itemEd.got.length
          e.itemEd.got.length = 0

          // 8. Existing 200 ms tick recovery: save start, steady tick (0 writes), save completion,
          //    programmatic edits without input, zero geometry reads, zero item scans, no-op when hidden
          e.resetReads()
          e.resetScans()
          spy.reset()
          e.item.saving = true
          e.tick()
          const tickSaveOn = [snap(), spy.counts(), e.reads(), e.itemsScans()]
          spy.reset()
          e.tick()
          const tickSteady = [snap(), spy.counts(), e.reads(), e.itemsScans()]
          spy.reset()
          e.item.saving = false
          e.tick()
          const tickSaveOff = [snap(), spy.counts(), e.reads(), e.itemsScans()]
          spy.reset()
          e.itemEd.value = '\u200B'
          e.tick()
          const tickProgEmpty = [snap(), spy.counts(), e.reads(), e.itemsScans()]
          spy.reset()
          e.itemEd.value = 'back'
          e.tick()
          const tickProgRefill = [snap(), spy.counts(), e.reads(), e.itemsScans()]
          spy.reset()

          // Hidden keyboard row: tick does not touch DOM
          e.ctrl.show = origShow
          e.view.height = 874
          e.ctrl.show()
          const hiddenState = e.ctrl.keys.hidden
          e.itemEd.value = ''
          spy.reset()
          e.resetReads()
          e.tick()
          const tickHidden = [hiddenState, spy.counts(), e.reads()]
          e.view.height = 538
          e.ctrl.show()

          // 9. MindBox reuse: wide MindBox (icon switches to plus) resets .dim & aria-disabled and empty MindBox still sends 4
          e.itemEd.value = ''
          e.ctrl.show()
          const beforeBox = snap()
          e.doc.activeElement = e.boxEd
          e.boxEd.value = ''
          e.ctrl.show()
          const wideBoxLook = [snap(), dn.innerHTML.includes('M8 3.5v9M3.5 8h9')]
          drive(e, [
            { t: 500, type: 'pointerdown', target: 'done', pointerId: 9 },
            { t: 520, type: 'pointerup', target: 'done', pointerId: 9 },
          ])
          const wideBoxSent = e.boxEd.got.length

          const intervals = e.intervals()
          e.ctrl.dispose()
          const inputAfterDispose = (e.doc.listeners.input ?? []).length

          return {
            emptyLook,
            zwspLook,
            emptyBlocked,
            brightLook,
            midTapClear,
            staleBrightLook,
            staleBrightSent,
            staleDimLook,
            staleDimSent: [staleDimPtr, staleDimAssist, staleDimCode],
            emptySavingLook,
            emptySavingSent,
            nonemptySavingLook,
            nonemptySavingSent,
            inToEmpty,
            inStillEmpty,
            inToNonempty,
            inStillNonempty,
            inUnfocused,
            refillSent,
            tickSaveOn,
            tickSteady,
            tickSaveOff,
            tickProgEmpty,
            tickProgRefill,
            tickHidden,
            beforeBox,
            wideBoxLook,
            wideBoxSent,
            intervals,
            inputAfterDispose,
          }
        }

        // MindBox reuse when icon stays the tick (older app without _mindbox_clear, and narrow viewport 160 px)
        const runMindBoxSameIcon = (pageMode, hasClear, width) => {
          const e = mkFastEnv({ pageMode, hasClear })
          const dn = e.btn('done')
          e.view.width = width
          e.doc.activeElement = e.itemEd
          e.itemEd.value = ''
          e.ctrl.show()
          const onEmptyItem = [dn.classList.contains('dim'), dn.getAttribute('aria-disabled'), dn.innerHTML.includes('M3 8.5l3.5 3.5L13 4.5')]
          e.doc.activeElement = e.boxEd
          e.boxEd.value = ''
          e.ctrl.show()
          const onEmptyBox = [dn.classList.contains('dim'), dn.getAttribute('aria-disabled'), dn.innerHTML.includes('M3 8.5l3.5 3.5L13 4.5')]
          drive(e, [
            { t: 0, type: 'pointerdown', target: 'done', pointerId: 1 },
            { t: 20, type: 'pointerup', target: 'done', pointerId: 1 },
          ])
          const sent = e.boxEd.got.length
          e.ctrl.dispose()
          return { onEmptyItem, onEmptyBox, sent }
        }

        const expParity = {
          emptyLook: [true, 'true'],
          zwspLook: [true, 'true'],
          emptyBlocked: [0, 0, 1, 1, true, 1, 3],
          brightLook: [false, null],
          midTapClear: [[false, null], 0],
          staleBrightLook: [false, null],
          staleBrightSent: 0,
          staleDimLook: [true, 'true'],
          staleDimSent: [4, 4, 4],
          emptySavingLook: [true, 'true'],
          emptySavingSent: 0,
          nonemptySavingLook: [true, null],
          nonemptySavingSent: 4,
          inToEmpty: [[true, 'true'], [1, 1], 0, 0, 0],
          inStillEmpty: [[true, 'true'], [0, 0], 0, 0, 0],
          inToNonempty: [[false, null], [1, 1], 0, 0, 0],
          inStillNonempty: [[false, null], [0, 0], 0, 0, 0],
          inUnfocused: [[false, null], [0, 0]],
          refillSent: 4,
          tickSaveOn: [[true, null], [1, 0], 0, 0],
          tickSteady: [[true, null], [0, 0], 0, 0],
          tickSaveOff: [[false, null], [1, 0], 0, 0],
          tickProgEmpty: [[true, 'true'], [1, 1], 0, 0],
          tickProgRefill: [[false, null], [1, 1], 0, 0],
          tickHidden: [true, [0, 0], 0],
          beforeBox: [true, 'true'],
          wideBoxLook: [[false, null], true],
          wideBoxSent: 4,
          intervals: 1,
          inputAfterDispose: 0,
        }
        check(
          'editor Done Save parity (kb_done): empty dim+inert (pointer/assistive/code, U+200B, mid-tap clear), stale paint both ways, empty-saving vs nonempty-saving, input/tick zero-read write-only-changed, MindBox reset & dispose (Body & Page)',
          [
            runDoneParity(false),
            runDoneParity(true),
            runMindBoxSameIcon(false, false, 402),
            runMindBoxSameIcon(true, false, 402),
            runMindBoxSameIcon(false, true, 160),
            runMindBoxSameIcon(true, true, 160),
          ],
          [
            expParity,
            expParity,
            { onEmptyItem: [true, 'true', true], onEmptyBox: [false, null, true], sent: 4 },
            { onEmptyItem: [true, 'true', true], onEmptyBox: [false, null, true], sent: 4 },
            { onEmptyItem: [true, 'true', true], onEmptyBox: [false, null, true], sent: 4 },
            { onEmptyItem: [true, 'true', true], onEmptyBox: [false, null, true], sent: 4 },
          ]
        )
      }
    }
  }
  // ---- keys_next preview checks (Parts 1, 2, and 3; Sitting two) ----------------------------
  {
    const mkNextEnv = (opts = {}) => {
      let now = 200000
      let tid = 0
      let rafId = 0
      let inScrollDispatch = 0
      let scrollReads = 0
      const timers = new Map()
      const rafs = new Map()
      const microtasks = []
      const tasks = {}
      const warns = []
      const alerts = []
      const storageOps = []
      const rootProps = {}
      const raw = {}
      let natSh = opts.sh ?? 2725
      let hasFocus = true
      let modalOpen = !!opts.modalOpen
      let loadingOpen = false

      const trackProp = (obj, prop, init) => {
        let val = init
        Object.defineProperty(obj, prop, {
          configurable: true,
          enumerable: true,
          get() {
            if (inScrollDispatch > 0) scrollReads++
            return val
          },
          set(v) {
            val = v
          },
        })
      }
      const wrapScrollFire = node => {
        const origFire = node.fire.bind(node)
        node.fire = (type, more) => {
          if (type != 'scroll' && type != 'mindpage-jump' && type != 'popstate' && type != 'hashchange') return origFire(type, more)
          inScrollDispatch++
          try {
            return origFire(type, more)
          } finally {
            inScrollDispatch--
          }
        }
      }

      const root = Object.assign(new FakeNode('html'), {
        attrs: opts.pageMode ? { 'data-scroller': 'page' } : {},
        getAttribute(k) {
          return this.attrs[k] ?? null
        },
        dataset: raw,
        style: {
          setProperty(k, v) {
            rootProps[k] = v
          },
          removeProperty(k) {
            delete rootProps[k]
          },
          getPropertyValue(k) {
            return rootProps[k] ?? ''
          },
        },
      })
      trackProp(root, 'clientWidth', opts.w ?? 669)
      trackProp(root, 'clientHeight', opts.ch ?? (opts.ih ?? 931))
      Object.defineProperty(root, 'scrollHeight', {
        configurable: true,
        get() {
          if (inScrollDispatch > 0) scrollReads++
          if (raw.keyButtonsLift == 'placed') {
            const liftPx = parseFloat(rootProps['--key-buttons-lift'] || '0')
            return Math.max(natSh, root.clientHeight + liftPx)
          }
          return natSh
        },
        set(v) {
          natSh = v
        },
      })

      const scrollToSeen = []
      const origRootScrollTo = function (x, y) {
        scrollToSeen.push({ who: 'root', x, y, state: raw.keyButtonsLift ?? '', prop: rootProps['--key-buttons-lift'] ?? null })
      }
      const origRootScroll = function (x, y) {
        scrollToSeen.push({ who: 'rootScroll', x, y, state: raw.keyButtonsLift ?? '', prop: rootProps['--key-buttons-lift'] ?? null })
      }
      const origWinScrollTo = function (x, y) {
        scrollToSeen.push({ who: 'win', x, y, state: raw.keyButtonsLift ?? '', prop: rootProps['--key-buttons-lift'] ?? null })
      }
      const origWinScroll = function (x, y) {
        scrollToSeen.push({ who: 'winScroll', x, y, state: raw.keyButtonsLift ?? '', prop: rootProps['--key-buttons-lift'] ?? null })
      }
      class FakeElement {
        constructor(ownerDocument) {
          this.ownerDocument = ownerDocument
        }
        scrollIntoView(arg) {
          scrollToSeen.push({ who: 'siv', arg, state: raw.keyButtonsLift ?? '', prop: rootProps['--key-buttons-lift'] ?? null })
        }
      }
      const origSiv = FakeElement.prototype.scrollIntoView
      root.scrollTo = origRootScrollTo
      root.scroll = origRootScroll

      const itemsEl = Object.assign(new FakeNode('div'), {
        className: 'items',
        getBoundingClientRect: () => {
          if (inScrollDispatch > 0) scrollReads++
          return { height: natSh }
        },
      })
      const pDoc = Object.assign(new FakeNode('document'), {
        documentElement: root,
        scrollingElement: root,
        head: new FakeNode('head'),
        body: new FakeNode('body'),
        activeElement: null,
        visibilityState: 'visible',
        hasFocus: () => hasFocus,
        createElement: tag => new FakeNode(tag),
        createElementNS: (_ns, tag) => new FakeNode(tag),
        querySelector: sel => (sel == '.items' ? itemsEl : loadingOpen && sel.includes('.loading.visible') ? new FakeNode('div') : null),
      })
      const pView = new FakeNode('viewport')
      trackProp(pView, 'offsetLeft', 0)
      trackProp(pView, 'width', opts.vw ?? opts.w ?? 669)
      trackProp(pView, 'height', opts.vh ?? (opts.ih ?? 931))
      trackProp(pView, 'scale', opts.scale ?? 1)
      trackProp(pView, 'offsetTop', opts.p ?? 0)
      trackProp(pView, 'pageTop', opts.pt ?? 0)
      wrapScrollFire(pView)
      const pPtr = Object.assign(new FakeNode('media'), { matches: opts.coarse ?? true })
      const pWin = Object.assign(new FakeNode('window'), {
        visualViewport: pView,
        _focused: true,
        _scroller: () => root,
        location: { origin: 'https://olcan.com', reload: () => {} },
        matchMedia: q => (q == '(pointer: coarse)' ? pPtr : { matches: false }),
        _modal_visible: () => modalOpen,
        scrollTo: origWinScrollTo,
        scroll: origWinScroll,
        requestAnimationFrame: fn => {
          const id = ++rafId
          rafs.set(id, fn)
          return id
        },
        cancelAnimationFrame: id => {
          rafs.delete(id)
        },
        setTimeout: (fn, ms) => {
          const h = { id: ++tid, fn, at: now + (ms || 0), unref() {} }
          timers.set(h.id, h)
          return h
        },
        clearTimeout: h => {
          if (h) timers.delete(h.id)
        },
        setInterval: () => ({ unref() {} }),
        clearInterval: () => {},
      })
      trackProp(pWin, 'innerWidth', opts.w ?? 669)
      trackProp(pWin, 'innerHeight', opts.ih ?? 931)
      trackProp(pWin, 'scrollY', opts.sy ?? 0)
      wrapScrollFire(pWin)

      const mkField = (id, value = 'hello world') => {
        let selStart = 2
        let selEnd = 7
        const selWrites = []
        const f = Object.assign(boxed('textarea', id), {
          value,
          selectionDirection: 'forward',
          readOnly: false,
          disabled: false,
          offsetHeight: 24,
          scrollTop: 0,
          getBoundingClientRect: () => ({ top: 164.3, bottom: 208.3, height: 44, width: 300, left: 0, right: 300 }),
          blurCount: 0,
          focusCount: 0,
          selWrites,
          setSelectionRange(s, e, d) {
            selWrites.push(['setSelectionRange', s, e])
            selStart = s
            selEnd = e
            if (d !== undefined) this.selectionDirection = d
          },
          moveCaret(s, e) {
            selStart = s
            selEnd = e
          },
          blur() {
            this.blurCount++
            if (pDoc.activeElement === this) {
              pDoc.activeElement = pDoc.body
              pDoc.fire('focusout', { target: this, relatedTarget: null })
            }
          },
          focus() {
            this.focusCount++
            pDoc.activeElement = this
            pDoc.fire('focusin', { target: this })
          },
        })
        Object.defineProperty(f, 'selectionStart', {
          configurable: true,
          get: () => selStart,
          set: v => {
            selWrites.push(['selectionStart', v])
            selStart = v
          },
        })
        Object.defineProperty(f, 'selectionEnd', {
          configurable: true,
          get: () => selEnd,
          set: v => {
            selWrites.push(['selectionEnd', v])
            selEnd = v
          },
        })
        return f
      }

      const itemRec = { id: 'item-1', editing: true }
      const itemMap = { '#key_buttons': { id: 'keys-next' }, 'item-1': itemRec }
      const _this = {
        id: 'keys-next',
        deephash: 'next-1',
        _global_store: {},
        _local_store: {},
        save_global_store: () => storageOps.push('global'),
        save_local_store: () => storageOps.push('local'),
        dispatch_task(name, fn, delay, repeat) {
          tasks[name]?._on_cancel?.()
          if (tasks[name]?.timer) timers.delete(tasks[name].timer.id)
          const h = {
            id: ++tid,
            fn: () => {
              delete tasks[name]
              fn()
            },
            at: now + (delay || 0),
            unref() {},
          }
          timers.set(h.id, h)
          return (tasks[name] = { fn, delay, repeat, timer: h })
        },
      }
      const fakeStorage = name => ({
        getItem: k => { storageOps.push(`${name}:get:${k}`); return null },
        setItem: (k, v) => storageOps.push(`${name}:set:${k}=${v}`),
        removeItem: k => storageOps.push(`${name}:rm:${k}`),
      })
      const ctx = vm.createContext({
        _this,
        _item: ref => itemMap[ref] ?? null,
        document: pDoc,
        window: pWin,
        Element: FakeElement,
        KeyboardEvent: FakeKey,
        URL,
        Date: { now: () => now },
        performance: { now: () => now },
        setTimeout: pWin.setTimeout,
        clearTimeout: pWin.clearTimeout,
        setInterval: pWin.setInterval,
        clearInterval: pWin.clearInterval,
        queueMicrotask: fn => microtasks.push(fn),
        getComputedStyle: () => ({ visibility: 'visible' }),
        localStorage: fakeStorage('localStorage'),
        sessionStorage: fakeStorage('sessionStorage'),
        alert: msg => {
          if (opts.throwAlert) throw new Error('alert boom')
          alerts.push(msg)
        },
        console: { warn: m => warns.push(String(m)), error: m => warns.push('ERR:' + m), log() {} },
        ResizeObserver: class {
          observe() {}
          disconnect() {}
        },
      })
      vm.runInContext(opts.source ?? code, ctx)
      const ctrl = vm.runInContext('key_buttons_create()', ctx)
      const bar = ctrl.bar
      bar.getBoundingClientRect = () => {
        if (inScrollDispatch > 0) scrollReads++
        if (raw.keyButtonsLift == 'away') return { top: 0, bottom: 0, height: 0, width: 0, left: 0, right: 0 }
        if (raw.keyButtonsLift == 'placed') {
          const liftPx = parseFloat(rootProps['--key-buttons-lift'] || '0')
          const pt = pView.pageTop ?? pWin.scrollY
          const bottom = root.clientHeight - 6 + liftPx - pt
          return { top: bottom - 32, bottom, height: 32, width: 300, left: 300, right: 600 }
        }
        const bottom = pWin.innerHeight - 6 - Math.max(0, pView.offsetTop)
        return { top: bottom - 32, bottom, height: 32, width: 300, left: 300, right: 600 }
      }
      ctrl.keys.getBoundingClientRect = () => {
        if (inScrollDispatch > 0) scrollReads++
        return { top: 0, bottom: 32, height: 32, width: 300, left: 0, right: 300 }
      }
      if (opts.pageMode) ctrl.show()

      const advance = ms => {
        const end = now + ms
        while (true) {
          let next = null
          for (const h of timers.values()) {
            if (h.at <= end && (!next || h.at < next.at || (h.at == next.at && h.id < next.id))) next = h
          }
          if (!next) break
          timers.delete(next.id)
          now = next.at
          next.fn()
        }
        now = end
      }
      const flushRaf = () => {
        const batch = [...rafs.entries()]
        rafs.clear()
        for (const [, fn] of batch) fn(now)
      }
      const flushMicrotasks = () => {
        while (microtasks.length) microtasks.shift()()
      }
      const callScrollTo = (x, y) => {
        inScrollDispatch++
        try {
          return root.scrollTo(x, y)
        } finally {
          inScrollDispatch--
        }
      }
      return {
        ctx, ctrl, root, pDoc, pWin, pView, pPtr, raw, rootProps, timers, rafs, microtasks, warns, alerts, storageOps,
        scrollToSeen, FakeElement, origRootScrollTo, origRootScroll, origWinScrollTo, origWinScroll, origSiv,
        state: () => raw.keyButtonsLift ?? '',
        prop: () => rootProps['--key-buttons-lift'] ?? null,
        scrollReads: () => scrollReads,
        resetScrollReads: () => { scrollReads = 0 },
        setModal: v => { modalOpen = !!v },
        setLoading: v => { loadingOpen = !!v },
        setHasFocus: v => { hasFocus = !!v },
        itemRec,
        callScrollTo, flushMicrotasks,
        mkField, advance, flushRaf,
      }
    }

    // Part 1a: Wrapper-free early hiding — item never wraps scroller/window/Element.prototype;
    //          app-emitted `mindpage-jump` and history/hash events hide synchronously with zero geometry reads
    {
      const e = mkNextEnv({ pageMode: true, p: 469, pt: 600, sy: 600, vh: 462 })
      e.pWin.fire('scroll')
      e.advance(0)
      e.advance(400)
      const placedBefore = [e.state(), e.prop()]

      // Nothing is wrapped: scroller.scrollTo/scroll, window.scrollTo/scroll, Element.prototype.scrollIntoView stay untouched
      const untouchedDuringActive = [
        e.root.scrollTo === e.origRootScrollTo,
        e.root.scroll === e.origRootScroll,
        e.pWin.scrollTo === e.origWinScrollTo,
        e.pWin.scroll === e.origWinScroll,
        e.FakeElement.prototype.scrollIntoView === e.origSiv,
      ]

      // 1. Direct silent scroller.scrollTo (e.g. padding/header compensation) does NOT hide the placed toolbar
      e.scrollToSeen.length = 0
      e.resetScrollReads()
      e.callScrollTo(0, 600)
      const silentCall = [e.scrollToSeen[0].state, e.state(), e.scrollReads()]

      // 2. App-emitted `mindpage-jump` before native scrollTo hides synchronously BEFORE native write with zero reads
      e.scrollToSeen.length = 0
      e.resetScrollReads()
      e.pWin.fire('mindpage-jump')
      e.callScrollTo(0, 200)
      const seenRoot = e.scrollToSeen[0]
      const stateAfterRootCall = e.state()
      e.pView.pageTop = 200
      e.pWin.scrollY = 200
      e.pWin.fire('scroll')
      const readsInScroll = e.scrollReads()
      e.advance(0)
      e.advance(400)
      const placedAfterRoot = [e.state(), e.prop()]

      // 3. Unrelated Element.scrollIntoView does NOT hide the placed toolbar
      const ownEl = new e.FakeElement(e.pDoc)
      ownEl.scrollIntoView({ block: 'start' })
      const stateAfterSiv = e.state()

      // 4. popstate and hashchange hide placed toolbar synchronously with zero geometry reads and return cleanly
      e.resetScrollReads()
      e.pWin.fire('popstate')
      const popReads = e.scrollReads()
      const stateOnPop = e.state()
      e.advance(400)
      const placedAfterPop = e.state()
      e.resetScrollReads()
      e.pWin.fire('hashchange')
      const hashReads = e.scrollReads()
      const stateOnHash = e.state()
      e.advance(400)
      const placedAfterHash = e.state()

      // 5. Eligible prone fixed toolbar (came from placed without resize) IS hidden by `mindpage-jump` with zero reads and recovers at 400 ms
      e.pView.offsetTop = 0
      e.pView.pageTop = 0
      e.pWin.scrollY = 0
      e.pWin.fire('scroll')
      e.advance(0)
      e.advance(400)
      const fixedBefore = e.state()
      e.resetScrollReads()
      e.pWin.fire('mindpage-jump')
      const fixedAfterEvent = e.state()
      const fixedReads = e.scrollReads()
      e.advance(400)
      const fixedRecovered = e.state()

      // 6. Dispose removes mindpage-jump/popstate/hashchange listeners and keeps scroller.scrollTo untouched
      e.ctrl.dispose()
      const restored = [
        e.root.scrollTo === e.origRootScrollTo,
        (e.pWin.listeners['mindpage-jump'] ?? []).length,
        (e.pWin.listeners.popstate ?? []).length,
        (e.pWin.listeners.hashchange ?? []).length,
      ]

      check(
        'page lift early jump hiding: leaves scroller/window/Element.prototype unwrapped, keeps silent scrollTo untouched, hides placed and eligible prone-fixed toolbar synchronously on mindpage-jump/popstate/hashchange with zero geometry reads, and cleans up on dispose',
        [
          placedBefore,
          untouchedDuringActive,
          silentCall,
          [seenRoot.state, seenRoot.prop, stateAfterRootCall, readsInScroll],
          placedAfterRoot,
          stateAfterSiv,
          [stateOnPop, popReads, placedAfterPop, stateOnHash, hashReads, placedAfterHash],
          [fixedBefore, fixedAfterEvent, fixedReads, fixedRecovered],
          restored,
        ],
        [
          ['placed', '600px'],
          [true, true, true, true, true],
          ['placed', 'placed', 0],
          ['away', null, 'away', 0],
          ['placed', '200px'],
          'placed',
          ['away', 0, 'placed', 'away', 0, 'placed'],
          ['', 'away', 0, ''],
          [true, 0, 0, 0],
        ]
      )
    }

    // Part 1b: Already-visible target / no-op jump with ZERO scroll events never stays hidden
    {
      const e = mkNextEnv({ pageMode: true, p: 469, pt: 600, sy: 600, vh: 462 })
      e.pWin.fire('scroll')
      e.advance(0)
      e.advance(400)
      const skippedScroll = [e.state(), e.prop()]

      // No-op mindpage-jump with ZERO scroll events: hides immediately, returns to placed at 400 ms
      e.pWin.fire('mindpage-jump')
      const noopEventImmediate = e.state()
      e.advance(249)
      const noopEventAt249 = e.state()
      e.advance(151)
      const noopEventReturned = [e.state(), e.prop()]

      // No-op popstate with ZERO scroll events: hides immediately, returns to placed at 400 ms
      e.pWin.fire('popstate')
      const noopPopImmediate = e.state()
      e.advance(400)
      const noopPopReturned = [e.state(), e.prop()]

      e.ctrl.dispose()
      check(
        'page lift jump with no scroll (already-visible target): placed toolbar hidden by no-op mindpage-jump / popstate returns to placed at rest with zero scroll events, and untouched when silent',
        [
          skippedScroll,
          [noopEventImmediate, noopEventAt249, noopEventReturned],
          [noopPopImmediate, noopPopReturned],
        ],
        [
          ['placed', '600px'],
          ['away', 'away', ['placed', '600px']],
          ['away', ['placed', '600px']],
        ]
      )
    }

    // Part 1c: Reviewer Hold 1 replay — active toolbar press preserved across no-op mindpage-jump, popstate & hashchange,
    //          active touch preserves placed state, while actual scroll movement still cancels press
    {
      const runPressReplay = trigger => {
        const e = mkNextEnv({ pageMode: true, p: 469, pt: 600, sy: 600, vh: 462 })
        e.pWin.fire('scroll')
        e.advance(0)
        e.advance(400)
        const topBtn = e.ctrl.bar.children.find(b => b.dataset.key == 'top')
        topBtn.getBoundingClientRect = () => ({ left: 100, right: 132, top: 893, bottom: 925, width: 32, height: 32 })
        e.pDoc.body.got.length = 0
        e.pDoc.fire('pointerdown', {
          target: topBtn,
          clientX: 116,
          clientY: 909,
          pointerType: 'touch',
          isPrimary: true,
        })
        e.advance(30)
        if (trigger == 'event') e.pWin.fire('mindpage-jump')
        else if (trigger == 'popstate') e.pWin.fire('popstate')
        else if (trigger == 'hashchange') e.pWin.fire('hashchange')
        else if (trigger == 'real_scroll' || trigger == 'real_scroll_blur' || trigger == 'real_scroll_hide' || trigger == 'real_scroll_put') {
          if (trigger == 'real_scroll_blur') {
            e.setHasFocus(false)
            e.pWin.fire('blur')
            e.setHasFocus(true)
            e.pWin.fire('focus')
          } else if (trigger == 'real_scroll_hide') {
            e.pDoc.visibilityState = 'hidden'
            e.pDoc.fire('visibilitychange')
            e.pDoc.visibilityState = 'visible'
            e.pDoc.fire('visibilitychange')
          } else if (trigger == 'real_scroll_put') {
            e.pWin._focused = false
            e.pWin.fire('focus')
            e.advance(60)
            e.pWin._focused = true
            e.pWin.fire('focus')
            e.advance(60)
          }
          e.pView.pageTop = 650
          e.pWin.scrollY = 650
          e.pWin.fire('scroll')
        }
        e.advance(15)
        const midState = e.state()
        e.pDoc.fire('pointerup', {
          target: topBtn,
          clientX: 116,
          clientY: 909,
          pointerType: 'touch',
          isPrimary: true,
        })
        topBtn.fire('click', { detail: 1, pointerType: 'touch' })
        const sent = e.pDoc.body.got.length
        e.ctrl.dispose()
        return [midState, sent]
      }
      // Active touch on page also blocks lift_jump hiding
      const eTouch = mkNextEnv({ pageMode: true, p: 469, pt: 600, sy: 600, vh: 462 })
      eTouch.pWin.fire('scroll')
      eTouch.advance(0)
      eTouch.advance(400)
      eTouch.pDoc.fire('touchstart', { target: eTouch.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
      eTouch.pWin.fire('mindpage-jump')
      const stateDuringTouch = eTouch.state()
      eTouch.pDoc.fire('touchend', { target: eTouch.pDoc.body, touches: [] })
      eTouch.ctrl.dispose()

      check(
        'page lift jump preserves active toolbar press: no-op mindpage-jump, popstate & hashchange during pressed Top keep placed & deliver all 6 shortcut events, page touch blocks jump hide, and real scroll (uninterrupted or after blur/hide/put-away) cancels press with 0 events',
        [
          runPressReplay('event'),
          runPressReplay('popstate'),
          runPressReplay('hashchange'),
          runPressReplay('real_scroll'),
          runPressReplay('real_scroll_blur')[1],
          runPressReplay('real_scroll_hide')[1],
          runPressReplay('real_scroll_put')[1],
          stateDuringTouch,
        ],
        [['placed', 6], ['placed', 6], ['placed', 6], ['away', 0], 0, 0, 0, 'placed']
      )
    }

    // Part 1d (Sitting three): `mindpage-jump` window event shares `lift_jump` handler with the
    // scroller wrapper — hides a placed toolbar synchronously with zero geometry reads, recovers
    // cleanly after a no-op jump with zero scroll events, preserves active toolbar press & touch,
    // ignores fixed / Body mode, and removes its listener on dispose.
    {
      const e = mkNextEnv({ pageMode: true, p: 469, pt: 600, sy: 600, vh: 462 })
      e.pWin.fire('scroll')
      e.advance(0)
      e.advance(400)
      const placedBefore = [e.state(), e.prop()]

      // 1. Dispatched `mindpage-jump` hides placed toolbar synchronously with zero scroll reads,
      //    and returns placed at new position after scroll + rest
      e.resetScrollReads()
      e.pWin.fire('mindpage-jump')
      const afterJumpEvent = [e.state(), e.prop(), e.scrollReads()]
      e.pView.pageTop = 180
      e.pWin.scrollY = 180
      e.pWin.fire('scroll')
      const readsInScroll = e.scrollReads()
      e.advance(0)
      e.advance(400)
      const placedAfterJump = [e.state(), e.prop()]

      // 2. No-op `mindpage-jump` (e.g. local row click on an already-in-view note) hides with
      //    zero synchronous geometry reads and returns cleanly to placed at 400 ms with zero scroll events
      e.resetScrollReads()
      e.pWin.fire('mindpage-jump')
      const noopImmediate = [e.state(), e.scrollReads()]
      e.advance(249)
      const noopAt249 = e.state()
      e.advance(151)
      const noopReturned = [e.state(), e.prop()]

      // 3. Active toolbar press & active touch block `mindpage-jump` (no cancelled press)
      const topBtn = e.ctrl.bar.children.find(b => b.dataset.key == 'top')
      topBtn.getBoundingClientRect = () => ({ left: 100, right: 132, top: 893, bottom: 925, width: 32, height: 32 })
      e.pDoc.body.got.length = 0
      e.pDoc.fire('pointerdown', {
        target: topBtn,
        clientX: 116,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      e.advance(30)
      e.pWin.fire('mindpage-jump')
      const duringPress = e.state()
      e.pDoc.fire('pointerup', {
        target: topBtn,
        clientX: 116,
        clientY: 909,
        pointerType: 'touch',
        isPrimary: true,
      })
      topBtn.fire('click', { detail: 1, pointerType: 'touch' })
      const pressSent = e.pDoc.body.got.length

      e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
      e.pWin.fire('mindpage-jump')
      const duringTouch = e.state()
      e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })

      // 4. Eligible prone fixed toolbar (came from placed without resize) IS hidden by `mindpage-jump` and recovers at 400 ms
      e.pView.offsetTop = 0
      e.pView.pageTop = 0
      e.pWin.scrollY = 0
      e.pWin.fire('scroll')
      e.advance(0)
      e.advance(400)
      const fixedBefore = e.state()
      e.resetScrollReads()
      e.pWin.fire('mindpage-jump')
      const fixedAfter = e.state()
      const fixedReads = e.scrollReads()
      e.advance(400)
      const fixedRecovered = e.state()

      // 5. Dispose removes `mindpage-jump` listener cleanly
      e.ctrl.dispose()
      const listenersAfterDispose = (e.pWin.listeners['mindpage-jump'] ?? []).length

      // 6. Body mode (old layout) never attaches a `mindpage-jump` listener and dispatching
      //    `mindpage-jump` does nothing (zero geometry reads, bar stays visible, no lift state)
      const eBody = mkNextEnv({ pageMode: false, p: 469, pt: 600, sy: 600, vh: 462 })
      const bodyListeners = (eBody.pWin.listeners['mindpage-jump'] ?? []).length
      eBody.resetScrollReads()
      eBody.pWin.fire('mindpage-jump')
      const bodyAfterJump = [bodyListeners, eBody.scrollReads(), eBody.state(), eBody.ctrl.bar.hidden]
      eBody.ctrl.dispose()

      check(
        'page lift mindpage-jump event: hides placed and eligible prone-fixed toolbar synchronously with zero reads, recovers cleanly on no-op jump, preserves active press & touch, ignores Body mode (dispatch is a no-op), and cleans up on dispose',
        [
          placedBefore,
          afterJumpEvent,
          [readsInScroll, placedAfterJump],
          [noopImmediate, noopAt249, noopReturned],
          [duringPress, pressSent, duringTouch],
          [fixedBefore, fixedAfter, fixedReads, fixedRecovered],
          [listenersAfterDispose, bodyAfterJump],
        ],
        [
          ['placed', '600px'],
          ['away', null, 0],
          [0, ['placed', '180px']],
          [['away', 0], 'away', ['placed', '180px']],
          ['placed', 6, 'placed'],
          ['', 'away', 0, ''],
          [0, [0, 0, '', false]],
        ]
      )
    }

    // Part G1 (Sitting ten, Feedback 26): guarded hiding from eligible prone fixed on jump event
    // and wrapped scroller.scrollTo, exact 399/400 ms no-op recovery, 300 ms movement restarting
    // settlement, wrapper geometry count, and all negative/guard controls.
    {
      const mkProneFixed = () => {
        const e = mkNextEnv({ pageMode: true, p: 469, pt: 600, sy: 600, vh: 462 })
        e.pWin.fire('scroll')
        e.advance(0)
        e.advance(400)
        e.pView.offsetTop = 0
        e.pView.pageTop = 0
        e.pWin.scrollY = 0
        e.pWin.fire('scroll')
        e.advance(0)
        e.advance(400)
        return e
      }

      // 1. Immediate hiding at mindpage-jump and popstate with zero geometry reads, exact
      //    399/400 ms no-op recovery, and silent direct scrollTo leaves eligible prone fixed untouched
      const eNoop = mkProneFixed()
      const startState = eNoop.state()
      eNoop.scrollToSeen.length = 0
      eNoop.resetScrollReads()
      eNoop.callScrollTo(0, 120)
      const silentFixed = [eNoop.scrollToSeen[0]?.state ?? null, eNoop.state(), eNoop.scrollReads()]

      eNoop.resetScrollReads()
      eNoop.pWin.fire('mindpage-jump')
      const evImm = [eNoop.state(), eNoop.scrollReads()]
      eNoop.advance(399)
      const evAt399 = eNoop.state()
      eNoop.advance(1)
      const evAt400 = eNoop.state()

      eNoop.resetScrollReads()
      eNoop.pWin.fire('popstate')
      const popImm = [eNoop.state(), eNoop.scrollReads()]
      eNoop.advance(399)
      const popAt399 = eNoop.state()
      eNoop.advance(1)
      const popAt400 = eNoop.state()
      eNoop.ctrl.dispose()

      // 2. Movement at 300 ms restarts settlement (both to placed and back to fixed)
      const eMove = mkProneFixed()
      eMove.pWin.fire('mindpage-jump')
      eMove.advance(300)
      eMove.pView.offsetTop = 469
      eMove.pView.pageTop = 1541
      eMove.pWin.scrollY = 1541
      eMove.pWin.fire('scroll')
      eMove.advance(0)
      eMove.advance(100) // t=400: old no-op deadline must not settle yet
      const moveAt400 = eMove.state()
      eMove.advance(299) // t=699: 399 ms after 300 ms movement
      const moveAt699 = eMove.state()
      eMove.advance(1) // t=700: 400 ms after 300 ms movement -> placed
      const moveAt700 = [eMove.state(), eMove.prop()]
      eMove.ctrl.dispose()

      check(
        'page lift G1 prone-fixed jump hiding & settlement: silent direct scrollTo untouched, immediate hide at mindpage-jump and popstate with zero geometry reads, 399/400 ms no-op recovery, and 300 ms movement restarting settlement',
        [
          startState,
          silentFixed,
          [evImm, evAt399, evAt400],
          [popImm, popAt399, popAt400],
          [moveAt400, moveAt699, moveAt700],
        ],
        [
          '',
          ['', '', 0],
          [['away', 0], 'away', ''],
          [['away', 0], 'away', ''],
          ['away', 'away', ['placed', '1541px']],
        ]
      )

      // 3. Negative and guard controls: fresh fixed, resize-cleared fixed, placed->fixed ineligible,
      //    fixed->fixed ineligible (invalid viewport & Talker sheet), live modal/sheet/loader before
      //    polling, held Top delivering 6 events, active touch, zoom, typing, and Body mode
      // 3a. Fresh fixed (never lifted) — both initial and after p=0 scroll (fixedEligible=true, prone=false)
      const eFresh = mkNextEnv({ pageMode: true, p: 0, pt: 0, sy: 0, vh: 931 })
      eFresh.pWin.fire('mindpage-jump')
      const freshInitEv = eFresh.state()
      eFresh.callScrollTo(0, 50)
      const freshInitWrap = eFresh.state()
      eFresh.pView.pageTop = 50
      eFresh.pWin.scrollY = 50
      eFresh.pWin.fire('scroll')
      eFresh.advance(0)
      eFresh.pWin.fire('mindpage-jump')
      const freshScrollEv = eFresh.state()
      eFresh.callScrollTo(0, 80)
      const freshScrollWrap = eFresh.state()
      eFresh.ctrl.dispose()

      // 3b. Resize-cleared fixed (prone cleared after resize + rest at p=0, fixedEligible=true)
      const eResized = mkNextEnv({ pageMode: true, p: 469, pt: 600, sy: 600, vh: 462 })
      eResized.pWin.fire('scroll')
      eResized.advance(0)
      eResized.advance(400)
      eResized.pView.offsetTop = 0
      eResized.pView.pageTop = 0
      eResized.pWin.scrollY = 0
      eResized.pWin.fire('resize')
      eResized.advance(400)
      const resizedBefore = eResized.state()
      eResized.pWin.fire('mindpage-jump')
      const resizedEv = eResized.state()
      eResized.callScrollTo(0, 50)
      const resizedWrap = eResized.state()
      eResized.ctrl.dispose()

      // 3c. Ineligible fixed from placed->fixed transition (!base invalid viewport while placed, then restored)
      const eInelig = mkNextEnv({ pageMode: true, p: 469, pt: 600, sy: 600, vh: 462 })
      eInelig.pWin.fire('scroll')
      eInelig.advance(0)
      eInelig.advance(400)
      eInelig.root.clientWidth = 700
      eInelig.pWin.fire('scroll')
      eInelig.advance(0)
      eInelig.root.clientWidth = 669
      const ineligBefore = eInelig.state()
      eInelig.pWin.fire('mindpage-jump')
      const ineligEv = eInelig.state()
      eInelig.callScrollTo(0, 100)
      const ineligWrap = eInelig.state()
      eInelig.ctrl.dispose()

      // 3d. Fixed-to-fixed clearing of fixedEligible (invalid viewport and Talker sheet while already fixed)
      const eF2fBase = mkProneFixed()
      eF2fBase.root.clientWidth = 700
      eF2fBase.pWin.fire('scroll')
      eF2fBase.advance(0)
      eF2fBase.root.clientWidth = 669
      eF2fBase.pWin.fire('mindpage-jump')
      const f2fBaseEv = eF2fBase.state()
      eF2fBase.callScrollTo(0, 100)
      const f2fBaseWrap = eF2fBase.state()
      eF2fBase.ctrl.dispose()

      const eF2fSheet = mkProneFixed()
      eF2fSheet.ctrl.pill_sheet = true
      eF2fSheet.pDoc.fire('visibilitychange')
      eF2fSheet.ctrl.pill_sheet = false
      eF2fSheet.pWin.fire('mindpage-jump')
      const f2fSheetEv = eF2fSheet.state()
      eF2fSheet.callScrollTo(0, 100)
      const f2fSheetWrap = eF2fSheet.state()
      eF2fSheet.ctrl.dispose()

      // 3e. Live block checks BEFORE polling: modal, Talker sheet, and blocking loader
      const eBlk = mkProneFixed()
      eBlk.setModal(true)
      eBlk.pWin.fire('mindpage-jump')
      const blkModalEv = eBlk.state()
      eBlk.callScrollTo(0, 100)
      const blkModalWrap = eBlk.state()
      eBlk.setModal(false)
      eBlk.ctrl.pill_sheet = true
      eBlk.pWin.fire('mindpage-jump')
      const blkSheetEv = eBlk.state()
      eBlk.callScrollTo(0, 100)
      const blkSheetWrap = eBlk.state()
      eBlk.ctrl.pill_sheet = false
      eBlk.setLoading(true)
      eBlk.pWin.fire('mindpage-jump')
      const blkLoadEv = eBlk.state()
      eBlk.ctrl.dispose()

      // 3f. Held Top button from eligible prone fixed delivers all 6 shortcut events across event & scrollTo
      const runFixedTop = trig => {
        const e = mkProneFixed()
        const topBtn = e.ctrl.bar.children.find(b => b.dataset.key == 'top')
        topBtn.getBoundingClientRect = () => ({ left: 100, right: 132, top: 893, bottom: 925, width: 32, height: 32 })
        e.pDoc.body.got.length = 0
        e.pDoc.fire('pointerdown', {
          target: topBtn,
          clientX: 116,
          clientY: 909,
          pointerType: 'touch',
          isPrimary: true,
        })
        e.advance(30)
        if (trig == 'ev') e.pWin.fire('mindpage-jump')
        else e.pWin.fire('popstate')
        const mid = e.state()
        e.pDoc.fire('pointerup', {
          target: topBtn,
          clientX: 116,
          clientY: 909,
          pointerType: 'touch',
          isPrimary: true,
        })
        topBtn.fire('click', { detail: 1, pointerType: 'touch' })
        const sent = e.pDoc.body.got.length
        e.ctrl.dispose()
        return [mid, sent]
      }

      // 3g. Active touch from eligible prone fixed blocks hide
      const eTouchFixed = mkProneFixed()
      eTouchFixed.pDoc.fire('touchstart', { target: eTouchFixed.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
      eTouchFixed.pWin.fire('mindpage-jump')
      const touchFixedEv = eTouchFixed.state()
      eTouchFixed.callScrollTo(0, 100)
      const touchFixedWrap = eTouchFixed.state()
      eTouchFixed.pDoc.fire('touchend', { target: eTouchFixed.pDoc.body, touches: [] })
      eTouchFixed.ctrl.dispose()

      // 3h. Zoom and typing holds already away stay untouched
      const eZoom = mkProneFixed()
      eZoom.pView.scale = 1.5
      eZoom.pView.fire('resize')
      const zoomBefore = eZoom.state()
      eZoom.pWin.fire('mindpage-jump')
      eZoom.callScrollTo(0, 100)
      eZoom.advance(400)
      const zoomAfter = eZoom.state()
      eZoom.ctrl.dispose()

      const eType = mkProneFixed()
      const edType = eType.mkField('textarea-item-1')
      eType.pView.height = 462
      edType.focus()
      const typeBefore = [eType.ctrl.shown, eType.state()]
      eType.pWin.fire('mindpage-jump')
      eType.callScrollTo(0, 100)
      eType.advance(400)
      const typeAfter = [eType.ctrl.shown, eType.state()]
      eType.ctrl.dispose()

      // 3i. Body mode (old layout): installs neither listener nor wrapper; emitting F is a no-op
      const eBody2 = mkNextEnv({ pageMode: false, p: 469, pt: 600, sy: 600, vh: 462 })
      const bodySetup = [
        eBody2.root.scrollTo === eBody2.origRootScrollTo,
        (eBody2.pWin.listeners['mindpage-jump'] ?? []).length,
        (eBody2.pWin.listeners.popstate ?? []).length,
        (eBody2.pWin.listeners.hashchange ?? []).length,
      ]
      eBody2.resetScrollReads()
      eBody2.pWin.fire('mindpage-jump')
      eBody2.callScrollTo(0, 200)
      eBody2.flushMicrotasks()
      const bodyAct = [
        eBody2.scrollReads(),
        eBody2.state(),
        eBody2.ctrl.bar.hidden,
        eBody2.warns.length,
      ]
      eBody2.ctrl.dispose()

      check(
        'page lift G1 prone-fixed guards & Body control: refuses fresh, resize-cleared, ineligible (placed->fixed and fixed->fixed), live modal/sheet/loader, held Top (6 events), active touch, zoom, typing, and Body installs neither listener nor wrapper',
        [
          [freshInitEv, freshInitWrap, freshScrollEv, freshScrollWrap],
          [resizedBefore, resizedEv, resizedWrap],
          [ineligBefore, ineligEv, ineligWrap],
          [f2fBaseEv, f2fBaseWrap, f2fSheetEv, f2fSheetWrap],
          [blkModalEv, blkModalWrap, blkSheetEv, blkSheetWrap, blkLoadEv],
          [runFixedTop('ev'), runFixedTop('pop')],
          [touchFixedEv, touchFixedWrap],
          [zoomBefore, zoomAfter],
          [typeBefore, typeAfter],
          [bodySetup, bodyAct],
        ],
        [
          ['', '', '', ''],
          ['', '', ''],
          ['', '', ''],
          ['', '', '', ''],
          ['', '', '', '', ''],
          [['', 6], ['', 6]],
          ['', ''],
          ['away', 'away'],
          [['keyboard', 'away'], ['keyboard', 'away']],
          [[true, 0, 0, 0], [0, '', false, 0]],
        ]
      )
    }


    // Plain width-change turn rule (always on, fake clock, Body & Page)
    {
      const setSize = (e, w, ih, vh, scale = 1, fireWin = true, fireView = true) => {
        e.pWin.innerWidth = w
        e.pWin.innerHeight = ih
        e.root.clientWidth = w
        e.root.clientHeight = ih
        e.pView.width = w
        e.pView.height = vh
        e.pView.scale = scale
        if (fireWin) e.pWin.fire('resize')
        if (fireView) e.pView.fire('resize')
      }
      const mkTurn = (pageMode, fieldId = 'textarea-mindbox') => {
        const e = mkNextEnv({ pageMode, w: 669, ih: 931, vh: 536 })
        const f = e.mkField(fieldId)
        f.focus()
        return { e, f }
      }

      // 14a. Always on after load and after item replacement with no command at all, no switch/command/warnings/storage (Body & Page)
      {
        const out = []
        for (const pageMode of [false, true]) {
          const e0 = mkNextEnv({ pageMode, w: 669, ih: 931, vh: 536 })
          const noSwitch = [
            vm.runInContext('typeof _on_command__keys', e0.ctx),
            typeof e0.ctrl.turn_on,
            typeof e0.ctrl.set_turn,
          ]
          const f0 = e0.mkField('textarea-mindbox')
          f0.focus()
          setSize(e0, 469, 649, 408)
          const afterLoad = [
            f0.blurCount,
            e0.pDoc.activeElement === f0,
            e0.ctrl.shown,
            e0.ctrl.bar.hidden,
            e0.ctrl.keys.hidden,
            e0.warns.length,
            e0.storageOps.length,
          ]

          // Item replacement: held contact and pending turn on old controller do not survive; new controller is active with no command
          f0.focus()
          e0.pDoc.fire('pointerdown', { target: e0.pDoc.body, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
          e0.pDoc.fire('touchstart', { target: e0.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
          setSize(e0, 669, 931, 931) // pending & held contact on old controller
          e0.ctrl.dispose()
          const ctrl2 = vm.runInContext('key_buttons_create()', e0.ctx)
          const noSwitch2 = [typeof ctrl2.turn_on, typeof ctrl2.set_turn]
          setSize(e0, 669, 931, 536) // keyboard up under new controller -> anchors at 669, 0 blurs from old pending
          const afterReplaceAnchor = [f0.blurCount, e0.pDoc.activeElement === f0, ctrl2.shown, e0.warns.length]
          setSize(e0, 469, 649, 408) // turn under new controller -> blurs once with no command
          const afterReplaceTurn = [
            f0.blurCount,
            e0.pDoc.activeElement === f0,
            ctrl2.shown,
            ctrl2.bar.hidden,
            ctrl2.keys.hidden,
            e0.warns.length,
            e0.storageOps.length,
          ]
          ctrl2.dispose()

          out.push([noSwitch, afterLoad, noSwitch2, afterReplaceAnchor, afterReplaceTurn])
        }
        const expRow = [
          ['undefined', 'undefined', 'undefined'],
          [1, false, 'main', false, true, 0, 0],
          ['undefined', 'undefined'],
          [1, true, 'keyboard', 0],
          [2, false, 'main', false, true, 0, 0],
        ]
        check(
          'plain turn rule always on after load & item replacement (Body & Page): no /_keys command or switch methods exist, active immediately with zero warnings or storage, and pending state never crosses replacement',
          out,
          [expRow, expRow]
        )
      }

      // 14b. Replay 1: owner 05:51 trace (held passive touch on split leg + 587 ms transient down on return leg), Body & Page
      {
        const out = []
        for (const pageMode of [false, true]) {
          const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
          // Leg 1: upright 669/536 -> passive touch down -> split 469/408 at +351 ms -> release at +15 ms
          e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
          e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
          e.advance(351)
          setSize(e, 469, 649, 408)
          const whileHeld = [f.blurCount, e.ctrl.shown, e.ctrl.keys.hidden, e.warns.length]
          e.advance(15)
          e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
          const afterPtrUpOnly = f.blurCount
          e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
          const afterRelease = [f.blurCount, e.pDoc.activeElement === f, e.ctrl.shown, e.ctrl.bar.hidden, e.ctrl.keys.hidden, e.warns.length]

          // Deliberate refocus in split view at 469/408 reseeds anchor at 469
          e.advance(400)
          f.focus()
          const reseeded = [f.blurCount, e.ctrl.shown, e.ctrl.keys.hidden]

          // Leg 2: +10000 ms return to 669/863 (keyboard & row transiently DOWN for 587 ms), then 669/200 (UP), then 669/262
          e.advance(10000)
          setSize(e, 669, 931, 863)
          const whileDown = [f.blurCount, e.ctrl.shown, e.warns.length]
          e.advance(587)
          setSize(e, 669, 931, 200)
          const afterReturn = [f.blurCount, e.pDoc.activeElement === f, e.ctrl.shown, e.ctrl.bar.hidden, e.ctrl.keys.hidden, e.warns.length]
          e.advance(655)
          setSize(e, 669, 931, 262)
          const afterSettle = [f.blurCount, e.warns.length]
          e.ctrl.dispose()
          out.push([whileHeld, afterPtrUpOnly, afterRelease, reseeded, whileDown, afterReturn, afterSettle])
        }
        const exp = [
          [0, 'keyboard', false, 0],
          0,
          [1, false, 'main', false, true, 0],
          [1, 'keyboard', false],
          [1, 'main', 0],
          [2, false, 'main', false, true, 0],
          [2, 0],
        ]
        check(
          'plain turn rule 05:51 trace replay (Body & Page): holds across passive touch and releases into one blur on split leg, reseeds at 469 on deliberate refocus, holds across 587 ms transient down and blurs immediately on return leg',
          out,
          [exp, exp]
        )
      }

      // 14c. Replay 2: last night's transientReturn sequence (item editor, split -> refocus 469 -> return -> +300 scroll / +776 resize), Body & Page
      {
        const out = []
        for (const pageMode of [false, true]) {
          const { e, f } = mkTurn(pageMode, 'textarea-item-1')
          setSize(e, 469, 649, 340)
          const afterSplit = [f.blurCount, e.pDoc.activeElement === f, e.ctrl.shown, e.warns.length]
          f.focus()
          const reseeded = [f.blurCount, e.ctrl.shown]
          setSize(e, 669, 931, 462)
          const afterReturn = [f.blurCount, e.pDoc.activeElement === f, e.ctrl.shown, e.warns.length]
          e.advance(300)
          e.pView.height = 200
          e.pView.fire('scroll')
          e.advance(476)
          setSize(e, 669, 931, 262)
          const afterLater = [f.blurCount, e.warns.length]
          e.ctrl.dispose()
          out.push([afterSplit, reseeded, afterReturn, afterLater])
        }
        const exp = [
          [1, false, 'main', 0],
          [1, 'keyboard'],
          [2, false, 'main', 0],
          [2, 0],
        ]
        check(
          'plain turn rule last-night transientReturn replay (Body & Page): editing item closes immediately on split 669->469, reseeds at 469 on deliberate refocus, closes immediately on return 469->669 with zero further blurs at +300/+776 ms',
          out,
          [exp, exp]
        )
      }

      // 14d. Tolerance (2 vs 3 px), non-ratcheting (1 px steps), height-only, prior eligibility required (Body & Page)
      {
        const out = []
        for (const pageMode of [false, true]) {
          // Height-only + +-2 px ignored + +3 px blurs
          const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
          setSize(e, 669, 931, 310)
          setSize(e, 669, 931, 460)
          const heightOnly = f.blurCount
          setSize(e, 671, 931, 460)
          setSize(e, 667, 931, 460)
          const within2 = f.blurCount
          setSize(e, 672, 931, 460)
          const plus3 = [f.blurCount, e.pDoc.activeElement === f, e.warns.length]
          // -3 px from fresh anchor 672 -> 669
          f.focus()
          setSize(e, 669, 931, 460)
          const minus3 = [f.blurCount, e.pDoc.activeElement === f, e.warns.length]
          e.ctrl.dispose()

          // Non-ratcheting: 669 -> 670 -> 671 -> 672 must blur at 672 (3 px from 669)
          const r = mkTurn(pageMode, 'textarea-mindbox')
          setSize(r.e, 670, 931, 536)
          const r1 = r.f.blurCount
          setSize(r.e, 671, 931, 536)
          const r2 = r.f.blurCount
          setSize(r.e, 672, 931, 536)
          const r3 = [r.f.blurCount, r.e.pDoc.activeElement === r.f, r.e.warns.length]
          r.e.ctrl.dispose()

          // Prior eligibility required: keyboard goes down at 669, rotates to 469 while down, then keyboard opens at 469 -> 0 blurs
          const p = mkTurn(pageMode, 'textarea-mindbox')
          setSize(p.e, 669, 931, 931)
          setSize(p.e, 469, 649, 649)
          setSize(p.e, 469, 649, 408)
          const priorNeeded = [p.f.blurCount, p.e.warns.length]
          // Now anchored at 469 -> rotating to 669 blurs
          setSize(p.e, 669, 931, 536)
          const afterRebase = [p.f.blurCount, p.e.pDoc.activeElement === p.f, p.e.warns.length]
          p.e.ctrl.dispose()

          out.push([heightOnly, within2, plus3, minus3, [r1, r2, r3], priorNeeded, afterRebase])
        }
        const exp = [
          0,
          0,
          [1, false, 0],
          [2, false, 0],
          [0, 0, [1, false, 0]],
          [0, 0],
          [1, false, 0],
        ]
        check(
          'plain turn rule tolerance & non-ratcheting (Body & Page): ignores height-only and +-2 px, blurs at +-3 px, never ratchets anchor on 1 px steps, and requires prior eligibility',
          out,
          [exp, exp]
        )
      }

      // 14e. Once per focus (ignored blur), synchronous reentry & throw guard, stale callbacks, zero warnings,
      //      scroll listeners, and exact look/scroll read costs when idle vs active (Body & Page)
      {
        const out = []
        for (const pageMode of [false, true]) {
          // Ignored blur: stays focused, no retry on further width changes, row stays visible
          const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
          f.blur = function () { this.blurCount++ }
          setSize(e, 469, 649, 408)
          const ig1 = [f.blurCount, e.pDoc.activeElement === f, e.ctrl.shown, e.ctrl.keys.hidden, e.warns.length]
          setSize(e, 360, 649, 408)
          setSize(e, 669, 931, 536)
          const ig2 = [f.blurCount, e.warns.length]
          e.ctrl.dispose()

          // Synchronous reentry + throw inside blur(): guarded once, busy clears in finally so next focus still works
          const re = mkTurn(pageMode, 'textarea-mindbox')
          let reentered = 0
          const origBlur = re.f.blur.bind(re.f)
          re.f.blur = function () {
            this.blurCount++
            reentered++
            re.e.ctrl.show()
            throw new Error('blur boom')
          }
          setSize(re.e, 469, 649, 408)
          setSize(re.e, 360, 649, 408)
          // Restore normal blur, leave focus and refocus at 360 -> rotating to 669 blurs (busy was not stuck)
          re.f.blur = origBlur
          re.e.pDoc.activeElement = re.e.pDoc.body
          re.e.pDoc.fire('focusout', { target: re.f, relatedTarget: null })
          re.f.focus()
          setSize(re.e, 669, 931, 536)
          const reRes = [re.f.blurCount, reentered, re.e.pDoc.activeElement === re.f, re.e.warns.length]
          re.e.ctrl.dispose()

          // Stale focusout timer callback after dispose causes zero blurs
          const st = mkTurn(pageMode, 'textarea-mindbox')
          st.f.blur()
          st.e.ctrl.dispose()
          st.e.advance(200)
          const staleRes = [st.f.blurCount, st.e.warns.length]

          // Zero warnings across 10 consecutive turn blurs
          const quiet = mkTurn(pageMode, 'textarea-mindbox')
          const widths = [469, 669, 469, 669, 469, 669, 469, 669, 469, 669]
          for (const w of widths) {
            setSize(quiet.e, w, w < 500 ? 649 : 931, w < 500 ? 408 : 536)
            quiet.f.focus()
          }
          const quietRes = [quiet.f.blurCount, quiet.e.warns.length]
          const winScrollCount = (quiet.e.pWin.listeners.scroll ?? []).length
          const viewScrollCount = (quiet.e.pView.listeners.scroll ?? []).length
          quiet.e.ctrl.dispose()

          // Instrument all viewport/window reads and layout-forcing reads in both layouts (idle vs active)
          const probeReads = setup => {
            const env = mkNextEnv({ pageMode, w: 669, ih: 931, vh: setup.vh })
            const counts = { win: 0, view: 0, innerWidth: 0, scale: 0, layout: 0 }
            const spy = (obj, prop, bucket, extra) => {
              const d = Object.getOwnPropertyDescriptor(obj, prop)
              Object.defineProperty(obj, prop, {
                configurable: true,
                enumerable: true,
                get() {
                  counts[bucket]++
                  if (extra) counts[extra]++
                  return d.get.call(this)
                },
                set(v) { d.set.call(this, v) },
              })
            }
            if (setup.focus) {
              const fld = env.mkField('textarea-mindbox')
              fld.focus()
              if (setup.dropAfterUp) {
                env.pView.height = 931
                env.pView.fire('resize')
              }
            } else {
              env.ctrl.show()
            }
            spy(env.pWin, 'innerWidth', 'win', 'innerWidth')
            spy(env.pWin, 'innerHeight', 'win')
            spy(env.pWin, 'scrollY', 'win')
            spy(env.pView, 'width', 'view')
            spy(env.pView, 'height', 'view')
            spy(env.pView, 'scale', 'view', 'scale')
            spy(env.pView, 'offsetLeft', 'view')
            spy(env.pView, 'offsetTop', 'view')
            spy(env.pView, 'pageTop', 'view')
            for (const prop of ['clientWidth', 'clientHeight', 'scrollHeight']) spy(env.root, prop, 'layout')
            for (const el of [env.ctrl.bar, env.ctrl.keys]) {
              const orig = el.getBoundingClientRect
              el.getBoundingClientRect = () => { counts.layout++; return orig() }
            }
            const reset = () => {
              counts.win = 0; counts.view = 0; counts.innerWidth = 0; counts.scale = 0; counts.layout = 0
              env.resetScrollReads()
            }
            reset()
            env.ctrl.show()
            const showSnap = [counts.win + counts.view, counts.innerWidth, counts.scale, counts.layout]
            reset()
            env.pWin.fire('scroll')
            env.pView.fire('scroll')
            const scrollSnap = [env.scrollReads(), counts.layout]
            env.ctrl.dispose()
            return [showSnap, scrollSnap]
          }

          const idleNoFocus = probeReads({ vh: 931, focus: false })
          const idleKbDown = probeReads({ vh: 931, focus: true })
          const idleAfterDown = probeReads({ vh: 536, focus: true, dropAfterUp: true })
          const activeKbUp = probeReads({ vh: 536, focus: true })

          out.push([
            ig1, ig2, reRes, staleRes, quietRes,
            [winScrollCount, viewScrollCount],
            idleNoFocus, idleKbDown, idleAfterDown, activeKbUp,
          ])
        }
        check(
          'plain turn rule once per focus, reentry/throw, stale callbacks, zero warnings & look/scroll read costs (Body & Page): idle adds 0 reads (10 show / 10 Body scroll / 0 Page scroll), active adds 2 non-layout reads (16 Body / 18 Page show, 16 Body / 0 Page scroll), 0 tracked layout reads, 0 added scroll listeners',
          out,
          [
            // Body (pageMode: false)
            [
              [1, true, 'keyboard', false, 0],
              [1, 0],
              [2, 1, false, 0],
              [1, 0],
              [10, 0],
              [0, 1],
              [[10, 3, 2, 0], [10, 0]],
              [[10, 3, 2, 0], [10, 0]],
              [[10, 3, 2, 0], [10, 0]],
              [[16, 3, 3, 0], [16, 0]],
            ],
            // Page (pageMode: true)
            [
              [1, true, 'keyboard', false, 0],
              [1, 0],
              [2, 1, false, 0],
              [1, 0],
              [10, 0],
              [1, 1],
              [[10, 3, 2, 0], [0, 0]],
              [[10, 3, 2, 0], [0, 0]],
              [[10, 3, 2, 0], [0, 0]],
              [[18, 3, 3, 0], [0, 0]],
            ],
          ]
        )
      }

      // 14f. Pending bound expiry (<= 1000 ms acts, > 1000 ms expires & rebases, intermediate resize never extends bound), Body & Page
      {
        const out = []
        for (const pageMode of [false, true]) {
          // Exact 1000 ms boundary still blurs
          const a = mkTurn(pageMode, 'textarea-mindbox')
          setSize(a.e, 469, 649, 649) // down -> pending at t=0
          a.e.advance(1000)
          setSize(a.e, 469, 649, 408) // up at t=1000 -> blurs
          const at1000 = [a.f.blurCount, a.e.pDoc.activeElement === a.f, a.e.warns.length]
          a.e.ctrl.dispose()

          // 1001 ms with intermediate resize at 400 ms MUST expire (never extend) and rebase to 480
          const b = mkTurn(pageMode, 'textarea-mindbox')
          setSize(b.e, 469, 649, 649) // down -> pending at t=0
          b.e.advance(400)
          setSize(b.e, 480, 649, 649) // second resize must NOT extend pend_at
          b.e.advance(601) // total 1001 ms from first change
          setSize(b.e, 480, 649, 408) // up -> expired, rebases to 480
          const at1001 = [b.f.blurCount, b.e.warns.length]
          // Confirm rebased to 480: 480 -> 483 blurs
          setSize(b.e, 483, 649, 408)
          const afterRebase = [b.f.blurCount, b.e.pDoc.activeElement === b.f, b.e.warns.length]
          b.e.ctrl.dispose()

          // Held touch released at 1001 ms also expires
          const c = mkTurn(pageMode, 'textarea-mindbox')
          c.e.pDoc.fire('touchstart', { target: c.e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
          setSize(c.e, 469, 649, 408)
          c.e.advance(1001)
          c.e.pDoc.fire('touchend', { target: c.e.pDoc.body, touches: [] })
          const heldExpired = [c.f.blurCount, c.e.warns.length]
          c.e.ctrl.dispose()

          out.push([at1000, at1001, afterRebase, heldExpired])
        }
        const exp = [
          [1, false, 0],
          [0, 0],
          [1, false, 0],
          [0, 0],
        ]
        check(
          'plain turn rule pending bound expiry (Body & Page): acts at 1000 ms, expires lazily at 1001 ms without extending on intermediate resizes, rebases cleanly, and expires held touches',
          out,
          [exp, exp]
        )
      }

      // 14g. All discard & veto conditions (Body & Page)
      {
        const out = []
        for (const pageMode of [false, true]) {
          // Helper: enter pending via transient down (669 -> 469 down), run veto(e, f), then bring keyboard up at 469 -> expect 0 blurs
          const testPendingVeto = veto => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            setSize(e, 469, 649, 649) // pending
            veto(e, f)
            setSize(e, 469, 649, 408) // keyboard up at 469
            const res = [f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          }

          const vReturnTol = testPendingVeto(e => { setSize(e, 668, 931, 931) }) // back within 2 px (still down)
          const vPtrDown = testPendingVeto(e => {
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 2, pointerType: 'touch', isPrimary: true, clientX: 40, clientY: 40 })
            e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 2, pointerType: 'touch', isPrimary: true, clientX: 40, clientY: 40 })
          })
          const vTouchStart = testPendingVeto(e => {
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 40, clientY: 40 }] })
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
          })
          const vMouseDown = testPendingVeto(e => {
            e.pDoc.fire('mousedown', { target: e.pDoc.body, clientX: 40, clientY: 40 })
          })
          const vContextMenu = testPendingVeto(e => {
            e.pDoc.fire('contextmenu', { target: e.pDoc.body })
          })
          const vInput = testPendingVeto((e, f) => { e.pDoc.fire('input', { target: f }) })
          const vKeydown = testPendingVeto((e, f) => { e.pDoc.fire('keydown', { target: f, key: 'a' }) })
          const vComp = testPendingVeto((e, f) => {
            e.pDoc.fire('compositionstart', { target: f })
            e.pDoc.fire('compositionend', { target: f })
          })
          const vCompImmediate = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('compositionstart', { target: f })
            setSize(e, 469, 649, 408)
            e.pDoc.fire('compositionend', { target: f })
            const res = [f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vKeyRowTap = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
            setSize(e, 469, 649, 408) // pending while held, keys row visible
            const slash = e.ctrl.keys.children.find(b => b.dataset.key == 'slash')
            slash.fire('click', { detail: 0, pointerType: '' })
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
            const res = [f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vMainBarTap = testPendingVeto(e => {
            const topBtn = e.ctrl.bar.children.find(b => b.dataset.key == 'top')
            topBtn.fire('click', { detail: 0, pointerType: '' })
          })
          const vCancel = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
            setSize(e, 469, 649, 408)
            e.pDoc.fire('pointercancel', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true })
            e.pDoc.fire('touchcancel', { target: e.pDoc.body, touches: [] })
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
            const res = [f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vMultitouch = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 10, clientY: 10 }, { clientX: 90, clientY: 90 }] })
            setSize(e, 469, 649, 408)
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
            const res = [f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vMousePenHeld = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 7, pointerType: 'pen', isPrimary: true, clientX: 50, clientY: 50 })
            setSize(e, 469, 649, 408)
            e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 7, pointerType: 'pen', isPrimary: true, clientX: 50, clientY: 50 })
            const res = [f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vActiveBtn = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            const slash = e.ctrl.keys.children.find(b => b.dataset.key == 'slash')
            slash.getBoundingClientRect = () => ({ left: 10, right: 42, top: 490, bottom: 522, width: 32, height: 32 })
            e.pDoc.fire('pointerdown', { target: slash, pointerId: 3, pointerType: 'touch', isPrimary: true, clientX: 20, clientY: 500 })
            setSize(e, 469, 649, 408)
            e.pDoc.fire('pointerup', { target: slash, pointerId: 3, pointerType: 'touch', isPrimary: true, clientX: 20, clientY: 500 })
            const res = [f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vPinch = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            setSize(e, 469, 649, 408, 1.5) // pinched: must discard & NOT rebase
            setSize(e, 469, 649, 408, 1) // back to normal scale: seeds 469 fresh (0 blurs)
            const mid = f.blurCount
            setSize(e, 669, 931, 536, 1) // now from rebased 469 -> 669 blurs once
            const res = [mid, f.blurCount, e.pDoc.activeElement === f, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vInvalidVp = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            setSize(e, 469, 649, 0) // invalid viewport height -> discard
            setSize(e, 469, 649, 408) // valid -> seeds 469, 0 blurs
            const res = [f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vHidden = testPendingVeto(e => {
            e.pDoc.visibilityState = 'hidden'
            e.pDoc.fire('visibilitychange')
            e.pDoc.visibilityState = 'visible'
            e.pDoc.fire('visibilitychange')
          })
          const vUnfocused = testPendingVeto(e => {
            e.pWin._focused = false
            e.pWin.fire('blur')
            e.pWin._focused = true
            e.pWin.fire('focus')
            e.advance(60)
          })
          const vHasFocusFalse = testPendingVeto(e => {
            e.setHasFocus(false)
            e.ctrl.show()
            e.setHasFocus(true)
          })
          const vModal = testPendingVeto(e => {
            e.setModal(true)
            e.ctrl.show()
            e.setModal(false)
          })
          const vPageOverlay = pageMode
            ? testPendingVeto(e => {
                e.setLoading(true)
                e.ctrl.show()
                e.setLoading(false)
              })
            : [0, 0]
          const vOtherField = (() => {
            const { e } = mkTurn(pageMode, 'textarea-mindbox')
            const other = e.mkField('plain-input')
            other.focus()
            setSize(e, 469, 649, 408)
            const res = [other.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vDesktop = (() => {
            const e = mkNextEnv({ pageMode, coarse: false, w: 669, ih: 931, vh: 536 })
            const f = e.mkField('textarea-mindbox')
            f.focus()
            setSize(e, 469, 649, 408)
            const res = [f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vSameNodeRefocus = testPendingVeto((e, f) => {
            // Focus loss followed immediately by refocus on the SAME textarea node
            e.pDoc.activeElement = e.pDoc.body
            e.pDoc.fire('focusout', { target: f, relatedTarget: null })
            e.pDoc.activeElement = f
            e.pDoc.fire('focusin', { target: f })
          })
          const vEditorReplace = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-item-1')
            setSize(e, 469, 649, 649) // pending on item-1
            const f2 = e.mkField('textarea-item-1') // replaced DOM node
            e.pDoc.activeElement = f2
            setSize(e, 469, 649, 408) // must NOT carry close into replacement
            const res = [f.blurCount, f2.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vNotEditing = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-item-1')
            e.itemRec.editing = false
            setSize(e, 469, 649, 408) // no longer verified editing item -> 0 blurs
            const res = [f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const vDispose = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            setSize(e, 469, 649, 649)
            e.ctrl.dispose()
            setSize(e, 469, 649, 408)
            return [f.blurCount, e.warns.length]
          })()
          // Positive control: tapping a typing key BEFORE a width change keeps anchor intact
          const vPreKeyKeepsAnchor = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            const slash = e.ctrl.keys.children.find(b => b.dataset.key == 'slash')
            slash.fire('click', { detail: 0, pointerType: '' })
            setSize(e, 469, 649, 408)
            const res = [f.blurCount, e.pDoc.activeElement === f, e.warns.length]
            e.ctrl.dispose()
            return res
          })()

          out.push([
            vReturnTol, vPtrDown, vTouchStart, vMouseDown, vContextMenu,
            vInput, vKeydown, vComp, vCompImmediate, vKeyRowTap, vMainBarTap, vCancel,
            vMultitouch, vMousePenHeld, vActiveBtn, vPinch, vInvalidVp,
            vHidden, vUnfocused, vHasFocusFalse, vModal, vPageOverlay, vOtherField, vDesktop, vSameNodeRefocus,
            vEditorReplace, vNotEditing, vDispose, vPreKeyKeepsAnchor,
          ])
        }
        const z = [0, 0]
        const expRow = [
          z, z, z, z, z,
          z, z, z, z, z, z, z,
          z, z, z, [0, 1, false, 0], z,
          z, z, z, z, z, z, z, z,
          [0, 0, 0], z, z, [1, false, 0],
        ]
        check(
          'plain turn rule vetoes & discards (Body & Page): discards pending on tolerance return, interaction, input, keydown, composition, key/button use, cancel, multitouch, pen, pinch, invalid viewport, hidden/unfocused, modal, same-node refocus, editor replacement, non-editing & dispose',
          out,
          [expRow, expRow]
        )
      }

      // 14g (follow-up): cancelled key press with surviving touch stays vetoed until release, then blurs cleanly on return after a fresh eligible reading (Body & Page)
      {
        const out = []
        for (const pageMode of [false, true]) {
          const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
          const slash = e.ctrl.keys.children.find(b => b.dataset.key == 'slash')
          slash.getBoundingClientRect = () => ({ left: 10, right: 42, top: 490, bottom: 522, width: 32, height: 32 })
          e.pDoc.fire('pointerdown', { target: slash, pointerId: 3, pointerType: 'touch', isPrimary: true, clientX: 20, clientY: 500 })
          e.pDoc.fire('touchstart', { target: slash, touches: [{ clientX: 20, clientY: 500 }] })
          e.pDoc.fire('pointercancel', { target: slash, pointerId: 3, pointerType: 'touch', isPrimary: true })
          setSize(e, 469, 649, 408)
          e.pDoc.fire('touchend', { target: slash, touches: [] })
          const afterRelease = [e.pDoc.activeElement === f, f.blurCount, e.warns.length]
          e.ctrl.show() // fresh eligible reading at 469/408 reseeds anchor
          const afterFresh = [e.pDoc.activeElement === f, f.blurCount]
          setSize(e, 669, 931, 536) // clean return blurs once
          const afterReturn = [e.pDoc.activeElement === f, f.blurCount, e.warns.length]
          e.ctrl.dispose()
          out.push([afterRelease, afterFresh, afterReturn])
        }
        const exp = [
          [true, 0, 0],
          [true, 0],
          [false, 1, 0],
        ]
        check(
          'plain turn rule cancelled key press with surviving touch (14g, Body & Page): pointercancel before resize keeps touch vetoed through touchend, then blurs once on clean return after fresh eligible reading',
          out,
          [exp, exp]
        )
      }

      // 14g (follow-up): cancelled page drag with surviving touch stays vetoed until release, then blurs cleanly on return after a fresh eligible reading (Body & Page)
      {
        const out = []
        for (const pageMode of [false, true]) {
          const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
          e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 4, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 200 })
          e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
          e.pDoc.fire('touchmove', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 160 }] })
          e.pDoc.fire('pointercancel', { target: e.pDoc.body, pointerId: 4, pointerType: 'touch', isPrimary: true })
          setSize(e, 469, 649, 408)
          e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
          const afterRelease = [e.pDoc.activeElement === f, f.blurCount, e.warns.length]
          e.ctrl.show() // fresh eligible reading at 469/408 reseeds anchor
          const afterFresh = [e.pDoc.activeElement === f, f.blurCount]
          setSize(e, 669, 931, 536) // clean return blurs once
          const afterReturn = [e.pDoc.activeElement === f, f.blurCount, e.warns.length]
          e.ctrl.dispose()
          out.push([afterRelease, afterFresh, afterReturn])
        }
        const exp = [
          [true, 0, 0],
          [true, 0],
          [false, 1, 0],
        ]
        check(
          'plain turn rule cancelled page drag with surviving touch (14g, Body & Page): pointercancel during drag before resize keeps touch vetoed through touchend, then blurs once on clean return after fresh eligible reading',
          out,
          [exp, exp]
        )
      }

      // 14h. Stale pointer ID reconciliation across isolated blur, hide, app-only put-away, dropped body/key pointerup,
      //      and the inverse away-touch-across-hide/blur replay (Body & Page), while real simultaneous contacts & legacy mouse key hold still veto
      {
        const out = []
        for (const pageMode of [false, true]) {
          // 1. Lost release across window blur -> return + fresh touch with another ID -> later turn blurs once
          const blurFresh = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
            e.setHasFocus(false)
            e.pWin._focused = false
            e.pWin.fire('blur')
            e.setHasFocus(true)
            e.pWin._focused = true
            e.pWin.fire('focus')
            e.advance(60)
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 2, pointerType: 'touch', isPrimary: true, clientX: 60, clientY: 60 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 60, clientY: 60 }] })
            e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 2, pointerType: 'touch', isPrimary: true, clientX: 60, clientY: 60 })
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
            e.ctrl.show()
            setSize(e, 469, 649, 408)
            const res = [e.pDoc.activeElement === f, f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()

          // 2. Lost release across page hide -> return + fresh touch with another ID -> later turn blurs once
          const hideFresh = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
            e.pDoc.visibilityState = 'hidden'
            e.pDoc.fire('visibilitychange')
            e.pDoc.visibilityState = 'visible'
            e.pDoc.fire('visibilitychange')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 2, pointerType: 'touch', isPrimary: true, clientX: 60, clientY: 60 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 60, clientY: 60 }] })
            e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 2, pointerType: 'touch', isPrimary: true, clientX: 60, clientY: 60 })
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
            e.ctrl.show()
            setSize(e, 469, 649, 408)
            const res = [e.pDoc.activeElement === f, f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()

          // 3. Isolated call sites without fresh touch:
          //    (a) lost() alone: setHasFocus(false) during blur so put(true) does NOT run
          const blurNoTouch = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
            e.setHasFocus(false)
            e.pWin._focused = false
            e.pWin.fire('blur')
            const awayDuringBlur = e.ctrl.away
            e.setHasFocus(true)
            e.pWin._focused = true
            e.pWin.fire('focus')
            e.advance(60)
            e.ctrl.show()
            setSize(e, 469, 649, 408)
            const res = [awayDuringBlur, e.pDoc.activeElement === f, f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          //    (b) tick_reset() hidden alone: visibilitychange hidden/visible without blur or put(true)
          const hideNoTouch = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
            e.pDoc.visibilityState = 'hidden'
            e.pDoc.fire('visibilitychange')
            const awayDuringHide = e.ctrl.away
            e.pDoc.visibilityState = 'visible'
            e.pDoc.fire('visibilitychange')
            e.ctrl.show()
            setSize(e, 469, 649, 408)
            const res = [awayDuringHide, e.pDoc.activeElement === f, f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          //    (c) put(true) alone: focus timer runs with _focused=false and system focus true (no blur/hide)
          const putAwayNoTouch = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
            e.pWin._focused = false
            e.pWin.fire('focus')
            e.advance(60)
            const awayDuringPut = e.ctrl.away
            e.pWin._focused = true
            e.pWin.fire('focus')
            e.advance(60)
            const awayAfterReturn = e.ctrl.away
            e.ctrl.show()
            setSize(e, 469, 649, 408)
            const res = [awayDuringPut, awayAfterReturn, e.pDoc.activeElement === f, f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()

          // 4. Inverse replay: put away -> focus -> body touch during 50 ms return delay -> hide & blur (no release) ->
          //    return after 4 s -> focus -> advance 60 ms -> fresh eligible look -> resize 669->469 blurs once
          const awayDelayInverse = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pWin._focused = false
            e.pWin.fire('blur')
            const putAway = e.ctrl.away
            e.pWin._focused = true
            e.pWin.fire('focus')
            e.advance(10)
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
            e.pDoc.visibilityState = 'hidden'
            e.pDoc.fire('visibilitychange')
            e.pWin._focused = false
            e.pWin.fire('blur')
            e.advance(4000)
            e.pDoc.visibilityState = 'visible'
            e.pDoc.fire('visibilitychange')
            e.pWin._focused = true
            e.pWin.fire('focus')
            e.advance(60)
            const returned = !e.ctrl.away
            e.ctrl.show()
            setSize(e, 469, 649, 408)
            const res = [putAway, returned, e.pDoc.activeElement === f, f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()

          // 5. Dropped pointerup WITHOUT blur or hide -> fresh primary touch with another ID reconciles stale ID -> later turn blurs once
          const droppedPtrUp = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 50 }] })
            // pointerup(1) lost; touchend arrives
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
            // Fresh single touch with pointerId 2 reconciles stale pointerId 1
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 2, pointerType: 'touch', isPrimary: true, clientX: 60, clientY: 60 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 60, clientY: 60 }] })
            e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 2, pointerType: 'touch', isPrimary: true, clientX: 60, clientY: 60 })
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
            e.ctrl.show()
            setSize(e, 469, 649, 408)
            const res = [e.pDoc.activeElement === f, f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()

          // 6. Dropped pointerup on a key (Slash): orphan in key_live must not disable later turns after touchend + fresh body tap
          const droppedKeyPtrUp = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            const slash = e.ctrl.keys.children.find(b => b.dataset.key == 'slash')
            slash.getBoundingClientRect = () => ({ left: 10, right: 42, top: 490, bottom: 522, width: 32, height: 32 })
            e.pDoc.fire('pointerdown', { target: slash, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 20, clientY: 500 })
            e.pDoc.fire('touchstart', { target: slash, touches: [{ clientX: 20, clientY: 500 }] })
            // pointerup(1) lost; touchend arrives (key_live keeps orphan 'p:1' on pointer device)
            e.pDoc.fire('touchend', { target: slash, touches: [] })
            // Complete primary body tap with another ID reconciles turn_ptrs
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 2, pointerType: 'touch', isPrimary: true, clientX: 60, clientY: 60 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 60, clientY: 60 }] })
            e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 2, pointerType: 'touch', isPrimary: true, clientX: 60, clientY: 60 })
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
            e.ctrl.show()
            setSize(e, 469, 649, 408)
            const res = [e.pDoc.activeElement === f, f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()

          // 7. Negative controls: real simultaneous 2-finger pointers (primary + non-primary), touch+pen (distinct pointerTypes),
          //    and legacy mouse-only key press (key_live.has('m')) still veto
          const liveTwoFingers = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 10, pointerType: 'touch', isPrimary: true, clientX: 20, clientY: 20 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 20, clientY: 20 }] })
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 11, pointerType: 'touch', isPrimary: false, clientX: 80, clientY: 80 })
            setSize(e, 469, 649, 408)
            e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 11, pointerType: 'touch', isPrimary: false, clientX: 80, clientY: 80 })
            e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 10, pointerType: 'touch', isPrimary: true, clientX: 20, clientY: 20 })
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
            const res = [e.pDoc.activeElement === f, f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const liveTouchPen = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: 20, clientY: 20 })
            e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 20, clientY: 20 }] })
            e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 22, pointerType: 'pen', isPrimary: true, clientX: 80, clientY: 80 })
            setSize(e, 469, 649, 408)
            e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 22, pointerType: 'pen', isPrimary: true, clientX: 80, clientY: 80 })
            e.pDoc.fire('pointerup', { target: e.pDoc.body, pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: 20, clientY: 20 })
            e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
            const res = [e.pDoc.activeElement === f, f.blurCount, e.warns.length]
            e.ctrl.dispose()
            return res
          })()
          const legacyMouseKeyHold = (() => {
            const { e, f } = mkTurn(pageMode, 'textarea-mindbox')
            const slash = e.ctrl.keys.children.find(b => b.dataset.key == 'slash')
            slash.getBoundingClientRect = () => ({ left: 10, right: 42, top: 490, bottom: 522, width: 32, height: 32 })
            e.pDoc.fire('mousedown', { target: slash, button: 0, clientX: 20, clientY: 500 })
            setSize(e, 469, 649, 408)
            const whileHeld = [e.pDoc.activeElement === f, f.blurCount]
            e.pDoc.fire('mouseup', { target: slash, button: 0, clientX: 20, clientY: 500 })
            e.ctrl.show()
            setSize(e, 669, 931, 536)
            const afterRelease = [e.pDoc.activeElement === f, f.blurCount]
            e.ctrl.dispose()
            return [whileHeld, afterRelease]
          })()

          out.push([
            blurFresh, hideFresh, blurNoTouch, hideNoTouch, putAwayNoTouch,
            awayDelayInverse, droppedPtrUp, droppedKeyPtrUp,
            liveTwoFingers, liveTouchPen, legacyMouseKeyHold,
          ])
        }
        const exp = [
          [false, 1, 0],
          [false, 1, 0],
          [false, false, 1, 0],
          [false, false, 1, 0],
          [true, false, false, 1, 0],
          [true, true, false, 1, 0],
          [false, 1, 0],
          [false, 1, 0],
          [true, 0, 0],
          [true, 0, 0],
          [[true, 0], [false, 1]],
        ]
        check(
          'plain turn rule stale pointer ID reconciliation & isolated resets (14h, Body & Page): isolated blur, hide, put-away, away-delay inverse, dropped body/key pointerup all recover cleanly, while simultaneous contacts and legacy mouse key hold still veto',
          out,
          [exp, exp]
        )
      }

      // 14i. Page lift & drag preservation across interruptions (feedback 32):
      //      (a) lifted bar stays away under a held finger across blur/hide/put-away (at 660 ms and past 3000 ms);
      //      (b) off-row drag continuing across a blur still hides placed bar (lift.from) and keys (aside.from) until release
      {
        const liftHeldOut = []
        for (const kind of ['blur', 'hide', 'put']) {
          const e = mkNextEnv({ pageMode: true, p: 102, pt: 112, sy: 112 })
          e.advance(30)
          const beforeTouch = e.state()
          e.pDoc.fire('pointerdown', { target: e.pDoc.body, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 200 })
          e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
          if (kind == 'blur') {
            e.setHasFocus(false)
            e.pWin.fire('blur')
            e.setHasFocus(true)
            e.pWin.fire('focus')
          } else if (kind == 'hide') {
            e.pDoc.visibilityState = 'hidden'
            e.pDoc.fire('visibilitychange')
            e.pDoc.visibilityState = 'visible'
            e.pDoc.fire('visibilitychange')
          } else {
            e.pWin._focused = false
            e.pWin.fire('focus')
            e.advance(60)
            e.pWin._focused = true
            e.pWin.fire('focus')
            e.advance(60)
          }
          e.advance(660)
          const at660 = e.state()
          // Continue holding past KEY_BUTTONS_AWAY_PRESS (3000 ms) so page_touching alone keeps the bar away
          e.advance(2500)
          e.pWin.fire('scroll')
          e.advance(450)
          const after3s = e.state()
          e.ctrl.dispose()
          liftHeldOut.push([beforeTouch, at660, after3s])
        }

        // Off-row drag continuing across blur: placed bar (lift.from)
        const dragPlaced = (() => {
          const e = mkNextEnv({ pageMode: true, p: 469, pt: 600, sy: 600, vh: 462 })
          e.pWin.fire('scroll')
          e.advance(0)
          e.advance(400)
          const before = e.state()
          e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
          e.setHasFocus(false)
          e.pWin.fire('blur')
          e.setHasFocus(true)
          e.pWin.fire('focus')
          e.pDoc.fire('touchmove', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 160 }] })
          const afterMove = e.state()
          e.advance(500)
          const whileHeld = e.state()
          e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
          e.advance(450)
          const afterRelease = e.state()
          e.ctrl.dispose()
          return [before, afterMove, whileHeld, afterRelease]
        })()

        // Off-row drag continuing across blur: keyboard row (aside.from)
        const dragKeys = (() => {
          const e = mkNextEnv({ pageMode: true, w: 669, ih: 931, vh: 536 })
          const f = e.mkField('textarea-mindbox')
          f.focus()
          const before = e.ctrl.keys.style.visibility ?? ''
          e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 200 }] })
          e.setHasFocus(false)
          e.pWin.fire('blur')
          e.setHasFocus(true)
          e.pWin.fire('focus')
          e.pDoc.fire('touchmove', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 160 }] })
          const afterMove = e.ctrl.keys.style.visibility ?? ''
          e.advance(500)
          const whileHeld = e.ctrl.keys.style.visibility ?? ''
          e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] })
          e.advance(450)
          const afterRelease = e.ctrl.keys.style.visibility ?? ''
          e.ctrl.dispose()
          return [before, afterMove, whileHeld, afterRelease]
        })()

        check(
          'plain turn rule preserves Page lift & off-row drags across interruptions (14i): lifted bar stays away under held finger across blur/hide/put-away (at 660 ms & past 3 s), and off-row 40 px drag across blur still hides placed bar and keys until release',
          [liftHeldOut, dragPlaced, dragKeys],
          [
            [['away', 'away', 'away'], ['away', 'away', 'away'], ['away', 'away', 'away']],
            ['placed', 'away', 'away', 'placed'],
            ['', 'hidden', 'hidden', ''],
          ]
        )
      }

      // 14j. Pinch-zoom & width-lag keyboard decision (Body & Page): replayed pinch, rest visibility,
      //      zoomed close/reopen, implausible guard, cold start, following height, zoomed turn & caret look
      {
        const steps = [[1.03, 409, 303], [466 / 362, 362, 268], [1.29, 340, 252]]
        const snap = (e, f) => [e.ctrl.shown, e.ctrl.bar.hidden, e.ctrl.keys.hidden, f.blurCount]
        const setV = (e, scale, width, height) => { Object.assign(e.pView, { scale, width, height }); e.pView.fire('resize') }
        const kb = ['keyboard', true, false, 0], mn = ['main', false, true, 0]
        const rPinch = [], rSkew = [], rCold = [], rFollow = []
        for (const pageMode of [false, true]) {
          // Replayed pinch (2 touches), rest visibility, zoomed close/reopen, implausible H>ih guard, says & aside_probe
          const e = mkNextEnv({ pageMode, w: 466, ih: 800, vh: 800 }); e.ctrl.show()
          const f = e.mkField('textarea-mindbox'); f.focus(); setV(e, 1, 466, 345)
          e.pDoc.fire('touchstart', { target: e.pDoc.body, touches: [{ clientX: 50, clientY: 200 }, { clientX: 250, clientY: 200 }] })
          const pinch = steps.map(([s, w, h]) => (setV(e, s, w, h), snap(e, f)))
          const saysOk = e.ctrl.says()[0].includes('row keyboard · keyboard up') && e.ctrl.says()[0].includes('at width 466')
          e.pDoc.fire('touchend', { target: e.pDoc.body, touches: [] }); e.advance(2000)
          const rest = [...snap(e, f), e.ctrl.keys.style.visibility ?? '']
          setV(e, 1.29, 340, 584); const closed = snap(e, f)
          setV(e, 2, 233, 800); setV(e, 1, 466, 800) // implausible H=1600 > 800 skipped; must not reopen
          rSkew.push([...snap(e, f), e.ctrl.tallest[466]])
          if (pageMode) { Object.assign(e.pView, { scale: 1.29, width: 340, height: 252 }); e.pView.fire('scroll'); e.advance(0) }
          else setV(e, 1.29, 340, 252)
          check(`pinch-zoom zoomed reopen before rest (14j, ${pageMode ? 'Page' : 'Body'}): keyboard row opens immediately before late callbacks`, snap(e, f), kb)
          e.advance(2000)
          rPinch.push([pinch, saysOk, rest, closed, [...snap(e, f), e.ctrl.keys.style.visibility ?? '']])
          e.ctrl.dispose()

          // Scale-1 width lag on narrowing window (both heights fixed at 800, no touches): stays main with 0 blurs
          const lg = mkNextEnv({ pageMode, w: 466, ih: 800, vh: 800 }); lg.ctrl.show()
          const lf = lg.mkField('textarea-mindbox'); lf.focus()
          const lagPairs = [[466, 466], [480, 480], [669, 669], [480, 669], [466, 669], [466, 466]]
          const lagSteps = lagPairs.map(([iw, vw]) => (lg.pWin.innerWidth = iw, lg.pView.width = vw, lg.pWin.fire('resize'), snap(lg, lf)))
          lg.ctrl.dispose()
          check(`pinch-zoom scale-1 width lag (14j, ${pageMode ? 'Page' : 'Body'}): narrowing window with lagged visual width stays main with 0 blurs`, lagSteps, lagPairs.map(() => mn))

          // Cold start zoomed (no taller history) + both-short cold start
          const c = mkNextEnv({ pageMode, w: 466, ih: 800, vw: 340, vh: 252, scale: 1.29 })
          const cf = c.mkField('textarea-mindbox'); cf.focus()
          const coldUp = [...snap(c, cf), c.ctrl.tallest[466]]
          setV(c, 1.29, 340, 584); const coldDown = [...snap(c, cf), c.ctrl.tallest[466]]; c.ctrl.dispose()
          const bs = mkNextEnv({ pageMode, w: 466, ih: 345, vw: 340, vh: 252, scale: 1.29 })
          bs.mkField('textarea-mindbox').focus(); const bs0 = bs.ctrl.shown
          bs.pWin.innerHeight = 800; setV(bs, 1.29, 340, 584)
          bs.pWin.innerHeight = 345; setV(bs, 1.29, 340, 252)
          rCold.push([coldUp, coldDown, [bs0, bs.ctrl.shown]]); bs.ctrl.dispose()

          // Following height (scale-1 width lag + pinch), zoomed turn & one caret look per opening
          const fl = mkNextEnv({ pageMode, w: 466, ih: 800, vh: 800 }); fl.ctrl.show()
          const ff = fl.mkField('textarea-mindbox'); ff.focus(); fl.pWin.innerHeight = 345
          const follow = [[1, 409, 303], ...steps].map(([s, w, h]) => (setV(fl, s, w, h), snap(fl, ff)))
          Object.assign(fl.pWin, { innerWidth: 800, innerHeight: 466 })
          setV(fl, 1.29, 620, 194); const turnUp = snap(fl, ff)
          setV(fl, 1.29, 620, 361); const turnDown = [...snap(fl, ff), fl.ctrl.tallest[466], fl.ctrl.tallest[800]]
          fl.ctrl.dispose()
          const ca = mkNextEnv({ pageMode, w: 466, ih: 800, vh: 800, source: turned('caret_clear', true) }); ca.ctrl.show()
          let looks = 0; const origClear = ca.ctrl.clear; ca.ctrl.clear = () => { looks++; return origClear() }
          const caf = ca.mkField('textarea-mindbox'); caf.closest = () => null; caf.focus()
          setV(ca, 1, 466, 345); ca.advance(200); const l1 = looks
          for (const [s, w, h] of steps) { setV(ca, s, w, h); ca.advance(200) }
          const lPinch = looks
          setV(ca, 1.29, 340, 584); ca.advance(200); setV(ca, 1.29, 340, 252); ca.advance(200)
          rFollow.push([follow, turnUp, turnDown, [l1, lPinch, looks, ca.ctrl.cleared]]); ca.ctrl.dispose()
        }
        const eP = [[kb, kb, kb], true, [...kb, ''], mn, [...kb, '']], eS = [...mn, 800]
        const eC = [[...kb, 345], [...mn, 800], ['main', 'keyboard']], eF = [[kb, kb, kb, kb], kb, [...mn, 800, 466], [1, 1, 2, true]]
        check('pinch-zoom replay (14j, Body & Page): stays keyboard across pinch drift with 0 blurs and visible after rest, closes/reopens while zoomed & says/aside_probe agree', rPinch, [eP, eP])
        check('pinch-zoom implausible-height guard (14j, Body & Page): skewed 233x800 sample does not poison tallest[466] or reopen keyboard', rSkew, [eS, eS])
        check('pinch-zoom cold start (14j, Body & Page): zoomed cold start detects keyboard via innerHeight - H > 150; both-short waits for taller sample', rCold, [eC, eC])
        check('pinch-zoom following height, zoomed turn & caret look (14j, Body & Page): scale-1 width lag and pinch stay keyboard when window follows, zoomed turn keeps 0 blurs and own width key, and caret looks once per opening', rFollow, [eF, eF])
      }
    }
  }
    // ---- marked native shell safe-area edges (Body and Page) ----------------------------------
    {
      const mkDoc = (edges, trans) => {
        const el = new FakeNode('html')
        if (edges) el.setAttribute('data-mindpage-edges', '')
        if (trans !== undefined) el.dataset.translucent = trans
        return { documentElement: el }
      }
      const gate = [
        [false, undefined],
        [true, undefined],
        [false, 'active'],
        [true, 'pending'],
        [true, 'active'],
      ].map(([e, t]) => v1('key_buttons_shell_edges(__args.d)', { d: mkDoc(e, t) }))

      // Reviewer's exact 669x951 fast regression pair + 2-floor + desktop-split glass
      const s34 = { left: 0, right: 0, bottom: 34 }
      const sLand = { left: 59, right: 21, bottom: 21 }
      const ig = (x, y, vw, vh, mode, floor, safe) =>
        v1('key_buttons_in_glass(__args.x, __args.y, __args.vw, __args.vh, __args.mode, false, KEY_BUTTONS_LOOK, 0, __args.floor, false, false, __args.safe)', { x, y, vw, vh, mode, floor, safe })
      const glassChecks = [
        ig(325, 891, 669, 951, 'mobile', 0, s34),
        ig(325, 930, 669, 951, 'mobile', 0, s34),
        ig(325, 891, 669, 951, 'mobile', 0, { left: 0, right: 0, bottom: 0 }),
        ig(325, 930, 669, 951, 'mobile', 0, { left: 0, right: 0, bottom: 0 }),
        ig(20, 860, 669, 951, 'mobile', 259, sLand),
        ig(240, 860, 669, 951, 'mobile', 259, sLand),
        ig(300, 860, 669, 951, 'mobile', 259, sLand),
        ig(325, 940, 669, 951, 'mobile', 259, sLand),
        ig(790, 555, 800, 600, 'desktop-split', 0, sLand),
        ig(480, 555, 800, 600, 'desktop-split', 0, sLand),
        ig(750, 590, 800, 600, 'desktop-split', 0, sLand),
      ]

      // Packing & placement under side/bottom insets (reload, backdrop merge, pill, keyboard row)
      const packChecks = [
        v1('key_buttons_reload_shown({ innerWidth: 402, matchMedia: () => ({ matches: true }) }, { up: false }, "main", KEY_BUTTONS_LOOK, KEY_BUTTONS_PARTS)'),
        v1('key_buttons_reload_shown({ innerWidth: 402, matchMedia: () => ({ matches: true }) }, { up: false }, "main", KEY_BUTTONS_LOOK, KEY_BUTTONS_PARTS, __args.s)', { s: sLand }),
        v1('key_buttons_backdrop({ innerWidth: 520, matchMedia: () => ({ matches: false }) }, { up: false }, null, KEY_BUTTONS_LOOK)'),
        v1('key_buttons_backdrop({ innerWidth: 520, matchMedia: () => ({ matches: false }) }, { up: false }, null, KEY_BUTTONS_LOOK, __args.s)', { s: sLand }),
        v1('key_buttons_pill_box(402, "mobile", true, KEY_BUTTONS_LOOK, KEY_BUTTONS_PARTS, 0, false, __args.s)', { s: { left: 0, right: 0, bottom: 34 } }),
        v1('key_buttons_pill_box(482, "mobile", true, KEY_BUTTONS_LOOK, KEY_BUTTONS_PARTS, 0, false, __args.s)', { s: { left: 59, right: 21, bottom: 34 } }),
        v1('key_buttons_pill_box(402, "mobile", true, KEY_BUTTONS_LOOK, KEY_BUTTONS_PARTS, 0, false, __args.s)', { s: sLand }),
      ]
      const kbBase = v1('key_buttons_keyboard_layout({ width: 402, height: 500, offsetLeft: 0, offsetTop: 12 }, KEY_BUTTONS_KEYBOARD_ROW, KEY_BUTTONS_LOOK)')
      const kbLand = v1('key_buttons_keyboard_layout({ width: 402, height: 500, offsetLeft: 0, offsetTop: 12 }, KEY_BUTTONS_KEYBOARD_ROW, KEY_BUTTONS_LOOK, __args.s)', { s: { left: 59, right: 21, bottom: 34 } })
      const kbSwap = v1('key_buttons_keyboard_layout({ width: 402, height: 500, offsetLeft: 0, offsetTop: 12 }, KEY_BUTTONS_KEYBOARD_ROW, KEY_BUTTONS_LOOK, __args.s)', { s: { left: 21, right: 59, bottom: 34 } })
      const cssUnmarked = v1('key_buttons_css(KEY_BUTTONS_LOOK)')
      const cssMarked = v1('key_buttons_css(KEY_BUTTONS_LOOK, 0, 0, false, 0, 0, 0, false, null, __args.s)', { s: sLand })

      check(
        'shell edges geometry: two-attribute gate, glass hit test (669x951 891/930, 2-floor, split), side/bottom packing, keyboard edge, and scoped CSS',
        [
          gate,
          glassChecks,
          packChecks.slice(0, 4),
          [packChecks[4].left, packChecks[4].bottom, packChecks[4].width],
          [packChecks[5].left, packChecks[5].bottom, packChecks[5].width],
          packChecks[6],
          [kbLand.top === kbBase.top, kbSwap.top === kbBase.top, kbLand.kept.length < kbBase.kept.length, kbLand.left + kbLand.width, kbSwap.left + kbSwap.width],
          [
            cssUnmarked.includes('data-mindpage-edges'),
            cssMarked.includes("html[data-mindpage-edges][data-translucent='active'] .key-buttons:not(.keyboard) { right: calc(46px + env(safe-area-inset-right, 0px)); bottom: calc(6px + env(safe-area-inset-bottom, 0px)) }"),
            cssMarked.includes("html[data-mindpage-edges][data-translucent='active'] .key-buttons-bg { bottom: env(safe-area-inset-bottom, 0px) }"),
            cssMarked.includes('width: 319px;'),
          ],
        ],
        [
          [false, false, false, false, true],
          [true, false, false, true, true, true, false, false, true, false, false],
          [true, false, 'desktop-split', 'desktop-strip'],
          [48, 40, 42],
          [107, 40, 42],
          null,
          [true, true, true, 361, 323],
          [false, true, true, true],
        ]
      )

      // Controller table in Body first, then Page: ResizeObserver inset changes without resize,
      // zero scroll-dispatch reads, real glass_start, Page lift baseline & recovery, single-attr controls, dispose
      const runMode = pageMode => {
        const singleAttr = [
          [false, undefined],
          [true, undefined],
          [false, 'active'],
        ].map(([edges, trans]) => {
          const root = new FakeNode('html')
          if (pageMode) root.setAttribute('data-scroller', 'page')
          if (edges) root.setAttribute('data-mindpage-edges', '')
          if (trans) root.dataset.translucent = trans
          const d = Object.assign(new FakeNode('document'), { head: new FakeNode('head'), body: new FakeNode('body'), documentElement: root, activeElement: null, visibilityState: 'visible', createElement: tag => new FakeNode(tag), createElementNS: (_, tag) => new FakeNode(tag), hasFocus: () => true })
          const vp = Object.assign(new FakeNode('viewport'), { width: 669, height: 951, scale: 1, offsetLeft: 0, offsetTop: 0, pageTop: 0 })
          const w = Object.assign(new FakeNode('window'), { innerWidth: 669, innerHeight: 951, scrollY: 0, visualViewport: vp, matchMedia: q => (q == '(pointer: coarse)' ? Object.assign(new FakeNode('media'), { matches: true }) : { matches: false }) })
          let obsCount = 0
          class FakeRO { observe() { obsCount++ } disconnect() {} }
          const ev = vm.createContext({ window: w, document: d, ResizeObserver: FakeRO, _this: { id: 'k', deephash: 'h', dispatch_task: () => ({}) }, _item: l => (l == '#key_buttons' ? { id: 'k' } : null), _items: () => [], console, performance: { now: () => 1000 }, setTimeout, clearTimeout, setInterval: () => null, clearInterval })
          vm.runInContext(code, ev)
          const c = vm.runInContext('key_buttons_create()', ev)
          const res = [c.safe, d.body.children.some(n => n.className == 'key-buttons-safe'), obsCount, c.style.textContent.includes('data-mindpage-edges')]
          c.dispose()
          return res
        })

        let cur = { left: 0, right: 0, bottom: 34 }
        let probeReads = 0
        let obsCbs = []
        let obsDisconnected = 0
        let now = 300000
        let tid = 0
        const timers = new Map()
        const rootProps = {}
        const root = Object.assign(new FakeNode('html'), {
          style: { setProperty: (k, v) => (rootProps[k] = v), removeProperty: k => delete rootProps[k] },
        })
        if (pageMode) root.setAttribute('data-scroller', 'page')
        root.setAttribute('data-mindpage-edges', '')
        root.dataset.translucent = 'active'
        root.clientWidth = 669
        root.clientHeight = 951
        root.scrollHeight = 2800
        const d = Object.assign(new FakeNode('document'), {
          head: new FakeNode('head'),
          body: new FakeNode('body'),
          documentElement: root,
          activeElement: null,
          visibilityState: 'visible',
          createElement: tag => {
            const n = new FakeNode(tag)
            const origAppend = n.appendChild.bind(n)
            n.appendChild = ch => {
              if (n.className == 'key-buttons-safe' && ch.tag == 'i') {
                n.getBoundingClientRect = () => { probeReads++; return { width: cur.left, height: cur.bottom } }
                ch.getBoundingClientRect = () => { probeReads++; return { width: cur.right, height: 0 } }
              }
              return origAppend(ch)
            }
            return n
          },
          createElementNS: (_, tag) => new FakeNode(tag),
          hasFocus: () => true,
          querySelector: sel => (sel == '.items' ? Object.assign(new FakeNode('div'), { getBoundingClientRect: () => ({ height: 2800 }) }) : null),
        })
        const vp = Object.assign(new FakeNode('viewport'), { width: 669, height: 951, scale: 1, offsetLeft: 0, offsetTop: 0, pageTop: 0 })
        const w = Object.assign(new FakeNode('window'), {
          innerWidth: 669,
          innerHeight: 951,
          scrollY: 0,
          visualViewport: vp,
          matchMedia: q => (q == '(pointer: coarse)' ? Object.assign(new FakeNode('media'), { matches: true }) : { matches: false }),
          _focused: true,
        })
        class FakeRO {
          constructor(cb) { this.cb = cb; this.targets = [] }
          observe(el) { this.targets.push(el); if (el.className == 'key-buttons-safe') obsCbs.push(this) }
          disconnect() { obsDisconnected++ }
        }
        const fakeSetTimeout = (fn, ms = 0) => { const id = ++tid; timers.set(id, { fn, at: now + ms }); return id }
        const fakeClearTimeout = id => timers.delete(id)
        const advance = ms => {
          const end = now + ms
          while (true) {
            let pick = null
            for (const [id, t] of timers) if (t.at <= end && (!pick || t.at < pick[1].at)) pick = [id, t]
            if (!pick) break
            timers.delete(pick[0])
            now = pick[1].at
            pick[1].fn()
          }
          now = end
        }
        const ev = vm.createContext({
          window: w,
          document: d,
          ResizeObserver: FakeRO,
          _this: { id: 'k', deephash: 'h', dispatch_task: () => ({}) },
          _item: l => (l == '#key_buttons' ? { id: 'k' } : null),
          _items: () => [],
          console,
          performance: { now: () => now },
          setTimeout: fakeSetTimeout,
          clearTimeout: fakeClearTimeout,
          setInterval: () => null,
          clearInterval: () => {},
        })
        vm.runInContext(code, ev)
        const c = vm.runInContext('key_buttons_create()', ev)
        c.show()
        const pane = c.backdrop.children[0]
        let frameRise = 0
        const barRect = () => {
          if (root.dataset.keyButtonsLift == 'away') return { top: 0, bottom: 0, width: 0, height: 0 }
          if (root.dataset.keyButtonsLift == 'placed') {
            const liftPx = parseFloat(rootProps['--key-buttons-lift'] || '0')
            const bot = root.clientHeight - 6 - cur.bottom + liftPx - vp.pageTop
            return { top: bot - 32, bottom: bot, width: 260, height: 32 }
          }
          const bot = w.innerHeight - 6 - cur.bottom - frameRise
          return { top: bot - 32, bottom: bot, width: 260, height: 32 }
        }
        c.bar.getBoundingClientRect = barRect
        pane.getBoundingClientRect = () => {
          const bot = barRect().bottom + 6
          return { left: 0, right: w.innerWidth, top: bot - 44, bottom: bot, width: w.innerWidth, height: 44 }
        }
        const probeTap = (x, y) => {
          const target = new FakeNode('div')
          const down = d.fire('mousedown', { target, clientX: x, clientY: y, isTrusted: true })
          const clk = d.fire('click', { target, clientX: x, clientY: y, detail: 1, isTrusted: true })
          return [down.prevented, clk.prevented]
        }
        const glass669 = [probeTap(325, 891), probeTap(325, 930)]

        // Scroll dispatch must perform 0 probe reads
        probeReads = 0
        w.fire('scroll')
        vp.fire('scroll')
        const scrollProbeReads = probeReads

        // Inset change without resize: 0/0/34 -> 59/21/21 -> swapped 21/59/21 -> 0/0/0 at 402px with 2 guests + pill
        w.innerWidth = 402
        vp.width = 402
        w.fire('resize')
        const pillHeights = []
        w._key_buttons_pill = { name: 'v', icon: 'M0 0', press: () => {}, change: s => pillHeights.push([s.drawn, s.height]) }
        w._key_buttons_guests = { buttons: [{ name: 'a', icon: 'M0 0' }, { name: 'b', icon: 'M0 0' }] }
        c.guest()
        c.pill()
        const reloadBefore = !c.reloader.hidden
        const floorBefore = c.guest_floor
        const pillBefore = [c.pill_box?.left, c.pill_box?.bottom, c.pill_height]

        cur = { left: 59, right: 21, bottom: 21 }
        if (pageMode) w.fire('orientationchange')
        obsCbs.forEach(o => o.cb())
        advance(1600)
        const afterLand = [!c.reloader.hidden, c.guest_floor, c.pill_box, c.safe]

        cur = { left: 21, right: 59, bottom: 21 }
        obsCbs.forEach(o => o.cb())
        const afterSwap = [!c.reloader.hidden, c.guest_floor, c.safe]

        // Restore 669x951 & 0/0/34 and test Page lift baseline + recovery (Page mode only)
        w.innerWidth = 669
        vp.width = 669
        cur = { left: 0, right: 0, bottom: 34 }
        w.fire('resize')
        let pageLift = null
        if (pageMode) {
          advance(1600)
          const steadyState = root.dataset.keyButtonsLift ?? ''
          vp.pageTop = 500
          w.scrollY = 500
          vp.offsetTop = 24
          frameRise = 24
          w.fire('scroll')
          vp.fire('scroll')
          advance(500)
          const lifted = [root.dataset.keyButtonsLift ?? '', rootProps['--key-buttons-lift'], Math.round(barRect().bottom)]
          // Independent Page lift_fix ordering: inset changes before lift_fix fires, observer delivers after
          const pillAt669Before = [c.pill_box?.left, c.pill_box?.width]
          advance(290)
          cur = { left: 59, right: 21, bottom: 34 }
          const liftFixReadsBefore = probeReads
          advance(20)
          const liftFixReads = probeReads - liftFixReadsBefore
          obsCbs.forEach(o => o.cb())
          const pillAt669After = [c.pill_box?.left, c.pill_box?.width]
          cur = { left: 0, right: 0, bottom: 34 }
          obsCbs.forEach(o => o.cb())
          vp.offsetTop = 0
          frameRise = 0
          w.fire('scroll')
          vp.fire('scroll')
          advance(500)
          const recovered = [root.dataset.keyButtonsLift ?? '', Math.round(barRect().bottom)]
          pageLift = [steadyState, lifted, [pillAt669Before, liftFixReads, pillAt669After], recovered]
        }

        const probeHasTag = d.body.children.find(n => n.className == 'key-buttons-safe')?.dataset?.keyButtons ?? null
        c.dispose()
        const disposed = [d.body.children.some(n => n.className == 'key-buttons-safe'), obsDisconnected > 0]
        return { singleAttr, glass669, scrollProbeReads, reloadBefore, floorBefore, pillBefore, afterLand, afterSwap, pageLift, probeHasTag, disposed }
      }

      const bodyRes = runMode(false)
      const pageRes = runMode(true)
      const expSingle = [
        [{ left: 0, right: 0, bottom: 0 }, false, 0, false],
        [{ left: 0, right: 0, bottom: 0 }, false, 0, false],
        [{ left: 0, right: 0, bottom: 0 }, false, 0, false],
      ]
      // Defect 2: desktop strip at 520x951 with fine pointer, 59/21/21, no guests/pill -> clip, outline and hit at (490, 909)
      const runDeskStrip = pageMode => {
        let cur = { left: 59, right: 21, bottom: 21 }
        const obsCbs = []
        const root = Object.assign(new FakeNode('html'), { style: { setProperty: () => {}, removeProperty: () => {} } })
        if (pageMode) root.setAttribute('data-scroller', 'page')
        root.setAttribute('data-mindpage-edges', '')
        root.dataset.translucent = 'active'
        root.clientWidth = 520
        root.clientHeight = 951
        root.scrollHeight = 2000
        const d = Object.assign(new FakeNode('document'), {
          head: new FakeNode('head'),
          body: new FakeNode('body'),
          documentElement: root,
          activeElement: null,
          visibilityState: 'visible',
          createElement: tag => {
            const n = new FakeNode(tag)
            const origAppend = n.appendChild.bind(n)
            n.appendChild = ch => {
              if (n.className == 'key-buttons-safe' && ch.tag == 'i') {
                n.getBoundingClientRect = () => ({ width: cur.left, height: cur.bottom })
                ch.getBoundingClientRect = () => ({ width: cur.right, height: 0 })
              }
              return origAppend(ch)
            }
            return n
          },
          createElementNS: (_, tag) => new FakeNode(tag),
          hasFocus: () => true,
        })
        const vp = Object.assign(new FakeNode('viewport'), { width: 520, height: 951, scale: 1, offsetLeft: 0, offsetTop: 0, pageTop: 0 })
        const w = Object.assign(new FakeNode('window'), {
          innerWidth: 520,
          innerHeight: 951,
          scrollY: 0,
          visualViewport: vp,
          matchMedia: () => Object.assign(new FakeNode('media'), { matches: false }),
          _focused: true,
        })
        class FakeRO {
          constructor(cb) { this.cb = cb }
          observe(el) { if (el.className == 'key-buttons-safe') obsCbs.push(this) }
          disconnect() {}
        }
        const ev = vm.createContext({
          window: w,
          document: d,
          ResizeObserver: FakeRO,
          _this: { id: 'k', deephash: 'h', dispatch_task: () => ({}) },
          _item: l => (l == '#key_buttons' ? { id: 'k' } : null),
          _items: () => [],
          console,
          performance: { now: () => 1000 },
          setTimeout,
          clearTimeout,
          setInterval: () => null,
          clearInterval,
        })
        vm.runInContext(code, ev)
        const c = vm.runInContext('key_buttons_create()', ev)
        c.show()
        const pane = c.backdrop.children[0]
        const frame = c.backdrop.children[1]
        pane.getBoundingClientRect = () => ({ left: 0, right: w.innerWidth, top: w.innerHeight - cur.bottom - 44, bottom: w.innerHeight - cur.bottom, width: w.innerWidth, height: 44 })
        const tap = (x, y) => {
          const target = new FakeNode('div')
          const down = d.fire('mousedown', { target, clientX: x, clientY: y, isTrusted: true })
          const clk = d.fire('click', { target, clientX: x, clientY: y, detail: 1, isTrusted: true })
          return [down.prevented, clk.prevented]
        }
        const at520 = [
          c.bg_mode,
          c.guest_strip,
          c.style.textContent.includes("clip-path: path('M 0 0 H 560 V 44 H 0 Z')"),
          frame.innerHTML.includes('d="M 0 36.5 H 560"'),
          tap(490, 909),
          tap(490, 940),
        ]
        // Left-only inset change (59/0/21 -> 45/0/21) invalidates and updates clip & outline
        cur = { left: 59, right: 0, bottom: 21 }
        obsCbs.forEach(o => o.cb())
        const left59 = [c.guest_strip, c.style.textContent.includes("clip-path: path('M 0 0 H 539 V 44 H 0 Z')"), frame.innerHTML.includes('d="M 0 36.5 H 539"')]
        cur = { left: 45, right: 0, bottom: 21 }
        obsCbs.forEach(o => o.cb())
        const left45 = [c.guest_strip, c.style.textContent.includes("clip-path: path('M 0 0 H 525 V 44 H 0 Z')"), frame.innerHTML.includes('d="M 0 36.5 H 525"')]
        // Zero-inset desktop strip preserves guest_strip = 0 and 480 bound
        w.innerWidth = 440
        vp.width = 440
        cur = { left: 0, right: 0, bottom: 0 }
        w.fire('resize')
        const zero440 = [c.bg_mode, c.guest_strip, c.style.textContent.includes("clip-path: path('M 0 0 H 480 V 44 H 0 Z')")]
        // Cut 2: repeated show() with unchanged nav compact state does not rewrite nav_strip.className,
        // while compact transitions write once each
        let navWrites = 0
        let navCls = c.nav_strip.className
        Object.defineProperty(c.nav_strip, 'className', {
          configurable: true,
          get: () => navCls,
          set: v => { navWrites++; navCls = v },
        })
        c.show()
        c.show()
        const navUnchanged = navWrites
        cur = { left: 60, right: 60, bottom: 21 }
        obsCbs.forEach(o => o.cb())
        const navToCompact = [navWrites, navCls]
        c.show()
        const navCompactUnchanged = navWrites
        cur = { left: 0, right: 0, bottom: 0 }
        obsCbs.forEach(o => o.cb())
        const navFromCompact = [navWrites, navCls]
        c.dispose()
        return { at520, left59, left45, zero440, navWrites: [navUnchanged, navToCompact, navCompactUnchanged, navFromCompact] }
      }
      const deskBody = runDeskStrip(false)
      const deskPage = runDeskStrip(true)
      // Cut 1: unmarked desktop key_buttons_backdrop reads win.innerWidth once
      let deskIwReads = 0
      const deskWin = { get innerWidth() { deskIwReads++; return 520 }, matchMedia: () => ({ matches: false }) }
      const deskMode = v1('key_buttons_backdrop(__args.w, { up: false }, null, KEY_BUTTONS_LOOK)', { w: deskWin })
      check(
        'shell edges desktop strip (Body & Page): 520x951 with 59/21/21 emits 560 clip/outline matching (490, 909) hit, left-only invalidates, zero-inset stays 480, single backdrop innerWidth read, zero unchanged and single-write compact nav transitions',
        [deskBody, deskPage, [deskMode, deskIwReads]],
        [
          { at520: ['desktop-strip', 560, true, true, [1, 1], [0, 0]], left59: [539, true, true], left45: [525, true, true], zero440: ['desktop-strip', 0, true], navWrites: [0, [1, 'key-buttons-nav compact'], 1, [2, 'key-buttons-nav']] },
          { at520: ['desktop-strip', 560, true, true, [1, 1], [0, 0]], left59: [539, true, true], left45: [525, true, true], zero440: ['desktop-strip', 0, true], navWrites: [0, [1, 'key-buttons-nav compact'], 1, [2, 'key-buttons-nav']] },
          ['desktop-split', 1],
        ]
      )

      // Defect 3: pinched keyboard row left clamp at 201 (21/59/21 and 59/21/21), panned offsetLeft=40, and 56-case bounds sweep
      const kbAt = (width, offsetLeft, safe, rowExpr) =>
        v1(`key_buttons_keyboard_layout({ width: __args.w, height: 500, offsetLeft: __args.ox, offsetTop: 12 }, ${rowExpr}, KEY_BUTTONS_LOOK, __args.s)`, { w: width, ox: offsetLeft, s: safe })
      const s21_59 = { left: 21, right: 59, bottom: 21 }
      const s59_21 = { left: 59, right: 21, bottom: 21 }
      const mb201 = kbAt(201, 0, s21_59, 'KEY_BUTTONS_KEYBOARD_MINDBOX_ROW')
      const ed201 = kbAt(201, 0, s21_59, 'KEY_BUTTONS_KEYBOARD_EDITOR_ROW')
      const mb201Rev = kbAt(201, 0, s59_21, 'KEY_BUTTONS_KEYBOARD_MINDBOX_ROW')
      const ed201Rev = kbAt(201, 0, s59_21, 'KEY_BUTTONS_KEYBOARD_EDITOR_ROW')
      const mb201Pan = kbAt(201, 40, s21_59, 'KEY_BUTTONS_KEYBOARD_MINDBOX_ROW')
      const ed201PanRev = kbAt(201, 40, s59_21, 'KEY_BUTTONS_KEYBOARD_EDITOR_ROW')
      const sFrac = { left: 21.3, right: 58.7, bottom: 21 }
      const mb188Frac = kbAt(188, 0, sFrac, 'KEY_BUTTONS_KEYBOARD_MINDBOX_ROW')
      const ed188Frac = kbAt(188, 0, sFrac, 'KEY_BUTTONS_KEYBOARD_EDITOR_ROW')
      const mb187_99 = kbAt(187.99, 0, s21_59, 'KEY_BUTTONS_KEYBOARD_MINDBOX_ROW')
      const ed187_99 = kbAt(187.99, 0, s21_59, 'KEY_BUTTONS_KEYBOARD_EDITOR_ROW')
      const mb201FracPan = kbAt(201, 0.25, s21_59, 'KEY_BUTTONS_KEYBOARD_MINDBOX_ROW')
      const ed201FracPan = kbAt(201, 0.25, s21_59, 'KEY_BUTTONS_KEYBOARD_EDITOR_ROW')
      const mb160Part = kbAt(160, 0, s21_59, 'KEY_BUTTONS_KEYBOARD_MINDBOX_ROW')
      const ed160Part = kbAt(160, 0, s21_59, 'KEY_BUTTONS_KEYBOARD_EDITOR_ROW')
      const round6 = n => Math.round(n * 1e6) / 1e6
      const sweepFailed = []
      for (const w of [188, 195, 201, 207, 220, 260, 402]) {
        for (const ox of [0, 40]) {
          for (const s of [s21_59, s59_21]) {
            for (const rowExpr of ['KEY_BUTTONS_KEYBOARD_MINDBOX_ROW', 'KEY_BUTTONS_KEYBOARD_EDITOR_ROW']) {
              const r = kbAt(w, ox, s, rowExpr)
              const ok = r.left >= ox + s.left && r.left + r.width <= ox + w - s.right && r.top === 480 && r.kept.some(k => k.name == 'done')
              if (!ok) sweepFailed.push([w, ox, s.left, s.right, rowExpr, r.left, r.left + r.width])
            }
          }
        }
      }
      check(
        'shell edges pinched keyboard row clamp: 201 px 21/59/21 sits at 21..129, reversed 59/21/21 at 59..167, panned offsetLeft=40 clamped, fractional 188/187.99/pan 0.25 and partial-fit 160 keep Done inside right edge, and all 56 bounds checks pass',
        [
          [mb201.left, mb201.left + mb201.width, mb201.top, ed201.left, ed201.left + ed201.width, ed201.top],
          [mb201Rev.left, mb201Rev.left + mb201Rev.width, ed201Rev.left, ed201Rev.left + ed201Rev.width],
          [mb201Pan.left, mb201Pan.left + mb201Pan.width, ed201PanRev.left, ed201PanRev.left + ed201PanRev.width],
          [mb188Frac.left, mb188Frac.left + mb188Frac.width, ed188Frac.left, ed188Frac.left + ed188Frac.width],
          [round6(mb187_99.left), mb187_99.left + mb187_99.width, round6(ed187_99.left), ed187_99.left + ed187_99.width],
          [mb201FracPan.left, mb201FracPan.left + mb201FracPan.width, ed201FracPan.left, ed201FracPan.left + ed201FracPan.width],
          [
            mb160Part.left,
            mb160Part.left + mb160Part.width,
            mb160Part.kept[mb160Part.kept.length - 1]?.name,
            ed160Part.left,
            ed160Part.left + ed160Part.width,
            ed160Part.kept[ed160Part.kept.length - 1]?.name,
          ],
          sweepFailed,
        ],
        [
          [21, 129, 480, 21, 129, 480],
          [59, 167, 59, 167],
          [61, 169, 99, 207],
          [21.3, 129.3, 21.3, 129.3],
          [20.99, 128.99, 20.99, 128.99],
          [21.25, 129.25, 21.25, 129.25],
          [-7, 101, 'done', -7, 101, 'done'],
          [],
        ]
      )

      check(
        'shell edges controller (Body & Page): single-attr controls inert, glass 891/930, 0 scroll probe reads, ResizeObserver inset swap without resize, Page lift baseline/20 ms probeReads/recovery, and dispose',
        [
          [bodyRes.singleAttr, pageRes.singleAttr],
          [bodyRes.glass669, pageRes.glass669],
          [bodyRes.scrollProbeReads, pageRes.scrollProbeReads],
          [bodyRes.reloadBefore, bodyRes.afterLand[0], bodyRes.afterLand[1], bodyRes.afterSwap[0], bodyRes.afterLand[1] - bodyRes.afterSwap[1], bodyRes.afterLand[2], bodyRes.pillBefore],
          [pageRes.reloadBefore, pageRes.afterLand[0], pageRes.afterLand[1], pageRes.afterSwap[0], pageRes.afterLand[1] - pageRes.afterSwap[1], pageRes.afterLand[2], pageRes.pillBefore],
          pageRes.pageLift,
          [bodyRes.probeHasTag, pageRes.probeHasTag, bodyRes.disposed, pageRes.disposed],
        ],
        [
          [expSingle, expSingle],
          [[[1, 1], [0, 0]], [[1, 1], [0, 0]]],
          [0, 0],
          [true, false, 199, false, 38, null, [48, 40, 122]],
          [true, false, 199, false, 38, null, [48, 40, 122]],
          ['', ['placed', '500px', 911], [[60, 147], 2, [119, 67]], ['', 911]],
          [null, null, [false, true], [false, true]],
        ]
      )
    }
  // ---- preview-only cold-start focus diagnostic (barfocus, Body & Page) ---------------------
  {
    const BARFOCUS_RE = /^barfocus (start|late) doc=(0|1|na) app=(0|1|na) vis=(visible|hidden|na) active=(none|body|root|textarea|input|other) away=(0|1|na) row=(main|keyboard|none)$/
    const mkFocusEnv = (opts = {}) => {
      let now = opts.startNow ?? 100_000
      let tid = 0
      const timers = new Map()
      const intervals = []
      const timeouts = []
      const diags = []
      const warns = []
      const storageOps = []
      const rootProps = {}
      const raw = {}
      let hasFocus = opts.hasFocus ?? false
      const root = Object.assign(new FakeNode('html'), {
        attrs: opts.pageMode ? { 'data-scroller': 'page' } : {},
        getAttribute(k) { return this.attrs[k] ?? null },
        dataset: raw,
        clientWidth: opts.w ?? 390,
        clientHeight: opts.ih ?? 844,
        scrollHeight: 2400,
        style: {
          setProperty(k, v) { rootProps[k] = v },
          removeProperty(k) { delete rootProps[k] },
          getPropertyValue(k) { return rootProps[k] ?? '' },
        },
        scrollTo() {},
        scroll() {},
      })
      if (opts.noClassList) Object.defineProperty(root, 'classList', { get: () => undefined, configurable: true })
      const body = new FakeNode('body')
      const doc = Object.assign(new FakeNode('document'), {
        documentElement: root,
        scrollingElement: root,
        head: new FakeNode('head'),
        body,
        activeElement: opts.active === 'root' ? root : opts.active === 'none' ? null : opts.active ?? body,
        visibilityState: 'vis' in opts ? opts.vis : 'visible',
        createElement: tag => new FakeNode(tag),
        createElementNS: (_ns, tag) => new FakeNode(tag),
        querySelector: () => null,
      })
      if (opts.hasFocusMode === 'missing') delete doc.hasFocus
      else if (opts.hasFocusMode === 'throw') doc.hasFocus = () => { throw new Error('hasFocus boom') }
      else if (opts.hasFocusMode === 'nonbool') doc.hasFocus = () => 1
      else doc.hasFocus = () => hasFocus
      if (opts.visThrow) Object.defineProperty(doc, 'visibilityState', { get() { throw new Error('vis boom') }, configurable: true })

      const view = Object.assign(new FakeNode('viewport'), {
        width: opts.vw ?? opts.w ?? 390,
        height: opts.vh ?? opts.ih ?? 844,
        scale: 1,
        offsetLeft: 0,
        offsetTop: 0,
        pageTop: 0,
      })
      const ptr = Object.assign(new FakeNode('media'), { matches: opts.coarse ?? true })
      const win = Object.assign(new FakeNode('window'), {
        innerWidth: opts.w ?? 390,
        innerHeight: opts.ih ?? 844,
        scrollY: 0,
        visualViewport: view,
        _scroller: () => root,
        _items: () => [],
        location: { origin: 'https://olcan.com', reload: () => {} },
        matchMedia: q => (q == '(pointer: coarse)' ? ptr : { matches: false }),
        scrollTo() {},
        scroll() {},
        requestAnimationFrame: () => 0,
        cancelAnimationFrame: () => {},
        setTimeout: (fn, ms) => {
          const h = { id: ++tid, fn, ms: ms || 0, at: now + (ms || 0), repeat: false, active: true, unref() {} }
          timers.set(h.id, h)
          timeouts.push(h)
          return h
        },
        clearTimeout: h => { if (h) { h.active = false; timers.delete(h.id) } },
        setInterval: (fn, ms) => {
          const h = { id: ++tid, fn, ms, at: now + ms, repeat: true, active: true, unref() {} }
          timers.set(h.id, h)
          intervals.push(h)
          return h
        },
        clearInterval: h => { if (h) { h.active = false; timers.delete(h.id) } },
      })
      if (opts.focusedMode === 'missing') { /* leave _focused undefined */ }
      else if (opts.focusedMode === 'throw') Object.defineProperty(win, '_focused', { get() { throw new Error('focused boom') }, configurable: true })
      else if (opts.focusedMode === 'nonbool') win._focused = 'yes'
      else win._focused = opts.focused ?? false

      if (opts.writer === 'missing') { /* leave _warn_diagnostic undefined */ }
      else if (opts.writer === 'nonfn') win._warn_diagnostic = 42
      else if (opts.writer === 'getterThrow') Object.defineProperty(win, '_warn_diagnostic', { get() { throw new Error('getter boom') }, configurable: true })
      else if (typeof opts.writer == 'function') Object.defineProperty(win, '_warn_diagnostic', { value: opts.writer, configurable: true, writable: true })
      else Object.defineProperty(win, '_warn_diagnostic', { value: m => diags.push(m), configurable: true, writable: true })

      const _this = {
        id: 'keys-bf',
        deephash: 'bf-1',
        dispatch_task(name, fn, delay, repeat) { return { name, fn, delay, repeat } },
      }
      const fakeStorage = name => ({
        getItem: k => { storageOps.push(`${name}:get:${k}`); return null },
        setItem: (k, v) => storageOps.push(`${name}:set:${k}=${v}`),
        removeItem: k => storageOps.push(`${name}:rm:${k}`),
      })
      const makeCtx = deephash => {
        const curThis = { ..._this, deephash }
        const c = vm.createContext({
          _this: curThis,
          _item: ref => (ref == '#key_buttons' ? { id: 'keys-bf' } : null),
          document: doc,
          window: win,
          KeyboardEvent: FakeKey,
          URL,
          Date: class extends Date { static now() { return now } toLocaleTimeString() { return '12:00:00' } },
          performance: { now: () => now },
          setTimeout: win.setTimeout,
          clearTimeout: win.clearTimeout,
          setInterval: win.setInterval,
          clearInterval: win.clearInterval,
          queueMicrotask: fn => fn(),
          getComputedStyle: () => ({ visibility: 'visible' }),
          localStorage: fakeStorage('localStorage'),
          sessionStorage: fakeStorage('sessionStorage'),
          console: { warn: m => warns.push(String(m)), error: m => warns.push('ERR:' + m), log() {} },
          ResizeObserver: class { observe() {} disconnect() {} },
        })
        vm.runInContext(code, c)
        return c
      }
      const ctx = makeCtx('bf-1')
      const start = () => vm.runInContext(opts.viaReconcile ? '_on_welcome()' : 'key_buttons_create()', ctx)
      const ctrl = opts.deferStart ? null : start()
      const advance = ms => {
        const end = now + ms
        while (true) {
          let next = null
          for (const h of timers.values()) {
            if (h.at <= end && (!next || h.at < next.at || (h.at == next.at && h.id < next.id))) next = h
          }
          if (!next) break
          now = next.at
          if (next.repeat) next.at += next.ms
          else timers.delete(next.id)
          next.fn()
        }
        now = end
      }
      return {
        ctx, makeCtx, start, ctrl: ctrl ?? win._key_buttons, root, body, doc, win, view, ptr,
        diags, warns, storageOps, intervals, timeouts, timers,
        setHasFocus: v => { hasFocus = v },
        setNow: v => { now = v },
        advance,
      }
    }

    // 1. Cold-start start & late, back == null wait, stand() ordering, and 2-line maximum (Body & Page)
    {
      const res = []
      for (const pageMode of [false, true]) {
        // 1a. Unfocused cold start (at t=0) -> start, silent before 3 s, late at 3000 ms, never a 3rd line
        const a = mkFocusEnv({ pageMode, startNow: 0, viaReconcile: true, hasFocus: false, focused: false })
        const atStart = a.diags.slice()
        a.advance(2800)
        const before3s = a.diags.slice()
        a.advance(200)
        const at3s = a.diags.slice()
        a.advance(10_000)
        const after13s = a.diags.slice()
        a.ctrl.dispose()

        // 1b. Late focus with back != null at 3000 ms -> defers until first tick after back clears
        const b = mkFocusEnv({ pageMode, hasFocus: false, focused: false })
        b.advance(2980)
        b.setHasFocus(true)
        b.win._focused = true
        b.win.fire('focus') // arms back = 50 ms (due at 3030)
        b.advance(20) // tick at 3000 ms: back != null -> must NOT emit late yet
        const duringBack = b.diags.length
        b.advance(30) // t = 3030: back fires, clears away, not a tick
        const afterBackTimer = [b.diags.length, b.root.classList.contains('key-buttons-away')]
        b.advance(170) // tick at 3200 ms: back == null -> emits late with settled away=0
        const settled = b.diags.slice()
        b.advance(6000)
        const settledLater = b.diags.length
        b.ctrl.dispose()

        // 1c. Mobile focus without focus event: stand() on the 3000 ms tick clears away BEFORE late reads it
        const c = mkFocusEnv({ pageMode, hasFocus: false, focused: false })
        c.advance(2950)
        c.setHasFocus(true)
        c.win._focused = true
        c.advance(50) // tick at 3000 ms: stand() clears away, then late logs away=0
        const afterStand = c.diags.slice()
        c.ctrl.dispose()

        res.push([atStart, before3s.length, at3s, after13s.length, duringBack, afterBackTimer, settled, settledLater, afterStand])
      }
      const exp = [
        ['barfocus start doc=0 app=0 vis=visible active=body away=1 row=main'],
        1,
        [
          'barfocus start doc=0 app=0 vis=visible active=body away=1 row=main',
          'barfocus late doc=0 app=0 vis=visible active=body away=1 row=main',
        ],
        2,
        1,
        [1, false],
        [
          'barfocus start doc=0 app=0 vis=visible active=body away=1 row=main',
          'barfocus late doc=1 app=1 vis=visible active=body away=0 row=main',
        ],
        2,
        [
          'barfocus start doc=0 app=0 vis=visible active=body away=1 row=main',
          'barfocus late doc=1 app=1 vis=visible active=body away=0 row=main',
        ],
      ]
      check('barfocus cold-start start & late (Body & Page): emits start after guest/pill and late on first >=3 s tick with back==null, at most two lines, defers while back!=null, and samples after stand()', res, [exp, exp])
    }

    // 2. Strict vocabulary & sources: every field value, no raw tags/IDs/names/values, actual root class & cached self.shown (Body & Page)
    {
      const res = []
      for (const pageMode of [false, true]) {
        const lines = []
        const sample = opts => {
          const e = mkFocusEnv({ pageMode, ...opts })
          const l = e.diags[0] ?? null
          e.ctrl.dispose()
          if (l) lines.push(l)
          return l
        }
        const ta = Object.assign(boxed('textarea', 'textarea-mindbox'), { name: 'secret-ta', value: 'top-secret' })
        const inp = Object.assign(new FakeNode('input'), { id: 'secret-in', name: 'password', value: 'hunter2' })
        const div = Object.assign(new FakeNode('div'), { id: 'secret-div' })
        const custom = Object.assign(new FakeNode('custom-secret-widget'), { id: 'secret-widget' })

        const lNone = sample({ active: 'none', hasFocus: true, focused: true })
        const lRoot = sample({ active: 'root', hasFocus: true, focused: true })
        const lTa = sample({ active: ta, hasFocus: true, focused: true, ih: 844, vh: 420 }) // keyboard up -> row=keyboard
        const lInp = sample({ active: inp, hasFocus: true, focused: true })
        const lDiv = sample({ active: div, hasFocus: true, focused: true })
        const lCustom = sample({ active: custom, hasFocus: true, focused: true })
        const lDesk = sample({ active: 'none', coarse: false, hasFocus: true, focused: true }) // desktop -> row=none
        const lNa1 = sample({ hasFocusMode: 'missing', focusedMode: 'missing', vis: 'prerender', noClassList: true })
        const lNa2 = sample({ hasFocusMode: 'throw', focusedMode: 'missing', vis: null })
        const lNa3 = sample({ hasFocusMode: 'nonbool', focusedMode: 'nonbool', vis: undefined })

        // Actual root class (even when manually flipped opposite self.away) & cached self.shown (no tallest/changes mutation)
        const eLive = mkFocusEnv({ pageMode, hasFocus: true, focused: true, w: 390, ih: 844, vh: 844 })
        const tallestBefore = JSON.stringify(eLive.ctrl.tallest)
        const changesBefore = JSON.stringify(eLive.ctrl.changes)
        eLive.root.classList.add('key-buttons-away') // actual root class = 1 even though ctrl.away === false
        eLive.view.height = 420 // change viewport without calling show() -> cached self.shown stays 'main' and tallest stays untouched
        eLive.advance(3000)
        const lActual = eLive.diags[1]
        if (lActual) lines.push(lActual)
        const cachedUnchanged = [
          JSON.stringify(eLive.ctrl.tallest) === tallestBefore,
          JSON.stringify(eLive.ctrl.changes) === changesBefore,
        ]
        eLive.ctrl.dispose()

        const allMatchRe = lines.every(l => BARFOCUS_RE.test(l))
        const leaked = lines.some(l => /secret|hunter2|password|div|custom|widget/i.test(l))
        res.push([
          allMatchRe, leaked, cachedUnchanged,
          lNone, lRoot, lTa, lInp, lDiv, lCustom, lDesk, lNa1, lNa2, lNa3, lActual,
        ])
      }
      const exp = [
        true, false, [true, true],
        'barfocus start doc=1 app=1 vis=visible active=none away=0 row=main',
        'barfocus start doc=1 app=1 vis=visible active=root away=0 row=main',
        'barfocus start doc=1 app=1 vis=visible active=textarea away=0 row=keyboard',
        'barfocus start doc=1 app=1 vis=visible active=input away=0 row=main',
        'barfocus start doc=1 app=1 vis=visible active=other away=0 row=main',
        'barfocus start doc=1 app=1 vis=visible active=other away=0 row=main',
        'barfocus start doc=1 app=1 vis=visible active=none away=0 row=none',
        'barfocus start doc=na app=na vis=na active=body away=na row=main',
        'barfocus start doc=na app=na vis=na active=body away=0 row=main',
        'barfocus start doc=na app=na vis=na active=body away=0 row=main',
        'barfocus late doc=1 app=1 vis=visible active=body away=1 row=main',
      ]
      check('barfocus strict vocabulary & sources (Body & Page): every field maps only to allowed fixed words, never leaks raw tags/IDs/names/values, reads actual root class and cached self.shown without mutating tallest or changes', res, [exp, exp])
    }

    // 3. Skip conditions for late: observed touch, hide, and disposal (Body & Page)
    {
      const res = []
      for (const pageMode of [false, true]) {
        // 3a. touchstart before 3 s
        const t1 = mkFocusEnv({ pageMode })
        t1.advance(1000)
        t1.doc.fire('touchstart', { target: t1.body, touches: [{ clientX: 50, clientY: 50 }] })
        t1.advance(5000)
        const nTouchStart = t1.diags.length
        t1.ctrl.dispose()

        // 3b. pointerdown (touch) before 3 s
        const t2 = mkFocusEnv({ pageMode })
        t2.advance(1000)
        t2.doc.fire('pointerdown', { target: t2.body, pointerType: 'touch', pointerId: 1, clientX: 50, clientY: 50 })
        t2.advance(5000)
        const nPtrTouch = t2.diags.length
        t2.ctrl.dispose()

        // 3c. touchend before 3 s
        const t3 = mkFocusEnv({ pageMode })
        t3.advance(1000)
        t3.doc.fire('touchend', { target: t3.body, touches: [], changedTouches: [{ clientX: 50, clientY: 50 }] })
        t3.advance(5000)
        const nTouchEnd = t3.diags.length
        t3.ctrl.dispose()

        // 3d. touch while waiting for back == null (between 3000 and back release)
        const t4 = mkFocusEnv({ pageMode })
        t4.advance(2980)
        t4.win.fire('focus')
        t4.advance(30) // t = 3010
        t4.doc.fire('touchstart', { target: t4.body, touches: [{ clientX: 50, clientY: 50 }] })
        t4.advance(3000)
        const nTouchDuringBack = t4.diags.length
        t4.ctrl.dispose()

        // 3e. mouse pointerdown/mousedown is NOT an observed touch -> late still emits
        const tMouse = mkFocusEnv({ pageMode })
        tMouse.advance(1000)
        tMouse.doc.fire('pointerdown', { target: tMouse.body, pointerType: 'mouse', pointerId: 1, clientX: 50, clientY: 50 })
        tMouse.doc.fire('mousedown', { target: tMouse.body, clientX: 50, clientY: 50 })
        tMouse.advance(5000)
        const nMouse = tMouse.diags.length
        tMouse.ctrl.dispose()

        // 3f. hide via visibilitychange then return to visible before 3 s -> late skipped
        const h1 = mkFocusEnv({ pageMode })
        h1.advance(1000)
        h1.doc.visibilityState = 'hidden'
        h1.doc.fire('visibilitychange')
        h1.advance(1000)
        h1.doc.visibilityState = 'visible'
        h1.doc.fire('visibilitychange')
        h1.advance(5000)
        const nHideReturn = h1.diags.length
        h1.ctrl.dispose()

        // 3g. start already hidden -> start has vis=hidden, late skipped even after becoming visible
        const h2 = mkFocusEnv({ pageMode, vis: 'hidden' })
        h2.advance(500)
        h2.doc.visibilityState = 'visible'
        h2.doc.fire('visibilitychange')
        h2.advance(5000)
        const startHidden = [h2.diags.length, h2.diags[0]]
        h2.ctrl.dispose()

        // 3h. disposal before 3 s (even if stale interval fn were called manually afterwards)
        const d1 = mkFocusEnv({ pageMode })
        d1.advance(1000)
        const staleTick = d1.intervals[0].fn
        d1.ctrl.dispose()
        d1.setNow(105_000)
        staleTick()
        d1.advance(5000)
        const nDispose = d1.diags.length

        res.push([nTouchStart, nPtrTouch, nTouchEnd, nTouchDuringBack, nMouse, nHideReturn, startHidden, nDispose])
      }
      const exp = [1, 1, 1, 1, 2, 1, [1, 'barfocus start doc=0 app=0 vis=hidden active=body away=1 row=main'], 1]
      check('barfocus skip conditions (Body & Page): skips late on observed touch (touchstart, pointerdown touch, touchend, during back wait), hide (visibilitychange hidden->visible, start hidden), and disposal, while mouse does not skip', res, [exp, exp])
    }

    // 4. One claim per window across controller replacements (Body & Page)
    {
      const res = []
      for (const pageMode of [false, true]) {
        // 4a. Replacement before late via key_buttons_reconcile with new code hash
        const r1 = mkFocusEnv({ pageMode, viaReconcile: true })
        r1.advance(1000)
        const ctx2 = r1.makeCtx('bf-2')
        vm.runInContext('key_buttons_reconcile()', ctx2)
        r1.advance(5000)
        const replBefore = r1.diags.length
        r1.win._key_buttons?.dispose()

        // 4b. Replacement after late (twice)
        const r2 = mkFocusEnv({ pageMode })
        r2.advance(4000)
        r2.ctrl.dispose()
        const c2 = vm.runInContext('key_buttons_create()', r2.ctx)
        r2.advance(4000)
        c2.dispose()
        const c3 = vm.runInContext('key_buttons_create()', r2.ctx)
        r2.advance(4000)
        c3.dispose()
        const replAfter = r2.diags.length

        // 4c. Claim taken BEFORE writing: missing or throwing writer on ctrl1 blocks ctrl2 even after writer is attached
        const r3 = mkFocusEnv({ pageMode, writer: 'missing' })
        const laterDiags = []
        r3.win._warn_diagnostic = m => laterDiags.push(m)
        r3.ctrl.dispose()
        const r3c2 = vm.runInContext('key_buttons_create()', r3.ctx)
        r3.advance(4000)
        r3c2.dispose()

        let startThrows = 0
        let r4Threw = false
        let laterDiags2 = []
        try {
          const r4 = mkFocusEnv({ pageMode, writer: () => { startThrows++; throw new Error('boom') } })
          r4.win._warn_diagnostic = m => laterDiags2.push(m)
          r4.ctrl.dispose()
          const r4c2 = vm.runInContext('key_buttons_create()', r4.ctx)
          r4.advance(4000)
          r4c2.dispose()
        } catch { r4Threw = true }

        // 4d. Re-entrant key_buttons_create() inside _warn_diagnostic during start still writes only once
        const reDiags = []
        let reentered = false
        const r5 = mkFocusEnv({ pageMode, deferStart: true, writer: m => {
          reDiags.push(m)
          if (!reentered) {
            reentered = true
            const inner = vm.runInContext('key_buttons_create()', r5.ctx)
            inner.dispose()
          }
        } })
        const r5c1 = r5.start()
        const reStartCount = reDiags.length
        r5c1.dispose()

        res.push([replBefore, replAfter, laterDiags.length, [r4Threw, startThrows, laterDiags2.length], reStartCount])
      }
      const exp = [1, 2, 0, [false, 1, 0], 1]
      check('barfocus one claim per window across replacement (Body & Page): claim taken before writing survives replacement before/after late, missing/throwing first writer, and re-entrant creation', res, [exp, exp])
    }

    // 5. Missing or throwing writer: silent failure, no console fallback, no retry, bar starts and ticks cleanly (Body & Page)
    {
      const res = []
      for (const pageMode of [false, true]) {
        const m1 = mkFocusEnv({ pageMode, writer: 'missing' })
        const m1Start = [m1.ctrl.shown, m1.win._key_buttons === m1.ctrl, m1.root.classList.contains('key-buttons-away'), m1.warns.length]
        m1.advance(6000)
        const m1End = m1.warns.length
        m1.ctrl.dispose()

        const m2 = mkFocusEnv({ pageMode, writer: 'nonfn' })
        m2.advance(6000)
        const m2Res = [m2.ctrl.shown, m2.warns.length]
        m2.ctrl.dispose()

        let throwStartCalls = 0
        let m3Start = 'THREW'
        let m3End = 'THREW'
        try {
          const m3 = mkFocusEnv({ pageMode, writer: () => { throwStartCalls++; throw new Error('start boom') } })
          m3Start = [m3.ctrl.shown, m3.win._key_buttons === m3.ctrl, m3.root.classList.contains('key-buttons-away'), m3.warns.length]
          m3.advance(6000)
          m3End = [throwStartCalls, m3.warns.length]
          m3.ctrl.dispose()
        } catch {}

        let m4Res = 'THREW'
        try {
          const m4 = mkFocusEnv({ pageMode, writer: 'getterThrow' })
          m4.advance(6000)
          m4Res = [m4.ctrl.shown, m4.win._key_buttons === m4.ctrl, m4.warns.length]
          m4.ctrl.dispose()
        } catch {}

        let lateCalls = 0
        const lateLines = []
        let m5Res = 'THREW'
        try {
          const m5 = mkFocusEnv({ pageMode, writer: m => {
            lateCalls++
            if (lateCalls == 1) lateLines.push(m)
            else throw new Error('late boom')
          } })
          m5.advance(2950)
          m5.setHasFocus(true)
          m5.win._focused = true
          m5.advance(3050) // tick at 3000 throws silently; further ticks must not retry; stand() still worked
          m5Res = [lateLines.length, lateCalls, m5.root.classList.contains('key-buttons-away'), m5.warns.length]
          m5.ctrl.dispose()
        } catch {}

        res.push([m1Start, m1End, m2Res, m3Start, m3End, m4Res, m5Res])
      }
      const exp = [
        ['main', true, true, 0], 0,
        ['main', 0],
        ['main', true, true, 0], [1, 0],
        ['main', true, 0],
        [1, 2, false, 0],
      ]
      check('barfocus missing or throwing writer (Body & Page): fails silently with no console fallback, no retry, and bar starts and ticks cleanly', res, [exp, exp])
    }

    // 6. Behavioral invariance pin: recorder changes nothing the bar does (Body & Page)
    {
      const res = []
      const listenerCounts = n => Object.fromEntries(Object.keys(n.listeners).sort().map(k => [k, n.listeners[k].length]))
      for (const pageMode of [false, true]) {
        const runScenario = writer => {
          const e = mkFocusEnv({ pageMode, writer, hasFocus: false, focused: false })
          const snap = () => [
            e.ctrl.shown, e.ctrl.away, e.ctrl.bar.hidden, e.ctrl.keys.hidden, e.ctrl.reloader.hidden, e.ctrl.backdrop.hidden,
            e.root.className ?? '', e.root.dataset.keyButtonsLift ?? '', e.ctrl.style.textContent,
            e.ctrl.tallest, e.ctrl.changes,
            e.intervals.map(h => h.ms), e.timeouts.map(h => h.ms),
            listenerCounts(e.win), listenerCounts(e.doc), listenerCounts(e.view),
            e.warns, e.storageOps,
          ]
          const s0 = snap()
          e.advance(2800)
          const s1 = snap()
          e.setHasFocus(true)
          e.win._focused = true
          e.win.fire('focus')
          e.advance(400) // back fires at +50, tick at +200 (3000) and +400 (3200)
          const s2 = snap()
          e.ctrl.dispose()
          const s3 = snap()
          return { snaps: [s0, s1, s2, s3], diags: e.diags.length }
        }
        const withW = runScenario(undefined)
        const noW = runScenario('missing')
        let throwW = { snaps: 'THREW', diags: -1 }
        try { throwW = runScenario(() => { throw new Error('boom') }) } catch {}
        res.push([
          withW.diags, noW.diags, throwW.diags,
          JSON.stringify(withW.snaps) === JSON.stringify(noW.snaps),
          JSON.stringify(withW.snaps) === JSON.stringify(throwW.snaps),
          withW.snaps[0][11], // intervals: only the existing 200 ms ticker
          withW.snaps[0][12], // timeouts at start: none added by recorder ([] in Body, [600, 1500] in Page)
          !withW.snaps[2][12].includes(3000), // no 3000 ms timer ever scheduled
        ])
      }
      check(
        'barfocus behavioral invariance (Body & Page): with writer, without writer, and with throwing writer produce identical bar state, DOM, CSS, timers, listeners, tallest/changes, console, and storage',
        res,
        [
          [2, 0, 0, true, true, [200], [], true],
          [2, 0, 0, true, true, [200], [600, 1500], true],
        ]
      )
    }
  }
  if (failures) {
    console.log(`${failures} FAILED`)
    process.exit(1)
  }
  console.log('all ok')
})()
