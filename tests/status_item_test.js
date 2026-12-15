#!/usr/bin/env node
// plain-node table for the #status item (status.md): the vault sections' row builders over the
// REAL `table` helper of util/core.js and the REAL Markdown parser (marked, REQUIRED: the sibling
// external/mind.page/node_modules or MARKED_DIR; a missing parser fails the run, never skips), the
// snapshot selection, the roles, the literal cells, the run links through #vault, the fold-out
// memory, the in-place store change, and welcome's one-time save.
// run: MARKED_DIR=/Users/olcan/vault/external/mind.page/node_modules/marked node external/mind.items/tests/status_item_test.js
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const item = fs.readFileSync(path.join(__dirname, '..', 'status.md'), 'utf8')
const block = item.match(/```js_removed\n([\s\S]*?)\n```/)
if (!block) throw new Error('no js block in status.md')
const core = fs.readFileSync(path.join(__dirname, '..', 'util', 'core.js'), 'utf8')
const tableSrc = core.match(/\nfunction table\(cells, options = \{\}\) \{[\s\S]*?\n\}\n/)
if (!tableSrc) throw new Error('table helper not found in util/core.js')
let marked = null
for (const dir of [process.env.MARKED_DIR, path.join(__dirname, '..', '..', 'mind.page', 'node_modules', 'marked')].filter(Boolean)) {
  try { marked = require(dir).marked; break } catch (e) { /* the next candidate */ }
}
if (!marked) throw new Error('the real parser is required: set MARKED_DIR to a marked package directory')

let failures = 0
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ': ' + JSON.stringify(actual) + ' != ' + JSON.stringify(expected)}`)
}

const now = 1_800_000_000_000
const clock = { now }
const MIN = 60000
// a details element: its open state and toggle listeners (a click flips `open` and fires
// `toggle`, as a programmatic assignment does; synchronous here)
const fake_details = fold => ({
  dataset: { fold }, _open: false, listeners: [],
  get open() { return this._open },
  set open(v) { if (this._open === v) return; this._open = v; for (const fn of this.listeners) fn() },
  addEventListener(type, fn) { if (type === 'toggle') this.listeners.push(fn) },
  click() { this.open = !this.open },
})
const fake_div = () => ({
  writes: 0, _html: '', details: [],
  get innerHTML() { return this._html },
  set innerHTML(v) { this.writes++; this._html = v; this.details = Array.from(v.matchAll(/data-fold="([^"]*)"/g), m => fake_details(m[1])) },
  querySelectorAll(sel) { return sel.includes('[open]') ? this.details.filter(d => d.open) : this.details },
})
const divs = { '.instances': fake_div(), '.hosts': fake_div(), '.runs': fake_div(), '.tasks': fake_div(), '.footer': fake_div(), '.sync': fake_div() }
const items = {
  'chat-id': { id: 'chat-id', name: '#chat/topic' },
  'vault-id': { id: 'vault-id', name: '#vault', _global_store: { _bridge: { updated: now - 5000, host: 'm3ultra.local', boot: now - 2 * 3600000, runs: { '5ad5b172': { item: 'chat-id', persona: 'default' } } } } },
}
const env = {
  entries: Object.entries,
  keys: Object.keys,
  is_array: Array.isArray,
  is_string: x => typeof x === 'string',
  str: String,
  is_numeric: x => !isNaN(parseFloat(x)),
  array: (n, f) => Array.from({ length: n }, (_, k) => f(k)),
  apply: (a, f) => { for (let i = 0; i < a.length; i++) a[i] = f(a[i]); return a },
  _: {
    maxBy: (a, key) => a.reduce((x, y) => (x[key] > y[key] ? x : y)),
    escape: s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    groupBy: (a, f) => a.reduce((g, x) => ((g[f(x)] ??= []).push(x), g), {}),
    size: o => Object.keys(o).length,
  },
  group: (a, f) => env._.groupBy(a, f),
  size: o => env._.size(o),
  round: Math.round,
  fatal: m => { throw new Error(m) },
  _item: key => { // by id, or by UNIQUE case-insensitive name (as the app's _item(name))
    if (items[key]) return items[key]
    const named = Object.values(items).filter(i => i.name?.toLowerCase() === String(key).toLowerCase())
    return named.length === 1 ? named[0] : null
  },
  Date: class extends Date { static now() { return clock.now } },
  Math,
  Object,
  console,
  marked,
  elem: s => divs[s] ?? null,
  _instances: [],
  UAParser: class { constructor() {} getOS() { return { name: 'os' } } getResult() { return { os: { name: 'os' }, browser: { name: 'b' } } } },
}
const saves = []
env._this = { id: 'status-id', store: {}, save_global_store: opts => saves.push(opts), _global_store: {} }
const ctx = vm.createContext(env)
vm.runInContext(tableSrc[0] + '\n' + block[1], ctx)
const run = code => vm.runInContext(code, ctx)

// the snapshot and the ages
check('snapshot: the newest entry wins; entries without a stamp are skipped; none is null',
  [run(`status_snapshot({a: {updated: 5}, b: {updated: 9}, c: {}, d: null})`).host, run('status_snapshot({})'), run('status_snapshot({c: {}})')], ['b', null, null])
check('ages as list_agents.sh prints them, with days past 24 hours, never negative', [run('status_age(7000)'), run('status_age(182000)'), run('status_age(7500000)'), run('status_age(5129 * 3600000 + 5 * 60000)'), run('status_age(-5)')], ['7s', '3m02s', '2h05m', '213d17h05m', '0s'])
check('cells: literal text (a pipe cannot split the row, markup stays text); an empty value is ·', [run("status_cell('rg a | b <x>')"), run("status_cell('')"), run('status_cell(null)')], ['rg a \\| b \\<x\\>', '·', '·'])
check('display forms: no .local, no _agent, an id in code style without backticks, an age with its ago unbroken', [run("status_host_name('m3ultra.local')"), run("status_host_name('gen14')"), run("status_agent_name('supervisor_agent')"), run("status_id('aa11bb22')"), run("status_id('a`b')"), run('status_id(null)'), run('status_ago(65000)')], ['m3ultra', 'gen14', 'supervisor', '`aa11bb22`', '`ab`', '·', '1m05s&nbsp;ago'])

// the coordinator's roles over the observed set
const coordinator = `{
  m3: {started: ${now - 10 * MIN}, heartbeat: ${now - 30000}, status: 'ready', running_tasks: ['tasks.hello.hello', 'tasks.b.c'], suspended: false},
  m4: {started: ${now - 5 * MIN}, heartbeat: ${now - 60000}, status: 'initializing', running_tasks: [], suspended: false},
  old: {started: ${now - 99 * MIN}, heartbeat: ${now - 4 * MIN}, status: 'ready', running_tasks: [], suspended: false},
  susp: {started: ${now}, heartbeat: ${now}, status: 'ready', running_tasks: [], suspended: true},
}`
check('roles: the live host started last is primary even when suspended (the coordinator elects it and shows the suspension), the other live ones standby, a stale heartbeat stale',
  run(`status_roles(${coordinator}, false, ${now})`), { m3: 'standby', m4: 'standby', old: 'stale', susp: 'suspended' })
check('roles: the global marker suspends every host', run(`status_roles(${coordinator}, true, ${now})`), { m3: 'suspended', m4: 'suspended', old: 'suspended', susp: 'suspended' })

// the entries of two publishing hosts: m3's the newest (the snapshot), m4's stale
const entry_m3 = `{v: 1, updated: ${now - 20000}, boot: ${now - 3600000}, publisher: 'bridge', unreadable: 1,
  runs: [
    {state: 'aa11bb22', run: '5ad5b172', agent: 'supervisor_agent', name: null, host: 'm3', pid: 1, started: ${now - 65000}, alive: true, cost: 0.1234, subscription: true, run_file: 'runs/x.md'},
    {state: 'cc33dd44', run: null, agent: 'review', name: 'nightly', host: 'm3', pid: 2, started: ${now - 7500000}, alive: false, cost: null, subscription: false, run_file: null},
    {state: 'ee55ff66', run: '5ad5b172', agent: null, name: 'remote', host: 'other', pid: 3, started: ${now - 1000}, alive: null, cost: 2, subscription: false, run_file: null},
  ],
  finished: [
    {state: '11223344', run: null, agent: 'worker', name: null, host: 'm3', started: ${now - 100000}, finished: ${now - 40000}, elapsed: 60.5, status: 'ok', error: null, cost: 2.5, subscription: false, modified: ${now - 40000}},
    {state: '55667788', run: null, agent: 'worker', name: null, host: 'm3', started: ${now - 100000}, finished: ${now - 50000}, elapsed: 1.2, status: 'error', error: 'RuntimeError: boom | bang', cost: null, subscription: true, modified: ${now - 50000}},
    {state: 'ddeeff00', run: null, agent: 'orphan', name: null, host: 'm3', started: ${now - 100000}, finished: null, elapsed: null, status: null, error: null, cost: null, subscription: false, modified: ${now - 3000}},
  ],
  tasks: [
    {name: 'tasks.never', task: 'tasks.never', last_run: null, host: null, next_run: null},
    {name: 'tasks.b.c', task: 'bin/tasks/b.py', last_run: ${now - 60000}, host: 'm4', next_run: ${now + 125000}},
    {name: 'tasks.hello.hello', task: 'bin/tasks/hello.py:5', last_run: ${now - 3600000}, host: 'm3', next_run: ${now - 1}},
    {name: 'tasks.z.soon', task: 'bin/tasks/z.py', last_run: ${now - 60000}, host: 'm4', next_run: ${now + 5000}},
  ],
  hosts: ${coordinator}, suspended_all: false,
  sync_loop: {time: ${now - 90000}, paused: false, holds: 0, pending: 2, runs: 719, last_run: {status: 'applied', observation: 'complete', refusal: null, mutations: 0}},
  obsidian: {status: 'uploading', fresh: true, error: false, paused: false, retries: 6, skipped: 2, log: ['17:06:30 Connected', '17:06:31 ERR ENOENT tmp/x.lock', '17:06:32 Uploading a/b <c>']},
  omitted: {finished: 3}}`
const entry_m4 = `{v: 1, updated: ${now - 4 * MIN}, boot: ${now - 5 * MIN}, publisher: 'cli', runs: [], finished: [], tasks: [], hosts: {}, suspended_all: false, sync_loop: null, obsidian: {status: 'synced', fresh: true, error: false, paused: false, retries: 0, skipped: 0, log: []}, unreadable: 0}`
run(`_this._global_store = {_owner: {}, _status: {v: 1, hosts: {m3: ${entry_m3}, m4: ${entry_m4}}}}`)
const warn = t => `<span class="warn">${t}</span>`
const mark = name => `<mark class="link" title="${name}" onmousedown="_handleTagClick('status-id','${name}','${name}',event)" onclick="event.preventDefault();event.stopPropagation();">${name}</mark>`
const hostRows = run(`status_host_rows(status_hosts(), status_snapshot(status_hosts()), ${now})`)
check('hosts: a punctuated host name is a literal cell, its .local suffix dropped', run(`status_host_rows({'a|b.c.local': {updated: ${now}}}, null, ${now})`)[0][0], 'a\\|b\\.c')
check('hosts: a publishing host with its listing age and boot, its coordinator role, status, heartbeat and tasks', hostRows[0], ['m3', '20s&nbsp;ago', '1h00m', 'standby', 'ready', '30s&nbsp;ago', 'tasks\\.hello\\.hello, tasks\\.b\\.c'])
check('hosts: a stale publisher is marked; its coordinator row is a standby', hostRows[1], ['m4', '4m00s&nbsp;ago ' + warn('stale'), '5m00s', 'standby', 'initializing', '1m00s&nbsp;ago', '·'])
check('hosts: a coordinator-only host has no listing; a stale heartbeat is marked; a suspended one says so', [hostRows[2], hostRows[3]], [['old', '·', '·', warn('stale'), 'ready', '4m00s&nbsp;ago', '·'], ['susp', '·', '·', 'suspended', 'ready', '0s&nbsp;ago', '·']])
const syncHtml = run('status_sync_html(status_hosts())')
check('sync: a busy client in the warning style with its backlogs and a log fold-out (one clipped line each, the full line in the tooltip, escaped); a synced fresh one plain without a fold-out', syncHtml,
  '<p><em>sync on m3: <span class="warn">uploading · 6 retries · 2 skipped</span></em></p><details data-fold="sync-m3"><summary onclick="event.stopPropagation()">sync log</summary><div class="log"><div title="17:06:30 Connected">17:06:30 Connected</div><div title="17:06:31 ERR ENOENT tmp/x.lock">17:06:31 ERR ENOENT tmp/x.lock</div><div title="17:06:32 Uploading a/b &lt;c&gt;">17:06:32 Uploading a/b &lt;c&gt;</div></div></details><p><em>sync on m4: synced</em></p>')
check('sync: stale, paused and the error flag read in the line (the messages are in the log)', run(`status_sync_html({h: {obsidian: {status: 'resumed', fresh: false, error: true, paused: true, retries: 0, skipped: 0, log: []}}})`),
  '<p><em>sync on h: <span class="warn">resumed · paused · stale · error</span></em></p>')
check('sync: a host without the plugin\'s file shows nothing', run(`status_sync_html({h: {obsidian: null}, g: {}})`), '')
const stamp = run(`status_stamp(status_snapshot(status_hosts()), vault_listing(), ${now})`)
check('stamp: one part per line: the snapshot origin, the bridge from the #vault store (no .local), the sync loop observation, the unreadable count, the #vault link',
  [stamp.length, /^snapshot from m3 at .* \(20s&nbsp;ago\)$/.test(stamp[0]), stamp[1], /^sync loop last run applied at .* \(1m30s&nbsp;ago\), 0 holds, 2 pending$/.test(stamp[2]), stamp[3], stamp[4].startsWith('actions on <mark class="link" title="#vault"') && stamp[4].endsWith('>#vault</mark>')], [5, true, 'bridge on m3ultra listed 5s&nbsp;ago, up 2h00m', true, '1 unreadable state files', true])
check('stamp: without any entry the note says so', run(`status_stamp(null, null, ${now})`), ['no status yet: the bridge publishes one when it starts'])
const vaultItemForStamp = items['vault-id']
delete items['vault-id']
check('stamp: without a #vault item there is no actions link', run(`status_stamp(status_snapshot(status_hosts()), null, ${now})`).some(p => p.includes('actions on')), false)
items['vault-id'] = vaultItemForStamp
check('stamp: a paused loop without a last result (a pause or an exit clears it), no bridge listing', run(`status_stamp({host: 'h', entry: {updated: ${now}, sync_loop: {time: null, paused: true, holds: 1, pending: 0, last_run: null}, unreadable: 0}}, null, ${now})`)[1], 'sync loop paused, no last result, 1 holds, 0 pending')
const runRows = run(`status_run_rows(status_snapshot(status_hosts()), vault_listing(), ${now})`)
check('runs: a live run with its cost in cents and the chat item the #vault listing names for its bridge id; the id in code style, the agent without _agent', runRows[0], ['`aa11bb22`', 'supervisor', 'm3', '1m05s', '$0.12&nbsp;(sub)', 'running', mark('#chat/topic')])
check('runs: a dead row (an orphaned state file) in the warning style, the agent and run names joined, its elapsed since the start, no bridge id: no link', runRows[1], ['`cc33dd44`', 'review \\/ nightly', 'm3', '2h05m', '·', warn('dead'), '·'])
check('runs: another host\'s file is unjudged (@host); its bridge id still links', runRows[2], ['`ee55ff66`', 'remote', 'other', '1s', '$2.00', '@other', mark('#chat/topic')])
const vaultItem = items['vault-id']
delete items['vault-id']
check('runs: a missing #vault item leaves the rows without links and breaks nothing', run(`status_run_rows(status_snapshot(status_hosts()), vault_listing(), ${now})`).map(r => r[6]), ['·', '·', '·'])
items['vault-id'] = vaultItem
check('runs: no snapshot renders no rows', run(`status_run_rows(null, vault_listing(), ${now})`), [])
const finishedRows = run(`status_finished_rows(status_snapshot(status_hosts()), ${now})`)
check('finished: an ok run, an error run with its first line as a literal cell, a file clean.sh moved shows its last write (nothing invented)', finishedRows,
  [['`11223344`', 'worker', 'm3', '40s&nbsp;ago', '1m00s', 'ok', '$2.50'], ['`55667788`', 'worker', 'm3', '50s&nbsp;ago', '1s', warn('error') + ' RuntimeError\\: boom \\| bang', '·&nbsp;(sub)'], ['`ddeeff00`', 'orphan', 'm3', 'written 3s&nbsp;ago', '·', '·', '·']])
check('tasks: ordered by state (the running ones first, alphabetical), the host column the running host (m3 runs b.c, last run on m4), a countdown, the never-run last; a suspended host is marked', run(`status_task_rows(status_snapshot(status_hosts()), ${now})`),
  [['bin\\/tasks\\/b\\.py', 'running', '1m00s&nbsp;ago', 'm3'], ['bin\\/tasks\\/hello\\.py\\:5', 'running', '1h00m&nbsp;ago', 'm3'], ['bin\\/tasks\\/z\\.py', '5s', '1m00s&nbsp;ago', 'm4'], ['tasks\\.never', '·', '·', '·']])
check('tasks: once nothing runs, due first, then by the next run (the sooner before the later), the never-run last', run(`(() => { const s = status_snapshot(status_hosts()); const saved = s.entry.hosts.m3.running_tasks; s.entry.hosts.m3.running_tasks = []; const rows = status_task_rows(s, ${now}); s.entry.hosts.m3.running_tasks = saved; return rows.map(r => [r[0], r[1]]) })()`), [['bin\\/tasks\\/hello\\.py\\:5', 'due'], ['bin\\/tasks\\/z\\.py', '5s'], ['bin\\/tasks\\/b\\.py', '2m05s'], ['tasks\\.never', '·']])
check('tasks: the global suspension marks every row', run(`(() => { const s = status_snapshot(status_hosts()); s.entry.suspended_all = true; const rows = status_task_rows(s, ${now}); s.entry.suspended_all = false; return rows.map(r => r[3]) })()`), ['m3 ' + warn('suspended'), 'm3 ' + warn('suspended'), 'm4 ' + warn('suspended'), '· ' + warn('suspended')])

// the real parser over the tables: one body row per entry, the literal cells intact
const hostsHtml = marked.parse(run(`status_hosts_md(${now})`))
check('parser: the hosts table has one body row per host and no stamp', [(hostsHtml.match(/<tr>/g) || []).length, hostsHtml.includes('snapshot from')], [5, false])
check('parser: explicit alignments, the header following its column (a duration right, a name left), whatever the first row holds', [hostsHtml.includes('<th align="right">listed</th>'), hostsHtml.includes('<td align="right">20s&nbsp;ago</td>'), hostsHtml.includes('<th align="left">role</th>'), hostsHtml.includes('<td align="left">standby</td>')], [true, true, true, true])
const footerHtml = marked.parse(run(`status_footer_md(${now})`))
check('parser: the footer is one italic paragraph per part, the link mark intact', [(footerHtml.match(/<p><em>/g) || []).length, footerHtml.includes(mark('#vault')), footerHtml.includes('20s&nbsp;ago')], [5, true, true])
const runsHtml = run(`status_runs_html(${now})`)
check('parser: the running table with the link mark and the warning span, then the fold-out with the finished table and the omitted count',
  [(runsHtml.match(/<tbody>/g) || []).length, runsHtml.includes(mark('#chat/topic')), runsHtml.includes(warn('dead')), /<details data-fold="finished"><summary onclick="event.stopPropagation\(\)">finished \(24 h\): 3 \(3 finished omitted\)<\/summary>/.test(runsHtml), runsHtml.includes('boom | bang'), runsHtml.includes('<code>aa11bb22</code>'), runsHtml.includes('<th align="right">elapsed</th>'), runsHtml.includes('<th align="right">cost</th>')], [2, true, true, true, true, true, true, true])
const tasksHtml = marked.parse(run(`status_tasks_md(${now})`))
check('parser: the tasks table renders the location literally, its next and last columns right-aligned under their headers', [(tasksHtml.match(/<tr>/g) || []).length, tasksHtml.includes('bin/tasks/hello.py:5</td>'), tasksHtml.includes('<th align="right">next</th>'), tasksHtml.includes('<td align="right">running</td>')], [5, true, true, true])

// the startup script: an immediate render of every section, the one-second task, ticking ages
const script = item.match(/<script _uncached>\n([\s\S]*?)<\/script>/)
if (!script) throw new Error('no _uncached script in status.md')
const tasks = []
env.dispatch_task = (name, fn, delay, repeat) => tasks.push({ name, fn, delay, repeat })
run(script[1])
check('the script renders the instances line, the sections, the sync lines and the footer at once and registers the task', [divs['.instances'].writes, divs['.hosts'].writes, divs['.sync'].writes, divs['.runs'].writes, divs['.tasks'].writes, divs['.footer'].writes, tasks.map(t => [t.name, t.delay, t.repeat])], [1, 1, 1, 1, 1, 1, [['update', 1000, 1000]]])
check('the instances line keeps its own rendering, the reminder after the summary', divs['.instances'].innerHTML.startsWith('<p>0 instances live on ~0 devices (names from <code>/device &lt;name&gt;</code>):'), true)
// the instances with a device name (/device <name>): the name in place of the ip with the ip in
// its tooltip; without one the ip as before; a local client shows the server's host name
const instance = (extra) => ({ user_agent: 'ua', screen_size: { width: 1, height: 2 }, focus_time: clock.now, update_time: clock.now, client_ip: '1.2.3.4', server_name: 'srv', server_domain: 'olcan.com', screen_colors: { color_depth: 24 }, hardware_concurrency: 8, gpu: 'g', ...extra })
env._instances = [instance({ device_name: 'gen14 <x>' }), instance({}), instance({ client_ip: '::1' })]
run('update_status()')
check('instances: the device name replaces the ip (escaped, the ip in the tooltip); the others keep the ip or the local server name', [divs['.instances'].innerHTML.includes('<span title="1.2.3.4">gen14 &lt;x&gt;</span>'), divs['.instances'].innerHTML.includes('1.2.3.4<br>'), divs['.instances'].innerHTML.includes('srv<br>')], [true, true, true])
// a name is never interpreted: markdown punctuation (a pipe, emphasis, a backslash), quotes,
// angle brackets and ampersands stay text through the real parser, the row keeps its four cells,
// the tooltip and the domain line stay intact, a newline is flattened
env._instances = [instance({ device_name: 'gen14 | **office** "q" <b> & \\x\nnext' })]
run('update_status()')
const named = divs['.instances'].innerHTML
check('instances: the name is a literal cell through the parser', [(named.match(/<td/g) || []).length, named.includes('<span title="1.2.3.4">gen14 | **office** &quot;q&quot; &lt;b&gt; &amp; \\x next</span><br>&nbsp;&nbsp;↳ olcan.com'), named.includes('<strong>')], [4, true, false])
// the sync facts (2026-09-30): the sync age as a third line under the focus and update ages, `?`
// for a record without one (an older app, or no server snapshot yet); the note under the domain
// line names the recovery reload that produced the page and the last resume probe; a record
// without either has no note
env._instances = [
  instance({ sync_time: clock.now - 7000, probe: { time: clock.now - 30000, hidden_ms: 125000, ms: 412, outcome: 'ok' }, reloaded: { reason: 'probe', time: clock.now - 90000, hidden_ms: 7200000, ms: 8003 } }),
  instance({ sync_time: clock.now - 2000, reloaded: { reason: 'restore', time: clock.now - 5000 } }),
  instance({}),
  instance({ sync_time: clock.now, probe: { time: clock.now, hidden_ms: 0, ms: 1, outcome: '<b>ok</b> & "x"' } }), // a foreign value stays text
]
run('update_status()')
const synced = divs['.instances'].innerHTML
check('instances: the sync age under the ages, `?` without one', [synced.includes('0s<br>0s<br>7s</td>'), synced.includes('0s<br>0s<br>2s</td>'), synced.includes('0s<br>0s<br>?</td>')], [true, true, true])
check('instances: the recovery reload and the probe in the note after the domain line, a foreign value escaped', [
  synced.includes('↳ olcan.com<br>&nbsp;&nbsp;reloaded 90s ago (probe timeout after 8003ms, hidden 7200s) · probe ok 412ms (hidden 125s, 30s ago)</td>'),
  synced.includes('↳ olcan.com<br>&nbsp;&nbsp;reloaded 5s ago (page-cache restore)</td>'),
  (synced.match(/↳ olcan.com<\/td>/g) || []).length,
  synced.includes('probe &lt;b&gt;ok&lt;/b&gt; &amp; &quot;x&quot; 1ms (hidden 0s, 0s ago)</td>'),
  synced.includes('<b>ok</b>'),
], [true, true, 1, true, false])
// the wake history (2026-12-15): plain-words latest wake + earlier answer times (newest first),
// silent when absent or empty, and hostile server records never throw, slow down, or render unapproved strings
env._instances = [
  instance({ wakes: [] }),
  instance({
    wakes: [
      { time: clock.now - 300_000, hidden_ms: 60_000, outcome: 'ok', ms: 200 },
      { time: clock.now - 240_000, hidden_ms: 180_000, outcome: 'held', ms: 3000, reason: 'the restart is off', late: { outcome: 'timeout', ms: 60_000 } },
      { time: clock.now - 180_000, hidden_ms: 90_000, outcome: 'ok', ms: 400 },
      { time: clock.now - 120_000, hidden_ms: 45_000, outcome: 'ok', ms: 300 },
      { time: clock.now - 40_000, hidden_ms: 720_000, outcome: 'ok', ms: 400, hide: { ops: 0, owes: false }, woke: { ops: 0, owes: false } },
    ],
  }),
  instance({
    wakes: [
      {
        time: clock.now - 40_000, hidden_ms: 720_000, outcome: 'held', ms: 3000, reason: 'the restart is off',
        late: { outcome: 'ok', ms: 7200 },
        dry: { trigger: 'timer', outcome: 'restart', ms: 12 },
        hide: { ops: 2, owes: true },
        woke: { ops: 0, owes: false },
      },
    ],
  }),
  instance({
    wakes: [
      {
        time: clock.now - 10_000, hidden_ms: 45_000, outcome: 'held', ms: 80, reason: 'the restart is off',
        dry: { trigger: 'unavailable', outcome: 'held', reason: 'could not confirm pending writes cleared', ms: 250 },
        hide: { ops: 0, owes: false },
        woke: { ops: 1, owes: false },
      },
    ],
  }),
  instance({
    wakes: [
      { time: clock.now - 90_000, hidden_ms: 60_000, outcome: 'error', ms: 50 },
      { time: clock.now - 80_000, hidden_ms: 60_000, outcome: 'restart', ms: 3000 },
      { time: clock.now - 70_000, hidden_ms: 60_000, outcome: 'held', ms: 3000, reason: "not the phone's app", late: { outcome: 'ok', ms: 7200 } },
      { time: clock.now - 60_000, hidden_ms: 60_000, outcome: 'held', ms: 3000, reason: "not the phone's app", late: { outcome: 'error', ms: 5100, code: 'unavailable' } },
      { time: clock.now - 50_000, hidden_ms: 60_000, outcome: 'held', ms: 80, reason: 'the restart is off', dry: { trigger: 'unavailable', outcome: 'restart', ms: 5 } },
      { time: clock.now - 40_000, hidden_ms: 60_000, outcome: 'held', ms: 3000, reason: "not the phone's app" },
      {
        time: clock.now - 10_000, hidden_ms: 3_900_000, outcome: 'held', ms: 3000, reason: 'the restart is off',
        late: { outcome: 'ok', ms: 3200 },
        dry: { trigger: 'timer', outcome: 'answered_first', ms: 150 },
        hide: { ops: 0, owes: true },
        woke: { ops: 2, owes: true },
      },
    ],
  }),
  instance({
    wakes: [
      {
        time: clock.now - 10_000, hidden_ms: 120_000, outcome: 'held', ms: 3000, reason: 'the restart is off',
        late: { outcome: 'error', ms: 3100, code: 'permission-denied' },
        dry: { trigger: 'timer', outcome: 'read_failed', code: 'permission-denied', ms: 100 },
      },
    ],
  }),
  instance({
    wakes: [
      {
        time: clock.now - 20_000, hidden_ms: 300_000, outcome: 'held', ms: 3000, reason: "not the phone's app",
        late: { outcome: 'error', ms: 4500 },
      },
    ],
  }),
  instance({
    wakes: [{ time: clock.now - 15_000, hidden_ms: 180_000, outcome: 'restart', ms: 3000 }],
  }),
  instance({
    wakes: [{ time: clock.now - 15_000, hidden_ms: 180_000, outcome: 'error', ms: 50 }],
  }),
  instance({
    wakes: [{ time: clock.now - 5_000, hidden_ms: 180_000, outcome: 'held', ms: 3000, reason: 'the restart is off' }],
  }),
]
run('update_status()')
const wakesHtml = divs['.instances'].innerHTML
check('instances wakes: empty array shows nothing new; ok wake and earlier line newest first; zero unconfirmed omitted', [
  (wakesHtml.match(/↳ olcan.com<\/td>/g) || []).length,
  wakesHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 40s ago: away 12m, the server answered in 0.4 s<br>&nbsp;&nbsp;earlier: 0.3 s, 0.4 s, none in 60 s, 0.2 s</td>'),
], [1, true])
check('instances wakes: held + late ok + dry restart + hide unconfirmed (single wake has no earlier line)', [
  wakesHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 40s ago: away 12m, no answer in 3 s, answered after 7.2 s; with the proposed write check, would restart; at the hide: 2 unconfirmed, a hidden save owed</td>'),
], [true])
check('instances wakes: unavailable trigger + dry hold reason + woke unconfirmed', [
  wakesHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 10s ago: away 45s, the read failed (unavailable); with the proposed write check, would hold: could not confirm pending writes cleared; at the wake: 1 unconfirmed</td>'),
], [true])
check('instances wakes: dry answered_first, hide owes only + woke both, and every earlier summary shape', [
  wakesHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 10s ago: away 1h 5m, no answer in 3 s, answered after 3.2 s; with the proposed write check, not needed, the server answered first; at the hide: a hidden save owed; at the wake: 2 unconfirmed, a hidden save owed<br>&nbsp;&nbsp;earlier: none in 3 s, failed (unavailable), failed (unavailable), 7.2 s, restart (3 s), failed</td>'),
], [true])
check('instances wakes: dry read_failed with code, desktop held without dry (apostrophe escaped), restart, error, held awaiting late', [
  wakesHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 10s ago: away 2m, no answer in 3 s, failed after 3.1 s (permission-denied); with the proposed write check, not needed, the read failed (permission-denied)</td>'),
  wakesHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 20s ago: away 5m, no answer in 3 s, failed after 4.5 s; held: not the phone&#39;s app</td>'),
  wakesHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 15s ago: away 3m, no answer in 3 s, restart requested</td>'),
  wakesHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 15s ago: away 3m, the read failed</td>'),
  wakesHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 5s ago: away 3m, no answer in 3 s; held: the restart is off</td>'),
], [true, true, true, true, true])

// hostile wake records: wrong types, markup/scripts/pipes/prototype keys in every slot, huge array
env._instances = [
  instance({ wakes: null }),
  instance({ wakes: '<script>alert(1)</script>' }),
  instance({ wakes: 42 }),
  instance({ wakes: { length: 1, 0: { time: clock.now, outcome: 'ok', ms: 100 } } }),
  instance({ wakes: [null, 123, '<b>x</b>', []] }),
]
run('update_status()')
const badTypeHtml = divs['.instances'].innerHTML
check('instances wakes hostile: wrong types and non-object items render nothing new and never throw', [
  (badTypeHtml.match(/↳ olcan.com<\/td>/g) || []).length,
  badTypeHtml.includes('<script'),
  badTypeHtml.includes('<b>'),
], [5, false, false])

env._instances = [
  instance({
    wakes: [{
      time: '<script>t</script>',
      hidden_ms: '<img src=x>',
      ms: '<b>1</b>',
      outcome: '<script>alert(1)</script>',
      reason: '| **evil**',
      late: { outcome: '<svg>', ms: 'x', code: '<script>c</script>' },
      dry: { trigger: '<a>', outcome: '<script>d</script>', reason: '<b>r</b>', code: '<i>e</i>', ms: 'x' },
      hide: { ops: '<script>o</script>', owes: '<script>w</script>' },
      woke: { ops: -5, owes: 'yes' },
    }],
  }),
  instance({
    wakes: [{
      time: clock.now - 5_000, hidden_ms: 60_000, outcome: 'held', ms: 3000,
      reason: '<b>bad-reason</b> | **bold**',
      late: { outcome: 'error', ms: 5000, code: '<img src=x onerror=alert(1)>' },
    }],
  }),
  instance({
    wakes: [{
      time: clock.now - 5_000, hidden_ms: 60_000, outcome: 'held', ms: 3000, reason: 'the restart is off',
      dry: { trigger: 'timer', outcome: 'held', reason: '<script>bad-dry</script> | **x**', ms: 10 },
    }],
  }),
  instance({
    wakes: [{
      time: clock.now - 5_000, hidden_ms: 60_000, outcome: 'held', ms: 3000, reason: 'the restart is off',
      dry: { trigger: 'timer', outcome: 'read_failed', code: '<svg/onload=1>', ms: 10 },
    }],
  }),
  instance({
    wakes: [{
      time: clock.now - 5_000, hidden_ms: 60_000, outcome: 'held', ms: 3000,
      reason: '__proto__',
      late: { outcome: 'constructor', ms: 5000, code: 'toString' },
    }],
  }),
]
run('update_status()')
const hostileHtml = divs['.instances'].innerHTML
check('instances wakes hostile: markup, scripts, pipes, and unknown/prototype words never render (shown as ?) and keep 4 table cells per row', [
  (hostileHtml.match(/<td/g) || []).length,
  /<script|<img|<svg|<b>|<i>|<a>|onerror|onload|<strong>|evil|bad-reason|bad-dry|__proto__|constructor|toString/.test(hostileHtml),
  hostileHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake ? ago: away ?, ?; ?</td>'),
  hostileHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 5s ago: away 1m, no answer in 3 s, failed after 5 s (?); held: ?</td>'),
  hostileHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 5s ago: away 1m, no answer in 3 s; with the proposed write check, would hold: ?</td>'),
  hostileHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 5s ago: away 1m, no answer in 3 s; with the proposed write check, not needed, the read failed (?)</td>'),
  hostileHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 5s ago: away 1m, no answer in 3 s, ?; held: ?</td>'),
], [20, false, true, true, true, true, true])

const hugeNulls = new Array(200_000).fill(null)
env._instances = [instance({ wakes: hugeNulls })]
const tn0 = process.hrtime.bigint()
run('update_status()')
check('instances wakes hostile: huge all-null array stops after 8 tail slots and stays fast', [
  Number(process.hrtime.bigint() - tn0) / 1e6 < 200,
  divs['.instances'].innerHTML.includes('↳ olcan.com</td>'),
], [true, true])

// trigger without dry (hold + actual restart, both latest and earlier), timer hold with late
// unavailable (keeps wait + later failure), negative time, nine-slot throwing index 0, and
// direct wake_note escape check (isolates removing _.escape from the allow-list)
env._instances = [
  instance({
    wakes: [
      { time: clock.now - 90_000, hidden_ms: 60_000, outcome: 'held', trigger: 'unavailable', ms: 80, reason: "not the phone's app" },
      { time: clock.now - 60_000, hidden_ms: 60_000, outcome: 'restart', trigger: 'unavailable', ms: 20 },
      { time: clock.now - 20_000, hidden_ms: 60_000, outcome: 'held', trigger: 'unavailable', ms: 80, reason: "not the phone's app" },
    ],
  }),
  instance({
    wakes: [
      { time: clock.now - 15_000, hidden_ms: 180_000, outcome: 'restart', trigger: 'unavailable', ms: 20 },
    ],
  }),
  instance({
    wakes: [
      { time: clock.now - 20_000, hidden_ms: 60_000, outcome: 'held', trigger: 'timer', ms: 3000, reason: "not the phone's app", late: { outcome: 'error', ms: 5100, code: 'unavailable' } },
    ],
  }),
  instance({
    wakes: [{ time: -1, hidden_ms: 60_000, outcome: 'ok', ms: 200 }],
  }),
]
run('update_status()')
const trigHtml = divs['.instances'].innerHTML
check('instances wakes: unavailable trigger without dry (hold and restart, latest and earlier), timer hold with late unavailable, negative time', [
  trigHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 20s ago: away 1m, the read failed (unavailable); held: not the phone&#39;s app<br>&nbsp;&nbsp;earlier: restart (unavailable), failed (unavailable)</td>'),
  trigHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 15s ago: away 3m, the read failed (unavailable), restart requested</td>'),
  trigHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 20s ago: away 1m, no answer in 3 s, failed after 5.1 s (unavailable); held: not the phone&#39;s app</td>'),
  trigHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake ? ago: away 1m, the server answered in 0.2 s</td>'),
], [true, true, true, true])

// 9-slot array with a throwing getter at index 0: must never touch index 0
const nine = new Array(9)
Object.defineProperty(nine, 0, { enumerable: true, get() { throw new Error('touched index 0') } })
for (let i = 1; i <= 8; i++) nine[i] = { time: clock.now - (9 - i) * 1000, hidden_ms: 60_000, outcome: 'ok', ms: i * 100 }
env._instances = [instance({ wakes: nine })]
run('update_status()')
check('instances wakes hostile: nine-slot array never reads index 0 (throwing getter untouched)',
  divs['.instances'].innerHTML.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 1s ago: away 1m, the server answered in 0.8 s<br>&nbsp;&nbsp;earlier: 0.7 s, 0.6 s, 0.5 s, 0.4 s, 0.3 s, 0.2 s, 0.1 s</td>'), true)

// direct wake_note call (before marked.parse): catches removing _.escape even while allow-list stays intact
check('instances wakes: wake_note escapes its own output directly (apostrophe becomes &#39;)',
  run(`wake_note({ wakes: [{ time: ${clock.now - 20_000}, hidden_ms: 300_000, outcome: 'held', trigger: 'timer', ms: 3000, reason: "not the phone's app" }] })`),
  '&nbsp;&nbsp;wake 20s ago: away 5m, no answer in 3 s; held: not the phone&#39;s app')

const hugeWakes = new Array(200_000).fill('<script>boom</script>')
for (let i = 1; i <= 10; i++) hugeWakes.push({ time: clock.now - (11 - i) * 1000, hidden_ms: 60_000, outcome: 'ok', ms: i * 100 })
env._instances = [instance({ wakes: hugeWakes })]
const t0 = process.hrtime.bigint()
run('update_status()')
const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6
const hugeHtml = divs['.instances'].innerHTML
check('instances wakes hostile: huge array inspects at most 8 tail entries, stays fast, and renders no script', [
  elapsedMs < 200,
  hugeHtml.includes('<script'),
  hugeHtml.includes('↳ olcan.com<br>&nbsp;&nbsp;wake 1s ago: away 1m, the server answered in 1 s<br>&nbsp;&nbsp;earlier: 0.9 s, 0.8 s, 0.7 s, 0.6 s, 0.5 s, 0.4 s, 0.3 s</td>'),
  hugeHtml.includes('0.2 s'),
], [true, false, true, false])

env._instances = []
run('update_status()')
check('nothing saves during rendering', saves, [])
tasks[0].fn()
check('a tick without a clock change rewrites nothing', [divs['.hosts'].writes, divs['.runs'].writes, divs['.tasks'].writes], [1, 1, 1])
clock.now += 2000
tasks[0].fn()
check('a tick after two seconds advances the ages in every section and the footer', [divs['.hosts'].writes, divs['.runs'].innerHTML.includes('1m07s</td>'), divs['.hosts'].innerHTML.includes('32s&nbsp;ago</td>'), divs['.footer'].innerHTML.includes('22s&nbsp;ago')], [2, true, true, true])
items['vault-id']._global_store._bridge.runs = {}
tasks[0].fn()
check('a change of #vault alone (its listing emptied) reaches the page at the next tick: the links are gone', divs['.runs'].innerHTML.includes(mark('#chat/topic')), false)

// the fold-out memory: opened by the user, kept through a rewrite and through the item's re-render
const fold = () => divs['.runs'].details[0]
fold().click()
check('the fold-out open state is recorded by name', run('_this.store._status_open'), { finished: true })
clock.now += 1000
tasks[0].fn()
check('a rewrite re-opens the remembered fold-out', fold().open, true)
divs['.runs'] = fake_div() // the app re-rendered the item: a fresh element, the script runs again
run(script[1])
check('a re-render restores it too and registers the task again', [fold().open, tasks.length], [true, 2])
fold().click()
check('a user close is remembered', run('_this.store._status_open'), { finished: false })
check('the sync log fold-out is remembered by its host name beside the finished one', (() => { divs['.sync'].details[0].click(); return run('_this.store._status_open') })(), { finished: false, 'sync-m3': true })

// the store change handler and welcome
const before = divs['.hosts'].writes
run(`_this._global_store._status.hosts.m3.updated = ${clock.now}`)
check('a change of this store rewrites in place and reports it rendered', [run("_on_global_store_change('status-id')"), divs['.hosts'].writes], [true, before + 1])
check('a foreign store\'s change rewrites nothing and reports nothing', [run("_on_global_store_change('other-id')"), divs['.hosts'].writes], [undefined, before + 1])
run('_this._global_store = {}; _on_welcome()')
check('welcome provisions the store once, without the re-render the app forces on a save', [run('_this._global_store'), saves], [{ _owner: {} }, [{ invalidate_elem_cache: false }]])
run('_on_welcome()')
check('a provisioned store is left alone', saves.length, 1)
run(`_this._global_store = {_owner: {}}`)
tasks[0].fn()
check('without any entry the sections render their notes', [divs['.hosts'].innerHTML.includes('no hosts yet'), divs['.footer'].innerHTML.includes('no status yet'), divs['.runs'].innerHTML.startsWith('<p><em>none</em></p>'), divs['.tasks'].innerHTML.startsWith('<p><em>none</em></p>')], [true, true, true, true])

if (failures) { console.log(`${failures} failures`); process.exit(1) }
console.log('all ok')
