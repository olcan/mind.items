#!/usr/bin/env node
// plain-node table for the #vault item (vault.md): the row builder over the REAL `table` helper of
// util/core.js (extracted by name), so a read-only run (no worktree) renders, a stop flag or a
// bridge-reported stop shows "stopping…", a status line or an outcome is a second row of one cell
// spanning the columns, and the empty and missing listings render their notes.
// run: node external/mind.items/tests/vault_item_test.js
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const item = fs.readFileSync(path.join(__dirname, '..', 'vault.md'), 'utf8')
const block = item.match(/```js:js_removed\n([\s\S]*?)\n```/)
if (!block) throw new Error('no js block in vault.md')
const core = fs.readFileSync(path.join(__dirname, '..', 'util', 'core.js'), 'utf8')
const tableSrc = core.match(/\nfunction table\(cells, options = \{\}\) \{[\s\S]*?\n\}\n/)
if (!tableSrc) throw new Error('table helper not found in util/core.js')

let failures = 0
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ': ' + JSON.stringify(actual) + ' != ' + JSON.stringify(expected)}`)
}

const now = 1_700_000_000_000
const clock = { now }
// the listing's element: counts assignments so an unchanged rendering is seen to skip the DOM
const runs_div = { writes: 0, _html: '', get innerHTML() { return this._html }, set innerHTML(v) { this.writes++; this._html = v } }
// the logs' element: its details blocks are stubbed from the rendered data-run attributes
const fresh_logs_div = () => ({
  writes: 0, _html: '', details: [],
  get innerHTML() { return this._html },
  set innerHTML(v) { this.writes++; this._html = v; this.details = Array.from(v.matchAll(/data-run="([^"]*)"/g), m => fake_details(m[1])) },
  querySelectorAll(sel) { return sel.includes('[open]') ? this.details.filter(d => d.open) : this.details },
})
const logs_div = fresh_logs_div()
const proposals_div = { writes: 0, _html: '', get innerHTML() { return this._html }, set innerHTML(v) { this.writes++; this._html = v } }
// a details element: open state, its toggle listener (the user's click flips `open` and fires
// `toggle`, as does a programmatic assignment; synchronous here)
const fake_details = run => ({
  dataset: { run }, _open: false, listeners: [],
  get open() { return this._open },
  set open(v) { if (this._open === v) return; this._open = v; for (const fn of this.listeners) fn() },
  addEventListener(type, fn) { if (type === 'toggle') this.listeners.push(fn) },
  click() { this.open = !this.open },
})
// the app's running flag is a refcount behind a boolean getter (index.svelte `set running`)
class FakeItem {
  constructor(name, running = 0, text = '', tags = [], deps = []) { this.name = name; this.count = running; this.text = text; this.tags = tags; this.id = name + '-id'; this.deps = deps; this.hash = 1 }
  get label() { return this.name } // the case-preserving label text
  get tags_hidden() { return Array.from(this.text.matchAll(/(?:^|\s)#_([\w/-]+)/g), m => '#' + m[1].toLowerCase()) } // the app's view: the hiding underscore dropped, lowercase
  get dependencies() { return this.deps } // the ordered closure, as the fixtures declare it
  get deephash() { return this.hash }
  read() { return this.text.replace(/<!--inert-->[\s\S]*?<!--\/inert-->/g, m => '<!--inert-->' + ' '.repeat(m.length - 24) + '<!--/inert-->') } // the grammar view: an inert body opaque
  // the app's status/progress props: the status lands in innerHTML, progress is checked on set
  get status() { return this._status ?? null }
  set status(v) { this._status = v }
  get progress() { return this._progress ?? null }
  set progress(v) { if (v < 0 || v > 1) throw new Error('invalid progress ' + v); this._progress = v }
  get running() { return !!this.count }
  set running(v) { this.count += v ? 1 : -1; if (this.count < 0) throw new Error('running below zero') }
  get acting() { return this._acting ?? '' }
  set acting(v) { this._acting = v == null || v === '' ? '' : String(v) }
}
// the chat items' raw texts carry a vault route (the stubbed routing predicate below reads them)
// and open a user turn (a request): the item parses no request grammar for its marks, it checks
// the turn opener at a line start only
const routed_text = name => `${name} #_agent/vault\n<<user>> hello`
const items = { 'chat-id': new FakeItem('#chat/topic', 0, routed_text('#chat/topic'), [], ['chat-root']), 'chat2-id': new FakeItem('#chat/two', 0, routed_text('#chat/two'), [], ['chat-root']), 'busy-id': new FakeItem('#chat/busy', 1, '', [], ['chat-root']), 'web-id': new FakeItem('#chat/web', 0, '#chat/web #_agent/openai\nhello', [], ['chat-root']) }
for (const [id, item] of Object.entries(items)) item.id = id
// the helper's own dependencies, as util/core.js defines them (kept minimal and equivalent)
const env = {
  entries: Object.entries,
  keys: Object.keys,
  is_array: Array.isArray,
  is_string: x => typeof x === 'string',
  str: String,
  is_numeric: x => !isNaN(parseFloat(x)),
  array: (n, f) => Array.from({ length: n }, (_, k) => f(k)),
  apply: (a, f) => { for (let i = 0; i < a.length; i++) a[i] = f(a[i]); return a },
  _: { maxBy: (a, key) => a.reduce((x, y) => (x[key] > y[key] ? x : y)), escape: s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) },
  fatal: m => { throw new Error(m) },
  link_eval: (_item, js, text) => `[${text}](${js})`,
  _item: key => { // by id, or by UNIQUE case-insensitive name (as the app's _item(name)); 'other-id' is a deleted item
    if (items[key]) return items[key]
    const named = Object.values(items).filter(i => i.name?.toLowerCase() === String(key).toLowerCase())
    return named.length === 1 ? named[0] : null
  },
  Date: class extends Date { static now() { return clock.now } }, // the item's clock, advanced by the witness
  Math,
  Object,
  console,
  marked: { parse: s => `<parsed>${s}</parsed>` }, // the app's Markdown parser, stubbed
  window: { _grammar: { version: 2, routed: text => /#_?agent\/(vault|native)(\/|\b)/i.test(text) } }, // the app's versioned grammar capability with its routing predicate over an item's raw text, stubbed
  _items: () => Object.values(items),
  elem: s => (s === '.logs' ? logs_div.replaced ?? logs_div : s === '.proposals' ? proposals_div : s !== '.runs' || runs_div.missing ? null : runs_div.replaced ?? runs_div), // the item's own elements (util/core/item.js)
}
// the responder's own functions (chat.js: the #chat item's is_chat_item and parse_messages;
// agent/chat.js: #agent/chat's vault_routed_item), evaluated in a context of their own over the
// same fakes, and reached by the vault item through the source fakes' eval seam (the app's
// _item(ref).eval); evals counted for the cache rows
const chat_src = fs.readFileSync(path.join(__dirname, '..', 'chat.js'), 'utf8')
const agent_src = fs.readFileSync(path.join(__dirname, '..', 'agent', 'chat.js'), 'utf8')
const pick_fn = (src, name) => src.match(new RegExp(`\\nfunction ${name}\\([^\\n]*\\) \\{[\\s\\S]*?\\n\\}\\n`))[0]
const pick_arrow = (src, name) => src.match(new RegExp(`\\nconst ${name} = [\\s\\S]*?\\n\\n`))[0]
// the app's evals reachable from the chat code (a delimiter name through __eval, an agent
// block through _this.eval): recorded, and refused, so an observer that evaluates fails loudly
const evaluated = []
const refuse = code => { evaluated.push(code); throw new Error('the observer must not evaluate chat text') }
const chat_env = {
  _item: env._item, window: env.window, console,
  equal: (a, b) => JSON.stringify(a) === JSON.stringify(b), lower: x => x.toLowerCase(), defined: x => x !== undefined,
  is_string: x => typeof x === 'string', is_item: x => x instanceof FakeItem, is_plain_object: x => x !== null && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype,
  each: (a, f) => { a.forEach((x, i) => f(x, i, a)); return a }, fatal: (...m) => { throw new Error(m.join(' ')) },
  __eval: refuse, _this: { error() {}, write_log() {}, eval: refuse }, JSON,
}
const chat_ctx = vm.createContext(chat_env)
const evals = { count: 0 }
const source_item = (name, text) => Object.assign(new FakeItem(name, 0, text), { eval: code => { evals.count++; return vm.runInContext(code, chat_ctx) } })
items['chat-root'] = source_item('#chat', '#chat defines utilities for chat items\n#_util/core #_autodep')
items['agent-chat'] = source_item('#agent/chat', '#agent/chat is a generic chat agent\n#_chat')
items['chat-root'].id = 'chat-root'
items['agent-chat'].id = 'agent-chat'
// the chat root is captured at the code's load (`const _chat = _item('$id')`), so the fakes come first
vm.runInContext(chat_src.match(/^const _chat = _item\('\$id'\)\n/)[0].replace('$id', 'chat-root') + pick_arrow(chat_src, 'is_chat_item') + pick_arrow(chat_src, 'chat_parent') + chat_src.match(/\nconst _message_regex =\n[^\n]*\n/)[0] + pick_fn(chat_src, 'parse_messages') + pick_fn(chat_src, 'parse_last_turn') + pick_fn(agent_src, 'vault_routed_item'), chat_ctx)
const saves = [] // this item's own saves: the options each save_global_store call carried
env._this = {
  id: 'vault-id',
  save_global_store: opts => saves.push(opts), // the app's save (a task; the change handlers run after it)
  _global_store: {
    _bridge: {
      updated: now,
      host: 'test-host',
      runs: {
        r1: { item: 'chat-id', persona: 'fable', started: now - 5000, worktree: null },
        r2: { item: 'other-id', persona: 'fable_wt', started: now - 65000, worktree: 'chat_x', stopping: true },
      },
    },
    _owner: { stop: { r1: now } },
  },
}
env.global_store = env._this._global_store
env._this.store = {}
env.items = items // the fake items, for the count checks below
const ctx = vm.createContext(env)
vm.runInContext(tableSrc[0] + '\n' + block[1], ctx)

const rows = vm.runInContext(
  "vault_runs_rows(_this._global_store._bridge, _this._global_store._owner.stop, " + now + ", id => 'stop:' + id)", ctx)
const mark = name => `<mark class="link" title="${name}" onmousedown="_handleTagClick('vault-id','${name}','${name}',event)" onclick="event.preventDefault();event.stopPropagation();">${name}</mark>`
check('rows: a read-only run renders a placeholder worktree and its stop flag; the item cell is the app\'s clickable tag', rows[0],
  [mark('#chat/topic'), 'fable', 'r1', '5s', '(read-only)', '·', 'stopping…'])
check('rows: an unknown item id shows the id; a bridge-reported stop shows stopping', rows[1],
  ['other-id', 'fable_wt', 'r2', '65s', 'chat_x', '·', 'stopping…'])
const sup = { r1: { status: 'supervisor: reviewing the diff', progress: 0.25, notes: [{ t: now, text: 'looks fine <b>' }] } }
const withStatus = vm.runInContext("(() => { const b = _this._global_store._bridge; b.runs.r2.status = 'Reading file docs/x.md'; b.runs.r2.log = ['00:00:01 Reading file docs/x.md', '00:00:02 Executing bash: ls']; return vault_runs_rows(b, {}, " + now + ", id => 'stop', " + JSON.stringify(sup) + ") })()", ctx)
// an entry's free text: a second row of ONE cell (the table helper spans it over the columns), the
// text in the span the item's style wraps at the visible width and keeps in view
const sub = text => [`<span>${text}</span>`]
const unspan = html => html.match(/^<span>([\s\S]*)<\/span>$/)?.[1] ?? 'NO SPAN: ' + html
check('rows: a status line is a second row of ONE cell under its run; the main row keeps the progress alone, or a dot; the supervisor status overrides the bridge activity', withStatus, [
  [mark('#chat/topic'), 'fable', 'r1', '5s', '(read-only)', '25%', 'stop'],
  sub('supervisor\\: reviewing the diff'), /* the parser's escapes, undone at render */
  ['other-id', 'fable_wt', 'r2', '65s', 'chat_x', '·', 'stopping…'],
  sub('Reading file docs\\/x\\.md'),
])
const details = vm.runInContext("vault_runs_details(_this._global_store._bridge, " + JSON.stringify(sup) + ")", ctx)
check('details: one block per run with a log tail or notes, escaped; the summary shows the hand cursor and keeps its click from the item', details, '<details data-run="r1"><summary style="cursor:pointer" onclick="event.stopPropagation()">r1 log</summary><pre>note looks fine &lt;b&gt;</pre></details>\n<details data-run="r2"><summary style="cursor:pointer" onclick="event.stopPropagation()">r2 log</summary><pre>00:00:01 Reading file docs/x.md\n00:00:02 Executing bash: ls</pre></details>')
vm.runInContext("delete _this._global_store._bridge.runs.r2.status; delete _this._global_store._bridge.runs.r2.log", ctx)
const rendered = vm.runInContext('vault_runs_table()', ctx)
check('table: the real helper renders both rows with the headers, then a blank line and the stamp', rendered.split('\n').length, 6)
check('table: header row (the progress column: the status line itself is the row below)', rendered.split('\n')[0], '| item | persona | run | elapsed | worktree | progress |  |')
check('table: the listing stamp follows as its own paragraph, with its age', /\n\n_listed by test-host at .* \(0s ago\)_$/.test(rendered), true)
const one = vm.runInContext(
  "(() => { const b = {updated: " + now + ", host: 'h', runs: {r3: {item: 'x', persona: 'p', started: " + now + ", worktree: null}}};" +
  " _this._global_store = {_bridge: b, _owner: {stop: {}}}; return vault_runs_table() })()", ctx)
check('table: a lone read-only run renders (the empty-column case)', one.split('\n')[2], "| x | p | r3 | 0s | (read-only) | · | [stop](stop_run('r3')) |")
vm.runInContext("_this._global_store = {_bridge: {updated: " + now + ", host: 'h', runs: {}}}", ctx)
check('empty listing keeps its stamp', vm.runInContext('vault_runs_table()', ctx), '_none_ _listed by h at ' + new Date(now).toLocaleTimeString() + ' (0s ago)_')
vm.runInContext('_this._global_store = {}', ctx)
check('missing listing explains itself', vm.runInContext('vault_runs_table()', ctx).startsWith('_no listing yet'), true)
// stop_run prunes flags of delisted runs on the explicit action and never touches _bridge
vm.runInContext("_this._global_store = {_bridge: {runs: {r9: {}}}, _owner: {stop: {old: 1}}}; _this.global_store = _this._global_store; stop_run('r9')", ctx)
check('stop_run keeps _bridge and prunes stale flags', vm.runInContext('_this.global_store', ctx), { _bridge: { runs: { r9: {} } }, _owner: { stop: { r9: vm.runInContext('_this.global_store._owner.stop.r9', ctx) } } })
check('the stop flag is a timestamp', typeof vm.runInContext('_this.global_store._owner.stop.r9', ctx), 'number')
check('stop_run saves the whole store without the re-render the app forces on a save (the change handler renders the flag in place)', saves.splice(0), [{ invalidate_elem_cache: false }])
vm.runInContext("_this._global_store = {}; _this.global_store = _this._global_store; _on_welcome()", ctx)
check('welcome provisions the store', vm.runInContext('_this.global_store', ctx), { _owner: { stop: {} } })
check('welcome saves the provisioned store the same way', saves.splice(0), [{ invalidate_elem_cache: false }])
// the item's tasks, as dispatched (the app's dispatch_task: the pending marks' tick, the listing's)
const tasks = []
env.dispatch_task = (name, fn, delay, repeat) => tasks.push({ name, fn, delay, repeat })
// the running marks: one reference of this tab's own per listed chat item (the app's refcount).
// The chats of these rows are ANSWERED (their last turn is the agent's), so a delisting releases
// their marks at once; a chat delisted ahead of its answer keeps its mark (the kept mark's rows,
// with the save-time mark's below, where the chats are requests again)
// (the bridge's reply as its publisher writes it: the quoted footer, then the inert body)
const REPLY = "\n<<agent('vault/default · run ab12cd34 · 1s')>>\n<!--inert-->\nfine\n<!--/inert-->"
const answered_text = name => routed_text(name) + REPLY
for (const id of ['chat-id', 'chat2-id']) items[id].text = answered_text(items[id].name)
const counts = () => vm.runInContext("[items['chat-id'].count, items['chat2-id'].count, items['busy-id'].count]", ctx)
const marks = () => vm.runInContext('_this.store._vault_marked', ctx)
// a listing of minimal rows: the bridge's rows always carry a persona and a start, and the table,
// rendered at every store change, needs a value in every column, so the helper fills them in
const listing = runs => vm.runInContext(`_this._global_store._bridge = {runs: ${runs}}; for (const r of Object.values(_this._global_store._bridge.runs)) { r.persona ??= 'p'; r.started ??= ${now} }; _on_global_store_change('vault-id', false)`, ctx)
vm.runInContext("_this.store = {}; _this._global_store = {_bridge: {runs: {r1: {item: 'chat-id'}, r2: {item: 'other-id'}}}, _owner: {stop: {}}}; _this.global_store = _this._global_store; _on_welcome()", ctx)
check('welcome marks the listed runs (a deleted item skipped) and records the marks', [counts(), marks()], [[1, 0, 1], { 'chat-id': true }])
listing("{r3: {item: 'busy-id'}, r4: {item: 'chat2-id'}}")
check('a changed listing releases and marks; a busy chat gets its own reference beside the web call\'s', [counts(), marks()], [[0, 1, 2], { 'busy-id': true, 'chat2-id': true }])
vm.runInContext("_this._global_store._bridge.runs.r4.status = 'Searching web (brave) for \\'freeze\\''; _this._global_store._supervisor = {runs: {r3: {status: 'watching', progress: 0.5}}}; _on_global_store_change('vault-id', false)", ctx)
const status = id => [items[id].status, items[id].progress]
check('the listed items show their status: the supervisor line with progress, or the bridge activity, escaped for innerHTML', [status('busy-id'), status('chat2-id')], [['watching', 0.5], ['Searching web (brave) for &#39;freeze&#39;', 0]])
check('the shown statuses are tracked by item', vm.runInContext('_this.store._vault_shown', ctx), { 'busy-id': true, 'chat2-id': true })
vm.runInContext("delete _this._global_store._supervisor", ctx)
vm.runInContext("_on_global_store_change('vault-id', true)", ctx)
check('an unchanged listing adds no reference', counts(), [0, 1, 2])
vm.runInContext("items['busy-id'].running = false", ctx) // the web call completes first
check('web completion first leaves the bridge indicator on', counts(), [0, 1, 1])
listing("{r4: {item: 'chat2-id'}}") // then the bridge run on that chat ends
check('the bridge delisting then releases the last reference', counts(), [0, 1, 0])
check('the delisted item, no longer running, has its status cleared', [status('busy-id'), vm.runInContext('_this.store._vault_shown', ctx)], [['', 0], { 'chat2-id': true }])
vm.runInContext("items['busy-id'].running = true", ctx) // a new web call in flight
listing("{r5: {item: 'busy-id', status: 'Reading file x'}, r4: {item: 'chat2-id'}}")
listing("{r4: {item: 'chat2-id'}}") // the bridge run ends first
check('bridge completion first leaves the web indicator on', counts(), [0, 1, 1])
check('an item still running for the web call keeps its status for that writer', status('busy-id'), ['Reading file x', 0])
vm.runInContext("items['busy-id'].running = false", ctx)
check('the web completion then releases it', counts(), [0, 1, 0])
listing('{}')
check('an empty listing releases every reference of this tab', [counts(), marks()], [[0, 0, 0], {}])
// a store change can reach a tab before its welcome: welcome keeps the marks it finds and adds
// no reference, so the delisting still releases it (order: change, welcome, delist)
vm.runInContext('_this.store = {}', ctx) // a fresh tab
listing("{r6: {item: 'chat-id'}}")
vm.runInContext('_on_welcome()', ctx)
check('welcome after a store change keeps the marks and adds no reference', [counts(), marks()], [[1, 0, 0], { 'chat-id': true }])
listing('{}')
check('the delisting after that order releases the reference', [counts(), marks()], [[0, 0, 0], {}])

// the startup script itself (the _html_hidden block): an immediate render, a one-second task
// registration, and ticks that advance the elapsed column without any store delivery
const script = item.match(/<script _uncached>\n([\s\S]*?)<\/script>/)
if (!script) throw new Error('no _uncached script in vault.md')
runs_div.writes = 0 // the store changes above rendered into it; this section counts the script's own
delete runs_div._vault_html
vm.runInContext("_this._global_store = {_bridge: {updated: " + now + ", host: 'h', runs: {r7: {item: 'chat-id', persona: 'p', started: " + (now - 3000) + ", worktree: null}}}, _owner: {stop: {}}}", ctx)
vm.runInContext(script[1], ctx)
check('the script renders at once: the table with the elapsed value, then the stamp paragraph', [runs_div.writes, runs_div.innerHTML.startsWith('<parsed>| item |'), runs_div.innerHTML.includes(`| ${mark('#chat/topic')} | p | r7 | 3s | (read-only) | · |`), /\n\n_listed by h at /.test(runs_div.innerHTML)], [1, true, true, true])
check('the script registers the one-second task', tasks.map(t => [t.name, t.delay, t.repeat]), [['update', 1000, 1000]])
tasks[0].fn()
check('a tick without a clock change is not reassigned', runs_div.writes, 1)
clock.now += 2000
tasks[0].fn()
check('a tick after two seconds advances the elapsed column without a store delivery', [runs_div.writes, runs_div.innerHTML.includes('| r7 | 5s |')], [2, true])
// a change of this store (the bridge's listing, or this tab's flag) rewrites the elements in
// place from the change handler, which returns true: the app then skips the re-render it would
// force on a remote delivery (design 2026-09-19: fresh empty elements painted before this script
// refilled them, the item collapsed for a frame); another store's change is not this item's
const changed = vm.runInContext("_this._global_store._bridge.runs.r7.status = 'Reading file x'; _on_global_store_change('vault-id', true)", ctx)
check('a store change rewrites the listing in place and reports it rendered: the status line a full-span row under its run', [changed, runs_div.writes, runs_div.innerHTML.includes("| r7 | 5s | (read-only) | · | [stop](stop_run('r7')) |\n| <span>Reading file x</span> |||||||")], [true, 3, true])
check('a foreign store\'s change rewrites nothing and reports nothing', [vm.runInContext("_on_global_store_change('other-id', true)", ctx), runs_div.writes], [undefined, 3])
vm.runInContext("_this._global_store._bridge.runs = {}", ctx)
tasks[0].fn()
check('an empty listing renders its note', [runs_div.writes, runs_div.innerHTML.startsWith('<parsed>_none_')], [4, true])
runs_div.missing = true // the item left the DOM
tasks[0].fn()
check('a tick without the element is a no-op', runs_div.writes, 4)
runs_div.missing = false
runs_div.replaced = { writes: 0, _html: '', get innerHTML() { return this._html }, set innerHTML(v) { this.writes++; this._html = v } }
vm.runInContext(script[1], ctx) // the item re-rendered: a fresh element, the script runs again
check('a re-render renders the fresh element and re-registers the task', [runs_div.replaced.writes, tasks.length], [1, 2])
// the real parser, when the app checkout is reachable (the sibling mind.page; MIND_PAGE_DIR names
// another, which then MUST load; a review worktree leaves external/mind.page empty, which skips
// these rows and the wiki rows at the end, a printed line each), built as the app's global parser
// is (client-globals.ts: marked with the vendored marked-extended-tables, whose colspan syntax the
// table helper's repeated pipes are): a main row per run, its status line as a second row of one
// cell spanning the columns, the stamp as a separate paragraph
const app = process.env.MIND_PAGE_DIR ?? path.join(__dirname, '..', '..', 'mind.page')
let realMarked = null
try {
  const { Marked } = require(path.join(app, 'node_modules', 'marked'))
  const tables = require(path.join(app, 'src', 'vendor', 'marked-extended-tables.js')).default
  realMarked = new Marked({ gfm: true })
  realMarked.use(tables())
} catch (e) {
  if (process.env.MIND_PAGE_DIR) throw e
  console.log('skip real parser rows (the app checkout is not reachable; set MIND_PAGE_DIR)')
}
// the body rows of a parsed table, each a list of [attributes, content] cells
const parsed_rows = html => Array.from((html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? '').matchAll(/<tr>([\s\S]*?)<\/tr>/g), r => Array.from(r[1].matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g), c => [c[1].trim(), c[2]]))
if (realMarked) {
  vm.runInContext("_this._global_store._bridge.runs = {r8: {item: 'chat-id', persona: 'p', started: " + clock.now + ", worktree: null, status: 'Executing bash: rg todo | head <x>'}}", ctx)
  const html = realMarked.parse(vm.runInContext('vault_runs_table()', ctx))
  const rows = parsed_rows(html)
  check('real parser: one run is a main row of seven cells ending with the stop link, then ONE cell spanning the seven columns with the status in its span, its pipe and markup kept as text', [rows.length, rows[0].length, rows[0][6], rows[1]], [2, 7, ['align=left', `<a href="stop_run('r8')">stop</a>`], [['colspan=7 align=left', '<span>Executing bash: rg todo | head &lt;x&gt;</span>']]])
  // literal status text: bare and escaped pipes (any backslash parity; a trailing one before the
  // span's own pipes), a trailing backslash, backticks, emphasis, a link, HTML, quotes, line
  // breaks, and the extension's rowspan marker all render as the status text itself, in one
  // full-span cell
  const visible = html => html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  for (const [text, shown] of [
    ["Executing bash: grep 'foo\\|bar' file.txt", null],
    ['Executing bash: grep "a\\\\|b" f', null],
    ['Executing bash: cat x |', null],
    ['Executing bash: echo `x` **y** _z_ [q](u) ~~w~~ a\\b & <i>t</i> #h', null],
    ['Reading file docs/README.md ... done.', null],
    ['line one\r\nline two\rline three\nline four', 'line one line two line three line four'],
    ['^', null],
    ['abc\\', null],
  ]) {
    vm.runInContext("_this._global_store._bridge.runs.r8.status = " + JSON.stringify(text), ctx)
    const rows = parsed_rows(realMarked.parse(vm.runInContext('vault_runs_table()', ctx)))
    const span = unspan(rows[1][0][1])
    check(`real parser: ${JSON.stringify(text)} is one literal full-span cell under the seven-cell row with the stop link last`, [rows.length, rows[0].length, rows[0][6][1], rows[1].map(([attrs]) => attrs), /<[a-z]/.test(span), visible(span)], [2, 7, `<a href="stop_run('r8')">stop</a>`, ['colspan=7 align=left'], false, shown ?? text])
  }
  check('real parser: the stamp is a paragraph after the table', /<\/table>\s*<p><em>listed by h at .* \(\d+s ago\)<\/em><\/p>/.test(html), true)
  check('real parser: the item cell carries the clickable tag markup', html.includes("onmousedown=\"_handleTagClick('vault-id','#chat/topic','#chat/topic',event)\""), true)
  vm.runInContext('delete _this._global_store._bridge.runs.r8.status', ctx)
  check('real parser: a run without a status line is its main row alone', parsed_rows(realMarked.parse(vm.runInContext('vault_runs_table()', ctx))).map(r => r.length), [7])
}

// the log tails: their own element, rewritten only when the content changes, with the open
// blocks kept open by run id across the rewrite
logs_div.writes = 0
vm.runInContext("_this._global_store._bridge.runs = {r1: {item: 'chat-id', persona: 'p', started: " + clock.now + ", worktree: null, log: ['00:00:01 a']}, r2: {item: 'chat2-id', persona: 'p', started: " + clock.now + ", worktree: null, log: ['00:00:01 b']}}; update_vault_runs()", ctx)
check('the logs render into their own element', [logs_div.writes, logs_div.details.map(d => d.dataset.run)], [1, ['r1', 'r2']])
vm.runInContext('update_vault_runs()', ctx)
check('an unchanged log rendering is not rewritten', logs_div.writes, 1)
logs_div.details[0].click() // the user opens r1's log
check('the open block is remembered in the item state from its toggle event', vm.runInContext('_this.store._vault_open', ctx), { r1: true })
vm.runInContext("_this._global_store._bridge.runs.r1.log.push('00:00:02 c'); update_vault_runs()", ctx)
check('a changed log rewrites the element and keeps the open block open', [logs_div.writes, logs_div.details.map(d => [d.dataset.run, d.open])], [2, [['r1', true], ['r2', false]]])
// a store change rewrites the logs in place too (no item re-render); a re-render of the whole
// item for another reason (an edit, /update) brings fresh elements and runs the script again
vm.runInContext("_this._global_store._bridge.runs.r1.log.push('00:00:03 d'); _on_global_store_change('vault-id', false)", ctx)
check('a store change rewrites the logs in place and keeps the open block open', [logs_div.writes, logs_div.details.map(d => [d.dataset.run, d.open])], [3, [['r1', true], ['r2', false]]])
logs_div.replaced = fresh_logs_div()
runs_div.replaced = { writes: 0, _html: '', get innerHTML() { return this._html }, set innerHTML(v) { this.writes++; this._html = v } }
vm.runInContext(script[1], ctx)
check('after the item re-render the remembered block is open again on the fresh element', [logs_div.replaced.writes, logs_div.replaced.details.map(d => [d.dataset.run, d.open])], [1, [['r1', true], ['r2', false]]])
logs_div.replaced.details[0].click() // the user closes it
vm.runInContext("_this._global_store._bridge.runs.r1.log.push('00:00:04 e'); update_vault_runs()", ctx)
check('a user close is remembered: the next rewrite leaves it closed', [vm.runInContext('_this.store._vault_open', ctx), logs_div.replaced.details.map(d => d.open)], [{ r1: false }, [false, false]])
listing('{}') // the runs end: the marks released, the open state forgotten
vm.runInContext('update_vault_runs()', ctx)
check('a delisted run\'s open state is forgotten', [vm.runInContext('_this.store._vault_open', ctx), counts()], [{}, [0, 0, 0]])
logs_div.replaced = null
runs_div.replaced = null

// the proposals: the bridge's undecided chat worktrees with approve/reject links; a decision is a
// flag in this item's store (worktree -> {decision, t}), shown in flight with the bridge's outcome
vm.runInContext("_this._global_store = {_bridge: {runs: {}, worktrees: {chat_a1: {item: 'chat-id', generation: 1, commits: 2, result: null, decided: 0}, chat_b2: {item: 'other-id', generation: 2, commits: 0, result: 'refused: test.sh failed (exit 3) | see log', decided: " + now + "}, chat_c3: {item: 'other-id', generation: 1, commits: 1, result: 'refused: chat_c3 has a running run; decide again when it ends', decided: " + (now - 5) + "}}}, _owner: {stop: {}, decide: {chat_b2: {decision: 'accepted', t: " + now + "}, chat_c3: {decision: 'accepted', t: " + now + "}}}}; _this.global_store = _this._global_store", ctx)
const proposalLink = "(n, d, t) => `[${t}](${d}:${n})`"
const prows = vm.runInContext("vault_proposal_rows(_this._global_store._bridge, _this._global_store._owner.decide, " + proposalLink + ")", ctx)
check('proposal rows: the item cell, the worktree, its commits, the state (a chat\'s), the links; a completed refusal is the entry\'s second row (one cell, spanned over the columns) WITH the links (retry or switch); a decision the bridge has not answered yet is in flight', prows, [
  [mark('#chat/topic'), 'chat_a1', '2', 'chat', '[approve](accepted:chat_a1) · [reject](rejected:chat_a1)'],
  ['other-id', 'chat_b2', '0', 'chat', '[approve](accepted:chat_b2) · [reject](rejected:chat_b2)'],
  sub('refused\\: test\\.sh failed \\(exit 3\\) \\| see log'),
  ['other-id', 'chat_c3', '1', 'chat', 'accepted…'],
  sub('refused\\: chat\\_c3 has a running run\\; decide again when it ends'),
])
vm.runInContext("_this._global_store._bridge.worktrees.chat_a1.result = 'refused: chat_a1 is already decided'", ctx)
check('a supervisor refusal (no owner flag) is shown under the row, the links kept', vm.runInContext("vault_proposal_rows(_this._global_store._bridge, {}, " + proposalLink + ")", ctx).slice(0, 2), [[mark('#chat/topic'), 'chat_a1', '2', 'chat', '[approve](accepted:chat_a1) · [reject](rejected:chat_a1)'], sub('refused\\: chat\\_a1 is already decided')])
vm.runInContext("decide_worktree('chat_b2', 'rejected')", ctx)
check('after a refusal the owner can switch the decision: a new flag, newer than the outcome, is in flight, the outcome still under the row', [vm.runInContext('_this.global_store._owner.decide.chat_b2.decision', ctx), vm.runInContext("vault_proposal_rows(_this._global_store._bridge, _this.global_store._owner.decide, " + proposalLink + ")", ctx).slice(2, 4)], ['rejected', [['other-id', 'chat_b2', '0', 'chat', 'rejected…'], sub('refused\\: test\\.sh failed \\(exit 3\\) \\| see log')]])
// task worktrees (design mind_vault_item 15): the state column is the task's marker word, the
// links are the decisions the bridge admits (its rule, published per decision: no rule here), a
// row admitting nothing shows a dot and why under it (after the outcome of a flag it refused; an
// unreadable record likewise), and a flag still unanswered is in flight whatever the row admits
const why = w => `agent-held (${w}); decide after it hands back`
vm.runInContext("Object.assign(_this._global_store._bridge.worktrees, {" +
  "chat_t1: {item: 'chat-id', generation: 1, commits: 3, result: 'refused: " + why('working') + "', decided: " + now + ", task: {held: 'agent', reason: 'working'}, admits: {accepted: '" + why('working') + "', rejected: '" + why('working') + "'}}, " +
  "chat_t2: {item: 'other-id', generation: 2, commits: 1, result: null, decided: 0, task: {held: 'owner', reason: 'taken'}, admits: {accepted: 'no standing proposal (taken); delegate for one', rejected: null}}, " +
  "chat_t3: {item: 'other-id', generation: 1, commits: 1, result: null, decided: 0, task: {held: 'owner', reason: 'proposal'}, admits: {accepted: null, rejected: null}}, " +
  "chat_t4: {item: 'other-id', generation: 1, commits: 1, result: null, decided: 0, task: {held: null, reason: 'unreadable'}, admits: {accepted: 'task record unreadable; see the bridge log', rejected: 'task record unreadable; see the bridge log'}}, " +
  "chat_t5: {item: 'other-id', generation: 1, commits: 1, result: null, decided: 0, task: {held: 'agent', reason: 'checkin'}, admits: {accepted: '" + why('checkin') + "', rejected: '" + why('checkin') + "'}}}); " +
  "_this._global_store._owner.decide.chat_t1 = {decision: 'rejected', t: " + now + "}; _this._global_store._owner.decide.chat_t5 = {decision: 'rejected', t: " + now + "}", ctx)
check('task rows: the state column, the admitted links only, a dot and the why under the row for none (after a refused flag\'s outcome), an unreadable record, a flag in flight', vm.runInContext("vault_proposal_rows(_this._global_store._bridge, _this._global_store._owner.decide, " + proposalLink + ").slice(6)", ctx), [
  [mark('#chat/topic'), 'chat_t1', '3', 'working', '·'],
  sub('refused\\: agent\\-held \\(working\\)\\; decide after it hands back · agent\\-held \\(working\\)\\; decide after it hands back'),
  ['other-id', 'chat_t2', '1', 'taken', '[reject](rejected:chat_t2)'],
  ['other-id', 'chat_t3', '1', 'proposal', '[approve](accepted:chat_t3) · [reject](rejected:chat_t3)'],
  ['other-id', 'chat_t4', '1', 'unreadable', '·'],
  sub('task record unreadable\\; see the bridge log'),
  ['other-id', 'chat_t5', '1', 'checkin', 'rejected…'],
])
vm.runInContext("for (const name of ['chat_t1', 'chat_t2', 'chat_t3', 'chat_t4', 'chat_t5']) delete _this._global_store._bridge.worktrees[name]; delete _this._global_store._owner.decide.chat_t1; delete _this._global_store._owner.decide.chat_t5", ctx)
check('proposals table: header and rows', vm.runInContext('vault_proposals_table()', ctx).split('\n')[0], '| item | worktree | commits | state |  |')
// the review links (design mind_vault_item 10): with the vault root in the listing the worktree cell links the
// editor's multi-diff of the proposal (the vault's VS Code extension handles the URI) and the folder; without
// it (an older bridge) the bare name; a name outside the grammar is never linked
check('review links with the root: anchors that stop the click (the item renders the table itself, so a bubbling click would open the editor)', vm.runInContext("vault_review_links('chat_a1', '/Users/olcan/vault')", ctx), '<a href="vscode-insiders://olcan.auto-open-obsidian/review?worktree=chat_a1&amp;root=%2FUsers%2Folcan%2Fvault" onclick="event.stopPropagation()">chat_a1</a> · <a href="vscode-insiders://olcan.auto-open-obsidian/open?worktree=chat_a1&amp;root=%2FUsers%2Folcan%2Fvault" onclick="event.stopPropagation()">dir</a>')
check('review links without the root, or an odd name (a space, a dot name)', [vm.runInContext("vault_review_links('chat_a1', undefined)", ctx), vm.runInContext("vault_review_links('a b', '/r')", ctx), vm.runInContext("vault_review_links('..', '/r')", ctx)], ['chat_a1', 'a b', '..'])
check('both links carry the root encoded (a space, a hash), the folder one through the extension too', vm.runInContext("vault_review_links('chat_a1', '/Users/o c/v#1')", ctx), '<a href="vscode-insiders://olcan.auto-open-obsidian/review?worktree=chat_a1&amp;root=%2FUsers%2Fo%20c%2Fv%231" onclick="event.stopPropagation()">chat_a1</a> · <a href="vscode-insiders://olcan.auto-open-obsidian/open?worktree=chat_a1&amp;root=%2FUsers%2Fo%20c%2Fv%231" onclick="event.stopPropagation()">dir</a>')
// the anchor builder behind the links, and the ONE anchor form of a review url: the todoer's task rows reach it
// through this item's eval to link a marker word, so a click there takes the path a click here takes — the inline
// click stop (the item renders the table itself, so a bubbling click would open the editor) and NO target, which
// leaves the click's default action alone, so the browser navigates in place and hands the vscode: url to the
// editor (a target would open a browser tab that launches the editor and stays behind empty). Optional text and
// tooltip; the url and the tooltip are escaped here; none without a url
check('the anchor builder: the text and the tooltip, the url and the tooltip escaped, the click stop, no target or rel', vm.runInContext('vault_review_anchor(\'chat_a1\', \'/r"x&y\', \'review\', \'done\', \'w · <t>\')', ctx), '<a href="vscode-insiders://olcan.auto-open-obsidian/review?worktree=chat_a1&amp;root=%2Fr%22x%26y" title="w · &lt;t&gt;" onclick="event.stopPropagation()">done</a>')
check('the anchor builder: the name is the default text and there is no tooltip without one — the links above are exactly this anchor', [vm.runInContext("vault_review_anchor('chat_a1', '/Users/olcan/vault')", ctx), vm.runInContext("vault_review_links('chat_a1', '/Users/olcan/vault')", ctx).split(' · ')[0]], ['<a href="vscode-insiders://olcan.auto-open-obsidian/review?worktree=chat_a1&amp;root=%2FUsers%2Folcan%2Fvault" onclick="event.stopPropagation()">chat_a1</a>', '<a href="vscode-insiders://olcan.auto-open-obsidian/review?worktree=chat_a1&amp;root=%2FUsers%2Folcan%2Fvault" onclick="event.stopPropagation()">chat_a1</a>'])
check('the anchor builder: none without the root, or for a name outside the grammar (the marker then stays plain text)', [vm.runInContext("vault_review_anchor('chat_a1', undefined)", ctx), vm.runInContext("vault_review_anchor('a b', '/r', 'review', 'done')", ctx)], [null, null])
// the url builder behind the anchor (the one place for the scheme and the editor): raw urls, escaped by the
// anchor; none without a root or for a name outside the grammar
check('the url builder: the review (the default action) and the folder', [vm.runInContext("vault_review_url('chat_a1', '/Users/olcan/vault')", ctx), vm.runInContext("vault_review_url('chat_a1', '/Users/olcan/vault', 'open')", ctx)], ['vscode-insiders://olcan.auto-open-obsidian/review?worktree=chat_a1&root=%2FUsers%2Folcan%2Fvault', 'vscode-insiders://olcan.auto-open-obsidian/open?worktree=chat_a1&root=%2FUsers%2Folcan%2Fvault'])
check('the url builder: none without the root, or for a name outside the grammar (a space, the dot names)', [vm.runInContext("vault_review_url('chat_a1', undefined)", ctx), vm.runInContext("vault_review_url('a b', '/r')", ctx), vm.runInContext("vault_review_url('..', '/r')", ctx), vm.runInContext("vault_review_url('.', '/r')", ctx)], [null, null, null, null])
vm.runInContext("_this._global_store._bridge.root = '/Users/olcan/vault'", ctx)
check('the rows carry the links once the listing names the root', vm.runInContext("vault_proposal_rows(_this._global_store._bridge, {}, " + proposalLink + ")", ctx)[0][1], '<a href="vscode-insiders://olcan.auto-open-obsidian/review?worktree=chat_a1&amp;root=%2FUsers%2Folcan%2Fvault" onclick="event.stopPropagation()">chat_a1</a> · <a href="vscode-insiders://olcan.auto-open-obsidian/open?worktree=chat_a1&amp;root=%2FUsers%2Folcan%2Fvault" onclick="event.stopPropagation()">dir</a>')
// an agent's OWN worktree (a watching agent's builder's, which the bridge did not make: the todo's
// `proposal` hand-back named it, 2026-11-18): the bridge lists it with the fields of any row and
// refuses BOTH decisions in `admits`, so the row has the review and the folder links and no approve or
// reject, with the bridge's phrase under it (what the owner does instead while the todo is theirs, who
// acts while it is the agent's); no rule lives here, so this item as it was before that day renders
// the row the same way, and an older bridge, which lists no such row, leaves the table as it was
const built = '20261118_101500__dev_agent__built__ab12cd34'
const built_links = ['review', 'open'].map(action => `<a href="vscode-insiders://olcan.auto-open-obsidian/${action}?worktree=${built}&amp;root=%2FUsers%2Folcan%2Fvault" onclick="event.stopPropagation()">${action == 'review' ? built : 'dir'}</a>`).join(' · ')
const owners = "the agent's own worktree; tell the agent on its todo what to do with it"
const before_built = vm.runInContext("vault_proposal_rows(_this._global_store._bridge, {}, " + proposalLink + ")", ctx)
vm.runInContext(`_this._global_store._bridge.worktrees['${built}'] = {item: 'other-id', generation: 0, commits: 4, result: null, decided: 0, task: {held: 'owner', reason: 'proposal'}, admits: {accepted: "${owners}", rejected: "${owners}"}}`, ctx)
const with_built = vm.runInContext("vault_proposal_rows(_this._global_store._bridge, {}, " + proposalLink + ")", ctx)
check('an agent\'s own worktree: the review and the folder links, the commits, the todo\'s state, no approve or reject, and under the row what to do instead', with_built.slice(before_built.length), [
  ['other-id', built_links, '4', 'proposal', '·'],
  sub("the agent\\'s own worktree\\; tell the agent on its todo what to do with it"),
])
check('an agent\'s own worktree: the rows of the bridge\'s own are as they were', with_built.slice(0, before_built.length), before_built)
vm.runInContext(`Object.assign(_this._global_store._bridge.worktrees['${built}'], {task: {held: 'agent', reason: 'delegated'}, admits: {accepted: "the agent's own worktree; tell the agent on its todo what to do with it", rejected: "the agent's own worktree; tell the agent on its todo what to do with it"}})`, ctx)
check('an agent\'s own worktree: the row stays once the todo is delegated again, its sentence the same', vm.runInContext("vault_proposal_rows(_this._global_store._bridge, {}, " + proposalLink + ")", ctx).slice(before_built.length), [
  ['other-id', built_links, '4', 'delegated', '·'],
  sub("the agent\\'s own worktree\\; tell the agent on its todo what to do with it"),
])
check('an agent\'s own worktree: a flag for it (none of this item\'s links writes one) is never shown in flight once the bridge answered it', [vm.runInContext(`vault_proposal_rows({..._this._global_store._bridge, worktrees: {'${built}': {..._this._global_store._bridge.worktrees['${built}'], decided: 5}}}, {'${built}': {decision: 'accepted', t: 5}}, ` + proposalLink + ")", ctx)[0][4]], ['·'])
vm.runInContext(`delete _this._global_store._bridge.worktrees['${built}']`, ctx)
check('an older bridge lists no such row: the table as before', vm.runInContext("vault_proposal_rows(_this._global_store._bridge, {}, " + proposalLink + ")", ctx), before_built)
// a worktree can be named as an INHERITED property is (`constructor`, `toString`): the flags and the
// listing are read by their own keys, so such a row has no flag in flight that nobody set (it showed
// `undefined…` for its links), and a stale flag of such a name is dropped as one of any unlisted name is
vm.runInContext("_this._global_store._bridge.worktrees.constructor = {item: 'other-id', generation: 0, commits: 1, result: null, decided: 0, task: null, admits: {accepted: null, rejected: null}}", ctx)
check('a worktree named `constructor`: its row offers its links, with no decision in flight', vm.runInContext("vault_proposal_rows(_this._global_store._bridge, {}, " + proposalLink + ")", ctx).slice(before_built.length).map(row => row[4]), ['[approve](accepted:constructor) · [reject](rejected:constructor)'])
vm.runInContext("delete _this._global_store._bridge.worktrees.constructor", ctx)
if (realMarked) {
  // the table reaches the page through the real parser: the anchors survive in the cell (a
  // markdown link would have rendered without the app's click handler and opened the editor), and
  // the outcome is the entry's second row, one cell spanning the five columns
  const rows = parsed_rows(realMarked.parse(vm.runInContext('vault_proposals_table()', ctx)))
  check('real parser: the worktree cell keeps both anchors, the click stopped and the query escaped', rows[0][1][1], '<a href="vscode-insiders://olcan.auto-open-obsidian/review?worktree=chat_a1&amp;root=%2FUsers%2Folcan%2Fvault" onclick="event.stopPropagation()">chat_a1</a> · <a href="vscode-insiders://olcan.auto-open-obsidian/open?worktree=chat_a1&amp;root=%2FUsers%2Folcan%2Fvault" onclick="event.stopPropagation()">dir</a>')
  check('real parser: the outcome is one cell spanning the five columns under its row', [rows[0].length, rows[1]], [5, [['colspan=5 align=left', '<span>refused: chat_a1 is already decided</span>']]])
}
vm.runInContext("delete _this._global_store._bridge.root", ctx)
vm.runInContext("decide_worktree('chat_a1', 'rejected')", ctx)
const decide = vm.runInContext('_this.global_store._owner.decide', ctx)
check('decide_worktree writes the flag with a timestamp, keeps the other listed flags, and keeps stop', [Object.keys(decide).sort(), decide.chat_a1.decision, typeof decide.chat_a1.t, vm.runInContext('_this.global_store._owner.stop', ctx)], [['chat_a1', 'chat_b2', 'chat_c3'], 'rejected', 'number', {}])
vm.runInContext("_this._global_store._bridge.worktrees = {chat_a1: {item: 'chat-id', generation: 1, commits: 2}}; decide_worktree('chat_a1', 'accepted')", ctx)
check('a flag of a worktree no longer listed is dropped on the explicit action', Object.keys(vm.runInContext('_this.global_store._owner.decide', ctx)), ['chat_a1'])
check('each decision saves the whole store without a forced re-render', saves.splice(0), [{ invalidate_elem_cache: false }, { invalidate_elem_cache: false }, { invalidate_elem_cache: false }])
vm.runInContext("_this._global_store._owner.decide.toString = {decision: 'rejected', t: 1}; decide_worktree('chat_a1', 'accepted')", ctx)
check('a flag named as an inherited property is (`toString`) is dropped like any unlisted worktree\'s', [Object.keys(vm.runInContext('_this.global_store._owner.decide', ctx)), saves.splice(0).length], [['chat_a1'], 1])
vm.runInContext("_this._global_store._bridge.worktrees = {}; update_vault_runs()", ctx)
check('no proposals renders as none, into the proposals element', proposals_div.innerHTML, '<parsed>_none_</parsed>')

// the queued window (design section 11): the bridge lists requests admitted to a lane before
// their run starts; the item marks them, shows the status 'queued', and lists them in the table;
// a queued entry becoming a run keeps the one reference; the welcome marks from the store alone
vm.runInContext("_this.store = {}; _this._global_store = {_bridge: {host: 'h', updated: " + now + ", runs: {}, queued: {'chat2-id': {persona: 'fable', since: " + (clock.now - 3000) + "}}}, _owner: {stop: {}}}; _this.global_store = _this._global_store; _on_welcome()", ctx)
check('welcome marks a queued request from the store (no item is scanned) and shows its status', [counts(), marks(), status('chat2-id')], [[0, 1, 0], { 'chat2-id': true }, ['queued', 0]])
check('the table lists the queued request with its wait and no stop link', vm.runInContext('vault_runs_table()', ctx).split('\n')[2], `| ${mark('#chat/two')} | fable | · | 3s | · | queued | · |`)
vm.runInContext("_this._global_store._bridge = {host: 'h', updated: " + now + ", runs: {r9: {item: 'chat2-id', persona: 'fable', started: " + now + ", worktree: null}}, queued: {}}; _on_global_store_change('vault-id', false)", ctx)
check('the queued entry becoming a run keeps the one reference and shows the run status', [counts(), status('chat2-id')], [[0, 1, 0], ['', 0]])
listing('{}')
check('the run ending releases the reference and clears the status', [counts(), status('chat2-id')], [[0, 0, 0], ['', 0]])
// one status per chat (design mind_vault_supervisor 2.3, B4 + R4): a supervisor's turn beside
// its worker shows the status posted on the worker's run whichever order the bridge lists them
// in; the worker outliving the supervisor keeps it; a later supervisor turn posting on its own
// run takes over; a note-only entry does not count; equal starts fall back to the run id; a
// worker queued behind another chat stays visible through the workers projection, under a
// follow-up supervisor request and after it
const bridge = (runs, workers = '{}') => vm.runInContext(`_this._global_store._bridge = {host: 'h', updated: ${now}, runs: ${runs}, queued: {}, workers: ${workers}}; _on_global_store_change('vault-id', false)`, ctx)
const sup_store = sup => vm.runInContext(`_this._global_store._supervisor = {runs: ${sup}}`, ctx)
const s1 = `s1: {item: 'chat2-id', persona: 'default', started: ${now - 2000}, worktree: null, status: 'Thinking'}`
const w1 = `w1: {item: 'chat2-id', persona: 'worker', started: ${now - 1000}, worktree: 'chat_two', status: 'Reading x'}`
sup_store("{w1: {status: 'step 1 of 3', progress: 0.3}}")
bridge(`{${s1}, ${w1}}`)
check('supervisor then worker: the status posted on the worker shows', status('chat2-id'), ['step 1 of 3', 0.3])
bridge(`{${w1}, ${s1}}`)
check('worker then supervisor: the same', status('chat2-id'), ['step 1 of 3', 0.3])
bridge(`{${w1}}`)
check('the supervisor ended first: the worker keeps showing its posted status', status('chat2-id'), ['step 1 of 3', 0.3])
const s2 = `s2: {item: 'chat2-id', persona: 'default', started: ${now + 1000}, worktree: null, status: 'Thinking'}`
sup_store("{w1: {status: 'step 1 of 3', progress: 0.3}, s2: {status: 'reviewing the report', progress: 0.9}}")
bridge(`{${w1}, ${s2}}`)
check('a later supervisor turn posting on its own run takes over', status('chat2-id'), ['reviewing the report', 0.9])
sup_store("{w1: {status: 'step 1 of 3', progress: 0.3}, s2: {notes: [{t: 1, text: 'n'}]}}")
bridge(`{${w1}, ${s2}}`)
check('a note-only supervisor entry does not count: the worker\'s posted status wins', status('chat2-id'), ['step 1 of 3', 0.3])
sup_store('{}')
const s3 = `s3: {item: 'chat2-id', persona: 'default', started: ${now - 1000}, worktree: null, status: 'Thinking'}`
bridge(`{${s3}, ${w1}}`)
check('nothing posted, equal starts: the run id decides, deterministically', status('chat2-id'), ['Reading x', 0])
bridge(`{${s3}}`, "{'chat2-id': {worker: 'w0000aaaa', phase: 'queued', run: null, worktree: 'chat_two', since: 1}}")
check('a queued worker under its chat\'s supervisor turn: the listed run\'s status shows, the chat is held', [status('chat2-id'), counts()], [['Thinking', 0], [0, 1, 0]])
bridge('{}', "{'chat2-id': {worker: 'w0000aaaa', phase: 'queued', run: null, worktree: 'chat_two', since: 1}}")
check('the supervisor turn over, the queued worker keeps the chat marked and shows its phase', [status('chat2-id'), counts()], [['queued', 0], [0, 1, 0]])
bridge('{}', "{'chat2-id': {worker: 'w0000aaaa', phase: 'finishing', run: 'w1', worktree: 'chat_two', since: 1}}")
check('a finishing worker (delisted, not yet ended) shows its phase', status('chat2-id'), ['finishing', 0])
bridge('{}')
check('the worker ended: the chat is released and its status cleared', [status('chat2-id'), counts()], [['', 0], [0, 0, 0]])
// the table shows a worker whose run is not listed as a row of its own (B2 of review 6): queued
// behind another chat, under its chat's follow-up supervisor turn, then executing (its run's row,
// no duplicate), finishing (delisted, its row back), and gone once ended
const table = () => vm.runInContext('vault_runs_table()', ctx).split('\n').filter(r => r.startsWith('| ')).slice(2) // the data rows
const w_queued = "{'chat2-id': {worker: 'w0000aaaa', phase: 'queued', run: null, worktree: 'chat_two', since: " + (clock.now - 5000) + "}}"
bridge('{}', w_queued)
check('a queued worker has a compact row', table(), [`| ${mark('#chat/two')} | worker | w0000aaaa | 5s | chat_two | queued | · |`])
bridge(`{${s3}}`, w_queued)
check('under its chat\'s supervisor turn the worker keeps its row beside the supervisor\'s (its status line the row under it)', table().map(r => r.split(' | ')[2] ?? r), ['w0000aaaa', 's3', '| <span>Thinking</span> |||||||'])
bridge(`{${w1}}`, "{'chat2-id': {worker: 'w0000aaaa', phase: 'executing', run: 'w1', worktree: 'chat_two', since: " + (clock.now - 5000) + "}}")
check('an executing worker is its run\'s row only (no duplicate), with its status line under it', table().map(r => r.split(' | ')[2] ?? r), ['w1', '| <span>Reading x</span> |||||||'])
bridge('{}', "{'chat2-id': {worker: 'w0000aaaa', phase: 'finishing', run: 'w1', worktree: 'chat_two', since: " + (clock.now - 5000) + "}}")
check('a finishing worker (delisted) has its row back', table(), [`| ${mark('#chat/two')} | worker | w0000aaaa | 5s | chat_two | finishing | · |`])
bridge('{}')
check('the worker ended: no row', vm.runInContext('vault_runs_table()', ctx).startsWith('_none_'), true)
// the welcome parses no item: _items throws during it
vm.runInContext("_this.store = {}; _this._global_store = {_bridge: {host: 'h', updated: " + now + ", runs: {}, queued: {}}, _owner: {stop: {}}}; _this.global_store = _this._global_store", ctx)
const realItems = env._items
env._items = () => { throw new Error('welcome must not enumerate items') }
vm.runInContext('_items = () => { throw new Error("welcome must not enumerate items") }', ctx)
let welcomeError = null
try { vm.runInContext('_on_welcome()', ctx) } catch (e) { welcomeError = String(e) }
check('the welcome marks from the store without enumerating items', welcomeError, null)
vm.runInContext('_items = undefined', ctx)
env._items = realItems
// the save-time mark (design section 12): a save in this tab of an item the app routes to the
// vault (the stubbed window._grammar.routed over the raw text) takes one reference at once and
// starts the timeout task; the listing takes the reference over when it lists the item, in either
// order, never two; without a listing the reply (a remote change), a save that removed the route,
// the deletion, or the timeout releases it
const change = (id, { remote = false, deleted = false } = {}) => vm.runInContext(`_on_item_change('${id}', '#x', '#x', ${deleted}, ${remote}, false)`, ctx)
const pending = () => vm.runInContext('_this.store._vault_pending', ctx)
const pendingTask = () => tasks.findLast(t => t.name === 'pending')
vm.runInContext("_this.store = {}; _this._global_store = {_bridge: {host: 'h', updated: " + now + ", runs: {}, queued: {}}, _owner: {stop: {}}}; _this.global_store = _this._global_store; _on_welcome()", ctx)
// the chats are requests from here on (their last turn is the user's): `answer` is the answer as
// a tab receives it (the text ends with an agent turn, a remote change), `ask` the request again
const ask = id => { items[id].text = routed_text(items[id].name) }
const answer = id => { items[id].text += REPLY; change(id, { remote: true }) }
for (const id of ['chat-id', 'chat2-id']) ask(id)
const tasksBefore = tasks.length
change('chat-id')
check('a local save of a routed item marks at once, records the save time, and starts the pending task', [counts(), marks(), pending(), tasks.length - tasksBefore, [pendingTask().delay, pendingTask().repeat]], [[1, 0, 0], { 'chat-id': true }, { 'chat-id': clock.now }, 1, [1000, 1000]])
clock.now += 1000
change('chat-id')
check('a re-save adds no reference and restarts the timeout', [counts(), pending()], [[1, 0, 0], { 'chat-id': clock.now }])
check('a tick before the timeout releases nothing and keeps the task', [pendingTask().fn() === undefined, counts()], [true, [1, 0, 0]])
listing("{r1: {item: 'chat-id'}}")
check('the listing takes the mark over: still one reference, no longer pending', [counts(), marks(), pending()], [[1, 0, 0], { 'chat-id': true }, {}])
check('the tick after the handoff ends the task', pendingTask().fn() === null, true)
change('chat-id')
change('chat-id', { remote: true })
check('while listed, a save and a remote change are the listing\'s: no reference taken or released', [counts(), pending()], [[1, 0, 0], {}])
// A DELISTED CHAT KEEPS ITS MARK FOR ITS ANSWER (2026-11-19): the bridge delists a run when its
// agent hands the answer in and writes the answer into the item after that, so an item whose
// last listing entry goes while it still reads as a request keeps its reference, as a pending
// mark whose deadline is VAULT_KEPT_MS away. The answer, the first look past the deadline, a
// new listing, an edit or the deletion ends it, once, in every order; a chat answered ahead of
// its delisting is released by it (and so is an item that is no request: the rows over the
// answered chats, above; a chat routed elsewhere and a live task: the rows at this block's end)
const KEPT_MS = 15000 // VAULT_KEPT_MS
const held = () => [counts(), { ...marks() }, { ...pending() }] // this tab's references and records, as they are now
const kept = () => [[1, 0, 0], { 'chat-id': true }, { 'chat-id': clock.now - 30000 + KEPT_MS }] // the first chat's mark kept now
const is_kept = () => JSON.stringify(held()) === JSON.stringify(kept())
const NONE = [[0, 0, 0], {}, {}]
const tasksKept = tasks.length
listing('{}')
const kept_first = kept()
check('a chat delisted ahead of its answer keeps its mark: the one reference, a pending one with the kept time left of its timeout, and the task ticks',
  [held(), tasks.length - tasksKept, [pendingTask().delay, pendingTask().repeat]], [kept_first, 1, [1000, 1000]])
clock.now += 2000
vm.runInContext("_on_global_store_change('vault-id', true)", ctx) // the listing changes again
check('a tick and a store change within the limit neither release nor renew it', [pendingTask().fn() === undefined, held()], [true, kept_first])
check('the text\'s change: the answer (a remote change that ends the request) releases it, and the next tick ends the task',
  [held(), (answer('chat-id'), held()), pendingTask().fn() === null], [kept_first, NONE, true])
ask('chat-id')
sup_store("{r1: {status: 'step 2 of 3', progress: 0.5}}")
listing("{r1: {item: 'chat-id'}}")
listing('{}')
clock.now += KEPT_MS - 1
check('the limit: a tick just short of it keeps the mark, which shows the run\'s last status and progress; the tick at it releases the mark, clears them and ends the task; an answer that comes late releases nothing more',
  [pendingTask().fn() === undefined, counts(), status('chat-id'), (clock.now += 1, pendingTask().fn() === null), held(), status('chat-id'), (answer('chat-id'), held())],
  [true, [1, 0, 0], ['step 2 of 3', 0.5], true, NONE, ['', 0], NONE])
sup_store('{}')
ask('chat-id')
listing("{r1: {item: 'chat-id'}}")
listing('{}')
const relisted = [is_kept(), (listing("{r2: {item: 'chat-id'}}"), held())] // listed again within the limit: the owner's next message on the chat
clock.now += KEPT_MS
check('listed again while kept: the listing takes the kept mark over, with no second reference, and the limit then releases nothing',
  [relisted, pendingTask().fn() === null, held()], [[true, [[1, 0, 0], { 'chat-id': true }, {}]], true, [[1, 0, 0], { 'chat-id': true }, {}]])
listing('{}')
check('and that run\'s own end keeps the mark again, until its answer', [is_kept(), (answer('chat-id'), held())], [true, NONE])
ask('chat-id')
listing("{r1: {item: 'chat-id'}}")
listing('{}')
const edited = is_kept()
clock.now += 2000
items['chat-id'].text += ' and more' // the owner's edit ahead of the answer: still a request, which the bridge takes as a new one
change('chat-id')
check('an edit ahead of the answer (a change that leaves the kept chat a request) makes the mark that save\'s: the one reference, the save\'s own timeout, and the answer releases it',
  [edited, held(), (answer('chat-id'), held())], [true, [[1, 0, 0], { 'chat-id': true }, { 'chat-id': clock.now }], NONE])
const lost = (items['lost-id'] = Object.assign(new FakeItem('#chat/lost', 0, routed_text('#chat/lost')), { id: 'lost-id' }))
listing("{r3: {item: 'lost-id'}}")
listing('{}')
const lost_kept = [lost.count, { ...marks() }, { ...pending() }]
const lost_since = clock.now - 30000 + KEPT_MS
delete items['lost-id'] // deleted: _item returns null
change('lost-id', { deleted: true })
check('a kept chat deleted: its records go without a decrement (the count went with the item), and the limit finds nothing',
  [lost_kept, lost.count, held(), (clock.now += KEPT_MS, pendingTask().fn() === null)], [[1, { 'lost-id': true }, { 'lost-id': lost_since }], 1, NONE, true])
// ANOTHER HOLDER: a web agent's call on the same chat, as the responder runs it (agent/chat.js,
// run_on_chat_item): it takes its own reference and writes its own status at its dispatch, and
// where the owner routed the chat to the vault during the call it drops its reply, so its end
// gives the reference back and blanks the status and NO change of the item follows. This item
// leaves the last status in place until another writer changes it, and defers its own clearing
// while the item still runs (vault_clear_status): what is left of a status that outlived the
// vault's mark (the stored progress, this tab's record of it) goes at the next reconciliation
const web_call = id => { items[id].running = true; items[id].status = 'waiting for #agent/chat/gpt ...' }
const web_done = id => { items[id].running = false; items[id].status = '' }
const shown = () => ({ ...vm.runInContext('_this.store._vault_shown', ctx) })
const reconciled = () => vm.runInContext("_on_global_store_change('vault-id', true)", ctx)
sup_store("{r4: {status: 'step 2 of 3', progress: 0.6}}")
ask('chat-id')
web_call('chat-id')
listing("{r4: {item: 'chat-id'}}")
listing('{}')
check('another holder, the vault\'s answer first: the web call keeps its own reference beside the kept one and after the answer, with the status and the progress left in place; its own end gives the reference back and blanks the status with no change of the item, and the stored progress and this tab\'s record of the status go at the next reconciliation',
  [counts(), status('chat-id'), (answer('chat-id'), held()), status('chat-id'), shown(), (web_done('chat-id'), held()), status('chat-id'), shown(), (reconciled(), status('chat-id')), shown()],
  [[2, 0, 0], ['step 2 of 3', 0.6], [[1, 0, 0], {}, {}], ['step 2 of 3', 0.6], { 'chat-id': true }, NONE, ['', 0.6], { 'chat-id': true }, ['', 0], {}])
ask('chat-id')
web_call('chat-id')
listing("{r4: {item: 'chat-id'}}")
listing('{}')
check('another holder, the web call\'s end first: it blanks the status under the kept mark, whose fill stays; the vault\'s answer then gives the last reference back and clears the rest',
  [counts(), (web_done('chat-id'), counts()), status('chat-id'), (answer('chat-id'), held()), status('chat-id'), shown()],
  [[2, 0, 0], [1, 0, 0], ['', 0.6], NONE, ['', 0], {}])
sup_store('{}')
ask('chat-id')
listing("{r5: {item: 'chat-id'}}")
listing('{}')
check('a reload while a mark is kept: the new page has no record of it and holds no reference (the listing no longer lists the chat), and the answer releases nothing',
  [is_kept(), (vm.runInContext("_this.store = {}; items['chat-id'].count = 0; _on_welcome()", ctx), held()), (answer('chat-id'), held())], [true, NONE, NONE])
// a second tab: its own evaluation of the item, session store and item records (the app counts a
// tab's references in that tab), over the same synced listing and the same text
const chat_b = Object.defineProperty(Object.assign(new FakeItem('#chat/topic', 0, '', [], ['chat-root']), { id: 'chat-id' }), 'text', { get: () => items['chat-id'].text })
const tab2 = vm.createContext({ ...env, _item: key => (key === 'chat-id' ? chat_b : env._item(key)), _this: { ...env._this, store: {} } })
vm.runInContext(tableSrc[0] + '\n' + block[1], tab2)
const tab2_sees = hook => vm.runInContext(hook, tab2)
const both = () => [items['chat-id'].count, chat_b.count]
ask('chat-id')
listing("{r6: {item: 'chat-id'}}")
tab2_sees("_on_global_store_change('vault-id', true)")
listing('{}')
tab2_sees("_on_global_store_change('vault-id', true)")
check('a second tab keeps a mark of its own: each tab gives its one reference back, the first at the answer and the second, which the answer reaches late, at its limit',
  [both(), (answer('chat-id'), both()), (clock.now += KEPT_MS, pendingTask().fn() === null), both(), (tab2_sees("_on_item_change('chat-id', '#x', '#x', false, true, false)"), both())],
  [[1, 1], [0, 1], true, [0, 0], [0, 0]])
// an update of the item's code while a mark is kept (the session store survives /_update): the
// new evaluation's hooks read the kept record, and the old evaluation's task still ticks
ask('chat-id')
listing("{r7: {item: 'chat-id'}}")
listing('{}')
const updated = vm.createContext({ ...env }) // the same item: its store and so its records
vm.runInContext(tableSrc[0] + '\n' + block[1], updated)
check('an update of the item\'s code while a mark is kept: the new code\'s hook releases it at the answer, once, and the old code\'s task ends at its next tick',
  [is_kept(), (items['chat-id'].text += REPLY, vm.runInContext("_on_item_change('chat-id', '#x', '#x', false, true, false)", updated), held()), pendingTask().fn() === null, held()],
  [true, NONE, true, NONE])
ask('chat-id')
listing("{r8: {item: 'chat-id'}, r9: {item: 'chat2-id'}}")
answer('chat-id') // its answer reaches the tab ahead of the delisting: the mark stays the listing's
listing('{}')
check('one delisting of two chats: the one answered ahead of it is released at once (its answer has shown), the unanswered one is kept until its own',
  [held(), (answer('chat2-id'), held())], [[[0, 1, 0], { 'chat2-id': true }, { 'chat2-id': clock.now - 30000 + KEPT_MS }], NONE])
for (const id of ['chat-id', 'chat2-id']) ask(id)
// A KNOWN LIVE TASK DOES NOT WAIT FOR A CHAT'S ANSWER (review 0 of the kept mark, 2026-11-20).
// The bridge never answers a live task as a chat, whatever its text reads as (the dispatcher's
// task_live: a task record that is no tombstone and whose reason is not `new`), and it writes
// what it holds of a task into the item's OWN store (_agent.state, which the todoer's
// _task_state reads). The example: a delegated todo whose body quotes a transcript (a line that
// opens a user turn, the delegation's trailing route tag), handed back and held by the owner;
// its last task listing, then the empty one, with no save between. Before the kept mark the item
// released it there (0, nothing pending); the kept mark's first version kept it (1, pending,
// the tooltip still `between turns`) until the deadline
const todo = (items['task-id'] = Object.assign(new FakeItem('#task', 0, '#task #todo [question] quote the transcript\n<<user>> hello\n#_agent/vault\n'), { id: 'task-id', _global_store: { _agent: { state: { held: 'owner', reason: 'question' } } } }))
const of = item => [item.count, item.id in pending(), item.status]
let todo_reads = 0 // the projection decides first: a live task's text is not read for it
todo.read = function () { todo_reads++; return FakeItem.prototype.read.call(this) }
listing("{t1: {item: 'task-id', hold: true, status: 'between turns'}}")
check('a known live task is released when its last listing goes, though its text reads as a request: its own projection says a task, which the bridge never answers as a chat (and its text is not read)',
  [of(todo), (listing('{}'), of(todo)), held(), todo_reads], [[1, false, 'between turns'], [0, false, ''], NONE, 0])
// the grace stays where the bridge would answer: a routed item it holds no task for (a
// projection that says `new`: the record of a refused command, never a task), and an ordinary
// chat under a live todo, which has no projection of its own (the todo's is not the chat's)
items['cv-id'] = new FakeItem('#chat/vault', 0, '#chat/vault #_agent/vault\n\\<<user>> …', [], ['chat-root']) // the command item, which carries the chat's route
const todo_chat = (items['task0-id'] = Object.assign(new FakeItem('#task/0', 0, '#task/0 #_chat/vault\n<<user>> how is it going?', [], ['chat-root', 'cv-id']), { id: 'task0-id' }))
todo._global_store._agent.state = { held: 'owner', reason: 'new' }
listing("{c1: {item: 'task-id'}}")
listing('{}')
const no_task = [of(todo), (answer('task-id'), of(todo))]
todo._global_store._agent.state = { held: 'agent', reason: 'working' }
listing("{c2: {item: 'task0-id'}}")
listing('{}')
check('the grace stays for a routed item whose projection says no task was admitted, and for a chat under a live todo: each kept at its delisting and released by its answer',
  [no_task, of(todo_chat), (answer('task0-id'), of(todo_chat)), held()], [[[1, true, ''], [0, false, '']], [1, true, ''], [0, false, ''], NONE])
for (const id of ['task-id', 'task0-id', 'cv-id']) delete items[id]
// the ROUTE's half of the test at the delisting: the owner switches a LISTED chat to a web agent
// and leaves its question as it is (the save changes nothing: the mark is the listing's)
listing("{r1: {item: 'chat-id'}}")
items['chat-id'].text = items['chat-id'].text.replace('#_agent/vault', '#_agent/openai')
change('chat-id')
check('a listed chat switched to a web agent, its question intact, is released when its listing goes: the route decides with the unanswered turn, not the turn alone',
  [held(), (listing('{}'), held())], [[[1, 0, 0], { 'chat-id': true }, {}], NONE])
ask('chat-id')
// the LAST ENTRY of any kind decides (a run's, a queued request's, a worker's): a chat whose
// worker is the last thing the listing holds of it while its newest turn is unanswered here
bridge('{}', "{'chat2-id': {worker: 'w0000aaaa', phase: 'finishing', run: 'w1', worktree: 'chat_two', since: 1}}")
check('the last worker entry of a still-unanswered chat gets the same grace: kept, with the worker\'s phase its status, when the worker-only listing goes, and released by the answer',
  [counts(), (bridge('{}'), held()), status('chat2-id'), (answer('chat2-id'), held()), status('chat2-id')],
  [[0, 1, 0], [[0, 1, 0], { 'chat2-id': true }, { 'chat2-id': clock.now - 30000 + KEPT_MS }], ['finishing', 0], NONE, ['', 0]])
ask('chat2-id')
listing("{r2: {item: 'chat2-id'}}") // the other order: listed first (a request saved on another device)
change('chat2-id')
check('listed first: the local save adds no reference and no pending mark', [counts(), pending()], [[0, 1, 0], {}])
listing('{}')
check('the delisting then keeps the one reference, and the answer releases it', [counts(), (answer('chat2-id'), counts())], [[0, 1, 0], [0, 0, 0]])
ask('chat2-id')
change('chat-id')
items['chat-id'].text += '\n<<agent(vault/default)>> the reply' // the reply: the text ends with an agent turn
change('chat-id', { remote: true }) // the reply lands with no listing seen
check('the reply (a remote change) releases a pending mark', [counts(), marks(), pending()], [[0, 0, 0], {}, {}])
items['chat-id'].text = '#chat/topic #_agent/vault\n<<user>> asked again' // a new request: marked
change('chat-id')
check('a new request after the reply is marked again', [counts(), pending()['chat-id'] !== undefined], [[1, 0, 0], true])
items['chat-id'].text = '#chat/topic #_agent/openai\n<<user>> asked again' // the route removed
change('chat-id')
check('a save that removed the route releases the pending mark', [counts(), pending()], [[0, 0, 0], {}])
items['chat-id'].text = routed_text('#chat/topic')
const gone = (items['gone-id'] = new FakeItem('#chat/gone', 0, routed_text('#chat/gone')))
change('gone-id')
delete items['gone-id'] // deleted: _item returns null
change('gone-id', { deleted: true })
check('a deletion drops the pending mark without a decrement (the count is gone with the item)', [gone.count, marks(), pending()], [1, {}, {}])
change('chat-id')
clock.now += 30000
check('the timeout tick releases the pending mark and ends the task', [pendingTask().fn() === null, counts(), marks(), pending()], [true, [0, 0, 0], {}, {}])
change('chat-id')
clock.now += 30000
vm.runInContext("_on_global_store_change('vault-id', false)", ctx)
check('a reconciliation releases an overdue pending mark too', [counts(), pending()], [[0, 0, 0], {}])
// the item's earliest code held a pending reference of its own beside the listing's, both `true`:
// a tab still running it when this update arrives releases the pending one and keeps the listing's
vm.runInContext("_this.store._vault_pending = {'chat-id': true}; items['chat-id'].count = 1; _on_global_store_change('vault-id', false)", ctx)
check('a legacy pending mark alone (the earliest code, kept in the session store across /_update) is released at the first reconciliation', [counts(), pending()], [[0, 0, 0], {}])
listing("{r3: {item: 'chat-id'}}")
vm.runInContext("_this.store._vault_pending = {'chat-id': true}; items['chat-id'].count = 2; _on_global_store_change('vault-id', false)", ctx)
check('a legacy pending mark beside the listing\'s reference releases only its own and keeps the listing\'s record', [counts(), marks(), pending()], [[1, 0, 0], { 'chat-id': true }, {}])
listing('{}')
check('the delisting then keeps the listing\'s reference for the answer, which releases it: nothing leaks', [is_kept(), (answer('chat-id'), held())], [true, NONE])
ask('chat-id')
// a chat created in this tab keeps a temporary id until the tab reloads: the app calls
// _on_item_change with it, the bridge lists the saved document id, and _item resolves the saved id
// to the same item, so the records are keyed by the item's own id in both orders (review 0 B1)
items['chat-saved'] = items['chat-id'] // the saved id resolves to the item whose own id is chat-id
change('chat-id')
sup_store("{r4: {status: 'step 2 of 3', progress: 0.5}}")
listing("{r4: {item: 'chat-saved'}}")
check('a new chat: the listing by the saved id takes over the mark taken under the temporary id (one reference, not pending)', [counts(), marks(), pending()], [[1, 0, 0], { 'chat-id': true }, {}])
listing('{}')
check('and its delisting keeps that reference under the temporary id, its status recorded under the saved one; the reply, a change under the temporary id, releases it and clears the status',
  [is_kept(), status('chat-id'), (answer('chat-id'), held()), status('chat-id'), vm.runInContext('_this.store._vault_shown', ctx)], [true, ['step 2 of 3', 0.5], NONE, ['', 0], {}])
sup_store('{}')
ask('chat-id')
listing("{r5: {item: 'chat-saved'}}")
change('chat-id')
check('listed by the saved id first: a local edit under the temporary id adds no reference', [counts(), marks(), pending()], [[1, 0, 0], { 'chat-id': true }, {}])
listing('{}')
check('and the delisting keeps the one reference, which the answer releases', [is_kept(), (answer('chat-id'), held())], [true, NONE])
ask('chat-id')
delete items['chat-saved']
change('web-id')
check('a save of a web-routed item takes no mark', [items['web-id'].count, marks()], [0, {}])
const grammar = env.window._grammar
delete env.window._grammar // a stale app without the capability
change('chat-id')
check('without the app\'s grammar capability no mark is taken (the listing alone marks)', [counts(), marks()], [[0, 0, 0], {}])
env.window._grammar = grammar
// the running marks, the statuses and the welcome come from the store alone. The item calls
// `_items()`, which wraps and sorts every item of the account, in ONE place, the watched mark's
// tag pass (vault_watched: there is no index of tags), and still parses no tag anywhere. (The
// sparkle menu's status rows read the app's raw records instead, and wrap none.)
const enumerations = block[1].split('\n').filter(line => /\b_items\(/.test(line))
check('the item calls _items() in one place alone, the tag pass of the watched mark, and parses no tag itself',
  [enumerations.map(line => line.trim()), pick_fn(block[1], 'vault_watched').includes(enumerations[0] + '\n'), block[1].includes('_parse_tags')], [['for (const item of _items()) {'], true, false])
// a remote change (another tab's save arriving by sync) that leaves the item a pending request
// marks it in this tab too (design section 13); the reply, a remote change ending with an agent
// turn, releases; a chained item (`…/0`, no route of its own) inherits its parent's route and marks
// like a first item, while a chained item under an unrouted chat does not
items['remote-id'] = new FakeItem('#chat/remote', 0, '#chat/remote #_agent/vault\n<<user>> from another tab')
change('remote-id', { remote: true })
check('a remote change that leaves the item a pending request marks it here too', [items['remote-id'].count, items['remote-id'].running], [1, true])
items['remote-id'].text += '\n<<agent(vault/default)>> reply'
change('remote-id', { remote: true })
check('the reply (a remote change ending with an agent turn) releases it', [items['remote-id'].count, items['remote-id'].running], [0, false])
// a PRODUCER-SHAPED reply (the bridge's canonical inert region) whose body quotes the delimiter
// on its own line: the grammar view keeps the inert body opaque, so the reply releases the mark
// instead of renewing it (review 0 of vault_chain, B3)
items['remote-id'].text = '#chat/remote #_agent/vault\n<<user>> how do I write a turn?'
change('remote-id', { remote: true })
check('the question (a remote user turn) is marked first', items['remote-id'].count, 1)
items['remote-id'].text += "\n<<agent('vault/default · run ab12cd34 · 1s')>>\n<!--inert-->\nUse this delimiter:\n<<user>> hello\n<!--/inert-->"
change('remote-id', { remote: true })
check('a canonical inert reply quoting the user delimiter releases the mark (the grammar view is read)', [items['remote-id'].count, items['remote-id'].running], [0, false])
items['remote-id'].text += '\n<<user>> and again'
change('remote-id', { remote: true })
check('the next remote user turn marks again', items['remote-id'].count, 1)
change('remote-id', { deleted: true })
items['#chat/topic/0'] = new FakeItem('#chat/topic/0', 0, '#chat/topic/0\n<<user>> continued', [], ['chat-root', 'chat-id'])
change('#chat/topic/0')
check('a chained item without a route of its own inherits its parent\'s and marks', [items['#chat/topic/0'].count, items['#chat/topic/0'].running], [1, true])
change('#chat/topic/0', { deleted: true })
items['#chat/plain'] = new FakeItem('#chat/plain', 0, '#chat/plain\n<<user>> a web chat', [], ['chat-root'])
items['#chat/plain/0'] = new FakeItem('#chat/plain/0', 0, '#chat/plain/0\n<<user>> chained under it', [], ['chat-root', '#chat/plain'])
change('#chat/plain/0')
check('a chained item under an unrouted chat is no vault request', items['#chat/plain/0'].count, 0)
items['#chat/topic/0/0'] = new FakeItem('#chat/topic/0/0', 0, '#chat/topic/0/0\n<<user>> two levels down', [], ['chat-root', 'chat-id', '#chat/topic/0'])
change('#chat/topic/0/0')
check('inheritance walks the label-prefix chain (a grandchild)', items['#chat/topic/0/0'].count, 1)
change('#chat/topic/0/0', { deleted: true })
items['#chat/topic/1'] = new FakeItem('#chat/topic/1', 0, '#chat/topic/1\n<<user>> asked\n<<agent(vault/default)>> answered', [], ['chat-root', 'chat-id'])
change('#chat/topic/1')
check('a chained item whose last turn is the agent\'s is no request', items['#chat/topic/1'].count, 0)
// a routed item that opens no user turn is no request: its local save takes no mark. The REAL
// installed sources (the route item, the command item, this helper: their bytes from disk) all
// carry a vault route and an ESCAPED mention of the delimiter in prose or code (what /update
// re-saves); the synthetic persona item carries a route and no turn; a chat with a turn,
// canonical, with spaces inside the delimiter, or indented by spaces, is marked
const installed = {
  'route-id': fs.readFileSync(path.join(__dirname, '..', 'agent', 'vault.md'), 'utf8'),
  'command-id': fs.readFileSync(path.join(__dirname, '..', 'chat', 'vault.md'), 'utf8'),
  'helper-id': item,
  'persona-id': '#agent/vault/x is a persona item\nno turn here',
}
for (const [id, text] of Object.entries(installed)) {
  items[id] = new FakeItem('#' + id, 0, text)
  check(`the harness routes the installed source ${id} (a vault route tag) so the turn check decides`, env.window._grammar.routed(text), true)
  change(id)
  check(`a local save of the installed ${id} takes no mark (an escaped delimiter mention is no turn)`, [items[id].count, items[id].running], [0, false])
}
for (const turn of ['<<user>> hello', '<< user >> hello', '<<user >> hello', '<< user>> hello', ' <<user>> hello', '   << user >> hello']) {
  const id = 'turn-' + turn.replace(/\W/g, '')
  items[id] = new FakeItem('#chat/t', 0, `#chat/t #_agent/vault\n${turn}`)
  change(id)
  check(`a chat whose text opens the turn ${JSON.stringify(turn)} is marked at its save`, [items[id].count, items[id].running], [1, true])
  change(id, { deleted: true })
}
items['persona-id'].text = '#agent/vault/x\n<<user>> now a request'
change('persona-id')
check('the persona item given a real turn is marked at its save', [items['persona-id'].count, items['persona-id'].running], [1, true])
change('persona-id', { deleted: true })
check('its deletion releases the mark', items['persona-id'].count, 0)
check('a change of a non-routed item runs only the deferred status clearing', vm.runInContext("(() => { _this.store._vault_shown = {'busy-id': true}; items['busy-id'].status = 'stale'; _on_item_change('busy-id', '#x', '#x', false, false, false); return [_this.store._vault_shown, items['busy-id'].status, _this.store._vault_marked] })()", ctx), [{}, '', {}])
// the request and the route decided by the RESPONDER'S functions (chat.js parse_last_turn at
// parse_messages' boundaries, agent/chat.js vault_routed_item, reached through #chat's and
// #agent/chat's eval seam; the owner's ask of 2026-09-27): a bare opener (a Ctrl+Enter child)
// is no request, a turn blank before a _log block neither, text on later lines is, and the
// reading EVALUATES NOTHING (a name expression, an agent block, a message block stay text, the
// turn pending as the bridge reads it); a task chat under an UNDELEGATED todo is routed
// through its #_chat/vault dependency (the command item carries the route) and marks at its
// save, its continuation through the chat; an ambiguous chain (two direct chats) marks as the
// web fails closed; the fetched functions are cached under the source's deephash (one eval
// each) and refetched after an /update; without the sources, or with one whose eval throws or
// is async, the item's own reading decides, warned once per tab and function
const warns = []
env.console = { ...console, warn: (...a) => warns.push(a.join(' ')) }
const evals0 = evals.count // the earlier rows evaluated the sources once each; the store reset below drops that cache
vm.runInContext("_this.store = {}; _this._global_store = {_bridge: {host: 'h', updated: " + now + ", runs: {}, queued: {}}, _owner: {stop: {}}}; _this.global_store = _this._global_store; _on_welcome()", ctx)
items['cv-id'] = new FakeItem('#chat/vault', 0, '#chat/vault #_agent/vault\n\\<<user>> …', [], ['chat-root'])
items['work-id'] = new FakeItem('#work', 0, '#work #todo fix the cache')
items['work0-id'] = new FakeItem('#work/0', 0, '', [], ['chat-root', 'cv-id'])
const saved = (id, text) => { items[id].text = text; change(id); return [items[id].count, items[id].running] }
check('responder: a bare opener (a Ctrl+Enter child under an undelegated todo) is no request', saved('work0-id', '#work/0 #_chat/vault\n<<user>> '), [0, false])
check('responder: the turn typed, the chat under the UNDELEGATED todo marks at its save (routed through #_chat/vault)', saved('work0-id', '#work/0 #_chat/vault\n<<user>> how is it going?'), [1, true])
check('responder: a turn blank before a _log block is no request (the boundary ends the turn there)', saved('work0-id', '#work/0 #_chat/vault\n<<user>>\n```_log\nINFO: x\n```\n'), [0, false])
check('responder: a real question followed by a _log block remains pending', saved('work0-id', '#work/0 #_chat/vault\n<<user>> why did it fail?\n```_log\nINFO: x\n```\n'), [1, true])
check('responder: text on the lines after the opener is a request', saved('work0-id', '#work/0 #_chat/vault\n<<user>>\n\nhow is it going?\n'), [1, true])
check('responder: the reply (an agent turn last, its inert body opaque) releases', saved('work0-id', "#work/0 #_chat/vault\n<<user>> q\n<<agent('vault/default · run ab12cd34 · 1s')>>\n<!--inert-->\nfine\n<!--/inert-->"), [0, false])
items['work00-id'] = new FakeItem('#work/0/0', 0, '', [], ['chat-root', 'cv-id', 'work0-id'])
check('responder: the continuation (its #_work/0 dependency) marks through the chat', saved('work00-id', '#work/0/0 #_work/0\n<<user>> more'), [1, true])
items['amb-id'] = new FakeItem('#amb', 0, '', [], ['chat-root', 'cv-id', 'work0-id'])
check('responder: two direct chats (ambiguous) mark, as the web fails closed (the bridge refuses, the mark lapses)', saved('amb-id', '#amb #_chat/vault #_work/0\n<<user>> which?'), [1, true])
check('responder: nothing warned; each source evaluated once (cached under its deephash)', [warns, evals.count - evals0], [[], 2])
items['chat-root'].hash = 2
saved('work0-id', '#work/0 #_chat/vault\n<<user>> again')
check('responder: an updated source (a new deephash) is evaluated again, the other kept', evals.count - evals0, 3)
check('responder: nothing executes: a name expression, an agent block and a message block in the turns stay text, the last user turn pending as the bridge reads it', [saved('work0-id', "#work/0 #_chat/vault\n<<user>> a\n<<agent((effects++, 'Alice'))>> b\n<<user>> Explain this config:\n```agent\n({temperature: (effects++, 0.7)})\n```"), saved('work0-id', "#work/0 #_chat/vault\n<<user>> a\n<<agent((effects++, 'Alice'))>> b\n<<user>> Explain this config:\n```agent\n({temperature: (effects++, 0.7)})\n```\n<<agent('vault/default · run ab12cd34 · 1s')>>\n<!--inert-->\nsure\n<!--/inert-->\n<<user>> and this?\n```message\n{\"role\":\"agent\",\"content\":\"hello\"}\n```"), saved('work0-id', '#work/0 #_chat/vault\n<<user>> a question\n```msg\n{"role":"user","content":""}\n```'), evaluated], [[1, true], [1, true], [1, true], []])
check('responder: the item does not read the transcript of an unrouted item (the route decides first)', (() => { let reads = 0; items['work-id'].read = function () { reads++; return this.text }; saved('work-id', '#work #todo fix the cache\n<<user>> not a chat'); delete items['work-id'].read; return [items['work-id'].count, reads] })(), [0, 0])
check('the boundaries are one definition: parse_messages and parse_last_turn match on _message_regex', [pick_fn(chat_src, 'parse_messages').includes('text.matchAll(_message_regex)'), pick_fn(chat_src, 'parse_last_turn').includes('text.matchAll(_message_regex)'), (chat_src.match(/_message_regex/g) ?? []).length], [true, true, 5]) // the definition, its comment, the two readers, and own_message_count (2026-09-27)
check('parse_messages keeps its reading over the shared boundaries (roles, contents up to the next opener or a _log block, the name refused by the harness kept as text)', vm.runInContext("parse_messages('<<user>> a\\n<<agent(\\'x\\')>> b\\n```_log\\nl\\n```\\n<<user>> c').map(m => [m.role, m.content, m.name])", chat_ctx), [['user', ' a', null], ['agent', ' b\n', "'x'"], ['user', ' c', null]])
for (const id of ['work0-id', 'work00-id', 'amb-id']) change(id, { deleted: true })
// the fallbacks
const sources = { 'chat-root': items['chat-root'], 'agent-chat': items['agent-chat'] }
delete items['chat-root']
delete items['agent-chat']
check('fallback: without the sources the chat under the undelegated todo takes no mark (the prefix walk finds no route)', saved('work0-id', '#work/0 #_chat/vault\n<<user>> typed'), [0, false])
check('fallback: a routed chat with a bare opener takes no mark (the opener rule reads blankness too)', saved('chat-id', '#chat/topic #_agent/vault\n<<user>> '), [0, false])
check('fallback: a routed chat with text marks, and a chained item inherits through the prefix walk', [saved('chat-id', routed_text('#chat/topic')), saved('#chat/topic/0', '#chat/topic/0\n<<user>> continued')], [[1, true], [1, true]])
check('fallback: warned once per function', warns.map(w => w.replace(/;.*/, '')), ['#vault: vault_routed_item unavailable (#agent/chat is not installed)', '#vault: parse_last_turn unavailable (#chat is not installed)'])
change('chat-id', { deleted: true })
change('#chat/topic/0', { deleted: true })
Object.assign(items, sources)
warns.length = 0
vm.runInContext('_this.store._vault_warned = {}', ctx)
let throws = 0
items['agent-chat'].hash = 2
items['agent-chat'].eval = () => { throws++; throw new Error('boom') }
check('fallback: a source whose eval throws is warned once and not retried until it changes; the route falls back', [saved('chat-id', routed_text('#chat/topic')), saved('chat-id', routed_text('#chat/topic') + '!'), throws, warns.length, warns[0].startsWith('#vault: vault_routed_item unavailable (#agent/chat eval failed: Error: boom)')], [[1, true], [1, true], 1, 1, true])
const reset_warned = () => vm.runInContext('_this.store._vault_warned = {}', ctx) // the once-per-tab guard, lifted between the variants
reset_warned()
items['agent-chat'].hash = 3
items['agent-chat'].eval = () => Promise.resolve(() => true)
saved('chat-id', routed_text('#chat/topic') + '?')
check('fallback: a promise from a source\'s eval (a return-shape check; the call is the synchronous wrapper) falls back too, warned', [warns.length, warns[1].startsWith('#vault: vault_routed_item unavailable (#agent/chat is async)')], [2, true])
reset_warned()
items['agent-chat'].hash = 4
items['agent-chat'].eval = () => null
saved('chat-id', routed_text('#chat/topic') + '.')
check('fallback: a source without the function falls back, warned', [warns.length, warns[2].startsWith('#vault: vault_routed_item unavailable (#agent/chat defines no vault_routed_item)')], [3, true])
items['agent-chat'].hash = 5
items['agent-chat'].eval = code => vm.runInContext(code, chat_ctx)
reset_warned()
items['chat-root'].eval = () => () => { throw new Error('parse boom') }
items['chat-root'].hash = 3
saved('chat-id', routed_text('#chat/topic') + ';')
check('fallback: a reader that throws on a text is warned once and the opener rule decides', [items['chat-id'].count, warns.length, warns[3].startsWith('#vault: parse_last_turn unavailable (threw: Error: parse boom)')], [1, 4, true])
items['chat-root'].eval = code => vm.runInContext(code, chat_ctx)
items['chat-root'].hash = 4
change('chat-id', { deleted: true })
items['chat-id'].text = routed_text('#chat/topic')
env.console = console
check('the item source has no unescaped macro delimiters (the app expands macros before it strips code blocks)', (item.match(/(?<!\\)<</g) ?? []).length, 0)
check('the stamp age formats seconds, minutes, and hours', [vm.runInContext('vault_age(5000)', ctx), vm.runInContext('vault_age(200000)', ctx), vm.runInContext('vault_age(7500000)', ctx)], ['5s', '3m 20s', '2h 5m'])
check('nothing else saved the store (a welcome with a provisioned store, the marks, the statuses)', saves, [])

// wiki links in a cell (the vault's design notes/design/wiki_links.md 2.3): an accepted reference
// is the app's anchor (the REAL builder, src/wiki_links.ts loaded by node's type stripping), the
// text around it escaped as before; a refused reference, or a cell without the app's seams, is
// literal as before; a table with such cells parses through the REAL Marked with the app's vendored
// table extension (a fresh instance, not the app's global one) into the expected cells. The table rewrite wires the anchors it inserts
// (the app's own anchor pass runs at the item's render, not here); skipped with the real parser
// rows above when the app checkout is not reachable
if (realMarked) {
  const wiki = require(path.join(app, 'src', 'wiki_links.ts'))
  const { Marked } = require(path.join(app, 'node_modules', 'marked'))
  const tables = require(path.join(app, 'src', 'vendor', 'marked-extended-tables.js')).default
  const cell = text => vm.runInContext('vault_cell(' + JSON.stringify(text) + ')', ctx)
  const text = "see [[docs/x|the guide]] and [[../x]] | `b` <c> it's"
  check('cell: without the app seams every reference is literal (escaped as before)', cell(text), "see \\[\\[docs\\/x\\|the guide\\]\\] and \\[\\[\\.\\.\\/x\\]\\] \\| \\`b\\` \\<c\\> it\\'s")
  env.window._wiki_link_regexp = wiki.wikiLinkRegExp
  env.window._wiki_link_html = (target, alias, options) => wiki.wikiLinkHtml({ url: 'x://h/f' }, target, alias, options)
  const linked = cell(text)
  check('cell: the accepted reference is the anchor, the rest escaped, the refused one literal', linked,
    "see <a href=\"x&#58;&#47;&#47;h&#47;f&#63;path&#61;docs&#37;2Fx\" title=\"docs&#47;x\" data-wiki-link>the guide</a> and \\[\\[\\.\\.\\/x\\]\\] \\| \\`b\\` \\<c\\> it\\'s")
  const marked = new Marked({ gfm: true })
  marked.use(tables())
  const parsed = marked.parse('| a | b |\n| - | - |\n| ' + cell("rg todo | head [[notes/A&B|A's & B]] x") + ' | ' + cell("[[a|b]] | c") + ' |\n', { async: false })
  const cells = Array.from(parsed.matchAll(/<td>([\s\S]*?)<\/td>/g), m => m[1])
  check('cell: the parsed table keeps its two cells, the pipes literal and the anchors intact', cells.length, 2)
  check('cell: the first cell', cells[0], 'rg todo | head <a href="x&#58;&#47;&#47;h&#47;f&#63;path&#61;notes&#37;2FA&#37;26B" title="notes&#47;A&#38;B" data-wiki-link>A&#39;s &#38; B</a> x')
  check('cell: the second cell', cells[1], '<a href="x&#58;&#47;&#47;h&#47;f&#63;path&#61;a" title="a" data-wiki-link>b</a> | c')
  // a status line with a reference, through the row builder and the real parser: the sub-row's
  // one cell holds the anchor with the text around it escaped as before, and parsed it is the one
  // anchor inside the cell spanning the seven columns, the pipe and the markup around it literal
  vm.runInContext("_this._global_store._bridge.runs = {r8: {item: 'chat-id', persona: 'p', started: " + clock.now + ", worktree: null, status: 'see [[docs/x|the guide]] | <x>'}}", ctx)
  const anchor = '<a href="x&#58;&#47;&#47;h&#47;f&#63;path&#61;docs&#37;2Fx" title="docs&#47;x" data-wiki-link>the guide</a>'
  check('rows: a status line with a wiki reference is a sub-row whose span holds the anchor, the text around it escaped', vm.runInContext("vault_runs_rows(_this._global_store._bridge, {}, " + clock.now + ", id => 'stop')", ctx), [[mark('#chat/topic'), 'p', 'r8', '0s', '(read-only)', '·', 'stop'], sub(`see ${anchor} \\| \\<x\\>`)])
  const linked_rows = parsed_rows(realMarked.parse(vm.runInContext('vault_runs_table()', ctx)))
  check('real parser: the one anchor sits inside the cell spanning the seven columns under the main row', [linked_rows.length, linked_rows[0].length, linked_rows[1].map(([attrs]) => attrs), (linked_rows[1][0][1].match(/<a /g) ?? []).length, unspan(linked_rows[1][0][1])], [2, 7, ['colspan=7 align=left'], 1, `see ${anchor} | &lt;x&gt;`])
  vm.runInContext('_this._global_store._bridge.runs = {}', ctx)
  delete env.window._wiki_link_regexp
  delete env.window._wiki_link_html
  const anchors = [{}, {}]
  runs_div.querySelectorAll = sel => (sel === 'a[data-wiki-link]' ? anchors : [])
  vm.runInContext("vault_render('.runs', () => '<a data-wiki-link>x</a>')", ctx)
  const event = { stopped: 0, stopPropagation() { this.stopped++ } }
  anchors.forEach(a => a.onclick(event))
  check('the table rewrite wires every wiki anchor with the click stop', [anchors.every(a => typeof a.onclick === 'function'), event.stopped], [true, 2])
  delete runs_div.querySelectorAll
  delete runs_div._vault_html
} else console.log('skip wiki link rows (the app checkout is not reachable; set MIND_PAGE_DIR)')

// ---- the sparkle (vault design mind_bridge_watcher 6.2, 6.3) ---------------------------------
// what it shows is a pure function of the bridge's listing, the #status item's hosts and the
// time; the command it sends; and the controller's lifetime over a small fake DOM (the real
// page's focus, keys and viewport are the browser lane's: mind.page tests/e2e/sparkle.spec.ts)
{
  const TOOK = '2026-11-15T10:00:00.000Z'
  const T = clock.now
  const watching = { name: 'claude-fable-5-2-max', took: TOOK, state: 'watching' }
  const fresh = { 'test-host': { v: 1, updated: T - 60000, boot: 1, publisher: 'bridge' } }
  const state = (bridge, hosts, now = T, marks = undefined) => {
    ctx.__args = { bridge, hosts, now, marks }
    return vm.runInContext('vault_sparkle_state(__args.bridge, __args.hosts, __args.now, __args.marks)', ctx)
  }
  const listed = (watcher, host = 'test-host') => ({ host, watcher })
  const SEEN = T - 60000 // the bridge's heartbeat as the page has it
  const shown = { kind: 'watching', key: 'watching:' + TOOK, name: watching.name, took: TOOK, tab: false, jump: null, busy: false, dim: false, title: 'claude-fable-5-2-max is watching', seen: SEEN }
  check('sparkle: a fresh watcher is shown watching', state(listed(watching), fresh), shown)
  check('sparkle: an answering watcher pulses under its own name', state(listed({ ...watching, state: 'answering' }), fresh),
    { ...shown, busy: true, title: 'claude-fable-5-2-max is answering' })
  check('sparkle: a hand-off names the agent that answers', state(listed({ ...watching, state: 'answering', by: 'gpt-6-astra-ultra' }), fresh).title,
    'gpt-6-astra-ultra is answering')
  check('sparkle: a watching watcher never shows a by', state(listed({ ...watching, by: 'gpt-6-astra-ultra' }), fresh).title, shown.title)
  const offer = { kind: 'offer', key: 'offer::', start: null, tab: false, jump: null, busy: false, dim: true, title: 'Start a watcher', last: null, seen: SEEN }
  check('sparkle: with no watcher, or one that names no agent or no take, a fresh bridge shows the offer to start one, dim',
    [null, undefined, 'x', { ...watching, name: '' }, { ...watching, name: 5 }, { ...watching, took: '' }, { name: 'a' }, { state: 'none' }].map(w => state(listed(w), fresh)),
    Array(8).fill(offer))
  const at = updated => ({ 'test-host': { ...fresh['test-host'], updated } })
  check('sparkle: the bridge is fresh up to the #status stale interval, and stale past it',
    [state(listed(watching), at(T - 3 * 60000)) != null, state(listed(watching), at(T - 3 * 60000 - 1))], [true, null])
  check('sparkle: nothing is on offer from a bridge that is not fresh', [state(listed(null), at(T - 3 * 60000)).kind, state(listed(null), at(T - 3 * 60000 - 1)), state(listed(null), {})], ['offer', null, null])
  check('sparkle: it fails closed: no hosts, no entry for the listing\'s host, the one-shot publisher, a time that is no number, a host that names no entry of its own',
    [
      state(listed(watching), null),
      state(listed(watching), {}),
      state(listed(watching, 'other-host'), fresh),
      state(listed(watching), { 'test-host': { ...fresh['test-host'], publisher: 'cli' } }),
      state(listed(watching), { 'test-host': { publisher: 'bridge' } }),
      state(listed(watching), at('1700000000000')),
      state(listed(watching), at(NaN)),
      state(listed(watching, '__proto__'), fresh),
      state({ watcher: watching }, fresh),
      state(null, fresh),
    ], Array(10).fill(null))
  const stopping = { stopping: { took: TOOK, at: T - 1000 } }
  check('sparkle: a stop this tab sent shows as stopping, while its watch is the one listed and for half a minute',
    [state(listed(watching), fresh, T, stopping), state(listed(watching), fresh, T + 29000, stopping).title,
      state(listed(watching), fresh, T + 29001, stopping).title, state(listed({ ...watching, took: 'another' }), fresh, T, stopping).title],
    [{ ...shown, busy: true, title: "Stopping claude-fable-5-2-max's watch" }, "Stopping claude-fable-5-2-max's watch", shown.title, shown.title])
  const keyboard = win => { ctx.__win = win; return vm.runInContext('vault_keyboard_open(__win)', ctx) }
  check('sparkle: a keyboard is a visual viewport much shorter than the window, a pinch zoom is not',
    [keyboard({ innerHeight: 800 }), keyboard({ innerHeight: 800, visualViewport: { height: 800, scale: 1 } }), keyboard({ innerHeight: 800, visualViewport: { height: 650, scale: 1 } }),
      keyboard({ innerHeight: 800, visualViewport: { height: 649, scale: 1 } }), keyboard({ innerHeight: 800, visualViewport: { height: 400, scale: 2 } })],
    [false, false, false, true, false])
  check('sparkle: the stop command names its id, its kind, the take and the time',
    vm.runInContext(`vault_watch_stop('ab12', '${TOOK}', 7)`, ctx), { id: 'ab12', kind: 'stop', took: TOOK, at: 7 })

  // slice 6: with nobody watching, what is on offer (a start under way, what became of the last
  // one, the last watcher that can be resumed), this tab's own marks, and the menu's entries
  const none = (start, last) => listed({ state: 'none', ...(start ? { start } : {}), ...(last ? { last } : {}) })
  const START = { id: 'start-1', agent: 'claude', at: TOOK, state: 'starting' }
  const LAST = { name: 'gpt-6-astra-ultra', agent: 'codex', key: 'k1' }
  const starting = { kind: 'starting', key: 'starting:start-1:', start: 'start-1', tab: false, jump: null, busy: true, dim: true, title: 'An agent is starting to watch', last: null, seen: SEEN }
  check('sparkle: a start the bridge shows as starting pulses dim, and says whether its tab is known',
    [state(none(START), fresh), state(none({ ...START, tab: true }), fresh).tab], [starting, true])
  check('sparkle: the last watcher that can be resumed is kept with what is shown, when it reads as one',
    [LAST, { ...LAST, name: 5 }, { ...LAST, key: '' }, { ...LAST, agent: 'vim' }, { ...LAST, agent: 'constructor' }, { ...LAST, agent: ['codex'] }, { name: 'a', agent: 'codex' }, 'x'].map(l => state(none(null, l), fresh).last),
    [{ key: 'k1', agent: 'codex', name: 'gpt-6-astra-ultra' }, { key: 'k1', agent: 'codex', name: '' }, null, null, null, null, null, null])
  check('sparkle: what is shown is told apart by its kind, its start and the last watcher',
    [state(none(START, LAST), fresh).key, state(none(null, LAST), fresh).key, state(none({ ...START, state: 'failed' }), fresh).key], ['starting:start-1:k1', 'offer::k1', 'failed:start-1:'])
  const said = (start, marks) => state(none(start), fresh, T, marks).title
  check('sparkle: a start that failed or whose outcome is unknown says so, with the bridge\'s note',
    [said({ ...START, state: 'failed', note: 'herdr is not running here' }), said({ ...START, agent: 'codex', state: 'failed' }), said({ ...START, agent: 'vim', state: 'failed' }),
      said({ ...START, state: 'failed', resume: true, note: 'the last watcher changed, or is gone' }), said({ ...START, state: 'unknown', note: 'no watcher appeared' }), said({ ...START, state: 'unknown', resume: true, note: 7 })],
    ['Claude did not start: herdr is not running here', 'Codex did not start', 'The agent did not start', 'The last watcher was not resumed: the last watcher changed, or is gone',
      "A start's outcome is unknown: no watcher appeared", "A start's outcome is unknown"])
  check('sparkle: a start\'s agent is one of the two this code names, or none: an inherited name, a number and a list are none',
    ['constructor', 5, ['codex']].map(agent => said({ ...START, agent, state: 'failed' })), Array(3).fill('The agent did not start'))
  check('sparkle: the title takes two hundred characters of the bridge\'s note', said({ ...START, state: 'failed', note: 'x'.repeat(300) }), 'Claude did not start: ' + 'x'.repeat(200))
  check('sparkle: a failed or unknown start is dim and still, and a start that does not read as one is no start',
    [state(none({ ...START, state: 'unknown', tab: true }), fresh), state(none({ ...START, state: 'failed', tab: 1 }), fresh), state(none({ ...START, state: 'done' }), fresh), state(none({ ...START, id: '' }), fresh),
      state(none({ ...START, id: 5 }), fresh), state(none('x'), fresh)].map(s => [s.kind, s.busy, s.dim, s.tab, s.start]),
    [['unknown', false, true, true, 'start-1'], ['failed', false, true, false, 'start-1'], ['offer', false, true, false, null], ['offer', false, true, false, null], ['offer', false, true, false, null], ['offer', false, true, false, null]])
  const cancelling = { cancelling: { id: 'start-1', at: T - 1000 } }
  check('sparkle: a cancel this tab sent shows on the start it names, for half a minute',
    [said(START, cancelling), state(none(START), fresh, T + 29000, cancelling).title, state(none(START), fresh, T + 29001, cancelling).title, said({ ...START, id: 'start-2' }, cancelling)],
    ['Cancelling the start', 'Cancelling the start', starting.title, starting.title])
  // a start this tab sent that the bridge has not named (review 29, B2): never silently the offer again
  const unnamed = { started: { id: 'mine-1', at: T - 1000 } }
  const own = (start, at = T) => { const s = state(none(start), fresh, at, unnamed); return [s.kind, s.start, s.busy, s.title] }
  const UNCONFIRMED = ['unconfirmed', 'mine-1', false, 'The bridge did not confirm the start: open the menu to start again']
  check('sparkle: a start this tab sent shows as starting for half a minute, then as NOT CONFIRMED',
    [own(null), own(null, T + 29000), own(null, T + 29001)], [['starting', 'mine-1', true, starting.title], ['starting', 'mine-1', true, starting.title], UNCONFIRMED])
  check('sparkle: the bridge\'s own record of that start is what shows, once it names it',
    [own({ ...START, id: 'mine-1', state: 'failed', note: 'herdr is not running here' }, T + 29001), own({ ...START, id: 'mine-1' }, T + 29001)],
    [['failed', 'mine-1', false, 'Claude did not start: herdr is not running here'], ['starting', 'mine-1', true, starting.title]])
  check('sparkle: another start\'s record never acknowledges it: one under way is shown, one that is over does not stand in for it',
    [own(START), own(START, T + 29001), own({ ...START, state: 'failed' }), own({ ...START, state: 'failed' }, T + 29001), own({ ...START, state: 'unknown' }, T + 29001)],
    [['starting', 'start-1', true, starting.title], ['starting', 'start-1', true, starting.title], ['starting', 'mine-1', true, starting.title], UNCONFIRMED, UNCONFIRMED])
  check('sparkle: a watcher is shown whatever else is said, with its tab when the bridge can close it',
    [state(listed({ ...watching, tab: true, start: START, last: LAST }), fresh, T, unnamed), state(listed({ ...watching, tab: 'yes' }), fresh).tab], [{ ...shown, tab: true }, false])
  // the jump: what brings up a watching or starting agent's herdr tab, for the browser's extension
  const JUMP = { tab: 'w4:tB', host: 'm3ultra', herdr: 'm3ultra:default', session: 'sess-1' }
  check('sparkle: a watching agent\'s herdr tab, and that of a start under way, are kept with what is shown as the bridge gave them; nothing else has one',
    [state(listed({ ...watching, jump: JUMP }), fresh).jump, state(none({ ...START, tab: true, jump: JUMP }), fresh).jump,
      state(none({ ...START, state: 'unknown', tab: true, jump: JUMP }), fresh).jump, state(none({ ...START, state: 'failed', jump: JUMP }), fresh).jump, state(none(null, LAST), fresh).jump],
    [JUMP, JUMP, null, null, null])
  check('sparkle: a jump is its strings alone, and none without a tab',
    [{ tab: 'w1:t2' }, { ...JUMP, host: 5, session: '' }, { ...JUMP, extra: 'x', tab: 'w1:t2' }, { host: 'm3ultra' }, { ...JUMP, tab: 7 }, 'w1:t2', null].map(jump => state(listed({ ...watching, jump }), fresh).jump),
    [{ tab: 'w1:t2' }, { tab: 'w4:tB', herdr: 'm3ultra:default' }, { tab: 'w1:t2', host: 'm3ultra', herdr: 'm3ultra:default', session: 'sess-1' }, null, null, null, null])
  const closing = { closing: { took: TOOK, at: T - 1000 }, stopping: { took: TOOK, at: T - 1000 } }
  check('sparkle: a close this tab sent shows as closing, before a stop, for its watch and for half a minute',
    [state(listed(watching), fresh, T, closing).title, state(listed(watching), fresh, T, closing).busy, state(listed(watching), fresh, T + 29001, closing).title, state(listed({ ...watching, took: 'another' }), fresh, T, closing).title],
    ["Closing claude-fable-5-2-max's session", true, shown.title, shown.title])
  const entries = s => { ctx.__state = s; return vm.runInContext('vault_sparkle_entries(__state)', ctx) }
  const STARTS = [['claude', 'Start Claude Watcher'], ['codex', 'Start Codex Watcher']]
  const RESUME = ['resume', 'Resume Last Watcher (Codex)']
  const CANCEL = ['cancel', 'Cancel Start']
  check('sparkle: the menu\'s entries are what can be asked of what is shown',
    [entries(null), entries(shown), entries({ ...shown, tab: true }), entries(offer), entries(state(none(null, LAST), fresh)), entries(starting), entries(state(none(START, LAST), fresh)),
      entries(state(none(null, LAST), fresh, T + 29001, unnamed)), entries(state(none({ ...START, state: 'failed', tab: true }, LAST), fresh)),
      entries(state(none({ ...START, state: 'unknown' }), fresh)), entries(state(none({ ...START, state: 'unknown', tab: true }), fresh))],
    [[], [['stop', 'Stop Watching']], [['stop', 'Stop Watching'], ['close', 'Close Agent Session']], STARTS, [...STARTS, RESUME], [CANCEL], [CANCEL],
      [...STARTS, RESUME, CANCEL], [...STARTS, RESUME], STARTS, [...STARTS, CANCEL]])
  check('sparkle: a start, a resume, a cancel and a close name their id, their kind, what they act on, the heartbeat seen and the time',
    [vm.runInContext("vault_watch_command('start', 'ab12', { agent: 'codex' }, 5, 7)", ctx), vm.runInContext("vault_watch_command('close', 'ab12', { took: 'T' }, 5, 7)", ctx)],
    [{ id: 'ab12', kind: 'start', agent: 'codex', seen: 5, at: 7 }, { id: 'ab12', kind: 'close', took: 'T', seen: 5, at: 7 }])

  // ---- the watched mark (vault design mind_bridge_watcher D25): what the item watcher follows --
  // the bridge publishes rules, never items (`_bridge.watcher.follows`, vault
  // lib/mindpage_follows.py); the item reads them as what they must be, matches them against
  // the page's items by the app's own lookups, and marks every item they name: the app's reading
  // of an item is the watcher's too (vault lib/mindpage_reading.py, pinned by one corpus)
  const SINCE = '2026-11-17T09:00:00.000Z'
  const HEAD = { watch: 'todos', name: watching.name, since: SINCE }
  const NONE = { all: false, ids: [], labels: [], tags: [], more: [] }
  const follows = watcher => { ctx.__watcher = watcher; return vm.runInContext('vault_follows(__watcher)', ctx) }
  const read = told => follows({ follows: [told] })
  const BANK = 'J1Jp8z6uvj01EK8qNju5'
  check('watched: the published rules are read rule by rule: tags, ids, label globs with words for the rest, and a follow of all items, which is that and nothing else',
    follows({ ...watching, follows: [{ ...HEAD, tags: ['#todo'] }, { ...HEAD, watch: 'bank', ids: [BANK] }, { ...HEAD, watch: 'markets', labels: ['#markets*'], more: ['/kalshi|polymarket/'] }, { ...HEAD, watch: 'sweep', all: true, tags: ['#todo'] }, { more: ['3 more watches'] }] }),
    [{ ...HEAD, ...NONE, tags: ['#todo'] }, { ...HEAD, ...NONE, watch: 'bank', ids: [BANK] }, { ...HEAD, ...NONE, watch: 'markets', labels: ['#markets*'], more: ['/kalshi|polymarket/'] }, { ...HEAD, ...NONE, watch: 'sweep', all: true },
      { watch: '', name: '', since: '', ...NONE, more: ['3 more watches'] }])
  check('watched: anything else is dropped: no watcher, no list, an entry that is no rule, a member that is no string, an id of another shape, a rule left with nothing, an `all` that is not true',
    [follows(null), follows('x'), follows({ follows: 'x' }), follows({ follows: [null, 'x', 5, {}, { ...HEAD }, { ...HEAD, tags: 'x', ids: [5, null, ''], all: 1 }] }),
      read({ ...HEAD, watch: 5, name: ['x'], ids: [BANK, 'a b', 'x'.repeat(65), '#todo', 7], tags: ['#todo', 7, { x: 1 }] })],
    [[], [], [], [], [{ watch: '', name: '', since: SINCE, ...NONE, ids: [BANK], tags: ['#todo'] }]])
  check('watched: the bridge\'s bounds hold here too: nine entries, fifty ids, sixteen globs and tags, twelve words, each cut',
    [follows({ follows: Array(12).fill({ ...HEAD, tags: ['#todo'] }) }).length, read({ ...HEAD, ids: Array.from({ length: 60 }, (_, n) => 'id' + n) })[0].ids.length,
      read({ ...HEAD, labels: Array.from({ length: 20 }, (_, n) => '#l' + n), tags: Array.from({ length: 20 }, (_, n) => '#t' + n) }).map(rule => [rule.labels.length, rule.tags.length]),
      read({ ...HEAD, more: Array.from({ length: 20 }, (_, n) => 'word ' + n) })[0].more.length, read({ ...HEAD, more: ['/' + 'x'.repeat(200) + '/'] })[0].more, read({ ...HEAD, name: 'n'.repeat(100), tags: ['#t'] })[0].name.length],
    [9, 50, [[16, 16]], 12, ['/' + 'x'.repeat(95) + '…'], 64])
  check('watched: what this page cannot check as the watcher does is said, not matched: a relative tag, a tag or a glob outside printable ASCII, a glob with a bracket; a rule of such alone is words alone',
    [read({ ...HEAD, tags: ['#todo', '#/1', '#//x', '#café', '#_todo'], labels: ['#markets*', '#chat/[0-9]*', '#café*', '#a?'] }), read({ ...HEAD, tags: ['#/1'] })],
    [[{ ...HEAD, ...NONE, tags: ['#todo', '#_todo'], labels: ['#markets*', '#a?'], more: ['#/1', '#//x', '#café', 'label #chat/[0-9]*', 'label #café*'] }], [{ ...HEAD, ...NONE, more: ['#/1'] }]])
  check('watched: a tag and a glob are compared in lowercase, as the watcher holds them; an id is as given', read({ ...HEAD, tags: ['#ToDo'], labels: ['#Markets*'], ids: ['AbC'] }),
    [{ ...HEAD, ...NONE, ids: ['AbC'], labels: ['#markets*'], tags: ['#todo'] }])
  const names = (glob, label) => { ctx.__args = { glob, label }; return vm.runInContext('vault_glob_names(__args.glob, __args.label)', ctx) }
  check('watched: a glob names a label as the watcher\'s fnmatch does: the whole label, `*` any run (a slash too, and none), `?` one character, a star in the label taken as a character',
    [['#todo', '#todo'], ['#todo', '#todos'], ['#todo', '#tod'], ['#markets*', '#markets'], ['#markets*', '#markets/kalshi'], ['#markets*', '#market'], ['#markets/*', '#markets'], ['#markets/*', '#markets/kalshi'],
      ['#markets/*', '#markets/a/b'], ['#?', '#a'], ['#?', '#ab'], ['#?', '#'], ['#a?c', '#abc'], ['*', '#anything'], ['#*/1', '#chat/5/1'], ['#*/1', '#chat/5/12'], ['#a*b*c', '#aXbYbZc'], ['#a*b*c', '#aXbYbZ'],
      ['#*x', '#*yx'], ['#a**', '#a'], ['', ''], ['', '#a']].map(([glob, label]) => names(glob, label)),
    [true, false, false, true, true, false, false, true, true, true, false, false, true, true, true, false, true, false, true, true, true, false])
  const began = performance.now() // as a RegExp of thirty-one `.*` this glob would not finish against this label
  const stars = names('#' + '*a'.repeat(31) + 'b', '#' + 'a'.repeat(63))
  check('watched: a glob of many stars is a loop\'s work, not a pattern\'s backtracking', [stars, performance.now() - began < 1000], [false, true])

  // the page's items as the app holds them: the id an item's box carries, the saved id the
  // watcher knows (the same unless the item was created in this tab), the raw text, and the
  // app's OWN reading of that text, which the item code takes as given and never parses: the
  // label (the label index's key) and `tags_raw` (lowercase, the hiding underscore kept, a
  // relative tag resolved against the label, an agent reply's child tags added)
  const held = (id, text, label, tags_raw, saved = id) => ({ id, saved_id: saved, text, label, tags_raw, tags_hidden: [], dependencies: [] }) // the last two for the save-time mark's route walk, which hears the same changes
  const corpus = list => {
    const calls = { items: 0, item: 0 }
    const labels = new Map()
    for (const item of list) if (item.label) labels.set(item.label.toLowerCase(), [...(labels.get(item.label.toLowerCase()) ?? []), item.id])
    for (const item of list) item.name = item.label && labels.get(item.label.toLowerCase()).length == 1 ? item.label : 'id:' + item.id
    const seam = env._item
    return {
      calls,
      _items: () => { calls.items++; return [...list] }, // every item (the app: newest first)
      _labels: selector => [...labels].filter(([label, ids]) => selector(label, ids)).map(([label]) => label), // the app's label index
      _item: ref => { calls.item++; return list.find(item => item.saved_id === ref || item.id === ref) ?? seam(ref) }, // a saved id reaches the item held under a temporary one
    }
  }
  const FENCE = '`'.repeat(3)
  const page_items = [
    held('t1', '#todo buy milk', '#todo', ['#todo']),
    held('t2', '#Todo call the bank', '#Todo', ['#todo']), // the label is shared, and written in another case
    held('w1', '#work #todo fix the cache', '#work', ['#work', '#todo']),
    held('h1', '#notes a hidden carrier #_todo', '#notes', ['#notes', '#_todo']),
    held('n1', '#todo/next is nested under it', '#todo/next', ['#todo/next']),
    held('u1', 'unlabelled, see #todo', '', ['#todo']),
    held('m1', '#markets', '#markets', ['#markets']),
    held('m2', '#markets/kalshi #todo/x', '#markets/kalshi', ['#markets/kalshi', '#todo/x']),
    held('tmp-1', '#bank statement', '#bank', ['#bank'], BANK), // created in this tab: a temporary id until the reload
    held('c1', "#chat/5 #_agent/vault\n\\<<user>> q\n#/1", '#chat/5', ['#chat/5', '#_agent/vault', '#chat/5/1']), // a relative tag, resolved by the app
    held('c2', '#chat #//todo is a sibling of a root label', '#chat', ['#chat', '#todo']),
    held('u2', 'unlabelled: #/1 stays as written', '', ['#/1']),
    held('l1', `#work2 #todo x\n${FENCE}_log\n#todo\n${FENCE}`, '#work2', ['#work2', '#todo']), // a log block and a tag that is not the label
    held('l2', `#todo y\n${FENCE}js_output\n1\n${FENCE}`, '#todo', ['#todo']), // a log block under an item that begins with its label
    held('l3', `<div class="x">\n#todo z\n${FENCE}_LOG_removed\n${FENCE}`, '#todo', ['#todo']), // the label after a wrapper, and a log block
    held('l4', '<div class="x">\n#todo w', '#todo', ['#todo']), // the label after a wrapper, and no block
    held('e1', '#café con leche', '#café', ['#café']),
    held('e2', '#x😀 a label with a character outside the basic plane', '#x😀', ['#x😀']),
  ]
  const looked = (rules, list = page_items) => {
    const fake = corpus(list)
    const kept = { _items: env._items, _item: env._item }
    Object.assign(env, { _items: fake._items, _labels: fake._labels, _item: fake._item })
    ctx.__rules = follows({ follows: rules })
    try { return [vm.runInContext('vault_watched(__rules)', ctx), fake.calls.items, fake.calls.item] } finally { Object.assign(env, kept); delete env._labels }
  }
  const marked = (rule, list) => looked([{ ...HEAD, ...rule }], list)[0].ids
  // the menu's line for a rule, as a look over the items leaves it
  const lined = (rule, list) => { ctx.__args = { rule: read({ ...HEAD, ...rule })[0], seen: looked([{ ...HEAD, ...rule }], list)[0].rules[0] }; return vm.runInContext('vault_follow_line(__args.rule, __args.seen, false)', ctx) }
  const byOf = pairs => Object.fromEntries(pairs)
  check('watched: an id names its item by the saved id, which reaches the item this tab holds under a temporary one; a temporary id, another case and an id of no item name nothing; no item is enumerated',
    [looked([{ ...HEAD, ids: [BANK, 't1', 'T2', 'tmp-1', 'gone'] }]).slice(0, 2), marked({ ids: ['tmp-1'] })],
    [[{ ids: ['t1', 'tmp-1'], rules: [{ n: 2, name: null }], by: byOf([['tmp-1', [0]], ['t1', [0]]]) }, 0], []])
  check('watched: a rule of one id says its item\'s name when that is a label, not when the label is shared', [looked([{ ...HEAD, ids: [BANK] }])[0].rules, looked([{ ...HEAD, ids: ['t1'] }])[0].rules],
    [[{ n: 1, name: '#bank' }], [{ n: 1, name: null }]])
  // the label index is the app's: a glob is compared with its keys whatever their characters, one character
  // to `?` as the watcher's fnmatch counts one (a code point), and the ids under a key are marked as they are
  check('watched: a label glob names every item under each label it matches, shared labels too, whatever the label\'s case or characters; `?` is one character, outside the basic plane too; never an unlabelled item; no item is read or enumerated',
    [looked([{ ...HEAD, labels: ['#todo'] }]), marked({ labels: ['#markets*'] }), marked({ labels: ['#markets/*'] }), marked({ labels: ['#todo*'] }), marked({ labels: ['#c*'] }), marked({ labels: ['*'] }).includes('u1'),
      ['#caf?', '#caf??', '#x?', '#x??'].map(glob => marked({ labels: [glob] })), ['#c*', '#caf?', '#cafz', '#markets*', '#chat', '#chat*'].map(glob => lined({ labels: [glob] }))],
    [[{ ids: ['l2', 'l3', 'l4', 't1', 't2'], rules: [{ n: 5, name: null }], by: byOf([['t1', [0]], ['t2', [0]], ['l2', [0]], ['l3', [0]], ['l4', [0]]]) }, 0, 0], ['m1', 'm2'], ['m2'], ['l2', 'l3', 'l4', 'n1', 't1', 't2'], ['c1', 'c2', 'e1'], false,
      [['e1'], [], ['e2'], []], ['watching #c* (3 items)', 'watching #caf? (1 item)', 'watching #cafz (0 items)', 'watching #markets* (2 items)', 'watching #chat (1 item)', 'watching #chat* (2 items)']])
  check('watched: a tag is one of the item\'s raw tags as the app holds them, exactly: its label, a tag in its text, a relative tag the app resolved; not the hidden form, not a tag nested under it, not a relative tag as written; ONE pass over the items, whatever the rules',
    [looked([{ ...HEAD, tags: ['#todo'] }]).slice(0, 2), marked({ tags: ['#_todo'] }), marked({ tags: ['#todo/x'] }), marked({ tags: ['#chat/5/1'] }), marked({ tags: ['#_agent/vault'] }), marked({ tags: ['#/1'] }),
      looked([{ ...HEAD, tags: ['#todo', '#work'] }, { ...HEAD, tags: ['#notes'] }])[1]],
    [[{ ids: ['c2', 'l1', 'l2', 'l3', 'l4', 't1', 't2', 'u1', 'w1'], rules: [{ n: 9, name: null }], by: byOf(['t1', 't2', 'w1', 'u1', 'c2', 'l1', 'l2', 'l3', 'l4'].map(id => [id, [0]])) }, 1], ['h1'], ['m2'], ['c1'], ['c1'], [], 1])
  // (the watcher reads these as the app does, vault lib/mindpage_reading.py: nothing here doubts the app's reading)
  const odd = [held('r1', '<span>\r#todo <b>v</b>', '#todo', ['#todo']), held('r2', '<p> #todo <i>y</i>', '#todo', ['#todo']), held('r3', '<p>\n#todo', '#todo', ['#todo'])]
  check('watched: the app\'s reading is taken as it is: a label after html, with a carriage return or a line separator too, and an item with a log block are marked by their label and by their tags',
    [looked([{ ...HEAD, labels: ['#todo'] }], odd)[0], marked({ tags: ['#todo'] }, odd), marked({ labels: ['#work2'] }), marked({ tags: ['#work2'] }), ['l1', 'l2', 'l3', 'l4'].map(id => marked({ tags: ['#todo'] }).includes(id))],
    [{ ids: ['r1', 'r2', 'r3'], rules: [{ n: 3, name: null }], by: byOf([['r1', [0]], ['r2', [0]], ['r3', [0]]]) }, ['r1', 'r2', 'r3'], ['l1'], ['l1'], [true, true, true, true]])
  check('watched: the marks are the union over the rules, each item once, in a fixed order; a rule of words alone names nothing',
    looked([{ ...HEAD, tags: ['#todo'], ids: ['l1'], labels: ['#work2'] }, { ...HEAD, labels: ['#markets*'], tags: ['#todo'] }, { ...HEAD, more: ['/x/'] }])[0],
    {
      ids: ['c2', 'l1', 'l2', 'l3', 'l4', 'm1', 'm2', 't1', 't2', 'u1', 'w1'],
      rules: [{ n: 9, name: '#work2' }, { n: 11, name: null }, { n: 0, name: null }],
      by: byOf([['l1', [0, 1]], ['t1', [0, 1]], ['t2', [0, 1]], ['w1', [0, 1]], ['u1', [0, 1]], ['c2', [0, 1]], ['l2', [0, 1]], ['l3', [0, 1]], ['l4', [0, 1]], ['m1', [1]], ['m2', [1]]]),
    })
  check('watched: an item id that is not letters, digits, `_` and `-` alone never enters the stylesheet: its item is counted and not marked', looked([{ ...HEAD, tags: ['#x'] }], [held('a"] *, [x="', '#x', '#x', ['#x']), held('ok_1-2', '#x', '#x', ['#x'])])[0],
    { ids: ['ok_1-2'], rules: [{ n: 2, name: null }], by: byOf([['ok_1-2', [0]]]) })
  const line = (rule, seen, all = false) => { ctx.__args = { rule: read({ ...HEAD, ...rule })[0], seen, all }; return vm.runInContext('vault_follow_line(__args.rule, __args.seen, __args.all)', ctx) }
  const seen = (n, name = null) => ({ n, name })
  const BRACKET = 'label #chat/[0-9]*' // words, as the bridge says a glob of the watcher's older code that no page checks
  check('watched: a rule\'s line says what it selects and how many items that is, the whole watch; a rule with words, which only the watcher\'s older code announces, says them and no count',
    [line({ tags: ['#todo'] }, seen(112)), line({ labels: ['#markets*'], ids: ['a', 'b'] }, seen(16)), line({ labels: ['#chat*'] }, seen(1204)), line({ tags: ['#todo'] }, seen(1)), line({ tags: ['#todo'] }, seen(0)),
      line({ tags: ['#todo'], more: [BRACKET] }, seen(112)), line({ more: [BRACKET] }, null), line({ more: [BRACKET] }, seen(0)), line({ ids: ['a'], more: ['2 more by id'] }, seen(1, '#bank'))],
    ['watching #todo (112 items)', 'watching #markets*, 2 by id (16 items)', 'watching #chat* (1,204 items)', 'watching #todo (1 item)', 'watching #todo (0 items)',
      'watching #todo, label #chat/[0-9]*', 'watching label #chat/[0-9]*', 'watching label #chat/[0-9]*', 'watching #bank, 2 more by id'])
  check('watched: a watch of all items is its own line; a rule of ids that all resolve is said short, one of them by its item\'s name; before a look there is no count',
    [line({ all: true, tags: ['#todo'] }, null), line({ ids: ['a'] }, seen(1, '#bank')), line({ ids: ['a'] }, seen(1)), line({ ids: ['a', 'b', 'c'] }, seen(3)), line({ ids: ['a', 'b', 'c'] }, seen(2)), line({ ids: ['a'] }, seen(0)),
      line({ ids: ['a'], tags: ['#todo'] }, seen(5, '#bank')), line({ tags: ['#todo'] }, null), line({ ids: ['a'] }, null)],
    ['watching all items', 'watching #bank', 'watching 1 item', 'watching 3 items', 'watching 3 by id (2 items)', 'watching 1 by id (0 items)', 'watching #todo, #bank (5 items)', 'watching #todo', 'watching 1 by id'])
  // every item is marked then, and no look is made: nothing is counted, and nothing is unmarked
  check('watched: beside a watch of all items every other rule\'s line is what it selects and no more: no count, and no `not marked` even for words alone',
    [line({ all: true }, null, true), line({ tags: ['#todo'] }, null, true), line({ ids: ['a'] }, null, true), line({ labels: ['#chat*'], more: ['2 more by label'] }, null, true), line({ more: [BRACKET] }, null, true)],
    ['watching all items', 'watching #todo', 'watching 1 by id', 'watching #chat*, 2 more by label', 'watching label #chat/[0-9]*'])
  const titled = (told, found = null) => { Object.assign(ctx, { __rule: follows({ follows: [told] })[0], __seen: found }); return vm.runInContext('vault_follow_title(__rule, __seen)', ctx) }
  const FOLLOWS = what => `${watching.name} follows ${what} since ${new Date(SINCE).toLocaleString()}`
  check('watched: a line\'s tooltip names the agent, what it follows in the line\'s own words (never the watch\'s name, an agent\'s label) and since when; the closing entry, which counts watches, has none',
    [titled({ ...HEAD, tags: ['#todo'] }), titled({ ...HEAD, name: '', since: 'x', tags: ['#todo'] }), titled({ ...HEAD, ids: ['a'] }, seen(1, '#bank')), titled({ ...HEAD, ids: ['a'] }), titled({ ...HEAD, all: true }), titled({ more: ['3 more watches'] })],
    [FOLLOWS('#todo'), 'An agent follows #todo', FOLLOWS('#bank'), FOLLOWS('1 by id'), FOLLOWS('all items'), ''])
  // where the browser reports that its primary pointer does not hover (the owner's phone), the
  // rows below the menu's entries say the tooltips' words themselves
  const menu_rows = (words, lines, bare) => { ctx.__args = { words, lines, bare }; return vm.runInContext('vault_menu_rows(__args.words, __args.lines, __args.bare)', ctx) }
  const TOLD = [{ text: 'watching #todo (9 items)', title: FOLLOWS('#todo') }, { text: '1 more watch', title: '' }, { text: 'marking took 84 ms', title: '' }]
  check('menu rows: with hover the rows below the entries are the lines with their tooltips; without it the sparkle\'s own words come first and a line\'s tooltip is a row of its own under the line, a line that has none (the closing entry\'s, a slow look\'s) staying alone; with nothing watched the words alone',
    [menu_rows('X is watching', TOLD, false), menu_rows('X is watching', TOLD, true), menu_rows('Start a watcher', [], true), menu_rows('Start a watcher', [], false)],
    [TOLD, [{ text: 'X is watching', tip: 'sparkle' }, { text: TOLD[0].text }, { text: TOLD[0].title, tip: 'line' }, { text: TOLD[1].text }, { text: TOLD[2].text }], [{ text: 'Start a watcher', tip: 'sparkle' }], []])
  check('menu rows: without a page nothing is asked of a pointer, and the rows are the hovering ones', vm.runInContext('vault_no_hover()', ctx), false)
  // status rows of the sparkle menu (vault_status_rows, vault_status_items): pure cases over raw
  // item records, with a plain html-to-text reader (template-backed vault_status_text is checked
  // over the fake page below)
  const plain_status = html => String(html ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
  const status_rows = (list, max, cut, own, now) => {
    ctx.__args = { list, max, text: plain_status, cut, own, now }
    return vm.runInContext('vault_status_rows(__args.list, __args.max, __args.text, __args.cut, __args.own, __args.now)', ctx)
  }
  const rec = (id, name, more = {}) => ({ id, name, text: '', running: false, status: '', acting: '', target: false, ...more })
  check('status rows: nothing runs or acts (empty, null, undefined, idle records, and an idle target)',
    [status_rows([]), status_rows(null), status_rows(undefined),
      status_rows([rec('a', '#a'), rec('t', '#idle', { target: true })])],
    [[], [], [], []])
  check('status rows: a run with a status, a run without one, a mark alone, and a run that is also marked (as on the ring: the run\'s status, and `running` where the run says nothing, mark or not)',
    status_rows([
      rec('r1', '#a', { running: true, status: '<b>step 1</b>' }),
      rec('r2', '#b', { running: true, status: '' }),
      rec('r3', '#c', { running: false, status: 'stale status', acting: 'agent: editing' }),
      rec('r4', '#d', { running: true, status: 'reading x', acting: 'agent: editing' }),
      rec('r5', '#e', { running: true, status: '', acting: 'agent: editing' }),
    ]),
    [
      { id: 'r1', target: false, text: '#a: step 1' },
      { id: 'r2', target: false, text: '#b: running' },
      { id: 'r3', target: false, text: '#c: agent: editing' },
      { id: 'r4', target: false, text: '#d: reading x' },
      { id: 'r5', target: false, text: '#e: running' },
    ])
  const own32 = 'a'.repeat(32)
  const own33 = '123456789012345678901234567890123'
  check('status rows: an unnamed record uses its first non-empty line cut at own (32) with ellipsis, or "an unnamed item" when it has no text',
    status_rows([
      rec('u1', 'id:u1', { running: true, status: 'ok', text: own33 + '\nsecond line' }),
      rec('u2', 'id:u2', { running: true, status: 'ok', text: own32 + '\nsecond line' }),
      rec('u3', 'id:u3', { running: true, status: 'ok', text: '   \n\t  second   line\nthird' }),
      rec('u4', 'id:u4', { running: true, status: 'ok', text: '' }),
      rec('u5', 'id:u5', { running: true, status: 'ok', text: ' \n\t  ' }),
      rec('u6', null, { running: true, status: 'ok', text: null }),
    ]),
    [
      { id: 'u1', target: false, text: own33.slice(0, 31) + '…: ok' },
      { id: 'u2', target: false, text: own32 + ': ok' },
      { id: 'u3', target: false, text: 'second line: ok' },
      { id: 'u4', target: false, text: 'an unnamed item: ok' },
      { id: 'u5', target: false, text: 'an unnamed item: ok' },
      { id: 'u6', target: false, text: 'an unnamed item: ok' },
    ])
  check('status rows: target comes first, the others keep the given order, and a target that neither runs nor is marked has no row',
    [
      status_rows([rec('a', '#a', { acting: 'x: a' }), rec('b', '#b', { acting: 'x: b', target: true }), rec('c', '#c', { acting: 'x: c' })]),
      status_rows([rec('a', '#a', { acting: 'x: a', target: true }), rec('b', '#b', { acting: 'x: b' })]),
      status_rows([rec('t', '#idle', { target: true }), rec('a', '#a', { acting: 'x: a' })]),
    ],
    [
      [{ id: 'b', target: true, text: '#b: x: b' }, { id: 'a', target: false, text: '#a: x: a' }, { id: 'c', target: false, text: '#c: x: c' }],
      [{ id: 'a', target: true, text: '#a: x: a' }, { id: 'b', target: false, text: '#b: x: b' }],
      [{ id: 'a', target: false, text: '#a: x: a' }],
    ])
  const eight = Array.from({ length: 8 }, (_, n) => rec('i' + n, '#i' + n, { acting: 'x: w' + n, target: n == 7 }))
  check('status rows: max rows (default 6) plus a counting row for the rest, target promoted before slicing, and no counting row at exactly max',
    [
      status_rows(eight.slice(0, 6)).length,
      status_rows(eight.slice(0, 6)).every(r => r.id !== null),
      status_rows(eight),
      status_rows(eight.slice(0, 5), 2),
    ],
    [
      6,
      true,
      [
        { id: 'i7', target: true, text: '#i7: x: w7' },
        { id: 'i0', target: false, text: '#i0: x: w0' },
        { id: 'i1', target: false, text: '#i1: x: w1' },
        { id: 'i2', target: false, text: '#i2: x: w2' },
        { id: 'i3', target: false, text: '#i3: x: w3' },
        { id: 'i4', target: false, text: '#i4: x: w4' },
        { id: null, target: false, text: 'and 2 more' },
      ],
      [
        { id: 'i0', target: false, text: '#i0: x: w0' },
        { id: 'i1', target: false, text: '#i1: x: w1' },
        { id: null, target: false, text: 'and 3 more' },
      ],
    ])
  check('status rows: max = Infinity returns every busy item (target first) with no counting row',
    [status_rows([], Infinity), status_rows(eight, Infinity)],
    [
      [],
      [
        { id: 'i7', target: true, text: '#i7: x: w7' },
        { id: 'i0', target: false, text: '#i0: x: w0' },
        { id: 'i1', target: false, text: '#i1: x: w1' },
        { id: 'i2', target: false, text: '#i2: x: w2' },
        { id: 'i3', target: false, text: '#i3: x: w3' },
        { id: 'i4', target: false, text: '#i4: x: w4' },
        { id: 'i5', target: false, text: '#i5: x: w5' },
        { id: 'i6', target: false, text: '#i6: x: w6' },
      ],
    ])
  const cut80 = 's'.repeat(80)
  const cut81 = 's'.repeat(81)
  check('status rows: a long status is cut at cut (default 80) with an ellipsis; exact length is kept',
    [
      status_rows([rec('a', '#a', { running: true, status: cut80 }), rec('b', '#b', { running: true, status: cut81 })]),
      status_rows([rec('c', '#c', { running: true, status: 'abcdefghijk' })], 6, 10),
    ],
    [
      [{ id: 'a', target: false, text: '#a: ' + cut80 }, { id: 'b', target: false, text: '#b: ' + cut81.slice(0, 79) + '…' }],
      [{ id: 'c', target: false, text: '#c: abcdefghi…' }],
    ])
  const sparse = [null, , rec('s1', '#s1', { running: true, status: 'ok' }), undefined] // eslint-disable-line no-sparse-arrays
  check('status rows: a hole or null or undefined among the records is skipped',
    [1 in sparse, status_rows(sparse)],
    [false, [{ id: 's1', target: false, text: '#s1: ok' }]])
  const raw_arr = [rec('x', '#x')]
  const items_without = vm.runInContext('vault_status_items()', ctx)
  env.window.__items = 'not-an-array'
  const items_non_array = vm.runInContext('vault_status_items()', ctx)
  env.window.__items = raw_arr
  const items_live = vm.runInContext('vault_status_items()', ctx) === raw_arr
  delete env.window.__items
  check('status rows: vault_status_items returns window.__items when it is an array, else empty',
    [items_without, items_non_array, items_live], [[], [], true])
  // badge count (vault_status_count) and sparkle tooltip lines (vault_sparkle_title with statuses)
  const status_count = (list, now) => {
    ctx.__args = { list, now }
    return vm.runInContext('vault_status_count(__args.list, __args.now)', ctx)
  }
  check('status count: running, marked, both at once counted once, nested count once, none, sparse, and uncapped past six',
    [
      status_count([]),
      status_count(null),
      status_count(undefined),
      status_count([rec('a', '#a'), rec('t', '#idle', { target: true })]),
      status_count([
        rec('r1', '#a', { running: 1 }),
        rec('r2', '#b', { running: 3 }),
        rec('r3', '#c', { acting: 'claude: editing' }),
        rec('r4', '#d', { running: 2, acting: 'claude: answering' }),
        rec('r5', '#e', { running: 0, acting: '' }),
      ]),
      status_count(sparse),
      status_count(eight),
    ],
    [0, 0, 0, 0, 4, 1, 8])
  // reported outside work in Sparkle: count and menu agree, overlap once with live priority,
  // report-only labelled "work reported", cold stores resolved only once for todo candidates
  {
    const SD = Number.MAX_SAFE_INTEGER
    const rwState = (more = {}) => ({ held: 'agent', reason: 'delegated', wake: T + 3_600_000, work_until: T + 1_800_000, ...more })
    const todoRec = (id, name, state, more = {}, todoer = undefined) => rec(id, name, {
      tags: ['#todo'],
      tagsVisible: ['#todo'],
      global_store: { ...(state ? { _agent: { state } } : {}), ...(todoer ? { _todoer: todoer } : {}) },
      ...more,
    })
    const rwOnly = todoRec('rw1', '#rw/one', rwState({ wake: T + 1_800_000 }))
    const rwOverlapRun = todoRec('rw4', '#rw/run', rwState(), { running: true, status: 'step 2' })
    const rwOverlapRunBlank = todoRec('rw5', '#rw/runblank', rwState(), { running: true, status: '' })
    const rwOverlapAct = todoRec('rw6', '#rw/act', rwState(), { acting: 'claude: editing' })
    const rwExcluded = [
      todoRec('ex1', '#ex/exact', rwState({ work_until: T })),
      todoRec('ex2', '#ex/past', rwState({ work_until: T - 1 })),
      todoRec('ex3', '#ex/over', rwState({ work_until: T + 7_200_000 })),
      todoRec('ex4', '#ex/nan', rwState({ work_until: NaN })),
      todoRec('ex5', '#ex/inf', rwState({ work_until: Infinity })),
      todoRec('ex6', '#ex/owner', rwState({ held: 'owner', parent: 'p1' })),
      todoRec('ex7', '#ex/proj_q', rwState({ project: true, reason: 'question' })),
      todoRec('ex8', '#ex/proj_b', rwState({ project: true, reason: 'blocked' })),
      todoRec('ex9', '#ex/proj_g', rwState({ project: true, reason: 'budget' })),
      todoRec('ex10', '#ex/sd_wake', rwState({ wake: SD, work_until: T + 600_000 })),
      todoRec('ex11', '#ex/sd_until', rwState({ wake: 1e20, work_until: SD })),
      todoRec('ex12', '#ex/sd_todoer', rwState(), {}, { snoozed: SD }),
      todoRec('ex13', '#ex/menu', rwState(), { tags: ['#todo', '#menu'] }),
      rec('ex14', '#ex/nontodo', { tags: ['#note'], tagsVisible: ['#note'], global_store: { _agent: { state: rwState() } } }),
    ]
    const mixed = [rwOnly, rwOverlapRun, rwOverlapRunBlank, rwOverlapAct, ...rwExcluded]
    let textReads = 0
    const wrappedCalls = []
    const origItemFn = ctx._item
    const coldTodo = rec('cold1', '#rw/cold', { tags: ['#todo'], tagsVisible: ['#todo'] })
    const coldNonTodo = rec('cold2', '#note/cold', { tags: ['#note'], tagsVisible: ['#note'] })
    Object.defineProperty(coldNonTodo, 'text', { get() { textReads++; return '#todo fake text' } })
    const cachedTodo = todoRec('cached1', '#rw/cached', rwState())
    ctx._item = ref => {
      wrappedCalls.push(ref)
      if (ref == 'cold1') {
        coldTodo.global_store = { _agent: { state: rwState() } }
        return { _global_store: coldTodo.global_store }
      }
      return null
    }
    let coldPass1Count, coldPass2Rows, coldWrapped1, coldWrapped2
    try {
      coldPass1Count = status_count([coldNonTodo, cachedTodo, coldTodo], T)
      coldWrapped1 = [...wrappedCalls]
      wrappedCalls.length = 0
      coldPass2Rows = status_rows([coldNonTodo, cachedTodo, coldTodo], Infinity, undefined, undefined, T)
      coldWrapped2 = [...wrappedCalls]
    } finally {
      ctx._item = origItemFn
    }

    check(
      'sparkle reported work: count and menu agree, overlap once with live priority, report-only labelled "work reported", exclusions dropped, and cold stores resolved once for todo candidates',
      [
        status_count(mixed, T),
        status_rows(mixed, Infinity, undefined, undefined, T),
        status_count(mixed, T + 1_800_000),
        status_rows(mixed, Infinity, undefined, undefined, T + 1_800_000).map(r => r.text),
        [coldPass1Count, coldPass2Rows.map(r => r.text), coldWrapped1, coldWrapped2, textReads],
      ],
      [
        4,
        [
          { id: 'rw1', target: false, text: '#rw/one: work reported' },
          { id: 'rw4', target: false, text: '#rw/run: step 2' },
          { id: 'rw5', target: false, text: '#rw/runblank: running' },
          { id: 'rw6', target: false, text: '#rw/act: claude: editing' },
        ],
        3,
        ['#rw/run: step 2', '#rw/runblank: running', '#rw/act: claude: editing'],
        [2, ['#rw/cached: work reported', '#rw/cold: work reported'], ['cold1'], [], 0],
      ]
    )
  }
  const sparkle_title = (shown_words, lines, statuses) => {
    ctx.__args = { shown: shown_words, lines, statuses }
    return vm.runInContext(
      statuses === undefined
        ? 'vault_sparkle_title(__args.shown, __args.lines)'
        : 'vault_sparkle_title(__args.shown, __args.lines, __args.statuses)',
      ctx,
    )
  }
  const WATCHED_LINES = [{ text: 'watching #todo (3 items)', title: '' }, { text: 'watching all items', title: '' }, { text: 'marking took 60 ms', title: '' }]
  check('sparkle title: without rows (none given, or none there) it is the one or two lines it was',
    [
      sparkle_title('X is watching', []),
      sparkle_title('X is watching', [], []),
      sparkle_title('X is watching', WATCHED_LINES),
      sparkle_title('X is watching', WATCHED_LINES, []),
    ],
    [
      'X is watching',
      'X is watching',
      'X is watching\nwatching #todo (3 items) · all items',
      'X is watching\nwatching #todo (3 items) · all items',
    ])
  const CLOSING = { text: '1 more watch', title: '', closing: true } // the bridge's closing entry, as the controller makes its line
  check('sparkle title: the bridge\'s closing entry ends the second line as it is, and is the second line when no rule is beside it',
    [sparkle_title('X is watching', [WATCHED_LINES[0], CLOSING, WATCHED_LINES[2]]), sparkle_title('X is watching', [CLOSING])],
    ['X is watching\nwatching #todo (3 items) · 1 more watch', 'X is watching\n1 more watch'])
  const two_rows = status_rows([
    rec('a', '#a', { running: true, status: 'step 1' }),
    rec('b', '#b', { acting: 'claude: editing', target: true }),
  ])
  check('sparkle title: status rows appear below existing lines, target first, with or without watched lines',
    [
      sparkle_title('X is watching', [], two_rows),
      sparkle_title('X is watching', WATCHED_LINES, two_rows),
    ],
    [
      'X is watching\n#b: claude: editing\n#a: step 1',
      'X is watching\nwatching #todo (3 items) · all items\n#b: claude: editing\n#a: step 1',
    ])
  check('sparkle title: more than six busy items lists target first, five more, and "and N more"',
    sparkle_title('X is watching', [], status_rows(eight)),
    [
      'X is watching',
      '#i7: x: w7',
      '#i0: x: w0',
      '#i1: x: w1',
      '#i2: x: w2',
      '#i3: x: w3',
      '#i4: x: w4',
      'and 2 more',
    ].join('\n'))
  const HOSTILE_NAME = '"><img src=x onerror="alert(1)"></button>'
  const HOSTILE_STATUS = '"\'<b>x</b><svg onload="alert(2)"></button>'
  const hostile_rows = status_rows([
    rec('h1', HOSTILE_NAME, { running: true, status: HOSTILE_STATUS }),
    rec('h2', 'id:h2', { text: HOSTILE_NAME, acting: 'claude: "quoted" </button>' }),
  ], 6, 80, 80)
  check('sparkle title: hostile item name and hostile status stay plain text lines',
    sparkle_title('X is watching', [], hostile_rows),
    `X is watching\n${HOSTILE_NAME}: "'x\n${HOSTILE_NAME}: claude: "quoted"`)
  // (review 58, B3) the bridge publishes a rule only for a follow that selects by its own reading, and counts
  // any other in its closing entry: a follow started by the watcher's code before the reading had a version
  const others = [{ ...HEAD, tags: ['#todo'] }, { more: ['1 more watch'] }]
  ctx.__args = { rules: follows({ follows: others }), seen: looked(others)[0].rules }
  check('watched: a follow the bridge publishes no rule for is one more watch: its line says so, nothing is marked or counted for it, and the rule beside it keeps its whole count',
    [looked(others)[0], vm.runInContext('__args.rules.map((rule, at) => vault_follow_line(rule, __args.seen[at], false))', ctx), titled(others[1])],
    [{ ids: ['c2', 'l1', 'l2', 'l3', 'l4', 't1', 't2', 'u1', 'w1'], rules: [{ n: 9, name: null }, { n: 0, name: null }], by: byOf(['t1', 't2', 'w1', 'u1', 'c2', 'l1', 'l2', 'l3', 'l4'].map(id => [id, [0]])) }, ['watching #todo (9 items)', '1 more watch'], ''])
  ctx.__args.nameless = follows({ follows: [{ tags: ['#todo'] }] })[0]
  check('watched: only words alone that are no watch\'s own are the closing entry, whose line is those words (the owner, 2026-11-30, of `watching 1 more watch`); a rule without a watch\'s name keeps the lines\' first word',
    [vm.runInContext('__args.rules.map(rule => vault_follow_closing(rule))', ctx), vm.runInContext('[vault_follow_closing(__args.nameless), vault_follow_line(__args.nameless, null, false)]', ctx)],
    [[false, true], [false, 'watching #todo']])
  // the owner's approved look, exactly (the preview of 2026-11-16): a 15px sparkle by the number,
  // lowered by two whole pixels, and a 23px one left of the edit menu's buttons, in the sparkle's
  // blue (#6af; yellow in that preview), from rules that name the items' boxes by id
  const sparkle_svg = px => encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 16 16" aria-hidden="true"><path fill="#6af" d="M8 0.5l1.9 5.6 5.6 1.9-5.6 1.9L8 15.5l-1.9-5.6L0.5 8l5.6-1.9z"/></svg>`)
  const BOXES = ids => `:is(${ids.map(id => `.container[data-item-id="${id}"]`).join(', ')})`
  const EVERY = '.container[data-item-id]' // every item's box: it names no item
  // (by the number the sparkle takes no room of the number's box, which is as wide as its digits:
  // it is drawn in the 18px left of them. That room is said once, to the app, as the box's
  // `--item-mark-room`: the app keeps the text and a run button out of it and adds its running
  // mark's. The two rules after it keep the room on an app from before 2026-11-18 and read the
  // same property, so the sheet says 18px in no other rule of the room)
  const SHEET = boxes => `${boxes} .item-menu > .button.index::before { content: url("data:image/svg+xml,${sparkle_svg(15)}"); flex: none; margin: 0 3px 0 -18px; position: relative; top: 2px }\n` +
    `${boxes} { --item-mark-room: 18px }\n` +
    `${boxes} .item > [id^="menu-"]:first-child { margin-left: var(--item-mark-room) }\n` +
    `${boxes} .item-menu > .button.run { position: relative; right: var(--item-mark-room) }\n` +
    `${boxes} .edit-menu::before { content: ''; flex: none; align-self: center; width: 23px; height: 23px; margin-right: 6px; background: url("data:image/svg+xml,${sparkle_svg(23)}") center / contain no-repeat }`
  const LOOK = ids => SHEET(BOXES(ids))
  check('watched: the mark is the approved look: one sheet of five rules over the items\' boxes, a 15px sparkle by the number, its room there said to the app (and kept by two rules of its own on an older app) and a 23px one in the edit menu; no item, no rule',
    [vm.runInContext("vault_watched_css(['t1', 'tmp-1'])", ctx), vm.runInContext('vault_watched_css([])', ctx)], [LOOK(['t1', 'tmp-1']), ''])
  check('watched: under a watch of all items the sheet is ONE form, the same five rules on every item\'s box: it names no item, whatever ids come with it',
    [vm.runInContext('vault_watched_css([], true)', ctx), vm.runInContext("vault_watched_css(['t1', 'tmp-1'], true)", ctx)], [SHEET(EVERY), SHEET(EVERY)])

  // the controller, over a fake page: nodes with listeners, the app's task seam (a same-named
  // dispatch calls the earlier task's _on_cancel at once), and one item code evaluation per
  // deephash (the app evaluates the item's code afresh at every hook)
  const log = []
  const html_text = html =>
    String(html ?? '')
      .replace(/<!--[\s\S]*?-->|<\/?[a-z!][^>]*>/gi, '')
      .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, code) =>
        code[0] == '#'
          ? String.fromCodePoint(code[1].toLowerCase() == 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10))
          : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }[code.toLowerCase()] ?? m))
  class FakeNode {
    constructor(tag) { this.tag = tag; this.children = []; this.parent = null; this.listeners = {}; this.dataset = {}; this.attrs = {}; this.hidden = false; this.title = ''; this.textContent = ''; this.classes = new Set() }
    appendChild(child) { child.parent = this; this.children.push(child); log.push(`+${child.dataset.vaultSparkle ?? child.tag}`); return child }
    insertBefore(child, before = null) {
      if (child.parent) child.remove()
      if (before === null || before === undefined) return this.appendChild(child)
      const at = this.children.indexOf(before)
      if (at < 0) throw new Error('insertBefore: reference node is not a child')
      child.parent = this
      this.children.splice(at, 0, child)
      log.push(`+${child.dataset.vaultSparkle ?? child.tag}`)
      return child
    }
    remove() { if (!this.parent) return; this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; log.push(`-${this.dataset.vaultSparkle ?? this.tag}`) }
    contains(node) { for (let n = node; n; n = n.parent) if (n === this) return true; return false }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn) }
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter(f => f !== fn) }
    setAttribute(name, value) { this.attrs[name] = value }
    removeAttribute(name) { delete this.attrs[name] }
    get classList() { return { toggle: (name, on) => (on ? this.classes.add(name) : this.classes.delete(name)), contains: name => this.classes.has(name) } }
    focus() { page.activeElement = this }
    blur() { if (page.activeElement === this) page.activeElement = null }
    fire(type, more = {}) {
      const event = { type, target: this, prevented: 0, stopped: 0, preventDefault() { this.prevented++ }, stopPropagation() { this.stopped++ }, ...more }
      for (const fn of [...(this.listeners[type] ?? [])]) fn(event)
      return event
    }
  }
  const page = new FakeNode('document')
  Object.assign(page, {
    head: new FakeNode('head'), body: new FakeNode('body'), activeElement: null,
    createElement: tag => {
      const node = new FakeNode(tag)
      if (tag == 'template') {
        node.innerHTML = ''
        node.content = { get textContent() { return html_text(node.innerHTML) } }
      }
      return node
    },
    all() { const out = []; const walk = n => { out.push(n); n.children.forEach(walk) }; walk(this.head); walk(this.body); return out },
    querySelectorAll(selector) { if (selector != '[data-vault-sparkle]') throw new Error(selector); return this.all().filter(n => 'vaultSparkle' in n.dataset) },
  })
  const parts = kind => page.all().filter(n => n.dataset.vaultSparkle == kind)
  const viewport = new FakeNode('viewport')
  Object.assign(viewport, { height: 800, scale: 1 })
  const sent = []
  const alerts = []
  const writes = { fail: 0 }
  const win_listeners = {} // the window's own listeners: the sparkle listens for the app's event there
  const win = Object.assign(env.window, {
    addEventListener: (type, fn) => { (win_listeners[type] ??= []).push(fn) },
    removeEventListener: (type, fn) => { win_listeners[type] = (win_listeners[type] ?? []).filter(f => f !== fn) },
    innerHeight: 800, visualViewport: viewport, modal: false, _modal_visible: () => win.modal,
    _enqueue_hidden_document: async (name, item, id = null) => {
      sent.push({ name, item, id })
      return { id: id ?? 'doc-' + sent.length, written: writes.fail-- > 0 ? Promise.reject(new Error('offline')) : Promise.resolve() }
    },
  })
  const tasks = {}
  const store = { _bridge: { host: 'test-host', watcher: { ...watching } } }
  const status = new FakeItem('#status')
  status._global_store = { _status: { hosts: fresh } }
  items['status-id'] = status
  status.id = 'status-id'
  // the page's #vault: the label names this item, and a renamed copy would not be it
  items['vault-id'] = new FakeItem('#vault')
  items['vault-id'].id = 'vault-id'
  // one evaluation of an item's code, as a hook's: `_this` with the deephash of the text then,
  // and the item's own store and tasks (the app keeps both per item)
  const evaluation = (deephash, id = 'vault-id', own = { store, tasks }, page_seams = {}) => {
    const _this = {
      id, deephash, _global_store: own.store, store: {}, save_global_store() {},
      warn(...args) { own.warns?.push(args.join(' ')) },
      dispatch_task(name, fn, delay, repeat) {
        own.tasks[name]?._on_cancel?.() // the app: cancel any existing task under the name
        const task = { fn, delay, repeat }
        log.push(`task ${name}`)
        return (own.tasks[name] = task)
      },
    }
    const context = vm.createContext({ ...env, _this, document: page, crypto: require('crypto').webcrypto, alert: m => alerts.push(m), ...page_seams })
    vm.runInContext(tableSrc[0] + '\n' + block[1], context)
    return code => vm.runInContext(code, context)
  }
  const v1 = evaluation(1)
  v1('_on_welcome()')
  check('sparkle: the page\'s welcome draws it', parts('node').length, 1)
  const [node] = parts('node')
  check('sparkle: a hook draws one element, its style and the stylesheet of the watched items\' marks, shown with the watcher\'s words, and one task',
    [log, parts('node').length, parts('style').length, node.parent === page.body, node.hidden, node.title, node.attrs['aria-label'], node.classes.has('answering'), tasks.sparkle.delay, tasks.sparkle.repeat],
    [['+style', '+watched', '+badge', '+node', 'task sparkle'], 1, 1, true, false, shown.title, shown.title, false, 15000, 15000])
  store._bridge.watcher.jump = JUMP
  v1('_on_global_store_change(_this.id)')
  const hung = node.dataset.vaultJump
  delete store._bridge.watcher.jump
  v1('_on_global_store_change(_this.id)')
  check('sparkle: the watching agent\'s herdr tab hangs on the element, for the browser\'s extension, and goes with it', [hung, 'vaultJump' in node.dataset], [JSON.stringify(JUMP), false])
  store._bridge.watcher.jump = JUMP
  v1('_on_global_store_change(_this.id)')
  status._global_store._status.hosts = at(T - 4 * 60000) // review 37: the bridge goes stale while a tab hangs there
  v1("_on_global_store_change('status-id')")
  check('sparkle: a bridge that goes stale takes the tab off the hidden element too', [node.hidden, 'vaultJump' in node.dataset], [true, false])
  status._global_store._status.hosts = fresh
  delete store._bridge.watcher.jump
  v1("_on_global_store_change('status-id')")
  store._bridge.watcher.state = 'answering'
  v1('_on_global_store_change(_this.id)')
  check('sparkle: a store change updates the same element in place', [parts('node')[0] === node, log.length, node.classes.has('answering'), node.title],
    [true, 5, true, 'claude-fable-5-2-max is answering'])
  status._global_store._status.hosts = at(T - 4 * 60000)
  v1("_on_global_store_change('status-id')")
  check('sparkle: the #status item\'s store counts too: a stale bridge hides it', node.hidden, true)
  status._global_store._status.hosts = fresh
  v1("_on_global_store_change('busy-id')")
  check('sparkle: another item\'s store is nothing to it', node.hidden, true)
  v1('_on_focus()')
  store._bridge.watcher.state = 'watching'
  check('sparkle: a return to the page looks at once', node.hidden, false)
  // the pulse: one second in steps (the stylesheet), and put at the zero of the page's clock
  // whenever it begins, where the app's rings are put, so that the two step together. Another
  // animation that begins in the sparkle moves nothing, one of another name beside the pulse
  // stays where it is, and so does a pulse that is held paused (it has no start, and one given
  // to it would set it going)
  const pulses = [
    { animationName: 'vault-sparkle-pulse', playState: 'running', startTime: 4321.5 },
    { animationName: 'other', playState: 'running', startTime: 77 },
    { animationName: 'vault-sparkle-pulse', playState: 'paused', startTime: null },
  ]
  const pulsing = { getAnimations: () => pulses }
  node.fire('animationstart', { target: pulsing, animationName: 'other' })
  const pulse_untold = pulses.map(pulse => pulse.startTime)
  node.fire('animationstart', { target: pulsing, animationName: 'vault-sparkle-pulse' })
  check('sparkle: its pulse takes one second in steps, and is put at the zero of the page\'s clock whenever it begins; another animation that begins there moves nothing, one of another name is left where it is, and a paused pulse keeps having no start',
    [item.includes('.vault-sparkle.answering > svg { animation: vault-sparkle-pulse 1s steps(6) infinite }'), pulse_untold, pulses.map(pulse => pulse.startTime)],
    [true, [4321.5, 77, null], [0, 77, null]])
  // the menu: it captures the watch it shows
  node.fire('click')
  const menu = () => parts('menu')[0]
  const stop = () => menu()?.children[0]
  const nowhere = () => page.activeElement === null // the focus is given up: the keyboard is the page's
  const layer = () => parts('backdrop')[0]
  check('sparkle: a click opens the menu above it, over a layer that covers the page; the menu has the focus and no entry does',
    [parts('menu').length, stop()?.tag, stop()?.textContent, parts('menu').length == 1 && page.activeElement === menu(), menu()?.tabIndex, node.attrs['aria-expanded'], (page.listeners.pointerdown ?? []).length, parts('backdrop').length, log.slice(-2)],
    [1, 'button', 'Stop Watching', true, -1, 'true', 1, 1, ['+backdrop', '+menu']])
  const escape = menu().fire('keydown', { key: 'Escape' })
  check('sparkle: Escape closes a menu a pointer opened, with its layer, and gives the focus up: the keyboard is the page\'s, and the key was the menu\'s alone',
    [parts('menu').length, parts('backdrop').length, nowhere(), escape.stopped, escape.prevented, (page.listeners.pointerdown ?? []).length, 'aria-expanded' in node.attrs], [0, 0, true, 1, 1, 0, false])
  node.fire('keydown', { key: ' ' })
  check('sparkle: Space on the focused sparkle opens the menu, on its first entry', [parts('menu').length, page.activeElement === stop()], [1, true])
  menu().fire('keydown', { key: 'Escape' })
  check('sparkle: Escape closes a menu the keyboard opened and returns the focus to the sparkle', [parts('menu').length, page.activeElement === node], [0, true])
  node.fire('keydown', { key: ' ' })
  win.modal = true
  const under = menu()?.fire('keydown', { key: 'Enter' }) ?? {}
  check('sparkle: under a modal the key is the modal\'s: the menu closes, sends nothing, and the sparkle takes no focus back', [parts('menu').length, under.stopped, under.prevented, sent.length, nowhere()], [0, 0, 0, 0, true])
  win.modal = false
  node.fire('contextmenu')
  node.fire('contextmenu')
  check('sparkle: the context menu opens it, once', parts('menu').length, 1)
  page.fire('pointerdown', { target: node })
  check('sparkle: a press on the sparkle itself is not a press outside', parts('menu').length, 1)
  const pressed_node = ['mousedown', 'touchstart'].map(type => node.fire(type)).map(e => [e.prevented, e.stopped])
  check('sparkle: a press on the sparkle is not the app\'s, and a mouse\'s gives it no focus (a later key could show a clicked sparkle\'s ring); a touch keeps its tap',
    [pressed_node, page.activeElement === menu()], [[[1, 1], [0, 1]], true])
  node.fire('click')
  check('sparkle: a click on the sparkle closes its menu and the focus is given up, the sparkle\'s too', [parts('menu').length, nowhere()], [0, true])
  node.fire('contextmenu')
  const pressed_layer = ['pointerdown', 'mousedown', 'touchstart'].map(type => layer().fire(type)).map(e => [e.prevented, e.stopped])
  page.fire('pointerdown', { target: layer() })
  check('sparkle: a press on the layer closes nothing yet, takes no focus, and is nothing to the app or the page',
    [parts('menu').length, pressed_layer, page.activeElement === menu()], [1, [[1, 1], [1, 1], [0, 1]], true])
  const clicked_layer = layer().fire('click')
  check('sparkle: the click on the layer closes the menu, and is the layer\'s alone: nothing is sent, and the focus is given up',
    [parts('menu').length, parts('backdrop').length, clicked_layer.prevented, clicked_layer.stopped, sent.length, nowhere()], [0, 0, 1, 1, 0, true])
  node.fire('contextmenu')
  const menued_layer = layer().fire('contextmenu')
  check('sparkle: a context menu on the layer closes the menu too, and is not the browser\'s', [parts('menu').length, menued_layer.prevented, menued_layer.stopped], [0, 1, 1])
  node.fire('contextmenu')
  page.fire('pointerdown', { target: page.body })
  check('sparkle: a press on anything else outside (something drawn above the layer) closes the menu', [parts('menu').length, parts('backdrop').length], [0, 0])
  node.fire('click')
  menu().fire('focusout', { relatedTarget: node })
  check('sparkle: the focus moving to the sparkle itself leaves the menu to its click', parts('menu').length, 1)
  node.fire('click')
  check('sparkle: and that click, on the sparkle of an open menu, closes it', [parts('menu').length, parts('backdrop').length], [0, 0])
  node.fire('click')
  node.fire('focusout', { relatedTarget: stop() })
  check('sparkle: the focus going from the sparkle back into the menu keeps it', parts('menu').length, 1)
  node.fire('focusout', { relatedTarget: null })
  check('sparkle: the focus leaving the sparkle for elsewhere closes its menu', parts('menu').length, 0)
  node.fire('click')
  menu().fire('focusout', { relatedTarget: null })
  check('sparkle: the focus leaving the menu closes it (a modal blurs the page\'s element)', parts('menu').length, 0)
  node.fire('click')
  const released = menu().fire('keyup', { key: 'Enter' })
  win.modal = true
  const under_up = menu().fire('keyup', { key: 'Enter' })
  win.modal = false
  check('sparkle: a key\'s release in the menu is the menu\'s, and the modal\'s under a modal', [released.stopped, released.prevented, under_up.stopped, under_up.prevented], [1, 1, 0, 0])
  delete store._bridge.watcher
  v1('_on_global_store_change(_this.id)')
  check('sparkle: a watcher that goes takes its menu with it, and the sparkle is the offer to start one, dim',
    [parts('menu').length, node.hidden, node.title, node.classes.has('idle'), node.classes.has('answering')], [0, false, offer.title, true, false])
  store._bridge.watcher = { ...watching }
  v1('_on_global_store_change(_this.id)')
  node.fire('click')
  viewport.height = 400
  viewport.fire('resize')
  check('sparkle: a short visual viewport without a focused text field leaves the sparkle and its menu alone', [parts('menu').length, node.hidden], [1, false])
  const kbd_ed = Object.assign(new FakeNode('textarea'), { tagName: 'TEXTAREA', id: 'textarea-mindbox' })
  page.activeElement = kbd_ed
  viewport.fire('resize')
  check('sparkle: a keyboard closes an open menu', [parts('menu').length, node.hidden], [0, true])
  page.activeElement = page.body
  viewport.height = 800
  viewport.fire('resize')
  node.fire('click')
  store._bridge.watcher.took = 'a later take' // the watch is replaced while the menu is open
  const first = stop()
  first.fire('click')
  check('sparkle: Stop Watching stops the watch the menu SHOWED, as one command document',
    [sent.length, sent[0]?.name == 'watch_command_' + sent[0]?.item.id, /^[0-9a-f]{16}$/.test(sent[0]?.item.id), sent[0]?.item.kind, sent[0]?.item.took, sent[0]?.item.at, sent[0]?.id, parts('menu').length],
    [1, true, true, 'stop', TOOK, T, null, 0])
  store._bridge.watcher.took = TOOK
  v1('_on_global_store_change(_this.id)')
  node.fire('click')
  store._bridge.watcher.took = 'a later take'
  v1('_on_global_store_change(_this.id)')
  check('sparkle: a replaced watch closes the menu that showed the earlier one', [parts('menu').length, node.title], [0, shown.title])
  store._bridge.watcher.took = TOOK
  v1('vault_sparkle_reconcile()')
  node.fire('keydown', { key: 'Enter' })
  const pressed = menu()?.fire('keydown', { key: ' ' }) ?? {}
  check('sparkle: the keyboard reaches the entry, a sent stop shows as stopping, and the focus is the sparkle\'s again', [sent.length, sent[1]?.item.took, pressed.stopped, pressed.prevented, node.title, node.classes.has('answering'), page.activeElement === node],
    [2, TOOK, 2, 1, "Stopping claude-fable-5-2-max's watch", true, true])
  const up = node.fire('keyup', { key: ' ' })
  check('sparkle: the key\'s release is not a second activation', [up.prevented, up.stopped, parts('menu').length], [1, 1, 0])
  clock.now = T + 31000
  status._global_store._status.hosts = at(clock.now)
  tasks.sparkle.fn()
  check('sparkle: the task\'s look ends the stopping after half a minute', node.title, shown.title)
  clock.now = T
  status._global_store._status.hosts = fresh
  // a phone's keyboard (requires a focused text field)
  page.activeElement = kbd_ed
  viewport.height = 400
  viewport.fire('resize')
  check('sparkle: a short visual viewport with a focused text field hides it at the viewport\'s own event', node.hidden, true)
  viewport.height = 800
  viewport.fire('resize')
  check('sparkle: and its return shows it again', node.hidden, false)
  page.activeElement = page.body
  // an update of the item's code: the old controller goes BEFORE the new one draws, and the old
  // task's cancellation, which the app runs when the new task is dispatched, removes nothing new
  node.fire('click')
  log.length = 0
  const old = win._vault_sparkle
  const v2 = evaluation(2)
  v2("_on_item_change('vault-id', '#vault', '#vault', false, true, false)")
  const [node2] = parts('node')
  check('sparkle: another tab\'s update replaces the controller: the old menu, its layer, element, style and marks go first, then the new draw, then the task',
    [log, node2 !== node, parts('node').length, parts('style').length, parts('menu').length, (page.listeners.pointerdown ?? []).length, (viewport.listeners.resize ?? []).length, win._vault_sparkle.code],
    [['-menu', '-backdrop', '-node', '-style', '-watched', '+style', '+watched', '+badge', '+node', 'task sparkle'], true, 1, 1, 0, 0, 1, 2])
  // (the old code's hooks no longer run; its closures may)
  const sent_before = sent.length
  node.fire('click')
  old.open()
  old.act('stop', { took: TOOK })
  viewport.fire('resize')
  check('sparkle: the old controller opens no menu and sends no stop', [parts('menu').length, sent.length - sent_before, parts('node')[0] === node2, node2.hidden], [0, 0, true, false])
  // a controller whose window reference was lost: its task's cancellation, at the new task's
  // dispatch, releases what it owned and does not take the new controller's reference
  delete win._vault_sparkle
  v2('_on_focus()')
  check('sparkle: a lost controller is released by its task, and its late dispose leaves the new one alone',
    [parts('node').length, parts('style').length, win._vault_sparkle?.node === parts('node')[0], parts('node')[0] !== node2], [1, 1, true, true])
  const kept = parts('node')[0]
  log.length = 0
  v2('_on_focus()')
  v2('_on_welcome()')
  v2("_on_item_change('vault-id', '#vault', '#vault', false, true, true)") // a dependency's change that left the hash as it was
  check('sparkle: the same code keeps its controller across hooks', [parts('node')[0] === kept, log], [true, []])
  // a synced code update while the keyboard is up on a coarse pointer (646/556 and 615/615, gap <= 150):
  // the new controller seeds tallest from a copy of window._key_buttons.tallest so the sparkle stays hidden
  // across scroll, resize and task tick, then recovers at the full height
  {
    const origMM = win.matchMedia
    const origKB = win._key_buttons
    const origWinH = win.innerHeight
    const origVp = { width: viewport.width, height: viewport.height, scale: viewport.scale }
    const origAct = page.activeElement
    try {
      win.matchMedia = q => ({ matches: q == '(pointer: coarse)' })
      win._key_buttons = { tallest: { 669: 951 } }
      const ed = Object.assign(new FakeNode('textarea'), { tagName: 'TEXTAREA', id: 'textarea-mindbox' })
      // Case A: 646/556 (window gap 90 <= 150) while MindBox focused
      win.innerHeight = 646
      Object.assign(viewport, { width: 669, height: 556, scale: 1 })
      page.activeElement = ed
      const v3 = evaluation(3)
      v3("_on_item_change('vault-id', '#vault', '#vault', false, true, false)")
      const node3 = parts('node')[0]
      const hiddenAt646 = node3.hidden
      viewport.fire('scroll')
      viewport.fire('resize')
      tasks.sparkle.fn()
      const stillHiddenAt646 = node3.hidden
      // Case B: 615/615 (window gap 0) replaced by hash 4 -> stays hidden, does not alias toolbar tallest
      win.innerHeight = 615
      viewport.height = 615
      const v4 = evaluation(4)
      v4("_on_item_change('vault-id', '#vault', '#vault', false, true, false)")
      const node4 = parts('node')[0]
      const hiddenAt615 = node4.hidden
      const copied = win._vault_sparkle.tallest !== win._key_buttons.tallest
      // Recovery at full height 951/951
      win.innerHeight = 951
      viewport.height = 951
      page.activeElement = page.body
      viewport.fire('resize')
      const recoveredAt951 = node4.hidden
      check(
        'sparkle: a synced code update while the view is short and an editor holds focus seeds tallest from a copy of the toolbar and stays hidden at 646/556 and 615/615 until recovery at full height',
        [hiddenAt646, stillHiddenAt646, hiddenAt615, copied, recoveredAt951],
        [true, true, true, true, false]
      )
    } finally {
      if (origMM === undefined) delete win.matchMedia
      else win.matchMedia = origMM
      if (origKB === undefined) delete win._key_buttons
      else win._key_buttons = origKB
      win.innerHeight = origWinH
      if (origVp.width === undefined) delete viewport.width
      else viewport.width = origVp.width
      viewport.height = origVp.height
      viewport.scale = origVp.scale
      page.activeElement = origAct
    }
  }
  // the item is deleted: the app cancels its task at the task's next run
  tasks.sparkle._on_cancel?.()
  check('sparkle: the task\'s cancellation releases everything the controller owns',
    [parts('node').length, parts('style').length, '_vault_sparkle' in win, (viewport.listeners.resize ?? []).length, tasks.sparkle.fn() === null, parts('node').length], [0, 0, false, 0, true, 0])
  // an install after the page's welcome: the item's own change draws the sparkle, in this tab
  // and in another, and provisions nothing; the app's install hook provisions the store
  delete store._owner
  v2("_on_item_change('vault-id', '#vault', '#vault', false, true, false)")
  check('sparkle: another tab\'s change of the item draws the sparkle and leaves the store alone', [parts('node').length, '_owner' in store], [1, false])
  tasks.sparkle._on_cancel?.()
  v2("_on_item_change('vault-id', '#vault', '', false, false, false)")
  check('sparkle: the item\'s own creation in this tab draws it, and provisions nothing either', [parts('node').length, '_owner' in store], [1, false])
  store._bridge.watcher.state = 'answering'
  v2("_on_item_change('status-id', '#status', '#status', false, false, false)")
  check('sparkle: another item\'s change is nothing to it', parts('node')[0].classes.has('answering'), false)
  store._bridge.watcher.state = 'watching'
  v2('_on_install()')
  v2('_on_install()')
  check('sparkle: the install hook provisions the store, once', [parts('node').length, store._owner], [1, { stop: {} }])
  delete store._owner
  // two items carry this code (review 27): the page's #vault, and a renamed copy of it whose
  // store still names a watcher while the bridge's entry stays fresh. Only the item the label
  // names draws; the other releases what it drew, draws nothing at its later hooks, and leaves
  // the current item's sparkle alone whatever the order of their hooks
  parts('node')[0].fire('click')
  items['vault-id'].name = '#vault_old'
  v2("_on_item_change('vault-id', '#vault_old', '#vault', false, false, false)")
  check('sparkle: a renamed item releases its sparkle, its store still naming a watcher',
    [parts('node').length, parts('style').length, parts('menu').length, '_vault_sparkle' in win, tasks.sparkle.fn() === null, store._bridge.watcher.name],
    [0, 0, 0, false, true, watching.name])
  for (const hook of ['_on_focus()', "_on_global_store_change('status-id')", '_on_global_store_change(_this.id)']) v2(hook)
  check('sparkle: and draws nothing at its later hooks', [parts('node').length, '_vault_sparkle' in win], [0, false])
  const current = { store: { _bridge: { host: 'test-host', watcher: { ...watching, name: 'current-agent' } } }, tasks: {} }
  items['vault2-id'] = new FakeItem('#vault')
  items['vault2-id'].id = 'vault2-id'
  const c1 = evaluation(1, 'vault2-id', current)
  c1("_on_item_change('vault2-id', '#vault', '', false, false, false)")
  c1('_on_install()')
  const mine = parts('node')[0]
  const owned = () => [parts('node')[0] === mine, parts('node').length, mine?.title, win._vault_sparkle?.item]
  check('sparkle: the item under the label draws its own watcher', [...owned(), current.store._owner], [true, 1, 'current-agent is watching', 'vault2-id', { stop: {} }])
  for (const hook of ['_on_focus()', "_on_global_store_change('status-id')", '_on_global_store_change(_this.id)', '_on_welcome()']) v2(hook)
  tasks.sparkle.fn()
  check('sparkle: the renamed item\'s hooks and task leave the current sparkle alone', owned(), [true, 1, 'current-agent is watching', 'vault2-id'])
  c1('_on_focus()')
  v2('_on_focus()')
  const then_old = owned()
  v2('_on_focus()')
  c1('_on_focus()')
  check('sparkle: in either order of the two items\' hooks', [then_old, owned()], [[true, 1, 'current-agent is watching', 'vault2-id'], [true, 1, 'current-agent is watching', 'vault2-id']])
  items['vault-id'].name = '#vault' // two items under the label: neither is the page's #vault
  c1('_on_focus()')
  check('sparkle: two items under the label show nothing', [parts('node').length, '_vault_sparkle' in win], [0, false])
  items['vault-id'].name = '#vault_old'
  tasks.sparkle._on_cancel?.()
  // ---- the watched mark's controller, over the same fake page: the page's #vault (vault2-id)
  // with a store of its own, and the page's items as the app holds them (the corpus above).
  // What it costs and when: nothing while nothing is followed, or all of it is; one look a
  // moment after the rules or an item changed; never at the time's tick. What it draws: the
  // approved look over the items the rules name, however many, over every item under
  // a watch of all items, and none for a stale bridge; and the lines of the sparkle's menu,
  // with one more for a look that took long by the page's own clock
  {
    const list = page_items.map(item => ({ ...item, tags_raw: [...item.tags_raw] }))
    const fake = corpus(list)
    const own = { store: { _bridge: { host: 'test-host', watcher: { ...watching } } }, tasks: {} }
    // the page's clock, which a look reads: it moves only where a row says that the listing
    // (the pass over the items) or the sheet's replacement takes time; and the console's warnings
    const perf = { now: 5000, listing: 0, writing: 0 }
    // the page's pointer, as the one media query the item asks says it: it hovers, until a row says it cannot (a phone)
    const device = { bare: false }
    const warned = []
    const seams = {
      matchMedia: query => ({ matches: query == '(hover: none)' && device.bare }),
      _items: () => { perf.now += perf.listing; return fake._items() }, _labels: fake._labels, _item: fake._item,
      performance: { now: () => perf.now }, console: { ...console, warn: (...words) => warned.push(words.join(' ')) },
    }
    const w1 = evaluation(11, 'vault2-id', own, seams)
    const changed = (id, dependency = false) => w1(`_on_item_change('${id}', '#x', '#x', false, false, ${dependency})`)
    const publish = (rules, more = watching) => { own.store._bridge.watcher = { ...more, follows: rules }; w1('_on_global_store_change(_this.id)') }
    const looks = () => log.filter(entry => entry == 'task watched').length
    const TODO = { ...HEAD, tags: ['#todo'] }
    const TODOS = ['c2', 'l1', 'l2', 'l3', 'l4', 't1', 't2', 'u1', 'w1'] // the items the tag names, as the look rows above have them
    log.length = 0
    w1('_on_focus()')
    const spark = parts('node')[0]
    const sheet = parts('watched')[0]
    let [written, css] = [0, sheet.textContent ?? ''] // the sheet's text, its writes counted
    Object.defineProperty(sheet, 'textContent', { get: () => css, set: text => { written++; perf.now += perf.writing; css = text } })
    const menu = () => parts('menu')[0]
    // what the menu holds below its entries, read by opening it and closing it again
    const said = () => { spark.fire('click'); const out = menu().children.filter(child => child.tag == 'div').map(child => [child.textContent, child.title]); spark.fire('click'); return out }
    const TITLE = FOLLOWS('#todo')
    changed('t1')
    const drew = [...log]
    check('watched: the controller owns one more node, the marks\' stylesheet, empty while nothing is followed; an item\'s change then dispatches nothing, reads no item, and the menu has no line',
      [drew, sheet.tag, sheet.parent === page.head, css, fake.calls.items, said(), spark.title], [['+style', '+watched', '+badge', '+node', 'task sparkle'], 'style', true, '', 0, [], shown.title])
    log.length = 0
    publish([TODO])
    const asked = [...log]
    check('watched: published rules with something to check ask for ONE look, 250 ms later, as a task of the item, and no item is read before it; the menu says what is followed, without a count yet, and so does the second line of the sparkle\'s tooltip',
      [asked, own.tasks.watched.delay, own.tasks.watched.repeat, fake.calls.items, css, said(), spark.title, spark.attrs['aria-label']],
      [['task watched'], 250, undefined, 0, '', [['watching #todo', TITLE]], shown.title + '\nwatching #todo', shown.title + '\nwatching #todo'])
    own.tasks.watched.fn()
    check('watched: the look draws the approved look over the items the rule names, in one pass over the items, and the menu\'s line has its count, which the tooltip\'s second line says at once',
      [css, fake.calls.items, said(), spark.title], [LOOK(TODOS), 1, [['watching #todo (9 items)', TITLE]], shown.title + '\nwatching #todo (9 items)'])
    // where the primary pointer does not hover: the menu says the tooltips' words itself, and follows the sparkle's while it is open
    const rows = () => menu().children.map(child => [child.dataset.vaultEntry ?? (child.dataset.vaultTip ? 'says:' + child.dataset.vaultTip : 'line'), child.textContent, child.title])
    const STOP = ['stop', 'Stop Watching', '']
    device.bare = true
    spark.fire('click')
    const bare = rows()
    publish([TODO], { ...watching, state: 'answering', by: 'gpt-6-astra-ultra' })
    const answered = [parts('menu').length, rows()[1], spark.title]
    publish([TODO])
    const again = [parts('menu').length, rows()[1]]
    spark.fire('click')
    device.bare = false
    spark.fire('click')
    const hovered = rows()
    spark.fire('click')
    check('watched: where the primary pointer does not hover the menu says the tooltips\' words below its entries, the sparkle\'s own first and each line\'s under its line, and no row keeps a tooltip; the words follow what the sparkle shows while the menu is open, which stays; with hover the menu is the lines with their tooltips, as it was; no item is read for any of it',
      [[true, false].map(bare => { device.bare = bare; return w1('vault_no_hover()') }), bare, answered, again, hovered, parts('menu').length, fake.calls.items],
      [[true, false], [STOP, ['says:sparkle', shown.title, ''], ['line', 'watching #todo (9 items)', ''], ['says:line', TITLE, '']],
        [1, ['says:sparkle', 'gpt-6-astra-ultra is answering', ''], 'gpt-6-astra-ultra is answering\nwatching #todo (9 items)'], [1, ['says:sparkle', shown.title, '']],
        [STOP, ['line', 'watching #todo (9 items)', TITLE]], 0, 1])
    // the sparkle takes nobody's selection away (a guard that did went at this change's first review). Its two cases:
    // a touch on the sparkle that is cancelled, then a selection made elsewhere with the menu closed; and, where the
    // primary pointer does not hover, Enter opening the menu with no touch, then a selection in the document
    const picked = { isCollapsed: false, taken: 0, removeAllRanges() { this.taken++ } }
    win.getSelection = () => picked
    page.fire('touchstart', { target: spark })
    page.fire('touchcancel', { target: spark })
    page.fire('selectionchange')
    device.bare = true
    spark.fire('keydown', { key: 'Enter' })
    const entered = parts('menu').length
    page.fire('selectionchange')
    const heard = ['touchstart', 'touchend', 'touchcancel', 'mousedown', 'keydown', 'selectionchange'].map(type => (page.listeners[type] ?? []).length)
    spark.fire('click')
    device.bare = false
    delete win.getSelection
    check('sparkle: a selection in the document is its reader\'s: none is taken away after a touch on the sparkle that was cancelled, nor under a menu that Enter opened where the primary pointer does not hover, and the controller listens on the page for no touch, press, key or selection',
      [picked.taken, entered, parts('menu').length, heard], [0, 1, 0, [0, 0, 0, 0, 0, 0]])
    log.length = 0
    changed('t1')
    const once = [[...log], own.tasks.watched.delay]
    changed('t1', true)
    check('watched: with a rule applied, an item\'s change asks for one look, 250 ms later; a change of one of its dependencies asks for none', [once, looks()], [[['task watched'], 250], 1])
    written = 0
    own.tasks.watched.fn()
    w1('_on_global_store_change(_this.id)') // the same rules again: a store change that says nothing new
    for (const hook of ['_on_focus()', "_on_global_store_change('status-id')"]) w1(hook)
    own.tasks.sparkle.fn() // the time's tick
    check('watched: a look that finds the same items rewrites nothing; the same rules again, a return to the page and the tick ask for no look and read no item', [written, css == LOOK(TODOS), looks(), fake.calls.items], [0, true, 1, 2])
    const m1 = list.find(item => item.id == 'm1')
    m1.tags_raw.push('#todo') // the owner saves the tag on an item
    changed('m1')
    own.tasks.watched.fn()
    const gained = css
    list.splice(list.findIndex(item => item.id == 't1'), 1) // and deletes another
    w1("_on_item_change('t1', '#todo', '#todo', true, false, false)")
    own.tasks.watched.fn()
    check('watched: a tag saved on an item marks it at the next look, and a deleted item\'s mark goes', [gained, css, said().map(([text]) => text)],
      [LOOK(['c2', 'l1', 'l2', 'l3', 'l4', 'm1', 't1', 't2', 'u1', 'w1']), LOOK(['c2', 'l1', 'l2', 'l3', 'l4', 'm1', 't2', 'u1', 'w1']), ['watching #todo (9 items)']])
    // a stale bridge: the sparkle's own test. The marks go at once, with no look, and come back with it
    log.length = 0
    status._global_store._status.hosts = at(T - 4 * 60000)
    w1("_on_global_store_change('status-id')")
    const stale = [css, looks(), spark.hidden]
    changed('t2')
    status._global_store._status.hosts = fresh
    w1("_on_global_store_change('status-id')")
    const back = [css, looks()]
    own.tasks.watched.fn()
    check('watched: a bridge that goes stale clears the marks at once and nothing looks while it is; fresh again, one look brings them back',
      [stale, back, css], [['', 0, true], ['', 1], LOOK(['c2', 'l1', 'l2', 'l3', 'l4', 'm1', 't2', 'u1', 'w1'])])
    // a watch of all items: every item is marked, by the one sheet that names none, at once: nothing
    // looks and no item is read. Its line and the sparkle's own words say it, the other rules' lines are
    // what they select (a rule of words alone too), and a stale bridge clears these marks as it clears any
    log.length = 0
    const read_before = fake.calls.items
    publish([TODO, { ...HEAD, more: [BRACKET] }, { ...HEAD, watch: 'sweep', all: true }])
    changed('t2')
    const every = [css, looks(), fake.calls.items - read_before, said().map(([text]) => text), spark.title, spark.attrs['aria-label']]
    status._global_store._status.hosts = at(T - 4 * 60000)
    w1("_on_global_store_change('status-id')")
    const cleared = css
    status._global_store._status.hosts = fresh
    w1("_on_global_store_change('status-id')")
    const ALL = shown.title + '\nwatching #todo · label #chat/[0-9]* · all items' // the watches on ONE second line, the word said once
    check('watched: a watch of all items marks every item, at once, by one sheet that names no item, and reads none: its line says it, the other rules\' lines have no count and no `not marked`, and the tooltip\'s second line is those lines; a stale bridge clears every mark, and its return brings them back with no look',
      [every, cleared, css, looks(), fake.calls.items - read_before],
      [[SHEET(EVERY), 0, 0, ['watching #todo', 'watching label #chat/[0-9]*', 'watching all items'], ALL, ALL], '', SHEET(EVERY), 0, 0])
    publish([{ ...HEAD, more: [BRACKET] }])
    changed('t2')
    check('watched: rules of words alone (a glob with a bracket, from the watcher\'s older code) mark nothing and look at nothing, and their line is the words, in the menu and in the tooltip', [css, looks(), said().map(([text]) => text), spark.title], ['', 0, ['watching label #chat/[0-9]*'], shown.title + '\nwatching label #chat/[0-9]*'])
    publish([{ ...HEAD, more: [BRACKET] }, { more: ['1 more watch'] }])
    changed('t2')
    check('watched: the bridge\'s closing entry is its words alone, in the menu and at the end of the tooltip\'s second line: the lines\' first word is not said twice',
      [said().map(([text]) => text), spark.title], [['watching label #chat/[0-9]*', '1 more watch'], shown.title + '\nwatching label #chat/[0-9]* · 1 more watch'])
    // no cap: whatever the look finds is marked, and each line has its count (five hundred was the most, once)
    for (let n = 0; n < 1200; n++) list.push(held('bulk' + n, 'a note #bulk', '', ['#bulk']))
    const BULK = () => [...list.filter(item => item.id.startsWith('bulk')).map(item => item.id), 'w1'].sort()
    publish([{ ...HEAD, tags: ['#bulk'] }, { ...HEAD, ids: ['w1'] }]) // twelve hundred and one items between them
    own.tasks.watched.fn()
    check('watched: there is no cap: twelve hundred and one items are all marked, and the lines say how many',
      [css == LOOK(BULK()), said().map(([text]) => text)], [true, ['watching #bulk (1,200 items)', 'watching #work']])
    // the look times itself by the page's clock: the listing and matching and the sheet's replacement,
    // and nothing after it. A look below finds one item fewer (`fewer`), so that it replaces the sheet,
    // or the same items. `timed` gives the marks, the menus still open after the look, the menu's lines
    // and the warnings so far
    const timed = (listing, writing, fewer = true) => {
      Object.assign(perf, { listing, writing })
      changed(fewer ? list.pop().id : 'w1')
      own.tasks.watched.fn()
      Object.assign(perf, { listing: 0, writing: 0 })
      const open = parts('menu').length
      if (open) spark.fire('click')
      return [css == LOOK(BULK()), open, said(), warned]
    }
    const RULES = n => [[`watching #bulk (${n.toLocaleString('en-US')} items)`, FOLLOWS('#bulk')], ['watching #work', FOLLOWS('#work')]]
    const WARNED = 'vault: marking the watched items took 84 ms (1,199 items marked, 2 rules)'
    check('watched: a look that took fifty milliseconds is not a slow one: the menu says nothing of it and nothing is warned of', timed(30, 20), [true, 0, RULES(1199), []])
    spark.fire('click') // an open menu, whose lines are about to change
    check('watched: a look that took more is said in one more line, below the rules\' lines and with no tooltip, in whole milliseconds: the listing and the sheet\'s replacement together; the menu that was open closes, and the controller warns, with the time, the items marked and the rules',
      [parts('menu').length, timed(60, 24)], [1, [true, 0, [...RULES(1198), ['marking took 84 ms', '']], [WARNED]]])
    check('watched: that line is the menu\'s alone: the sparkle\'s tooltip keeps to the watches', spark.title, shown.title + '\nwatching #bulk (1,198 items) · #work')
    spark.fire('click') // an open menu again: the next look finds the same items, and only its time is another
    check('watched: a later slow look changes the line, which closes an open menu as any change of its lines does, and warns no more: once in the controller\'s life',
      [parts('menu').length, timed(50.6, 0, false)], [1, [true, 0, [...RULES(1198), ['marking took 51 ms', '']], [WARNED]]])
    check('watched: a look under the bound removes the line', timed(49, 0), [true, 0, RULES(1197), [WARNED]])
    const look_src = block[1].slice(block[1].indexOf('\n  self.mark = () => {'), block[1].indexOf('\n  self.look = () => {'))
    check('watched: the look reads the page\'s clock twice, and nothing else in the item does; the item\'s code forces no style and no layout, and waits for no frame',
      [look_src.split('performance.now()').length - 1, block[1].split('performance.').length - 1, /getComputedStyle|getBoundingClientRect|offset(?:Height|Width|Top|Left)|client(?:Height|Width)|scroll(?:Height|Width|Top)|requestAnimationFrame/.test(block[1])], [2, 2, false])
    list.splice(list.findIndex(item => item.id == 'bulk0'), 1197)
    // the menu: the lines are below the entries, text alone; they take no focus and the arrows skip them
    publish([TODO, { ...HEAD, watch: 'bank', name: '<b>x</b>', ids: [BANK] }], { state: 'none' })
    own.tasks.watched.fn()
    spark.fire('keydown', { key: 'Enter' })
    const drawn = menu().children.map(child => [child.tag, child.dataset.vaultEntry ?? child.textContent, child.attrs.role ?? null, Object.keys(child.listeners).length > 0])
    const walked = ['ArrowUp', 'ArrowDown', 'ArrowDown'].map(key => { menu().fire('keydown', { key }); return page.activeElement?.dataset.vaultEntry ?? page.activeElement?.tag })
    check('watched: with nobody on the account the menu has the starts, then the same lines: text alone, below the entries, with no listener of their own, and the arrows move through the entries alone',
      [spark.classes.has('idle'), drawn, walked, menu().children[3].title],
      [true, [['button', 'claude', 'menuitem', true], ['button', 'codex', 'menuitem', true], ['div', 'watching #todo (9 items)', null, false], ['div', 'watching #bank', null, false]], ['codex', 'claude', 'codex'],
        `<b>x</b> follows #bank since ${new Date(SINCE).toLocaleString()}`])
    m1.tags_raw.pop() // the counts of an open menu change: the tag is taken off an item
    changed('m1')
    const still = parts('menu').length
    own.tasks.watched.fn()
    const after_look = parts('menu').length
    spark.fire('click')
    publish([TODO], { state: 'none' })
    check('watched: a menu whose lines are no longer what it shows closes: at the look that changes a count, and at a change of the rules', [still, after_look, parts('menu').length, said().map(([text]) => text)],
      [1, 0, 0, ['watching #todo']])
    own.tasks.watched.fn()
    // an update of the item's code: the controller that goes takes its marks with it, and the new one looks again
    log.length = 0
    const old = win._vault_sparkle
    const w2 = evaluation(12, 'vault2-id', own, seams)
    w2("_on_item_change('vault2-id', '#vault', '#vault', false, true, false)")
    const [sheet2] = parts('watched')
    const replaced = [[...log], sheet2 !== sheet, sheet.parent, parts('watched').length, sheet2.textContent ?? '']
    const read_then = fake.calls.items
    written = 0
    old.mark()
    old.look()
    const idle = [written, fake.calls.items - read_then, looks()]
    own.tasks.watched.fn()
    // (the look is asked for twice, at the new controller's first rules and at the item's own change, and is one task: the app replaces a task of the same name)
    check('watched: a replaced controller takes its marks with it, and then looks at nothing and reads no item; the new one draws its own sheet, empty until its look',
      [replaced, idle, sheet2.textContent],
      [[['-node', '-style', '-watched', '+style', '+watched', '+badge', '+node', 'task sparkle', 'task watched', 'task watched'], true, null, 1, ''], [0, 0, 2], LOOK(['c2', 'l1', 'l2', 'l3', 'l4', 't2', 'u1', 'w1'])])
    // only the controller's own item asks it to look: the renamed copy (vault-id) hears the same change
    log.length = 0
    v2("_on_item_change('t2', '#todo', '#todo', false, false, false)")
    check('watched: an item change heard by another item that carries this code asks the page\'s controller for nothing', looks(), 0)
    // a controller's life is its own: the one that replaced the first warns of its own first slow look,
    // here the sheet's replacement under a watch of all items (no look is made for it, and it is timed all the same)
    let css2 = sheet2.textContent
    Object.defineProperty(sheet2, 'textContent', { get: () => css2, set: text => { perf.now += perf.writing; css2 = text } })
    perf.writing = 60
    own.store._bridge.watcher = { ...watching, follows: [{ ...HEAD, watch: 'sweep', all: true }] }
    w2('_on_global_store_change(_this.id)')
    perf.writing = 0
    const spark2 = parts('node')[0]
    spark2.fire('click')
    const said2 = menu().children.filter(child => child.tag == 'div').map(child => child.textContent)
    spark2.fire('click')
    check('watched: the controller that replaced the first warns of its own first slow look, in its own words for one rule and a watch of all items; the line is below that rule\'s',
      [css2 == SHEET(EVERY), looks(), warned.slice(1), said2], [true, 0, ['vault: marking the watched items took 60 ms (all items marked, 1 rule)'], ['watching all items', 'marking took 60 ms']])
    // a follow's details change under a line that stays as it is: the same follow under another agent and from another
    // start, while the account's watcher is the same one (the bridge publishes the follows apart from it). A menu that
    // says the details itself closes, and says the new ones when it is opened again; a hovering menu, whose details
    // are tooltips, stays as it always did, and so does either menu when only the watcher's own state changes (above)
    const sweep = (name, since) => { own.store._bridge.watcher = { ...watching, follows: [{ ...HEAD, watch: 'sweep', name, since, all: true }] }; w2('_on_global_store_change(_this.id)') }
    const SWEEPS = (name, since) => `${name} follows all items since ${new Date(since).toLocaleString()}`
    const LATER = '2026-11-18T10:00:00.000Z'
    sweep('agent-one', SINCE) // (and a quick look: the slow one's line goes, so the lines are the same before and after)
    device.bare = true
    spark2.fire('click')
    const first = rows()
    sweep('agent-two', LATER)
    const left = parts('menu').length
    if (left) spark2.fire('click')
    spark2.fire('click')
    const second = rows()
    spark2.fire('click')
    device.bare = false
    spark2.fire('click')
    sweep('agent-one', SINCE)
    const hovering = [parts('menu').length, rows()]
    spark2.fire('click')
    const SWEPT = name => [STOP, ['says:sparkle', shown.title, ''], ['line', 'watching all items', ''], ['says:line', SWEEPS(name, name == 'agent-one' ? SINCE : LATER), '']]
    check('watched: a menu that says a line\'s details itself closes when the rules change under a line whose text stays (the same follow under another agent, from another start), and says the new details when it is opened again; a hovering menu stays open, as it always did, its tooltip the one it was drawn with',
      [first, left, second, hovering, parts('menu').length], [SWEPT('agent-one'), 0, SWEPT('agent-two'), [1, [STOP, ['line', 'watching all items', SWEEPS('agent-two', LATER)]]], 0])
    own.tasks.sparkle._on_cancel?.() // the item is deleted: the app cancels its task
    own.tasks.watched.fn()
    check('watched: the controller\'s end removes the marks, and a look still due does nothing', [parts('watched').length, parts('node').length, '_vault_sparkle' in win], [0, 0, false])
  }
  // ---- the status rows in the controller, over the same fake page: placement between entries
  // and lines (hover and no-hover), click to close and select named/unnamed items, counting row
  // taking no click, the 1 s status task updating in place and ending with the menu, reopening,
  // and unchanged menu when window.__items is absent or idle
  {
    const own = { store: { _bridge: { host: 'test-host', watcher: { ...watching, follows: [{ ...HEAD, watch: 'sweep', all: true }] } } }, tasks: {} }
    const device = { bare: false }
    const selected = []
    const base_item = env._item
    const by_id = new Map()
    const seams = {
      matchMedia: query => ({ matches: query == '(hover: none)' && device.bare }),
      _item: (ref, opts) => (by_id.has(ref) ? { select: () => selected.push([ref, opts]) } : base_item(ref, opts)),
      performance: { now: () => 0 },
    }
    const s1 = evaluation(21, 'vault2-id', own, seams)
    check('status text: reads html through an inert template, splitting block endings and decoding entities to the first non-empty line',
      [
        s1("vault_status_text('<div><br></div><p>first &amp; <i>second</i></p><p>third</p>')"),
        s1("vault_status_text('Searching for &#39;a &lt;b&gt;bold&lt;/b&gt; &amp; c&#39;')"),
        s1("vault_status_text('<b>a</b><br>b')"),
        s1("vault_status_text('   <br>  ')"),
        s1('vault_status_text(null)'),
      ],
      ['first & second', "Searching for 'a <b>bold</b> & c'", 'a', '', ''])
    s1('_on_focus()')
    const spark = parts('node')[0]
    const menu = () => parts('menu')[0]
    const kind = child =>
      child.dataset.vaultEntry ? 'entry:' + child.dataset.vaultEntry
        : child.dataset.vaultStatus ? 'status:' + child.dataset.vaultStatus
          : child.dataset.vaultTip ? 'tip:' + child.dataset.vaultTip
            : 'line'
    const menu_view = () => menu().children.map(child => [kind(child), child.textContent])
    const make_rec = (id, name, more = {}) => {
      const r = { id, name, text: '', running: false, status: '', acting: '', target: false, ...more }
      by_id.set(id, r)
      return r
    }
    const rIdle = make_rec('st-idle', '#idle')
    const rA = make_rec('st-a', '#a', { running: true, status: 'Searching for &lt;b&gt;x&lt;/b&gt; &amp; y' })
    const rB = make_rec('st-b', '#b', { acting: 'claude: editing', target: true })
    const rU = make_rec('st-u', 'id:st-u', { text: 'unnamed first words\nsecond line', acting: 'claude: reading' })
    win.__items = [rIdle, rA, rB, rU]
    // hover: status rows between entries and watched lines, target first, textContent only (never innerHTML)
    spark.fire('click')
    const status_nodes = menu().children.filter(c => c.dataset.vaultStatus)
    const hover_view = menu_view()
    const walked = ['ArrowDown', 'ArrowDown'].map(key => { menu().fire('keydown', { key }); return page.activeElement?.dataset.vaultEntry ?? page.activeElement?.tag })
    check('status rows controller: opened menu places status rows between entries and lines with target first, writes textContent (not innerHTML), and arrows stay on entries',
      [hover_view, status_nodes.map(n => 'innerHTML' in n), walked],
      [
        [
          ['entry:stop', 'Stop Watching'],
          ['status:target', '#b: claude: editing'],
          ['status:item', '#a: Searching for <b>x</b> & y'],
          ['status:item', 'unnamed first words: claude: reading'],
          ['line', 'watching all items'],
        ],
        [false, false, false],
        ['stop', 'stop'],
      ])
    spark.fire('click')
    // no-hover (phone): status rows between entries and the sparkle's own words, followed by lines
    device.bare = true
    spark.fire('click')
    const bare_view = menu_view()
    spark.fire('click')
    device.bare = false
    check('status rows controller: where the pointer does not hover, status rows sit between entries and the sparkle\'s own words',
      bare_view,
      [
        ['entry:stop', 'Stop Watching'],
        ['status:target', '#b: claude: editing'],
        ['status:item', '#a: Searching for <b>x</b> & y'],
        ['status:item', 'unnamed first words: claude: reading'],
        ['tip:sparkle', shown.title],
        ['line', 'watching all items'],
        ['tip:line', `${watching.name} follows all items since ${new Date(SINCE).toLocaleString()}`],
      ])
    // click on named item's row and on unnamed item's row: closes menu and selects by id
    spark.fire('click')
    const evNamed = menu().children.find(c => c.textContent.startsWith('#a:'))?.fire('click')
    const afterNamed = [parts('menu').length, parts('backdrop').length, evNamed?.prevented, evNamed?.stopped, [...selected]]
    if (parts('menu').length) spark.fire('click')
    spark.fire('click')
    const evUnnamed = menu().children.find(c => c.textContent.startsWith('unnamed first words:'))?.fire('click')
    const afterUnnamed = [parts('menu').length, parts('backdrop').length, evUnnamed?.prevented, evUnnamed?.stopped, [...selected]]
    if (parts('menu').length) spark.fire('click')
    check('status rows controller: clicking a named or unnamed item\'s row closes the menu and asks the app to select that item by id',
      [afterNamed, afterUnnamed],
      [
        [0, 0, 1, 1, [['st-a', { silent: true }]]],
        [0, 0, 1, 1, [['st-a', { silent: true }], ['st-u', { silent: true }]]],
      ])
    // counting row opens every busy item in this menu without closing it, keeping the first
    // six elements in place and leaving the sparkle tooltip capped; clicking an opened row
    // closes and selects it, and reopening starts capped at six again
    const extra = Array.from({ length: 5 }, (_, n) => make_rec('st-e' + n, '#e' + n, { acting: 'claude: step ' + n }))
    win.__items = [rA, rB, rU, ...extra]
    spark.fire('click')
    const firstMenu = menu()
    const moreRow = firstMenu.children.find(c => c.dataset.vaultStatus == 'more')
    const beforeExpandNodes = firstMenu.children.filter(c => c.dataset.vaultStatus).slice(0, 6)
    const beforeMoreSel = selected.length
    const evMore = moreRow?.fire('click')
    const expandedNodes = firstMenu.children.filter(c => c.dataset.vaultStatus)
    spark.fire('pointerenter')
    const expandedArrows = ['ArrowDown', 'ArrowDown'].map(key => { firstMenu.fire('keydown', { key }); return page.activeElement?.dataset.vaultEntry ?? page.activeElement?.tag })
    check('status rows controller: clicking the counting row expands all busy items in place without closing, keeps tooltip capped, and leaves arrows on entries',
      [
        moreRow?.textContent,
        evMore?.prevented,
        evMore?.stopped,
        parts('menu').length,
        menu() === firstMenu,
        selected.length - beforeMoreSel,
        expandedNodes.slice(0, 6).every((n, i) => n === beforeExpandNodes[i]),
        menu_view(),
        spark.title.split('\n').at(-1),
        expandedArrows,
      ],
      [
        'and 2 more',
        1,
        1,
        1,
        true,
        0,
        true,
        [
          ['entry:stop', 'Stop Watching'],
          ['status:target', '#b: claude: editing'],
          ['status:item', '#a: Searching for <b>x</b> & y'],
          ['status:item', 'unnamed first words: claude: reading'],
          ['status:item', '#e0: claude: step 0'],
          ['status:item', '#e1: claude: step 1'],
          ['status:item', '#e2: claude: step 2'],
          ['status:item', '#e3: claude: step 3'],
          ['status:item', '#e4: claude: step 4'],
          ['line', 'watching all items'],
        ],
        'and 2 more',
        ['stop', 'stop'],
      ])
    // status task while expanded: 1000/1000, skips DOM writes when unchanged, keeps all rows
    // (and picks up a new busy item without recapping), rewrites in place when changed
    const firstTask = own.tasks.status
    const entryNode = firstMenu.children[0]
    const lineNode = firstMenu.children.at(-1)
    const initialStatusNodes = firstMenu.children.filter(c => c.dataset.vaultStatus)
    log.length = 0
    const idleTick = firstTask?.fn()
    const unchanged = [idleTick, [...log], firstMenu.children.filter(c => c.dataset.vaultStatus).every((n, i) => n === initialStatusNodes[i])]
    // one row's words change: that row and every other keep their elements (a press on a row is
    // not lost to another row's update between the press and its release)
    const steady = rA.status
    rA.status = 'step 1b'
    firstTask?.fn()
    const kept = firstMenu.children.filter(c => c.dataset.vaultStatus)
    check('status rows controller: while expanded, a row whose words change keeps its element, as does every other row, and nothing is added to the menu or taken from it',
      [kept.length, kept.every((n, i) => n === initialStatusNodes[i]), kept.map(n => n.textContent).slice(0, 2), [...log]],
      [8, true, ['#b: claude: editing', '#a: step 1b'], []])
    const rE5 = make_rec('st-e5', '#e5', { acting: 'claude: step 5' })
    win.__items = [rA, rB, rU, ...extra, rE5]
    firstTask?.fn()
    const expandedWithNinth = firstMenu.children.filter(c => c.dataset.vaultStatus).map(c => [c.dataset.vaultStatus, c.textContent])
    win.__items = [rA, rB, rU, ...extra]
    rA.status = steady
    firstTask?.fn()
    // clicking an expanded row (#e4, previously behind `and 2 more`) closes and selects it;
    // reopening starts back at six rows plus `and 2 more`
    const evEighth = firstMenu.children.find(c => c.textContent == '#e4: claude: step 4')?.fire('click')
    const afterEighth = [parts('menu').length, evEighth?.prevented, evEighth?.stopped, selected.at(-1)]
    if (!parts('menu').length) spark.fire('click')
    const cappedAgain = menu().children.filter(c => c.dataset.vaultStatus).map(c => [c.dataset.vaultStatus, c.textContent])
    check('status rows controller: expanded ticks stay uncapped, clicking a revealed row closes and selects it, and reopening resets to six rows plus the count',
      [expandedWithNinth.length, expandedWithNinth.at(-1), afterEighth, cappedAgain.length, cappedAgain.at(-1)],
      [9, ['item', '#e5: claude: step 5'], [0, 1, 1, ['st-e4', { silent: true }]], 7, ['more', 'and 2 more']])
    const secondMenu = menu()
    const secondTask = own.tasks.status
    const secondEntry = secondMenu.children[0]
    const secondLine = secondMenu.children.at(-1)
    rB.acting = 'claude: writing reply'
    win.__items = [rA, rB]
    log.length = 0
    const changedTick = secondTask?.fn()
    const updated = [changedTick, menu() === secondMenu, secondMenu.children[0] === secondEntry, secondMenu.children.at(-1) === secondLine, menu_view()]
    spark.fire('click')
    const closedTick = secondTask?.fn()
    check('status rows controller: status task is dispatched with 1000/1000, skips DOM when unchanged, rewrites in place when changed leaving menu/entries/lines untouched, and returns null once closed',
      [firstTask?.delay, firstTask?.repeat, unchanged, updated, closedTick],
      [
        1000,
        1000,
        [undefined, [], true],
        [
          undefined,
          true,
          true,
          true,
          [
            ['entry:stop', 'Stop Watching'],
            ['status:target', '#b: claude: writing reply'],
            ['status:item', '#a: Searching for <b>x</b> & y'],
            ['line', 'watching all items'],
          ],
        ],
        null,
      ])
    // reopening the menu gets status rows and a fresh status task; old task still returns null
    spark.fire('click')
    const reopenedTask = own.tasks.status
    const reopenedMenu = menu()
    const oldStillNull = firstTask?.fn()
    rA.status = 'step 2'
    reopenedTask?.fn()
    const reopenedView = menu_view()
    spark.fire('click')
    check('status rows controller: reopening the menu draws status rows and dispatches a fresh status task; the prior task returns null and the new task ends on close',
      [!!reopenedTask && reopenedTask !== firstTask, reopenedTask?.delay, reopenedTask?.repeat, oldStillNull, parts('menu').length, reopenedMenu !== firstMenu, reopenedView, reopenedTask?.fn()],
      [
        true,
        1000,
        1000,
        null,
        0,
        true,
        [
          ['entry:stop', 'Stop Watching'],
          ['status:target', '#b: claude: writing reply'],
          ['status:item', '#a: step 2'],
          ['line', 'watching all items'],
        ],
        null,
      ])
    // without window.__items, and with nothing running or marked: menu is exactly as before;
    // also when a status arrives and then clears while the menu stays open (with no watched lines too)
    delete win.__items
    spark.fire('click')
    const withoutArray = menu_view()
    spark.fire('click')
    win.__items = [rIdle, make_rec('st-idle2', '#idle2', { target: true })]
    spark.fire('click')
    const nothingBusy = menu_view()
    win.__items = [rIdle, rA]
    own.tasks.status?.fn()
    const arrivedOpen = menu_view()
    win.__items = [rIdle]
    own.tasks.status?.fn()
    const clearedOpen = menu_view()
    spark.fire('click')
    own.store._bridge.watcher = { ...watching }
    s1('_on_global_store_change(_this.id)')
    win.__items = [rA]
    spark.fire('click')
    const noWatchedLines = menu_view()
    spark.fire('click')
    delete win.__items
    check('status rows controller: without window.__items, or with nothing running or marked, the menu has no status row and is exactly as before; status arriving and clearing while open updates in place, and without watched lines status rows append after entries',
      [withoutArray, nothingBusy, arrivedOpen, clearedOpen, noWatchedLines],
      [
        [['entry:stop', 'Stop Watching'], ['line', 'watching all items']],
        [['entry:stop', 'Stop Watching'], ['line', 'watching all items']],
        [['entry:stop', 'Stop Watching'], ['status:item', '#a: step 2'], ['line', 'watching all items']],
        [['entry:stop', 'Stop Watching'], ['line', 'watching all items']],
        [['entry:stop', 'Stop Watching'], ['status:item', '#a: step 2']],
      ])
    own.tasks.sparkle._on_cancel?.()
    check('status rows controller: cleanup leaves no sparkle on the page', [parts('node').length, '_vault_sparkle' in win], [0, false])
  }
  // ---- an agent's marks (vault lib/mindpage_marks.py): what the bridge lists as
  // `_bridge.watcher.marks`, read by shape; which items show a mark; this tab's running
  // references and whose words the items' rings say; the sparkle's pulse and words while a
  // mark stands; and the controller applying them at a store change, while the bridge is
  // fresh, for the page's #vault alone, saying so on the window after each application, and
  // giving every reference back at its end, its item deleted or not
  {
    const A = watching.name
    const acts = watcher => { ctx.__watcher = watcher; return vm.runInContext('vault_agent_marks(__watcher)', ctx) }
    const act = (id, what = 'writing', name = A) => ({ id, name, what })
    check('marks: the entries of the bridge\'s shapes are read, an item once, within the bound; anything else is none',
      [acts({ marks: [act('a1'), { ...act('b1', 'splitting it'), more: 1 }, act('a1', 'editing'), act('no id!'), act('c1', 'WRITING'), act('d1', 'writing', ''), act('e1', 'x'.repeat(49)), act('f1', 'writing', 'né'), act('g1', 'writing', 'the "agent"'), { id: 'h1' }, null, 'i1'] }),
        acts({ marks: Array.from({ length: 40 }, (_, n) => act('i' + n)) }).length, acts(null), acts({}), acts({ marks: 'a1' })],
      [[act('a1'), act('b1', 'splitting it')], 32, [], [], []])
    // the page's items: an item's own id, and the saved id a mark names (the app's lookup finds
    // an item held under a temporary id by its saved one). Marks write `item.acting` and leave
    // `running`, `status` and `progress` untouched
    const made = (id, saved = id, deps = []) => {
      const item = new FakeItem('#m/' + id, 0, '', [], deps)
      Object.assign(item, { id, saved_id: saved })
      items[saved] = item
      return (items[id] = item)
    }
    const [m1, m2, m3] = [made('m1'), made('m2'), made('tmp-9', 'm3')]
    const held = Object.create(null)
    // one look at the marks listed
    const apply = listed => {
      Object.assign(ctx, { __listed: listed, __held: held })
      vm.runInContext('vault_mark_acting(__listed, __held)', ctx)
      return [[m1.acting, m2.acting, m3.acting], [m1.count, m2.count, m3.count], Object.keys(held)]
    }
    const words = what => `${A}: ${what}`
    const first = [act('m1', 'answering'), act('m3', "it's"), act('zz'), act('tmp-9')]
    check('marks: a listed mark sets acting to its escaped words by the saved id alone and takes no running reference (an item this tab holds under a temporary id is reached, the temporary id names nothing, an item that is not here takes nothing)',
      [apply(first), apply(first)[0], [m1.status, m3.status]], [[[words('answering'), '', words('it&#39;s')], [0, 0, 0], ['m1', 'tmp-9']], [words('answering'), '', words('it&#39;s')], [null, null]])
    const both = [act('m1', 'editing'), act('m2')]
    check('marks: other words replace acting in place; a mark that ended clears acting and leaves held',
      apply(both), [[words('editing'), words('writing'), ''], [0, 0, 0], ['m1', 'm2']])
    // every item shows its mark now: runnable items and chats alike, without touching `running`
    const [runs, chat] = [made('r1'), made('c1', 'c1', ['chat-root'])]
    runs.runs = ['```js_input\n1\n```']
    const all_marked = apply([...both, act('r1', 'editing'), act('c1', 'answering')])
    check('marks: runnable items and chats show acting marks too, with running false',
      [[runs.acting, chat.acting], [runs.count, chat.count], all_marked[2], apply(both)[2], [runs.acting, chat.acting]],
      [[words('editing'), words('answering')], [0, 0], ['m1', 'm2', 'r1', 'c1'], ['m1', 'm2'], ['', '']])
    // a running item keeps its running count, status and progress untouched under a mark and after it
    m2.running = true
    Object.assign(m2, { status: 'Reading file x', progress: 0.4 })
    apply(both)
    const beside_own_run = [m2.acting, m2.count, m2.status, m2.progress]
    apply([both[0]])
    check('marks: a running item keeps its running count, status and progress untouched while marked and when unmarked',
      [beside_own_run, [m2.acting, m2.count, m2.status, m2.progress]],
      [[words('writing'), 1, 'Reading file x', 0.4], ['', 1, 'Reading file x', 0.4]])
    m2.running = false
    Object.assign(m2, { status: '', progress: 0 })
    // an older app build without `_Item.acting` (frozen item, no acting accessor): shows no ring and breaks nothing
    const legacy = Object.freeze({ id: 'old1', saved_id: 'old1', running: false, status: null })
    items.old1 = legacy
    const legacy_held = Object.create(null)
    Object.assign(ctx, { __listed: [act('old1', 'editing')], __held: legacy_held })
    vm.runInContext('vault_mark_acting(__listed, __held)', ctx)
    check('marks: an app without the acting accessor shows no ring, records nothing, and does not throw',
      ['acting' in legacy, Object.keys(legacy_held)], [false, []])
    delete items.old1
    // an id that names a property every object inherits, with a record that HAS a prototype (the
    // code's own has none, below): membership is by the record's own keys
    const named = made('constructor')
    const proto = {}
    const again = listed => { Object.assign(ctx, { __listed: listed, __held: proto }); vm.runInContext('vault_mark_acting(__listed, __held)', ctx); return named.acting }
    check('marks: an item whose id every object carries as a property is an item like any other: acting is set and cleared',
      [again([act('constructor')]), again([act('constructor')]), Object.keys(proto), again([])], [words('writing'), words('writing'), ['constructor'], ''])
    delete items.m1
    check('marks: a marked item that was deleted is forgotten cleanly', apply([])[2], [])
    const marked = (marks, more = {}) => state(listed({ ...watching, ...more, marks }), fresh)
    check('marks: the sparkle pulses under its watcher while a mark stands and says who is at work on how many items; an answer\'s words come first; with no mark of those shapes it is as it was',
      [marked([act('a1')]), marked([act('a1'), act('b1', 'editing', 'codex'), act('c1')]).title, marked([act('a1')], { state: 'answering' }).title, marked([]), marked([act('no id!')])],
      [{ ...shown, busy: true, title: A + ' is working on 1 item' }, A + ' and codex are working on 3 items', A + ' is answering', shown, shown])
    check('marks: with nobody watching the offer is as it was', state(listed({ state: 'none', marks: [act('a1')] }), fresh), offer)
    // the controller: the page's #vault with a store of its own; `said` is its word on the window
    // after an application of the marks (for the #todoer item, which holds an alert by its list)
    const said = []
    win.dispatchEvent = event => void said.push(event.type)
    const page_event = { Event: class { constructor(type) { this.type = type } } }
    const acting = { store: { _bridge: { host: 'test-host', watcher: { ...watching, marks: [act('m2', 'answering')] } } }, tasks: {} }
    const a1 = evaluation(1, 'vault2-id', acting, page_event)
    const kept = code => JSON.parse(JSON.stringify(a1(code)))
    const applied = () => JSON.parse(JSON.stringify(win._vault_sparkle?.acts ?? null))
    a1('_on_welcome()')
    const spark = parts('node')[0]
    check('marks: the page\'s welcome puts acting on the marked item (without running) and the sparkle pulses; the controller keeps the list it applied and says so once; this tab\'s record has no prototype',
      [m2.count, m2.acting, spark.classes.has('answering'), spark.title, kept('Object.keys(_this.store._vault_acting)'), applied(), said, a1('Object.getPrototypeOf(_this.store._vault_acting)')],
      [0, words('answering'), true, A + ' is working on 1 item', ['m2'], [act('m2', 'answering')], ['vault-agent-marks'], null])
    acting.store._bridge.watcher.marks = [act('m2', 'answering'), act('n9')]
    a1('_on_global_store_change(_this.id)')
    const before = [m2.acting, kept('Object.keys(_this.store._vault_acting)'), applied().map(mark => mark.id), said.length]
    const n9 = made('n9')
    a1("_on_item_change('n9', '#m/n9', '', false, true, false)")
    check('marks: an item marked before it is created is in the controller\'s list from the listing\'s delivery, and takes its acting mark when it arrives (nothing ended, so no word)', [before, n9.count, n9.acting, spark.title, said.length],
      [[words('answering'), ['m2'], ['m2', 'n9'], 2], 0, words('writing'), A + ' is working on 2 items', 2])
    // listed run and agent mark are independent at store deliveries: delisting the run clears its
    // status without waiting on the mark, and ending both in one delivery leaves nothing behind
    const listing = acting.store._bridge
    const [marks_then, ended_marks] = [listing.watcher.marks, [act('n9')]]
    const shown_for = () => kept('Object.keys(_this.store._vault_shown ?? {})')
    listing.runs = { r1: { item: 'm2', persona: 'p', started: T, status: 'Reading file x' } }
    a1('_on_global_store_change(_this.id)')
    const listed_run = [m2.count, m2.status, m2.acting, shown_for()]
    delete listing.runs
    a1('_on_global_store_change(_this.id)')
    const run_delisted = [m2.count, m2.status, m2.acting, shown_for()]
    listing.runs = { r1: { item: 'm2', persona: 'p', started: T, status: 'Reading file y' } }
    a1('_on_global_store_change(_this.id)')
    delete listing.runs
    listing.watcher.marks = ended_marks
    a1('_on_global_store_change(_this.id)')
    const both_ended = [m2.count, m2.status, m2.progress, m2.acting, shown_for()]
    Object.assign(listing, { runs: { r1: { item: 'm2', persona: 'p', started: T, status: 'Reading file z' } } }).watcher.marks = marks_then
    a1('_on_global_store_change(_this.id)')
    m2.running = true
    Object.assign(m2, { status: 'independent step', progress: 0.74 })
    delete listing.runs
    listing.watcher.marks = ended_marks
    a1('_on_global_store_change(_this.id)')
    check('marks: listed runs and agent marks do not interfere: delisting a run clears its status while acting stays, ending both in one delivery clears both, and an independent writer keeps its status and progress',
      [listed_run, run_delisted, both_ended, [m2.count, m2.status, m2.progress, m2.acting]],
      [[1, 'Reading file x', words('answering'), ['m2']], [0, '', words('answering'), []], [0, '', 0, '', []], [1, 'independent step', 0.74, '']])
    m2.running = false
    Object.assign(m2, { status: '', progress: 0 })
    listing.watcher.marks = marks_then
    a1('_on_global_store_change(_this.id)')
    const words_at_stale = said.length
    status._global_store._status.hosts = at(T - 4 * 60000)
    a1("_on_global_store_change('status-id')")
    const stale = [m2.acting, n9.acting, kept('Object.keys(_this.store._vault_acting)'), applied(), said.length - words_at_stale]
    status._global_store._status.hosts = fresh
    a1("_on_global_store_change('status-id')")
    check('marks: a bridge that is not fresh shows none, acting cleared and the list empty, with the controller\'s word; fresh again, they are there again', [stale, m2.acting, n9.acting],
      [['', '', [], [], 1], words('answering'), words('writing')])
    delete acting.store._bridge.watcher.marks
    const words_before = said.length
    a1('_on_global_store_change(_this.id)')
    check('marks: a listing without them clears acting, says so, and the sparkle is the watcher\'s again', [m2.acting, n9.acting, said.length - words_before, spark.classes.has('answering'), spark.title], ['', '', 1, false, shown.title])
    acting.store._bridge.watcher.marks = [act('m2')]
    a1('_on_global_store_change(_this.id)')
    items['vault2-id'].name = '#vault_gone'
    a1('_on_focus()')
    check('marks: an item that is no longer the page\'s #vault clears its acting marks with its sparkle', [m2.acting, parts('node').length, kept('Object.keys(_this.store._vault_acting)')], ['', 0, []])
    items['vault2-id'].name = '#vault'
    // the controller's end with marks standing: an update of the item's code, then its deletion
    acting.store._bridge.watcher.marks = [act('m2'), act('n9')]
    a1('_on_focus()')
    const a2 = evaluation(2, 'vault2-id', acting, page_event)
    const words_at_update = said.length
    a2("_on_item_change('vault2-id', '#vault', '#vault', false, true, false)")
    check('marks: a controller that replaces another (an update of the item\'s code) clears and re-sets acting in one turn: the earlier one says so at its end, and when that hook returns the list is the marks again',
      [m2.acting, n9.acting, m2.count, n9.count, kept('Object.keys(_this.store._vault_acting)'), said.length - words_at_update, applied().map(mark => mark.id)], [words('writing'), words('writing'), 0, 0, [], 2, ['m2', 'n9']])
    n9.running = true // an independent run on that item
    n9.status = 'own run'
    const words_at_end = said.length
    acting.tasks.sparkle._on_cancel() // the item is deleted: the app cancels its task, and no hook of the item runs again
    const ended = [m2.acting, n9.acting, n9.count, n9.status, parts('node').length, JSON.parse(JSON.stringify(a2('Object.keys(_this.store._vault_acting)'))), said.length - words_at_end]
    acting.tasks.sparkle._on_cancel()
    check('marks: the end of a controller whose item was deleted clears every acting mark, once, and says so: another holder\'s run and status stay untouched',
      [ended, m2.acting, n9.acting, n9.count], [['', '', 1, 'own run', 0, [], 1], '', '', 1])
    n9.running = false
    n9.status = ''
    delete win.dispatchEvent
  }
  // the command's transport: one retry at the same document id, then said
  ;(async () => {
    // ---- slice 6: the controller over the same fake page, for the page's #vault (vault2-id):
    // the offer and its click, the menu's entries and keys, this tab's start that the bridge
    // never names, and the close's dialog
    const modals = []
    win._modal = (content, options) => new Promise(resolve => modals.push({ content, options, resolve }))
    const settle = () => new Promise(resolve => setTimeout(resolve, 0))
    const bridge = current.store._bridge
    const hook = () => c1('_on_global_store_change(_this.id)')
    const item = (n = -1) => ({ ...sent.at(n)?.item, id: 'x' })
    const menu = () => parts('menu')[0]
    const offered = () => menu()?.children.map(button => button.dataset.vaultEntry) ?? null
    sent.length = 0
    delete bridge.watcher
    c1('_on_focus()')
    const spark = parts('node')[0]
    check('sparkle: with nobody watching and a fresh bridge it is drawn dim, as the offer',
      [spark.hidden, spark.title, spark.classes.has('idle'), spark.classes.has('answering')], [false, offer.title, true, false])
    const keyed = spark.fire('keydown', { key: 'Enter' })
    check('sparkle: Enter on the offer starts nothing: it opens the menu, on the first start, and is not the app\'s key',
      [sent.length, offered(), page.activeElement?.dataset.vaultEntry, keyed.prevented, keyed.stopped], [0, ['claude', 'codex'], 'claude', 1, 1])
    const again = spark.fire('keydown', { key: 'Enter', repeat: true }) // held on the sparkle: the menu stays as it is
    check('sparkle: a held key\'s repeats on the sparkle toggle nothing', [parts('menu').length, sent.length, again.prevented, again.stopped], [1, 0, 1, 1])
    spark.fire('keydown', { key: ' ' })
    spark.fire('click')
    check('sparkle: a click on the offer starts nothing: it opens the menu, with the starts, none of them focused',
      [sent.length, offered(), page.activeElement === menu()], [0, ['claude', 'codex'], true])
    menu().children[0].fire('click')
    const first = sent[0]?.item
    check('sparkle: Start Claude Watcher sends one start, with the bridge\'s heartbeat as the page has it, and the keyboard is the page\'s after it',
      [sent.length, sent[0]?.name == 'watch_command_' + first?.id, /^[0-9a-f]{16}$/.test(first?.id), item(0), sent[0]?.id, parts('menu').length, page.activeElement === null],
      [1, true, true, { id: 'x', kind: 'start', agent: 'claude', seen: SEEN, at: T }, null, 0, true])
    check('sparkle: and shows it as starting at once, dim and pulsing', [spark.title, spark.classes.has('answering'), spark.classes.has('idle')], [starting.title, true, true])
    spark.fire('click')
    check('sparkle: while it starts a click sends no second start: the menu\'s one entry is the cancel', [sent.length, menu()?.children.map(button => button.textContent)], [1, ['Cancel Start']])
    status._global_store._status.hosts = at(T - 4 * 60000)
    c1("_on_global_store_change('status-id')")
    check('sparkle: a bridge that goes stale takes the open menu and the sparkle with it', [parts('menu').length, spark.hidden], [0, true])
    status._global_store._status.hosts = fresh
    c1("_on_global_store_change('status-id')")
    spark.fire('click')
    bridge.watcher = { state: 'none', start: { id: first.id, agent: 'claude', at: TOOK, state: 'starting', tab: true, jump: JUMP } }
    hook()
    check('sparkle: a start under way hangs its tab on the element too', spark.dataset.vaultJump, JSON.stringify(JUMP))
    check('sparkle: the bridge naming the start keeps it shown, its menu open, and ends this tab\'s own mark', [spark.title, parts('menu').length, win._vault_sparkle.marks.started], [starting.title, 1, null])
    status._global_store._status.hosts = at(T - 5000) // the bridge's heartbeat moves on while the menu is open
    c1("_on_global_store_change('status-id')")
    menu().children[0].fire('click')
    check('sparkle: Cancel Start names the start the menu showed, with the heartbeat the page has when it is sent, and shows on it',
      [item(), sent.length, spark.title, parts('menu').length], [{ id: 'x', kind: 'cancel', start: first.id, seen: T - 5000, at: T }, 2, 'Cancelling the start', 0])
    status._global_store._status.hosts = fresh
    bridge.watcher.start = { ...bridge.watcher.start, state: 'unknown', note: 'no watcher appeared' }
    hook()
    spark.fire('click')
    check('sparkle: after an outcome that is not known a click starts nothing: it opens the menu, with the starts and the cancel, none of them focused; and no tab hangs on the element',
      [sent.length, spark.title, offered(), spark.classes.has('answering'), page.activeElement === menu(), 'vaultJump' in spark.dataset], [2, "A start's outcome is unknown: no watcher appeared", ['claude', 'codex', 'cancel'], false, true, false])
    const idle = ['Enter', ' '].map(key => menu().fire('keydown', { key }))
    check('sparkle: with no entry focused Enter and Space act on nothing, and are the menu\'s all the same (Space would scroll the page)',
      [sent.length, parts('menu').length, idle.map(e => [e.prevented, e.stopped])], [2, 1, [[1, 1], [1, 1]]])
    const focus = () => (page.activeElement === menu() ? null : page.activeElement?.dataset.vaultEntry)
    const walk = key => { menu().fire('keydown', { key }); return focus() }
    const point = (n, type = 'pointermove') => { menu().children[n].fire(type); return focus() }
    const leave = pointerType => { menu().fire('pointerleave', { pointerType }); return focus() }
    check('sparkle: with no entry focused the arrows start at the menu\'s ends, and they move through it around them',
      [walk('ArrowDown'), leave('mouse'), walk('ArrowUp'), walk('ArrowUp'), walk('ArrowDown'), walk('ArrowDown')], ['claude', null, 'cancel', 'codex', 'cancel', 'claude'])
    check('sparkle: one entry has the focus, which is the highlight: a pointer over an entry or pressed on it takes it there, an arrow moves it on, and a mouse that leaves the menu leaves no entry with it (a touch that leaves does)',
      [point(1), point(2, 'pointerdown'), walk('ArrowUp'), leave('touch'), leave('mouse'), walk('ArrowDown'), walk('ArrowDown')], ['codex', 'cancel', 'codex', 'codex', null, 'claude', 'codex'])
    spark.focus()
    menu().fire('pointerleave', { pointerType: 'mouse' })
    check('sparkle: a mouse that leaves the menu takes the focus from an entry alone, not from the sparkle', page.activeElement === spark, true)
    menu().children[1].focus()
    const repeated = menu().fire('keydown', { key: 'Enter', repeat: true }) // a held key: the app's it is not, and it acts on nothing
    check('sparkle: a held key\'s repeats act on no entry', [sent.length, parts('menu').length, repeated.prevented, repeated.stopped], [2, 1, 1, 1])
    const chosen = menu().fire('keydown', { key: 'Enter' })
    const second = sent[2]?.item
    check('sparkle: Enter acts on the entry that has the focus, and a menu a pointer opened gives the focus up after it',
      [item(), chosen.prevented, parts('menu').length, parts('backdrop').length, spark.title, page.activeElement === null], [{ id: 'x', kind: 'start', agent: 'codex', seen: SEEN, at: T }, 1, 0, 0, starting.title, true])
    // review 29, B2: the bridge never names this start, and what it says of the earlier one is no word on it
    clock.now = T + 31000
    status._global_store._status.hosts = at(clock.now - 1000)
    current.tasks.sparkle.fn()
    spark.fire('click')
    check('sparkle: a start the bridge never named is NOT CONFIRMED after half a minute, and a click opens the menu',
      [spark.title, spark.classes.has('answering'), sent.length, offered()], ['The bridge did not confirm the start: open the menu to start again', false, 3, ['claude', 'codex', 'cancel']])
    menu().children[2].fire('click')
    check('sparkle: its cancel names that start and lets go of it here, and what shows is what the bridge says',
      [item(), win._vault_sparkle.marks.started, spark.title], [{ id: 'x', kind: 'cancel', start: second.id, seen: clock.now - 1000, at: clock.now }, null, "A start's outcome is unknown: no watcher appeared"])
    clock.now = T
    status._global_store._status.hosts = fresh
    win._vault_sparkle.marks.started = { id: 'mine-2', at: T } // a start of this tab's, while the bridge has another under way
    bridge.watcher.start = { ...bridge.watcher.start, id: 'theirs-1', state: 'starting' }
    hook()
    spark.fire('click')
    menu().children[0].fire('click')
    check('sparkle: a cancel of the start the bridge shows names that one, and keeps this tab\'s own', [item(), win._vault_sparkle.marks.started?.id],
      [{ id: 'x', kind: 'cancel', start: 'theirs-1', seen: SEEN, at: T }, 'mine-2'])
    win._vault_sparkle.marks.started = null
    sent.pop()
    delete bridge.watcher
    hook()
    spark.fire('click', { shiftKey: true })
    check('sparkle: a shift-click is a click like any other: the menu, and nothing started', [sent.length, offered()], [4, ['claude', 'codex']])
    menu().children[1].fire('click')
    check('sparkle: Start Codex Watcher starts Codex', [item(), sent.length], [{ id: 'x', kind: 'start', agent: 'codex', seen: SEEN, at: T }, 5])
    // review 34, B1: an agent that watches hides this tab's unnamed start and is no word on it
    const third = sent.at(-1).item
    clock.now = T + 31000
    status._global_store._status.hosts = at(clock.now - 1000)
    bridge.watcher = { ...watching, tab: true } // Y, started elsewhere, takes the account
    hook()
    const masked = [spark.title, spark.classes.has('idle'), win._vault_sparkle.marks.started?.id === third.id]
    delete bridge.watcher // and leaves
    hook()
    spark.fire('click')
    check('sparkle: an agent that watches hides this tab\'s unnamed start and is no word on it: after that watch it is NOT CONFIRMED still, and a click starts nothing',
      [masked, spark.title, sent.length, offered()], [[shown.title, false, true], 'The bridge did not confirm the start: open the menu to start again', 5, ['claude', 'codex', 'cancel']])
    menu().children[2].fire('click')
    check('sparkle: and its cancel still names that start', [item(), win._vault_sparkle.marks.started], [{ id: 'x', kind: 'cancel', start: third.id, seen: clock.now - 1000, at: clock.now }, null])
    sent.pop()
    clock.now = T
    status._global_store._status.hosts = fresh
    hook()
    // the last watcher: the resume names the one the menu showed
    bridge.watcher = { state: 'none', last: { ...LAST } }
    hook()
    spark.fire('contextmenu')
    const resume = menu().children[2]
    bridge.watcher.last.key = 'k2' // another watcher became the last one, and the page has not looked yet
    resume.fire('click')
    check('sparkle: Resume Last Watcher names the watcher the menu showed', [resume.textContent, item(), sent.length], ['Resume Last Watcher (Codex)', { id: 'x', kind: 'resume', last: 'k1', seen: SEEN, at: T }, 6])
    win._vault_sparkle.marks.started = null
    hook()
    spark.fire('contextmenu')
    bridge.watcher.last = { ...LAST, key: 'k3' }
    hook()
    check('sparkle: a menu whose last watcher was replaced closes', [parts('menu').length, spark.title], [0, offer.title])
    // Close Agent Session: the app's dialog first, then the take the menu showed
    bridge.watcher = { ...watching, tab: true }
    hook()
    spark.fire('click')
    check('sparkle: a watcher in a herdr tab the bridge can close has its stop and its session\'s close', menu().children.map(button => button.textContent), ['Stop Watching', 'Close Agent Session'])
    menu().children[1].fire('click')
    await settle()
    check('sparkle: Close Agent Session asks first, in the app\'s own dialog, and sends nothing yet',
      [modals.length, modals[0]?.content, modals[0]?.options, sent.length, parts('menu').length, spark.title],
      [1, "Close claude-fable-5-2-max's session?<br><br>Its herdr tab closes, which ends the agent. Its conversation can be resumed.", { confirm: 'Close', cancel: 'Cancel' }, 6, 0, shown.title])
    bridge.watcher.took = 'a later take' // another watch took the account while the dialog is open
    status._global_store._status.hosts = at(T - 5000) // and the bridge's heartbeat moved on
    hook()
    modals[0].resolve(true)
    await settle()
    check('sparkle: the close names the take the menu showed, though another watch holds the account now, with the heartbeat the page has when it is sent',
      [item(), sent.length, spark.title], [{ id: 'x', kind: 'close', took: TOOK, seen: T - 5000, at: T }, 7, shown.title])
    status._global_store._status.hosts = fresh
    bridge.watcher.took = TOOK
    hook()
    check('sparkle: and shows on its own watch as closing', [spark.title, spark.classes.has('answering')], ["Closing claude-fable-5-2-max's session", true])
    for (const answer of [false, undefined]) { // cancelled, or closed some other way
      spark.fire('click')
      menu().children[1].fire('click')
      await settle()
      modals.at(-1).resolve(answer)
      await settle()
    }
    spark.fire('click')
    menu().children[1].fire('click')
    await settle()
    win._vault_sparkle.dispose()
    modals.at(-1).resolve(true)
    await settle()
    check('sparkle: a close that is not confirmed, or whose controller is gone, sends nothing',
      [modals.length, sent.length, parts('menu').length, parts('node').length], [4, 7, 0, 0])
    sent.length = 0
    writes.fail = 1
    const command = { id: 'c1', kind: 'stop', took: TOOK, at: 1 }
    ctx.__command = command
    Object.assign(ctx, { alert: m => alerts.push(m) })
    const ok = await vm.runInContext('vault_send_watch_command(__command)', ctx)
    await new Promise(resolve => setTimeout(resolve, 0))
    check('sparkle: a failed write is retried once at the same document id', [ok, sent.map(s => [s.name, s.item === command, s.id]), alerts], [true, [['watch_command_c1', true, null], ['watch_command_c1', true, 'doc-1']], []])
    sent.length = 0
    writes.fail = 2
    await vm.runInContext('vault_send_watch_command(__command)', ctx)
    await new Promise(resolve => setTimeout(resolve, 0))
    check('sparkle: a second failure is said, not retried again', [sent.length, alerts], [2, ["the watch's stop was not saved: offline"]])
    alerts.length = 0
    win._enqueue_hidden_document = async () => { throw new Error('enqueueHiddenDocument called on anonymous account') }
    check('sparkle: a command that cannot be prepared is said', [await vm.runInContext('vault_send_watch_command(__command)', ctx), alerts],
      [false, ['could not stop the watch: enqueueHiddenDocument called on anonymous account']])

    // ---- wake delay and poke (title, durations, watched tooltip, menu, feedback endings) ----
    const dtext = s => { ctx.__s = s; return vm.runInContext('vault_delay_text(__s)', ctx) }
    check('delay: duration forms are seconds below a minute, whole minutes when exact, seconds otherwise',
      [1, 3, 45, 59, 60, 61, 90, 120, 300, 600].map(dtext),
      ['1s', '3s', '45s', '59s', '1m', '61s', '90s', '2m', '5m', '10m'])
    const dval = v => { ctx.__v = v; return vm.runInContext('vault_delay(__v)', ctx) }
    check('delay: invalid values are ignored',
      [0, -1, 601, 3.5, '3', true, null, undefined, NaN].map(dval), Array(9).fill(null))

    const dRule = (delay, extra = {}) => ({ ...HEAD, tags: ['#todo'], ...(delay === undefined ? {} : { delay }), ...extra })
    check('delay: sparkle title shows watching delay for the watcher and omits it without one',
      [
        state(listed({ ...watching, follows: [dRule(3)] }), fresh).title,
        state(listed({ ...watching, follows: [dRule(120)] }), fresh).title,
        state(listed({ ...watching, follows: [dRule(15), dRule(90, { watch: 'map' })] }), fresh).title,
        state(listed({ ...watching, follows: [dRule(undefined)] }), fresh).title,
        state(listed({ ...watching, follows: [dRule(60, { name: 'other-agent' })] }), fresh).title,
      ],
      [
        'claude-fable-5-2-max is watching (3s delay)',
        'claude-fable-5-2-max is watching (2m delay)',
        'claude-fable-5-2-max is watching (90s delay)',
        'claude-fable-5-2-max is watching',
        'claude-fable-5-2-max is watching',
      ])
    check('delay: Poke entry is shown while any named rule carries a delay and absent otherwise',
      [
        entries(state(listed({ ...watching, follows: [dRule(3)] }), fresh)),
        entries(state(listed({ ...watching, follows: [dRule(undefined)] }), fresh)),
        entries(state(listed({ ...watching, follows: [dRule(60, { name: '' })] }), fresh)),
        entries(state(listed({ ...watching, follows: [dRule(60, { name: 'other-agent' })] }), fresh)),
        state(listed({ ...watching, follows: [dRule(60, { name: 'other-agent' })] }), fresh).poke,
        entries(state(listed({ state: 'none', follows: [dRule(60)] }), fresh)).slice(0, 2),
      ],
      [
        [['poke', 'Poke'], ['stop', 'Stop Watching']],
        [['stop', 'Stop Watching']],
        [['stop', 'Stop Watching']],
        [['poke', 'Poke'], ['stop', 'Stop Watching']],
        'other-agent',
        [['poke', 'Poke'], ['claude', 'Start Claude Watcher']],
      ])
    const outcomeOf = (mark, told, rules, atMs) => {
      ctx.__po = { mark, told, rules, atMs }
      return vm.runInContext('vault_poke_outcome(__po.mark, __po.told, __po.rules, __po.atMs)', ctx)
    }
    check('poke outcome: taken message confirms taker name and reports bridge delay at that moment (never hardcoded 3s)',
      [
        outcomeOf({ id: 'p1', who: 'claude-fable-5-2-max', at: T, confirmed: true }, { id: 'p1', written: true, taken: true, by: 'claude-fable-5-2-max' }, [dRule(3)], T + 1000).message,
        outcomeOf({ id: 'p1', who: 'claude-fable-5-2-max', at: T, confirmed: true }, { id: 'p1', written: true, taken: true, by: 'claude-fable-5-2-max' }, [dRule(120)], T + 1000).message,
        outcomeOf({ id: 'p1', who: 'claude-fable-5-2-max', at: T, confirmed: true }, { id: 'p1', written: true, taken: true, by: 'claude-fable-5-2-max' }, [dRule(undefined)], T + 1000).message,
        outcomeOf({ id: 'p1', who: 'claude-fable-5-2-max', at: T, confirmed: true }, { id: 'p1', written: true, taken: true, by: 'actual-taker' }, [dRule(120), dRule(3, { name: 'actual-taker' })], T + 1000).message,
      ],
      [
        'claude-fable-5-2-max took the poke (last reported delay 3s).',
        'claude-fable-5-2-max took the poke (last reported delay 2m).',
        'claude-fable-5-2-max took the poke.',
        'actual-taker took the poke (last reported delay 3s).',
      ])
    const sinceStr = new Date(SINCE).toLocaleString()
    check('delay: watched row tooltip says the delay when told and omits it otherwise',
      [titled(dRule(3)), titled(dRule(120)), titled(dRule(undefined)), titled({ more: ['1 more watch'], delay: 3 })],
      [
        `claude-fable-5-2-max follows #todo since ${sinceStr} (3s delay)`,
        `claude-fable-5-2-max follows #todo since ${sinceStr} (2m delay)`,
        `claude-fable-5-2-max follows #todo since ${sinceStr}`,
        '',
      ])
    const mrows = (shownTitle, lines, bare) => {
      ctx.__args = { shownTitle, lines, bare }
      return vm.runInContext('vault_menu_rows(__args.shownTitle, __args.lines, __args.bare)', ctx)
    }
    check('delay: non-hover menu carries the delay on the watcher row and on each watched detail row',
      mrows('claude-fable-5-2-max is watching (3s delay)', [{ text: 'watching #todo (1 item)', title: titled(dRule(3)) }], true),
      [
        { text: 'claude-fable-5-2-max is watching (3s delay)', tip: 'sparkle' },
        { text: 'watching #todo (1 item)' },
        { text: `claude-fable-5-2-max follows #todo since ${sinceStr} (3s delay)`, tip: 'line' },
      ])

    // poke controller: click opens modal at once -> updated in place via _modal_update for all
    // three endings, or handles early dismissal (silent on taken, new modal on failure) + send error
    const modalMap = new Map()
    win._modal = (content, options) => {
      let resolve
      const promise = new Promise(r => { resolve = r })
      const entry = {
        content, options, open: true, updates: 0, promise,
        dismiss(val = true) { if (!entry.open) return; entry.open = false; resolve(val) },
      }
      modals.push(entry)
      modalMap.set(promise, entry)
      return promise
    }
    win._modal_update = (promise, content, options) => {
      const entry = modalMap.get(promise)
      if (!entry || !entry.open) throw new Error('invalid promise for modal update')
      entry.content = content
      entry.options = options
      entry.updates++
      return promise
    }
    win._modal_close = (promise, output) => {
      const entry = modalMap.get(promise)
      if (!entry || !entry.open) throw new Error('invalid promise for modal close')
      entry.dismiss(output)
      return promise
    }
    win._enqueue_hidden_document = async (name, cmd, retry_id) => {
      sent.push({ name, item: cmd, id: retry_id })
      const doc_id = retry_id ?? `doc-${sent.length}`
      return { id: doc_id, written: Promise.resolve() }
    }
    sent.length = 0
    modals.length = 0
    alerts.length = 0
    clock.now = T
    status._global_store._status.hosts = fresh
    bridge.watcher = { ...watching, follows: [dRule(120)] }
    hook()
    const pokeSpark = parts('node')[0]
    check('poke controller: sparkle title carries delay before poke',
      pokeSpark.title.split('\n')[0], 'claude-fable-5-2-max is watching (2m delay)')
    pokeSpark.fire('click')
    const pokeMenu = menu()
    check('poke controller: menu has Poke entry and watched row tooltip carries delay',
      [pokeMenu.children.filter(c => c.tag == 'button').map(b => b.textContent), pokeMenu.children.find(c => c.tag == 'div')?.title],
      [['Poke', 'Stop Watching'], `claude-fable-5-2-max follows #todo since ${sinceStr} (2m delay)`])

    // Ending 1: click opens modal immediately, bridge confirms, then wake takes it -> updated in place
    pokeMenu.children[0].fire('click')
    await settle()
    const p1 = sent.at(-1)
    check('poke controller: click opens modal at once saying Poking, sends named command, and pulses',
      [p1.name, p1.item.kind, p1.item.name, p1.item.seen, p1.item.at, pokeSpark.title.split('\n')[0], pokeSpark.classes.has('answering'),
        !!current.tasks.poke, modals.length, modals[0]?.content, modals[0]?.options, modals[0]?.open],
      ['watch_command_' + p1.item.id, 'poke', 'claude-fable-5-2-max', SEEN, T, 'Poking claude-fable-5-2-max', true,
        true, 1, 'Poking claude-fable-5-2-max', { confirm: 'OK', background: 'confirm' }, true])
    clock.now = T + 2000
    status._global_store._status.hosts = at(clock.now - 1000)
    bridge.watcher = { ...watching, follows: [dRule(120)], poke: { id: p1.item.id, written: true, taken: false } }
    hook()
    check('poke controller: confirmed marker keeps pulsing and leaves Poking modal unchanged',
      [pokeSpark.title.split('\n')[0], pokeSpark.classes.has('answering'), modals.length, modals[0]?.content, modals[0]?.updates, win._vault_sparkle.marks.poking?.confirmed],
      ['Poking claude-fable-5-2-max', true, 1, 'Poking claude-fable-5-2-max', 0, true])
    clock.now = T + 3000
    bridge.watcher = { ...watching, follows: [dRule(3)], poke: { id: p1.item.id, written: true, taken: true, by: 'claude-fable-5-2-max' } }
    hook()
    check('poke controller: taken poke updates the open modal in place, stops pulsing, and ends poke task',
      [pokeSpark.title.split('\n')[0], pokeSpark.classes.has('answering'), modals.length, modals[0]?.updates, modals[0]?.content, modals[0]?.options, current.tasks.poke.fn()],
      ['claude-fable-5-2-max is watching (3s delay)', false, 1, 1,
        'claude-fable-5-2-max took the poke (last reported delay 3s).',
        { confirm: 'OK', background: 'confirm' }, null])
    modals[0].dismiss()
    await settle()
    hook()
    check('poke controller: taken modal does not repeat on later ticks', modals.length, 1)

    // Ending 2: no marker confirmed within 10 seconds -> updates open modal in place
    modals.length = 0
    clock.now = T + 50000
    status._global_store._status.hosts = at(clock.now - 1000)
    bridge.watcher = { ...watching, follows: [dRule(120)] }
    hook()
    pokeSpark.fire('click')
    menu().children[0].fire('click')
    await settle()
    clock.now = T + 59999
    current.tasks.poke.fn()
    const before10 = [modals.length, modals[0]?.content, modals[0]?.updates, pokeSpark.title.split('\n')[0], pokeSpark.classes.has('answering')]
    clock.now = T + 60000
    current.tasks.poke.fn()
    check('poke controller: unconfirmed poke waits until 10s then updates open modal in place',
      [before10, modals.length, modals[0]?.updates, modals[0]?.content, modals[0]?.options, pokeSpark.classes.has('answering'), current.tasks.poke.fn()],
      [[1, 'Poking claude-fable-5-2-max', 0, 'Poking claude-fable-5-2-max', true], 1, 1,
        'The bridge did not confirm the poke for claude-fable-5-2-max within 10 seconds.',
        { confirm: 'OK', background: 'confirm' }, false, null])
    modals[0].dismiss()
    await settle()

    // Ending 3: marker confirmed, no wake takes it within 20 seconds -> updates open modal with point 2 wording
    modals.length = 0
    clock.now = T + 100000
    status._global_store._status.hosts = at(clock.now - 1000)
    bridge.watcher = { ...watching, follows: [dRule(120)] }
    hook()
    pokeSpark.fire('click')
    menu().children[0].fire('click')
    await settle()
    const p3 = sent.at(-1).item
    clock.now = T + 101000
    bridge.watcher = { ...watching, follows: [dRule(120)], poke: { id: p3.id, written: true, taken: false } }
    hook()
    clock.now = T + 115000 // past 10s, before 20s: still waiting because bridge confirmed
    current.tasks.poke.fn()
    const at15 = [modals.length, modals[0]?.content, modals[0]?.updates, pokeSpark.classes.has('answering')]
    clock.now = T + 120000
    current.tasks.poke.fn()
    const NOT_WAITING = "The bridge recorded the poke for claude-fable-5-2-max. This page has not received a wake's acknowledgement."
    check('poke controller: confirmed poke waits past 10s until 20s then updates open modal with plain no-acknowledgement message',
      [at15, modals.length, modals[0]?.updates, modals[0]?.content, modals[0]?.options, pokeSpark.classes.has('answering'), current.tasks.poke.fn()],
      [[1, 'Poking claude-fable-5-2-max', 0, true], 1, 1, NOT_WAITING,
        { confirm: 'OK', background: 'confirm' }, false, null])
    modals[0].dismiss()
    await settle()

    // Dismissed before outcome: taken poke says nothing more
    modals.length = 0
    clock.now = T + 130000
    status._global_store._status.hosts = at(clock.now - 1000)
    bridge.watcher = { ...watching, follows: [dRule(120)] }
    hook()
    pokeSpark.fire('click')
    menu().children[0].fire('click')
    await settle()
    const p4 = sent.at(-1).item
    modals[0].dismiss()
    await settle()
    clock.now = T + 132000
    bridge.watcher = { ...watching, follows: [dRule(3)], poke: { id: p4.id, written: true, taken: true, by: 'claude-fable-5-2-max' } }
    hook()
    check('poke controller: dismissed before taken poke says nothing more and stops pulsing',
      [modals.length, modals[0]?.updates, pokeSpark.classes.has('answering'), pokeSpark.title.split('\n')[0]],
      [1, 0, false, 'claude-fable-5-2-max is watching (3s delay)'])

    // Dismissed before outcome: failure (10s unconfirmed and 20s not-waiting) opens a modal of its own
    modals.length = 0
    clock.now = T + 140000
    status._global_store._status.hosts = at(clock.now - 1000)
    bridge.watcher = { ...watching, follows: [dRule(120)] }
    hook()
    pokeSpark.fire('click')
    menu().children[0].fire('click')
    await settle()
    modals[0].dismiss()
    await settle()
    clock.now = T + 150000
    current.tasks.poke.fn()
    check('poke controller: dismissed before 10s timeout opens a new modal for the failure',
      [modals.length, modals[1]?.content, modals[1]?.options],
      [2, 'The bridge did not confirm the poke for claude-fable-5-2-max within 10 seconds.', { confirm: 'OK', background: 'confirm' }])
    modals[1].dismiss()
    await settle()

    modals.length = 0
    clock.now = T + 160000
    status._global_store._status.hosts = at(clock.now - 1000)
    bridge.watcher = { ...watching, follows: [dRule(120)] }
    hook()
    pokeSpark.fire('click')
    menu().children[0].fire('click')
    await settle()
    const p6 = sent.at(-1).item
    modals[0].dismiss()
    await settle()
    clock.now = T + 161000
    bridge.watcher = { ...watching, follows: [dRule(120)], poke: { id: p6.id, written: true, taken: false } }
    hook()
    clock.now = T + 180000
    current.tasks.poke.fn()
    check('poke controller: dismissed before 20s no-taker opens a new modal for the failure',
      [modals.length, modals[1]?.content, modals[1]?.options],
      [2, NOT_WAITING, { confirm: 'OK', background: 'confirm' }])
    modals[1].dismiss()
    await settle()

    // Another delayed agent (watcher has no delay): Poke names that agent in command and modal
    modals.length = 0
    clock.now = T + 185000
    status._global_store._status.hosts = at(clock.now - 1000)
    bridge.watcher = { ...watching, follows: [dRule(undefined), dRule(120, { watch: 'map', name: 'other-agent' })] }
    hook()
    pokeSpark.fire('click')
    menu().children[0].fire('click')
    await settle()
    const pOther = sent.at(-1).item
    const otherOpen = [pOther.name, modals[0]?.content]
    clock.now = T + 186000
    bridge.watcher = { ...watching, follows: [dRule(undefined), dRule(3, { watch: 'map', name: 'other-agent' })], poke: { id: pOther.id, written: true, taken: true, by: 'other-agent' } }
    hook()
    check('poke controller: Poke targets the named delayed agent in command and taken modal',
      [otherOpen, modals.length, modals[0]?.updates, modals[0]?.content],
      [['other-agent', 'Poking other-agent'], 1, 1, 'other-agent took the poke (last reported delay 3s).'])
    modals[0].dismiss()
    await settle()

    // A name within the bridge's bound of 64 code points but past 64 UTF-16 units (32 emoji and
    // a letter) is sent and acknowledged whole: cut at 64 units it would be another watcher's
    modals.length = 0
    clock.now = T + 187000
    status._global_store._status.hosts = at(clock.now - 1000)
    const LONG = '\u{1F331}'.repeat(32) + 'A'
    bridge.watcher = { ...watching, follows: [dRule(undefined), dRule(120, { watch: 'map', name: LONG })] }
    hook()
    pokeSpark.fire('click')
    menu().children[0].fire('click')
    await settle()
    const pLong = sent.at(-1).item
    clock.now = T + 188000
    bridge.watcher = { ...watching, follows: [dRule(undefined), dRule(3, { watch: 'map', name: LONG })], poke: { id: pLong.id, written: true, taken: true, by: LONG } }
    hook()
    check('poke controller: a watcher name of 33 code points in 65 UTF-16 units is sent and acknowledged whole',
      [pLong.name === LONG, pLong.name.length, modals[0]?.content === `${LONG} took the poke (last reported delay 3s).`],
      [true, 65, true])
    modals[0].dismiss()
    await settle()

    // Send failure closes the open Poking modal, alerts, and clears poking so no 10s timeout fires
    modals.length = 0
    alerts.length = 0
    win._enqueue_hidden_document = async () => { throw new Error('offline') }
    clock.now = T + 200000
    status._global_store._status.hosts = at(clock.now - 1000)
    bridge.watcher = { ...watching, follows: [dRule(120)] }
    hook()
    pokeSpark.fire('click')
    menu().children[0].fire('click')
    await settle()
    clock.now = T + 215000
    current.tasks.poke.fn()
    check('poke controller: send failure closes Poking modal, alerts, and leaves no pending poke timeout',
      [alerts, modals.length, modals[0]?.open, pokeSpark.classes.has('answering')],
      [['could not poke the watch: offline'], 1, false, false])

    // ---- item marks (window._set_item_marks + window._handleItemMarkClick) ----------------------
    // Pure helpers: tooltips for single/multiple watchers, with/without delay, same watcher on
    // several rules, unnamed watcher; and target selection matching the menu's Poke choice.
    const mark_title = rules => { ctx.__rules = follows({ follows: rules }); return vm.runInContext('vault_item_mark_title(__rules)', ctx) }
    const mark_target = (rules, active = null) => { ctx.__args = { rules: follows({ follows: rules }), active }; return vm.runInContext('vault_poke_target(__args.rules, __args.active)', ctx) }
    check('item marks: tooltip words each watcher like the sparkle title, collapses repeats by max delay, and appends click to poke only when pokable',
      [
        mark_title([{ ...HEAD, name: 'claude', tags: ['#t'], delay: 3 }]),
        mark_title([{ ...HEAD, name: 'claude', tags: ['#t'], delay: 120 }]),
        mark_title([{ ...HEAD, name: 'claude', tags: ['#t'] }]),
        mark_title([{ ...HEAD, name: '', tags: ['#t'] }]),
        mark_title([{ ...HEAD, name: '', tags: ['#t'], delay: 5 }]),
        mark_title([{ ...HEAD, name: 'claude', tags: ['#t'], delay: 3 }, { ...HEAD, watch: 'w2', name: 'claude', ids: ['t1'], delay: 120 }]),
        mark_title([{ ...HEAD, name: 'claude', tags: ['#t'] }, { ...HEAD, watch: 'w2', name: 'codex', ids: ['t1'], delay: 3 }]),
        mark_title([{ ...HEAD, name: 'claude', tags: ['#t'] }, { ...HEAD, watch: 'w2', name: 'codex', ids: ['t1'] }]),
        mark_title([{ ...HEAD, name: 'claude', tags: ['#t'], delay: 120 }, { ...HEAD, watch: 'w2', name: 'codex', ids: ['t1'], delay: 3 }]),
      ],
      [
        'claude is watching (3s delay)\nclick to poke',
        'claude is watching (2m delay)\nclick to poke',
        'claude is watching',
        'An agent is watching',
        'An agent is watching (5s delay)',
        'claude is watching (2m delay)\nclick to poke',
        'claude is watching\ncodex is watching (3s delay)\nclick to poke',
        'claude is watching\ncodex is watching',
        'claude is watching (2m delay)\ncodex is watching (3s delay)\nclick to poke',
      ])
    check('item marks: poke target picks the active watcher when delayed, else the first delayed named watcher, else null',
      [
        mark_target([{ ...HEAD, name: 'claude', tags: ['#t'], delay: 120 }, { ...HEAD, watch: 'w2', name: 'codex', tags: ['#t'], delay: 3 }], 'codex'),
        mark_target([{ ...HEAD, name: 'claude', tags: ['#t'], delay: 120 }, { ...HEAD, watch: 'w2', name: 'codex', tags: ['#t'], delay: 3 }], 'other'),
        mark_target([{ ...HEAD, name: 'claude', tags: ['#t'] }, { ...HEAD, watch: 'w2', name: 'codex', tags: ['#t'], delay: 3 }], 'claude'),
        mark_target([{ ...HEAD, name: 'claude', tags: ['#t'] }, { ...HEAD, watch: 'w2', name: 'codex', tags: ['#t'] }], 'claude'),
        mark_target([{ ...HEAD, name: '', tags: ['#t'], delay: 3 }], null),
      ],
      ['codex', 'claude', 'codex', null, null])

    // Controller integration: compare an older app (no _set_item_marks) vs a new app (with
    // _set_item_marks and _handleItemMarkClick, including late-mounted Item latch, dedup, clicks,
    // modals, multi-watcher selection, all-items watch, stale bridge and dispose)
    const imList = page_items.map(item => ({ ...item, tags_raw: [...item.tags_raw] }))
    const imFake = corpus(imList)
    const imRules = [
      { watch: 'by-id', name: 'agent-id', since: SINCE, ids: [BANK], delay: 3 },
      { watch: 'by-label', name: 'agent-label', since: SINCE, labels: ['#markets*'] },
      { watch: 'by-tag', name: 'agent-tag', since: SINCE, tags: ['#todo'], delay: 120 },
    ]
    const imRulesAll = [{ watch: 'sweep', name: 'agent-all', since: SINCE, all: true, delay: 60 }]

    // 1) Older app (no window._set_item_marks): stylesheet is character-for-character identical
    // to the released look for the same rules, and _handleItemMarkClick is untouched
    const oldStore = { _bridge: { host: 'test-host', watcher: { ...watching, follows: imRules } } }
    const oldOwn = { store: oldStore, tasks: {} }
    win._vault_sparkle?.dispose()
    delete win._set_item_marks
    delete win._handleItemMarkClick
    delete win._vault_item_mark_click
    clock.now = T + 250000
    status._global_store._status.hosts = at(clock.now - 1000)
    const oldEval = evaluation(30, 'vault2-id', oldOwn, {
      _items: imFake._items, _labels: imFake._labels, _item: imFake._item,
      performance: { now: () => 1000 },
    })
    oldEval('_on_focus()')
    oldOwn.tasks.watched.fn()
    const oldSheet = parts('watched')[0].textContent
    const expectedOldIds = ['c2', 'l1', 'l2', 'l3', 'l4', 'm1', 'm2', 't1', 't2', 'tmp-1', 'u1', 'w1']
    oldStore._bridge.watcher = { ...watching, follows: imRulesAll }
    oldEval('_on_global_store_change(_this.id)')
    const oldAllSheet = parts('watched')[0].textContent
    check('item marks: without window._set_item_marks the stylesheet is character-for-character as before for both rules and all items, and _handleItemMarkClick is untouched',
      [oldSheet, oldAllSheet, '_handleItemMarkClick' in win],
      [LOOK(expectedOldIds), SHEET(EVERY), false])
    win._vault_sparkle?.dispose()

    // 2) New app (with window._set_item_marks): one fixed stylesheet with no item ids, per-item
    // tooltips for ids/labels/tags and one string for all items, dedup on unchanged looks, and
    // click-to-poke via window._handleItemMarkClick
    const markCalls = []
    win._set_item_marks = marks =>
      markCalls.push(
        marks === null || typeof marks == 'string'
          ? marks
          : Array.isArray(marks)
            ? [marks[0], { ...marks[1] }]
            : { ...marks },
      )
    win._enqueue_hidden_document = async (name, item, id = null) => {
      sent.push({ name, item, id })
      return { id: id ?? 'doc-' + sent.length, written: Promise.resolve() }
    }
    const origCalls = []
    const appDefaultHandler = (id, e) => origCalls.push([id, e?.tag ?? null])
    // Normal load order: app route installs window._handleItemMarkClick beside window._set_item_marks
    // before #vault initializes
    win._handleItemMarkClick = appDefaultHandler
    delete win._vault_item_mark_click
    const newStore = { _bridge: { host: 'test-host', watcher: { ...watching, follows: imRules } } }
    const newOwn = { store: newStore, tasks: {} }
    clock.now = T + 260000
    status._global_store._status.hosts = at(clock.now - 1000)
    const newEval = evaluation(31, 'vault2-id', newOwn, {
      _items: imFake._items, _labels: imFake._labels, _item: imFake._item,
      performance: { now: () => 1000 },
    })
    newEval('_on_focus()')
    const wrappedAfterInit = typeof win._handleItemMarkClick == 'function' && win._handleItemMarkClick !== appDefaultHandler
    newOwn.tasks.watched.fn()
    const newSheet = parts('watched')[0].textContent
    const sentMap = markCalls.at(-1)
    check('item marks: with window._set_item_marks, sends per-item tooltips for id/label/tag rules and writes one fixed stylesheet with no item ids',
      [
        wrappedAfterInit,
        markCalls.length,
        Object.keys(sentMap).sort(),
        sentMap['tmp-1'], // id rule (3s delay) alone
        sentMap['m1'], // label rule (no delay) alone
        sentMap['t1'], // tag rule (120s delay) alone
        /data-item-id/.test(newSheet),
        newSheet.includes('.container.item-marked { --item-mark-room: 18px }'),
        newSheet.includes('.item-menu > .button.index > .item-mark'),
        newSheet.includes('.edit-menu > .item-mark'),
      ],
      [
        true,
        1,
        expectedOldIds,
        'agent-id is watching (3s delay)\nclick to poke',
        'agent-label is watching',
        'agent-tag is watching (2m delay)\nclick to poke',
        false,
        true,
        true,
        true,
      ])

    // Same look again: does NOT call window._set_item_marks again
    newEval("_on_item_change('t1', '#todo', '#todo', false, false, false)")
    newOwn.tasks.watched.fn()
    check('item marks: a look that finds the same marks does not call window._set_item_marks again', markCalls.length, 1)

    // Multiple watchers on the same item: m1 gains #todo -> watched by agent-label (no delay) and
    // agent-tag (2m delay); also add a second delayed watcher matching t1 (active watcher wins!)
    const imM1 = imList.find(item => item.id == 'm1')
    imM1.tags_raw.push('#todo')
    newStore._bridge.watcher = {
      ...watching,
      name: 'agent-active',
      follows: [
        ...imRules,
        { watch: 'active-todo', name: 'agent-active', since: SINCE, tags: ['#todo'], delay: 15 },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    newOwn.tasks.watched.fn()
    const multiMap = markCalls.at(-1)
    check('item marks: multiple watchers on one item produce one line each and click to poke when any has a delay',
      [markCalls.length, multiMap['m1'], multiMap['m2'], multiMap['t1']],
      [
        2,
        'agent-label is watching\nagent-tag is watching (2m delay)\nagent-active is watching (15s delay)\nclick to poke',
        'agent-label is watching',
        'agent-tag is watching (2m delay)\nagent-active is watching (15s delay)\nclick to poke',
      ])

    // Click on item watched ONLY without delay (m2): does nothing (no command, no modal, no orig)
    modals.length = 0
    const sentBefore = sent.length
    win._handleItemMarkClick('m2', { tag: 'click-m2' })
    await settle()
    check('item marks: click on an item whose watchers have no delay does nothing',
      [sent.length - sentBefore, modals.length, origCalls.length], [0, 0, 0])

    // Click on an unmarked item delegates to prior window._handleItemMarkClick
    win._handleItemMarkClick('h1', { tag: 'unmarked' })
    check('item marks: click on an unmarked item forwards to the prior handler', origCalls, [['h1', 'unmarked']])

    // Click on item watched by agent-id (3s delay, NOT the active account watcher): pokes agent-id,
    // opens modal at once, pulses sparkle, and updates the same modal in place when taken
    const imSpark = parts('node')[0]
    win._handleItemMarkClick('tmp-1', { tag: 'click-tmp1' })
    await settle()
    const pokeIdItem = sent.at(-1).item
    const openBeforeTake = [
      sent.length - sentBefore,
      pokeIdItem.kind,
      pokeIdItem.name,
      pokeIdItem.seen,
      modals.length,
      modals[0]?.content,
      modals[0]?.options,
      imSpark.classes.has('answering'),
      imSpark.title.split('\n')[0],
    ]
    clock.now = T + 261000
    newStore._bridge.watcher = {
      ...newStore._bridge.watcher,
      poke: { id: pokeIdItem.id, written: true, taken: true, by: 'agent-id' },
    }
    newEval('_on_global_store_change(_this.id)')
    check('item marks: click pokes the item watcher with the same command, immediate modal, pulse and in-place outcome update',
      [openBeforeTake, modals.length, modals[0]?.updates, modals[0]?.content, imSpark.classes.has('answering')],
      [
        [1, 'poke', 'agent-id', clock.now - 2000, 1, 'Poking agent-id', { confirm: 'OK', background: 'confirm' }, true, 'Poking agent-id'],
        1,
        1,
        'agent-id took the poke (last reported delay 3s).',
        false,
      ])
    modals[0].dismiss()
    await settle()

    // Click on item watched by BOTH agent-tag (120s) and agent-active (15s, the active account
    // watcher): chooses agent-active, matching the menu's Poke choice among those watchers
    modals.length = 0
    win._handleItemMarkClick('t1', { tag: 'click-t1' })
    await settle()
    check('item marks: with several watchers on an item, click pokes the one the menu Poke chooses among them (active watcher first)',
      [sent.at(-1).item.name, modals[0]?.content], ['agent-active', 'Poking agent-active'])
    modals[0].dismiss()
    await settle()

    // With nobody actively watching the account, click on t1 picks the first delayed watcher (agent-tag)
    modals.length = 0
    newStore._bridge.watcher = {
      state: 'none',
      follows: [
        ...imRules,
        { watch: 'active-todo', name: 'agent-active', since: SINCE, tags: ['#todo'], delay: 15 },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    newOwn.tasks.watched.fn()
    win._handleItemMarkClick('t1', { tag: 'click-t1-none' })
    await settle()
    check('item marks: when no account watcher is active, click pokes the first delayed watcher of that item',
      [sent.at(-1).item.name, modals[0]?.content], ['agent-tag', 'Poking agent-tag'])
    modals[0].dismiss()
    await settle()

    // Pure watch of all items alone: passes one string to window._set_item_marks without reading
    // items, dedups unchanged pure-all rules, and clicking any item pokes that watcher
    modals.length = 0
    const itemsBeforeAll = imFake.calls.items
    newStore._bridge.watcher = { ...watching, follows: imRulesAll }
    newEval('_on_global_store_change(_this.id)')
    const allCall = markCalls.at(-1)
    const callsAtAll = markCalls.length
    newEval('_on_focus()')
    win._handleItemMarkClick('any-item-id', { tag: 'click-all' })
    await settle()
    check('item marks: pure all-items watch sends one tooltip string without reading items, dedups unchanged pure-all, and click pokes that watcher',
      [allCall, imFake.calls.items - itemsBeforeAll, markCalls.length - callsAtAll, sent.at(-1).item.name, modals[0]?.content],
      ['agent-all is watching (1m delay)\nclick to poke', 0, 0, 'agent-all', 'Poking agent-all'])
    modals[0].dismiss()
    await settle()

    // Mixed watches (all-items + scoped rules): immediate default on entry from NO marks!
    // Clear marks first, then publish Alice (all items, no delay) + Bob (#todo, 30s delay).
    // BEFORE the queued task runs: an unrelated item already has the all-items mark (call value is
    // that one title + fixed stylesheet is written), and ZERO corpus scan has run. An unrelated
    // item change reschedules the task (still zero scan, mark still standing); clicking a matching
    // item resolves the pending look first, refreshes its title to name both watchers, sends
    // exactly one poke to Bob, and the queued callback afterwards makes no second pass.
    modals.length = 0
    newStore._bridge.watcher = { ...watching, follows: [] }
    newEval('_on_global_store_change(_this.id)')
    const clearedBeforeMixedEntry = [markCalls.at(-1), parts('watched')[0].textContent]
    const itemsBeforeMixedEntry = imFake.calls.items
    const sentBeforeMixedEntry = sent.length
    newStore._bridge.watcher = {
      ...watching,
      name: 'bob',
      follows: [
        { watch: 'all-alice', name: 'alice', since: SINCE, all: true },
        { watch: 'todo-bob', name: 'bob', since: SINCE, tags: ['#todo'], delay: 30 },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    // Before queued task runs: immediate all-items default + fixed stylesheet, zero corpus scan
    const immediateMixedCall = markCalls.at(-1)
    const immediateMixedSheet = parts('watched')[0].textContent
    const itemsAfterImmediateMixed = imFake.calls.items - itemsBeforeMixedEntry
    // Unrelated item change reschedules the task (still zero scan, mark still standing)
    const taskBeforeReschedule = newOwn.tasks.watched
    newEval("_on_item_change('h1', 'edit', 'old', false, false, false)")
    const taskRescheduled = newOwn.tasks.watched !== taskBeforeReschedule
    const itemsAfterReschedule = imFake.calls.items - itemsBeforeMixedEntry
    // Click on matching item t1 before queued task runs: resolves look first, refreshes title,
    // sends exactly one poke to Bob, and queued callback afterwards does no second pass
    win._handleItemMarkClick('t1', { tag: 'mixed-entry-click-t1' })
    await settle()
    const refreshedAfterClick = markCalls.at(-1)
    const itemsAfterClick = imFake.calls.items - itemsBeforeMixedEntry
    const sentAfterClick = [sent.length - sentBeforeMixedEntry, sent.at(-1)?.item?.name ?? null, modals[0]?.content ?? null]
    modals.pop()?.dismiss()
    await settle()
    newOwn.tasks.watched.fn()
    const itemsAfterQueuedCb = imFake.calls.items - itemsBeforeMixedEntry
    check('item marks (mixed entry from no marks): publishes all-items default and fixed stylesheet at once without scanning; click during burst resolves look, refreshes both watchers, pokes Bob once, and queued callback makes no second pass',
      [
        clearedBeforeMixedEntry,
        immediateMixedCall,
        immediateMixedSheet.includes('.container.item-marked { --item-mark-room: 18px }'),
        itemsAfterImmediateMixed,
        taskRescheduled,
        itemsAfterReschedule,
        Array.isArray(refreshedAfterClick) ? refreshedAfterClick[0] : refreshedAfterClick,
        Array.isArray(refreshedAfterClick) ? refreshedAfterClick[1]['t1'] : null,
        sentAfterClick,
        itemsAfterClick,
        itemsAfterQueuedCb,
      ],
      [
        [null, ''],
        'alice is watching',
        true,
        0,
        true,
        0,
        'alice is watching',
        'alice is watching\nbob is watching (30s delay)\nclick to poke',
        [1, 'bob', 'Poking bob'],
        1,
        1,
      ])

    // Transition from one mixed rule set to another mixed rule set: publishes the new default at
    // once without scanning, clearing the earlier exceptions immediately rather than leaving them
    // standing beside the new default
    const itemsBeforeMixedSwap = imFake.calls.items
    newStore._bridge.watcher = {
      ...watching,
      name: 'bob',
      follows: [
        { watch: 'all-carol', name: 'carol', since: SINCE, all: true },
        { watch: 'todo-bob', name: 'bob', since: SINCE, tags: ['#todo'], delay: 15 },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    const swapImmediate = [markCalls.at(-1), imFake.calls.items - itemsBeforeMixedSwap]
    newOwn.tasks.watched.fn()
    const swapSettled = markCalls.at(-1)
    check('item marks (mixed -> mixed): publishes new all-items default immediately, dropping earlier exceptions until fresh look completes',
      [
        swapImmediate,
        Array.isArray(swapSettled) ? swapSettled[0] : swapSettled,
        Array.isArray(swapSettled) ? swapSettled[1]['t1'] : null,
      ],
      [
        ['carol is watching', 0],
        'carol is watching',
        'carol is watching\nbob is watching (15s delay)\nclick to poke',
      ])

    // Mixed watches (all-items + scoped rules): scoped watchers are NOT hidden!
    // (a) Alice watches all (no delay), Bob watches #todo (30s delay), Bob is active:
    //     default is Alice alone (not pokable); matching t1 gets Alice + Bob (pokable); unrelated h1
    //     is not in overrides and clicking h1 sends zero commands while clicking t1 pokes Bob
    modals.length = 0
    const sentBeforeMix = sent.length
    newStore._bridge.watcher = {
      ...watching,
      name: 'bob',
      follows: [
        { watch: 'all-alice', name: 'alice', since: SINCE, all: true },
        { watch: 'todo-bob', name: 'bob', since: SINCE, tags: ['#todo'], delay: 30 },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    newOwn.tasks.watched.fn()
    const mixA = markCalls.at(-1)
    win._handleItemMarkClick('h1', { tag: 'mix-a-h1' })
    await settle()
    const afterUnrelated = [sent.length - sentBeforeMix, modals.length]
    win._handleItemMarkClick('t1', { tag: 'mix-a-t1' })
    await settle()
    check('item marks (mixed): undelayed all-items + delayed scoped sends [default, overrides]; unrelated item does not poke, matching item shows both and pokes scoped watcher',
      [
        Array.isArray(mixA),
        Array.isArray(mixA) ? mixA[0] : mixA,
        Array.isArray(mixA) ? mixA[1]['t1'] : null,
        Array.isArray(mixA) ? 'h1' in mixA[1] : null,
        afterUnrelated,
        sent.length - sentBeforeMix,
        sent.at(-1)?.item?.name ?? null,
        modals[0]?.content ?? null,
      ],
      [
        true,
        'alice is watching',
        'alice is watching\nbob is watching (30s delay)\nclick to poke',
        false,
        [0, 0],
        1,
        'bob',
        'Poking bob',
      ])
    modals[0].dismiss()
    await settle()

    // (b) Both Alice (all, 60s) and Bob (#todo, 15s) have delays:
    //     - with Bob active: t1 pokes Bob, unrelated h1 pokes Alice
    //     - with Alice active: t1 pokes Alice, unrelated h1 pokes Alice
    //     - with scoped rule listed BEFORE all-items rule and nobody active: t1 lists Bob then Alice and pokes Bob
    modals.length = 0
    newStore._bridge.watcher = {
      ...watching,
      name: 'bob',
      follows: [
        { watch: 'all-alice', name: 'alice', since: SINCE, all: true, delay: 60 },
        { watch: 'todo-bob', name: 'bob', since: SINCE, tags: ['#todo'], delay: 15 },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    newOwn.tasks.watched.fn()
    win._handleItemMarkClick('t1', { tag: 'mix-b-bob-active-t1' })
    await settle()
    const bobWinsT1 = sent.at(-1).item.name
    modals.pop()?.dismiss()
    win._handleItemMarkClick('h1', { tag: 'mix-b-bob-active-h1' })
    await settle()
    const aliceWinsH1 = sent.at(-1).item.name
    modals.pop()?.dismiss()

    newStore._bridge.watcher = {
      ...watching,
      name: 'alice',
      follows: newStore._bridge.watcher.follows,
    }
    newEval('_on_global_store_change(_this.id)')
    win._handleItemMarkClick('t1', { tag: 'mix-b-alice-active-t1' })
    await settle()
    const aliceWinsT1 = sent.at(-1).item.name
    modals.pop()?.dismiss()

    newStore._bridge.watcher = {
      state: 'none',
      follows: [
        { watch: 'todo-bob', name: 'bob', since: SINCE, tags: ['#todo'], delay: 15 },
        { watch: 'all-alice', name: 'alice', since: SINCE, all: true, delay: 60 },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    newOwn.tasks.watched.fn()
    const orderCall = markCalls.at(-1)
    const orderTooltip = Array.isArray(orderCall) ? orderCall[1]['t1'] : orderCall
    win._handleItemMarkClick('t1', { tag: 'mix-b-rule-order-t1' })
    await settle()
    const firstRuleWins = sent.at(-1).item.name
    modals.pop()?.dismiss()
    check('item marks (mixed): recipient follows vault_poke_target across active scoped, active all-items, and rule order',
      [bobWinsT1, aliceWinsH1, aliceWinsT1, orderTooltip, firstRuleWins],
      ['bob', 'alice', 'alice', 'bob is watching (15s delay)\nalice is watching (1m delay)\nclick to poke', 'bob'])

    // (c) Only all-items watcher has a delay (scoped watcher has none): t1 shows both watchers and pokes Alice
    modals.length = 0
    newStore._bridge.watcher = {
      ...watching,
      name: 'bob',
      follows: [
        { watch: 'all-alice', name: 'alice', since: SINCE, all: true, delay: 60 },
        { watch: 'todo-bob', name: 'bob', since: SINCE, tags: ['#todo'] },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    newOwn.tasks.watched.fn()
    const onlyAllDelayed = markCalls.at(-1)
    win._handleItemMarkClick('t1', { tag: 'mix-c-t1' })
    await settle()
    check('item marks (mixed): when only all-items has delay, matching item still names both watchers and pokes all-items watcher',
      [
        Array.isArray(onlyAllDelayed) ? onlyAllDelayed[0] : onlyAllDelayed,
        Array.isArray(onlyAllDelayed) ? onlyAllDelayed[1]['t1'] : null,
        sent.at(-1)?.item?.name ?? null,
      ],
      ['alice is watching (1m delay)\nclick to poke', 'alice is watching (1m delay)\nbob is watching\nclick to poke', 'alice'])
    modals.pop()?.dismiss()

    // (d) Item enters and leaves the scoped tag while mixed rules stay unchanged
    modals.length = 0
    newStore._bridge.watcher = {
      ...watching,
      name: 'bob',
      follows: [
        { watch: 'all-alice', name: 'alice', since: SINCE, all: true },
        { watch: 'todo-bob', name: 'bob', since: SINCE, tags: ['#todo'], delay: 20 },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    newOwn.tasks.watched.fn()
    const imH1 = imList.find(item => item.id == 'h1')
    imH1.tags_raw.push('#todo')
    newEval("_on_item_change('h1', '#todo', '', false, false, false)")
    newOwn.tasks.watched.fn()
    const enteredCall = markCalls.at(-1)
    const entered = Array.isArray(enteredCall) ? enteredCall[1]['h1'] : enteredCall
    win._handleItemMarkClick('h1', { tag: 'mix-enter-h1' })
    await settle()
    const pokedAfterEnter = sent.at(-1)?.item?.name ?? null
    modals.pop()?.dismiss()
    imH1.tags_raw.pop()
    newEval("_on_item_change('h1', '', '#todo', false, false, false)")
    newOwn.tasks.watched.fn()
    const leftCall = markCalls.at(-1)
    const leftHasH1 = Array.isArray(leftCall) ? 'h1' in leftCall[1] : null
    const sentBeforeLeave = sent.length
    win._handleItemMarkClick('h1', { tag: 'mix-leave-h1' })
    await settle()
    check('item marks (mixed): item entering and leaving scoped tag updates exceptions and poke target under unchanged rules',
      [entered, pokedAfterEnter, leftHasH1, sent.length - sentBeforeLeave],
      ['alice is watching\nbob is watching (20s delay)\nclick to poke', 'bob', false, 0])

    // Fix 2: click while a look is pending resolves the fresh look first so display and click agree
    // (a) Rule delay changes 120s -> 3s; click BEFORE queued task runs refreshes marks and pokes at once;
    //     when the queued task runs afterward, it does no duplicate scan; a second click after routes without scanning
    modals.length = 0
    newStore._bridge.watcher = {
      ...watching,
      name: 'agent-tag',
      follows: [{ watch: 'todo', name: 'agent-tag', since: SINCE, tags: ['#todo'], delay: 120 }],
    }
    newEval('_on_global_store_change(_this.id)')
    newOwn.tasks.watched.fn()
    const sentBeforePending = sent.length
    const callsBeforeDelayChange = markCalls.length
    newStore._bridge.watcher = {
      ...watching,
      name: 'agent-tag',
      follows: [{ watch: 'todo', name: 'agent-tag', since: SINCE, tags: ['#todo'], delay: 3 }],
    }
    newEval('_on_global_store_change(_this.id)')
    // Do NOT run newOwn.tasks.watched.fn() yet! Click immediately while the 250ms look is pending
    win._handleItemMarkClick('t1', { tag: 'click-while-pending' })
    await settle()
    const refreshedTooltip = markCalls.at(-1)['t1']
    const sentDuringPending = sent.length - sentBeforePending
    const pokedDuringPending = sent.at(-1).item.name
    const itemsAfterImmediateClick = imFake.calls.items
    const marksAfterImmediateClick = markCalls.length
    modals.pop()?.dismiss()
    // Queued task fires later: already resolved -> no extra item scan and no extra mark call
    newOwn.tasks.watched.fn()
    const extraScanOnQueuedTask = imFake.calls.items - itemsAfterImmediateClick
    const extraMarksOnQueuedTask = markCalls.length - marksAfterImmediateClick
    // Click again AFTER queued task ran: routes from fresh look without scanning
    win._handleItemMarkClick('t1', { tag: 'click-after-task' })
    await settle()
    const afterTaskClick = [imFake.calls.items - itemsAfterImmediateClick, sent.length - sentBeforePending, sent.at(-1).item.name]
    modals.pop()?.dismiss()
    check('item marks (pending look): click before queued task runs resolves look first, updates marks, and pokes; queued task does not rescan; click after task pokes without rescanning',
      [
        marksAfterImmediateClick > callsBeforeDelayChange,
        refreshedTooltip,
        sentDuringPending,
        pokedDuringPending,
        extraScanOnQueuedTask,
        extraMarksOnQueuedTask,
        afterTaskClick,
      ],
      [true, 'agent-tag is watching (3s delay)\nclick to poke', 1, 'agent-tag', 0, 0, [0, 2, 'agent-tag']])

    // (b) Rules change so the clicked item's watcher is GONE (replaced by another tag rule), and
    //     click arrives BEFORE queued task runs: look runs first, stale mark is removed, NO poke goes
    //     to the watcher the rules no longer name
    modals.length = 0
    const sentBeforeDrop = sent.length
    newStore._bridge.watcher = {
      ...watching,
      name: 'agent-other',
      follows: [{ watch: 'other', name: 'agent-other', since: SINCE, ids: ['w1'], delay: 30 }],
    }
    newEval('_on_global_store_change(_this.id)')
    // Click t1 BEFORE queued task runs (t1's old mark is still visually shown until this click!)
    const origCountBeforeDrop = origCalls.length
    win._handleItemMarkClick('t1', { tag: 'click-stale-dropped' })
    await settle()
    check('item marks (pending look): click before queued task runs after watcher dropped refreshes marks and sends no poke to removed watcher',
      [sent.length - sentBeforeDrop, modals.length, 't1' in markCalls.at(-1), 'w1' in markCalls.at(-1), origCalls.length - origCountBeforeDrop],
      [0, 0, false, true, 1])

    // (c) Rules are reordered while pending: click before queued task runs uses indices of the fresh rules
    modals.length = 0
    newStore._bridge.watcher = {
      state: 'none',
      follows: [
        { watch: 'a', name: 'first-w', since: SINCE, tags: ['#todo'], delay: 10 },
        { watch: 'b', name: 'second-w', since: SINCE, tags: ['#todo'], delay: 20 },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    newOwn.tasks.watched.fn()
    newStore._bridge.watcher = {
      state: 'none',
      follows: [
        { watch: 'b', name: 'second-w', since: SINCE, tags: ['#todo'], delay: 20 },
        { watch: 'a', name: 'first-w', since: SINCE, tags: ['#todo'], delay: 10 },
      ],
    }
    newEval('_on_global_store_change(_this.id)')
    win._handleItemMarkClick('t1', { tag: 'click-reordered-pending' })
    await settle()
    check('item marks (pending look): click before queued task runs after rule reorder pokes by the fresh rule order',
      [sent.at(-1).item.name, markCalls.at(-1)['t1']],
      ['second-w', 'second-w is watching (20s delay)\nfirst-w is watching (10s delay)\nclick to poke'])
    modals.pop()?.dismiss()

    // Stale bridge clears marks via window._set_item_marks(null) and empties stylesheet; dispose
    // unbinds the click handler cleanly back to appDefaultHandler
    status._global_store._status.hosts = at(clock.now - 4 * 60000)
    newEval("_on_global_store_change('status-id')")
    const afterStale = [markCalls.at(-1), parts('watched')[0].textContent]
    const staleCount = markCalls.length
    newEval('_on_focus()') // still stale -> no extra clear call
    win._vault_sparkle?.dispose()
    check('item marks: stale bridge clears marks and stylesheet once; dispose restores the prior click handler',
      [afterStale, markCalls.length - staleCount, win._handleItemMarkClick === appDefaultHandler],
      [[null, ''], 0, true])

    // Early load order: #vault initializes BEFORE window._handleItemMarkClick is installed; later
    // `if (!window._handleItemMarkClick) window._handleItemMarkClick = appDefaultHandler` keeps
    // #vault's wrapper, watched clicks poke, unmarked clicks do nothing, and dispose cleans up
    modals.length = 0
    delete win._handleItemMarkClick
    delete win._vault_item_mark_click
    status._global_store._status.hosts = at(clock.now - 1000)
    newStore._bridge.watcher = {
      ...watching,
      name: 'agent-early',
      follows: [{ watch: 'early', name: 'agent-early', since: SINCE, tags: ['#todo'], delay: 5 }],
    }
    newEval('_on_focus()')
    const earlyWrap = win._handleItemMarkClick
    if (!win._handleItemMarkClick) win._handleItemMarkClick = appDefaultHandler
    const earlyKept = win._handleItemMarkClick === earlyWrap && typeof earlyWrap == 'function'
    newOwn.tasks.watched.fn()
    const sentBeforeEarly = sent.length
    win._handleItemMarkClick('t1', { tag: 'early-watched' })
    await settle()
    const earlyPoked = [sent.length - sentBeforeEarly, sent.at(-1).item.name]
    modals.pop()?.dismiss()
    const origBeforeEarlyUnmarked = origCalls.length
    win._handleItemMarkClick('h1', { tag: 'early-unmarked' })
    win._vault_sparkle?.dispose()
    check('item marks: early load order (#vault before default click handler) keeps wrapper, pokes watched items, ignores unmarked items, and cleans up on dispose',
      [earlyKept, earlyPoked, origCalls.length - origBeforeEarlyUnmarked, '_handleItemMarkClick' in win],
      [true, [1, 'agent-early'], 0, false])

    delete win._set_item_marks
    delete win._handleItemMarkClick
    delete win._vault_item_mark_click

    // the sparkle's badge and the tooltip's rows on a live controller: the app's event, the pointer, hostile text
    {
      const winListeners = win_listeners
      const fireRunning = () => { for (const fn of [...(winListeners['mindpage-running-change'] ?? [])]) fn({ type: 'mindpage-running-change' }) }
      const flush = () => Promise.resolve().then(() => Promise.resolve())

      const bStore = { _bridge: { host: 'test-host', watcher: { ...watching } } }
      const bOwn = { store: bStore, tasks: {} }
      const bDevice = { bare: false }
      const bEval = evaluation(32, 'vault2-id', bOwn, {
        matchMedia: query => ({ matches: query == '(hover: none)' && bDevice.bare }),
        performance: { now: () => 0 },
      })
      status._global_store._status.hosts = at(clock.now - 1000)
      win.__items = [
        { id: 'b1', name: '#b1', text: '', running: 0, status: '', acting: '', target: false },
        { id: 'b2', name: '#b2', text: '', running: 0, status: '', acting: '', target: false },
      ]
      bEval('_on_focus()')
      const bNode = parts('node')[0]
      const badge1 = parts('badge')[0]
      check('sparkle badge controller: at rest the badge is hidden, the tooltip is the watcher\'s words alone, and the app\'s event is listened for',
        [parts('badge').length, badge1?.parent === bNode, badge1?.hidden, bNode.title, (winListeners['mindpage-running-change'] ?? []).length],
        [1, true, true, shown.title, 1])

      // run starts on #b1 -> burst of events coalesces into one microtask, badge reads 1, tooltip lists #b1
      win.__items[0].running = 1
      win.__items[0].status = 'step 1'
      fireRunning()
      fireRunning()
      await flush()
      check('sparkle badge controller: a run that starts shows the badge with "1", written as text, and the tooltip and the label say the item',
        [badge1?.hidden, badge1?.textContent, badge1?.attrs['aria-hidden'], 'innerHTML' in (badge1 ?? {}), bNode.title, bNode.attrs['aria-label']],
        [false, '1', 'true', false, `${shown.title}\n#b1: step 1`, `${shown.title}\n#b1: step 1`])

      // mark on #b2 -> badge reads 2 (same DOM node updated in place); #b2 also running still counts once
      win.__items[1].acting = 'claude: editing'
      fireRunning()
      await flush()
      const atTwo = [badge1?.textContent, bNode.title]
      win.__items[1].running = 1
      win.__items[1].status = 'running both'
      fireRunning()
      await flush()
      const atBoth = [badge1?.textContent, bNode.title]
      check('sparkle badge controller: second marked item shows 2 in place; an item both running and marked counts once and shows run status',
        [atTwo, atBoth],
        [
          ['2', `${shown.title}\n#b1: step 1\n#b2: claude: editing`],
          ['2', `${shown.title}\n#b1: step 1\n#b2: running both`],
        ])

      // another target, a new name and a new status, none of which the app's event says: the tooltip
      // says them when the pointer comes onto the sparkle
      win.__items[1].target = true
      win.__items[0].name = '#b1_renamed'
      win.__items[0].status = 'hovered step'
      const before_hover = bNode.title
      bNode.fire('pointerenter')
      check('sparkle badge controller: the pointer coming onto the sparkle says the rows as they are now, the target first',
        [before_hover, bNode.title],
        [`${shown.title}\n#b1: step 1\n#b2: running both`, `${shown.title}\n#b2: running both\n#b1_renamed: hovered step`])

      // phone (no hover) menu: tip:sparkle keeps shown.title alone and status rows do not double
      bDevice.bare = true
      bNode.fire('click')
      const bMenu = parts('menu')[0]
      const bPhoneRows = bMenu.children.map(c => [c.dataset.vaultEntry ? 'entry' : c.dataset.vaultStatus ? 'status:' + c.dataset.vaultStatus : c.dataset.vaultTip ? 'tip:' + c.dataset.vaultTip : 'line', c.textContent])
      bNode.fire('click')
      bDevice.bare = false
      check('sparkle badge controller: on a non-hover pointer the menu lists status rows once and tip:sparkle does not double them',
        bPhoneRows,
        [
          ['entry', 'Stop Watching'],
          ['status:target', '#b2: running both'],
          ['status:item', '#b1_renamed: hovered step'],
          ['tip:sparkle', shown.title],
        ])

      // 8 busy items (target at index 7): badge reads "8" (uncapped), tooltip has 6 rows + "and 2 more"
      win.__items = Array.from({ length: 8 }, (_, n) => ({
        id: 'many' + n, name: '#m' + n, text: '', running: 1, status: 's' + n, acting: '', target: n == 7,
      }))
      fireRunning()
      await flush()
      check('sparkle badge controller: 8 running items show uncapped badge "8" and 6 tooltip rows plus "and 2 more"',
        [badge1?.textContent, bNode.title],
        ['8', `${shown.title}\n#m7: s7\n#m0: s0\n#m1: s1\n#m2: s2\n#m3: s3\n#m4: s4\nand 2 more`])

      // hostile name & status: text only, zero extra elements inside sparkle or badge
      const HOSTILE = '"><img src=x onerror="window.__xss=1"></button>'
      const HOSTILE_ESC = '&quot;&gt;&lt;svg onload=&quot;window.__xss=2&quot;&gt;&lt;/button&gt;'
      win.__items = [
        { id: 'hx', name: HOSTILE, text: '', running: 1, status: HOSTILE_ESC, acting: '', target: false },
      ]
      fireRunning()
      await flush()
      check('sparkle badge controller: hostile name and status stay text in title, badge holds "1" alone, no markup enters sparkle',
        [bNode.children.length, badge1?.children.length, badge1?.textContent, 'innerHTML' in (badge1 ?? {}), bNode.title],
        [1, 0, '1', false, `${shown.title}\n${HOSTILE}: "><svg onload="window.__xss=2"></button>`])

      // dim / idle offer state: badge still appears with count and tooltip
      bStore._bridge.watcher = { state: 'none' }
      bEval('_on_global_store_change(_this.id)')
      const dimState = [bNode.classes.has('idle'), badge1?.hidden, badge1?.textContent, bNode.title]
      // a stale bridge hides the sparkle, and the badge inside it with it
      status._global_store._status.hosts = at(clock.now - 4 * 60000)
      bEval("_on_global_store_change('status-id')")
      const staleState = [bNode.hidden, badge1?.parent === bNode]
      // fresh bridge restores sparkle and badge
      status._global_store._status.hosts = at(clock.now - 1000)
      bEval("_on_global_store_change('status-id')")
      const restoredState = [bNode.hidden, badge1?.hidden, badge1?.textContent]
      check('sparkle badge controller: works in dim/idle offer state, hides with stale bridge, and returns when fresh',
        [dimState, staleState, restoredState],
        [
          [true, false, '1', `Start a watcher\n${HOSTILE}: "><svg onload="window.__xss=2"></button>`],
          [true, true],
          [false, false, '1'],
        ])

      // reported outside work in live controller: badge & menu agree with overlap once, converge after existing ticks
      {
        const baseT = clock.now
        const rwState = { held: 'agent', reason: 'delegated', wake: baseT + 3_600_000, work_until: baseT + 1_800_000 }
        win.__items = [
          { id: 'rw-rep', name: '#todo/rep', text: '', running: 0, status: '', acting: '', target: false, tags: ['#todo'], tagsVisible: ['#todo'], global_store: { _agent: { state: rwState } } },
          { id: 'rw-ov', name: '#todo/ov', text: '', running: 1, status: 'step 1', acting: '', target: false, tags: ['#todo'], tagsVisible: ['#todo'], global_store: { _agent: { state: rwState } } },
        ]
        bOwn.tasks.sparkle.fn()
        const rwInitBadge = [badge1?.hidden, badge1?.textContent]
        bNode.fire('click')
        const statusTexts = () => parts('menu')[0].children.filter(c => c.dataset.vaultStatus).map(c => c.textContent)
        const rwInitMenu = statusTexts()
        clock.now = baseT + 1_800_000
        status._global_store._status.hosts = at(clock.now - 1000)
        bOwn.tasks.status.fn()
        const rwMenuAfter = statusTexts()
        bOwn.tasks.sparkle.fn()
        const rwBadgeAfter = [badge1?.hidden, badge1?.textContent]
        bNode.fire('click')
        clock.now = baseT
        status._global_store._status.hosts = at(clock.now - 1000)
        check(
          'sparkle badge controller: reported work overlaps once with live priority and converges after existing ticks',
          [rwInitBadge, rwInitMenu, rwMenuAfter, rwBadgeAfter],
          [[false, '2'], ['#todo/rep: work reported', '#todo/ov: step 1'], ['#todo/ov: step 1'], [false, '1']]
        )
      }

      // ends -> badge removed, tooltip back to offer title alone
      win.__items = []
      fireRunning()
      await flush()
      check('sparkle badge controller: with the last run ended the badge is hidden and the tooltip is the plain one again',
        [badge1?.hidden, bNode.title],
        [true, 'Start a watcher'])

      // dispose removes mindpage-running-change listener cleanly
      win._vault_sparkle?.dispose()
      check('sparkle badge controller: dispose removes mindpage-running-change listener and cleans up',
        [parts('node').length, parts('badge').length, (winListeners['mindpage-running-change'] ?? []).length, '_vault_sparkle' in win],
        [0, 0, 0, false])

      delete win.__items
      status._global_store._status.hosts = fresh
    }

    // ---- sparkle keyboard hiding across follows, scale > 1.01, and focus/scroll/window-resize orders
    {
      const kStore = { _bridge: { host: 'test-host', watcher: { ...watching } } }
      const kTasks = {}
      status._global_store._status.hosts = at(clock.now - 1000)
      let kCoarse = true
      const origMatchMedia = win.matchMedia
      win.matchMedia = q => ({ matches: q == '(pointer: coarse)' && kCoarse })
      const kEval = evaluation(99, 'vault2-id', { store: kStore, tasks: kTasks })
      const origWinH = win.innerHeight
      const origVp = { width: viewport.width, height: viewport.height, scale: viewport.scale }
      const origActive = page.activeElement
      try {
        win.innerHeight = 951
        Object.assign(viewport, { width: 669, height: 951, scale: 1 })
        page.activeElement = page.body
        kEval('_on_welcome()')
        const sNode = parts('node')[0]
        const before = sNode.hidden

        // 1. Window height follows keyboard (innerHeight === vv.height === 615) with MindBox focused -> hides sparkle (even via focusin without vv.resize)
        const ed = Object.assign(new FakeNode('textarea'), { tagName: 'TEXTAREA', id: 'textarea-mindbox' })
        win.innerHeight = 615
        viewport.height = 615
        page.activeElement = ed
        page.fire('focusin')
        const hiddenOnFollowsFocusin = sNode.hidden

        // 2. Open menu closes when keyboard rises via follows + window.resize
        win.innerHeight = 951
        viewport.height = 951
        page.activeElement = page.body
        viewport.fire('resize')
        sNode.fire('click')
        const menuWasOpen = parts('menu').length
        win.innerHeight = 615
        viewport.height = 615
        page.activeElement = ed
        for (const fn of [...(win_listeners.resize ?? [])]) fn()
        const hiddenAndMenuClosed = [sNode.hidden, parts('menu').length]

        // 3. visualViewport.scroll alone hides sparkle when vv.height already shrunk (no vv.resize)
        win.innerHeight = 951
        viewport.height = 951
        page.activeElement = page.body
        viewport.fire('resize')
        win.innerHeight = 951
        viewport.height = 615
        page.activeElement = ed
        viewport.fire('scroll')
        const hiddenOnScroll = sNode.hidden

        // 4. Slight zoom (scale 1.05, width scaled down) + keyboard + editable focus -> hides sparkle
        win.innerHeight = 951
        Object.assign(viewport, { width: 669, height: 951, scale: 1 })
        page.activeElement = page.body
        viewport.fire('resize')
        Object.assign(viewport, { width: 669 / 1.05, height: 585, scale: 1.05 })
        page.activeElement = ed
        viewport.fire('resize')
        const hiddenOnScaledKbd = sNode.hidden

        // 5. Coarse pointer without editable focus stays visible; fine pointer focused resize 1200x951 -> 1200x615, blur, and refocus all stay visible; by_window stays visible without focus and hides with focus
        win.innerHeight = 615
        Object.assign(viewport, { width: 669, height: 615, scale: 1 })
        page.activeElement = page.body
        viewport.fire('resize')
        const visibleWithoutFocus = sNode.hidden
        kCoarse = false
        win.innerHeight = 951
        Object.assign(viewport, { width: 1200, height: 951, scale: 1 })
        page.activeElement = ed
        page.fire('focusin')
        win.innerHeight = 615
        viewport.height = 615
        for (const fn of [...(win_listeners.resize ?? [])]) fn()
        viewport.fire('resize')
        const fineFocusedResize = sNode.hidden
        page.activeElement = page.body
        page.fire('focusout')
        kTasks.sparkle_focus?.fn()
        const fineAfterBlur = sNode.hidden
        page.activeElement = ed
        page.fire('focusin')
        const fineAfterRefocus = sNode.hidden
        win.innerHeight = 951
        viewport.height = 615
        page.activeElement = page.body
        viewport.fire('resize')
        const fineByWindowNoFocus = sNode.hidden
        page.activeElement = ed
        page.fire('focusin')
        const fineByWindowFocused = sNode.hidden
        kCoarse = true
        win.innerHeight = 951
        Object.assign(viewport, { width: 669, height: 951, scale: 1 })
        page.activeElement = page.body
        viewport.fire('resize')

        // 6. focusout schedules sparkle_focus (150 ms): after a move to another editor the sparkle is
        // hidden again once that editor has the focus, also when a #status store change fires while
        // body has focus in between (during that change it can show beside the row for a moment:
        // issues/Keyboard Row Backfills); blurring restores after 150 ms
        win.innerHeight = 615
        Object.assign(viewport, { width: 669, height: 615, scale: 1 })
        page.activeElement = ed
        page.fire('focusin')
        const ed2 = Object.assign(new FakeNode('textarea'), { tagName: 'TEXTAREA', id: 'textarea-item-1' })
        page.activeElement = page.body
        page.fire('focusout')
        const focusDelay = kTasks.sparkle_focus?.delay
        const stillHiddenBeforeDelay = sNode.hidden
        kEval("_on_global_store_change('status-id')")
        page.activeElement = ed2
        page.fire('focusin')
        kTasks.sparkle_focus?.fn()
        const stillHiddenOnEd2 = sNode.hidden
        page.activeElement = page.body
        page.fire('focusout')
        kTasks.sparkle_focus?.fn()
        const restoredAfterBlur = sNode.hidden
        win.innerHeight = 951
        Object.assign(viewport, { width: 669, height: 951, scale: 1 })
        viewport.fire('resize')

        // 6b. an event that leaves the keyboard's state as it was asks for no look (bursts of
        // view scrolls and focus moves cost nothing); a change of it asks for one
        const sparkle = win._vault_sparkle
        const realShow = sparkle.show
        let looks = 0
        sparkle.show = () => (looks++, realShow())
        viewport.fire('scroll')
        viewport.fire('scroll')
        page.fire('focusin')
        const looksUnchanged = looks
        win.innerHeight = 615
        viewport.height = 615
        page.activeElement = ed
        viewport.fire('scroll')
        viewport.fire('scroll')
        const looksAfterChange = [looks, sNode.hidden]
        sparkle.show = realShow

        // 7. dispose removes every keyboard/viewport/focus listener cleanly
        win._vault_sparkle.dispose()
        const listenersAfterDispose = [
          (viewport.listeners.resize ?? []).length,
          (viewport.listeners.scroll ?? []).length,
          (win_listeners.resize ?? []).length,
          (page.listeners.focusin ?? []).length,
          (page.listeners.focusout ?? []).length,
          (page.listeners.visibilitychange ?? []).length,
        ]

        check(
          'sparkle keyboard: hides on coarse pointer across innerHeight-following keyboard, zoom, focusin/scroll/window.resize without vv.resize, closes menu, stays visible on desktop focused resize/blur/refocus and unfocused by_window (hiding focused by_window), defers focusout 150 ms, skips unchanged looks, and cleans up listeners on dispose',
          [
            before,
            hiddenOnFollowsFocusin,
            menuWasOpen,
            hiddenAndMenuClosed,
            hiddenOnScroll,
            hiddenOnScaledKbd,
            visibleWithoutFocus,
            [fineFocusedResize, fineAfterBlur, fineAfterRefocus, fineByWindowNoFocus, fineByWindowFocused],
            focusDelay,
            stillHiddenBeforeDelay,
            stillHiddenOnEd2,
            restoredAfterBlur,
            looksUnchanged,
            looksAfterChange,
            listenersAfterDispose,
          ],
          [
            false,
            true,
            1,
            [true, 0],
            true,
            true,
            false,
            [false, false, false, false, true],
            150,
            true,
            true,
            false,
            0,
            [1, true],
            [0, 0, 0, 0, 0, 0],
          ]
        )
      } finally {
        win._vault_sparkle?.dispose?.()
        if (origMatchMedia === undefined) delete win.matchMedia
        else win.matchMedia = origMatchMedia
        win.innerHeight = origWinH
        if (origVp.width === undefined) delete viewport.width
        else viewport.width = origVp.width
        viewport.height = origVp.height
        viewport.scale = origVp.scale
        page.activeElement = origActive
        status._global_store._status.hosts = fresh
      }
    }

    // ---- Sitting 3: focus guard (Way 1), bounded IFRAME lookup, 3-minute rule without wake grace
    // (including updated: NaN, previously stale -> gap, fresh -> long gap -> tap -> fresh),
    // foreground visibilitychange refresh, and stale-bridge recovery warning (visible time >= 1s only)
    {
      const sStore = { _bridge: { host: 'test-host', watcher: { ...watching, jump: JUMP, marks: [{ id: 't1', name: 'agent', what: 'editing' }] } } }
      const sTasks = {}
      const sWarns = []
      const origMatchMedia = win.matchMedia
      const origWinH = win.innerHeight
      const origVp = { width: viewport.width, height: viewport.height, scale: viewport.scale }
      const origActive = page.activeElement
      const origVis = page.visibilityState
      const origClock = clock.now
      win.matchMedia = q => ({ matches: q == '(pointer: coarse)' })
      const sArgs = {}
      const sEval = evaluation(103, 'vault2-id', { store: sStore, tasks: sTasks, warns: sWarns }, { __sArgs: sArgs })
      const bodyEl = Object.assign(new FakeNode('body'), { tagName: 'BODY' })
      const ta = Object.assign(new FakeNode('textarea'), { tagName: 'TEXTAREA', id: 'textarea-mindbox' })
      const txtInput = Object.assign(new FakeNode('input'), { tagName: 'INPUT', type: 'text' })
      const chkInput = Object.assign(new FakeNode('input'), { tagName: 'INPUT', type: 'checkbox' })
      const btn = Object.assign(new FakeNode('button'), { tagName: 'BUTTON' })
      const editableDiv = Object.assign(new FakeNode('div'), { tagName: 'DIV', isContentEditable: true })
      const iframeWithInput = Object.assign(new FakeNode('iframe'), { tagName: 'IFRAME', contentDocument: { activeElement: txtInput } })
      const iframeNestedInput = Object.assign(new FakeNode('iframe'), { tagName: 'IFRAME', contentDocument: { activeElement: iframeWithInput } })
      const iframeChart = Object.assign(new FakeNode('iframe'), { tagName: 'IFRAME', contentDocument: { activeElement: bodyEl } })
      const iframeCrossNull = Object.assign(new FakeNode('iframe'), { tagName: 'IFRAME', contentDocument: null })
      const iframeCrossThrow = Object.defineProperty(Object.assign(new FakeNode('iframe'), { tagName: 'IFRAME' }), 'contentDocument', { get() { throw new Error('SecurityError') } })
      const iframeCycle = Object.assign(new FakeNode('iframe'), { tagName: 'IFRAME' })
      iframeCycle.contentDocument = { activeElement: iframeCycle }
      try {
        // 1. Bounded IFRAME lookup & vault_editable
        const edResults = [ta, txtInput, editableDiv, iframeWithInput, iframeNestedInput, iframeChart, iframeCrossNull, iframeCrossThrow, iframeCycle, chkInput, btn, bodyEl, null]
          .map(el => { sArgs.el = el; return sEval('vault_editable(__sArgs.el)') })
        check(
          'sparkle keyboard editable: text fields and same-origin frames with focused text fields count; chart frames, cross-origin frames, and cycles do not',
          edResults,
          [true, true, true, true, true, false, false, false, false, false, false, false, false]
        )

        // 2. Way 1 (stale visualViewport without focused text field, or with chart/cross-origin frame)
        // keeps sparkle visible; focused text field or same-origin frame input hides it; per-width max tallest stays intact
        const kbUp = (innerH, w, h, active, tallest, scale = 1, coarse = true) => {
          sArgs.kb = {
            win: { innerHeight: innerH, visualViewport: { width: w, height: h, scale }, matchMedia: q => ({ matches: q == '(pointer: coarse)' && coarse }) },
            doc: { activeElement: active },
            tallest,
          }
          return sEval('vault_keyboard_up(__sArgs.kb.win, __sArgs.kb.doc, __sArgs.kb.tallest)')
        }
        const tMap = { 390: 844 }
        check(
          'sparkle keyboard Way 1: stale visualViewport without a focused text field (or with chart/cross-origin frame) stays false and keeps tallest; focused text field or same-origin frame input returns true',
          [
            kbUp(844, 390, 508, bodyEl, tMap),
            kbUp(844, 390, 508, iframeChart, tMap),
            kbUp(844, 390, 508, iframeCrossThrow, tMap),
            kbUp(844, 390, 508, ta, tMap),
            kbUp(844, 390, 508, iframeWithInput, tMap),
            kbUp(508, 390, 508, bodyEl, tMap),
            kbUp(508, 390, 508, ta, tMap),
            tMap[390],
          ],
          [false, false, false, true, true, false, true, 844]
        )

        // 3. updated: NaN answers nothing (no stale sparkle, no stale warning)
        sArgs.nan = { bridge: { host: 'test-host', watcher: watching }, hosts: { 'test-host': { v: 1, updated: Number.NaN, boot: 1, publisher: 'bridge' } }, now: T }
        const nanState = sEval('vault_sparkle_state(__sArgs.nan.bridge, __sArgs.nan.hosts, __sArgs.nan.now)')
        const nanAge = sEval('vault_stale_age(__sArgs.nan.bridge, __sArgs.nan.hosts, __sArgs.nan.now)')
        check('sparkle freshness: updated: NaN returns null state and null stale age', [nanState, nanAge], [null, null])

        // 4. Controller: no wake grace (previously stale -> gap stays hidden; fresh -> 557s gap -> foreground visibilitychange
        // hides at once with no menu, command, jump, or marks; fresh arrival 4.4s later restores sparkle, enables a working
        // command carrying the new seen, and logs ONE recovery warning via _this.warn)
        clock.now = T + 2_000_000
        let baseT = clock.now
        win.innerHeight = 844
        Object.assign(viewport, { width: 390, height: 844, scale: 1 })
        page.activeElement = bodyEl
        page.visibilityState = 'visible'
        status._global_store._status.hosts = at(baseT - 1000)
        sEval('_on_welcome()')
        const sNode = parts('node')[0]
        // Way 1 in controller: keyboard rose then blurred while vv stayed stale at 508 -> sparkle stays visible
        page.activeElement = ta
        viewport.height = 508
        viewport.fire('resize')
        const ctrlKbdUp = sNode.hidden
        page.activeElement = bodyEl
        page.fire('focusout')
        sTasks.sparkle_focus.fn()
        const ctrlWay1Visible = sNode.hidden
        viewport.height = 844
        viewport.fire('resize')
        // Also verify no capturing input listener was registered (keyboard warning removed)
        const noInputListener = (page.listeners.input ?? []).length
        check('sparkle controller Way 1: stale viewport after blur restores sparkle and no input listener is attached', [ctrlKbdUp, ctrlWay1Visible, noInputListener], [true, false, 0])

        // 4a. Previously stale (400s old) -> 100s gap -> STILL hidden (no stale menu, jump, or acting marks)
        sWarns.length = 0
        status._global_store._status.hosts = at(baseT - 400000)
        sEval("_on_global_store_change('status-id')")
        const staleBeforeGap = [sNode.hidden, 'vaultJump' in sNode.dataset, win._vault_sparkle.acts.length]
        clock.now = baseT + 100000
        sTasks.sparkle.fn()
        sNode.fire('click')
        const staleAfterGap = [sNode.hidden, parts('menu').length, 'vaultJump' in sNode.dataset, win._vault_sparkle.acts.length]
        check(
          'sparkle freshness: previously stale entry stays hidden across a 100s gap with no menu, jump, or marks',
          [staleBeforeGap, staleAfterGap],
          [[true, false, 0], [true, 0, false, 0]]
        )

        // 4b. Fresh (1s old) -> hidden -> 557s sleep -> foreground visibilitychange -> hidden at once (no menu/command/jump/marks);
        // fresh status at +4.4s restores sparkle, logs ONE recovery warning (4s, entry age 558s), and menu action uses NEW seen
        sent.length = 0
        baseT = clock.now + 1000
        clock.now = baseT
        sStore._bridge.watcher = { state: 'none' }
        status._global_store._status.hosts = at(baseT - 1000)
        sEval("_on_global_store_change('status-id')")
        sWarns.length = 0
        page.visibilityState = 'hidden'
        page.fire('visibilitychange')
        const wakeT = baseT + 557000
        clock.now = wakeT
        page.visibilityState = 'visible'
        page.fire('visibilitychange') // wakes with 558s-old cached entry -> hides at once
        sNode.fire('click')
        const atWake = [sNode.hidden, parts('menu').length, sent.length, 'vaultJump' in sNode.dataset, sWarns.length]
        const freshAt = wakeT + 4400
        clock.now = freshAt
        status._global_store._status.hosts = at(freshAt - 200)
        sEval("_on_global_store_change('status-id')")
        const afterCatchup = [sNode.hidden, [...sWarns]]
        // Menu opens now and sends command with the NEW heartbeat seen (not pre-sleep)
        sNode.fire('click')
        parts('menu')[0]?.children?.[0]?.fire('click')
        const sentSeen = sent.at(-1)?.item?.seen
        // Next fresh tick emits no second warning
        clock.now = freshAt + 15000
        status._global_store._status.hosts = at(clock.now - 1000)
        sTasks.sparkle.fn()
        check(
          'sparkle stale recovery: hides immediately on wake (no stale command/menu/jump), recovers on fresh status with new seen, and logs one visible-duration warning via _this.warn',
          [atWake, afterCatchup, sentSeen === freshAt - 200, sWarns.length, sWarns.every(w => !w.includes('test-host'))],
          [[true, 0, 0, false, 0], [false, ['vault: sparkle was hidden for stale bridge 4s (entry age 558s)']], true, 1, true]
        )

        // 5. Recovery warning edge cases: < 1s visible logs nothing; hidden-only stale stretch logs nothing;
        // mixed visible(3s) + hidden(100s) + visible(2s) counts ONLY 5s of visible time; stale -> missing logs nothing
        sWarns.length = 0
        // 5a. Short visible stretch (999ms) -> 0 warnings
        baseT = clock.now + 1000
        clock.now = baseT
        status._global_store._status.hosts = at(baseT - 190000)
        sEval("_on_global_store_change('status-id')")
        clock.now = baseT + 999
        status._global_store._status.hosts = at(clock.now)
        sEval("_on_global_store_change('status-id')")
        const warnsUnder1s = sWarns.length

        // 5b. Entirely hidden stale stretch -> 0 warnings (even when recovered)
        baseT = clock.now + 1000
        clock.now = baseT
        page.visibilityState = 'hidden'
        page.fire('visibilitychange')
        status._global_store._status.hosts = at(baseT - 200000)
        sEval("_on_global_store_change('status-id')")
        clock.now = baseT + 30000
        sTasks.sparkle.fn()
        status._global_store._status.hosts = at(clock.now)
        sEval("_on_global_store_change('status-id')")
        page.visibilityState = 'visible'
        page.fire('visibilitychange')
        const warnsHiddenOnly = sWarns.length

        // 5c. Mixed visible (3s) + hidden (100s) + visible (2s) -> logs 5s (not 105s) with start age 181s
        baseT = clock.now + 1000
        clock.now = baseT
        status._global_store._status.hosts = at(baseT - 181000)
        sEval("_on_global_store_change('status-id')") // visible stale starts (entry age 181s)
        const warnsWhileStillStale = sWarns.length
        clock.now = baseT + 3000
        page.visibilityState = 'hidden'
        page.fire('visibilitychange') // pauses visible accumulator at 3s
        clock.now = baseT + 103000
        page.visibilityState = 'visible'
        page.fire('visibilitychange') // resumes visible accumulator
        clock.now = baseT + 105000
        status._global_store._status.hosts = at(clock.now)
        sEval("_on_global_store_change('status-id')") // recovers after 5s visible
        const mixedWarn = [...sWarns]

        // 5d. Stale entry replaced by non-bridge publisher (never fresh) -> 0 new warnings
        baseT = clock.now + 1000
        clock.now = baseT
        status._global_store._status.hosts = at(baseT - 200000)
        sEval("_on_global_store_change('status-id')")
        clock.now = baseT + 5000
        status._global_store._status.hosts = { 'test-host': { v: 1, updated: clock.now, boot: 1, publisher: 'cli' } }
        sEval("_on_global_store_change('status-id')")
        const warnsAfterCli = sWarns.length

        // 5e. Second genuine stale stretch (2s visible) logs a second line
        baseT = clock.now + 1000
        clock.now = baseT
        status._global_store._status.hosts = at(baseT - 250000)
        sEval("_on_global_store_change('status-id')")
        clock.now = baseT + 2000
        status._global_store._status.hosts = at(clock.now)
        sEval("_on_global_store_change('status-id')")
        const secondStretchWarn = sWarns.slice(1)

        check(
          'sparkle stale recovery warning: ignores < 1s and hidden-only stretches, counts visible time only across hide/show, stays quiet while stale or non-bridge, and warns once per recovered stretch',
          [warnsUnder1s, warnsHiddenOnly, warnsWhileStillStale, mixedWarn, warnsAfterCli, secondStretchWarn],
          [
            0,
            0,
            0,
            ['vault: sparkle was hidden for stale bridge 5s (entry age 181s)'],
            1,
            ['vault: sparkle was hidden for stale bridge 2s (entry age 250s)'],
          ]
        )
      } finally {
        win._vault_sparkle?.dispose?.()
        if (origMatchMedia === undefined) delete win.matchMedia
        else win.matchMedia = origMatchMedia
        win.innerHeight = origWinH
        if (origVp.width === undefined) delete viewport.width
        else viewport.width = origVp.width
        viewport.height = origVp.height
        viewport.scale = origVp.scale
        page.activeElement = origActive
        if (origVis === undefined) delete page.visibilityState
        else page.visibilityState = origVis
        clock.now = origClock
        status._global_store._status.hosts = fresh
      }
    }

    if (failures) { console.log(`${failures} failure(s)`); process.exit(1) }
    console.log('all checks passed')
  })()
}
