// #key_buttons: the app's navigation keys as buttons on the page, for a device without a
// keyboard (the vault's todo of 2026-11-17: "arrow key buttons for navigating items ... overlays
// next to the sparkle overlay with similar style (but white not yellow)"). A press SENDS THE KEY:
// the keyboard events of a real press, dispatched on the element a real key would go to, so
// the app decides what the key does and on which item, exactly as for a keyboard (its window
// handler, `onKeyDown` in index.svelte, or the focused editor's first). Nothing of the app's
// navigation is copied here, and nothing changes in the app.
// Since the owner's first try on a phone (2026-11-17) the item has two more parts, each with
// a switch of its own (KEY_BUTTONS_PARTS): a short row just above the on-screen keyboard (Tab,
// Shift+Tab, Shift+Enter) and a scroll that keeps the caret's line clear of a keyboard that
// comes up. They are built here so that they can be tried on the phone at once; each says below
// what the app's own version would be.
// After the owner's second try (the same day): the keyboard is read by two signals and decided
// from both, since the window's test alone chose the wrong row once (key_buttons_keyboard), and
// the caret's scroll is switched off and, should it be switched on again, acts once for each
// opening of the keyboard.
// After the third try: a reload button at the page's lower left, the mirror of the #vault
// item's sparkle at the lower right, on every device.
// After the branch's first review: the reload asks before it would discard an edit, the row
// above the keyboard is offered to the app's own editors alone, and the task retires a
// controller whose code is no longer the item's.
// After its second review: on an app that has no reload of its own the item asks before EVERY
// reload (it cannot know there what would be lost), and the app's editors are told by the
// names the app gives their textareas, not by what surrounds a textarea
// Pill registry (`window._key_buttons_pill` and `window._key_buttons.pill()`): a second registry
// beside `window._key_buttons_guests`, for ONE button drawn by this item in its own look in the
// full-width bottom strip (the phone's layout and a narrow window's strip; never in the
// keyboard device's lower-right piece or while an on-screen keyboard is up). The caller places
// data on `window._key_buttons_pill` (`{ name, icon, box, fill, label, title, on, sheet, tint,
// mark, press, change }`) and calls `window._key_buttons?.pill?.()` whenever the registration is
// created, updated, or withdrawn (deleted). Optional `tint` (`'active'`) and `mark` (`'rec',
// 'wait', 'read', 'pause', 'draft', 'armed'`) style the folded pill alone and never set `on` or
// `sheet` (leaving toolbar glass, frame and hit-testing unchanged); older callers omit them.
// Elements are built from the data (never parsed as markup):
// the icon always, the label only where it fits without cutting; never narrower than a row
// button (round when no wider). `change({ drawn, height, glass, layer, owns, keyboard })` is called
// whenever `drawn`, the toolbar's `height` (one floor, or two with a guest group on a second floor),
// `glass` (`fill`, `blur`, `border`, `shadow`, `shadow_blur`), `layer` (the bar glass's z-index), or
// `keyboard` (true while an on-screen keyboard on a touch device hides the bar) changes, including `{ drawn: false,
// ..., keyboard: false }` when the pill stops showing without a keyboard or this controller is
// disposed. Neither item reads the other's elements or classes.
// Seamless lower toolbar outline: a second floor of guest buttons shares one frosted-glass
// surface with the first floor (no line or shadow between them), clipped and outlined by one
// SVG path along the free edges — top of the second-floor piece, rounded outer corner, right
// side, inward curve onto the first floor's top, and on to the right edge. While the pill is
// drawn and `on` (docked panel open), the second floor spans the full width (with bare-glass
// hit-testing following it) and the bar drops its top border and outer shadow so the docked
// sheet meets the bar seamlessly with one floor or two. When `sheet` is also true on the pill
// registration, the other item draws the single unified frosted-glass sheet across both panel
// and bar on the reported `layer`, so the bar drops its own fill, blur, border, shadow and
// frame while keeping its buttons, reported `height`, and bare-glass press rejection, and
// publishes `:root:not(.key-buttons-away) { --key-buttons-sheet-trim: 0px }` so the sheet
// extends over the bar only while this bar has given up its glass and the window is not away.
// Phone second-row clear-and-top button (KEY_BUTTONS_RESET): on a coarse-pointer device (never
// on a device with a keyboard, which has Escape), one button stands on the second floor's far
// left (`left: touch.left`, above Reload, hidden while an on-screen keyboard is up). One tap
// invokes the header MindBox's own Clear control (mousedown on `.header .editor .buttons >
// .button.clear`, keeping any open item editor untouched) and then sends the top button's
// Ctrl+Alt+Up (scrolling to the top; a no-op when already there).
// When the second floor is too wide for the viewport, it gives up first the group spacer after
// this button, then optional guest buttons (in order), and last this button itself (restoring
// the guests' pre-existing layout so no required guest is ever hidden or pushed off-screen).
// Wide touch single-row bar (key_buttons_touch_inline): on a coarse-pointer window wide enough
// for every shown button (never below look.backdrop.merge, 480 px), reload stays alone at the
// lower left, the voice pill stretches in the free room down to one round button, guests and
// reset sit inline at thumb size (32 px) to the left of the seven keys, and the glass stays
// one full-width 44 px floor; below that width the second floor returns unchanged.

// ---- what to adjust: the parts, the buttons, their icons, their size and their place -----------

// the three later parts, each on or off by itself: a part that is off draws nothing, listens to
// nothing and sends nothing. The main row (KEY_BUTTONS) has no switch: deleting the item is its
const KEY_BUTTONS_PARTS = {
  keyboard_row: true, // the short row just above the on-screen keyboard (KEY_BUTTONS_KEYBOARD_ROW)
  // a keyboard that comes up over the caret's line: the page scrolls the line clear, once for
  // each opening of the keyboard. OFF since the owner's second try: what it was built for could
  // not be reproduced on the phone, and a repeated scroll was seen once
  caret_clear: false,
  // a round button that reloads the page: at the page's lower left on a phone (the mirror of the
  // #vault item's sparkle at the lower right; not shown on a device with a keyboard since
  // 2026-12-16; KEY_BUTTONS_RELOAD)
  reload_button: true,
}

// the buttons, in the row's order from left to right. `key` with `ctrl`, `alt` and `shift` is
// the key a press sends; `title` says what the app does at that key (the button's name for a
// screen reader, and its tooltip); `icon` is one path in a 16 by 16 box, drawn as a line
const KEY_BUTTONS = [
  // a bar and an arrow up to it: the page scrolls to its top (Back returns to the position)
  { name: 'top', key: 'ArrowUp', ctrl: true, alt: true, title: 'Scroll to the top (Ctrl+Alt+Up)', icon: 'M3 2.5h10M8 14V6.5M4.5 10L8 6.5l3.5 3.5' },
  // an arrow down to a ring, the item: the undo of the scroll to the top, else the named item
  { name: 'back', key: 'ArrowDown', ctrl: true, alt: true, title: 'Scroll back down (Ctrl+Alt+Down)', icon: 'M8 1.5V8M4.5 4.5L8 8l3.5-3.5M8 11.2a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3' },
  // a plus: a new item, the named item's child when the box names one (a chat's reply)
  { name: 'create', key: 'Enter', shift: true, title: 'New item, under the named item: a reply (Shift+Enter)', icon: 'M8 3v10M3 8h10' },
  { name: 'left', key: 'ArrowLeft', title: 'Previous sibling (Left)', icon: 'M13 8H3.5M7.5 4l-4 4 4 4' },
  { name: 'up', key: 'ArrowUp', title: 'Up: to the parent (Up)', icon: 'M8 13V3.5M4 7.5l4-4 4 4' },
  { name: 'down', key: 'ArrowDown', title: 'Down: to the highest numbered child, else the first child (Down)', icon: 'M8 3v9.5M4 8.5l4 4 4-4' },
  { name: 'right', key: 'ArrowRight', title: 'Next sibling (Right)', icon: 'M3 8h9.5M8.5 4l4 4-4 4' },
]

// the row just above the on-screen keyboard, shown while the keyboard is up (the main row is
// hidden then), left to right: the five hard-to-reach syntax characters (slash, underscore, the
// hash sign, backtick, percent sign) in priority order, and the three released editing keys
// (outdent, indent, done) pinned in their fixed places at the right end. `lead` marks a group's
// first button for a wider group gap where room allows; `insert` marks a character key (drawn as
// text from data and inserted after an unprevented keydown)
const KEY_BUTTONS_KEYBOARD_ROW = [
  // syntax characters: commands and nested paths, private commands and hidden tags, tags and
  // headings, inline/fenced code and math, zoom and percentages
  { name: 'slash', key: '/', code: 'Slash', insert: '/', title: 'Insert slash (/)' },
  { name: 'underscore', key: '_', code: 'Minus', shift: true, insert: '_', title: 'Insert underscore (_)' },
  { name: 'hash', key: '#', code: 'Digit3', shift: true, insert: '#', title: 'Insert hash sign (#)' },
  { name: 'backtick', key: '`', code: 'Backquote', insert: '`', title: 'Insert backtick (`)' },
  { name: 'percent', key: '%', code: 'Digit5', shift: true, insert: '%', title: 'Insert percent sign (%)' },
  // an arrow left to a bar, and an arrow right to a bar: the Tab key's own sign, both ways
  { name: 'outdent', key: 'Tab', shift: true, lead: true, title: 'Outdent the line (Shift+Tab)', icon: 'M2.5 3v10M13.5 8H5.5M8.5 5l-3 3 3 3' },
  { name: 'indent', key: 'Tab', title: 'Indent the line (Tab)', icon: 'M13.5 3v10M2.5 8h8M7.5 5l3 3-3 3' },
  { name: 'done', key: 'Enter', shift: true, title: 'Done: save the item, or create from the box (Shift+Enter)', icon: 'M3 8.5l3.5 3.5L13 4.5' },
]
// MindBox keyboard action pair: shown at the right end of the keyboard row ONLY when MindBox
// (`textarea-mindbox`) has focus, `window._mindbox_clear` is present, and the viewport fits the
// full action separation. `done` stays the rightmost key and sends the same Shift+Enter, dressed
// with a plus and Create label; `clear` sits left of it, separated by a bar-swallowed 12 px margin
const KEY_BUTTONS_KEYBOARD_DONE = KEY_BUTTONS_KEYBOARD_ROW[KEY_BUTTONS_KEYBOARD_ROW.length - 1]
const KEY_BUTTONS_KEYBOARD_CLEAR = {
  name: 'clear',
  action: 'clear',
  apart: true,
  title: 'Clear the box',
  icon: 'M4.5 4.5l7 7M11.5 4.5l-7 7',
}
const KEY_BUTTONS_KEYBOARD_CREATE = {
  title: 'Create from the box (Shift+Enter)',
  icon: 'M8 3.5v9M3.5 8h9',
}
const KEY_BUTTONS_KEYBOARD_MINDBOX_ROW = [
  ...KEY_BUTTONS_KEYBOARD_ROW.slice(0, -1),
  KEY_BUTTONS_KEYBOARD_CLEAR,
  KEY_BUTTONS_KEYBOARD_DONE,
]
// item editor keyboard row: Done stays rightmost with its tick, reusing the same action green and
// bar-swallowed separation gap before it when width fits (the gap drops before Done ever could)
const KEY_BUTTONS_KEYBOARD_EDITOR_ROW = [
  ...KEY_BUTTONS_KEYBOARD_ROW.slice(0, -1),
  { ...KEY_BUTTONS_KEYBOARD_DONE, apart: true },
]
const KEY_BUTTONS_KEYBOARD_TINT = { clear: '#fbb', create: '#9f9' }

// the four navigation arrows of the main row: lit green when they would move in the named item's
// tree and dimmed when not
const KEY_BUTTONS_ARROWS = KEY_BUTTONS.filter(b => !b.ctrl && !b.alt && !b.shift && b.key.startsWith('Arrow'))
const KEY_BUTTONS_ARROW_NAMES = new Set(KEY_BUTTONS_ARROWS.map(b => b.name))
// the two scroll buttons (Ctrl+Alt+Up/Down): global scroll shortcuts the app's editors let through
// untouched without closing or disturbing an open edit, focus or caret
const KEY_BUTTONS_SCROLL_NAMES = new Set(KEY_BUTTONS.filter(b => b.ctrl && b.alt && b.key.startsWith('Arrow')).map(b => b.name))
// the strip of a device with a keyboard: the main row's buttons in one row at the page's lower
// right, in groups with a wider gap between them, left to right: the two jumps, the four arrows,
// the new item; then the #vault item's sparkle (the owner, 2026-11-23: "plus is next to reload,
// then the arrow keys, then the jump-up/down buttons"; 2026-12-16: "how about we just drop the
// reload button on the desktop"). `lead` marks a group's first
const KEY_BUTTONS_STRIP = [['top', 'back'], ['left', 'up', 'down', 'right'], ['create']]
const KEY_BUTTONS_STRIP_SPECS = KEY_BUTTONS_STRIP.flatMap(names => names.map((name, i) => ({ ...KEY_BUTTONS.find(b => b.name == name), lead: i == 0 })))
const KEY_BUTTONS_NONE = { left: false, up: false, down: false, right: false }

// the reload button: one press reloads the page, after a question wherever something could be
// lost: the app's own (window._reload), or on an app without one this item's, before every
// reload (see self.reload). An arrow that goes round, drawn as the other icons are
const KEY_BUTTONS_RELOAD = { name: 'reload', title: 'Reload the page', icon: 'M14.6 3.2v3.6H11M13.1 9.8a5.4 5.4 0 1 1-1.3-5.6l2.8 2.6' }
// what the item asks before a reload on an app that has no reload of its own. It asks every
// time there, so the question names no edit: whether there is one is what it cannot tell
const KEY_BUTTONS_RELOAD_QUESTION = 'Reload and discard any unsaved changes?'

// the phone's clear-and-top button: on the second row's far left on a touch device (never on a
// device with a keyboard, which has Escape). One press invokes the header MindBox's own Clear
// control (mousedown on `.header .editor .buttons > .button.clear`, scoped to the header so an
// open item editor is never touched) and then sends the top button's Ctrl+Alt+Up (to scroll to
// the top; a no-op when already there). Drawn as a cross under a top bar (clear and to the top;
// distinct from top's arrow up to a bar)
const KEY_BUTTONS_RESET = {
  name: 'reset',
  clear: '.header .editor .buttons > .button.clear',
  title: 'Clear the box and scroll to the top',
  icon: 'M3 2.5h10M4.5 6.5l7 7M11.5 6.5l-7 7',
}
const KEY_BUTTONS_PILL_MARKS = new Set(['rec', 'wait', 'read', 'pause', 'draft', 'armed'])
const KEY_BUTTONS_PILL_CUE_ICON = 'M3 10.5V8a5 5 0 0 1 10 0v2.5M3 9.5h2v3.5H3zM11 9.5h2v3.5h-2z'

// the look, in CSS pixels: a row along the window's bottom edge that ends left of the #vault
// item's sparkle (a 24 px circle at right 14 and bottom 10, vault.md) and is centred on it. The
// sparkle's circle and shadow, white where the sparkle is blue, and a size a thumb can hit
const KEY_BUTTONS_LOOK = {
  size: 32, // a button's width and height (the sparkle's is 24)
  gap: 6, // between two buttons: seven buttons take 7 * 32 + 6 * 6 = 260
  group: 18, // between the groups of the strip on a device with a keyboard, and beside the sparkle
  right: 46, // the row's right edge from the window's: past the sparkle (14 + 24) and a gap of 8
  bottom: 6, // the row's bottom edge from the window's: 10 + (24 - 32) / 2, the sparkle's centre line
  icon: 16, // an icon's width and height
  line: 1.6, // an icon's line width, in the icon's own 16 units
  color: '#fff', // the icons (the sparkle's are #6af)
  valid: '#9f9', // a navigation arrow that would move (the app's search-match green: .index.matching, mark.selected)
  dim: 0.25, // icon opacity for a navigation arrow that would not move (below reload's 0.45 idle)
  background: '#222', // the sparkle's
  pressed: '#555', // a button's background while a finger is on it
  layer: 88, // under the sparkle's menu and that menu's layer (90 and 89), over the app's own layers (10 at most)
  above: 0, // the keyboard row's bottom edge above the keyboard: at the bottom of what the keyboard leaves in view (6 until 2026-12-20: the owner, "bring them a bit closer to the keyboard")
  edge: 20, // the keyboard row's right edge from the right edge of what is in view (the sparkle is not shown then): the system's own bar under it ends 20 from that edge in the owner's picture, and the two right edges line up (10 until 2026-12-20)
  // the keyboard row's own buttons: black signs on a white translucent frosted glass (the owner,
  // 2026-12-20: "black on white translucent frosted glass look"); the main row keeps the dark look
  // ONE bar of glass holds the row's signs, as the keyboard's own bar under it does (a trial of
  // 2026-12-20: "let me see the single bar idea too"): the row is the glass, a capsule around
  // its round buttons, and a button shows only its sign, with a faint shade under a finger.
  // a rim as the system's glass has it (the owner: "a border that makes them look similar to the
  // ios liquid look", then "a bit more translucent, which should also make the edge shine effect
  // more notable"): a light line around, a bright edge along the top, a fainter one along the bottom
  keyboard: {
    background: 'rgba(255, 255, 255, 0.25)',
    pressed: 'rgba(255, 255, 255, 0.22)',
    color: '#fff',
    filter: 'blur(4px) saturate(1.5)',
    shadow: '0 2px 8px rgba(0, 0, 0, 0.35), inset 0 0 0 1px rgba(255, 255, 255, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 -1px 0 rgba(255, 255, 255, 0.05)',
  },
  // the reload button, the sparkle's mirror (.vault-sparkle in vault.md: 24 px round at right 14 and
  // bottom 10, its drawing 16 px, dim at 0.45 while idle and 0.9 under a mouse): the same at the left,
  // in the icons' white, and at this item's layer (under the sparkle's menu layer, as the rows are)
  // On a touch device (a phone) both corner buttons have the row's size, a thumb's, centred on the same
  // points (the owner, 2026-11-24: "in mobile the corner buttons are smaller for no apparent reason"): the
  // sparkle by its own stylesheet's rule for a coarse pointer, the reload button by key_buttons_reload_touch
  reload: { size: 24, left: 14, bottom: 10, icon: 16, idle: 'rgba(255, 255, 255, 0.45)', hover: 'rgba(255, 255, 255, 0.9)' },
  // dark frosted-glass background behind the buttons: full-width bottom strip on a phone; on a
  // keyboard device, one rounded piece at the lower right (strip + sparkle), becoming
  // the full-width strip below `merge` px; raised with a 1 px light border along free edges only
  // and a soft outer shadow outside the glass only
  backdrop: { fill: 'rgba(17, 17, 17, 0.65)', blur: '4px', border: 'rgba(255, 255, 255, 0.09)', shadow: 'rgba(0, 0, 0, 1)', shadow_blur: 12, merge: 480 },
}
// the caret's line and a keyboard that comes up: the space kept free above and below the line,
// and how long the view has to stay as it is before the one look (the keyboard has taken its room)
const KEY_BUTTONS_CARET = { margin: 8, settle: 150 }

// which devices show the buttons: one whose primary pointer is a finger (a phone, a tablet).
// A desktop or a laptop, whose primary pointer is a mouse or a trackpad, never shows them,
// however narrow its window: it has the keys
const KEY_BUTTONS_DEVICE = '(pointer: coarse)'
// a visual viewport this much shorter than the window is a keyboard on the screen, probably:
// the sparkle's own number and test (VAULT_KEYBOARD_PX and vault_keyboard_open in vault.md;
// tests/key_buttons_test.js holds the two tests to the same answers)
const KEY_BUTTONS_KEYBOARD_PX = 150
// preview look 16 (comparison): in any window, after a width change and return while the same
// editor keeps focus with the keyboard row shown, recover when the settled scale-1 view height
// rests below the last pre-turn scale-1 height H by at least `drop_px` and `drop_frac * H`
const KEY_BUTTONS_TURN_TRIAL = { drop_px: 80, drop_frac: 0.1, width_near: 2, rest: 600 }
const KEY_BUTTONS_TICK_MS = 15000 // the task's look: the item's deletion is noticed at its next run
const KEY_BUTTONS_FOCUS_MS = 150 // a focus that left is looked at this much later: a focus that moves from one editor to another flips no row
const KEY_BUTTONS_NAV_MS = 150 // each item change restarts this wait, so a burst is looked at once it goes quiet
const KEY_BUTTONS_CHANGES = 5 // how many of the row's last changes are kept, for the lines that say what the signals read
const KEY_BUTTONS_HOLD_MS = 500 // a keyboard-row press held this long or more does not send at release
const KEY_BUTTONS_TOUCH_MOUSE_MS = 2000 // compatibility mousedown after a touch cannot start a keyboard-row press

// ---- the code -----------------------------------------------------------------------------

// this evaluation's code version: the item's text and its dependencies' (a controller drawn by
// other code is replaced; captured here, since a closure reads the item's hash as it is later)
const key_buttons_code = _this.deephash

// whether this item is the page's one #key_buttons: a renamed copy that keeps this code is
// not, and neither is any of two items under the label
const key_buttons_is_current = () => _item('#key_buttons', { silent: true })?.id == _this.id

const key_buttons_keyboard_open = win => {
  const view = win.visualViewport
  return !!view && view.scale <= 1.01 && win.innerHeight - view.height > KEY_BUTTONS_KEYBOARD_PX
}
const key_buttons_device = win => !!win.matchMedia?.(KEY_BUTTONS_DEVICE).matches
// an element that takes typed text: a keyboard on the screen belongs to one. For an IFRAME,
// follow same-origin contentDocument.activeElement (bounded); cross-origin frames and frames
// without a focused text field return false so a tapped chart/embed does not hold the rule open
const key_buttons_editable = element => {
  for (let depth = 0; element && element.tagName == 'IFRAME' && depth < 4; depth++) {
    try {
      element = element.contentDocument?.activeElement ?? null
    } catch {
      return false
    }
  }
  return (
    !!element &&
    (element.tagName == 'TEXTAREA' ||
      (element.tagName == 'INPUT' && !/^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/i.test(element.type ?? '')) ||
      element.isContentEditable === true)
  )
}

// the keyboard on the screen, read two ways and decided from both (the owner's phone showed
// the wrong row once, 2026-11-17, with the window's test alone).
// The WINDOW's signal is the sparkle's test above: the view much shorter than the window. It
// reads nothing where the window's own height follows the keyboard, and it refuses a pinch zoom.
// The VIEW's signal needs no window: the view much shorter than the TALLEST view seen at this
// width (`tallest`, the controller's memory, noted here; a width is an orientation, and a
// keyboard leaves it alone; a window that became shorter at the same width is left for later),
// with any zoom taken out of both. It reads nothing until a taller view has been seen at this
// width (a page drawn, or turned, while the keyboard was up).
// A keyboard belongs to an element that takes text: with none focused there is no keyboard,
// whatever the heights say (a view that has not caught up with a keyboard that left); with
// one focused, either signal is enough
function key_buttons_keyboard(win, doc, tallest = {}) {
  const view = win.visualViewport
  const focus = key_buttons_editable(doc.activeElement)
  const by_window = key_buttons_keyboard_open(win)
  const editor = key_buttons_editor(doc.activeElement) // the app's own editor: the one field the keyboard's row is for
  if (!view) return { up: false, focus, editor, by_window, by_view: false, window: win.innerHeight, view: null, width: null, tallest: null, scale: null }
  const scale = view.scale || 1
  const [width, height] = [Math.round(view.width * scale), Math.round(view.height * scale)]
  tallest[width] = Math.max(tallest[width] ?? 0, height)
  const by_view = tallest[width] - height > KEY_BUTTONS_KEYBOARD_PX
  return { up: focus && (by_window || by_view), focus, editor, by_window, by_view, window: win.innerHeight, view: height, width, tallest: tallest[width], scale }
}

// which row shows on a device without a keyboard of its own: the main row while no keyboard
// is on the screen; while one is, the keyboard's row, but only for an editor of the app (its
// Tab and Shift+Enter are that editor's keys: sent to any other field they would reach the
// app's window, which takes Shift+Enter as "create from the box" and Tab as "go to the box");
// none with that part switched off, and nothing on a desktop. A keyboard up for any field
// hides the main row. `keyboard` is what key_buttons_keyboard read
const key_buttons_row = (win, keyboard, parts = KEY_BUTTONS_PARTS) =>
  !key_buttons_device(win) ? null : !keyboard.up ? 'main' : parts.keyboard_row && keyboard.editor ? 'keyboard' : null

// what the two signals read, in words, for whoever reads them out (window._key_buttons.says()
// from a console attached to the page: nothing on the page shows the lines since the #edge_test
// item that did was removed): the row shown, the decision now, each signal with its numbers,
// and the row's last changes with what the signals said at each
function key_buttons_says(keyboard, shown, changes, now) {
  const yes = flag => (flag ? 'yes' : 'no')
  const less = from => (keyboard.view === null ? 'no view' : `${from} − view ${keyboard.view} = ${from - keyboard.view}`)
  return [
    `keys: row ${shown ?? 'none'} · keyboard ${keyboard.up ? 'up' : 'down'} · by window ${yes(keyboard.by_window)} (window ${less(keyboard.window)}) · by view ${yes(keyboard.by_view)} (tallest ${less(keyboard.tallest)} at width ${keyboard.width}) · focus ${yes(keyboard.focus)} · editor ${yes(keyboard.editor)} · scale ${Math.round((keyboard.scale ?? 1) * 100) / 100}`,
    'keys before: ' + (changes.map(was => `${Math.round((now - was.at) / 1000)} s ago ${was.shown ?? 'none'} (window ${yes(was.window)}, view ${yes(was.view)}, focus ${yes(was.focus)})`).join(' · ') || 'nothing yet'),
  ]
}

// where the keyboard's row goes, as the left and top of a fixed element: from the VISUAL
// viewport, the part of the page the keyboard leaves in view. On iOS the keyboard does not
// resize the window: a fixed element's `bottom` stays at the window's bottom edge, behind the
// keyboard, and the view can also be panned down the page (`offsetTop`), so the row is placed
// `above` the view's bottom edge and `edge` from its right, wherever the view is
const key_buttons_place = (view, count, look, extra = 0) => ({
  left: Math.round((view.offsetLeft ?? 0) + view.width - look.edge - (count * look.size + Math.max(0, count - 1) * look.gap + extra)),
  top: Math.round((view.offsetTop ?? 0) + view.height - look.above - look.size),
})

// which buttons of the keyboard row fit in the visual viewport's width (inside symmetric `edge`
// margins), whether the wider group gap fits as well, and the row's fixed left/top. Character
// keys are ordered highest priority first, so the longest prefix that fits stays beside the
// fixed controls (pinned at the right in their exact places and sizes); where the group gap
// would push past the margin, it collapses to `look.gap` before dropping a character key
function key_buttons_keyboard_layout(view, specs = KEY_BUTTONS_KEYBOARD_ROW, look = KEY_BUTTONS_LOOK) {
  const avail = view.width - 2 * look.edge
  const apart_extra = list => list.slice(1).filter(s => s.apart).length * (look.group - look.gap)
  const lead_extra = list => list.slice(1).filter(s => s.lead).length * (look.group - look.gap)
  const width_of = (list, spaced) =>
    list.length
      ? list.length * look.size + (list.length - 1) * look.gap + apart_extra(list) + (spaced ? lead_extra(list) : 0)
      : 0
  const chars = specs.filter(s => s.insert)
  const fixed = specs.filter(s => !s.insert)
  if (fixed.some(s => s.apart) && width_of(fixed, false) > avail) {
    return key_buttons_keyboard_layout(
      view,
      specs.filter(s => s.action != 'clear').map(s => (s.apart ? { ...s, apart: false } : s)),
      look
    )
  }
  let kept = [...chars, ...fixed]
  for (let n = chars.length; n >= 0; n--) {
    kept = [...chars.slice(0, n), ...fixed]
    if (width_of(kept, false) <= avail) break
  }
  const spaced = width_of(kept, true) <= avail
  const extra = apart_extra(kept) + (spaced ? lead_extra(kept) : 0)
  const { left, top } = key_buttons_place(view, kept.length, look, extra)
  return { kept, spaced, left, top, width: width_of(kept, spaced) }
}

// an editor of the app: the MindBox's textarea, or the textarea of an item that is being
// edited. The app names them (Editor.svelte: `textarea-mindbox`, and `textarea-<item id>` for
// an item's, Item.svelte), so the name is what is asked, and of an item's that the item with
// that very id is being edited. A textarea of an item's own markup is no editor of the app,
// whatever its classes and whatever is around it (a box of class `editor` included): the
// keyboard's row is not for it
const key_buttons_editor = element => {
  if (element?.tagName != 'TEXTAREA' || typeof element.id != 'string' || !element.id.startsWith('textarea-')) return false
  const id = element.id.slice('textarea-'.length)
  if (id == 'mindbox') return true
  try {
    const item = _item(id, { silent: true }) // (by id; a label or an `id:` prefix finds an item of another id)
    return !!item && item.id === id && item.editing === true
  } catch (e) {
    return false
  }
}

// how far the page has to scroll (px, down the page; negative: up) for a line of text to be
// clear of the keyboard: the line's top and bottom and the view are in the window's own
// coordinates (what getBoundingClientRect gives, and the visual viewport's offset), `reserve`
// is what covers the view's bottom (the keyboard's row), `margin` the space kept around the
// line. Nothing for a line already clear
const key_buttons_clear = (line, view, reserve, margin) => {
  const top = (view.offsetTop ?? 0) + margin
  const bottom = (view.offsetTop ?? 0) + view.height - reserve - margin
  return line.bottom > bottom ? Math.ceil(line.bottom - bottom) : line.top < top ? Math.floor(line.top - top) : 0
}

// the caret's line in an editor of the app, top and bottom in the window's coordinates, found
// as the app itself finds it (restoreItemEditor in index.svelte): the editor draws its text in
// a backdrop under the textarea, wrapped as the textarea wraps it, so a hidden copy of the
// backdrop holding the text up to the caret, then the rest in a span, has that span begin on
// the caret's line. Null where there is no backdrop to measure in
function key_buttons_caret_line(textarea, doc) {
  const backdrop = textarea.closest('.editor')?.querySelector('.backdrop')
  if (!backdrop?.firstElementChild) return null
  const copy = backdrop.cloneNode(true)
  copy.style.visibility = 'hidden'
  backdrop.parentElement.insertBefore(copy, backdrop)
  const text = copy.firstElementChild
  text.textContent = textarea.value.slice(0, textarea.selectionStart)
  const rest = text.appendChild(doc.createElement('span'))
  rest.textContent = textarea.value.slice(textarea.selectionStart) || ' '
  const rect = rest.getClientRects()[0] ?? rest.getBoundingClientRect()
  copy.remove()
  return { top: rect.top, bottom: rect.bottom }
}

// geometry of the desktop frosted-glass backdrop, in CSS pixels: one piece at the page's lower
// right, behind the #vault sparkle and the strip (its top-left corner rounded),
// or the full merged strip below look.backdrop.merge px: glass clip paths (origin at the pane's
// top-left), shadow-caster / outside-mask paths (origin pad px above and pad px left of the
// glass, extended past the viewport's edges so the outer shadow stays uniform to the screen
// edge), and 1 px free-edge border paths (inset 0.5 px so the stroke sits inside the glass edge
// and never draws on page edges). `w_col` is the sparkle's slot (its circle in its margins);
// `h_col` stays for the readers of the earlier shape, which had a column above the row
function key_buttons_backdrop_geom(look, guests = 0, strip = 0, split = false, floor = 0, floor_span = 0, floor_row = 0) {
  const w_col = look.reload.size + 2 * look.reload.left
  const h_col = 0
  const h_row = look.reload.size + 2 * look.reload.bottom
  const h_tot = h_row
  const [count, groups] = [KEY_BUTTONS_STRIP.flat().length, KEY_BUTTONS_STRIP.length]
  // from the right: the sparkle and each group, a group's gap between them
  // and a button's gap inside a group, in the sparkle's margin at both ends
  // a guest group of `guests` buttons (self.guest in key_buttons_create) is one more group at the
  // piece's left end: its buttons, a button's gap between them (plus one wider group gap when
  // `split` sets fixed-end buttons apart from others), and a group's gap to the strip
  const extra = guests > 1 && split ? look.group - look.gap : 0
  const w_guests = guests ? guests * look.reload.size + (guests - 1) * look.gap + extra + look.group : 0
  const w_piece = 2 * look.reload.left + (1 + count) * look.reload.size + (count - groups) * look.gap + groups * look.group + w_guests
  const r = look.reload.size / 2
  const pad = Math.max(24, look.backdrop.shadow_blur * 3)
  // the merged strip is drawn as wide as the widest window it shows in: `merge` px, or `strip` px
  // where it also shows in a wider one (under a guest group's second floor: self.show)
  const narrow = Math.max(look.backdrop.merge, strip)
  const clip_split = `M ${r} 0 H ${w_piece} V ${h_tot} H 0 V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`
  const clip_strip = `M 0 0 H ${narrow} V ${h_tot} H 0 Z`
  const [y0, y2] = [pad, pad + h_tot]
  const shape_split = `M ${pad + r} ${y0} H ${w_piece + 2 * pad} V ${y2 + pad} H ${pad} V ${y0 + r} A ${r} ${r} 0 0 1 ${pad + r} ${y0} Z`
  const shape_strip = `M ${-pad} ${y0} H ${narrow + pad} V ${y2 + pad} H ${-pad} Z`
  const [o, ri] = [0.5, r - 0.5]
  const border_split = `M ${pad + o} ${y2} V ${y0 + r} A ${ri} ${ri} 0 0 1 ${pad + r} ${y0 + o} H ${w_piece + pad}`
  const border_strip = `M 0 ${y0 + o} H ${narrow}`
  // unified two-floor stepped shape (`floor`: second-floor piece width, 0 without one; `floor_span`:
  // total width of the lower strip; `floor_row`: height of one floor): one continuous glass surface
  // and one free-edge outline from the second floor's top, around its rounded outer corner (r_out),
  // down its right side, around an inward concave curve (r_in), and along the first floor's top
  const h_fl = floor_row || h_row
  const h_floor = 2 * h_fl
  const w_fl = floor_span || narrow
  const floor_w = floor > 0 ? floor : 0
  let r_out = 0
  let r_in = 0
  let clip_floor = ''
  let shape_floor = ''
  let border_floor = ''
  if (floor_w) {
    const [y1, y2f] = [pad + h_fl, pad + h_floor]
    if (floor_w >= w_fl) {
      clip_floor = `M 0 0 H ${w_fl} V ${h_floor} H 0 Z`
      shape_floor = `M ${-pad} ${y0} H ${w_fl + pad} V ${y2f + pad} H ${-pad} Z`
      border_floor = `M 0 ${y0 + o} H ${w_fl}`
    } else {
      r_out = Math.min(r, floor_w, h_fl / 2)
      r_in = Math.min(r, w_fl - floor_w, h_fl - r_out)
      const [rif, rof] = [Math.max(0, r_out - o), r_in + o]
      clip_floor = `M 0 0 H ${floor_w - r_out} A ${r_out} ${r_out} 0 0 1 ${floor_w} ${r_out} V ${h_fl - r_in} A ${r_in} ${r_in} 0 0 0 ${floor_w + r_in} ${h_fl} H ${w_fl} V ${h_floor} H 0 Z`
      shape_floor = `M ${-pad} ${y0} H ${floor_w - r_out} A ${r_out} ${r_out} 0 0 1 ${floor_w} ${y0 + r_out} V ${y1 - r_in} A ${r_in} ${r_in} 0 0 0 ${floor_w + r_in} ${y1} H ${w_fl + pad} V ${y2f + pad} H ${-pad} Z`
      border_floor = `M 0 ${y0 + o} H ${floor_w - r_out} A ${rif} ${rif} 0 0 1 ${floor_w - o} ${y0 + r_out} V ${y1 - r_in} A ${rof} ${rof} 0 0 0 ${floor_w + r_in} ${y1 + o} H ${w_fl}`
    }
  }
  return {
    w_col,
    h_col,
    h_row,
    h_tot,
    w_piece,
    w_guests,
    r,
    pad,
    narrow,
    clip_split,
    clip_strip,
    shape_split,
    shape_strip,
    border_split,
    border_strip,
    h_floor,
    floor_w,
    floor_span: w_fl,
    r_out,
    r_in,
    clip_floor,
    shape_floor,
    border_floor,
  }
}

// backdrop glass look shared through the pill registry so a docked sheet matches the toolbar
const key_buttons_glass = (look = KEY_BUTTONS_LOOK) => ({
  fill: look.backdrop.fill,
  blur: look.backdrop.blur,
  border: look.backdrop.border,
  shadow: look.backdrop.shadow,
  shadow_blur: look.backdrop.shadow_blur,
})

// single-row geometry for a wide touch window (landscape phone or tablet): from the right,
// the sparkle and the seven keys (look.right + nav_w), a group gap, the reset button (32 px
// at fixed right 324), and when guests are handed another group gap and the guests (32 px
// each at fixed right 374, plus a group gap when split). From the left, reload at the corner
// (10..42 when shown), a group gap, the voice pill when registered (at least one 32 px round
// button, stretching to fill free room), and a group gap to the right-side block. `fit_w` is
// the smallest viewport width where all shown buttons fit on one row, never below `merge`.
function key_buttons_touch_inline(look = KEY_BUTTONS_LOOK, guests = 0, split = false, reload_shown = true, has_pill = false) {
  const touch = key_buttons_reload_touch(look)
  const nav_w = KEY_BUTTONS.length * look.size + (KEY_BUTTONS.length - 1) * look.gap
  const reset_right = look.right + nav_w + look.group
  const guests_right = reset_right + look.size + look.group
  const extra = guests > 1 && split ? look.group - look.gap : 0
  const w_guests = guests ? guests * look.size + (guests - 1) * look.gap + extra : 0
  const right_block = guests ? guests_right + w_guests : reset_right + look.size
  const pill_left = reload_shown ? touch.left + touch.size + look.group : touch.left
  const min_left = has_pill
    ? pill_left + look.size + look.group
    : reload_shown
      ? touch.left + touch.size + look.group
      : touch.left
  const raw_fit = min_left + right_block
  const fit_w = Math.max(look.backdrop.merge, raw_fit)
  return { reset_right, guests_right, w_guests, right_block, pill_left, raw_fit, fit_w }
}

// geometry of the single pill button in a full-width strip ('mobile' or 'desktop-strip'), or
// null where no pill fits or no full-width strip shows ('desktop-split', keyboard up, none).
// Never narrower than a button of the row; round when the free space fits only a button's width
function key_buttons_pill_box(vw, bg_mode, reload_shown, look = KEY_BUTTONS_LOOK, parts = KEY_BUTTONS_PARTS, guests = 0, split = false) {
  if (typeof vw != 'number' || !Number.isFinite(vw) || vw <= 0) return null
  if (bg_mode == 'mobile') {
    if (parts.reload_button && !reload_shown) return null
    const inline = key_buttons_touch_inline(look, guests, split, reload_shown, true)
    if (vw >= inline.fit_w) {
      const wide = vw - inline.right_block - look.group - inline.pill_left
      return {
        left: inline.pill_left,
        width: wide,
        bottom: look.bottom,
        height: look.size,
        icon: look.icon,
        round: wide <= look.size,
      }
    }
    const touch = key_buttons_reload_touch(look)
    const left_edge = reload_shown ? touch.left + touch.size : touch.left
    const left_gap = reload_shown ? look.gap : 0
    const right_edge = vw - look.right - (KEY_BUTTONS.length * look.size + (KEY_BUTTONS.length - 1) * look.gap)
    const raw = right_edge - left_edge
    const wide = raw - left_gap - look.gap
    if (wide >= look.size) {
      return {
        left: left_edge + left_gap,
        width: wide,
        bottom: look.bottom,
        height: look.size,
        icon: look.icon,
        round: wide <= look.size,
      }
    }
    const min_raw = look.size + (reload_shown ? 2 : 1)
    if (raw >= min_raw) {
      const left = reload_shown ? left_edge + Math.floor((raw - look.size) / 2) : left_edge
      return {
        left,
        width: look.size,
        bottom: look.bottom,
        height: look.size,
        icon: look.icon,
        round: true,
      }
    }
    return null
  }
  if (bg_mode == 'desktop-strip') {
    const own = key_buttons_backdrop_geom(look).w_piece
    const compact = vw < own + look.reload.size + 2 // (the stylesheet's own limit: see key_buttons_css)
    const [count, groups] = [KEY_BUTTONS_STRIP.flat().length, KEY_BUTTONS_STRIP.length]
    const nav_right = look.reload.left + look.reload.size + (compact ? look.gap : look.group)
    const nav_w =
      count * look.reload.size +
      (compact ? (count - 1) * look.gap : (count - groups) * look.gap + (groups - 1) * look.group)
    const right_edge = vw - nav_right - nav_w
    const left_edge = look.reload.left
    const right_gap = compact ? look.gap : look.group
    const raw = right_edge - left_edge
    const wide = raw - right_gap
    if (wide >= look.reload.size) {
      return {
        left: left_edge,
        width: wide,
        bottom: look.reload.bottom,
        height: look.reload.size,
        icon: look.reload.icon,
        round: wide <= look.reload.size,
      }
    }
    if (raw >= look.reload.size + 2) {
      return {
        left: left_edge,
        width: look.reload.size,
        bottom: look.reload.bottom,
        height: look.reload.size,
        icon: look.reload.icon,
        round: true,
      }
    }
    return null
  }
  return null
}

// whether a viewport point (x, y) lies on visible frosted glass, from the same geometry as the
// stylesheet (key_buttons_backdrop_geom and key_buttons_backdrop). Excludes the outer shadow and
// the clipped-away 12 px outer corner triangles so hits match the painted glass shape exactly;
// returns false whenever no glass shows (mode == null)
function key_buttons_in_glass(x, y, vw, vh, mode, right_shown = false, look = KEY_BUTTONS_LOOK, guests = 0, floor = 0, split = false, pill_on = false) {
  if (!mode || x < 0 || y < 0 || x > vw || y > vh) return false
  const dy = vh - y // distance up from the viewport's bottom edge
  // the guests' second floor (`floor`: its width, 0 without one): a piece as high as the row,
  // right above it at the window's left edge; while the pill is on (docked panel open) it spans
  // the full width, and otherwise turns onto the first floor with an inward concave curve
  const row = mode == 'mobile' ? look.size + 2 * look.bottom : look.reload.size + 2 * look.reload.bottom
  if (floor && dy > row && dy <= 2 * row) {
    if (pill_on || floor >= vw) return true
    const r = Math.min(look.reload.size / 2, floor, row / 2)
    if (x <= floor) {
      return !(x > floor - r && dy > 2 * row - r) || (x - (floor - r)) ** 2 + (dy - (2 * row - r)) ** 2 <= r ** 2
    }
    const r_in = Math.min(look.reload.size / 2, vw - floor, row - r)
    if (r_in > 0 && x <= floor + r_in && dy <= row + r_in) {
      return (x - (floor + r_in)) ** 2 + (dy - (row + r_in)) ** 2 >= r_in ** 2
    }
    return false
  }
  if (mode == 'mobile') return dy <= look.size + 2 * look.bottom
  const g = key_buttons_backdrop_geom(look, guests, 0, split)
  const in_arc = (px, py, cx, cy) => (px - cx) ** 2 + (py - cy) ** 2 <= g.r ** 2
  // desktop row (full width in desktop-strip; in split the one piece at the right, 0..w_piece in
  // from the viewport's right edge, its top-left corner rounded by r). `right_shown` is no longer
  // read: the sparkle stands on that piece whether it shows or not
  if (dy <= g.h_row) {
    if (mode == 'desktop-strip') return true
    const rx = vw - x // distance in from the viewport's right edge
    if (rx <= g.w_piece) {
      if (rx > g.w_piece - g.r && dy > g.h_row - g.r) return in_arc(rx, dy, g.w_piece - g.r, g.h_row - g.r)
      return true
    }
  }
  return false
}

// events caught in document capture over visible frosted glass (choice 2: the glass stays fixed
// with pointer-events: none so native wheel, trackpad and finger-drag scrolling of document.body
// stays untouched, while accidental presses/clicks between buttons never reach the page):
// - BLOCK: preventDefault + stopPropagation (focus changes, selections, links, menus, app clicks)
// - STOP: stopPropagation only (no preventDefault, so touch gestures stay native)
// - PASSIVE: capture + passive, stopPropagation only (never preventDefault touchstart/touchend)
// Never listen on wheel or touchmove
const KEY_BUTTONS_GLASS_BLOCK = ['mousedown', 'click', 'dblclick', 'auxclick', 'contextmenu']
const KEY_BUTTONS_GLASS_STOP = ['pointerdown']
const KEY_BUTTONS_GLASS_PASSIVE = ['touchstart', 'touchend']
const KEY_BUTTONS_GLASS_RESET = ['pointerup', 'pointercancel', 'touchcancel']
const KEY_BUTTONS_OWN_OVERLAY = ['.vault-sparkle-backdrop', '.vault-sparkle-menu']

// outer shadow (Gaussian blur of the glass's own shape, masked strictly outside the glass) and 1 px
// free-edge border for the desktop split and narrow merged shapes, drawn in sibling SVGs so no
// filter or mask ever sits on an ancestor of the backdrop-filter pane
function key_buttons_backdrop_frame(look, guests = 0, strip = 0, split = false, floor = 0, floor_span = 0, floor_row = 0) {
  const g = key_buttons_backdrop_geom(look, guests, strip, split, floor, floor_span, floor_row)
  const sigma = look.backdrop.shadow_blur / 2
  const svg = (cls, w, h, shape, border) =>
    `<svg class="key-buttons-bg-svg ${cls}" aria-hidden="true">` +
    `<defs>` +
    `<filter id="key-buttons-bg-shadow-${cls}" filterUnits="userSpaceOnUse" x="${-g.pad * 2}" y="0" width="${w + g.pad * 4}" height="${h + g.pad * 2}" color-interpolation-filters="sRGB">` +
    `<feGaussianBlur stdDeviation="${sigma}"/>` +
    `</filter>` +
    `<mask id="key-buttons-bg-out-${cls}" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h + g.pad}">` +
    `<rect x="0" y="0" width="${w}" height="${h + g.pad}" fill="#fff"/>` +
    `<path d="${shape}" fill="#000"/>` +
    `</mask>` +
    `</defs>` +
    `<path d="${shape}" fill="${look.backdrop.shadow}" filter="url(#key-buttons-bg-shadow-${cls})" mask="url(#key-buttons-bg-out-${cls})"/>` +
    `<path d="${border}" fill="none" stroke="${look.backdrop.border}" stroke-width="1" stroke-linejoin="miter"/>` +
    `</svg>`
  return (
    svg('split', g.w_piece + g.pad, g.h_tot, g.shape_split, g.border_split) +
    svg('strip', g.narrow, g.h_tot, g.shape_strip, g.border_strip) +
    (g.floor_w ? svg('floor', g.floor_span, g.h_floor, g.shape_floor, g.border_floor) : '')
  )
}

// the stylesheet. On a device with a keyboard the strip keeps its wider gaps between groups where
// the window has room for the whole piece; in a narrower window they shrink to a button's gap, so
// that the strip's first button is not cut off at the window's left edge (with today's sizes the
// seven buttons and the sparkle then fit down to 262 px). The gaps shrink already below the piece's
// width plus a pill's smallest room (a button and 2 px: 324 px), in the stylesheet and in
// key_buttons_pill_box alike, so that a registered pill keeps its place beside the strip: with the
// wide gaps it had none between 298 and 323 px, and the item that registered it drew its own
// launcher over the last guest button (the code review of 2026-12-16).
// A WINDOW BESIDE THE ONE WITH THE FOCUS SHOWS NO BAR (the owner, 2026-11-28: "the rest of the bar
// is also not useful unless window is focused"): under the class that key_buttons_create keeps on
// the document's root the bar's pieces are not displayed, and neither is the vault item's sparkle,
// which stands in the bar and has no pulse there. NOT DISPLAYED, not merely invisible: a piece
// without a box is in nobody's way (the todoer keeps a selected row clear of the strip by the
// strip's box, and an invisible strip still had one: the code review of 2026-11-28)
// smallest inter-button gap (px) and button diameter (px) when required second-floor buttons alone
// exceed the viewport width: 3 px is half of look.gap (fitting 9 full-size 32 px buttons into
// 332 <= 334 px); button shrinking stops at 24 px (the toolbar's existing desktop size, fitting
// 9 touch buttons down to 260 px, below which the row overflows as today)
const KEY_BUTTONS_FLOOR_MIN_GAP = 3
const KEY_BUTTONS_FLOOR_MIN_SIZE = 24

// width of the second-floor piece in CSS pixels: `count` guest buttons (plus 1 when the phone's
// own reset button stands on the far left), `fixed` marked guest buttons (separated from unmarked
// guest buttons by a group gap), and `spaced` (a group gap after the reset button when there is
// at least one guest button and room for it). When `limit` is given and the row still exceeds it,
// shrink the group gap, then the button gap down to KEY_BUTTONS_FLOOR_MIN_GAP, and only if that is
// not enough shrink the button size. Pass `fit` to receive `{ gap, extra, size, compact }`.
function key_buttons_floor_width(count, fixed, floor_left, floor_size, look = KEY_BUTTONS_LOOK, own = false, spaced = false, limit = Infinity, fit = null) {
  const total = count + (own ? 1 : 0)
  if (total <= 0) {
    if (fit) Object.assign(fit, { gap: look.gap, extra: 0, size: floor_size, compact: false })
    return 0
  }
  const n_gaps = total - 1
  const normal_extra = fixed > 0 && fixed < count ? look.group - look.gap : 0
  const own_extra = own && spaced && count > 0 ? look.group - look.gap : 0
  let gap = look.gap
  let extra = normal_extra
  let size = floor_size
  const width_of = () => 2 * floor_left + total * size + n_gaps * gap + extra + own_extra
  let width = width_of()
  let compact = false
  if (Number.isFinite(limit) && limit > 0 && width > limit) {
    compact = true
    extra -= Math.min(extra, width - limit)
    width = width_of()
    if (width > limit && n_gaps > 0) {
      const min_gap = Math.min(look.gap, KEY_BUTTONS_FLOOR_MIN_GAP)
      gap -= Math.min(gap - min_gap, Math.ceil((width - limit) / n_gaps))
      width = width_of()
    }
    if (width > limit) {
      const avail = limit - 2 * floor_left - n_gaps * gap - extra - own_extra
      size = Math.min(floor_size, Math.max(KEY_BUTTONS_FLOOR_MIN_SIZE, Math.floor(avail / total)))
      width = width_of()
    }
  }
  if (fit) Object.assign(fit, { gap, extra, size, compact })
  return width
}

function key_buttons_css(look, guests = 0, strip = 0, split = false, floor = 0, floor_span = 0, floor_row = 0, sheet = false, floor_fit = null) {
  const g = key_buttons_backdrop_geom(look, guests, strip, split, floor, floor_span, floor_row)
  const own = key_buttons_backdrop_geom(look).w_piece // the piece without a guest group: the strip's own room
  const touch = key_buttons_reload_touch(look)
  const ti = key_buttons_touch_inline(look)
  const fit_css = floor_fit?.compact
    ? `\n.key-buttons-guests.floor { gap: ${floor_fit.gap}px; height: ${look.reload.size}px; align-items: center }\n.key-buttons-guests.floor.touch { height: ${look.size}px }\n.key-buttons-guests.floor > button:not([data-fixed]):not([hidden]) ~ button[data-fixed]:last-child { margin-right: ${floor_fit.extra}px }\n.key-buttons-guests.floor > button { width: ${floor_fit.size}px; height: ${floor_fit.size}px }`
    : ''
  return `
.key-buttons { position: fixed; right: ${look.right}px; bottom: ${look.bottom}px; z-index: ${look.layer}; display: flex; gap: ${look.gap}px; margin: 0; padding: 0; pointer-events: none }
.key-buttons.keyboard { right: auto; bottom: auto }
.key-buttons.keyboard { border-radius: ${look.size / 2}px; background: ${look.keyboard.background}; -webkit-backdrop-filter: ${look.keyboard.filter}; backdrop-filter: ${look.keyboard.filter}; box-shadow: ${look.keyboard.shadow} }
.key-buttons.keyboard { gap: 0; pointer-events: auto; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; -webkit-tap-highlight-color: transparent }
.key-buttons.keyboard > button { position: relative; isolation: isolate; box-sizing: content-box; border-radius: 0; padding: 0 ${look.gap / 2}px; background: none; color: ${look.keyboard.color}; box-shadow: none; touch-action: none }
.key-buttons.keyboard > button[data-kb-first] { padding-left: 0; border-top-left-radius: ${look.size / 2}px; border-bottom-left-radius: ${look.size / 2}px }
.key-buttons.keyboard > button[data-kb-last] { padding-right: 0; border-top-right-radius: ${look.size / 2}px; border-bottom-right-radius: ${look.size / 2}px }
.key-buttons.keyboard.spaced > button[data-kb-before-lead] { padding-right: ${look.group / 2}px }
.key-buttons.keyboard.spaced > button[data-kb-after-lead] { padding-left: ${look.group / 2}px }
.key-buttons.keyboard > button:active { background: none }
.key-buttons.keyboard > button:active::before { content: ''; position: absolute; z-index: -1; top: 0; left: ${look.gap / 2}px; width: ${look.size}px; height: ${look.size}px; border-radius: 50%; background: ${look.keyboard.pressed}; pointer-events: none }
.key-buttons.keyboard > button[data-kb-first]:active::before { left: 0 }
.key-buttons.keyboard.spaced > button[data-kb-after-lead]:active::before { left: ${look.group / 2}px }
.key-buttons.keyboard > button[data-kb-apart] { margin-left: ${look.group - look.gap}px }
.key-buttons.keyboard > button[data-kb-action="clear"] { color: ${KEY_BUTTONS_KEYBOARD_TINT.clear} }
.key-buttons.keyboard > button[data-kb-action="create"] { color: ${KEY_BUTTONS_KEYBOARD_TINT.create} }
.key-buttons[hidden], .key-buttons > button[hidden] { display: none }
.key-buttons-away :is(.key-buttons, .key-buttons-reload, .key-buttons-reset, .key-buttons-nav, .key-buttons-guests, .key-buttons-pill, .key-buttons-bg, .vault-sparkle) { display: none }
.key-buttons-away .vault-sparkle.answering > svg { animation: none }
.key-buttons > button { pointer-events: auto; flex: none; display: flex; align-items: center; justify-content: center; width: ${look.size}px; height: ${look.size}px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: ${look.background}; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); color: ${look.color}; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent }
.key-buttons > button:focus { outline: none }
.key-buttons > button:active { background: ${look.pressed} }
.key-buttons > button.valid { color: ${look.valid} }
.key-buttons > button > svg { display: block; width: ${look.icon}px; height: ${look.icon}px; fill: none; stroke: currentColor; stroke-width: ${look.line}; stroke-linecap: round; stroke-linejoin: round; pointer-events: none }
.key-buttons > button > .key-buttons-char { display: block; font: 600 ${look.icon}px/1 'JetBrains Mono', ui-monospace, Menlo, monospace; pointer-events: none }
.key-buttons > button[data-key="backtick"] > .key-buttons-char { font-size: ${Math.round(look.icon * 1.5)}px; transform: translateY(${Math.round(look.icon * 0.15)}px) }
.key-buttons > button.dim > svg { opacity: ${look.dim} }
.key-buttons-reload { position: fixed; left: ${touch.left}px; bottom: ${touch.bottom}px; z-index: ${look.layer}; display: flex; align-items: center; justify-content: center; width: ${touch.size}px; height: ${touch.size}px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: ${look.background}; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); color: ${look.color}; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent }
.key-buttons-reload[hidden] { display: none }
.key-buttons-reload:focus { outline: none }
.key-buttons-reload:focus-visible { outline: 1px solid ${look.color} }
@media (hover: hover) { .key-buttons-reload:hover { color: ${look.reload.hover} } }
.key-buttons-reload:active { background: ${look.pressed}; color: ${look.color} }
.key-buttons-reload > svg { display: block; width: ${look.reload.icon}px; height: ${look.reload.icon}px; fill: none; stroke: currentColor; stroke-width: ${look.line}; stroke-linecap: round; stroke-linejoin: round; pointer-events: none }
.key-buttons-reset { position: fixed; left: ${touch.left}px; bottom: ${look.size + 3 * look.bottom}px; z-index: ${look.layer}; display: flex; align-items: center; justify-content: center; width: ${look.size}px; height: ${look.size}px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: ${look.background}; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); color: ${look.color}; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent }
.key-buttons-reset.inline { left: auto; right: ${ti.reset_right}px; bottom: ${look.bottom}px }
.key-buttons-reset[hidden] { display: none }
.key-buttons-reset:focus { outline: none }
.key-buttons-reset:active { background: ${look.pressed} }
.key-buttons-reset > svg { display: block; width: ${look.icon}px; height: ${look.icon}px; fill: none; stroke: currentColor; stroke-width: ${look.line}; stroke-linecap: round; stroke-linejoin: round; pointer-events: none }
.key-buttons-nav { position: fixed; right: ${look.reload.left + look.reload.size + look.group}px; bottom: ${look.reload.bottom}px; z-index: ${look.layer}; display: flex; gap: ${look.gap}px; margin: 0; padding: 0; pointer-events: none }
.key-buttons-nav > button[data-lead]:not(:first-child) { margin-left: ${look.group - look.gap}px }
@media (max-width: ${own + look.reload.size + 1}px) { .key-buttons-nav { right: ${look.reload.left + look.reload.size + look.gap}px } .key-buttons-nav > button[data-lead]:not(:first-child) { margin-left: 0 } }
.key-buttons-nav[hidden] { display: none }
.key-buttons-nav > button { pointer-events: auto; flex: none; display: flex; align-items: center; justify-content: center; width: ${look.reload.size}px; height: ${look.reload.size}px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: ${look.background}; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); color: ${look.color}; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent }
.key-buttons-nav > button.valid { color: ${look.valid} }
.key-buttons-nav > button:focus { outline: none }
.key-buttons-nav > button:focus-visible { outline: 1px solid currentColor }
@media (hover: hover) { .key-buttons-nav > button:hover { background: #333 } }
.key-buttons-nav > button:active { background: ${look.pressed} }
.key-buttons-nav > button > svg { display: block; width: ${look.reload.icon}px; height: ${look.reload.icon}px; fill: none; stroke: currentColor; stroke-width: ${look.line}; stroke-linecap: round; stroke-linejoin: round; pointer-events: none }
.key-buttons-nav > button.dim > svg { opacity: ${look.dim} }
.key-buttons-guests { position: fixed; right: ${own - look.reload.left + look.group}px; bottom: ${look.reload.bottom}px; z-index: ${look.layer}; display: flex; gap: ${look.gap}px; margin: 0; padding: 0; pointer-events: none }
.key-buttons-guests[hidden], .key-buttons-guests > button[hidden] { display: none }
.key-buttons-guests > button { pointer-events: auto; flex: none; display: flex; align-items: center; justify-content: center; width: ${look.reload.size}px; height: ${look.reload.size}px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: ${look.background}; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); color: ${look.color}; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent }
.key-buttons-guests > button:focus { outline: none }
.key-buttons-guests > button:focus-visible { outline: 1px solid currentColor }
@media (hover: hover) { .key-buttons-guests > button:hover { background: #333 } }
.key-buttons-guests > button:active, .key-buttons-guests > button.busy { background: ${look.pressed} }
.key-buttons-guests > button > svg { display: block; width: ${look.reload.icon}px; height: ${look.reload.icon}px; fill: none; stroke: currentColor; stroke-width: ${look.line}; stroke-linecap: round; stroke-linejoin: round; pointer-events: none }
.key-buttons-guests > button.fill > svg { fill: currentColor; stroke: none }
.key-buttons-guests > button:not([data-fixed]) + button[data-fixed] { margin-left: ${look.group - look.gap}px }
.key-buttons-guests.touch { right: ${ti.guests_right}px; bottom: ${look.bottom}px }
.key-buttons-guests.touch > button { width: ${look.size}px; height: ${look.size}px }
.key-buttons-guests.touch > button > svg { width: ${look.icon}px; height: ${look.icon}px }
.key-buttons-guests.floor { right: auto; left: ${look.reload.left}px; bottom: ${g.h_row + look.reload.bottom}px }
.key-buttons-guests.floor > button[data-fixed] { order: -1 }
.key-buttons-guests.floor > button:not([data-fixed]) + button[data-fixed] { margin-left: 0 }
.key-buttons-guests.floor > button:not([data-fixed]):not([hidden]) ~ button[data-fixed]:last-child { margin-right: ${look.group - look.gap}px }
.key-buttons-guests.floor.touch { left: ${touch.left}px; bottom: ${look.size + 3 * look.bottom}px }
.key-buttons-guests.floor.touch.beside { left: ${touch.left + look.size + look.gap}px }
.key-buttons-guests.floor.touch.spaced { left: ${touch.left + look.size + look.group}px }${fit_css}
.key-buttons-pill { position: fixed; left: 0; bottom: ${look.bottom}px; z-index: ${look.layer}; display: flex; align-items: center; justify-content: center; gap: 0; height: ${look.size}px; margin: 0; padding: 0; box-sizing: border-box; border: 0; border-radius: 9999px; background: ${look.background}; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); color: ${look.color}; font: 500 12px/1 -apple-system, BlinkMacSystemFont, sans-serif; white-space: nowrap; overflow: hidden; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent }
.key-buttons-pill.labeled { gap: 4px; padding: 0 8px }
.key-buttons-pill.desktop { height: ${look.reload.size}px; bottom: ${look.reload.bottom}px; font-size: 11px }
.key-buttons-pill.desktop.labeled { gap: 4px; padding: 0 7px }
.key-buttons-pill[hidden], .key-buttons-pill-label[hidden] { display: none }
.key-buttons-pill:focus { outline: none }
.key-buttons-pill:focus-visible { outline: 1px solid currentColor }
.key-buttons-pill.marked { gap: 4px }
.key-buttons-pill.round.marked { gap: 2px }
.key-buttons-pill.active { background: rgba(43, 125, 233, 0.38); box-shadow: inset 0 0 0 1px #5ca2ff, 0 1px 4px rgba(0, 0, 0, 0.5) }
@media (hover: hover) { .key-buttons-pill:hover { background: #333 } .key-buttons-pill.active:hover { background: rgba(43, 125, 233, 0.48) } }
.key-buttons-pill:active, .key-buttons-pill.on { background: ${look.pressed} }
.key-buttons-pill > svg { flex: none; display: block; width: ${look.icon}px; height: ${look.icon}px; fill: none; stroke: currentColor; stroke-width: ${look.line}; stroke-linecap: round; stroke-linejoin: round; pointer-events: none }
.key-buttons-pill.desktop > svg { width: ${look.reload.icon}px; height: ${look.reload.icon}px }
.key-buttons-pill.fill > svg { fill: currentColor; stroke: none }
.key-buttons-pill-rec { fill: #ff4d4d; stroke: none }
.key-buttons-pill-draft { flex: none; width: 6px; height: 6px; border-radius: 50%; background: #ffcf7a; pointer-events: none }
.key-buttons-pill > svg.key-buttons-pill-cue { width: 11px; height: 11px; opacity: 0.75 }
.key-buttons-pill.desktop > svg.key-buttons-pill-cue { width: 10px; height: 10px }
.key-buttons-pill-label { flex: none; pointer-events: none }
.key-buttons-bg > .key-buttons-bg-floor { display: none; position: absolute; left: 0; box-sizing: border-box; border: 0; background: none; box-shadow: none; pointer-events: none }
.key-buttons-bg.floor > .key-buttons-bg-floor { display: block }
.key-buttons-bg { position: fixed; left: 0; right: 0; bottom: 0; height: 0; z-index: ${look.layer - 1}; pointer-events: none }
.key-buttons-bg[hidden] { display: none }
.key-buttons-bg > .key-buttons-bg-pane { position: absolute; left: 0; right: 0; bottom: 0; height: ${look.size + 2 * look.bottom}px; box-sizing: border-box; background: ${look.backdrop.fill}; -webkit-backdrop-filter: blur(${look.backdrop.blur}); backdrop-filter: blur(${look.backdrop.blur}); border-top: 1px solid ${look.backdrop.border}; box-shadow: 0 0 ${look.backdrop.shadow_blur}px ${look.backdrop.shadow}; pointer-events: none }
.key-buttons-bg.desktop > .key-buttons-bg-pane { height: ${g.h_tot}px; border-top: 0; box-shadow: none; -webkit-clip-path: path('${g.clip_strip}'); clip-path: path('${g.clip_strip}') }
.key-buttons-bg.desktop.split > .key-buttons-bg-pane { left: auto; right: 0; width: ${g.w_piece}px; -webkit-clip-path: path('${g.clip_split}'); clip-path: path('${g.clip_split}') }
.key-buttons-bg.floor > .key-buttons-bg-pane { height: ${g.h_floor}px; border-top-width: 0; box-shadow: none${g.clip_floor ? `; -webkit-clip-path: path('${g.clip_floor}'); clip-path: path('${g.clip_floor}')` : ''} }
.key-buttons-bg.pill-on > .key-buttons-bg-pane { border-top-width: 0; box-shadow: none; -webkit-clip-path: none; clip-path: none }
.key-buttons-bg > .key-buttons-bg-frame { display: none; pointer-events: none }
.key-buttons-bg.desktop > .key-buttons-bg-frame { display: block }
.key-buttons-bg.floor > .key-buttons-bg-frame { display: block }
.key-buttons-bg.pill-on > .key-buttons-bg-frame { display: none }${sheet ? `
:root:not(.key-buttons-away) { --key-buttons-sheet-trim: 0px }
.key-buttons-bg.pill-on.pill-sheet > .key-buttons-bg-pane { background: none; -webkit-backdrop-filter: none; backdrop-filter: none; border-top: 0; box-shadow: none; -webkit-clip-path: none; clip-path: none }
.key-buttons-bg.pill-on.pill-sheet > .key-buttons-bg-frame { display: none }` : ''}
.key-buttons-bg-svg { display: none; position: absolute; left: 0; bottom: 0; height: ${g.h_tot + g.pad}px; pointer-events: none }
.key-buttons-bg.desktop:not(.split):not(.floor) .key-buttons-bg-svg.strip { display: block; right: 0; width: 100% }
.key-buttons-bg.desktop.split .key-buttons-bg-svg.split { display: block; left: auto; right: 0; width: ${g.w_piece + g.pad}px }
.key-buttons-bg.floor .key-buttons-bg-svg.floor { display: block; right: 0; width: 100%; height: ${g.h_floor + g.pad}px }
.key-buttons-bg > .key-buttons-bg-right { display: none; position: absolute; right: 0; bottom: 0; width: ${g.w_col}px; height: ${g.h_row}px; box-sizing: border-box; border-top-left-radius: ${g.r}px; border-top: 1px solid ${look.backdrop.border}; border-left: 1px solid ${look.backdrop.border}; background: ${look.backdrop.fill}; -webkit-backdrop-filter: blur(${look.backdrop.blur}); backdrop-filter: blur(${look.backdrop.blur}); box-shadow: 0 0 ${look.backdrop.shadow_blur}px ${look.backdrop.shadow}; pointer-events: none }
html[data-key-buttons-lift="placed"] body > [data-key-buttons]:not([data-key-buttons="keyboard"]) { position: absolute; margin-bottom: calc(-1 * var(--key-buttons-lift, 0px)) }
html[data-key-buttons-lift="away"] body > [data-key-buttons]:not([data-key-buttons="keyboard"]) { display: none }
html[data-key-buttons-lift="placed"] body > .vault-sparkle { position: absolute; margin-bottom: calc(-1 * var(--key-buttons-lift, 0px)) }
html[data-key-buttons-lift="away"] body > .vault-sparkle:not([aria-expanded="true"]) { display: none }
html[data-key-buttons-lift="placed"][data-key-buttons-moving] body > [data-key-buttons]:not([data-key-buttons="keyboard"]) { visibility: hidden }
html[data-key-buttons-lift="placed"][data-key-buttons-moving] body > .vault-sparkle:not([aria-expanded="true"]) { visibility: hidden }
`
}

// the single #label the box names (trimmed, lowercased), else null: empty, multi-term search,
// command, plain text, id: query and #log (never a unique target in the app) name none
const key_buttons_box_label = box => {
  const text = typeof box == 'string' ? box.trim().toLowerCase() : ''
  return text && text != '#log' && /^#[^#\s]+$/.test(text) ? text : null
}

// textual ancestor labels above a label, nearest first (#map/a/0 -> ['#map/a', '#map']):
// fallback when an item has no `ancestors`, and for a visible tag that names no unique item
const key_buttons_prefixes = label => {
  const levels = []
  for (let at = label.lastIndexOf('/'); at >= 0; at = label.lastIndexOf('/', at - 1)) levels.push(label.slice(0, at))
  return levels
}

// which of the four arrows would move from the item the box names, from arguments alone:
// `box` is the MindBox text and `items` is an iterable of items ({ label, ancestors?, tags_visible? }).
// - no single unique item named by the box: none
// - up: any ancestor of the named item in the tree is a unique item (immediate parent, or higher
//   ancestor via the app's contextLabel fallback when intermediate levels have no item)
// - down: any unique item descends from the named item in the tree (covers integer-named children,
//   nested descendants and tag children in one check), or the item visibly tags a descendant
// - left and right: the named item's immediate tree parent is a unique item, and that parent has
//   at least one other child in the app's enumeration (another direct tree child label, unique or
//   duplicated, or another descendant visibly tagged by the parent)
function key_buttons_nav(box, items) {
  const target_label = key_buttons_box_label(box)
  if (!target_label || !items) return { ...KEY_BUTTONS_NONE }
  const counts = new Map()
  const entries = []
  for (const it of items) {
    const label = typeof it?.label == 'string' ? it.label.toLowerCase() : ''
    if (!label) continue
    counts.set(label, (counts.get(label) ?? 0) + 1)
    entries.push({ label, item: it })
  }
  if (counts.get(target_label) !== 1) return { ...KEY_BUTTONS_NONE }
  const unique = new Map()
  for (const entry of entries) if (counts.get(entry.label) === 1 && entry.label != '#log') unique.set(entry.label, entry)
  const ancestors_of = entry => {
    if (entry.levels) return entry.levels
    const raw = entry.item.ancestors
    if (!Array.isArray(raw)) return (entry.levels = key_buttons_prefixes(entry.label))
    let clean = true
    for (let i = 0; i < raw.length; i++) {
      if (typeof raw[i] != 'string' || raw[i] !== raw[i].toLowerCase()) {
        clean = false
        break
      }
    }
    return (entry.levels = clean ? raw : raw.map(a => String(a).toLowerCase()))
  }
  const descends = (label, ancestor) => {
    const seen = new Set()
    let cur = label
    while (cur && !seen.has(cur)) {
      seen.add(cur)
      const found = unique.get(cur)
      if (found) return ancestors_of(found).includes(ancestor)
      const slash = cur.lastIndexOf('/')
      if (slash < 0) return false
      cur = cur.slice(0, slash)
      if (cur == ancestor) return true
    }
    return false
  }

  const dangling_of = entry => {
    const raw = entry.item.dangling_tags ?? entry.item.danglingTags
    if (!Array.isArray(raw) || !raw.length) return null
    const set = new Set()
    for (const t of raw) if (typeof t == 'string' && t) set.add(t.toLowerCase())
    return set.size ? set : null
  }

  const target = unique.get(target_label)
  const target_levels = ancestors_of(target)
  const up = target_levels.some(level => level != target_label && unique.has(level))

  let down = false
  for (const entry of unique.values()) {
    if (entry !== target && ancestors_of(entry).includes(target_label)) {
      down = true
      break
    }
  }
  if (!down) {
    const dangling = dangling_of(target)
    for (const raw of target.item.tags_visible ?? []) {
      const tag = typeof raw == 'string' ? raw.toLowerCase() : ''
      if (tag && tag != target_label && !dangling?.has(tag) && descends(tag, target_label)) {
        down = true
        break
      }
    }
  }

  const parent_label = target_levels[0]
  const parent = parent_label && parent_label != target_label ? unique.get(parent_label) : null
  let sibling = false
  if (parent) {
    for (const entry of entries) {
      if (entry.label != target_label && ancestors_of(entry)[0] == parent_label) {
        sibling = true
        break
      }
    }
    if (!sibling) {
      const dangling = dangling_of(parent)
      for (const raw of parent.item.tags_visible ?? []) {
        const tag = typeof raw == 'string' ? raw.toLowerCase() : ''
        if (tag && tag != parent_label && tag != target_label && !dangling?.has(tag) && descends(tag, parent_label)) {
          sibling = true
          break
        }
      }
    }
  }

  return { left: sibling, up, down, right: sibling }
}

// whether any item is open for editing: reads the app's own live item array (`window.__items`, the
// exact source of `editingItems` in index.svelte), falling back to `_items()` when absent. Exact
// from the moment an editor opens (before the DOM flushes and even while hidden behind a toggle)
// through any in-flight save until the editor closes
const key_buttons_any_editing = (win = window) =>
  Array.isArray(win?.__items)
    ? win.__items.some(it => it?.editing === true)
    : typeof win?._items == 'function'
      ? win._items().some(it => it?.editing === true)
      : false

// items in the named label's root tree (#map and #map/...): in the app, lineage overrides never
// cross roots (lineage.ts), so no item under another root can be an ancestor, child or sibling.
// Walking `_labels` avoids wrapping and sorting every item in the account; where `_labels` is
// absent (tests), falls back to `_items()`. Carries the app's `danglingTags` from `window.__item`
// so solely-relative references to absent targets do not light arrows
function key_buttons_read_nav(box) {
  const target_label = key_buttons_box_label(box)
  if (!target_label) return { ...KEY_BUTTONS_NONE }
  const with_dangling = it => {
    if (!it) return null
    let dangling = null
    if (typeof window.__item == 'function' && it.id != null) {
      try {
        dangling = window.__item(it.id)?.danglingTags
      } catch (e) {}
    }
    return Array.isArray(dangling) && dangling.length
      ? { label: it.label, ancestors: it.ancestors, tags_visible: it.tags_visible, dangling_tags: dangling }
      : it
  }
  if (typeof window._labels == 'function' && typeof _item == 'function') {
    if (!_item(target_label, { silent: true })) return { ...KEY_BUTTONS_NONE }
    const slash = target_label.indexOf('/')
    const root = slash < 0 ? target_label : target_label.slice(0, slash)
    const prefix = root + '/'
    const found = []
    window._labels((label, ids) => {
      if (label != root && !label.startsWith(prefix)) return false
      for (const id of ids) {
        const it = with_dangling(_item(id, { silent: true }))
        if (it) found.push(it)
      }
      return false
    })
    return key_buttons_nav(box, found)
  }
  return key_buttons_nav(box, (window._items?.() ?? []).map(with_dangling).filter(Boolean))
}

// whether the desktop strip shows: always on a device with a keyboard while no soft keyboard is
// up (the seven buttons stay in place, the four arrows dimming when they would not move); never
// on a touch device (the main row holds them there)
const key_buttons_desktop_shown = (win, keyboard) => !key_buttons_device(win) && !keyboard.up

// which frosted-glass background shows behind the buttons: the full-width bottom strip while the
// phone's main row shows ('mobile'); on a keyboard device with no soft keyboard up, one rounded
// piece at the lower right ('desktop-split') or one merged bottom strip below `merge` px
// ('desktop-strip'); or none while a keyboard is on screen
const key_buttons_backdrop = (win, keyboard, shown, look = KEY_BUTTONS_LOOK) =>
  keyboard.up
    ? null
    : shown == 'main'
      ? 'mobile'
      : !key_buttons_device(win)
        ? (win.innerWidth ?? Infinity) < look.backdrop.merge
          ? 'desktop-strip'
          : 'desktop-split'
        : null
// whether the reload button shows: on a touch device alone (never on a device with a keyboard, the
// owner 2026-12-16); not while a keyboard is on the screen (the rows' own reading), and not where
// the main row, while it shows, would reach it (a window so narrow that the row's left end comes
// within a gap of the button)
const key_buttons_reload_shown = (win, keyboard, shown, look, parts = KEY_BUTTONS_PARTS) =>
  !!parts.reload_button &&
  key_buttons_device(win) &&
  !keyboard.up &&
  !(
    shown == 'main' &&
    win.innerWidth - look.right - (KEY_BUTTONS.length * look.size + (KEY_BUTTONS.length - 1) * look.gap) <
      key_buttons_reload_touch(look).left + key_buttons_reload_touch(look).size + look.gap
  )

// the reload button on a touch device (the phone's lower left): the row's size, centred on the point
// that the sparkle-sized one of a keyboard device is centred on
const key_buttons_reload_touch = look => {
  const grown = (look.size - look.reload.size) / 2
  return { size: look.size, left: look.reload.left - grown, bottom: look.reload.bottom - grown }
}

const key_buttons_svg = icon => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${icon}"/></svg>`

// the keyboard events of one press of a button's key, in a keyboard's order: each modifier
// goes down, the key goes down and up, and the modifiers come up in reverse. Every event says
// which modifiers are held at it, as a keyboard's do (a modifier's own keyup no longer names
// it). The modifiers' release is part of the press: a focused editor of the app runs a
// create or a save only once they are released
const KEY_BUTTONS_MODIFIERS = [['ctrl', 'ctrlKey', 'Control'], ['alt', 'altKey', 'Alt'], ['shift', 'shiftKey', 'Shift']]
function key_buttons_events(spec) {
  const held = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false }
  const event = (type, key, code) => ({ type, init: { key, code, ...held, bubbles: true, cancelable: true, composed: true } })
  const modifiers = KEY_BUTTONS_MODIFIERS.filter(([name]) => spec[name])
  const code = spec.code ?? spec.key
  const events = []
  for (const [, flag, key] of modifiers) {
    held[flag] = true
    events.push(event('keydown', key, key + 'Left'))
  }
  events.push(event('keydown', spec.key, code), event('keyup', spec.key, code))
  for (const [, flag, key] of modifiers.slice().reverse()) {
    held[flag] = false
    events.push(event('keyup', key, key + 'Left'))
  }
  return events
}

// where a real key would go: the element that has the focus (an editor of the app takes its
// own keys first, as from a keyboard), else the body. From either the events bubble to the
// window, where the app's handler navigates, creates and scrolls
const key_buttons_target = doc => {
  const active = doc.activeElement
  return active && active !== doc.documentElement && !active.closest?.('[data-key-buttons]') ? active : doc.body
}

// DIAGNOSTICS (2026-11-24, for taps that came late or did nothing on an iPhone): lines in the console,
// written only when something was slow or was not taken. The browser stamps an event with the moment of
// the input itself (event.timeStamp), also when the page gets to it later: `key_buttons_waited` is how
// long an event has waited by now, in ms, or null where the stamp cannot be read against this page's clock
const KEY_BUTTONS_SLOW = { waited: 300, work: 1000, stuck: 1000, tick: 200 }
// how long a press that began while the bar was away keeps it away where no release is seen (ms):
// see `stand` in key_buttons_create
const KEY_BUTTONS_AWAY_PRESS = 3000
// for how long another window's word that it got the focus counts at this window's own loss of
// the focus, and how long after the window's focus the bar comes back (ms): see `stand` in
// key_buttons_create
const KEY_BUTTONS_AWAY_TOLD = 300
const KEY_BUTTONS_AWAY_BACK = 50
// the channel on which a window of the app that gets the focus says so to the others
const KEY_BUTTONS_AWAY_CHANNEL = 'mindpage_key_buttons_focus'
// Window event dispatched by item (and later app) jump scrolls BEFORE writing scroll position.
const KEY_BUTTONS_JUMP_EVENT = 'mindpage-jump'
const key_buttons_now = () => (typeof performance != 'undefined' ? performance.now() : Date.now())
const key_buttons_waited = (e, now = key_buttons_now()) => {
  const stamp = e?.timeStamp
  if (typeof stamp != 'number' || !(stamp > 0)) return null
  const waited = stamp > 1e12 ? Date.now() - stamp : now - stamp // an older browser stamps with the date
  return waited >= 0 ? Math.round(waited) : null
}
// fixed browser vocabularies for page-stall diagnostics: lines carry only numbers, browser words
// from these lists, and standard HTML or SVG element tags (never ids, classes, custom element names,
// attributes, text, values, or raw invoker strings). A script's function, file and place are never
// said: an item's code can label itself with any address, so they are not the app's to vouch for
const KEY_BUTTONS_TAGS = new Set(
  (
    'HTML BODY HEAD MAIN HEADER FOOTER NAV SECTION ARTICLE ASIDE DIV SPAN DIALOG DETAILS SUMMARY FIGURE FIGCAPTION ' +
    'H1 H2 H3 H4 H5 H6 P A PRE CODE BLOCKQUOTE HR BR STRONG EM B I U S SMALL MARK SUB SUP DEL INS KBD SAMP VAR TIME ABBR Q CITE ' +
    'UL OL LI DL DT DD TABLE THEAD TBODY TFOOT TR TH TD CAPTION COLGROUP COL ' +
    'FORM BUTTON INPUT TEXTAREA SELECT OPTION OPTGROUP LABEL FIELDSET LEGEND OUTPUT PROGRESS METER DATALIST ' +
    'IMG PICTURE SOURCE AUDIO VIDEO TRACK CANVAS IFRAME OBJECT EMBED MAP AREA SCRIPT LINK STYLE ' +
    'SVG G PATH CIRCLE ELLIPSE RECT LINE POLYLINE POLYGON TEXT TSPAN USE DEFS SYMBOL IMAGE FOREIGNOBJECT'
  ).split(' ')
)
const KEY_BUTTONS_TARGETS = new Map([
  ['Window', 'Window'],
  ['DOMWindow', 'Window'],
  ['Document', 'Document'],
  ['HTMLDocument', 'Document'],
  ['#document', 'Document'], // Chromium's name for a listener on the document (its node name)
  ['VisualViewport', 'VisualViewport'],
  ['MediaQueryList', 'MediaQueryList'],
  ['MessagePort', 'MessagePort'],
  ['BroadcastChannel', 'BroadcastChannel'],
  ['Worker', 'Worker'],
  ['ServiceWorkerContainer', 'ServiceWorkerContainer'],
  ['XMLHttpRequest', 'XMLHttpRequest'],
  ['WebSocket', 'WebSocket'],
  ['EventSource', 'EventSource'],
  ['FileReader', 'FileReader'],
  ['IDBRequest', 'IDBRequest'],
  ['IDBOpenDBRequest', 'IDBOpenDBRequest'],
  ['IDBTransaction', 'IDBTransaction'],
  ['AbortSignal', 'AbortSignal'],
])
const KEY_BUTTONS_EVENTS = new Set(
  (
    'auxclick click contextmenu dblclick mousedown mouseenter mouseleave mousemove mouseout mouseover mouseup ' +
    'pointerover pointerenter pointerdown pointermove pointerup pointercancel pointerout pointerleave gotpointercapture lostpointercapture ' +
    'touchstart touchend touchmove touchcancel ' +
    'keydown keypress keyup beforeinput input compositionstart compositionupdate compositionend ' +
    'drag dragstart dragend dragenter dragleave dragover drop ' +
    'change submit reset invalid focus blur focusin focusout select selectionchange copy cut paste ' +
    'scroll scrollend resize wheel ' +
    'load unload beforeunload pagehide pageshow readystatechange visibilitychange hashchange popstate storage online offline ' +
    'error abort open close message messageerror loadstart loadend progress timeout success complete upgradeneeded blocked DOMContentLoaded ' +
    'animationstart animationend animationiteration animationcancel transitionstart transitionrun transitionend transitioncancel ' +
    'play pause ended timeupdate loadeddata loadedmetadata canplay canplaythrough seeking seeked volumechange fullscreenchange toggle cancel beforetoggle'
  ).split(' ')
)
const KEY_BUTTONS_INVOKER_TYPES = new Set([
  'event-listener',
  'user-callback',
  'resolve-promise',
  'reject-promise',
  'classic-script',
  'module-script',
])
const KEY_BUTTONS_CALLBACKS = new Set([
  'TimerHandler:setTimeout',
  'TimerHandler:setInterval',
  'FrameRequestCallback',
  'IdleRequestCallback',
  'MutationCallback',
  'ResizeObserverCallback',
  'IntersectionObserverCallback',
  'PerformanceObserverCallback',
  'ReportingObserverCallback',
  'VoidFunction:queueMicrotask',
  'VoidFunction',
  'SchedulerPostTaskCallback',
  'PositionCallback',
  'PositionErrorCallback',
  'MediaQueryListListener',
  'MessagePort.onmessage',
  'Window.onmessage',
  'BroadcastChannel.onmessage',
  'Worker.onmessage',
  'ServiceWorkerContainer.onmessage',
  'WebSocket.onmessage',
  'EventSource.onmessage',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'requestIdleCallback',
  'queueMicrotask',
])
const key_buttons_safe_tag = raw => {
  const tag = typeof raw == 'string' ? raw.trim().toUpperCase() : ''
  return !tag ? '' : KEY_BUTTONS_TAGS.has(tag) ? tag : 'element'
}
const key_buttons_safe_invoker = (kind, raw) => {
  if (typeof raw != 'string' || !raw) return ''
  if (kind == 'user-callback') return KEY_BUTTONS_CALLBACKS.has(raw) ? raw : ''
  if (kind != 'event-listener') return ''
  const ev = raw.match(/\.on([A-Za-z]{1,32})$/)
  if (!ev || !KEY_BUTTONS_EVENTS.has(ev[1])) return ''
  const head = raw.slice(0, raw.length - ev[0].length)
  if (!head) return ''
  const target = KEY_BUTTONS_TARGETS.get(head)
  if (target) return `${target}.on${ev[1]}`
  const tag = head.match(/^([A-Za-z][A-Za-z0-9-]*)(?:[#.\[]|$)/)
  return tag ? `${key_buttons_safe_tag(tag[1])}.on${ev[1]}` : ''
}
// what the browser's long animation frames say of a stretch of time (`from` to `to`, on the page's clock):
// the frames that overlap it, their four longest scripts (fixed kind and safe invoker word, time, and forced
// style/layout where 50 ms or more), and the frames' summed time from style/layout start to frame end where
// 50 ms or more; '' where no frame overlaps (a browser without such frames, or a wait that was no frame's).
// A script is one call from outside (an event's handler, a timer, a promise's step): what it called inside is
// not told apart
const key_buttons_busy = (frames, from, to) => {
  const hit = (frames ?? []).filter(f => f.startTime < to && f.startTime + f.duration > from)
  if (!hit.length) return ''
  const scripts = hit.flatMap(f => [...(f.scripts ?? [])]).sort((a, b) => b.duration - a.duration).slice(0, 4)
  const said = scripts.map(s => {
    const kind = KEY_BUTTONS_INVOKER_TYPES.has(s.invokerType) ? s.invokerType : 'script'
    const inv = key_buttons_safe_invoker(kind, s.invoker)
    const forced = s.forcedStyleAndLayoutDuration >= 50 ? `, ${Math.round(s.forcedStyleAndLayoutDuration)} ms of it forced style/layout` : ''
    return `${Math.round(s.duration)} ms ${inv ? `${kind} ${inv}` : kind}${forced}`
  })
  const render = hit.reduce((sum, f) => sum + (f.styleAndLayoutStart ? Math.max(0, f.startTime + f.duration - f.styleAndLayoutStart) : 0), 0)
  return (
    `; the browser names ${hit.length} long frame${hit.length > 1 ? 's' : ''}: ${said.join('; ') || 'no script'}` +
    (render >= 50 ? `; ${Math.round(render)} ms from style/layout start to frame end` : '')
  )
}
// what the browser's slow input events (Event Timing: Safari from 26.2, Firefox) say of a stretch of
// time (`from` to `to`, on the page's clock) where long animation frames are not supported: the events
// that overlap it, their three longest (ranked by wait + handling time, then whole duration, then
// interactionId so a slow handler is not crowded out by 0 ms hover/pointer events sharing the same
// delayed paint; whole time, fixed event name, standard HTML/SVG target tag alone or `element`, wait
// before handling, and handling time); '' where no event overlaps. Never prints ids, classes,
// custom element names, attributes, text, or values
const key_buttons_busy_events = (events, from, to) => {
  const hit = (events ?? []).filter(e => e.startTime < to && e.startTime + e.duration > from)
  if (!hit.length) return ''
  const rank = e => (typeof e.processingEnd == 'number' && typeof e.startTime == 'number' ? Math.max(0, e.processingEnd - e.startTime) : e.duration ?? 0)
  const top = [...hit].sort((a, b) => rank(b) - rank(a) || b.duration - a.duration || (b.interactionId > 0 ? 1 : 0) - (a.interactionId > 0 ? 1 : 0)).slice(0, 3)
  const said = top.map(e => {
    const ev = typeof e.name == 'string' && KEY_BUTTONS_EVENTS.has(e.name) ? e.name : 'event'
    const place = key_buttons_safe_tag(e.target?.tagName)
    const waited = typeof e.processingStart == 'number' && typeof e.startTime == 'number' ? Math.max(0, Math.round(e.processingStart - e.startTime)) : null
    const handled = typeof e.processingEnd == 'number' && typeof e.processingStart == 'number' ? Math.max(0, Math.round(e.processingEnd - e.processingStart)) : null
    const times = [waited == null ? '' : `waited ${waited} ms`, handled == null ? '' : `handled for ${handled} ms`].filter(Boolean)
    return `${Math.round(e.duration)} ms ${ev}${place ? ` on ${place}` : ''}${times.length ? ` (${times.join(', ')})` : ''}`
  })
  return `; the browser names ${hit.length} slow event${hit.length > 1 ? 's' : ''}: ${said.join('; ')}`
}
// the line for a press that waited, or whose work took long; null where neither did. `down` is the wait
// since the finger came down (where a touch was seen), `waited` since the tap's click, `work` the time
// the press's own work took
const key_buttons_slow_line = (name, { down = null, waited = null, work = null }, slow = KEY_BUTTONS_SLOW) =>
  Math.max(down ?? 0, waited ?? 0) < slow.waited && (work ?? 0) < slow.work
    ? null
    : `key buttons: the tap on "${name}" reached the page ${waited ?? '?'} ms after the finger left` +
      (down == null ? '' : ` (${down} ms after it came down)`) +
      (work == null ? '' : `; its work took ${Math.round(work)} ms`)
// a press's work timed and its line written where it was slow; `done` may be a promise for the work's end
const key_buttons_timed = (name, e, down_at, work) => {
  const began = key_buttons_now()
  const marks = { waited: key_buttons_waited(e, began), down: down_at == null ? null : Math.round(began - down_at) }
  const report = () => {
    const line = key_buttons_slow_line(name, { ...marks, work: key_buttons_now() - began })
    if (line) console.warn(line)
  }
  let done
  try {
    done = work()
  } finally {
    if (typeof done?.then == 'function') done.then(report, report)
    else report()
  }
  return done
}
// the moment a finger came down on a button, on this page's clock, kept on the button for its click
const key_buttons_down = (button, e) => void (button._down_at = key_buttons_now() - (key_buttons_waited(e) ?? 0))
// that moment, taken once (a later click without a touch has none)
const key_buttons_down_taken = button => {
  const at = button._down_at ?? null
  button._down_at = null
  return at
}
// why a tap was not taken, for the console
const key_buttons_dropped = (name, why) => console.warn(`key buttons: a tap on "${name}" was not taken: ${why}`)

// insert text into a focused text field with one guarded `execCommand('insertText')` call (as
// Editor.svelte's paste handler does): replaces a selection, advances the caret, fires `input`,
// and joins native undo in supporting browsers (`beforeinput` delivery is browser-dependent).
// When unavailable, throwing, or returning false, nothing is written so value, selection and
// native undo stay intact while key releases still run.
function key_buttons_insert(target, text, doc) {
  if (!text || !target || doc.activeElement !== target || target.disabled || target.readOnly) return false
  if (typeof target.value != 'string' || typeof doc.execCommand != 'function') return false
  try {
    return doc.execCommand('insertText', false, text) === true
  } catch (e) {
    return false
  }
}

// one press: the key's events, on the element that has the focus when the press begins (a
// handler of the app may move the focus, and a real key's release would follow it there; the
// app's editors act on the keydown and on the modifiers' release alone, so this press stays
// where it began). For a character key (`spec.insert`), inserts its text right after an
// unprevented keydown before dispatching keyup. Returns the events sent, for the tests
function key_buttons_press(spec, doc, make = (type, init) => new KeyboardEvent(type, init), to) {
  const target = to ?? key_buttons_target(doc)
  const sent = key_buttons_events(spec)
  let inserted = null
  const insert_at = spec.insert ? sent.length / 2 - 1 : -1
  for (let i = 0; i < sent.length; i++) {
    const { type, init } = sent[i]
    const ev = make(type, init)
    const res = target.dispatchEvent(ev)
    if (i == insert_at && res !== false && !ev?.defaultPrevented) inserted = key_buttons_insert(target, spec.insert, doc)
  }
  sent.inserted = inserted
  return sent
}

// clear the header MindBox and scroll to the top via the app's one-step reset (`_mindbox_reset`)
// so the reset creates one history entry. Fall back to the legacy clear+Top pair ONLY when
// `_mindbox_reset` is absent (an older app): clear via `_mindbox_clear` or the header's
// `.button.clear` mousedown (scoped to `.header` so any open item edit stays untouched), then
// send Ctrl+Alt+Up. A throw from `_mindbox_reset` surfaces without retry so a failure mid-reset
// cannot push a second history entry
function key_buttons_reset(
  doc,
  make_mouse = (type, init) => new MouseEvent(type, init),
  make_key = (type, init) => new KeyboardEvent(type, init),
  win = typeof window != 'undefined' ? window : null
) {
  if (typeof win?._mindbox_reset == 'function') {
    win._mindbox_reset()
    return
  }
  let cleared = false
  if (typeof win?._mindbox_clear == 'function') {
    try {
      cleared = win._mindbox_clear() === true
    } catch (e) {}
  } else {
    const clear = doc.querySelector?.(KEY_BUTTONS_RESET.clear)
    if (clear) {
      clear.dispatchEvent(make_mouse('mousedown', { bubbles: true, cancelable: true, composed: true, button: 0, buttons: 1 }))
      cleared = true
    }
  }
  const top = KEY_BUTTONS.find(b => b.name == 'top')
  const sent = key_buttons_press(top, doc, make_key)
  return { cleared, sent }
}

// draw or keep the page's one row of buttons (the pattern of the #vault item's sparkle,
// vault_sparkle_reconcile in vault.md). Its controller lives on window, since the item's code
// is evaluated afresh at every hook and nothing else outlives one: it OWNS the two rows, the
// reload button, their style, its listeners and its task, and its dispose() releases all of them and nothing of a newer
// controller's. A controller drawn by other code (an update of this item, in this tab or
// another) or for another item is disposed BEFORE the new one draws. Only the page's one
// #key_buttons draws: any other item that carries this code draws nothing, and releases a
// controller of its own
function key_buttons_reconcile() {
  if (typeof document == 'undefined') return // no page
  let held = window._key_buttons
  if (!key_buttons_is_current()) {
    if (held?.item === _this.id) held.dispose()
    return
  }
  if (held && (held.code !== key_buttons_code || held.item !== _this.id)) {
    held.dispose()
    held = null
  }
  const controller = held ?? key_buttons_create()
  controller.show()
  controller.refresh()
}

function key_buttons_create() {
  const self = { code: key_buttons_code, item: _this.id, disposed: false }
  const style = (self.style = document.createElement('style'))
  style.dataset.keyButtons = 'style'
  style.textContent = key_buttons_css(KEY_BUTTONS_LOOK)
  document.head.appendChild(style)
  // dark frosted-glass background behind the buttons: one non-backdrop-root container whose
  // siblings (.key-buttons-bg-pane for the desktop's frosted piece or the phone's strip,
  // .key-buttons-bg-frame for the desktop piece's outer shadow + free-edge border SVGs, and
  // .key-buttons-bg-right, unused and always hidden) blur the page directly with no filter or
  // mask on any ancestor, taking no pointer events
  const backdrop = (self.backdrop = document.createElement('div'))
  backdrop.className = 'key-buttons-bg'
  backdrop.dataset.keyButtons = 'backdrop'
  backdrop.setAttribute('aria-hidden', 'true')
  backdrop.hidden = true
  const backdrop_pane = document.createElement('div')
  backdrop_pane.className = 'key-buttons-bg-pane'
  const backdrop_frame = document.createElement('div')
  backdrop_frame.className = 'key-buttons-bg-frame'
  backdrop_frame.innerHTML = key_buttons_backdrop_frame(KEY_BUTTONS_LOOK)
  const backdrop_right = document.createElement('div')
  backdrop_right.className = 'key-buttons-bg-right'
  // the glass under a guest group that stands on a second floor (self.show sizes and shows it)
  const backdrop_floor = document.createElement('div')
  backdrop_floor.className = 'key-buttons-bg-floor'
  backdrop.appendChild(backdrop_pane)
  backdrop.appendChild(backdrop_frame)
  backdrop.appendChild(backdrop_right)
  backdrop.appendChild(backdrop_floor)
  document.body.appendChild(backdrop)
  // active press state for frosted-glass rejection (decided once where each press starts; declared
  // here so the button click handlers below can check that a click belongs to a press started in
  // that button's rectangle and targeted at it)
  let glass_press = null
  // Keyboard-row release activation:
  // 1. Keep state only for live contacts started inside a visible key (bounds, editor, timeStamp/now),
  //    via Pointer Events where supported/observed, else legacy Touch by id, else guarded mouse.
  // 2. Discard a stale id before filtering its next down; drop on secondary button, motion off start
  //    bounds, cancel, contextmenu, editor focusout, window blur, hide, overlay, or dispose.
  // 3. On release, flush pending Page scroll, retire the id on every terminal up, and send once if
  //    primary, visible, <500 ms (by monotonic event.timeStamp else clock), still inside initial
  //    bounds and freshly hit-tested (including occlusion), same focused editor, and not composing.
  // 4. Cancel every cancelable touchend on the row (`passive: false`) so touch taps make no click;
  //    absorb physical row clicks quietly; keep click for code, keyboard, and assistive (id -1).
  const key_live = new Map()
  const key_specs = new Map()
  let key_seen_pointer = false
  let key_last_touch_at = -Infinity
  let key_watching = false
  // Placement: right after `let key_watching = false` in key_buttons_create()
  const kb_rec = (() => {
    const MAX_LINES = 10
    const FLUSH_MS = 5000
    const c = new Int32Array(11)
    const t0 = key_buttons_now()
    let lines = 0
    let timer = null
    const flush = () => {
      if (timer != null && typeof clearTimeout == 'function') clearTimeout(timer)
      timer = null
      if (lines >= MAX_LINES || !c.some(v => v > 0)) return
      lines++
      console.warn?.(`kb-press ${Math.round((key_buttons_now() - t0) / 1000)} ${c.join(' ')}`)
      c.fill(0)
    }
    const bump = (idx, val = 1) => {
      if (lines >= MAX_LINES || val <= 0) return
      c[idx] = idx == 10 ? Math.max(c[10], Math.round(val)) : c[idx] + val
      if (!timer && typeof setTimeout == 'function') {
        timer = setTimeout(flush, FLUSH_MS)
        timer?.unref?.()
      }
    }
    return {
      sent(ins_ok, ms) {
        bump(0)
        if (ins_ok === false) bump(1)
        if (ms != null && ms >= 0) bump(10, ms)
      },
      rej(slot, count = 1) {
        bump(slot, count)
      },
      te() {
        bump(9)
      },
      stop() {
        flush()
      },
    }
  })()
  const key_has_pointer = () => typeof window.PointerEvent == 'function' || key_seen_pointer
  const key_pid = e => (typeof e.pointerId == 'number' && e.pointerId >= 0 ? e.pointerId : 0)
  const key_ts = e => (typeof e?.timeStamp == 'number' && Number.isFinite(e.timeStamp) && e.timeStamp > 0 ? e.timeStamp : null)
  const key_in_rect = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  const key_held_ms = (c, e, now) => {
    const up_ts = key_ts(e)
    if (c.ts != null && up_ts != null && up_ts >= c.ts && (c.ts > 1e11) == (up_ts > 1e11)) return up_ts - c.ts
    return now - c.at
  }
  const key_target_button = target => {
    if (keys.hidden) return null
    for (const b of keys.children) if (!b.hidden && (target === b || b.contains?.(target))) return b
    return null
  }
  const key_hit_at = (button, x, y) => {
    if (typeof document.elementFromPoint == 'function') {
      const top = document.elementFromPoint(x, y)
      return !!top && (top === button || button.contains?.(top))
    }
    return inside(button, x, y)
  }
  const key_watch = on => {
    if (on == key_watching) return
    key_watching = on
    const op = on ? 'addEventListener' : 'removeEventListener'
    for (const type of ['pointermove', 'touchmove', 'mousemove', 'mouseup']) {
      document[op](type, key_track, { capture: true, passive: true })
    }
  }
  const key_clear = (reason = null) => {
    if (reason != null && key_live.size) kb_rec.rej(reason, key_live.size)
    key_live.clear()
    key_watch(false)
  }
  const key_drop_id = (live_key, reason = null) => {
    if (!key_live.delete(live_key)) return
    if (reason != null) kb_rec.rej(reason)
    if (!key_live.size) key_watch(false)
  }
  const key_drop_button = button => {
    let dropped = 0
    for (const [k, c] of key_live) if (c.button === button) { key_live.delete(k); dropped++ }
    if (dropped) kb_rec.rej(7, dropped)
    if (!key_live.size) key_watch(false)
  }
  const key_drop_editor = editor => {
    if (!editor) return
    let dropped = 0
    for (const [k, c] of key_live) if (c.editor === editor) { key_live.delete(k); dropped++ }
    if (dropped) kb_rec.rej(5, dropped)
    if (!key_live.size) key_watch(false)
  }
  const key_begin = (live_key, target, x, y, now, ts) => {
    const button = key_target_button(target)
    if (!button) return
    if (page_mode && page_scroll_timer != null) page_scroll_flush()
    if (self.disposed || keys.hidden || button.hidden || self.away || window._modal_visible?.()) return
    if (page_mode && (lift_overlay() || aside.hidden)) return
    const r = button.getBoundingClientRect?.()
    if (!r || r.width <= 0 || r.height <= 0 || !key_in_rect(r, x, y) || !key_hit_at(button, x, y)) return
    const editor = key_buttons_editor(document.activeElement) ? document.activeElement : null
    if (!editor) return
    key_live.set(live_key, {
      button,
      spec: key_specs.get(button),
      rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
      editor,
      at: now,
      ts,
    })
    key_watch(true)
  }
  const key_down = (e, source, touch) => {
    const now = key_buttons_now()
    const ts = key_ts(e)
    if (source == 'pointer') key_seen_pointer = true
    if (touch) key_last_touch_at = now
    if (source == 'pointer') {
      const k = 'p:' + key_pid(e)
      key_drop_id(k)
      if (typeof e.button == 'number' && e.button !== 0) return
      const pt = glass_point(e)
      if (pt) key_begin(k, e.target, pt[0], pt[1], now, ts)
      return
    }
    if (source == 'touch') {
      if (key_has_pointer()) return
      for (const t of e.changedTouches ?? []) {
        if (typeof t?.identifier != 'number') continue
        const k = 't:' + t.identifier
        key_drop_id(k)
        if (typeof t.clientX == 'number' && typeof t.clientY == 'number') {
          key_begin(k, t.target ?? e.target, t.clientX, t.clientY, now, ts)
        }
      }
      return
    }
    key_drop_id('m')
    if (key_has_pointer() || now - key_last_touch_at <= KEY_BUTTONS_TOUCH_MOUSE_MS) return
    if (typeof e.button == 'number' && e.button !== 0) return
    const pt = glass_point(e)
    if (pt) key_begin('m', e.target, pt[0], pt[1], now, ts)
  }
  const key_box_mode = active => active?.id == 'textarea-mindbox' && typeof window._mindbox_clear == 'function'
  const key_can_act = button =>
    !self.disposed &&
    !keys.hidden &&
    !button.hidden &&
    !self.away &&
    !window._modal_visible?.() &&
    !(page_mode && (lift_overlay() || aside.hidden))
  const key_fire = (button, spec, e, started_at, held, start_editor) => {
    if (!key_can_act(button)) {
      if (start_editor) kb_rec.rej(7)
      return
    }
    const active = document.activeElement
    if (!key_buttons_editor(active)) {
      if (start_editor) kb_rec.rej(5)
      return
    }
    if (start_editor && start_editor !== active) {
      kb_rec.rej(5)
      return key_buttons_dropped(spec.name, 'the focused editor changed during the tap')
    }
    const box_pair = key_box_mode(active)
    const is_box_action = spec.action == 'clear' || (spec.name == 'done' && box_pair)
    if (spec.action == 'clear' && !box_pair) {
      if (start_editor) kb_rec.rej(5)
      return key_buttons_dropped(spec.name, 'clear acts only in the top box')
    }
    if ((spec.insert || is_box_action) && composing.has(active)) {
      if (start_editor) kb_rec.rej(6)
      return key_buttons_dropped(spec.name, 'composition is in progress')
    }
    if (is_box_action) key_clear()
    key_buttons_timed(spec.name, e, started_at, () => {
      if (spec.action == 'clear') {
        try {
          window._mindbox_clear()
        } catch (err) {}
        kb_rec.sent(null, held)
        return
      }
      const res = key_buttons_press(spec, document)
      kb_rec.sent(res.inserted === false ? false : null, held)
    })
  }
  const key_release = (live_key, x, y, e) => {
    if (!key_live.has(live_key)) return
    if (page_mode && page_scroll_timer != null) page_scroll_flush()
    const c = key_live.get(live_key)
    if (!c) return
    key_drop_id(live_key)
    if (!key_can_act(c.button)) return kb_rec.rej(7)
    const held = key_held_ms(c, e, key_buttons_now())
    if (held >= KEY_BUTTONS_HOLD_MS) return kb_rec.rej(3)
    if (typeof x != 'number' || typeof y != 'number' || !key_in_rect(c.rect, x, y) || !key_hit_at(c.button, x, y)) return kb_rec.rej(8)
    key_fire(c.button, c.spec, e, c.at, held, c.editor)
  }
  const key_up = e => {
    if (e.type == 'pointerup') {
      const k = 'p:' + key_pid(e)
      if (typeof e.button == 'number' && e.button !== 0) return key_drop_id(k)
      key_release(k, e.clientX, e.clientY, e)
      return
    }
    if (key_has_pointer()) return
    for (const t of e.changedTouches ?? []) {
      if (typeof t?.identifier == 'number') key_release('t:' + t.identifier, t.clientX, t.clientY, e)
    }
  }
  const key_move_check = (live_key, x, y) => {
    const c = key_live.get(live_key)
    if (!c) return
    if (typeof x != 'number' || typeof y != 'number' || !key_in_rect(c.rect, x, y)) key_drop_id(live_key, 2)
  }
  const key_track = e => {
    if (self.disposed || made_by_code(e) || !key_live.size) return
    if (e.type == 'pointermove') {
      if (key_has_pointer()) key_move_check('p:' + key_pid(e), e.clientX, e.clientY)
    } else if (e.type == 'touchmove') {
      if (key_has_pointer()) return
      for (const t of e.changedTouches ?? []) {
        if (typeof t?.identifier == 'number') key_move_check('t:' + t.identifier, t.clientX, t.clientY)
      }
    } else if (e.type == 'mousemove') {
      if (!key_has_pointer()) key_move_check('m', e.clientX, e.clientY)
    } else if (e.type == 'mouseup') {
      if (key_has_pointer()) return
      if (typeof e.button == 'number' && e.button !== 0) return key_drop_id('m')
      key_release('m', e.clientX, e.clientY, e)
    }
  }
  const key_cancel = e => {
    if (e.type == 'pointercancel') return key_drop_id('p:' + key_pid(e), 4)
    const ids = [...(e.changedTouches ?? [])].map(t => t?.identifier).filter(n => typeof n == 'number')
    if (ids.length) {
      for (const id of ids) key_drop_id('t:' + id, 4)
    } else {
      key_clear(4)
    }
  }
  const composing = new Set()
  // an event made by code (`isTrusted` false) is never the user's press: the app's own keyboard
  // shortcuts toggle and navigate through clicks and mousedowns that it dispatches, so such an
  // event passes and neither reads nor changes the record of the physical press
  const made_by_code = e => e.isTrusted === false
  const physical_click = e => !!glass_press && !made_by_code(e) && !(e.detail === 0 && !e.pointerType)
  // keyboard-row clicks act only for code, keyboard (detail 0 with no pointerType), or standard
  // non-pointer assistive clicks (empty pointerType and pointerId -1); physical clicks are absorbed
  const non_pointer_key_click = e =>
    made_by_code(e) || (!e.pointerType && (e.pointerId === -1 || !(typeof e.detail == 'number' && e.detail > 0)))
  const own_click_ok = (button, e) =>
    !physical_click(e) || (!(page_mode && lift_overlay()) && !glass_press.rejected && glass_press.button === button)
  const taken = e => {
    e.preventDefault()
    e.stopPropagation()
  }
  // a row of buttons, hidden until the first look: `kind` names it in the page (`bar`, the
  // main row; `keyboard`, the row above the keyboard)
  const row = (kind, specs, label) => {
    const bar = document.createElement('div')
    bar.className = kind == 'bar' ? 'key-buttons' : 'key-buttons ' + kind
    bar.dataset.keyButtons = kind
    bar.setAttribute('role', 'toolbar')
    bar.setAttribute('aria-label', label)
    bar.hidden = true
    if (kind == 'keyboard') {
      // the bar itself takes any press that does not land on a button, keeping focus in the
      // active editor and stopping the press from reaching the page behind the bar; the passive
      // touchstart listener only stops propagation, and one capturing non-passive touchend
      // listener cancels every cancelable touchend originating on the row so touch releases
      // generate no compatibility mouse/click events on newly shown or exposed page content
      bar.addEventListener('mousedown', taken)
      bar.addEventListener('touchstart', e => e.stopPropagation(), { passive: true })
      bar.addEventListener(
        'touchend',
        e => {
          if (e.cancelable) {
            e.preventDefault()
            kb_rec.te()
          }
        },
        { capture: true, passive: false }
      )
      bar.addEventListener('click', taken)
      bar.addEventListener('contextmenu', taken)
    }
    for (const spec of specs) {
      const button = document.createElement('button')
      button.type = 'button'
      button.tabIndex = -1 // a finger's buttons: the Tab key skips them
      button.dataset.key = spec.name
      if (kind == 'keyboard') key_specs.set(button, spec)
      if (spec.lead) button.dataset.lead = '1'
      button.title = spec.title
      button.setAttribute('aria-label', spec.title)
      if (spec.icon) {
        button.innerHTML = key_buttons_svg(spec.icon)
      } else {
        const glyph = document.createElement('span')
        glyph.className = 'key-buttons-char'
        glyph.setAttribute('aria-hidden', 'true')
        glyph.textContent = spec.label ?? spec.insert ?? ''
        button.appendChild(glyph)
      }
      // main-bar buttons act on click; keyboard-row buttons act on live contact release and keep
      // click only for code, keyboard and non-pointer assistive activation (physical clicks are
      // absorbed quietly without inheriting any earlier touch timestamp)
      button.addEventListener('click', e => {
        taken(e)
        if (self.disposed || bar.hidden || button.hidden) return
        if (kind == 'bar') {
          if (!own_click_ok(button, e)) return key_buttons_dropped(spec.name, 'it did not start on this button')
          return key_buttons_timed(spec.name, e, key_buttons_down_taken(button), () => void key_buttons_press(spec, document))
        }
        if (!non_pointer_key_click(e)) return
        if (page_mode && page_scroll_timer != null) page_scroll_flush()
        key_fire(button, spec, e, null, null, null)
      })
      // a press on a button is not the app's and takes no focus (the sparkle's rule, and the
      // way the app's own create button keeps the box's focus on a phone): the key goes to
      // whatever had the focus before the finger came down, and an editor that had it keeps
      // it, with its keyboard. Main-bar buttons stamp _down_at for click timing; keyboard-row
      // buttons only stop touchstart propagation (release timing comes from key_live)
      button.addEventListener('mousedown', taken)
      if (kind == 'bar') {
        button.addEventListener('touchstart', e => (e.stopPropagation(), key_buttons_down(button, e)), { passive: true })
      } else {
        button.addEventListener('touchstart', e => e.stopPropagation(), { passive: true })
      }
      button.addEventListener('contextmenu', taken)
      bar.appendChild(button)
    }
    return document.body.appendChild(bar)
  }
  const bar = (self.bar = row('bar', KEY_BUTTONS, 'Keys'))
  const keys = (self.keys = row(
    'keyboard',
    KEY_BUTTONS_PARTS.keyboard_row
      ? typeof window._mindbox_clear == 'function'
        ? KEY_BUTTONS_KEYBOARD_MINDBOX_ROW
        : KEY_BUTTONS_KEYBOARD_ROW
      : [],
    'Keys above the keyboard'
  ))
  let done_create = false
  // the reload button: a press reloads the page, through self.reload. It can take the focus, as
  // the sparkle can, so Enter and Space are its own while it has it (the app's window handlers
  // take them otherwise, and its keyup handler cancels a button's own activation): the press
  // itself acts, a held key and a key with a modifier do not, and a dialog of the app gets its keys.
  // Nothing is lost without a word: the question comes BEFORE the reload, and from the page, since
  // the browser's own (the app's beforeunload) is not asked on a reload by every browser (iOS
  // Safari is documented to leave it out). The app's own reload (window._reload) decides by its
  // own test of every item, an edit that is not saved and a save that is not finished alike:
  // it asks in its dialog when there is one, reloads at once when there is none, and is not
  // asked about again by the browser. An app that has none yet (the released one, until its side
  // lands: the item can be updated before the app is): this item asks before EVERY reload, in
  // the app's dialog. It cannot know there what would be lost, and does not guess: a draft its
  // owner has just kept (the item's close button, then Cancel in the app's question) sits in
  // the item's text and in its editor alike, with nothing being saved, and a save that failed
  // leaves nothing an item's handles show. The browser may then ask once more. Resolves to
  // whether the page is being reloaded
  self.reload = async () => {
    if (typeof window._reload == 'function') return window._reload()
    if (self.asking) return false
    self.asking = true
    let sure = false
    try {
      sure = (await window._modal(KEY_BUTTONS_RELOAD_QUESTION, { confirm: 'Reload', cancel: 'Cancel' })) === true
    } finally {
      self.asking = false
    }
    if (!sure || self.disposed) return false
    window.location.reload()
    return true
  }
  const reloader = (self.reloader = document.createElement('button'))
  reloader.type = 'button'
  reloader.className = 'key-buttons-reload'
  reloader.dataset.keyButtons = 'reload'
  reloader.title = KEY_BUTTONS_RELOAD.title
  reloader.setAttribute('aria-label', KEY_BUTTONS_RELOAD.title)
  reloader.innerHTML = key_buttons_svg(KEY_BUTTONS_RELOAD.icon)
  reloader.hidden = true
  const own_key = e => (e.key == 'Enter' || e.key == ' ') && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !window._modal_visible?.()
  reloader.addEventListener('click', e => {
    taken(e)
    if (!self.disposed && !reloader.hidden && own_click_ok(reloader, e)) self.reload()
  })
  reloader.addEventListener('keydown', e => {
    if (!own_key(e)) return
    taken(e)
    if (!e.repeat && !self.disposed && !reloader.hidden) self.reload()
  })
  reloader.addEventListener('keyup', e => {
    if (own_key(e)) taken(e)
  })
  reloader.addEventListener('mousedown', taken)
  reloader.addEventListener('touchstart', e => e.stopPropagation(), { passive: true })
  reloader.addEventListener('contextmenu', taken)
  if (KEY_BUTTONS_PARTS.reload_button) document.body.appendChild(reloader)
  // the phone's clear-and-top button: on the second row's far left on a touch device (never on
  // a device with a keyboard, which has Escape). Calls the app's one-step `_mindbox_reset()` when
  // present, falling back to Clear then Ctrl+Alt+Up only when absent, taking no focus.
  // When the second row is too wide, it gives up its spacer first, then optional guests, and
  // steps aside last so no required guest is ever hidden or pushed out of the window
  const resetter = (self.resetter = document.createElement('button'))
  resetter.type = 'button'
  resetter.tabIndex = -1
  resetter.className = 'key-buttons-reset'
  resetter.dataset.keyButtons = 'reset'
  resetter.dataset.key = KEY_BUTTONS_RESET.name
  resetter.title = KEY_BUTTONS_RESET.title
  resetter.setAttribute('aria-label', KEY_BUTTONS_RESET.title)
  resetter.innerHTML = key_buttons_svg(KEY_BUTTONS_RESET.icon)
  resetter.hidden = true
  resetter.addEventListener('click', e => {
    taken(e)
    if (self.disposed || resetter.hidden || window._modal_visible?.()) return
    if (!own_click_ok(resetter, e)) return key_buttons_dropped(KEY_BUTTONS_RESET.name, 'it did not start on this button')
    key_buttons_timed(KEY_BUTTONS_RESET.name, e, key_buttons_down_taken(resetter), () => void key_buttons_reset(document))
  })
  resetter.addEventListener('mousedown', taken)
  resetter.addEventListener('touchstart', e => (e.stopPropagation(), key_buttons_down(resetter, e)), { passive: true })
  resetter.addEventListener('contextmenu', taken)
  document.body.appendChild(resetter)
  // the strip of a device with a keyboard, in a row at the lower right that ends beside the sparkle:
  // the main row's buttons in the sparkle's circle look, the arrows dimmed when they would not move
  // and still clickable. The scroll buttons (top, back) dispatch through key_buttons_target(document)
  // even while an item is open for editing, matching Ctrl+Alt+Up/Down from every editor without
  // disturbing focus, caret or text. The arrows and create dispatch on document.body so they reach
  // the window's handler even while the MindBox holds focus (Editor.svelte stops propagation on arrows
  // inside a focused textarea), and send nothing while any item is open for editing
  const nav_group = (kind, className, specs, label) => {
    const group = document.createElement('div')
    group.className = className
    group.dataset.keyButtons = kind
    group.setAttribute('role', 'toolbar')
    group.setAttribute('aria-label', label)
    group.hidden = true
    for (const spec of specs) {
      const button = document.createElement('button')
      button.type = 'button'
      button.tabIndex = -1
      button.dataset.key = spec.name
      if (spec.lead) button.dataset.lead = '1'
      button.title = spec.title
      button.setAttribute('aria-label', spec.title)
      button.innerHTML = key_buttons_svg(spec.icon)
      const scroll = KEY_BUTTONS_SCROLL_NAMES.has(spec.name)
      button.addEventListener('click', e => {
        taken(e)
        if (!self.disposed && !group.hidden && own_click_ok(button, e) && (scroll || !key_buttons_any_editing(window)))
          key_buttons_press(spec, document, undefined, scroll ? key_buttons_target(document) : document.body)
      })
      button.addEventListener('mousedown', taken)
      button.addEventListener('touchstart', e => e.stopPropagation(), { passive: true })
      button.addEventListener('contextmenu', taken)
      group.appendChild(button)
    }
    return document.body.appendChild(group)
  }
  const nav_strip = (self.nav_strip = nav_group('nav-strip', 'key-buttons-nav', KEY_BUTTONS_STRIP_SPECS, 'Navigation keys'))
  // a guest group: buttons that another item hands to the strip, one more group at its left end
  // (self.guest fills it, self.show decides whether the window has room for the wider piece, or
  // the group stands on a second floor)
  const guests = (self.guests = nav_group('guests', 'key-buttons-guests', [], 'Actions for the named item'))
  // single pill button handed over through window._key_buttons_pill (self.pill builds its
  // children from data; self.show places it in the full-width strip and tells its caller when
  // drawn state, toolbar height or glass changes)
  const pill = (self.pill_el = document.createElement('button'))
  pill.type = 'button'
  pill.tabIndex = -1
  pill.className = 'key-buttons-pill'
  pill.dataset.keyButtons = 'pill'
  pill.hidden = true
  const pill_label = document.createElement('span')
  pill_label.className = 'key-buttons-pill-label'
  pill_label.hidden = true
  let pill_svg_key = ''
  pill.addEventListener('click', e => {
    taken(e)
    if (self.disposed || pill.hidden) return
    if (!own_click_ok(pill, e)) return key_buttons_dropped(pill.dataset.pill || 'pill', 'it did not start on this button')
    const press = window._key_buttons_pill?.press
    if (typeof press != 'function') return
    try {
      key_buttons_timed(pill.dataset.pill || 'pill', e, key_buttons_down_taken(pill), () => press())
    } catch (error) {
      console.error(`key buttons: the pill's press failed: ${error}`)
    }
  })
  pill.addEventListener('mousedown', taken)
  pill.addEventListener('touchstart', e => (e.stopPropagation(), key_buttons_down(pill, e)), { passive: true })
  pill.addEventListener('contextmenu', taken)
  document.body.appendChild(pill)
  const viewport = window.visualViewport
  Object.assign(self, { tallest: {}, shown: undefined, changes: [], cleared: false, nav: { ...KEY_BUTTONS_NONE }, query: undefined, keyboard_up: false, nav_pending: false, editing: false, bg_mode: null, touch_inline: false, guest_count: 0, guest_split: false, guest_floor: 0, guest_strip: 0, reset_shown: false, reset_spaced: false, bg_floor_w: 0, bg_floor_span: 0, bg_floor_row: 0, bg_pill_sheet: false, pill_box: null, pill_drawn: false, pill_height: 0, pill_on: false, pill_sheet: false, pill_spec: null, pill_notified: null })
  // a task of the item a moment from now (a later one of the same name replaces it); nothing
  // once the item is gone (its own task's cancel disposes this controller)
  const later = (name, run, ms) => {
    try {
      _this.dispatch_task(name, () => void (self.disposed || run()), ms)
    } catch (e) {}
  }

  // THE KEYBOARD AFTER A TURN (PREVIEW LOOK 16, comparison): works in any window, both scroll
  // modes. Measures by default (`kb-turn seen w= ref= h=`, zero blurs, row not hidden); closing
  // runs only after explicit opt-in via `/_keys turn on` (page-lifetime in-memory switch, never
  // stored; `/_keys turn off` disables it again). When opted in, from the moment a width excursion
  // returns to the prior width until the rest verdict (`KEY_BUTTONS_TURN_TRIAL.rest`), the
  // keyboard row stays hidden so it is never shown in the wrong place first. At the verdict: if
  // the view still rests clearly short, close the keyboard ONCE (`field.blur()`, no refocus, no
  // second step) and log `kb-turn close w= ref= h=`; if healthy, show the row. Once per stay of an
  // editor in the focus; input, composition, press, held pointer, another field, zoom,
  // non-returning width, or a hidden page cancels and resets stages 2/3 cleanly.
  const turn_pointers = new Set()
  const turn = { id: 0, field: null, stage: 0, w: null, h: null, back_at: null, armed: null, armed_h: null, done: false, busy: false, touching: false, lines: 0 }
  const turn_width = () => (Number.isFinite(window.innerWidth) && window.innerWidth > 0 ? window.innerWidth : null)
  const turn_scale_ok = () =>
    !!viewport &&
    Number.isFinite(viewport.height) &&
    viewport.height > 0 &&
    Math.abs((viewport.scale ?? 1) - 1) < 0.01
  const turn_same_w = w => w != null && turn.w != null && Math.abs(w - turn.w) <= KEY_BUTTONS_TURN_TRIAL.width_near
  const turn_short = () =>
    turn.h != null &&
    turn_scale_ok() &&
    turn.h - viewport.height >= Math.max(KEY_BUTTONS_TURN_TRIAL.drop_px, turn.h * KEY_BUTTONS_TURN_TRIAL.drop_frac)
  const turn_pressing = () =>
    turn.touching ||
    page_touching ||
    turn_pointers.size > 0 ||
    (!!glass_press && !glass_press.up && glass_press.source != 'mouse') ||
    key_live.size > 0
  const turn_hiding = () =>
    !turn.done && key_buttons_turn_on() && !turn_pressing() && ((turn.stage == 2 && turn.back_at != null) || turn.stage == 3)
  const turn_ok = (field, id) =>
    !self.disposed &&
    turn.id === id &&
    document.activeElement === field &&
    self.shown == 'keyboard' &&
    !composing.has(field) &&
    !turn_pressing() &&
    document.visibilityState != 'hidden' &&
    turn_same_w(turn_width()) &&
    turn_short()
  const turn_line = text => {
    if (turn.lines++ < 8) console.warn?.('kb-turn ' + text)
  }
  const turn_stop = e => {
    // check the DOM row's hidden state directly: turn_pointers or window._key_buttons_turn
    // may already have flipped turn_hiding() false before turn_stop runs, stranding keys hidden
    const was_hiding = self.shown == 'keyboard' && keys.hidden
    const [s0, w0, h0, back0, had_armed] = [turn.stage, turn.w, turn.h, turn.back_at, turn.armed != null] // preview only
    if (e?.type == 'touchstart' || e?.type == 'touchend' || e?.type == 'touchcancel') {
      turn.touching = e.touches ? e.touches.length > 0 : e.type == 'touchstart'
    }
    turn.armed = null
    turn.armed_h = null
    if (turn.stage >= 2) {
      Object.assign(turn, { stage: 0, w: null, h: null, back_at: null })
      rot_rec_clear_turn() // preview only
    }
    turn.id++
    if (rot_rec_on() && (s0 >= 2 || had_armed || back0 != null || was_hiding)) {
      rot_rec_log(`reset_${rot_rec_ev(e)}`, s0, turn.stage, { ref_w: w0, ref_h: h0, back_at: back0 }) // preview only
    }
    if (was_hiding && !self.disposed && !turn.busy && e?.type != 'focusout' && document.visibilityState != 'hidden') {
      self.show()
    }
  }
  const turn_settle = (field, id) => {
    if (self.disposed || turn.id !== id || turn.field !== field || turn.stage != 2 || turn.back_at == null) return
    self.show()
  }
  const turn_act = (field, id) => {
    // ignore a stale timer from a cancelled turn so it cannot erase a fresh excursion still away
    if (turn.id !== id || turn.armed !== id) {
      if (rot_rec_on()) rot_rec_log('stale', turn.stage, turn.stage) // preview only
      return
    }
    const was_hiding = turn_hiding()
    const ok = turn_ok(field, id)
    const [w0, h0] = [turn.w, turn.h]
    const [s0, back0, done0] = [turn.stage, turn.back_at, turn.done] // preview only
    turn.armed = null
    turn.armed_h = null
    if (turn.stage >= 2) {
      Object.assign(turn, { stage: 0, w: null, h: null, back_at: null })
      rot_rec_clear_turn() // preview only
    }
    if (!ok) {
      if (rot_rec_on()) rot_rec_log('guard', s0, turn.stage, { field, ref_w: w0, ref_h: h0, back_at: back0, done: done0, fm: document.activeElement === field }) // preview only
      if (was_hiding && !self.disposed) self.show()
      return
    }
    const was = Math.round(viewport.height)
    turn.done = true
    if (!key_buttons_turn_on()) {
      turn_line(`seen w=${Math.round(w0)} ref=${Math.round(h0)} h=${was}`)
      if (was_hiding && !self.disposed) self.show()
      return
    }
    if (rot_rec_on()) rot_rec_log('close', s0, turn.stage, { field, ref_w: w0, ref_h: h0, back_at: back0, vh: was, scale_ok: true, short_ok: true, done: done0 }) // preview only
    turn_line(`close w=${Math.round(w0)} ref=${Math.round(h0)} h=${was}`)
    turn.busy = true // do not count our intentional close in blur_rec_out
    try {
      field.blur()
    } catch (e) {}
    turn.busy = false
    if (!self.disposed && document.activeElement === field) self.show()
  }
  const turn_note = (keyboard, shown) => {
    const field = keyboard.focus ? document.activeElement : null
    const up = !!keyboard.up, row = shown == 'keyboard' // preview only
    const elig = !!(field && row && up && keyboard.editor) // preview only
    const was_elig = rot_rec.elig // preview only
    let rot_logged = false // preview only
    let field_ev = null // preview only
    if (field !== turn.field) {
      if (rot_rec_on()) field_ev = { s0: turn.stage, ref_w: turn.w, ref_h: turn.h, back_at: turn.back_at, done: turn.done } // preview only
      turn.id++
      Object.assign(turn, { field, stage: 0, w: null, h: null, back_at: null, armed: null, armed_h: null, done: false })
      rot_rec_touch_field(field) // preview only
      rot_rec_clear_turn() // preview only
      rot_rec.elig = elig // preview only
      rot_logged = true // preview only
    }
    const w = turn_width()
    const k_vh = keyboard.view != null && keyboard.scale ? keyboard.view / keyboard.scale : null // preview only
    const k_sc = keyboard.view != null && keyboard.view > 0 && keyboard.scale != null && Math.abs(keyboard.scale - 1) < 0.01 // preview only
    if (field_ev) rot_rec_log('field', field_ev.s0, turn.stage, { field, ref_w: field_ev.ref_w, ref_h: field_ev.ref_h, back_at: field_ev.back_at, w, vh: k_vh, scale_ok: k_sc, up, row, done: field_ev.done }) // preview only
    if (field && keyboard.editor && !turn.done && turn.stage == 1 && w != null && !turn_same_w(w)) {
      turn.stage = 2 // width changed while the same editor kept focus (even if keyboard.up blipped mid-turn)
      turn.back_at = null
      rot_rec_depart(w) // preview only
      if (rot_rec_on()) rot_rec_log('depart', 1, 2, { field, w, vh: k_vh, scale_ok: k_sc, up, row }) // preview only
      rot_logged = true // preview only
    }
    if (!field || shown != 'keyboard' || !keyboard.up || !keyboard.editor) {
      const [s0, w0, h0, back0, had] = [turn.stage, turn.w, turn.h, turn.back_at, turn.armed != null || turn.back_at != null] // preview only
      if (turn.armed != null || turn.back_at != null) {
        turn.armed = null
        turn.armed_h = null
        turn.id++
        if (turn.stage >= 2) {
          Object.assign(turn, { stage: 0, w: null, h: null, back_at: null })
          rot_rec_clear_turn() // preview only
        }
      }
      if (rot_rec_on() && (had || (was_elig === true && !rot_logged))) {
        rot_rec_log('inelig', s0, turn.stage, { field, ref_w: w0, ref_h: h0, back_at: back0, w, vh: k_vh, scale_ok: k_sc, up, row }) // preview only
      }
      rot_rec.elig = false // preview only
      return
    }
    rot_rec.elig = true // preview only
    if (turn.done || w == null) {
      if (rot_rec_on() && was_elig === false && !rot_logged) rot_rec_log('elig', turn.stage, turn.stage, { field, w, vh: k_vh, scale_ok: k_sc, up, row }) // preview only
      return
    }
    if (turn.stage == 0) {
      if (turn_scale_ok()) {
        Object.assign(turn, { stage: 1, w, h: viewport.height, back_at: null })
        rot_rec_clear_turn() // preview only
        if (rot_rec_on()) rot_rec_log('seed', 0, 1, { field, w, vh: turn.h, scale_ok: true, short_ok: false, up, row }) // preview only
        rot_logged = true // preview only
      } else if (rot_rec_on()) {
        rot_rec_log('lost_s', 0, 0, { field, w, vh: k_vh, scale_ok: false, short_ok: false, up, row }) // preview only
        rot_logged = true // preview only
      }
    } else if (turn.stage == 1) {
      if (turn_same_w(w)) {
        if (turn_scale_ok()) {
          const [w0, h0] = [turn.w, turn.h] // preview only
          turn.w = w
          turn.h = viewport.height
          if (rot_rec_on() && !rot_rec.ref_seen && (w0 == null || h0 == null || Math.round(turn.w) !== Math.round(w0) || Math.round(turn.h) !== Math.round(h0))) {
            rot_rec.ref_seen = true // preview only
            rot_rec_log('ref', 1, 1, { field, ref_w: w0, ref_h: h0, w, vh: turn.h, scale_ok: true, up, row }) // preview only
            rot_logged = true // preview only
          }
        } else if (rot_rec_on()) {
          rot_rec_log('lost_s', 1, 1, { field, w, vh: k_vh, scale_ok: false, short_ok: false, up, row }) // preview only
          rot_logged = true // preview only
        }
      } else {
        turn.stage = 2
        turn.back_at = null
        rot_rec_depart(w) // preview only
        if (rot_rec_on()) rot_rec_log('depart', 1, 2, { field, w, vh: k_vh, scale_ok: k_sc, up, row }) // preview only
        rot_logged = true // preview only
      }
    } else if (turn.stage == 2) {
      const same_w = turn_same_w(w)
      if (!same_w || !turn_scale_ok()) {
        const back0 = turn.back_at // preview only
        if (turn.back_at != null) turn.id++
        turn.back_at = null
        if (rot_rec_on()) {
          if (back0 != null) {
            rot_rec_log(!same_w ? 'lost_w' : 'lost_s', 2, 2, { field, back_at: back0, w, vh: k_vh, scale_ok: same_w ? false : k_sc, short_ok: same_w ? false : null, up, row }) // preview only
            rot_logged = true // preview only
          } else if (!same_w && !rot_rec.rej_w && rot_rec.dep_w != null && Math.round(w) !== rot_rec.dep_w) {
            rot_rec.rej_w = true // preview only
            rot_rec_log('lost_w', 2, 2, { field, back_at: null, w, vh: k_vh, scale_ok: k_sc, up, row }) // preview only
            rot_logged = true // preview only
          } else if (same_w && !rot_rec.rej_s) {
            rot_rec.rej_s = true // preview only
            rot_rec_log('lost_s', 2, 2, { field, back_at: null, w, vh: k_vh, scale_ok: false, short_ok: false, up, row }) // preview only
            rot_logged = true // preview only
          }
        }
      } else {
        const [was_null, w0, h0] = [turn.back_at == null, turn.w, turn.h] // preview only
        if (turn.back_at == null) turn.back_at = key_buttons_now()
        const left = KEY_BUTTONS_TURN_TRIAL.rest - (key_buttons_now() - turn.back_at)
        if (left <= 0) {
          const exp_back = turn.back_at // preview only
          Object.assign(turn, { stage: 1, w, h: viewport.height, back_at: null })
          rot_rec_clear_turn() // preview only
          if (rot_rec_on()) rot_rec_log('expire', 2, 1, { field, ref_w: w0, ref_h: h0, back_at: exp_back, w, vh: turn.h, scale_ok: true, up, row }) // preview only
          rot_logged = true // preview only
        } else if (turn_short()) {
          turn.stage = 3
          turn.armed = ++turn.id
          turn.armed_h = viewport.height
          const id = turn.armed
          later('key_buttons_turn', () => turn_act(field, id), KEY_BUTTONS_TURN_TRIAL.rest)
          rot_rec.rearm_seen = false // preview only
          if (rot_rec_on()) rot_rec_log('arm', 2, 3, { field, w, vh: turn.armed_h, scale_ok: true, short_ok: true, up, row }) // preview only
          rot_logged = true // preview only
        } else {
          const id = ++turn.id
          later('key_buttons_turn', () => turn_settle(field, id), left)
          if (was_null && rot_rec_on()) {
            rot_rec_log('return', 2, 2, { field, w, vh: k_vh, scale_ok: true, short_ok: false, up, row }) // preview only
            rot_logged = true // preview only
          }
        }
      }
    } else if (turn.stage == 3 && turn.armed != null && turn.armed === turn.id) {
      const same_w = turn_same_w(w)
      if (!same_w || !turn_scale_ok()) {
        const back0 = turn.back_at // preview only
        turn.armed = null
        turn.armed_h = null
        turn.id++
        turn.stage = 2
        turn.back_at = null
        rot_rec.rearm_seen = false // preview only
        if (!same_w) rot_rec_depart(w) // preview only
        if (rot_rec_on()) rot_rec_log(!same_w ? 'lost_w' : 'lost_s', 3, 2, { field, back_at: back0, w, vh: k_vh, scale_ok: same_w ? false : k_sc, short_ok: same_w ? false : null, up, row }) // preview only
        rot_logged = true // preview only
      } else if (!turn_short()) {
        const [w0, h0] = [turn.w, turn.h] // preview only
        turn.armed = null
        turn.armed_h = null
        turn.id++
        turn.stage = 2
        rot_rec.rearm_seen = false // preview only
        if (turn.back_at == null) turn.back_at = key_buttons_now()
        const left = KEY_BUTTONS_TURN_TRIAL.rest - (key_buttons_now() - turn.back_at)
        if (left <= 0) {
          const exp_back = turn.back_at // preview only
          Object.assign(turn, { stage: 1, w, h: viewport.height, back_at: null })
          rot_rec_clear_turn() // preview only
          if (rot_rec_on()) rot_rec_log('expire', 3, 1, { field, ref_w: w0, ref_h: h0, back_at: exp_back, w, vh: turn.h, scale_ok: true, short_ok: false, up, row }) // preview only
          rot_logged = true // preview only
        } else {
          const id = ++turn.id
          later('key_buttons_turn', () => turn_settle(field, id), left)
          if (rot_rec_on()) rot_rec_log('recover', 3, 2, { field, w, vh: k_vh, scale_ok: true, short_ok: false, up, row }) // preview only
          rot_logged = true // preview only
        }
      } else if (turn.armed_h == null || Math.abs(viewport.height - turn.armed_h) >= 1) {
        turn.armed_h = viewport.height
        const id = turn.armed
        later('key_buttons_turn', () => turn_act(field, id), KEY_BUTTONS_TURN_TRIAL.rest)
        if (rot_rec_on() && !rot_rec.rearm_seen) {
          rot_rec.rearm_seen = true // preview only
          rot_rec_log('rearm', 3, 3, { field, w, vh: turn.armed_h, scale_ok: true, short_ok: true, up, row }) // preview only
          rot_logged = true // preview only
        }
      }
    }
    if (rot_rec_on() && was_elig === false && !rot_logged) rot_rec_log('elig', turn.stage, turn.stage, { field, w, vh: k_vh, scale_ok: k_sc, up, row }) // preview only
  }
  self.set_turn = on => {
    const was_hiding = turn_hiding()
    if (typeof window != 'undefined') window._key_buttons_turn = on !== false
    if (on !== false) rot_rec_enable() // preview only
    if (!on) {
      rot_rec_stop() // preview only
      turn_stop()
    }
    if (was_hiding && !turn_hiding() && !self.disposed) self.show()
  }
  // separate style element for the stationary MindBox caret sample (regular `style` is rewritten in
  // `self.show`); created on demand when enabled, never touched while off, removed on off or dispose
  let sample_style = null
  self.set_sample = on => {
    if (self.disposed) return
    const want = on === true
    if (typeof window != 'undefined') window._key_buttons_sample = want
    if (want) {
      if (!sample_style) {
        sample_style = document.createElement('style')
        sample_style.dataset.keyButtons = 'sample'
        sample_style.textContent = KEY_BUTTONS_SAMPLE_CSS
        document.head.appendChild(sample_style)
      }
    } else if (sample_style) {
      sample_style.remove()
      sample_style = null
    }
  }

  // the look at the device, the keyboard and the focus: which row shows, and where the
  // keyboard's is. A row that changes is noted with what the two signals read (self.says)
  self.show = () => {
    if (turn.busy) return
    if (page_mode && page_scroll_visual && !keys.hidden && !aside.hidden) page_scroll_flush()
    const prev_shown = self.shown
    const prev_sheet = self.pill_sheet
    const prev_kb = self.keyboard_up
    const keyboard = key_buttons_keyboard(window, document, self.tallest)
    const shown = key_buttons_row(window, keyboard)
    turn_note(keyboard, shown)
    if (shown !== self.shown) {
      self.changes.unshift({ at: Date.now(), shown, window: keyboard.by_window, view: keyboard.by_view, focus: keyboard.focus })
      self.changes.length = Math.min(self.changes.length, KEY_BUTTONS_CHANGES)
      self.shown = shown
    }
    bar.hidden = shown != 'main'
    const prev_keys_hidden = keys.hidden // preview only
    keys.hidden = shown != 'keyboard' || turn_hiding()
    if (keys.hidden !== prev_keys_hidden) rot_rec_row() // preview only
    reloader.hidden = !key_buttons_reload_shown(window, keyboard, shown, KEY_BUTTONS_LOOK)
    // the guest group stands in the strip's own piece where the window has room for the wider
    // piece. Where it has not (a narrower window, a phone's row), the group stands on a second
    // floor: a piece of its own right above the row, at the window's left edge (the owner,
    // 2026-11-24: "if not enough room then they go on a second floor left-aligned"), over a
    // strip that spans the window. The piece, its frame and what counts as glass are drawn for
    // the buttons that show; none show while a keyboard is on the screen
    let bg_mode = key_buttons_backdrop(window, keyboard, shown, KEY_BUTTONS_LOOK)
    const vw = Number.isFinite(window.innerWidth) && window.innerWidth > 0 ? window.innerWidth : 0
    const all_guests = [...guests.children]
    for (const b of all_guests) b.hidden = false
    const handed = all_guests.length
    const fixed = all_guests.filter(b => b.dataset.fixed).length
    const split = fixed > 0 && fixed < handed
    // decide the row from the buttons currently handed (with the wider gap when split; owner 2026-12-16)
    const fit_w = handed ? key_buttons_backdrop_geom(KEY_BUTTONS_LOOK, handed, 0, split).w_piece : 0
    const room = !!handed && bg_mode == 'desktop-split' && (window.innerWidth ?? Infinity) >= fit_w
    if (handed && bg_mode == 'desktop-split' && !room) bg_mode = 'desktop-strip'
    self.bg_mode = bg_mode
    const spec = self.pill_spec
    const touch_fit =
      bg_mode == 'mobile'
        ? key_buttons_touch_inline(KEY_BUTTONS_LOOK, handed, split, !reloader.hidden, !!spec)
        : null
    const touch_inline = !!(
      touch_fit &&
      (!KEY_BUTTONS_PARTS.reload_button || !reloader.hidden) &&
      vw >= touch_fit.fit_w
    )
    self.touch_inline = touch_inline
    let reset_shown = bg_mode == 'mobile'
    const floor = (bg_mode == 'mobile' && !touch_inline) || (!!handed && !room && bg_mode == 'desktop-strip')
    const box = spec
      ? key_buttons_pill_box(vw, bg_mode, !reloader.hidden, KEY_BUTTONS_LOOK, KEY_BUTTONS_PARTS, handed, split)
      : null
    const pill_on = !!(box && spec?.on)
    const pill_sheet = !!(pill_on && spec?.sheet)
    self.pill_on = pill_on
    self.pill_sheet = pill_sheet
    backdrop.hidden = !bg_mode
    backdrop.className =
      (bg_mode == 'desktop-split' ? 'key-buttons-bg desktop split' : bg_mode == 'desktop-strip' ? 'key-buttons-bg desktop' : 'key-buttons-bg') +
      (floor ? ' floor' : '') +
      (pill_on ? ' pill-on' : '') +
      (pill_sheet ? ' pill-sheet' : '')
    const floor_size = bg_mode == 'mobile' ? KEY_BUTTONS_LOOK.size : KEY_BUTTONS_LOOK.reload.size
    const floor_row = bg_mode == 'mobile' ? KEY_BUTTONS_LOOK.size + 2 * KEY_BUTTONS_LOOK.bottom : KEY_BUTTONS_LOOK.reload.size + 2 * KEY_BUTTONS_LOOK.reload.bottom
    const floor_left = bg_mode == 'mobile' ? key_buttons_reload_touch(KEY_BUTTONS_LOOK).left : KEY_BUTTONS_LOOK.reload.left
    let floor_w = 0
    let reset_spaced = false
    let vis_guests = 0
    const floor_fit = { gap: KEY_BUTTONS_LOOK.gap, extra: 0, size: floor_size, compact: false }
    if (floor) {
      // when a second-floor group exceeds the viewport width, give things up in order: first the
      // spacer after the reset button, then optional guest buttons (in order), then the reset
      // button itself (restoring optional guests that fit without it; a required guest is never
      // hidden or pushed out of the window by the reset button), and last — when required buttons
      // alone still exceed the window — compact them in key_buttons_floor_width
      const floor_width = (list, own, spaced = false, max = Infinity, fit = null) =>
        key_buttons_floor_width(list.length, list.filter(b => b.dataset.fixed).length, floor_left, floor_size, KEY_BUTTONS_LOOK, own, spaced, max, fit)
      const limit = window.innerWidth ?? Infinity
      const drop_optional = (own, min_vis) => {
        const vis = [...all_guests]
        while (vis.length > min_vis && floor_width(vis, own, false) > limit) {
          const pick = vis.findIndex(b => b.dataset.optional)
          if (pick < 0) break
          vis.splice(pick, 1)
        }
        return vis
      }
      let vis
      if (reset_shown) {
        vis = drop_optional(true, 0)
        if (vis.length > 0 && floor_width(vis, true, false) > limit) {
          reset_shown = false
          vis = drop_optional(false, 1)
        }
      } else {
        vis = drop_optional(false, 1)
      }
      const kept = new Set(vis)
      for (const b of all_guests) b.hidden = !kept.has(b)
      vis_guests = vis.length
      reset_spaced = reset_shown && vis.length > 0 && floor_width(vis, true, true) <= limit
      floor_w = floor_width(vis, reset_shown, reset_spaced, reset_shown ? Infinity : limit, floor_fit)
    }
    resetter.hidden = !reset_shown
    resetter.className = touch_inline ? 'key-buttons-reset inline' : 'key-buttons-reset'
    self.reset_shown = reset_shown
    self.reset_spaced = reset_spaced
    guests.hidden = !(room || (touch_inline && handed > 0) || (floor && vis_guests > 0))
    guests.className = !floor
      ? touch_inline
        ? 'key-buttons-guests touch'
        : 'key-buttons-guests'
      : bg_mode == 'mobile'
        ? reset_spaced
          ? 'key-buttons-guests floor touch spaced'
          : reset_shown
            ? 'key-buttons-guests floor touch beside'
            : 'key-buttons-guests floor touch'
        : 'key-buttons-guests floor'
    self.guest_floor = floor_w
    Object.assign(
      backdrop_floor.style,
      floor ? { width: pill_on ? '100%' : floor_w + 'px', bottom: floor_row + 'px', height: floor_row + 'px' } : { width: '', bottom: '', height: '' }
    )
    const guest_count = room ? handed : 0
    const guest_split = room && split
    // a strip under a second floor also shows in a window of `merge` px and more, up to the width
    // that has room for the wider piece (`fit_w`): its glass, border and shadow are drawn to that width
    const guest_strip = floor && bg_mode == 'desktop-strip' ? fit_w : 0
    // use the actual window width when the turn would run past the right edge of the window so the
    // drawn clip/border and key_buttons_in_glass agree at every width; keep the extended span elsewhere
    const floor_span = !floor
      ? 0
      : bg_mode == 'mobile'
        ? vw || KEY_BUTTONS_LOOK.backdrop.merge
        : vw && vw < floor_w + KEY_BUTTONS_LOOK.reload.size / 2
          ? vw
          : Math.max(KEY_BUTTONS_LOOK.backdrop.merge, guest_strip, vw)
    const floor_row_used = floor ? floor_row : 0
    const floor_fit_key = floor_fit.compact ? `${floor_fit.gap}|${floor_fit.extra}|${floor_fit.size}` : ''
    const geom_changed =
      guest_count !== self.guest_count ||
      guest_split !== self.guest_split ||
      guest_strip !== self.guest_strip ||
      floor_w !== self.bg_floor_w ||
      floor_span !== self.bg_floor_span ||
      floor_row_used !== self.bg_floor_row
    if (geom_changed || pill_sheet !== self.bg_pill_sheet || floor_fit_key !== self.bg_floor_fit) {
      self.guest_count = guest_count
      self.guest_split = guest_split
      self.guest_strip = guest_strip
      self.bg_floor_w = floor_w
      self.bg_floor_span = floor_span
      self.bg_floor_row = floor_row_used
      self.bg_pill_sheet = pill_sheet
      self.bg_floor_fit = floor_fit_key
      style.textContent = key_buttons_css(KEY_BUTTONS_LOOK, guest_count, guest_strip, guest_split, floor_w, floor_span, floor_row_used, pill_sheet, floor_fit)
      if (geom_changed) {
        backdrop_frame.innerHTML = key_buttons_backdrop_frame(KEY_BUTTONS_LOOK, guest_count, guest_strip, guest_split, floor_w, floor_span, floor_row_used)
      }
    }
    const pill_owns = node => !self.disposed && !pill.hidden && !!node && (node === pill || !!pill.contains?.(node))
    const notify_pill = (change_fn, drawn, height, kb = false) => {
      const glass = key_buttons_glass(KEY_BUTTONS_LOOK)
      const layer = KEY_BUTTONS_LOOK.layer - 1
      const glass_key = `${glass.fill}|${glass.blur}|${glass.border}|${glass.shadow}|${glass.shadow_blur}`
      const kbd = !drawn && !!kb
      const prev = self.pill_notified
      if (prev && prev.change !== change_fn && (prev.drawn || prev.keyboard)) {
        try {
          prev.change({ drawn: false, height: 0, glass, layer, owns: null, keyboard: false })
        } catch (error) {
          console.error(`key buttons: the pill's change() failed: ${error}`)
        }
      }
      if (typeof change_fn != 'function') {
        self.pill_notified = null
        return
      }
      if (prev && prev.change === change_fn && prev.drawn === drawn && prev.height === height && prev.glass_key === glass_key && prev.layer === layer && prev.keyboard === kbd) return
      self.pill_notified = { change: change_fn, drawn, height, glass_key, layer, keyboard: kbd }
      try {
        change_fn({ drawn, height, glass, layer, owns: drawn ? pill_owns : null, keyboard: kbd })
      } catch (error) {
        console.error(`key buttons: the pill's change() failed: ${error}`)
      }
    }
    if (!spec) {
      pill.hidden = true
      self.pill_box = null
      self.pill_drawn = false
      self.pill_height = 0
    } else {
      if (!box) {
        pill.hidden = true
        self.pill_box = null
        self.pill_drawn = false
        self.pill_height = 0
        notify_pill(spec.change, false, 0, keyboard.up && key_buttons_device(window))
      } else {
        const bar_height = floor ? 2 * floor_row : floor_row
        const desktop_pill = bg_mode == 'desktop-strip'
        self.pill_box = box
        self.pill_drawn = true
        self.pill_height = bar_height
        pill.hidden = false
        Object.assign(pill.style, {
          left: box.left + 'px',
          width: box.width + 'px',
          bottom: box.bottom + 'px',
          height: box.height + 'px',
        })
        const has_mark = spec.mark === 'draft' || spec.mark === 'armed'
        const base_cls =
          'key-buttons-pill' +
          (desktop_pill ? ' desktop' : '') +
          (spec.on ? ' on' : '') +
          (spec.tint === 'active' ? ' active' : '') +
          (has_mark ? ' marked' : '') +
          (has_mark && box.round ? ' round' : '') +
          (spec.fill ? ' fill' : '')
        let show_label = false
        if (spec.label && !box.round) {
          const pad = desktop_pill ? 7 : 8
          const gap = 4
          const char_w = desktop_pill ? 6.5 : 7
          const mark_w = spec.mark === 'draft' ? 6 + gap : spec.mark === 'armed' ? (desktop_pill ? 10 : 11) + gap : 0
          pill_label.hidden = false
          pill.className = base_cls + ' labeled'
          const lw = pill_label.getBoundingClientRect?.().width ?? 0
          if (lw > 0) show_label = box.icon + mark_w + gap + Math.ceil(lw) + 2 * pad <= box.width
          else show_label = box.icon + mark_w + gap + spec.label.length * char_w + 2 * pad <= box.width
        }
        pill_label.hidden = !show_label
        pill.className = base_cls + (show_label ? ' labeled' : '')
        notify_pill(spec.change, true, bar_height, false)
      }
    }
    self.keyboard_up = keyboard.up
    self.apply_nav()
    if (keys.hidden) {
      key_clear(7)
    } else {
      const active = document.activeElement
      const box_pair = key_box_mode(active)
      const editor_done = keyboard.editor && active?.id != 'textarea-mindbox'
      const row_specs = box_pair
        ? KEY_BUTTONS_KEYBOARD_MINDBOX_ROW
        : editor_done
          ? KEY_BUTTONS_KEYBOARD_EDITOR_ROW
          : KEY_BUTTONS_KEYBOARD_ROW
      const layout = key_buttons_keyboard_layout(viewport, row_specs, KEY_BUTTONS_LOOK)
      const shown_keys = new Set(layout.kept.map(s => s.name))
      const pair = shown_keys.has(KEY_BUTTONS_KEYBOARD_CLEAR.name)
      const first_key = layout.kept[0]?.name ?? null
      const last_key = layout.kept[layout.kept.length - 1]?.name ?? null
      const lead_before = new Set()
      const lead_after = new Set()
      const apart_keys = new Set()
      for (let i = 1; i < layout.kept.length; i++) {
        if (layout.kept[i].lead) {
          lead_before.add(layout.kept[i - 1].name)
          lead_after.add(layout.kept[i].name)
        }
        if (layout.kept[i].apart) apart_keys.add(layout.kept[i].name)
      }
      for (const b of keys.children) {
        const name = b.dataset.key
        b.hidden = !shown_keys.has(name)
        if (b.hidden) key_drop_button(b)
        if (name == first_key) b.dataset.kbFirst = '1'
        else delete b.dataset.kbFirst
        if (name == last_key) b.dataset.kbLast = '1'
        else delete b.dataset.kbLast
        if (lead_before.has(name)) b.dataset.kbBeforeLead = '1'
        else delete b.dataset.kbBeforeLead
        if (lead_after.has(name)) b.dataset.kbAfterLead = '1'
        else delete b.dataset.kbAfterLead
        if (apart_keys.has(name)) b.dataset.kbApart = '1'
        else delete b.dataset.kbApart
        if (name == KEY_BUTTONS_KEYBOARD_CLEAR.name) {
          if (pair) b.dataset.kbAction = 'clear'
          else delete b.dataset.kbAction
        } else if (name == 'done') {
          if (pair !== done_create) {
            done_create = pair
            const view_spec = pair ? KEY_BUTTONS_KEYBOARD_CREATE : KEY_BUTTONS_KEYBOARD_DONE
            b.title = view_spec.title
            b.setAttribute('aria-label', view_spec.title)
            b.innerHTML = key_buttons_svg(view_spec.icon)
          }
          if (pair || editor_done) b.dataset.kbAction = 'create'
          else delete b.dataset.kbAction
        }
      }
      keys.className = layout.spaced ? 'key-buttons keyboard spaced' : 'key-buttons keyboard'
      Object.assign(keys.style, { left: layout.left + 'px', top: layout.top + 'px' })
    }
    // the caret's line: ONE look for each opening of the keyboard, once the view has stayed as
    // it is for a moment (every look before that puts the one look off). Whatever that look
    // does, nothing more is done until the keyboard has closed and opened again
    if (!keyboard.up) self.cleared = false
    else if (!self.cleared && KEY_BUTTONS_PARTS.caret_clear && key_buttons_device(window)) later('key_buttons_caret', self.settled, KEY_BUTTONS_CARET.settle)
    if (page_mode) {
      if (keys.hidden && aside.hidden) aside_clear()
      else if (!keys.hidden && !aside.hidden) aside.at = aside_at()
      if ((prev_kb || prev_shown == 'keyboard') && !lift_typing()) lift.kb = Date.now()
      if (self.pill_sheet !== prev_sheet || self.shown !== prev_shown || self.keyboard_up !== prev_kb) lift_moved()
    }
  }
  self.settled = () => {
    if (self.cleared || !key_buttons_keyboard(window, document, self.tallest).up) return
    self.cleared = true
    self.clear()
  }
  // apply the last computed arrow state to the mobile row's arrows and the desktop strip:
  // arrows that would move are green (`valid`), arrows that would not are dimmed (`dim`);
  // non-arrows on the mobile row never change; desktop always shows the strip, and while any item
  // is open for editing dims the five guarded desktop buttons (arrows and create) while leaving
  // top and back untouched
  self.apply_nav = () => {
    const nav = self.nav
    for (const button of bar.children) {
      if (KEY_BUTTONS_ARROW_NAMES.has(button.dataset.key)) button.className = nav[button.dataset.key] ? 'valid' : 'dim'
    }
    const desktop = key_buttons_desktop_shown(window, { up: self.keyboard_up })
    nav_strip.hidden = !desktop
    const editing = (self.editing = desktop && key_buttons_any_editing(window))
    for (const button of nav_strip.children) {
      const name = button.dataset.key
      if (KEY_BUTTONS_SCROLL_NAMES.has(name)) continue
      if (editing) button.className = 'dim'
      else button.className = KEY_BUTTONS_ARROW_NAMES.has(name) ? (nav[name] ? 'valid' : 'dim') : ''
    }
  }
  // the guest group, from what another item has put on the window (window._key_buttons_guests:
  // { buttons, taken }, each button { name, title, icon, box, fill, color, fixed, press }: `icon` one path in a
  // box of `box` units, 16 where it is left out, drawn as a line or, with `fill`, filled, in
  // `color`; `fixed` (optional) pins the button to the group's fixed end (right inline, left on a
  // second floor), set apart by a group's gap from non-fixed buttons; `press` is that item's own
  // function; `taken`, if given, is called once they are drawn here). The item sets it and calls
  // this; it stays on the window, so a controller drawn anew (an update of this item) shows the
  // group again. A press takes no focus and reaches nothing under the button, as the strip's own
  self.guest = () => {
    if (self.disposed) return
    const raw = window._key_buttons_guests?.buttons
    const specs = Array.isArray(raw) ? [...raw.filter(s => !s?.fixed), ...raw.filter(s => s?.fixed)] : []
    guests.replaceChildren(
      ...specs.map(spec => {
        const button = document.createElement('button')
        button.type = 'button'
        button.tabIndex = -1
        button.dataset.guest = spec.name
        if (spec.fixed) button.dataset.fixed = '1'
        if (spec.optional) button.dataset.optional = '1'
        if (spec.fill) button.className = 'fill'
        if (spec.color) button.style.color = spec.color
        button.title = spec.title
        button.setAttribute('aria-label', spec.title)
        // built as elements, not parsed as markup: the path is another item's text
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        svg.setAttribute('viewBox', `0 0 ${Number(spec.box) || 16} ${Number(spec.box) || 16}`)
        svg.setAttribute('aria-hidden', 'true')
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
        path.setAttribute('d', String(spec.icon ?? ''))
        svg.appendChild(path)
        button.appendChild(svg)
        button.addEventListener('click', e => {
          taken(e)
          if (self.disposed || guests.hidden) return
          // a tap that is not taken says so in the console: nothing else would tell its owner
          if (!own_click_ok(button, e)) return key_buttons_dropped(spec.name, 'it did not start on this button')
          const failed = error => console.error(`key buttons: a guest button's press failed: ${error}`)
          // lit from the tap until the press's work is done (a press may return a promise for it).
          // Counted: a second tap while the first's work goes on (its guest refuses it, and says
          // why) ends at once, and must leave the light of the first (the review, 2026-11-24)
          const done = () => void ((button._busy = Math.max(0, (button._busy ?? 0) - 1)) || button.classList.remove('busy'))
          button._busy = (button._busy ?? 0) + 1
          button.classList.add('busy')
          try {
            Promise.resolve(key_buttons_timed(spec.name, e, key_buttons_down_taken(button), () => spec.press?.())).catch(failed).then(done)
          } catch (error) {
            failed(error)
            done()
          }
        })
        button.addEventListener('mousedown', taken)
        button.addEventListener('touchstart', e => (e.stopPropagation(), key_buttons_down(button, e)), { passive: true })
        button.addEventListener('contextmenu', taken)
        return button
      })
    )
    // the item that handed them over stops drawing them itself
    try {
      window._key_buttons_guests?.taken?.()
    } catch (error) {
      console.error(`key buttons: a guest's taken() failed: ${error}`)
    }
    self.show()
  }
  // the single pill button, from what another item has put on window._key_buttons_pill:
  // { name, icon, box, fill, label, title, on, sheet, tint, mark, press, change }. Elements are
  // built from data (never parsed as markup). Deleting window._key_buttons_pill withdraws it
  self.pill = () => {
    if (self.disposed) return
    const raw = window._key_buttons_pill
    if (!raw || typeof raw != 'object' || typeof raw.press != 'function') {
      const prev = self.pill_notified
      self.pill_spec = null
      self.pill_notified = null
      pill.hidden = true
      pill.className = 'key-buttons-pill'
      delete pill.dataset.mark
      pill_svg_key = ''
      self.pill_box = null
      self.pill_drawn = false
      self.pill_height = 0
      if ((prev?.drawn || prev?.keyboard) && typeof prev.change == 'function') {
        try {
          prev.change({ drawn: false, height: 0, glass: key_buttons_glass(KEY_BUTTONS_LOOK), layer: KEY_BUTTONS_LOOK.layer - 1, keyboard: false })
        } catch (error) {
          console.error(`key buttons: the pill's change() failed: ${error}`)
        }
      }
      self.show()
      return
    }
    const name = typeof raw.name == 'string' && raw.name ? raw.name : 'pill'
    const icon = typeof raw.icon == 'string' ? raw.icon : ''
    const box = Number(raw.box) || 16
    const fill = !!raw.fill
    const label = typeof raw.label == 'string' ? raw.label : ''
    const title = typeof raw.title == 'string' ? raw.title : ''
    const on = !!raw.on
    const sheet = !!raw.sheet
    const tint = raw.tint === 'active' ? 'active' : ''
    const mark = typeof raw.mark == 'string' && KEY_BUTTONS_PILL_MARKS.has(raw.mark) ? raw.mark : ''
    const change = typeof raw.change == 'function' ? raw.change : null
    self.pill_spec = { name, icon, box, fill, label, title, on, sheet, tint, mark, press: raw.press, change }
    pill.dataset.pill = name
    if (mark) pill.dataset.mark = mark
    else delete pill.dataset.mark
    pill.title = title
    pill.setAttribute('aria-label', title || label || name)
    pill.setAttribute('aria-pressed', on ? 'true' : 'false')
    const svg_key = `${box}|${icon}|${mark}`
    if (svg_key !== pill_svg_key) {
      pill_svg_key = svg_key
      const ns = 'http://www.w3.org/2000/svg'
      const svg = document.createElementNS(ns, 'svg')
      svg.setAttribute('viewBox', `0 0 ${box} ${box}`)
      svg.setAttribute('aria-hidden', 'true')
      const path = document.createElementNS(ns, 'path')
      path.setAttribute('d', icon)
      svg.appendChild(path)
      if (mark === 'rec') {
        const rec = document.createElementNS(ns, 'circle')
        rec.setAttribute('class', 'key-buttons-pill-rec')
        rec.setAttribute('cx', '13')
        rec.setAttribute('cy', '3')
        rec.setAttribute('r', '2.2')
        svg.appendChild(rec)
      }
      let mark_el = null
      if (mark === 'draft') {
        mark_el = document.createElement('span')
        mark_el.className = 'key-buttons-pill-draft'
        mark_el.setAttribute('aria-hidden', 'true')
      } else if (mark === 'armed') {
        mark_el = document.createElementNS(ns, 'svg')
        mark_el.setAttribute('class', 'key-buttons-pill-cue')
        mark_el.setAttribute('viewBox', '0 0 16 16')
        mark_el.setAttribute('aria-hidden', 'true')
        const p = document.createElementNS(ns, 'path')
        p.setAttribute('d', KEY_BUTTONS_PILL_CUE_ICON)
        mark_el.appendChild(p)
      }
      pill.replaceChildren(...(mark_el ? [svg, mark_el, pill_label] : [svg, pill_label]))
    }
    pill_label.textContent = label
    self.show()
  }
  self.box = () =>
    self.query !== undefined
      ? self.query
      : (document.getElementById?.('textarea-mindbox')?.value ?? '').replace(/\u200B/g, '')
  self.refresh = () => {
    if (self.disposed) return self.nav
    self.nav = key_buttons_read_nav(self.box())
    self.apply_nav()
    return self.nav
  }
  self.box_changed = text => {
    if (self.disposed) return
    self.query = text
    self.nav_pending = false
    self.refresh()
  }
  // each item change (create, edit, delete, rename) restarts the 150 ms wait so a burst is
  // looked at once it goes quiet; skipped while the box names no label (nothing can light up),
  // except to refresh the desktop strip's editing dim state if it changed
  self.items_changed = () => {
    if (self.disposed) return
    if (!key_buttons_box_label(self.box())) {
      if (!nav_strip.hidden && key_buttons_any_editing(window) !== self.editing) self.apply_nav()
      return
    }
    self.nav_pending = true
    later(
      'key_buttons_nav',
      () => {
        if (!self.nav_pending) return
        self.nav_pending = false
        self.refresh()
      },
      KEY_BUTTONS_NAV_MS
    )
  }
  // what the signals read now, and the row's last changes, as lines of text
  self.says = (now = Date.now()) => key_buttons_says(key_buttons_keyboard(window, document, self.tallest), self.shown, self.changes, now)

  // the caret's line scrolled clear of the keyboard, and of the row above it while that shows:
  // the page moves only when the line is not clear, and by no more than it takes (the app
  // scrolls the body, so the body is what moves). Returns how far it moved.
  // The app's own version: its caret check (restoreItemEditor in index.svelte) runs when an
  // editor takes the focus, before the keyboard has taken its room, and counts the window's
  // full height; run once more from the app's viewport listener (onResize) when the keyboard
  // has come up under a focused editor, it would see the height that is left
  self.clear = () => {
    const editor = document.activeElement
    if (self.disposed || !key_buttons_editor(editor)) return 0
    const line = key_buttons_caret_line(editor, document)
    if (!line) return 0
    const reserve = keys.hidden ? 0 : KEY_BUTTONS_LOOK.size + 2 * KEY_BUTTONS_LOOK.above
    const by = key_buttons_clear(line, viewport, reserve, KEY_BUTTONS_CARET.margin)
    const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
    if (by) scroller.scrollBy(0, by)
    return by
  }

  // a keyboard that comes or goes (the visual viewport's resize), a view that is panned (its
  // scroll), a focus that comes to an element, and a pointer that changes (a mouse attached to
  // a tablet, a desktop browser's device emulation) are looked at when they happen, not at the
  // task's next run. A focus that leaves is looked at a moment later: a focus that moves from
  // one editor to the next, the keyboard staying up, flips no row in between
  // PAGE MODE (`html[data-scroller="page"]`, the trial where the page itself scrolls).
  // Nothing below runs in Body mode.
  const device = window.matchMedia?.(KEY_BUTTONS_DEVICE)
  const page_mode = document.documentElement?.getAttribute?.('data-scroller') == 'page'
  const page_sig = () =>
    `${viewport?.offsetTop}|${viewport?.height}|${viewport?.pageTop}|${window.scrollY}|${window.innerHeight}|${document.documentElement.clientHeight}`
  const page_arm = (box, ms, fn) => {
    clearTimeout(box.timer)
    box.timer = fn ? setTimeout(fn, ms) : null
    box.timer?.unref?.()
  }
  const page_later = (box, times, run) => {
    for (const t of box.late) clearTimeout(t)
    box.late = times.map(ms => {
      const t = setTimeout(() => {
        if (self.disposed) return
        try {
          run()
        } catch {}
      }, ms)
      t?.unref?.()
      return t
    })
  }
  let page_touching = false

  // THE KEYBOARD ROW IN PAGE MODE.
  // While the page scrolls with the on-screen keyboard up, the visual viewport slides inside
  // the window and the row can only follow by script, which trails and flickers. The row hides
  // as soon as the view's lower edge moves a pixel or more from where it settled (sub-pixel
  // jitter and pure page scrolls leave it alone), or once per drag after 8 px of finger travel
  // that began off the row (unless another contact holds a key), and fades back only once no
  // finger is on the display and two fresh geometry readings 150 ms apart agree, with one
  // recheck 400 ms later. After a resize or rotation the browser can deliver stale readings
  // and send nothing more, so the row is checked and placed anew at 250, 600 and 1200 ms
  // (also catching a keyboard whose first resize still reported full height while an editable
  // has focus).
  const aside = {
    from: null,
    timer: null,
    seen: null,
    hidden: false,
    placed: null,
    at: null,
    late: [],
  }
  const aside_at = () => (viewport?.offsetTop ?? 0) + (viewport?.height ?? 0)
  const aside_clear = () => {
    page_arm(aside)
    aside.hidden = false
    keys.style.transition = ''
    keys.style.visibility = ''
    keys.style.opacity = ''
  }
  const aside_probe = () => {
    if (!key_buttons_editable(document.activeElement)) return false
    if (key_buttons_row(window, key_buttons_keyboard(window, document, self.tallest)) === self.shown) return false
    self.show()
    if (!keys.hidden) {
      aside.at = aside_at()
      aside.placed = page_sig()
    }
    return true
  }
  const aside_check = () => {
    aside.timer = null
    if (self.disposed || keys.hidden || page_touching) return
    const sig = page_sig()
    if (!aside.hidden) {
      if (aside.placed != null && sig !== aside.placed) {
        aside.placed = sig
        try {
          self.show()
        } catch {}
      }
      return
    }
    if (sig !== aside.seen) {
      aside.seen = sig
      page_arm(aside, 150, aside_check)
      return
    }
    try {
      self.show()
    } catch {}
    aside.hidden = false
    aside.placed = sig
    aside.at = aside_at()
    keys.style.transition = 'opacity 150ms ease-out'
    keys.style.visibility = ''
    keys.style.opacity = ''
    page_arm(aside, 400, aside_check)
  }
  // Hide the keyboard row on a lower-edge slide (`force` false) or an off-row drag (`force`
  // true, skipping the lower-edge read). While a finger is still down, final lift arms the
  // rest check in `page_touch` so no wasted timer runs mid-touch.
  const aside_slide = (force = false) => {
    if (self.disposed || keys.hidden) return
    if (!aside.hidden) {
      if (!force && aside.at != null && Math.abs(aside_at() - aside.at) < 1) return
      aside.hidden = true
      key_clear(7)
      keys.style.transition = 'none'
      keys.style.opacity = '0'
      keys.style.visibility = 'hidden'
    }
    aside.seen = null
    if (page_touching) page_arm(aside)
    else page_arm(aside, 250, aside_check)
  }
  const aside_sized = () => {
    if (self.disposed) return
    if (!keys.hidden && !aside.hidden && !page_scroll_visual) aside.at = aside_at()
    page_later(aside, [250, 600, 1200], () => {
      if (aside.hidden) return
      if (keys.hidden) {
        aside_probe()
        return
      }
      self.show()
      if (!keys.hidden && !aside.hidden) {
        aside.at = aside_at()
        aside.placed = page_sig()
      }
    })
  }

  // THE BOTTOM TOOLBAR IN PAGE MODE.
  // On the foldable phone, the browser's frame for fixed elements can detach from the visible
  // glass (displaced upward by visualViewport.offsetTop, and carried across upright and split
  // windows); nothing fixed is painted below that frame, whereas plain position:absolute
  // elements of the page are drawn at the screen's bottom whenever the page rests.
  //
  // While the fixed frame is down the seven toolbar pieces and the #vault sparkle stay fixed
  // as usual. While the page or frame moves with it up they hide with display:none (`away`),
  // leaving no hits and no layout boxes for the todo list's strip check (the sparkle stays
  // visible and fixed while its own menu is open, `aria-expanded="true"`). An 8 px touch drag
  // hides a placed toolbar immediately (or a fixed one in a window that has shown the displaced
  // frame, tracked per window by `prone`/`up`) and invalidates a held button. A hidden or
  // placed toolbar returns to fixed only at rest, never mid-scroll on a transient zero offset.
  // At rest (no finger down, two fresh matching readings 150 ms apart) the fixed bar's own
  // bottom is measured synchronously before paint; if it is displaced, the pieces and sparkle
  // switch to position:absolute shifted by `--key-buttons-lift`, corrected immediately and
  // again at 400 and 1200 ms (each capped at 64 px, with identical outliers left fixed until
  // geometry moves). Eventless browser shifts are caught at 600 and 1500 ms. Placement applies
  // whenever the main row is shown (including with a focused editable while the keyboard is
  // down), is skipped past the page's natural end, and is rechecked when corrections, resizes
  // or `.items` changes alter geometry so the toolbar never extends scrolling. After the
  // on-screen keyboard closes, the toolbar stays away for up to 2 s until measured at rest.
  // A modal, the blocking loader or the sparkle menu hides the seven pieces while the frame is
  // up (taking precedence over the Talker sheet) and leaves them fixed while the frame is down;
  // the docked Talker sheet stays fixed together with the toolbar.
  const lift = {
    timer: null,
    state: '',
    seen: null,
    at: null,
    by: 0,
    late: [],
    kb: -Infinity,
    back: null,
    obs: null,
    block: 0,
    blind: false,
    bad: null,
    prone: false,
    fixedEligible: false,
    up: false,
    from: null,
  }
  const lift_overlay = () =>
    !!window._modal_visible?.() ||
    !!document.querySelector?.('.loading.visible, .vault-sparkle-menu, .vault-sparkle-backdrop')
  const lift_block = () => (lift_overlay() ? 2 : self.pill_sheet ? 1 : 0)
  const lift_base = () => {
    if (document.visibilityState == 'hidden') return false
    if (!viewport || !Number.isFinite(viewport.width) || !Number.isFinite(viewport.offsetTop)) return false
    if (!Number.isFinite(window.innerHeight)) return false
    if (Math.abs(document.documentElement.clientWidth - viewport.width) >= 1) return false
    if (Math.abs((viewport.scale ?? 1) - 1) > 0.01) return false
    if (device && !device.matches) return false
    return true
  }
  // PREVIEW LOOK 17: the page pinch-zoomed on a touch device. The owner (2026-12-21): "zooming via
  // pinch etc causes toolbar related artifacts, would be good to hide/show it as needed". A fixed
  // toolbar is drawn against the unzoomed window then, so it is hidden for as long as the zoom
  // lasts; the view's own events at the zoom's end bring it back through the usual rest check
  const lift_zoomed = () => !!viewport && (!device || device.matches) && Math.abs((viewport.scale ?? 1) - 1) > 0.01
  const lift_typing = () => self.keyboard_up || self.shown == 'keyboard'
  // Lift follows the visible main row, including while an editable keeps focus with the keyboard down.
  const lift_eligible = () => self.shown == 'main'
  // Check cheap eligibility and sheet state before viewport checks or overlay DOM queries.
  const lift_on = () => lift_eligible() && !self.pill_sheet && lift_base() && !lift_overlay()
  const lift_held = () => Date.now() - lift.kb < 2000
  const lift_pressed = () =>
    lift.back != null ||
    (glass_press?.lift_away != null &&
      !glass_press.up &&
      key_buttons_now() - glass_press.lift_away < KEY_BUTTONS_AWAY_PRESS)
  const lift_prop = px =>
    document.documentElement.style?.setProperty?.('--key-buttons-lift', `${px}px`)
  // When hidden (`away`), the pieces have display:none; with `probe`, remove the attribute for
  // this synchronous measure alone so the fixed bar's real rectangle is read without painting.
  // An unrendered bar (hidden or in an unfocused window) still measures zero and returns null.
  const lift_off = (probe = false) => {
    const root = document.documentElement
    const away = probe && lift.state == 'away'
    if (away) delete root.dataset.keyButtonsLift
    try {
      const r = bar.getBoundingClientRect?.()
      return r && r.height > 0 ? window.innerHeight - KEY_BUTTONS_LOOK.bottom - r.bottom : null
    } finally {
      if (away) root.dataset.keyButtonsLift = 'away'
    }
  }
  const lift_frame_up = () =>
    Math.max(0, viewport.offsetTop) > 0.5 ||
    lift.blind ||
    lift.state == 'placed' ||
    (lift.state == '' && Math.abs(lift_off() ?? 0) > 1.5)
  // Measure whether placing at `pt` fits within the page's natural extent. While placed,
  // compare both the nominal target and the live placed scrollHeight against the natural
  // scrollHeight read with the seven pieces temporarily hidden.
  const lift_fits = pt => {
    const root = document.documentElement
    const placed = lift.state == 'placed'
    const live = placed ? root.scrollHeight : null
    if (placed) root.dataset.keyButtonsLift = 'away'
    try {
      const nat = root.scrollHeight
      if (!Number.isFinite(nat) || pt + window.innerHeight > nat + 0.5) return false
      if (placed && (!Number.isFinite(live) || live > nat + 0.5)) return false
      return true
    } finally {
      if (placed) root.dataset.keyButtonsLift = 'placed'
    }
  }
  const lift_watch = on => {
    lift.obs?.disconnect?.()
    lift.obs = null
    if (!on || self.disposed || typeof ResizeObserver != 'function') return
    const el = document.querySelector?.('.items')
    if (!el) return
    let prev = el.getBoundingClientRect?.().height ?? null
    const obs = new ResizeObserver(entries => {
      const h = el.getBoundingClientRect?.().height ?? entries[entries.length - 1]?.contentRect?.height
      if (self.disposed || lift.state != 'placed' || !Number.isFinite(h)) return
      const resized =
        !!lift.at &&
        (Math.abs(window.innerHeight - lift.at[2]) >= 1 ||
          Math.abs(document.documentElement.clientHeight - lift.at[3]) >= 1)
      if (resized) {
        lift_moved()
        return
      }
      if (prev != null && h < prev - 0.5) {
        const pt = viewport.pageTop ?? window.scrollY
        if (!lift_fits(Math.max(pt, lift.at?.[0] ?? pt))) {
          const moved = !!lift.at && Math.abs(pt - lift.at[0]) >= 1
          lift.at = null
          if (moved) {
            lift_set('away')
            lift_moved()
          } else {
            lift_away_hold()
          }
          return
        }
      }
      prev = h
    })
    obs.observe(el)
    lift.obs = obs
  }
  const lift_set = state => {
    if (state === lift.state) return
    const was = lift.state
    const root = document.documentElement
    if (state) root.dataset.keyButtonsLift = state
    else delete root.dataset.keyButtonsLift
    if (was == 'placed') {
      root.style?.removeProperty?.('--key-buttons-lift')
      lift_watch(false)
    }
    lift.state = state
    if (state == 'placed') {
      lift.prone = true
      lift.up = true
      lift_watch(true)
    }
  }
  const lift_away_hold = () => {
    page_arm(lift)
    page_later(lift, [])
    lift.seen = null
    lift_set('away')
  }
  const lift_fixed = (eligible = false) => {
    lift.fixedEligible = eligible
    page_arm(lift)
    page_later(lift, [])
    lift.seen = null
    lift_set('')
    if (eligible) page_later(lift, [600, 1500], lift_late)
  }
  const lift_block_apply = (base, block) => {
    lift.block = block
    if (block == 2) {
      key_clear(7)
      if (glass_press?.button) {
        glass_press.button = null
        glass_press.dragged = true
      }
    }
    // ... and for 800 ms after the view last read zoomed (the owner, same day: it "flickers in wrong
    // position momentarily ... after pinch zoom out back to actual size, then jumps to correct position"):
    // at the end of a pinch back out the browser overshoots at a scale of 1 (their window read 736 and
    // 823 wide for its 669, with every base condition met), and the toolbar was shown fixed in that state
    const zoomed = lift_zoomed()
    if (zoomed) lift.zoomed = Date.now()
    const settling = !zoomed && lift.zoomed != null && Date.now() - lift.zoomed < 800
    if (!base || settling) {
      lift.blind = false
      lift.bad = null
      if (zoomed || settling) lift_away_hold()
      else lift_fixed()
      if (settling) page_arm(lift, 820 - (Date.now() - lift.zoomed), lift_check)
      return true
    }
    if (block == 2) {
      if (lift_frame_up()) {
        if (Math.max(0, viewport.offsetTop) <= 0.5) lift.blind = true
        lift_away_hold()
      } else {
        lift.blind = false
        lift_fixed()
      }
      return true
    }
    if (block == 1) {
      lift.blind = false
      lift_fixed()
      return true
    }
    return false
  }
  const lift_adjust = first => {
    const pt = viewport.pageTop ?? window.scrollY
    const p = Math.max(0, viewport.offsetTop)
    const ih = window.innerHeight
    const ch = document.documentElement.clientHeight
    const geom_moved =
      !first &&
      (!lift.at ||
        Math.abs(pt - lift.at[0]) >= 1 ||
        Math.abs(p - lift.at[1]) >= 1 ||
        Math.abs(ih - lift.at[2]) >= 1 ||
        Math.abs(ch - lift.at[3]) >= 1)
    const measured = lift_off()
    if (measured == null) {
      lift_fixed(false)
      return false
    }
    if (Math.abs(measured) > 64) {
      lift.bad = page_sig()
      lift_fixed(false)
      return false
    }
    lift.bad = null
    const off = Math.round(measured)
    const min = first ? 2 : 1
    if (!first && !geom_moved && Math.abs(off) < min) return true
    if (Math.abs(off) >= min) {
      lift.by += off
      lift_prop(lift.by)
    }
    if (!lift_fits(pt)) {
      lift.at = null
      lift_away_hold()
      return false
    }
    lift.at = [pt, p, ih, ch]
    return true
  }
  const lift_fix = () => {
    if (page_scroll_timer != null) page_scroll_flush()
    if (self.disposed || lift.state != 'placed' || page_touching) return
    lift_adjust(false)
  }
  const lift_late = () => {
    if (lift.state != '' || page_touching || lift_pressed() || !lift_on()) return
    if (lift.bad != null && lift.bad === page_sig()) return
    const p = Math.max(0, viewport.offsetTop)
    const off = lift_off()
    if (off == null) return
    if (p <= 0.5 && Math.abs(off) <= 1.5) {
      // Aligned at a fixed late check after a resize during which the frame never rose:
      // this window is sound and the next drag keeps the toolbar fixed.
      if (!lift.up) lift.prone = false
      return
    }
    lift.prone = true
    lift.up = true
    if (p <= 0.5) lift.blind = true
    lift_set('away')
    lift.seen = null
    page_arm(lift, 0, lift_check)
  }
  const lift_check = () => {
    lift.timer = null
    if (self.disposed || lift.state != 'away') return
    try {
      const block = lift_block()
      const base = lift_base()
      if (lift_block_apply(base, block)) return
      if (lift_typing()) return
      if (!lift_eligible()) {
        if (lift_held()) page_arm(lift, 200, lift_check)
        else lift_fixed()
        return
      }
      if (page_touching || lift_pressed()) return
      const sig = page_sig()
      if (lift.bad != null) {
        if (sig === lift.bad) {
          lift_fixed(false)
          return
        }
        lift.bad = null
      }
      if (sig !== lift.seen) {
        lift.seen = sig
        page_arm(lift, 150, lift_check)
        return
      }
      const was = lift_off(true)
      if (was == null) {
        if (lift_held()) page_arm(lift, 200, lift_check)
        else lift_fixed()
        return
      }
      lift.kb = -Infinity
      const p = Math.max(0, viewport.offsetTop)
      const root = document.documentElement
      const pt = viewport.pageTop ?? window.scrollY
      if (p <= 0.5 && Math.abs(was) <= 1.5) {
        // In its place after a resize or fixed drag during which the frame never went up:
        // this window is sound as it is now, and the toolbar stays through the next drag.
        if (!lift.up) lift.prone = false
        lift.blind = false
        lift_fixed(true)
        return
      }
      if (!Number.isFinite(pt) || !Number.isFinite(root.clientHeight) || !Number.isFinite(root.scrollHeight)) {
        lift_fixed()
        return
      }
      if (!lift_fits(pt)) return
      lift.blind = p <= 0.5
      lift.at = [pt, p, window.innerHeight, root.clientHeight]
      lift.by = Math.round(pt + window.innerHeight - root.clientHeight)
      lift_prop(lift.by)
      lift_set('placed')
      if (!lift_adjust(true)) return
      page_later(lift, [400, 1200], lift_fix)
    } catch {}
  }
  const lift_moved = () => {
    if (self.disposed) return
    try {
      const block = lift_block()
      const base = lift_base()
      if (lift_block_apply(base, block)) return
      if (lift_typing()) {
        lift_away_hold()
        return
      }
      const sig = page_sig()
      if (lift.bad != null) {
        if (sig === lift.bad) {
          if (lift.state != '') lift_fixed(false)
          return
        }
        lift.bad = null
      }
      const held = lift_held()
      const on = lift_eligible()
      const p = on ? Math.max(0, viewport.offsetTop) : null
      if (p != null && p > 0.5) {
        lift.prone = true
        lift.up = true
      }
      const pt = viewport.pageTop ?? window.scrollY
      const ih = window.innerHeight
      const ch = document.documentElement.clientHeight
      if (p != null && lift.state == 'placed' && lift.at) {
        if (
          Math.abs(pt - lift.at[0]) < 1 &&
          Math.abs(p - lift.at[1]) < 1 &&
          Math.abs(ih - lift.at[2]) < 1 &&
          Math.abs(ch - lift.at[3]) < 1
        ) {
          return
        }
      }
      if (glass_press?.button && !glass_press.up && (lift.state == 'placed' || (p != null && p > 0.5))) {
        glass_press.button = null
        glass_press.dragged = true
      }
      if (!held && !lift.blind && (p == null || p <= 0.5)) {
        if (lift.state == 'away' && lift_pressed()) return
        lift.bad = null
        // A hidden or placed toolbar becomes fixed again at rest, by the measure, not mid-scroll
        // at the first reading that says the frame is down; fall through to the settle path.
        if (lift.state == '' || p == null) {
          lift_fixed(p != null)
          return
        }
      }
      if (lift.state == 'away' && lift.seen != null && lift.seen === sig && lift.timer != null) return
      page_later(lift, [])
      lift_set('away')
      lift.seen = null
      page_arm(lift, 250, lift_check)
    } catch {}
  }
  const lift_released = immediate => {
    if (!page_mode || self.disposed) return
    clearTimeout(lift.back)
    lift.back = null
    if (immediate) {
      lift_moved()
      return
    }
    lift.back = setTimeout(() => {
      lift.back = null
      if (lift.state != 'away') return
      if (lift.timer == null || Math.max(0, viewport.offsetTop) <= 0.5 || !lift_on()) lift_moved()
    }, KEY_BUTTONS_AWAY_BACK)
    lift.back?.unref?.()
  }
  const page_touch = e => {
    if (self.disposed || made_by_code(e)) return
    const was = page_touching
    const n = e?.touches?.length ?? 0
    page_touching = n > 0
    if (page_touching) {
      // Only a fresh single-finger touch sets drag origins; any second touch or partial lift
      // clears both until all fingers leave so a remaining finger is never compared with a
      // departed one.
      if (e.type == 'touchstart' && n == 1 && !was) {
        const t = e.touches[0]
        lift.from = [t.clientX, t.clientY]
        aside.from = keys.contains?.(e.target) ? null : lift.from
      } else {
        lift.from = null
        aside.from = null
      }
      aside.seen = null
      lift.seen = null
      return
    }
    lift.from = null
    aside.from = null
    if (aside.hidden) page_arm(aside, 250, aside_check)
    if (lift.state == 'away' && lift.block != 2 && !lift_typing()) page_arm(lift, 250, lift_check)
  }
  // A finger that drags the page: a placed toolbar would travel with the page until the first
  // scroll event, and a fixed one with the frame in a window that has shown the frame off the
  // glass. Hidden at once after 8 px of the finger's travel; final lift arms the rest check.
  const lift_drag = e => {
    if (!lift.from) return
    if (lift.state != 'placed' && !(lift.state == '' && lift.prone)) return
    const t = e.touches[0]
    if (!(Math.hypot(t.clientX - lift.from[0], t.clientY - lift.from[1]) >= 8)) return
    if (lift.state == '' && !lift_on()) return
    if (lift.state == '') lift.up = false
    if (glass_press?.button && !glass_press.up) {
      glass_press.button = null
      glass_press.dragged = true
    }
    lift_away_hold()
  }
  // The keys' row under a dragging finger: hidden once per drag after 8 px of travel that began
  // off the row, unless another contact holds a key; final lift arms the rest check.
  const aside_drag = e => {
    if (!aside.from || keys.hidden || aside.hidden) return
    if (key_live.size) return
    const t = e.touches[0]
    if (!(Math.hypot(t.clientX - aside.from[0], t.clientY - aside.from[1]) >= 8)) return
    aside_slide(true)
  }
  const page_drag = e => {
    if (self.disposed || made_by_code(e)) return
    const n = e?.touches?.length ?? 0
    if (n !== 1) {
      if (n > 1) {
        lift.from = null
        aside.from = null
      }
      return
    }
    jump_rec_drag(e) // preview only
    aside_drag(e)
  }
  // Defer both page-mode scroll listeners out of scroll dispatch (one coalesced macrotask):
  // the app's onScroll() writes header button padding in the same window scroll dispatch, and
  // WebKit loses native scroll anchoring if a later listener reads layout-forcing viewport or
  // root geometry (scrollY, visualViewport.*, clientWidth/clientHeight) there.
  let page_scroll_timer = null
  let page_scroll_visual = false
  const page_scroll_cancel = () => {
    clearTimeout(page_scroll_timer)
    page_scroll_timer = null
    page_scroll_visual = false
  }
  const page_scroll_flush = () => {
    const visual = page_scroll_visual
    page_scroll_cancel()
    delete document.documentElement.dataset.keyButtonsMoving // preview look 18
    if (self.disposed) return
    record_scrolled(visual) // preview only
    if (visual) {
      if (keys.hidden && aside_probe()) return
      lift_moved()
      aside_slide()
    } else {
      lift_moved()
    }
  }
  const page_scroll_defer = visual => {
    if (self.disposed) return
    if (visual) page_scroll_visual = true
    if (page_scroll_timer != null) return
    page_scroll_timer = setTimeout(page_scroll_flush, 0)
    page_scroll_timer?.unref?.()
  }
  const page_vscroll = () => page_scroll_defer(true)
  // PREVIEW LOOK 18: a placed toolbar is a piece of the page, so a scroll that the app makes itself (a
  // tag, an arrow) carries it along until the deferred pass hides it. The owner (2026-12-21): "flickers
  // in wrong position momentarily ... then jumps to correct position", and "this actually seems to happen
  // in other programmatic scrolls like navigating to children via tags or arrows". It is hidden within
  // the scroll's own dispatch by ONE attribute write; nothing is read here (a read in this dispatch costs
  // WebKit its place-keeping), and the deferred pass, which decides as before, takes the mark off
  const page_wscroll = () => {
    if (!self.disposed && lift.state == 'placed') document.documentElement.dataset.keyButtonsMoving = ''
    page_scroll_defer(false)
  }
  // Hide a placed or eligible prone-fixed toolbar synchronously BEFORE a Page jump
  // (`mindpage-jump`, scroller `scrollTo`, or history/hash navigation) applies, without
  // disturbing an active touch or toolbar button press (actual scroll movement still cancels
  // via `lift_moved` / `lift_drag`). Zero geometry reads; arms the 250 ms rest check
  // unconditionally on hiding so a no-op jump always returns cleanly.
  const lift_jump = () => {
    if (self.disposed || page_touching || (glass_press?.button && !glass_press.up)) return
    if (lift.state != 'placed' && !(lift.state == '' && lift.prone && lift.fixedEligible && !lift_block())) return
    page_later(lift, [])
    lift_set('away')
    lift.seen = null
    page_arm(lift, 250, lift_check)
  }
  let jump_wrap = null
  const jump_start = () => {
    const scroller = window._scroller?.() ?? document.scrollingElement ?? document.documentElement
    if (!scroller || typeof scroller.scrollTo != 'function') return
    const had = Object.prototype.hasOwnProperty.call(scroller, 'scrollTo')
    const prev = scroller.scrollTo
    const wrapped = function (...args) {
      if (!self.disposed) jump_rec_jump('wrap') // preview only
      return prev.apply(this, args)
    }
    try {
      scroller.scrollTo = wrapped
      jump_wrap = { obj: scroller, had, prev, wrapped }
    } catch {}
  }
  const jump_stop = () => {
    const w = jump_wrap
    jump_wrap = null
    if (!w) return
    try {
      if (w.obj.scrollTo === w.wrapped) {
        if (w.had) w.obj.scrollTo = w.prev
        else delete w.obj.scrollTo
      }
    } catch {}
  }
  const page_resized = () => {
    lift.up = false
    lift_moved()
    aside_sized()
  }
  const page_cap = { capture: true, passive: true }
  const page_listeners = [
    [viewport, 'scroll', page_vscroll],
    [viewport, 'resize', page_resized],
    [window, 'scroll', page_wscroll, { passive: true }],
    [window, 'resize', page_resized],
    [window, 'orientationchange', page_resized],
    [window, 'pageshow', lift_moved],
    [window, 'popstate', () => jump_rec_jump('pop')], // preview only
    [window, 'hashchange', () => jump_rec_jump('hash')], // preview only
    [window, KEY_BUTTONS_JUMP_EVENT, () => jump_rec_jump('ev')], // preview only
    [document, 'visibilitychange', lift_moved],
    [document, 'focusin', lift_moved, true],
    [document, 'focusout', lift_moved, true],
    [document, 'touchstart', page_touch, page_cap],
    [document, 'touchend', page_touch, page_cap],
    [document, 'touchcancel', page_touch, page_cap],
    [document, 'touchmove', page_drag, page_cap],
  ]
  const page_stop = () => {
    if (!page_mode) return
    record_stop() // preview only
    jump_rec_stop() // preview only
    jump_stop()
    for (const [el, type, fn, opt] of page_listeners) el?.removeEventListener?.(type, fn, opt)
    page_scroll_cancel()
    delete document.documentElement.dataset.keyButtonsMoving // preview look 18
    aside_clear()
    page_later(aside, [])
    clearTimeout(lift.back)
    lift.back = null
    lift.bad = null
    lift.from = null
    aside.from = null
    lift.prone = false
    lift.up = false
    lift_watch(false)
    try {
      lift_fixed()
      document.documentElement.style?.removeProperty?.('--key-buttons-lift')
    } catch {}
  }
  // PREVIEW ONLY, NOT FOR LANDING: what the toolbar and the keys' row did on this device, written
  // for reading the owner's phone (at most 16 and 6 lines per load). It looks from outside (the
  // root's attribute and style, the pieces' rectangles) and changes nothing of the mechanisms
  // above. It reads nothing inside a scroll dispatch: what it notes of a scroll is noted from
  // the mechanisms' own deferred pass (`record_scrolled`), and `page_stop` ends it.
  const record = { bar: 0, last: null, by: '', keys: 0, sized: null, timers: new Set(), seen: null, view: 0, by_resize: {}, by_scroll: {}, by_resize_at: {}, by_scroll_at: {} }
  const record_n = x => (typeof x == 'number' && Number.isFinite(x) ? Math.round(x * 10) / 10 : 'x')
  const record_drop = t => {
    if (t == null) return
    clearTimeout(t)
    record.timers.delete(t)
  }
  const record_later = (ms, run) => {
    const t = setTimeout(() => {
      record.timers.delete(t)
      if (self.disposed) return
      try {
        run()
      } catch {}
    }, ms)
    t?.unref?.()
    record.timers.add(t)
    return t
  }
  const record_stop = () => {
    for (const t of record.timers) clearTimeout(t)
    record.timers.clear()
    record.seen?.disconnect()
    record.seen = null
  }
  // one line at each change of the toolbar's state, and one at each correction of a placed one
  // (read off the root's attribute and property as they change: no timer of its own)
  const record_bar = () => {
    if (self.disposed || record.bar >= 16) return
    const root = document.documentElement
    const state = root.dataset.keyButtonsLift ?? 'fixed'
    const by = root.style.getPropertyValue('--key-buttons-lift') || '-'
    const fix = state === record.last && state == 'placed' && by !== record.by
    if (state === record.last && !fix) return
    record.last = state
    record.by = by
    record.bar++
    const r = bar.getBoundingClientRect()
    console.warn(
      `kb-bar ${fix ? 'fix' : state} p=${record_n(viewport?.offsetTop)} pt=${record_n(viewport?.pageTop)} by=${by} ` +
        `bar=${record_n(r.top)}..${record_n(r.bottom)} in=${record_n(window.innerWidth)}x${record_n(window.innerHeight)} vv=${record_n(viewport?.height)} sh=${record_n(root.scrollHeight)} row=${self.shown} sc=${record_n((viewport?.scale ?? 1) * 100)} vw=${record_n(viewport?.width)}`
    )
  }
  // the view's own events: when the last one came, and the view's height with the keys' row
  // shown, by width, as a resize and as a scroll last gave it. A resize is read at once (as the
  // mechanisms do); a scroll is noted after its dispatch, from their deferred pass
  const record_view = scrolled => {
    if (self.disposed || !viewport) return
    const now = Date.now()
    record.view = now
    if (self.shown != 'keyboard') return
    const w = Math.round(viewport.width)
    const by = scrolled ? record.by_scroll : record.by_resize
    const at = scrolled ? record.by_scroll_at : record.by_resize_at
    by[w] = Math.round(viewport.height)
    at[w] = now
  }
  const record_resized = () => record_view(false)
  const record_scrolled = visual => {
    if (visual) record_view(true)
  }
  // the keys' row a moment after a resize or a rotation (the fault that is still open): where it
  // stands and whether it is hidden just then, the place written for it, what the view says, how
  // long ago the view last said anything, what it said with the row shown at this width before,
  // the items' zoom, and the focused textarea's scroll, visibility and place (for the caret and
  // for a field that a rotation takes out of view): numbers only, nothing of any text
  const record_keys = () => {
    // one line per burst of resize events
    record_drop(record.sized)
    record.sized = record_later(1400, () => {
      record.sized = null
      if (record.keys >= 6 || self.shown != 'keyboard') return
      record.keys++
      const now = Date.now()
      const r = keys.getBoundingClientRect()
      const w = Math.round(viewport?.width ?? 0)
      const ra = record.by_resize_at[w] != null ? Math.max(0, now - record.by_resize_at[w]) : '-'
      const sa = record.by_scroll_at[w] != null ? Math.max(0, now - record.by_scroll_at[w]) : '-'
      const field = document.activeElement?.tagName == 'TEXTAREA' ? document.activeElement : null
      const place = field?.getBoundingClientRect()
      const told = field
        ? `${record_n(field.scrollTop)}:${getComputedStyle(field).visibility == 'visible' ? 'v' : 'h'}:${record_n(place.top)}..${record_n(place.bottom)}`
        : '-'
      console.warn(
        `kb-keys late in=${record_n(window.innerWidth)}x${record_n(window.innerHeight)} vv=${record_n(viewport?.width)}x${record_n(viewport?.height)}+${record_n(viewport?.offsetTop)}/${record_n(viewport?.pageTop)} ` +
          `row=${record_n(r.top)}..${record_n(r.bottom)} an=${record_n(window.screen?.orientation?.angle)} top=${record_n(parseFloat(keys.style.top))} sy=${record_n(window.scrollY)} ` +
          `ev=${record.view ? now - record.view : 'x'} mem=${record_n(record.by_resize[w])}/${record_n(record.by_scroll[w])} mema=${ra}/${sa} tall=${record_n(self.tallest?.[w])} ` +
          `hid=${aside.hidden ? 1 : 0} zm=${record_n(parseFloat(document.querySelector('.items')?.style.zoom || '1'))} ta=${told}`
      )
    })
  }
  if (page_mode) {
    page_listeners.push([window, 'resize', record_keys], [window, 'orientationchange', record_keys], [viewport, 'resize', record_resized])
    if (typeof MutationObserver == 'function') {
      record.seen = new MutationObserver(() => record_bar())
      record.seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-key-buttons-lift', 'style'] })
    }
  }
  // PREVIEW ONLY, NOT FOR LANDING: the owner's note of 2026-12-21 on the split view. A window that
  // loses the app's focus to the other window takes the focus off its text input (the app's own
  // step), "but sometimes fails to remove the keyboard". What this window reads at such a defocus
  // and shortly after, as numbers: two lines for each, at most six defocuses per load. A defocus
  // within 700 ms of a touch in this window is the owner's own and is left out. It reads the two
  // heights only, outside any scroll dispatch, and changes nothing. It is called from the item's own
  // focusout handler (`left`), so the page gets no second listener for that event.
  const blur_rec = { n: 0, m: 0, touch: 0, store: 0, timers: new Set() }
  const blur_rec_heights = () => `${Math.round(window.innerHeight)}/${viewport ? Math.round(viewport.height) : 'x'}`
  const blur_rec_focus = () => (document.hasFocus?.() ? 1 : 0)
  // (a touch that begins more than three seconds after the last one in this window also writes one line, at
  // most six per load: whether the window has the system's focus at that moment, what has the focus in
  // it then and 0.4 seconds later, and whether the touch began on a text field. A text field that has the
  // focus afterwards without a touch on one was brought back by the app. The owner, same day: "in all
  // cases the focus is back on the text box as soon as i scroll in its window")
  const blur_rec_kind = () => {
    const active = document.activeElement
    return !active || active == document.body ? 'b' : active.tagName == 'TEXTAREA' ? 't' : 'o'
  }
  const blur_rec_touch = e => {
    if (e?.isTrusted === false) return
    const now = Date.now()
    try {
      if (!self.disposed && blur_rec.m < 6 && blur_rec.touch && now - blur_rec.touch > 3000) {
        const on = e?.target?.tagName == 'TEXTAREA' || e?.target?.tagName == 'INPUT' ? 1 : 0
        const head = `kb-touch ${++blur_rec.m} gap=${now - blur_rec.touch} on=${on} hf=${blur_rec_focus()} ae=${blur_rec_kind()} h=${blur_rec_heights()}`
        const timer = setTimeout(() => {
          blur_rec.timers.delete(timer)
          if (self.disposed) return
          try {
            console.warn(`${head} then=${blur_rec_kind()}:${blur_rec_heights()}`)
          } catch {}
        }, 400)
        timer?.unref?.()
        blur_rec.timers.add(timer)
      }
    } catch {}
    blur_rec.touch = now
  }
  const blur_rec_store = () => {
    blur_rec.store = Date.now()
  }
  const blur_rec_out = e => {
    try {
      if (self.disposed || blur_rec.n >= 6 || e?.isTrusted === false || e?.relatedTarget) return
      const field = e?.target
      if (field?.tagName != 'TEXTAREA' || typeof field.id != 'string' || !field.id.startsWith('textarea-')) return
      const now = Date.now()
      const touched = blur_rec.touch ? now - blur_rec.touch : -1
      if (touched >= 0 && touched < 700) return
      const n = ++blur_rec.n
      const stored = blur_rec.store ? now - blur_rec.store : -1
      const seen = document.visibilityState == 'visible' ? 1 : 0
      console.warn(`kb-blur ${n} t=${touched} st=${stored} hf=${blur_rec_focus()} vis=${seen} h=${blur_rec_heights()} row=${self.shown ?? 'none'}`)
      const later = []
      for (const ms of [400, 1500, 4000]) {
        const timer = setTimeout(() => {
          blur_rec.timers.delete(timer)
          if (self.disposed) return
          const active = document.activeElement
          const kind = !active || active == document.body ? 'b' : active.tagName == 'TEXTAREA' ? 't' : 'o'
          later.push(`${ms}:${kind}${blur_rec_focus()}:${blur_rec_heights()}`)
          if (ms == 4000) console.warn(`kb-blur+ ${n} ${later.join(' ')}`)
        }, ms)
        timer?.unref?.()
        blur_rec.timers.add(timer)
      }
    } catch {} // (a recorder must never stop the handler that calls it)
  }
  const blur_rec_stop = () => {
    for (const timer of blur_rec.timers) clearTimeout(timer)
    blur_rec.timers.clear()
    document.removeEventListener?.('touchstart', blur_rec_touch, true)
    window.removeEventListener?.('storage', blur_rec_store, true)
  }
  if (key_buttons_device(window)) {
    document.addEventListener?.('touchstart', blur_rec_touch, { capture: true, passive: true })
    window.addEventListener?.('storage', blur_rec_store, true) // (capturing: ahead of the app's own handler, which may defocus within it)
  }
  // PREVIEW ONLY, NOT FOR LANDING: timed jump and drag decision recorder for the next phone
  // trial (at most 16 lines per load, lower-case fixed words and numbers only). Wraps jump
  // and drag entry without altering lift logic or reading geometry during dispatch, and
  // flushes queued lines asynchronously outside dispatch via a microtask (never a timer).
  const JUMP_REC_MAX = 16
  const jump_rec = { n: 0, q: [], pending: false, drag: null, t0: key_buttons_now() }
  const jump_rec_flush = () => {
    jump_rec.pending = false
    if (self.disposed || !jump_rec.q.length) {
      jump_rec.q.length = 0
      return
    }
    const batch = jump_rec.q.splice(0)
    for (const line of batch) {
      try {
        console.warn?.(line)
      } catch {}
    }
  }
  const jump_rec_push = line => {
    if (self.disposed || jump_rec.n >= JUMP_REC_MAX) return
    jump_rec.n++
    jump_rec.q.push(line)
    if (jump_rec.pending) return
    jump_rec.pending = true
    try {
      if (typeof queueMicrotask == 'function') queueMicrotask(jump_rec_flush)
      else Promise.resolve().then(jump_rec_flush)
    } catch {
      jump_rec.pending = false
    }
  }
  const jump_rec_stop = () => {
    jump_rec.pending = false
    jump_rec.q.length = 0
    jump_rec.drag = null
  }
  const jump_rec_ms = () => Math.max(0, Math.round(key_buttons_now() - jump_rec.t0))
  const jump_rec_row = () => (self.shown == 'main' ? 'main' : self.shown == 'keyboard' ? 'keyboard' : 'none')
  const jump_rec_jump = src => {
    if (self.disposed) return
    const prev = lift.state
    const st = prev || 'fixed'
    const pr = lift.prone ? 1 : 0
    const el = lift.fixedEligible ? 1 : 0
    const tc = page_touching ? 1 : 0
    const gp = glass_press?.button && !glass_press.up ? 1 : 0
    const ps = self.pill_sheet ? 1 : 0
    const row = jump_rec_row()
    const t = jump_rec_ms()
    lift_jump()
    const hid = prev != 'away' && lift.state == 'away'
    let why = ''
    if (!hid) {
      if (tc) why = 'touch'
      else if (gp) why = 'press'
      else if (prev == 'away') why = 'away'
      else if (prev == '' && !pr) why = 'noprone'
      else if (prev == '' && !el) why = 'noelig'
      else why = 'block'
    }
    jump_rec_push(
      `kb-jump t=${t} src=${src} act=${hid ? 'hide' : 'skip'}${why ? ` why=${why}` : ''} st=${st} pr=${pr} el=${el} tc=${tc} gp=${gp} ps=${ps} row=${row}`
    )
  }
  const jump_rec_drag = e => {
    if (self.disposed) return
    const from = lift.from
    const t0 = e?.touches?.[0]
    const moved = !!from && !!t0 && Math.hypot(t0.clientX - from[0], t0.clientY - from[1]) >= 8
    const fresh = moved && jump_rec.drag !== from
    const prev = lift.state
    const st = prev || 'fixed'
    const pr = lift.prone ? 1 : 0
    const el = lift.fixedEligible ? 1 : 0
    const tc = page_touching ? 1 : 0
    const gp = glass_press?.button && !glass_press.up ? 1 : 0
    const ps = self.pill_sheet ? 1 : 0
    const row = jump_rec_row()
    const t = jump_rec_ms()
    lift_drag(e)
    if (!fresh) return
    jump_rec.drag = from
    const hid = prev != 'away' && lift.state == 'away'
    let why = ''
    if (!hid) {
      if (prev == 'away') why = 'away'
      else if (prev == '' && !pr) why = 'noprone'
      else why = 'off'
    }
    jump_rec_push(
      `kb-jump t=${t} src=drag act=${hid ? 'hide' : 'skip'}${why ? ` why=${why}` : ''} st=${st} pr=${pr} el=${el} tc=${tc} gp=${gp} ps=${ps} row=${row}`
    )
  }
  // PREVIEW ONLY, NOT FOR LANDING: turn-rule state recorder for the next phone trial
  // (active only while opted in via `/_keys turn on`; deduplicated, capped separately at
  // 24 lines per enable with a truncation marker, independent of the 8 kb-turn verdicts,
  // flushed outside dispatch via one pending timer, cancelled on dispose in both layouts).
  const ROT_REC_MAX = 24
  const rot_rec = { n: 0, q: [], timer: null, last: '', truncated: false, field: null, stay: 0, elig: null, ref_seen: false, rearm_seen: false, dep_w: null, rej_w: false, rej_s: false }
  const rot_rec_on = () => !self.disposed && key_buttons_turn_on() && !rot_rec.truncated
  const rot_rec_num = x => (typeof x == 'number' && Number.isFinite(x) ? String(Math.round(x)) : '-')
  const rot_rec_bit = v => (v == null ? '-' : v ? '1' : '0')
  const rot_rec_ms = () => Math.max(0, Math.round(key_buttons_now()))
  const rot_rec_clear_turn = () => {
    rot_rec.ref_seen = false
    rot_rec.rearm_seen = false
    rot_rec.dep_w = null
    rot_rec.rej_w = false
    rot_rec.rej_s = false
  }
  const rot_rec_depart = w => {
    rot_rec.ref_seen = false
    rot_rec.rearm_seen = false
    rot_rec.dep_w = typeof w == 'number' && Number.isFinite(w) ? Math.round(w) : null
    rot_rec.rej_w = false
    rot_rec.rej_s = false
  }
  const rot_rec_kind = f =>
    !f
      ? 0
      : f.tagName == 'TEXTAREA' && typeof f.id == 'string' && f.id == 'textarea-mindbox'
        ? 1
        : f.tagName == 'TEXTAREA' && typeof f.id == 'string' && f.id.startsWith('textarea-')
          ? 2
          : 3
  const rot_rec_touch_field = f => {
    if (f !== rot_rec.field) {
      rot_rec.field = f
      rot_rec.stay++
    }
  }
  const rot_rec_ev = e => {
    if (e?.type) {
      const clean = String(e.type).toLowerCase().replace(/[^a-z0-9_-]/g, '')
      return clean || 'ev'
    }
    return self.disposed ? 'dispose' : document.visibilityState == 'hidden' ? 'hide' : 'manual'
  }
  const rot_rec_flush = () => {
    rot_rec.timer = null
    if (self.disposed || !rot_rec.q.length) {
      rot_rec.q.length = 0
      return
    }
    const batch = rot_rec.q.splice(0)
    for (const line of batch) {
      try {
        console.warn?.(line)
      } catch {}
    }
  }
  const rot_rec_push = (head, rest, t) => {
    if (self.disposed || !key_buttons_turn_on() || rot_rec.truncated) return
    const key = `${head} ${rest}`
    if (key === rot_rec.last) return
    rot_rec.last = key
    if (rot_rec.n >= ROT_REC_MAX - 1) {
      rot_rec.truncated = true
      rot_rec.n++
      rot_rec.q.push(`kb-rot trunc t=${t} cap=${ROT_REC_MAX}`)
    } else {
      rot_rec.n++
      rot_rec.q.push(`${head} t=${t} ${rest}`)
    }
    if (rot_rec.timer == null) {
      try {
        rot_rec.timer = setTimeout(rot_rec_flush, 0)
        rot_rec.timer?.unref?.()
      } catch {
        rot_rec.timer = null
      }
    }
  }
  const rot_rec_stop = () => {
    if (rot_rec.timer != null) {
      clearTimeout(rot_rec.timer)
      rot_rec.timer = null
    }
    rot_rec.q.length = 0
  }
  const rot_rec_log = (reason, s0, s1, info = {}) => {
    if (!rot_rec_on()) return
    const now_t = key_buttons_now()
    const t = Math.max(0, Math.round(now_t))
    const f = 'field' in info ? info.field : turn.field
    rot_rec_touch_field(f)
    const ref_w = 'ref_w' in info ? info.ref_w : turn.w
    const ref_h = 'ref_h' in info ? info.ref_h : turn.h
    const back_at = 'back_at' in info ? info.back_at : turn.back_at
    const w = 'w' in info ? info.w : null
    const vh = 'vh' in info ? info.vh : null
    const scale_ok = 'scale_ok' in info ? info.scale_ok : null
    const short_ok = 'short_ok' in info ? info.short_ok : null
    const up = 'up' in info ? info.up : self.keyboard_up
    const row = 'row' in info ? info.row : self.shown == 'keyboard'
    const done = 'done' in info ? info.done : turn.done
    const press = 'press' in info ? info.press : turn_pressing()
    const comp = !!(f && composing.has(f))
    const hidden = document.visibilityState == 'hidden'
    const age = back_at != null ? String(Math.max(0, Math.round(now_t - back_at))) : '-'
    const ok = `${rot_rec_bit(scale_ok)}/${rot_rec_bit(short_ok)}/${rot_rec_bit(up)}/${rot_rec_bit(row)}`
    const veto = `${done ? 1 : 0}/${press ? 1 : 0}/${comp ? 1 : 0}/${hidden ? 1 : 0}`
    const extra = 'fm' in info ? ` fm=${info.fm ? 1 : 0}` : ''
    rot_rec_push(
      `kb-rot ${reason}`,
      `s=${s0}/${s1} g=${turn.id} f=${rot_rec.stay}/${rot_rec_kind(f)} ref=${rot_rec_num(ref_w)}/${rot_rec_num(ref_h)} now=${rot_rec_num(w)}/${rot_rec_num(vh)} age=${age} ok=${ok} veto=${veto}${extra}`,
      t
    )
  }
  const rot_rec_row = () => {
    if (!rot_rec_on()) return
    rot_rec_push('kb-rot row', `keys=${keys.hidden ? 1 : 0} aside=${aside.hidden ? 1 : 0}`, rot_rec_ms())
  }
  const rot_rec_enable = () => {
    rot_rec_stop()
    rot_rec.n = 0
    rot_rec.truncated = false
    rot_rec.last = ''
    rot_rec_clear_turn()
    rot_rec_log('enable', turn.stage, turn.stage)
  }
  const look = () => self.show()
  const comp_start = e => {
    turn_stop(e)
    if (e?.target) composing.add(e.target)
  }
  const comp_end = e => {
    if (e?.target && e.target !== document) composing.delete(e.target)
    else composing.clear()
  }
  const left = e => {
    if (!turn.busy) blur_rec_out(e) // preview only
    key_drop_editor(e?.target)
    comp_end(e)
    if (!turn.busy) turn_stop(e) // a focus that leaves by anything but the round trip itself
    later('key_buttons_focus', look, KEY_BUTTONS_FOCUS_MS)
  }
  window.addEventListener?.('resize', look)
  viewport?.addEventListener('resize', look)
  if (page_mode) {
    aside.at = aside_at()
    for (const [el, type, fn, opt] of page_listeners) el?.addEventListener?.(type, fn, opt)
    jump_start()
  } else {
    viewport?.addEventListener('scroll', look)
  }
  device?.addEventListener?.('change', look)
  document.addEventListener('focusin', look, true)
  document.addEventListener('focusout', left, true)
  document.addEventListener('compositionstart', comp_start, true)
  document.addEventListener('compositionend', comp_end, true)
  document.addEventListener('input', turn_stop, true)
  document.addEventListener('blur', comp_end, true)

  // reject presses/clicks on visible frosted glass by where each press STARTS (the first of
  // pointerdown, touchstart or mousedown of a gesture), while letting the item's own buttons and
  // the #vault sparkle (each by its bounding rectangle AND as the event's target: a touch that the
  // browser adjusts onto one from the gap beside it is a press on the glass, and a button behind
  // an open menu does not claim the menu's press), the sparkle's backdrop and menu (by target),
  // modals and all native scrolling work as before
  const glass_point = e => {
    // read changedTouches before touches so a second finger's touchstart uses that finger's
    // coordinates rather than the earlier finger that is still held down
    const t = e.changedTouches?.[0] ?? e.touches?.[0] ?? e
    return typeof t?.clientX == 'number' && typeof t?.clientY == 'number' ? [t.clientX, t.clientY] : null
  }
  const inside = (b, x, y) => {
    const r = b.getBoundingClientRect?.()
    return !!r && r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }
  const own_buttons = () => {
    const buttons = []
    if (!reloader.hidden) buttons.push(reloader)
    if (!resetter.hidden) buttons.push(resetter)
    if (!pill.hidden) buttons.push(pill)
    for (const g of [bar, keys, nav_strip, guests]) if (!g.hidden) for (const b of g.children) if (!b.hidden) buttons.push(b)
    return buttons
  }
  // check event target before measuring rectangles so unrelated presses read zero boxes
  const own_target_button = target => {
    for (const b of own_buttons()) if (target === b || b.contains?.(target)) return b
    return null
  }
  const own_button_hit = (target, pt) => {
    const b = own_target_button(target)
    return b && pt && inside(b, pt[0], pt[1]) ? b : null
  }
  const glass_start = (e, source, touch) => {
    if (!self.disposed && page_mode && page_scroll_timer != null && !(lift.state == 'away' && !keys.contains(e.target))) {
      page_scroll_flush()
    }
    if (self.disposed || window._modal_visible?.() || (page_mode && lift_overlay())) {
      if (!self.disposed && page_mode) lift_moved()
      return { source, touch, rejected: false, button: null, mouse_seen: source == 'mouse', up: false }
    }
    // the bar is away (`stand`, below) or hidden by page lift: nothing of it is on the page, so
    // the press has neither its glass nor a button under it, and is the page's (kept independent).
    // The keyboard row stays interactive while the main toolbar is away during typing.
    const lift_away = page_mode && lift.state == 'away' && !keys.contains(e.target)
    if (self.away || lift_away) {
      const now = key_buttons_now()
      return {
        source,
        touch,
        rejected: false,
        button: null,
        mouse_seen: source == 'mouse',
        up: false,
        away: self.away ? now : null,
        lift_away: lift_away ? now : null,
      }
    }
    const pt = glass_point(e)
    const button = own_button_hit(e.target, pt)
    let rejected = false
    if (pt && !button && !backdrop.hidden && self.bg_mode) {
      const el = e.target?.closest ? e.target : e.target?.parentElement
      const sparkle = el?.closest?.('.vault-sparkle')
      if (!KEY_BUTTONS_OWN_OVERLAY.some(sel => el?.closest?.(sel)) && !(sparkle && inside(sparkle, pt[0], pt[1]))) {
        const right_shown = self.bg_mode == 'desktop-split' && !!document.querySelector?.('body > .vault-sparkle:not([hidden])')
        const pr = page_mode ? backdrop_pane.getBoundingClientRect?.() : null
        const vh = pr ? (pr.height > 0 ? pr.bottom : null) : window.innerHeight
        if (vh != null) rejected = key_buttons_in_glass(pt[0], pt[1], window.innerWidth, vh, self.bg_mode, right_shown, KEY_BUTTONS_LOOK, self.guest_count, self.guest_floor, self.guest_split, self.pill_on)
      }
    }
    return { source, touch, rejected, button, mouse_seen: source == 'mouse', up: false, dragged: false }
  }
  const glass_pointerdown = e => {
    if (self.disposed || made_by_code(e)) return
    turn_pointers.add(key_pid(e))
    turn_stop(e)
    key_down(e, 'pointer', e.pointerType == 'touch')
    if (e.isPrimary === false) {
      if (glass_press?.rejected) e.stopPropagation()
      return
    }
    glass_press = glass_start(e, 'pointer', e.pointerType == 'touch')
    if (glass_press.rejected) e.stopPropagation()
  }
  const glass_touch = e => {
    if (self.disposed || made_by_code(e)) return
    turn_stop(e)
    if (e.type == 'touchstart') {
      key_down(e, 'touch', true)
      const same_pointer = glass_press && glass_press.source == 'pointer' && glass_press.touch && !glass_press.up
      const extra_finger = e.touches && e.touches.length > 1 && glass_press && !glass_press.up
      if (!same_pointer && !extra_finger) glass_press = glass_start(e, 'touch', true)
      if (glass_press?.rejected) e.stopPropagation()
    } else {
      if (page_mode && page_scroll_timer != null) page_scroll_flush()
      key_last_touch_at = key_buttons_now()
      key_up(e)
      if (glass_press?.rejected && !(e.target === keys || keys.contains?.(e.target))) e.stopPropagation()
      const was_away = !!glass_press?.lift_away
      if (glass_press && (!e.touches || e.touches.length == 0)) glass_press.up = true
      if (was_away && glass_press?.up) lift_released(false)
    }
  }
  const glass_block = e => {
    if (self.disposed || made_by_code(e)) return
    if (e.type == 'mousedown') {
      turn_stop(e)
      key_down(e, 'mouse', false)
      const same_gesture =
        glass_press &&
        !glass_press.mouse_seen &&
        (glass_press.touch || (glass_press.source == 'pointer' && !glass_press.up))
      if (same_gesture) {
        glass_press.mouse_seen = true
      } else {
        glass_press = glass_start(e, 'mouse', false)
      }
    } else if (e.type == 'contextmenu') {
      key_clear(3)
    } else if (e.type == 'click' && e.detail === 0 && !e.pointerType) {
      return
    }
    if (!glass_press?.rejected) return
    // a tap that began on the bare glass beside a button, and that the browser hands to that
    // button: it is stopped here, before the button could say that it was not taken, so it is said
    // here (the review, 2026-11-24). A click alone: a scroll over the glass makes none
    if (e.type == 'click') {
      const hit = own_buttons().find(b => b === e.target || b.contains?.(e.target))
      if (hit) key_buttons_dropped(hit.dataset.pill ?? hit.dataset.guest ?? hit.dataset.key ?? hit.dataset.keyButtons ?? 'a button', 'it began on the glass beside the button')
    }
    e.preventDefault()
    e.stopPropagation()
  }
  const glass_reset = e => {
    if (self.disposed || made_by_code(e)) return
    if (e.type == 'pointerup' || e.type == 'pointercancel') turn_pointers.delete(key_pid(e))
    else if (e.type == 'touchcancel') turn_stop(e)
    if (page_mode && page_scroll_timer != null) page_scroll_flush()
    const was_away = !!glass_press?.lift_away
    if (e.type == 'pointerup') {
      key_up(e)
      if (e.isPrimary !== false && glass_press?.source == 'pointer') glass_press.up = true
    } else {
      key_cancel(e)
      if (e.type == 'touchcancel' || e.isPrimary !== false) {
        glass_press =
          page_mode && (glass_press?.button || glass_press?.dragged)
            ? { ...glass_press, rejected: false, button: null, lift_away: null, up: true }
            : null
      }
    }
    if (was_away && (!glass_press || glass_press.up)) lift_released(e.type != 'pointerup')
  }
  for (const type of KEY_BUTTONS_GLASS_BLOCK) document.addEventListener(type, glass_block, true)
  for (const type of KEY_BUTTONS_GLASS_STOP) document.addEventListener(type, glass_pointerdown, true)
  for (const type of KEY_BUTTONS_GLASS_PASSIVE) document.addEventListener(type, glass_touch, { capture: true, passive: true })
  for (const type of KEY_BUTTONS_GLASS_RESET) document.addEventListener(type, glass_reset, { capture: true, passive: true })

  // DIAGNOSTICS: the page's own clock. A tick that comes a second or more late, the page in front before
  // and after it, is a page that did not respond for that long (a tap made meanwhile waits as long)
  const in_front = () => document.visibilityState == 'visible'
  // A WINDOW BESIDE THE ONE WITH THE FOCUS SHOWS NO BAR (the stylesheet, at key_buttons_css).
  // The app says whether a window has the focus: window._focused, the state by which it dims
  // its list (an app without it shows the bar always).
  // - IT GOES ONLY WHERE ANOTHER WINDOW OF THE APP GOT THE FOCUS. A window that gets the focus
  //   says so on a channel (KEY_BUTTONS_AWAY_CHANNEL), and a window without the focus that
  //   hears it takes its bar away at once; one that hears it just before its own loss
  //   (KEY_BUTTONS_AWAY_TOLD) does so at the loss. That is the switch between two windows side
  //   by side. A word heard before this window's own focus counts no more at a later loss (to
  //   the other window and back, and then away to another workspace, all within that time: the
  //   bar would go on the workspace just left; the code review of 2026-11-28). And a controller
  //   that starts in the window with the focus says so as well: a window opened beside another
  //   has the focus before its controller is there, and the other had heard nothing.
  // - A WINDOW THAT LOSES THE FOCUS TO ANYTHING ELSE KEEPS ITS BAR (the owner's choice,
  //   2026-11-28: "on gen14 switching to another app means i'm leaving the workspace so it is
  //   totally fine to keep the toolbar on"). The bar went at the window's blur at first; the
  //   owner of that: it "flickers into view (looks like it goes show->hide->show->hide->show)
  //   when switching back to workspace with app windows". What a recorder in their two windows
  //   showed that evening (Chrome on a Wayland desktop): the page of a window on a workspace
  //   that is away RUNS ON, animation frames and all, and is not hidden for it (that came five
  //   seconds later). The reading of it, an inference that a trial with a changing pixel
  //   supports: such a page runs for as long as it draws nothing new, and the first thing it
  //   does draw is not taken by the screen and is first seen at the return: the desktop's old
  //   picture (bar there), the change that waited (bar gone), the returned focus (bar back).
  //   So nothing should change the bar while the window may be away, and the page cannot tell
  //   whether it is: a count of animation frames told nothing (it ran its full
  //   second in two of five recorded switches; in the other three the frames stopped sooner,
  //   by inference where something else on the page drew). Two windows of the app on DIFFERENT
  //   workspaces still tell each other, and the one that is away then changes unseen.
  // - AND WHERE THE APP SAYS THAT A WINDOW WITH THE SYSTEM'S FOCUS IS NOT THE ONE IN USE: on a
  //   phone or a tablet the windows side by side all keep the system's focus, and the app tells
  //   them apart itself, with no blur and no focus (so no word either). There the bar goes at
  //   the next tick, as it did before this rule, and a tick brings it back.
  // - IT COMES BACK KEY_BUTTONS_AWAY_BACK AFTER THE WINDOW'S FOCUS, not at it: a press on a
  //   window without the focus gives it the focus, and its first event may come after the focus
  //   (the order on the owner's desktop is not measured); a bar that returned at the focus would
  //   then stand under that press, which was aimed at the page that showed there.
  //   It came back at the next tick, up to a fifth of a second on; the owner, 2026-11-28, of the
  //   switch between two windows, where the one bar goes at once: "a bit more flickery" (in
  //   118 recorded switches the one bar went 8 ms after the blur and the other came back 4 to
  //   194 ms after its focus, about 102 in the middle). Until that time is up nothing else brings it
  //   back either, not a tick and not another window's word (a tick 1 ms after the focus did,
  //   under the press that followed: the same review). A tick still brings it back where no
  //   focus event told (a phone), or where the time's end found a press down.
  // - AND NORMALLY NOT UNDER A PRESS that the item saw begin while it was away (glass_start marks
  //   it): the bar that returned between a press and its release would take the release, and the
  //   click would reach neither the page nor a button. The mark holds until the release is seen,
  //   and KEY_BUTTONS_AWAY_PRESS at most (a pointer still down that long, or a mouse without
  //   pointer events, whose release is not seen).
  // - THE CLASS IS WRITTEN ONLY WHERE THE STATE CHANGES: a tick in a steady state touches nothing
  //   (adding a class that is there writes the attribute again and wakes its observers).
  // - A controller that starts in a window without the focus shows no bar from its start (a page
  //   that loads there, or an update of the item beside the window in use), and at its end the
  //   class goes
  const away = () => window._focused === false
  let told = -Infinity // when another window of the app last said that it got the focus
  let back = null // the timer that brings the bar back after the window's focus
  const put = want => {
    self.away = want
    if (want) key_clear(7)
    const list = document.documentElement?.classList
    if (want) list?.add?.('key-buttons-away')
    else list?.remove?.('key-buttons-away')
    if (!want && page_mode && !self.disposed) lift_moved()
  }
  const stand = (at_once = false) => {
    const out = !self.disposed && away() // (this window is without the focus)
    if (self.away && !out) {
      const pressed = glass_press?.away != null && !glass_press.up && key_buttons_now() - glass_press.away < KEY_BUTTONS_AWAY_PRESS
      if (self.disposed || at_once === true || (back == null && !pressed)) put(false)
    } else if (!self.away && out && (at_once === true || key_buttons_now() - told < KEY_BUTTONS_AWAY_TOLD || document.hasFocus?.() === true)) put(true)
  }
  const lost = () => {
    key_clear()
    stand()
  }
  window.addEventListener?.('blur', lost)
  let channel = null
  try {
    channel = typeof BroadcastChannel == 'function' ? new BroadcastChannel(KEY_BUTTONS_AWAY_CHANNEL) : null
  } catch (e) {} // (no channel: no window hears another; a start without the focus and the phone's case still take the bar away)
  const say = () => {
    try {
      channel?.postMessage({ focus: true })
    } catch (e) {}
  }
  const got = () => {
    told = -Infinity
    say()
    if (back != null) window.clearTimeout?.(back)
    back = window.setTimeout?.(() => void ((back = null), stand()), KEY_BUTTONS_AWAY_BACK) ?? null
  }
  window.addEventListener?.('focus', got)
  if (channel)
    channel.onmessage = e => {
      if (self.disposed || e?.data?.focus !== true) return
      told = key_buttons_now()
      stand()
    }
  self.away = false
  stand(true)
  if (window._focused === true && document.hasFocus?.() === true) say()
  let tick_at = key_buttons_now()
  let tick_front = in_front()
  const tick_reset = () => {
    tick_at = key_buttons_now()
    tick_front = false
    // on hide clear held keyboard contacts (preventing stale releases after return) alongside
    // turn_stop(); on return restore the keyboard row if a hide during the wait left it hidden
    if (document.visibilityState == 'hidden') {
      key_clear(7)
      turn_stop()
    } else if (!self.disposed && self.shown == 'keyboard' && keys.hidden) {
      self.show()
    }
  } // the page hidden or shown: no measure across it
  document.addEventListener?.('visibilitychange', tick_reset)
  window.addEventListener?.('pageshow', tick_reset)
  // what the page was busy with, where the browser says: long animation frames (Chromium 123 and later)
  // where supported, else slow input events (Event Timing: Safari from 26.2, Firefox, with the
  // observer's 104 ms durationThreshold). The last 60 entries are kept, and a late tick's line names
  // what overlapped the missed stretch from `tick_at + KEY_BUTTONS_SLOW.tick` to `now`
  // (key_buttons_busy or key_buttons_busy_events). Entries for a wait are handed over a moment after it
  // ends, so the line is then written 300 ms later; without either observer it is written at once, as
  // before (the owner, 2026-11-25, of a wait of 1681 ms at a click on a name tag: "i believe i've seen
  // the same warning for delays around 2-3s before but don't recall which event caused them")
  const busy = []
  let busy_watch = null
  let busy_kind = null
  try {
    const types = typeof PerformanceObserver == 'function' ? PerformanceObserver.supportedEntryTypes : null
    const kind = types?.includes('long-animation-frame') ? 'long-animation-frame' : types?.includes('event') ? 'event' : null
    if (kind) {
      const watch = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) busy.push(entry)
        if (busy.length > 60) busy.splice(0, busy.length - 60)
      })
      watch.observe(kind == 'event' ? { type: 'event', buffered: false, durationThreshold: 104 } : { type: 'long-animation-frame', buffered: false })
      busy_watch = watch
      busy_kind = kind
    }
  } catch (e) {
    busy_watch = null
    busy_kind = null
  }
  const ticker = typeof setInterval != 'function' ? null : setInterval(() => {
    const now = key_buttons_now()
    const late = now - tick_at - KEY_BUTTONS_SLOW.tick
    if (tick_front && in_front() && late >= KEY_BUTTONS_SLOW.stuck) {
      const line = `key buttons: the page did not respond for ${Math.round(late)} ms, until ${new Date().toLocaleTimeString()}`
      const from = tick_at + KEY_BUTTONS_SLOW.tick
      if (busy_watch) {
        const explain = busy_kind == 'event' ? key_buttons_busy_events : key_buttons_busy
        const timer = setTimeout(() => { if (!self.disposed) console.warn(line + explain(busy, from, now)) }, 300)
        timer?.unref?.()
      } else {
        console.warn(line)
      }
    }
    tick_at = now
    tick_front = in_front()
    if (!self.disposed && !nav_strip.hidden && key_buttons_any_editing(window) !== self.editing) self.apply_nav()
    if (page_mode && !self.disposed && lift_block() !== lift.block) lift_moved()
    stand()
  }, KEY_BUTTONS_SLOW.tick)
  ticker?.unref?.() // (a test's process must not wait for it)

  self.dispose = () => {
    if (self.disposed) return
    self.disposed = true
    if (ticker != null) clearInterval(ticker)
    busy_watch?.disconnect?.()
    document.removeEventListener?.('visibilitychange', tick_reset)
    window.removeEventListener?.('pageshow', tick_reset)
    window.removeEventListener?.('resize', look)
    viewport?.removeEventListener('resize', look)
    if (!page_mode) viewport?.removeEventListener('scroll', look)
    page_stop()
    blur_rec_stop() // preview only
    rot_rec_stop() // preview only
    device?.removeEventListener?.('change', look)
    document.removeEventListener('focusin', look, true)
    document.removeEventListener('focusout', left, true)
    composing.clear()
    document.removeEventListener('compositionstart', comp_start, true)
    document.removeEventListener('compositionend', comp_end, true)
    document.removeEventListener('input', turn_stop, true)
    document.removeEventListener('blur', comp_end, true)
    turn_pointers.clear()
    turn_stop()
    glass_press = null
    key_clear()
    kb_rec.stop()
    for (const type of KEY_BUTTONS_GLASS_BLOCK) document.removeEventListener(type, glass_block, true)
    for (const type of KEY_BUTTONS_GLASS_STOP) document.removeEventListener(type, glass_pointerdown, true)
    for (const type of KEY_BUTTONS_GLASS_PASSIVE) document.removeEventListener(type, glass_touch, { capture: true, passive: true })
    for (const type of KEY_BUTTONS_GLASS_RESET) document.removeEventListener(type, glass_reset, { capture: true, passive: true })
    window.removeEventListener?.('blur', lost)
    window.removeEventListener?.('focus', got)
    if (back != null) window.clearTimeout?.(back)
    try {
      channel?.close()
    } catch (e) {}
    stand() // (disposed: the class goes)
    backdrop.remove()
    bar.remove()
    keys.remove()
    reloader.remove()
    resetter.remove()
    self.touch_inline = false
    self.reset_shown = false
    self.reset_spaced = false
    nav_strip.remove()
    guests.remove()
    pill.remove()
    const prev_pill = self.pill_notified
    self.pill_spec = null
    self.pill_notified = null
    self.pill_box = null
    self.pill_drawn = false
    self.pill_height = 0
    self.pill_on = false
    self.pill_sheet = false
    self.bg_pill_sheet = false
    sample_style?.remove()
    sample_style = null
    style.remove()
    if (window._key_buttons === self) {
      delete window._key_buttons_sample
      delete window._key_buttons
    }
    if ((prev_pill?.drawn || prev_pill?.keyboard) && typeof prev_pill.change == 'function') {
      try {
        prev_pill.change({ drawn: false, height: 0, glass: key_buttons_glass(KEY_BUTTONS_LOOK), layer: KEY_BUTTONS_LOOK.layer - 1, keyboard: false })
      } catch (error) {
        console.error(`key buttons: the pill's change() failed: ${error}`)
      }
    }
  }
  window._key_buttons = self
  self.guest() // a group handed over before this controller was drawn
  self.pill() // a pill handed over before this controller was drawn
  // this item's deletion: the app cancels the task of a deleted item at its next run (and of
  // a replaced controller when the next one dispatches)
  // The task also retires a controller whose code is no longer the item's: a text saved without
  // this code (its block removed, or the app's #_debug tag put on the item) runs no hook of it,
  // so nothing else would. The item's hash is read as it is NOW, through _this at each run, and
  // compared with the one this evaluation captured
  const tick = () => {
    if (self.disposed) return null
    let live
    try {
      live = _this.deephash
    } catch (e) {}
    if (live !== key_buttons_code) {
      self.dispose()
      return null
    }
    return void key_buttons_reconcile()
  }
  const task = _this.dispatch_task('key_buttons', tick, KEY_BUTTONS_TICK_MS, KEY_BUTTONS_TICK_MS)
  task._on_cancel = self.dispose
  return self
}

// the rows are drawn from the item's hooks, never from the item's render, so they show with the item
// off screen: at the page's welcome, when this item itself changes, when the box's search changes
// (_on_search), and when any item changes (_on_item_change, restarting a 150 ms wait so a burst
// is looked at once it goes quiet; carries
// #_listen so the app delivers both hooks)
function _on_welcome() {
  key_buttons_reconcile()
}

function _on_search(text) {
  const held = window._key_buttons
  if (held?.item === _this.id) held.box_changed?.(text)
}

function _on_item_change(id, label, prev_label, deleted, remote, dependency) {
  if (id == _this.id) {
    key_buttons_reconcile()
    return
  }
  if (dependency) return
  const held = window._key_buttons
  if (held?.item === _this.id) held.items_changed?.()
}

// measure by default so an ordinary resize or late drop cannot dismiss a healthy keyboard;
// closing runs only after explicit opt-in via `/_keys turn on` (page-lifetime, never stored)
function key_buttons_turn_on() {
  return typeof window != 'undefined' && window._key_buttons_turn === true
}

// stationary reference mark in the first line's left padding of the focused top box editor
// (opt-in via `/_keys sample on`, page-lifetime only, never stored, zero geometry reads,
// never touches caret-color or editor state)
const KEY_BUTTONS_SAMPLE_CSS =
  ".header .editor.focused::after { content: ''; position: absolute; left: 4px; top: 14px; width: 2px; height: 14px; background: red; pointer-events: none }"

function key_buttons_sample_on() {
  return typeof window != 'undefined' && window._key_buttons_sample === true
}

// => /_keys [turn [on|off] | sample [on|off]]
// Page-lifetime-only in-memory switches (off by default, never persisted).
function _on_command__keys(args) {
  let sub = ''
  try {
    const line = String(args ?? '').trim()
    const parts = line ? line.toLowerCase().split(/\s+/) : []
    sub = parts[0] ?? ''
    const say = msg => {
      try {
        if (typeof alert == 'function') alert(msg)
      } catch {}
    }
    if (!parts.length) {
      say(
        `keys: turn ${key_buttons_turn_on() ? 'on' : 'off (measure only)'}, sample ${key_buttons_sample_on() ? 'on' : 'off'} (use /_keys turn|sample on|off)`
      )
      return
    }
    if (parts[0] == 'turn') {
      if (parts.length == 1) {
        say(`keys turn: ${key_buttons_turn_on() ? 'on' : 'off (measure only)'} (use /_keys turn on|off)`)
        return
      }
      if (parts.length == 2 && (parts[1] == 'on' || parts[1] == 'off')) {
        const on = parts[1] == 'on'
        if (typeof window != 'undefined') window._key_buttons_turn = on
        const held = typeof window != 'undefined' ? window._key_buttons : null
        if (held?.item === _this.id) held.set_turn?.(on)
        console.warn?.(`kb-turn on=${on ? 1 : 0}`)
        say(`keys turn: ${on ? 'on' : 'off (measure only)'}`)
        return
      }
    }
    if (parts[0] == 'sample') {
      if (parts.length == 1) {
        say(`keys sample: ${key_buttons_sample_on() ? 'on' : 'off'} (use /_keys sample on|off)`)
        return
      }
      if (parts.length == 2 && (parts[1] == 'on' || parts[1] == 'off')) {
        const on = parts[1] == 'on'
        if (typeof window != 'undefined') window._key_buttons_sample = on
        const held = typeof window != 'undefined' ? window._key_buttons : null
        if (held?.item === _this.id) held.set_sample?.(on)
        say(`keys sample: ${on ? 'on' : 'off'}`)
        return
      }
    }
    say('/_keys: usage: /_keys turn|sample on|off')
    return line ? `/_keys ${line}` : '/_keys'
  } catch (e) {
    if (sub != 'sample') {
      try {
        console.warn?.('kb-turn cmd-err')
      } catch {}
    }
  }
}
