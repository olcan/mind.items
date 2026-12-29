#!/usr/bin/env node
// plain-node table for the updater (updater.js): the connectivity retry of the on-load checks
// (`_retry_on_connectivity`: paused-but-pending until a success, one pending retry, triggers
// during the spacing or an attempt never lost, a bounded backoff with no browser event, a
// hidden tab waits, attempts never overlap, a success disarms), the fatal-error classification
// (`is_infra_error`), and `init_updater`'s wiring under stubs (fake firebase, deferred checks,
// writes and dialogs): every install asks (the on-load catch-up and the webhooks queue through
// one confirm-and-write worker), the batch is the ids accepted at the decision, Skip drains
// without memory, a check never interleaves with a batch's writes, a stale instance stamp does
// not skip the dialog, and the REMOVED sources (`REMOVED_SOURCES`: an installed copy of a removed
// path is a removal decided before any token or GitHub call, named apart in the dialog, confirmed
// per item, deleted or kept). run: node external/mind.items/tests/updater_test.js
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { createRequire, stripTypeScriptTypes } = require('node:module')

const src = fs.readFileSync(path.join(__dirname, '..', 'updater.js'), 'utf8')
const pick = names => names.map(name => {
  // a parameter list may span lines (the retry helper's does)
  const m = src.match(new RegExp(`\\n(?:async )?function ${name}\\([\\s\\S]*?\\) \\{[\\s\\S]*?\\n\\}\\n`))
  if (!m) throw new Error(`function ${name} not found in updater.js`)
  return m[0]
})
const consts = ['RETRY_SPACING', 'RETRY_BACKOFF_MAX', 'RETRY_TIMER_ATTEMPTS', 'checked_at'].map(name => src.match(new RegExp(`\\nconst ${name} = [^\\n]*\\n`))[0]).join('')
const arrows = ['is_infra_error', 'REMOVED_SOURCES', 'removed_source'].map(name => src.match(new RegExp(`\\nconst ${name} = [\\s\\S]*?\\n\\n`))[0]).join('')
// the helper and the classification alone, no browser
const helpers = { console }
vm.createContext(helpers)
vm.runInContext(pick(['_retry_on_connectivity']).join('\n') + consts + arrows, helpers)
const { _retry_on_connectivity } = helpers
// a top-level `const` of the evaluated source is script-scoped, not a context property: read in place
const RETRY_SPACING = vm.runInContext('RETRY_SPACING', helpers)
const RETRY_TIMER_ATTEMPTS = vm.runInContext('RETRY_TIMER_ATTEMPTS', helpers)
const is_infra_error = vm.runInContext('is_infra_error', helpers)
const REASON = vm.runInContext("REMOVED_SOURCES['chat/fable.md']", helpers) // a removed source's reason

let failures = 0
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`)
  if (!ok) {
    failures++
    console.log(`     expected ${JSON.stringify(expected)}\n     actual   ${JSON.stringify(actual)}`)
  }
}
const tick = async (n = 4) => {
  for (let i = 0; i < n; i++) await new Promise(resolve => setImmediate(resolve))
}

// a fake browser: listeners by event dispatched WITHOUT awaiting them (as the browser does), a
// clock, fake timers advanced by the clock, the visibility state
const browser = () => {
  const listeners = { online: new Set(), visibilitychange: new Set() }
  const timers = new Map()
  let next_timer = 1
  const env = {
    time: 1_000_000,
    now: () => env.time,
    setTimeout: (fn, delay) => {
      const id = next_timer++
      timers.set(id, { fn, at: env.time + delay })
      return id
    },
    clearTimeout: id => timers.delete(id),
    window: { addEventListener: (t, f) => listeners[t].add(f), removeEventListener: (t, f) => listeners[t].delete(f) },
    document: {
      visibilityState: 'visible',
      addEventListener: (t, f) => listeners[t].add(f),
      removeEventListener: (t, f) => listeners[t].delete(f),
    },
    armed: () => [listeners.online.size, listeners.visibilitychange.size],
    pending: () => timers.size,
    fire: event => {
      for (const f of [...listeners[event]]) f()
    },
    advance: async ms => {
      env.time += ms
      for (const [id, t] of [...timers]) {
        if (t.at <= env.time) {
          timers.delete(id)
          t.fn()
          await tick()
        }
      }
      await tick()
    },
  }
  return env
}
// a run whose outcomes are scripted: `null` succeeds, an error fails, a function defers
const scripted = outcomes => {
  const state = { runs: 0, pending: null }
  const run = () => {
    state.runs++
    const outcome = outcomes.shift()
    if (typeof outcome == 'function') return new Promise((resolve, reject) => (state.pending = { resolve, reject }))
    return outcome ? Promise.reject(outcome) : Promise.resolve()
  }
  return { run, state }
}
const logger = logs => ({ log: m => logs.push(['log', m]), warn: m => logs.push(['warn', m]) })
// the app's persistence of a published global store, what a reader is delivered (mind.page
// src/hidden_persistence.ts: cloneState, a JSON round trip dropping undefined fields, then adopt,
// `_.defaultsDeep(pending.item, found.item)`: every field the publication leaves undefined is
// filled from the stored state, nested objects included, null and strings kept as published)
const persisted = (pending, found) => {
  const clone = value => JSON.parse(JSON.stringify(value ?? {}))
  const fill = (target, source) => {
    for (const [key, value] of Object.entries(source)) {
      if (target[key] === undefined) target[key] = value
      else if (target[key] && typeof target[key] == 'object' && value && typeof value == 'object') fill(target[key], value)
    }
    return target
  }
  return fill(clone(pending), clone(found))
}
const failed = new Error('HttpError: Failed to fetch')
const PAUSED = ['warn', 'update checks paused (Error: HttpError: Failed to fetch); retrying when the connection returns']

const retry_rows = async () => {
  {
    const env = browser()
    const logs = []
    const { run, state } = scripted([null])
    await _retry_on_connectivity(run, logger(logs), env)
    check('success: one run, nothing armed, no timer, nothing logged', [state.runs, env.armed(), env.pending(), logs], [1, [0, 0], 0, []])
  }
  {
    // early recovery: the connection returns 1 s after the failure; the retry is not dropped,
    // it runs at the end of the spacing (one pending retry, the backoff timer replaced)
    const env = browser()
    const logs = []
    const { run, state } = scripted([failed, null])
    await _retry_on_connectivity(run, logger(logs), env)
    check('failure: paused with the resume in the message, triggers armed, a backoff timer pending', [logs, env.armed(), env.pending()], [[PAUSED], [1, 1], 1])
    await env.advance(1_000)
    env.fire('online')
    await tick()
    check('early online: no attempt yet, one pending retry', [state.runs, env.pending()], [1, 1])
    await env.advance(RETRY_SPACING)
    check('the spacing over: the retry ran, succeeded, disarmed, no timer', [state.runs, env.armed(), env.pending()], [2, [0, 0], 0])
    check('the retry logged', logs.slice(1), [['log', 'retrying update checks']])
  }
  {
    // recovery during an outstanding attempt: the trigger is honored after the attempt fails
    const env = browser()
    const logs = []
    const { run, state } = scripted([failed, () => {}, null])
    await _retry_on_connectivity(run, logger(logs), env)
    await env.advance(RETRY_SPACING) // the backoff timer: the second attempt starts, deferred
    check('the timer retried: an attempt in flight', [state.runs, !!state.pending], [2, true])
    env.fire('online') // the connection returns while the request is still out
    await tick()
    check('a trigger during an attempt starts nothing', state.runs, 2)
    state.pending.reject(failed)
    await tick()
    check('the attempt failed: the trigger honored as one pending retry', [state.runs, env.pending()], [2, 1])
    await env.advance(RETRY_SPACING)
    check('then the retry ran and succeeded', [state.runs, env.armed(), env.pending()], [3, [0, 0], 0])
  }
  {
    // recovery without any browser event: the bounded backoff timer retries on its own
    const env = browser()
    const logs = []
    const { run, state } = scripted([failed, failed, failed, null])
    await _retry_on_connectivity(run, logger(logs), env)
    await env.advance(RETRY_SPACING) // 30 s
    await env.advance(RETRY_SPACING * 2) // 60 s
    await env.advance(RETRY_SPACING * 4) // 120 s
    check('the backoff retried on its own until a success', [state.runs, env.armed(), env.pending()], [4, [0, 0], 0])
    check('every retry logged, every failure repeated the pause', logs.map(l => l[0]), ['warn', 'log', 'warn', 'log', 'warn', 'log'])
  }
  {
    // a hidden tab: timers and events wait for the tab to be shown again
    const env = browser()
    const logs = []
    const { run, state } = scripted([failed, null])
    await _retry_on_connectivity(run, logger(logs), env)
    env.document.visibilityState = 'hidden'
    await env.advance(RETRY_SPACING)
    env.fire('online')
    await tick()
    check('hidden: nothing ran', [state.runs, env.armed()], [1, [1, 1]])
    env.document.visibilityState = 'visible'
    env.fire('visibilitychange')
    await tick()
    check('shown again: the retry ran and succeeded', [state.runs, env.armed(), env.pending()], [2, [0, 0], 0])
  }
  {
    // the timer-driven attempts are bounded; events keep retrying afterwards
    const env = browser()
    const logs = []
    const outcomes = Array.from({ length: RETRY_TIMER_ATTEMPTS + 1 }, () => failed)
    outcomes.push(null)
    const { run, state } = scripted(outcomes)
    await _retry_on_connectivity(run, logger(logs), env)
    for (let i = 0; i < RETRY_TIMER_ATTEMPTS + 2; i++) await env.advance(11 * 60_000)
    check('the timer stopped after its bound, the listeners stayed', [state.runs, env.pending(), env.armed()], [RETRY_TIMER_ATTEMPTS + 1, 0, [1, 1]])
    env.fire('online')
    await tick()
    check('an event still retries, and the success disarms', [state.runs, env.armed()], [RETRY_TIMER_ATTEMPTS + 2, [0, 0]])
  }
  {
    // default env: browser timers require global `this` (calling `env.setTimeout` / `env.clearTimeout`
    // as methods of the plain default `env` object threw TypeError: Illegal invocation)
    const listeners = { online: new Set(), visibilitychange: new Set() }
    const timers = new Map()
    let next_timer = 1
    let time = 1_000_000
    const ctx = {
      console,
      Date: { now: () => time },
      window: { addEventListener: (t, f) => listeners[t].add(f), removeEventListener: (t, f) => listeners[t].delete(f) },
      document: {
        visibilityState: 'visible',
        addEventListener: (t, f) => listeners[t].add(f),
        removeEventListener: (t, f) => listeners[t].delete(f),
      },
      setTimeout(fn, delay) {
        if (this !== global_obj) throw new TypeError('Illegal invocation')
        const id = next_timer++
        timers.set(id, { fn, at: time + delay })
        return id
      },
      clearTimeout(id) {
        if (this !== global_obj) throw new TypeError('Illegal invocation')
        timers.delete(id)
      },
    }
    vm.createContext(ctx)
    const global_obj = vm.runInContext('globalThis', ctx)
    vm.runInContext(pick(['_retry_on_connectivity']).join('\n') + consts + arrows, ctx)
    const logs = []
    const { run, state } = scripted([failed, null])
    let err = null
    try {
      await ctx._retry_on_connectivity(run, logger(logs))
      time += RETRY_SPACING
      for (const f of [...listeners.online]) f()
      await tick()
    } catch (e) {
      err = String(e)
    }
    check(
      'default env: global setTimeout and clearTimeout keep global this across retry and disarm',
      [err, state.runs, timers.size, listeners.online.size, listeners.visibilitychange.size],
      [null, 2, 0, 0, 0]
    )
  }
  check('infra: a plain fetch failure', is_infra_error(new TypeError('Failed to fetch')), true)
  check('infra: safari wording', is_infra_error({ message: 'Load failed' }), true)
  check('infra: a rate limit', is_infra_error({ status: 403, message: 'rate limit' }), true)
  check('infra: a server error', is_infra_error({ status: 502, message: 'bad gateway' }), true)
  check('item-specific: a missing file', is_infra_error({ status: 404, message: 'Not Found' }), false)
}

// init_updater under stubs: the items, their checks and writes, the dialogs, the webhooks;
// `real_check` runs the REAL check_updates (its GitHub client faked: page.github) instead of
// the stub, for the check's own side effects (the pushable mark); `real_update` the REAL
// update_item (its removal branch: the confirm and the item's `delete`)
const wiring = ({ real_check = false, real_update = false, timers = false } = {}) => {
  const page = {
    logs: [],
    writes: [], // [item name, the updates written]
    modals: [], // { content, resolve, promise }
    closes: 0, // _modal_close calls
    updates: [], // _modal_update texts
    checks: [], // [item name, mark_pushables]
    items: {},
    answers: {}, // item name -> the updates a check returns (a function defers)
    webhook: null, // the listener's callback
    time: 5_000_000,
    github: null, // real_check: { repos: { listCommits, getCommit } } fakes
    pusher: null, // { store: { _push } }: a #pusher with a push in flight
  }
  const item = (name, id) => (page.items[id] = { id, name, attr: { source: 'github', owner: 'o', repo: 'r', branch: 'master', path: `${name.slice(1)}.md` }, global_store: {} })
  const env = timers
    ? Object.assign(browser(), {})
    : {
        window: { addEventListener() {}, removeEventListener() {} },
        document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
        now: () => page.time,
        setTimeout: () => 1, // never fires here: the rows drive the triggers
        clearTimeout() {},
      }
  env.window._init_time = 42
  if (timers) page.browser = env
  const context = {
    console,
    window: env.window,
    document: env.document,
    setTimeout: env.setTimeout,
    clearTimeout: env.clearTimeout,
    Date: { now: env.now },
    _this: {
      name: '#updater',
      store: {},
      global_store: {},
      log: m => page.logs.push(['log', m]),
      warn: m => page.logs.push(['warn', m]),
      error: m => page.logs.push(['error', m]),
      debug: () => {},
      fatal: m => { throw new Error(m) },
    },
    github_token: async () => 'token',
    github_client: () => page.github,
    github_sha: text => 'h:' + text, // the real one hashes; the comparison is what matters
    empty: x => Object.keys(x ?? {}).length == 0,
    size: x => Object.keys(x ?? {}).length,
    keys: Object.keys,
    _labels: fn => Object.values(page.items).map(i => i.name).filter(name => fn(name, [1])),
    _item: (id, opts) => (id == '#pusher' ? page.pusher : page.items[id] ?? Object.values(page.items).find(i => i.name == id)),
    _modal: ({ content }) => {
      const modal = { content }
      modal.promise = new Promise(resolve => (modal.resolve = v => { modal.resolved = true; resolve(v) }))
      page.modals.push(modal)
      return modal.promise
    },
    _modal_update: (modal, content) => page.updates.push(content),
    _modal_close: promise => {
      // as the app: closing resolves undefined; with no argument EVERY open dialog is closed
      // (the pusher does that before its commit prompt)
      page.closes++
      const targets = promise ? [page.modals.find(m => m.promise === promise)] : page.modals.filter(m => !m.resolved)
      for (const m of targets) {
        m.resolved = true
        m.resolve(undefined)
      }
    },
    values: Object.values,
    entries: Object.entries,
    check_updates: (it, mark = false) => {
      page.checks.push([it.name, mark])
      const answer = page.answers[it.name]
      if (typeof answer == 'function') return answer()
      if (answer instanceof Error) return Promise.reject(answer)
      return Promise.resolve(answer ?? null)
    },
    update_item: (it, updates) => {
      page.writes.push([it.name, updates])
      return Promise.resolve(true)
    },
    firebase: {
      firestore: {
        getFirestore: () => ({}),
        collection: () => ({}),
        where: (field, op, value) => ((page.listen_since = value), {}),
        query: () => ({}),
        onSnapshot: (q, cb) => (page.webhook = cb),
      },
    },
  }
  vm.createContext(context)
  if (real_check || real_update)
    vm.runInContext(
      'async function pace_github_call() {}\n' + pick(['_github_error_status', '_github_call']).join('\n'),
      context
    )
  if (real_check) vm.runInContext(pick(['check_updates']).join('\n'), context) // the declaration replaces the stub
  if (real_update) vm.runInContext(pick(['update_item']).join('\n'), context)
  vm.runInContext(pick(['init_updater', '_retry_on_connectivity', '_on_global_store_change', 'completion_marker', 'update_completed', '_embed_preflight_reason']).join('\n') + consts + arrows + "\nconst installed_named_items = () => _labels((_, ids) => ids.length == 1).map(label => _item(label)).filter(item => item.attr?.source)\n", context)
  page.init = () => vm.runInContext('init_updater()', context)
  // a push of several commits ([id, the files modified, the message] each), oldest first as the
  // webhook lists them; an empty list is a rewind (a force push to an older commit)
  page.push_commits = commits => page.webhook({ docChanges: () => [{ type: 'added', doc: { data: () => ({ body: { ref: 'refs/heads/master', after: commits.length ? commits[commits.length - 1][0] : 'y', before: 'x', repository: { name: 'r', owner: { login: 'o' } }, commits: commits.map(([id, modified, message = 'm']) => ({ id, message, modified })) } }) } }] })
  page.push = (name, sha) => page.push_commits([[sha, [`${name.slice(1)}.md`]]])
  page.answer = ok => page.modals[page.modals.length - 1].resolve(ok)
  // another tab completed the item's update and published its marker, delivered here as the app
  // PERSISTS it (see persisted below): the path -> commit entries it wrote (a string stands for
  // the main file alone at that commit) and, from a current updater, the real completion_marker
  // (`at` a string: a complete check's ref, certified; `at` null: a finding cut short, the
  // certification revoked); `at` undefined: an older updater's marker, the entries alone
  page.remote = (name, marker, at) => {
    const it = Object.values(page.items).find(i => i.name == name)
    const updates = typeof marker == 'string' ? { [it.attr.path]: marker } : marker
    if (at) vm.runInContext('checked_at', context).set(updates, at)
    const published = at === undefined ? { last_update: updates } : context.completion_marker(updates)
    it.global_store._updater = persisted(published, it.global_store._updater)
    page.context._on_global_store_change(it.id, true)
  }
  page.store = () => page.context._this.store
  page.provenance = updates => vm.runInContext('checked_at', context).get(updates) // the ref a complete check read at
  page.item = item
  page.context = context
  return page
}

const wiring_rows = async () => {
  {
    // startup: an item with an update queues a dialog; nothing is written before the answer
    const page = wiring()
    page.item('#todoer', 'i1')
    page.answers['#todoer'] = { v: 2 }
    await page.init()
    await tick()
    check('startup: the item checked with mark_pushables', page.checks, [['#todoer', true]])
    check('startup: one dialog, no write yet', [page.modals.map(m => m.content), page.writes], [['#updater is ready to update 1 installed item: #todoer'], []])
    page.answer(true)
    await tick()
    check('Update: re-checked, then written once', [page.checks.length, page.writes], [2, [['#todoer', { v: 2 }]]])
    check('the modal cleared', page.context._this.store.update_modal, null)
  }
  {
    // Skip: nothing written, the queue drained, and the same commit delivered again asks again
    const page = wiring()
    page.item('#todoer', 'i1')
    await page.init()
    await tick()
    page.push('#todoer', 'sha1')
    await tick()
    check('a push: one dialog', page.modals.length, 1)
    page.answer(false)
    await tick()
    check('Skip: no write, a warning, the queue drained', [page.writes, page.logs.filter(l => l[0] == 'warn').length, page.context._this.store.modified_ids], [[], 1, []])
    page.push('#todoer', 'sha1')
    await tick()
    check('the same commit again: asked again (no skip memory)', page.modals.length, 2)
  }
  {
    // a push while the dialog is open joins it; a push after the answer waits for the next dialog
    const page = wiring()
    page.item('#todoer', 'i1')
    page.item('#pusher2', 'i2')
    page.item('#c', 'i3')
    page.answers['#todoer'] = { v: 2 }
    page.answers['#pusher2'] = { v: 3 }
    await page.init() // the catch-up finds updates for two of the three items
    await tick()
    check('the catch-up dialog names both items', page.modals[0].content, '#updater is ready to update 2 installed items: #todoer, #pusher2')
    // a push for #todoer while the dialog is open: already queued, the dialog unchanged
    page.push('#todoer', 'sha2')
    await tick()
    check('a push for a queued item: no second dialog, no text change', [page.modals.length, page.updates], [1, []])
    // a push for a third item while the dialog is open: it joins the dialog (the text follows)
    page.answers['#c'] = { v: 4 }
    page.push('#c', 'shac')
    await tick()
    check('a push for a new item joins the open dialog', [page.modals.length, page.updates], [1, ['#updater is ready to update 3 installed items: #todoer, #pusher2, #c']])
    // the writes are deferred: a push arriving after the answer must wait for the next dialog
    let release
    page.context.update_item = (it, updates) => new Promise(resolve => { page.writes.push([it.name, updates]); release = resolve })
    page.answer(true)
    await tick()
    check('accepted: the first write in flight', page.writes.map(w => w[0]), ['#todoer'])
    page.push('#pusher2', 'sha3') // after the acceptance: not part of this batch's approval
    await tick()
    check('a push after acceptance: queued, no dialog while the batch writes', [page.modals.length, page.store().modified_ids], [1, ['i2']])
    for (let i = 0; i < 3; i++) {
      release(true) // each item of the batch
      await tick()
    }
    check('the batch written, then a NEW dialog for the late push', [page.writes.map(w => w[0]), page.modals.length], [['#todoer', '#pusher2', '#c'], 2])
  }
  {
    // a push overlapping a RETRIED scan (the listener is attached by then): the catch-up fails
    // offline, the connection returns, the retried scan's check is outstanding (a slow GitHub)
    // when the push arrives; the push's worker waits on the scan (no check or write overtakes
    // it), then one dialog asks once and the write is of the latest version (a re-check at the
    // write). Removing the scan's publication (`store._scan = scan`) fails this row
    const page = wiring()
    page.item('#todoer', 'i1')
    page.answers['#todoer'] = new TypeError('Failed to fetch')
    let online
    page.context.window.addEventListener = (t, f) => { if (t == 'online') online = f }
    await page.init()
    await tick()
    let resolve_check
    page.answers['#todoer'] = () => new Promise(resolve => (resolve_check = resolve))
    page.time += 60_000
    online()
    await tick()
    check('the retried scan\'s check is outstanding', [page.checks.length, page.modals.length], [2, 0])
    page.push('#todoer', 'sha2')
    await tick()
    check('a push during the scan: queued, its worker waits (no check, no dialog)', [page.checks.length, page.modals.length, page.store().modified_ids], [2, 0, ['i1']])
    page.answers['#todoer'] = { v: 2 } // GitHub moved on by the time of the write's re-check
    resolve_check({ v: 1 })
    await tick()
    check('the scan released: one dialog for the item, the push\'s sha kept', [page.modals.length, page.store().pending_updates], [1, { i1: { commits: ['sha2'], paths: { 'todoer.md': ['sha2'] } } }])
    page.answer(true)
    await tick()
    check('written once, with the version of the re-check (never the stale one)', page.writes, [['#todoer', { v: 2 }]])
  }
  {
    // a stale instance stamp (the removed skip) does not skip the dialog
    const page = wiring()
    page.item('#todoer', 'i1')
    page.context._this.global_store.auto_updater_init_time = 42 // == window._init_time
    await page.init()
    await tick()
    page.push('#todoer', 'sha1')
    await tick()
    check('a stale stamp equal to the instance: still asked', page.modals.length, 1)
  }
  {
    // R1: a fatal error at the write HOLDS the batch: nothing prompts or requests again on its
    // own; the next push re-queues the held work (asked again with it)
    const page = wiring()
    page.item('#todoer', 'i1')
    page.item('#c', 'i3')
    await page.init()
    await tick()
    page.push('#todoer', 'sha1')
    await tick()
    page.answers['#todoer'] = new TypeError('Failed to fetch')
    page.answer(true)
    await tick()
    check('a failed batch: held, no repeat dialog or request, the stop logged', [page.modals.length, page.checks.length, page.store().held_updates, page.store().modified_ids, page.logs.filter(l => l[0] == 'error').map(l => l[1])], [1, 3, { i1: { commits: ['sha1'], paths: { 'todoer.md': ['sha1'] } } }, [], ['update batch stopped (TypeError: Failed to fetch); the remaining items update on the next push, /update, or page load']])
    page.answers['#todoer'] = { v: 2 }
    page.push('#c', 'shac')
    await tick()
    check('the next push re-queues the held work with it', [page.modals.length, page.modals[1].content, page.store().held_updates], [2, '#updater is ready to update 2 installed items: #todoer, #c', {}])
  }
  {
    // R1: a worker already scheduled before the failure (a duplicate webhook) finds nothing
    const page = wiring()
    page.item('#todoer', 'i1')
    await page.init()
    await tick()
    page.push('#todoer', 'sha1')
    page.push('#todoer', 'sha1') // delivered twice: a second worker queued behind the first
    await tick()
    page.answers['#todoer'] = new TypeError('Failed to fetch')
    page.answer(true)
    await tick()
    check('a duplicate push\'s worker after the failure: no dialog, the work stays held', [page.modals.length, page.store().held_updates, page.store().modified_ids], [1, { i1: { commits: ['sha1'], paths: { 'todoer.md': ['sha1'] } } }, []])
  }
  {
    // R1: A+B accepted, A's check outstanding, a newer push for B, then A fails: B's newer
    // queue entry supersedes its held one (unique ids: held keeps A, the queue keeps B)
    const page = wiring()
    page.item('#a', 'i1')
    page.item('#b', 'i2')
    await page.init()
    await tick()
    page.push('#a', 'sha1')
    page.push('#b', 'sha1b')
    await tick()
    let reject_check
    page.answers['#a'] = () => new Promise((resolve, reject) => (reject_check = reject))
    page.answers['#b'] = { v: 2 }
    page.answer(true)
    await tick()
    page.push('#b', 'sha2')
    await tick()
    reject_check(new TypeError('Failed to fetch'))
    await tick()
    check('A failed with a newer B queued: A held, B queued once with the newer sha, B asked', [page.store().held_updates, page.store().modified_ids, page.store().pending_updates, page.modals.map(m => m.content)], [{ i1: { commits: ['sha1'], paths: { 'a.md': ['sha1'] } } }, ['i2'], { i2: { commits: ['sha2'], paths: { 'b.md': ['sha2'] } } }, ['#updater is ready to update 2 installed items: #a, #b', '#updater is ready to update 1 installed item: #b']])
  }
  {
    // R2: an accepted item another tab completes before its write starts is skipped (the
    // remote completion cancels it); an unrelated queued item survives
    const page = wiring()
    page.item('#a', 'i1')
    page.item('#b', 'i2')
    page.item('#c', 'i3')
    await page.init()
    await tick()
    page.push('#a', 'sha1')
    page.push('#b', 'sha1b')
    await tick()
    page.answers['#a'] = { v: 2 }
    page.answers['#b'] = { v: 2 }
    page.answers['#c'] = { v: 2 }
    let release
    page.context.update_item = (it, updates) => new Promise(resolve => { page.writes.push([it.name, updates]); release = resolve })
    page.answer(true)
    await tick()
    page.push('#c', 'shac')
    await tick()
    page.remote('#b', 'sha1b')
    check('B done remotely while A writes: cancelled from the accepted batch (A started), C still queued', [page.logs.filter(l => l[1] == 'detected remote update for #b').length, page.store().accepted_updates, page.store().modified_ids], [1, {}, ['i3']])
    release(true)
    await tick()
    check('A written, B skipped (no check, no write), then C asked', [page.writes.map(w => w[0]), page.checks.filter(c => c[0] == '#b' && !c[1]).length, page.logs.filter(l => l[1] == 'update of #b done remotely; skipped').length, page.modals.map(m => m.content)], [['#a'], 0, 1, ['#updater is ready to update 2 installed items: #a, #b', '#updater is ready to update 1 installed item: #c']])
  }
  {
    // R2: an accepted item does not consume a later queue entry's pending state: the newer
    // push keeps its sha, and its matching remote completion dismisses the next dialog
    const page = wiring()
    page.item('#a', 'i1')
    page.item('#b', 'i2')
    await page.init()
    await tick()
    page.push('#a', 'sha1')
    page.push('#b', 'sha1b')
    await tick()
    page.answers['#a'] = { v: 2 }
    page.answers['#b'] = { v: 2 }
    let release
    page.context.update_item = (it, updates) => new Promise(resolve => { page.writes.push([it.name, updates]); release = resolve })
    page.answer(true)
    await tick()
    page.push('#b', 'sha2')
    await tick()
    release(true) // A
    await tick()
    release(true) // B (the accepted entry)
    await tick()
    check('the batch written; the later B entry keeps its own sha and asks anew', [page.writes.map(w => w[0]), page.store().pending_updates, page.modals.length, page.store().update_modal != null], [['#a', '#b'], { i2: { commits: ['sha2'], paths: { 'b.md': ['sha2'] } } }, 2, true])
    page.remote('#b', 'sha2')
    await tick()
    check('its remote completion dismisses the dialog (nothing skipped, nothing written)', [page.closes, page.store().modified_ids, page.store().pending_updates, page.writes.length, page.logs.filter(l => l[0] == 'warn').length], [1, [], {}, 2, 0])
  }
  {
    // F1: a completion of an OLDER accepted version cancels that entry alone: the newer
    // queued entry (a later push) keeps its dialog and runs
    const page = wiring()
    page.item('#a', 'i1')
    page.item('#b', 'i2')
    await page.init()
    await tick()
    page.push('#a', 'sha1')
    page.push('#b', 'b1')
    await tick()
    page.answers['#a'] = { v: 2 }
    page.answers['#b'] = { v: 2 }
    let release
    page.context.update_item = (it, updates) => new Promise(resolve => { page.writes.push([it.name, updates]); release = resolve })
    page.answer(true)
    await tick()
    page.push('#b', 'b2')
    await tick()
    page.remote('#b', 'b1')
    check('the older accepted B cancelled, the newer queued B kept', [page.store().accepted_updates, page.store().modified_ids, page.store().pending_updates], [{}, ['i2'], { i2: { commits: ['b2'], paths: { 'b.md': ['b2'] } } }])
    release(true) // A
    await tick()
    check('A written, the accepted B skipped, the newer B asked', [page.writes.map(w => w[0]), page.modals.map(m => m.content)], [['#a'], ['#updater is ready to update 2 installed items: #a, #b', '#updater is ready to update 1 installed item: #b']])
    page.answer(true)
    await tick()
    check('the newer B written after its own decision', page.writes.map(w => w[0]), ['#a', '#b'])
  }
  {
    // F2: a completion arriving DURING an accepted item's write-time check skips the write
    const page = wiring()
    page.item('#a', 'i1')
    await page.init()
    await tick()
    page.push('#a', 'sha1')
    await tick()
    let resolve_check
    page.answers['#a'] = () => new Promise(resolve => (resolve_check = resolve))
    page.answer(true)
    await tick()
    page.remote('#a', 'sha1')
    check('cancelled during the check', page.store().accepted_updates, {})
    resolve_check({ v: 2 })
    await tick()
    check('the check returned an update, nothing written, the skip logged', [page.writes, page.logs.filter(l => l[1] == 'update of #a done remotely; skipped').length], [[], 1])
  }
  {
    // an entry cancelled before starting is not resurrected as held when a later item fails
    const page = wiring()
    page.item('#a', 'i1')
    page.item('#b', 'i2')
    page.item('#c', 'i3')
    await page.init()
    await tick()
    page.push('#a', 'sha1')
    page.push('#b', 'b1')
    await tick()
    let reject_check
    page.answers['#a'] = () => new Promise((resolve, reject) => (reject_check = reject))
    page.answer(true)
    await tick()
    page.remote('#b', 'b1')
    reject_check(new TypeError('Failed to fetch'))
    await tick()
    check('A failed after B was cancelled: A held alone', page.store().held_updates, { i1: { commits: ['sha1'], paths: { 'a.md': ['sha1'] } } })
    page.answers['#a'] = { v: 2 }
    page.answers['#c'] = { v: 2 }
    page.push('#c', 'shac')
    await tick()
    check('the next push asks for A and C, not B', page.modals[1].content, '#updater is ready to update 2 installed items: #a, #c')
  }
  {
    // an ordinary remote store change of an installed item with no updater marker (never
    // updated yet) neither throws nor touches the queue (the handler called directly: the
    // `remote` helper manufactures a completion marker)
    const page = wiring()
    page.item('#a', 'i1')
    await page.init()
    await tick()
    page.items.i1.global_store = { setting: 1 }
    page.context._on_global_store_change('i1', true)
    check('no marker, nothing queued: no exception, no updater action', [page.logs.filter(l => l[1].startsWith('detected')).length, page.closes], [0, 0])
    page.push('#a', 'sha1')
    await tick()
    page.context._on_global_store_change('i1', true)
    check('no marker, the item queued: the entry and its dialog untouched', [page.store().modified_ids, page.store().pending_updates, page.closes, page.store().update_modal != null], [['i1'], { i1: { commits: ['sha1'], paths: { 'a.md': ['sha1'] } } }, 0, true])
  }
  {
    // the catch-up's find is queued under the check's path -> commit snapshot, so a completion
    // elsewhere (another tab installing it: its marker is the snapshot it wrote) dismisses the
    // startup dialog only when it covers every path at the same commit: a marker of another
    // commit, or of a subset of the paths, or an older embed leaves the entry pending
    const page = wiring()
    page.item('#todoer', 'i1')
    page.item('#c', 'i3')
    page.answers['#todoer'] = { 'todoer.md': 'm1', 'embed.js': 'e2' } // the item and an embed
    page.answers['#c'] = { 'first.js': 'f1', 'second.js': 's2' } // embed-only, two paths
    await page.init()
    await tick()
    check('the startup finds queued under their snapshots', page.store().pending_updates, { i1: { 'todoer.md': 'm1', 'embed.js': 'e2' }, i3: { 'first.js': 'f1', 'second.js': 's2' } })
    page.remote('#todoer', { 'todoer.md': 'm0', 'embed.js': 'e2' }) // another commit of the item
    page.remote('#todoer', { 'todoer.md': 'm1', 'embed.js': 'e1' }) // the item's commit, an older embed
    page.remote('#todoer', { 'todoer.md': 'm1' }) // the item's commit alone
    page.remote('#c', { 'first.js': 'f1', 'second.js': 's1' }) // one of two embeds
    check('partial completions: nothing dismissed, the dialog untouched', [page.store().modified_ids, page.updates, page.closes, page.logs.filter(l => l[1].startsWith('detected')).length], [['i1', 'i3'], [], 0, 0])
    page.remote('#todoer', { 'todoer.md': 'm1', 'embed.js': 'e2', 'other.js': 'o1' }) // covers every path (and more)
    check('a covering completion: dismissed from the dialog', [page.store().modified_ids, page.updates], [['i3'], ['#updater is ready to update 1 installed item: #c']])
    page.remote('#c', { 'first.js': 'f1', 'second.js': 's2' })
    await tick()
    check('the last one done elsewhere too: the dialog closed, nothing written or skipped-warned', [page.closes, page.store().update_modal, page.writes, page.logs.filter(l => l[0] == 'warn').length], [1, null, [], 0])
  }
  {
    // C2: a held scan entry is refreshed by the recovery scan's fresher snapshot (a push's
    // key would be kept): the initial scan finds A at m1 then fails on B; the initial empty
    // snapshot starts A's worker whose accepted check fails (A held at m1); the recovery scan
    // lists A at m2: the dialog's entry is m2, a delayed completion at m1 leaves it pending
    const page = wiring()
    page.item('#a', 'i1')
    page.item('#b', 'i2')
    page.answers['#a'] = { 'a.md': 'm1' }
    page.answers['#b'] = new TypeError('Failed to fetch')
    let online
    page.context.window.addEventListener = (t, f) => { if (t == 'online') online = f }
    await page.init()
    await tick()
    page.webhook({ docChanges: () => [] }) // the listener's initial snapshot
    await tick()
    check('A found before the scan paused: asked', [page.modals.length, page.store().pending_updates], [1, { i1: { 'a.md': 'm1' } }])
    page.answers['#a'] = new TypeError('Failed to fetch')
    page.answer(true)
    await tick()
    check('A\'s accepted check failed: held under its snapshot', page.store().held_updates, { i1: { 'a.md': 'm1' } })
    page.answers['#a'] = { 'a.md': 'm2' }
    page.answers['#b'] = null
    page.time += 60_000
    online()
    await tick()
    check('the recovery scan refreshed the held evidence: asked at m2', [page.modals.length, page.store().pending_updates, page.store().held_updates], [2, { i1: { 'a.md': 'm2' } }, {}])
    page.remote('#a', { 'a.md': 'm1' }) // a delayed completion of the OLD find
    check('the old completion leaves the m2 entry pending', [page.store().modified_ids, page.closes], [['i1'], 0])
    page.answer(true)
    await tick()
    check('Update: m2 written', page.writes, [['#a', { 'a.md': 'm2' }]])
  }
  {
    // S1: a push during a RETRIED scan with workers scheduled meanwhile (an empty listener
    // callback, then a relevant push) does not wait for the scan: the worker's wait for the
    // scan and its dialog are published as store._worker, never as store._update, which
    // #pusher waits on (pusher.js: `Promise.allSettled([_push, updater.store._update])`);
    // the writes alone are (from the decision on). One dialog, the re-checked version written
    const page = wiring()
    page.item('#todoer', 'i1')
    page.answers['#todoer'] = new TypeError('Failed to fetch')
    let online
    page.context.window.addEventListener = (t, f) => { if (t == 'online') online = f }
    await page.init()
    await tick()
    let resolve_check
    page.answers['#todoer'] = () => new Promise(resolve => (resolve_check = resolve))
    page.time += 60_000
    online()
    await tick()
    page.webhook({ docChanges: () => [] }) // an empty callback schedules a worker
    page.push('#todoer', 'sha2') // a relevant one too
    await tick()
    let pushed = false
    Promise.allSettled([page.store()._update]).then(() => (pushed = true)) // the pusher's wait
    await tick()
    check('the retried scan pending, workers scheduled: a push proceeds, no dialog yet', [pushed, page.modals.length, page.checks.length], [true, 0, 2])
    page.answers['#todoer'] = { v: 2 }
    resolve_check({ v: 1 })
    await tick()
    check('the scan released: one dialog', page.modals.length, 1)
    pushed = false
    Promise.allSettled([page.store()._update]).then(() => (pushed = true))
    await tick()
    check('the dialog open: a push proceeds', pushed, true)
    page.answer(true)
    await tick()
    check('Update: written once with the re-checked version', page.writes, [['#todoer', { v: 2 }]])
  }
  {
    // S2 (the real check_updates): a manual /update landing while the scan's getCommit is
    // outstanding: the check compares nothing against the old install (no pushable mark, no
    // queued find); a later check sees the new state
    const page = wiring({ real_check: true })
    const it = page.item('#a', 'i1')
    it.attr.sha = 'c1'
    it.text = 'v1'
    let release_commit
    page.github = {
      repos: {
        listCommits: async () => ({ data: [{ sha: 'c2' }] }), // GitHub moved on to c2
        getCommit: ({ ref }) => new Promise(resolve => (release_commit = () => resolve({ data: { files: [{ filename: 'a.md', sha: 'h:v1' }] } }))),
      },
    }
    const init = page.init()
    await tick()
    check('the scan\'s getCommit outstanding', typeof release_commit, 'function')
    // the manual update installs c2 (as update_item does: attr.sha in place, the text, pushable off)
    it.text = 'v2'
    it.attr.sha = 'c2'
    it.pushable = false
    release_commit()
    await init
    await tick()
    check('the stale comparison discarded: not pushable, nothing queued', [it.pushable, page.store().modified_ids, page.logs.filter(l => l[0] == 'warn').length], [false, [], 0])
  }
  {
    // the real check_updates, the control: an unchanged item completes normally (no find, no
    // pushable mark, no warning), and an item behind GitHub is found
    const page = wiring({ real_check: true })
    const a = page.item('#a', 'i1')
    a.attr.sha = 'c1'
    a.text = 'v1'
    const b = page.item('#b', 'i2')
    b.attr.sha = 'c1'
    b.text = 'v1'
    page.github = {
      repos: {
        listCommits: async ({ path }) => ({ data: [{ sha: path == 'b.md' ? 'c2' : 'c1' }] }),
        getCommit: async ({ path }) => ({ data: { files: [{ filename: path, sha: 'h:v1' }] } }),
      },
    }
    await page.init()
    await tick()
    check('the control: A unchanged (nothing), B behind (found), no warnings', [a.pushable, page.store().pending_updates, page.logs.filter(l => l[0] != 'log').length, page.modals.length], [undefined, { i2: { 'b.md': 'c2' } }, 0, 1])
  }
  {
    // S3: the pusher closes EVERY dialog before its commit prompt (the app's close-all
    // resolves them undefined, unlike an explicit Skip's false): the update dialog closed
    // that way is not a decision: the queue is kept and asked again once the push settles
    // (a failed push included), never over the pusher's prompt
    const page = wiring()
    page.item('#a', 'i1')
    let resolve_check
    page.answers['#a'] = () => new Promise(resolve => (resolve_check = resolve))
    const init = page.init()
    await tick()
    let settle_push
    page.pusher = { store: { _push: new Promise(resolve => (settle_push = resolve)) } } // a manual push in flight
    resolve_check({ v: 1 }) // the scan finds A
    await init
    await tick()
    check('the update dialog asked while the push runs', page.modals.length, 1)
    page.context._modal_close() // the pusher, before its commit prompt: close-all
    await tick()
    check('closed by the pusher: not skipped, the queue kept, not reopened over the prompt', [page.logs.filter(l => l[0] == 'warn').length, page.store().modified_ids, page.modals.length, page.logs.filter(l => l[1] == 'update dialog closed by another operation; asking again after it').length], [0, ['i1'], 1, 1])
    page.answers['#a'] = { v: 1 }
    settle_push() // the push settles (failed or not)
    await tick()
    check('the push settled: asked again', page.modals.length, 2)
    page.answer(true)
    await tick()
    check('Update: A written once', page.writes, [['#a', { v: 1 }]])
  }
  {
    // a push during the on-load scan does not wait for it: the scan is published as
    // store._scan (the worker waits on it), never as store._update, which #pusher waits on
    // before every push (pusher.js: `Promise.allSettled([_push, updater.store._update])`);
    // publishing the scan as _update held every push for the scan's minutes (2026-09-15)
    const page = wiring()
    page.item('#todoer', 'i1')
    let resolve_check
    page.answers['#todoer'] = () => new Promise(resolve => (resolve_check = resolve))
    const init = page.init()
    await tick()
    let pushed = false
    Promise.allSettled([page.store()._update]).then(() => (pushed = true)) // the pusher's wait
    await tick()
    check('the scan pending: a push proceeds, the scan published for the worker alone', [page.checks.length, pushed, typeof page.store()._scan?.then], [1, true, 'function'])
    resolve_check(null)
    await init
  }
  {
    // the retry path asks too: the catch-up fails (offline), the connection returns, the
    // retried scan finds the update, the dialog asks, nothing written before the answer
    const page = wiring()
    page.item('#todoer', 'i1')
    page.answers['#todoer'] = new TypeError('Failed to fetch')
    let online
    page.context.window.addEventListener = (t, f) => { if (t == 'online') online = f }
    await page.init()
    await tick()
    check('offline: paused, no dialog', [page.logs.filter(l => l[0] == 'warn').length, page.modals.length], [1, 0])
    page.answers['#todoer'] = { v: 2 }
    page.time += 60_000
    online()
    await tick()
    check('online: the retried scan asks, nothing written yet', [page.modals.length, page.writes], [1, []])
    page.answer(true)
    await tick()
    check('Update: written once', page.writes, [['#todoer', { v: 2 }]])
  }
  {
    // a REMOVED source (the real check_updates): an installed copy of a path listed in
    // REMOVED_SOURCES is a removal decided before any token or GitHub call (a token prompt for it
    // throws here, its client calls are counted), named apart in the dialog beside an update and
    // handed to update_item as the batch's entry; the same path in another repository is checked
    // as before
    const page = wiring({ real_check: true })
    const retired = page.item('#chat/fable', 'i1')
    retired.attr.repo = 'mind.items'
    const other = page.item('#chat/gemma', 'i2') // a listed path, another repository: behind GitHub
    other.attr.sha = 'c1'
    other.text = 'v1'
    const calls = []
    page.github = {
      repos: {
        listCommits: async ({ repo, path }) => (calls.push(`${repo}/${path}`), { data: [{ sha: 'c2' }] }),
        getCommit: async ({ path }) => ({ data: { files: [{ filename: path, sha: 'h:v1' }] } }),
      },
    }
    page.context.github_token = async it => {
      if (it.attr.repo == 'mind.items') throw new Error('token asked for a removed source')
      return 'token'
    }
    await page.init()
    await tick()
    check('the removal found without GitHub, the other repository checked, nothing warned', [page.store().pending_updates, calls, page.logs.filter(l => l[0] != 'log')], [{ i1: { removed: REASON }, i2: { 'chat/gemma.md': 'c2' } }, ['r/chat/gemma.md'], []])
    check('the dialog names the removal apart', page.modals.map(m => m.content), ['#updater is ready to update 1 installed item: #chat/gemma, and to delete 1 retired item: #chat/fable'])
    page.answer(true)
    await tick()
    check('Update: the removal handed on as the entry, the other item re-checked and written', [page.writes, calls.length], [[['#chat/fable', { removed: REASON }], ['#chat/gemma', { 'chat/gemma.md': 'c2' }]], 2])
  }
  {
    // the removal's decision (the real update_item): Keep is a warning and no deletion (asked
    // again by the next load's scan, like any pending update); Delete deletes the item without
    // the app's own confirm (the dialog and the confirm asked) and writes nothing
    const page = wiring({ real_check: true, real_update: true })
    const retired = page.item('#chat/fable', 'i1')
    retired.attr.repo = 'mind.items'
    retired.deletions = [] // the confirm argument of each delete call
    retired.delete = confirm => (retired.deletions.push(confirm), true)
    page.github = null // a client call would throw
    await page.init()
    await tick()
    check('a removal alone: the dialog', page.modals.map(m => m.content), ['#updater is ready to delete 1 retired item: #chat/fable'])
    page.answer(true)
    await tick()
    check('Update: confirmed per item, with the reason', page.modals[1]?.content, `Delete #chat/fable? Its source o/mind.items/master/chat/fable.md was removed: ${REASON}`)
    page.answer(false) // Keep
    await tick()
    check('Keep: not deleted, one warning, no error, the queue drained', [retired.deletions, page.logs.filter(l => l[0] == 'warn').map(l => l[1]), page.logs.filter(l => l[0] == 'error'), page.store().modified_ids], [[], [`#chat/fable kept (its source o/mind.items/master/chat/fable.md was removed: ${REASON})`], [], []])
    await page.init() // the next page load's scan asks again
    await tick()
    page.answer(true)
    await tick()
    page.answer(true) // Delete
    await tick()
    check('Delete: deleted without the app\'s confirm, nothing written, no error, the deletion logged', [retired.deletions, page.writes, page.logs.filter(l => l[0] == 'error'), page.logs.filter(l => l[1].startsWith('deleted retired #chat/fable')).length], [[false], [], [], 1])
  }
  {
    // an accepted item deleted meanwhile (another tab took its removal, or the owner deleted
    // it): skipped with a log line, the rest of the batch written
    const page = wiring()
    page.item('#a', 'i1')
    page.item('#b', 'i2')
    page.answers['#a'] = { v: 2 }
    page.answers['#b'] = { v: 2 }
    await page.init()
    await tick()
    delete page.items.i1
    page.answer(true)
    await tick()
    check('the deleted item skipped, the other written, nothing left accepted', [page.writes.map(w => w[0]), page.logs.filter(l => l[1] == 'update of i1 skipped: the item no longer exists (deleted meanwhile)').length, page.store().accepted_updates], [['#b'], 1, {}])
  }
  {
    // a queued id deleted meanwhile (another tab took the same removal, or the owner deleted
    // it), unknown to _item: named by its id in the dialog's text (here a remote completion's
    // refresh) and in Skip's warning, nothing thrown, the batch drained
    const page = wiring()
    page.item('#a', 'i1')
    page.item('#b', 'i2')
    page.answers['#a'] = { v: 2 }
    page.answers['#b'] = { v: 2 }
    await page.init()
    await tick()
    delete page.items.i1
    page.remote('#b', { v: 2 }) // #b done elsewhere: the open dialog's text refreshed, i1 alone
    page.answer(false) // Skip
    await tick()
    check('a queued id deleted meanwhile: named by its id in the refreshed dialog and the Skip warning, the batch drained', [page.updates, page.logs.filter(l => l[0] == 'warn').map(l => l[1]), page.store().accepted_updates, page.store().modified_ids], [['#updater is ready to update 1 installed item: i1'], ['updates skipped for 1 installed item: i1'], {}, []])
  }
  {
    // a push carrying SEVERAL commits to an item's file (a review cycle's landing, 2026-09-23:
    // two of the day's three pushes to #pusher's script): the entry is keyed by the push's
    // commits touching the item (and by path), and the completion marker of the tab that
    // installs it (the latest commit of each path it wrote) dismisses the dialog by holding one
    // of those commits; keyed by the first commit alone the entry never matched and the dialog
    // outlived the update
    const page = wiring()
    page.item('#a', 'i1')
    await page.init()
    await tick()
    page.push_commits([['sha1', ['a.md']], ['sha2', ['a.md']], ['sha3', ['other.md']]])
    await tick()
    check('two commits to the file: both key the entry, one dialog', [page.store().pending_updates, page.modals.length], [{ i1: { commits: ['sha1', 'sha2'], paths: { 'a.md': ['sha1', 'sha2'] } } }, 1])
    page.remote('#a', 'sha2', 'sha3') // installed elsewhere by a current updater: the file at its latest commit, read at the head
    await tick()
    check('the completion at the last commit dismisses the dialog', [page.store().modified_ids, page.store().pending_updates, page.closes, page.store().update_modal, page.logs.filter(l => l[1] == 'detected remote update for #a').length], [[], {}, 1, null, 1])
  }
  {
    // the push's commits may touch different paths (the main file, then an embed): a marker of
    // an OLDER version (a tab that installed the previous push's) leaves the entry pending; the
    // marker of the tab that installed this push holds its commits
    const page = wiring()
    page.item('#a', 'i1')
    page.items.i1.attr.embeds = [{ path: 'a.js' }]
    await page.init()
    await tick()
    page.push_commits([['sha1', ['a.md']], ['sha2', ['a.js']]])
    await tick()
    check('a commit to the main file and one to the embed: both key the entry, each by its path', page.store().pending_updates, { i1: { commits: ['sha1', 'sha2'], paths: { 'a.md': ['sha1'], 'a.js': ['sha2'] } } })
    page.remote('#a', { 'a.md': 'sha0' }, 'sha0')
    check('a completion of an older version leaves the entry pending, the dialog open', [page.store().modified_ids, page.closes], [['i1'], 0])
    page.remote('#a', { 'a.md': 'sha1', 'a.js': 'sha2' }, 'sha2')
    await tick()
    check('the completion of this push dismisses the dialog', [page.store().modified_ids, page.closes, page.store().update_modal], [[], 1, null])
  }
  {
    // review 0 P2 (the reviewer's schedule): a LATER commit to the embed that this listener
    // drops (a side-push's, via #pusher) queues nothing and leaves the key; the tab that then
    // installs from master reports the embed at that dropped commit, the main file at the
    // push's, in the marker the REAL check_updates computes (its GitHub client faked) with its
    // provenance: the main file's commit dismisses (keyed by the push's last commit alone, the
    // entry was stranded)
    const page = wiring()
    page.item('#a', 'i1')
    page.items.i1.attr.embeds = [{ path: 'a.js' }]
    await page.init()
    await tick()
    page.push_commits([['sha1', ['a.md']], ['sha2', ['a.js']]])
    await tick()
    page.push_commits([['sha3', ['a.js'], 'a side-push (via #pusher)']])
    await tick()
    check('the dropped commit queues nothing: the key and the one dialog unchanged', [page.store().pending_updates, page.modals.length], [{ i1: { commits: ['sha1', 'sha2'], paths: { 'a.md': ['sha1'], 'a.js': ['sha2'] } } }, 1])
    const installer = wiring({ real_check: true }) // the installing tab's check, at master after both pushes
    const it = installer.item('#a', 'i1')
    it.attr.sha = 'sha0'
    it.attr.embeds = [{ path: 'a.js', sha: 'sha0' }]
    it.read = () => ''
    installer.context.window._grammar = { version: 2 }
    installer.github = { repos: { listCommits: async ({ path }) => ({ data: [{ sha: !path ? 'sha3' : path == 'a.md' ? 'sha1' : 'sha3' }] }) } }
    const marker = await installer.context.check_updates(it)
    check('the installing tab\'s marker: the main file at the push\'s commit, the embed at the dropped one, read at the head', [marker, installer.provenance(marker)], [{ 'a.md': 'sha1', 'a.js': 'sha3' }, 'sha3'])
    page.remote('#a', marker, installer.provenance(marker))
    await tick()
    check('the completion dismisses the dialog through the main file\'s commit', [page.store().modified_ids, page.closes, page.store().update_modal], [[], 1, null])
  }
  {
    // a rewind (a force push back to the push's first commit: an empty commit list) re-keys
    // nothing; a tab that then installs reports the file at that commit, which is the version
    // now, and the marker dismisses the dialog (keyed by the last commit alone, stranded)
    const page = wiring()
    page.item('#a', 'i1')
    await page.init()
    await tick()
    page.push_commits([['sha1', ['a.md']], ['sha2', ['a.md']]])
    await tick()
    page.push_commits([])
    await tick()
    check('the rewind queues nothing', [page.store().pending_updates, page.modals.length], [{ i1: { commits: ['sha1', 'sha2'], paths: { 'a.md': ['sha1', 'sha2'] } } }, 1])
    page.remote('#a', 'sha1', 'sha1')
    await tick()
    check('the completion at the rewound commit dismisses the dialog', [page.store().modified_ids, page.closes, page.store().update_modal], [[], 1, null])
  }
  {
    // review 1 P2 (the producer): a check spanning a push. The REAL check_updates resolves the
    // source ref to a commit once and reads every path's history at it: a push landing after
    // the main file's query (sha1 to a.md, sha2 to a.js) is not seen by the embed's query, so
    // the check finds nothing of it (read at the branch name instead, it found the embed alone,
    // installed it alone and published that mixed marker, which dismissed the other tabs'
    // whole update); the next check finds the push whole, with its provenance, and its marker
    // dismisses the waiting tab's dialog
    const page = wiring()
    page.item('#a', 'i1')
    page.items.i1.attr.embeds = [{ path: 'a.js' }]
    await page.init()
    await tick()
    page.push_commits([['sha1', ['a.md']], ['sha2', ['a.js']]])
    await tick()
    const installer = wiring({ real_check: true })
    const it = installer.item('#a', 'i1')
    it.attr.sha = 'sha0'
    it.attr.embeds = [{ path: 'a.js', sha: 'sha0' }]
    it.read = () => ''
    installer.context.window._grammar = { version: 2 }
    let head = 'sha0' // the branch: the push moves it to sha2 after the main file's query
    const history = { sha0: { 'a.md': 'sha0', 'a.js': 'sha0' }, sha2: { 'a.md': 'sha1', 'a.js': 'sha2' } }
    const queries = []
    installer.github = {
      repos: {
        listCommits: async ({ path, sha }) => {
          if (!path) return { data: [{ sha: head }] } // the ref resolved: the branch's head now
          queries.push(`${path}@${sha}`)
          const latest = history[sha == 'master' ? head : sha][path]
          if (path == 'a.md') head = 'sha2' // the push lands between the two queries
          return { data: [{ sha: latest }] }
        },
      },
    }
    check('the check spanning the push finds nothing of it: both paths read at the commit resolved first', [await installer.context.check_updates(it), queries], [null, ['a.md@sha0', 'a.js@sha0']])
    const marker = await installer.context.check_updates(it)
    check('the next check finds the push whole, its provenance the head', [marker, installer.provenance(marker)], [{ 'a.md': 'sha1', 'a.js': 'sha2' }, 'sha2'])
    page.remote('#a', marker, installer.provenance(marker))
    await tick()
    check('its completion dismisses the waiting tab\'s dialog', [page.store().modified_ids, page.closes, page.store().update_modal], [[], 1, null])
  }
  {
    // reviews 1 and 2 P2 (the consumer): an older updater's marker (no certification: its check
    // read each path at the branch name as it moved, so its entries can hold the embed at the
    // push's commit beside the main file MISSING, or at a STALE version it had not installed
    // before) does not dismiss the entry on the embed's commit: without a certification every
    // touched path must be, as last published, at one of the push's commits for it; its
    // follow-up publishing the main file at the push's commit completes that (the app merges
    // the publications, each path at its latest). A current updater's certified marker holding
    // one commit dismisses, its other touched path current in that tab already (omitted). The
    // embed's path keeps its leading slash in the item's attributes and the markers
    const page = wiring()
    page.item('#a', 'i1')
    page.items.i1.attr.embeds = [{ path: '/a.js' }]
    await page.init()
    await tick()
    page.push_commits([['sha1', ['a.md']], ['sha2', ['a.js']]])
    await tick()
    check('the embed keyed by its repository path', page.store().pending_updates, { i1: { commits: ['sha1', 'sha2'], paths: { 'a.md': ['sha1'], 'a.js': ['sha2'] } } })
    page.remote('#a', { '/a.js': 'sha2' })
    check('no certification, the main file missing: the entry stays', [page.store().modified_ids, page.closes], [['i1'], 0])
    page.remote('#a', { 'a.md': 'pre-main', '/a.js': 'sha2' })
    check('no certification, the main file at a stale version beside the embed at the push\'s: the entry stays', [page.store().modified_ids, page.closes], [['i1'], 0])
    page.remote('#a', { 'a.md': 'sha1' })
    await tick()
    check('no certification, the follow-up\'s main file at the push\'s commit completes the entries: dismissed', [page.store().modified_ids, page.closes, page.store().update_modal], [[], 1, null])
    page.push_commits([['sha4', ['a.md']], ['sha5', ['a.js']]])
    await tick()
    page.remote('#a', { '/a.js': 'sha5' }, 'head5') // certified: the main file current in that tab already
    await tick()
    check('certified, one commit of the push suffices', [page.store().modified_ids, page.closes, page.store().update_modal], [[], 2, null])
  }
  {
    // review 3 P2: the app's persistence merges a publication into the stored marker, so a
    // marker that omits the certification (an older updater's) is delivered WITH the stored one,
    // and a cut-short finding's (published null) without: a stored certification names only the
    // entries of the complete check that published it, so an older updater's mixed publication
    // after it dismisses nothing on the stored certification, and its stale main file is not
    // taken for the push's; a current cut-short publication leaves the embed's obligation to the
    // merged entries; the complete follow-up of either dismisses
    const page = wiring()
    page.item('#a', 'i1')
    page.items.i1.attr.embeds = [{ path: 'a.js' }]
    await page.init()
    await tick()
    page.remote('#a', { 'a.md': 'old-main', 'a.js': 'old-embed' }, 'prior-head') // a complete update before, stored
    const stored = page.items.i1.global_store._updater.certified
    page.push_commits([['sha1', ['a.md']], ['sha2', ['a.js']]])
    await tick()
    page.remote('#a', { 'a.md': 'pre-main', 'a.js': 'sha2' }) // an older updater's mixed finding
    check('the older updater\'s marker delivered with the stored certification and its own entries, the entry stays', [page.items.i1.global_store._updater, page.store().modified_ids, page.closes], [{ last_update: { 'a.md': 'pre-main', 'a.js': 'sha2' }, certified: stored }, ['i1'], 0])
    page.remote('#a', { 'a.md': 'sha1' }) // its follow-up
    await tick()
    check('the older updater\'s follow-up completes the merged entries: dismissed', [page.items.i1.global_store._updater.last_update, page.store().modified_ids, page.closes], [{ 'a.md': 'sha1', 'a.js': 'sha2' }, [], 1])
    page.push_commits([['sha4', ['a.md']], ['sha5', ['a.js']]])
    await tick()
    page.remote('#a', { 'a.md': 'sha4' }, null) // a current updater's finding cut short at the embed's query
    check('a cut-short finding delivered with the certification revoked, the embed still owed: the entry stays', [page.items.i1.global_store._updater, page.store().modified_ids, page.closes], [{ last_update: { 'a.md': 'sha4', 'a.js': 'sha2' }, certified: null }, ['i1'], 1])
    page.remote('#a', { 'a.js': 'sha5' }, 'head5') // its complete follow-up
    await tick()
    check('the complete follow-up, certified, dismisses', [JSON.parse(page.items.i1.global_store._updater.certified), page.store().modified_ids, page.closes], [{ at: 'head5', last_update: { 'a.js': 'sha5' } }, [], 2])
  }
  {
    // review 2 P2: a PINNED install (`attr.branch` a commit sha, as docs/mind_sync installs the
    // renderer): the ref is resolved through listCommits, which takes a sha as it takes a name
    // (getBranch takes a name only), and every path is read at that commit
    const installer = wiring({ real_check: true })
    const it = installer.item('#a', 'i1')
    it.attr.branch = 'f00d'.repeat(10)
    it.attr.sha = 'p0'
    it.attr.embeds = [{ path: 'a.js', sha: 'p0' }]
    it.read = () => ''
    installer.context.window._grammar = { version: 2 }
    const queries = []
    installer.github = { repos: { listCommits: async ({ path, sha }) => (queries.push(`${path ?? 'ref'}@${sha.slice(0, 4)}`), { data: [{ sha: path ? 'p1' : sha }] }) } }
    const marker = await installer.context.check_updates(it)
    check('a pinned ref: resolved and read at through listCommits, the finding provenanced with it', [queries, marker, installer.provenance(marker), installer.logs.filter(l => l[0] == 'error')], [['ref@f00d', 'a.md@f00d', 'a.js@f00d'], { 'a.md': 'p1', 'a.js': 'p1' }, 'f00d'.repeat(10), []])
    // a finding cut short by an error (the embed's query failing, as before: logged, the
    // accumulated finding returned) carries no provenance: the other tabs match it path by path
    installer.github.repos.listCommits = async ({ path, sha }) => { if (path == 'a.js') throw Object.assign(new Error('Unprocessable'), { status: 422 }); return { data: [{ sha: path ? 'p1' : sha }] } }
    const cut = await installer.context.check_updates(it)
    check('a finding cut short by an error: returned as before, without provenance', [cut, installer.provenance(cut), installer.logs.filter(l => l[0] == 'error').length], [{ 'a.md': 'p1' }, undefined, 1])
  }
  {
    // the listener's baseline is captured BEFORE the scan, so a receipt that lands during the
    // scan (after its item's own check, before the listener registers) still passes the
    // where('time', '>', listen_since) filter instead of being missed until the next page load.
    // the scan advances the clock here (its paced GitHub calls take time); the baseline the
    // listener registers with must be the pre-scan time, not the post-scan time
    const page = wiring()
    page.item('#a', 'i1')
    page.item('#b', 'i2')
    page.time = 1000
    page.context.check_updates = (it, mark) => (page.checks.push([it.name, mark]), (page.time += 5000), Promise.resolve(null))
    await page.init()
    await tick()
    check('the listener baseline was captured before the scan advanced the clock', [page.listen_since, page.time, page.checks.length], [1000, 11000, 2])
  }

  {
    // review 0 P2: the baseline moved BEFORE the scan, so the initial snapshot replays a receipt
    // that arrived during the scan. If another tab COMPLETED that receipt's item during the scan
    // (its entry removed from the queue), the replay must not re-queue and prompt for nothing.
    // A is queued by the scan, completed by a remote tab while B's check is still outstanding, so
    // the scan finishes with an empty queue and no modal; the replayed receipt for A is then
    // skipped (its completion marker satisfies it)
    const page = wiring()
    page.item('#a', 'i1')
    page.item('#b', 'i2')
    page.answers['#a'] = { 'a.md': 'p1' } // the scan finds A behind and queues it (a snapshot)
    let resolve_b
    page.answers['#b'] = () => new Promise(r => (resolve_b = r)) // B's check outstanding
    const init = page.init()
    await tick()
    check('A queued by the scan, B outstanding, no modal yet', [page.store().modified_ids, typeof resolve_b, page.modals.length], [['i1'], 'function', 0])
    page.remote('#a', { 'a.md': 'p1' }) // another tab completes A during the scan
    await tick()
    check('A completed remotely: removed from the queue', page.store().modified_ids, [])
    resolve_b(null) // B has no update; the scan finishes with an empty queue -> no worker, no modal
    await init
    await tick()
    check('the scan finished with no modal', page.modals.length, 0)
    page.push('#a', 'p1') // the initial snapshot replays A's receipt (its time > listen_since)
    await tick()
    check('the replayed receipt of the completed item is skipped: no re-queue, no prompt', [page.store().modified_ids, page.modals.length], [[], 0])
  }
  {
    // review 0 P2 (the positive case): an update the scan MISSED (its receipt landed after the
    // item's own check) is still offered when the replay delivers it -- the item has no
    // completion marker satisfying it, so it queues and prompts
    const page = wiring()
    page.item('#a', 'i1')
    await page.init() // the scan finds nothing (no answers)
    await tick()
    page.push('#a', 'p1') // the replayed receipt of a real push the scan missed
    await tick()
    check('a genuinely missed update is offered on replay', [Object.keys(page.store().pending_updates), page.modals.length], [['i1'], 1])
  }

  {
    // review 1: a remote store event for an installed item BEFORE init_updater runs (the welcome
    // gate defers init after an offline or timed-out welcome): the queues do not exist yet, so
    // the handler must return without throwing or acting (update_completed reads them optionally)
    const page = wiring()
    page.item('#a', 'i1')
    let threw = false
    try {
      page.context._on_global_store_change('i1', true)
    } catch (e) {
      threw = true
    }
    check('a remote store event before init: no exception, no updater state', [threw, page.store().modified_ids, page.modals.length], [false, undefined, 0])
  }

}

const token_rows = async () => {
  // github_token: no-op on isolated shared origin; never reads item.attr.token; reads _global_store
  // without touching .global_store getter; skips 401-refused tokens remembered in _this.store
  const make_token_ctx = ({
    shared_origin = false,
    stored = null,
    updater_token = undefined,
    pusher_token = undefined,
    prompt_result = null,
    raw_store = false,
  } = {}) => {
    const ls = new Map(stored != null ? [['mindpage_github_token', stored]] : [])
    const modals = []
    const touches = { ls_get: 0, ls_set: 0, ls_del: 0, updater_get: 0, updater_set: 0, gs_getter: 0, pusher_gs_getter: 0, item_call: 0 }
    let updater_tok = updater_token
    const updater_store = {}
    Object.defineProperty(updater_store, 'token', {
      enumerable: true,
      configurable: true,
      get: () => (touches.updater_get++, updater_tok),
      set: v => (touches.updater_set++, (updater_tok = v)),
    })
    const _this = { name: '#updater', store: {} }
    if (raw_store) {
      _this._global_store = updater_store
      Object.defineProperty(_this, 'global_store', { get: () => (touches.gs_getter++, updater_store) })
    } else {
      _this.global_store = updater_store
    }
    const pusher =
      pusher_token === undefined
        ? null
        : raw_store
          ? {
              _global_store: { token: pusher_token },
              get global_store() {
                touches.pusher_gs_getter++
                return this._global_store
              },
            }
          : { global_store: { token: pusher_token } }
    const ctx = {
      window: shared_origin === undefined ? {} : { _shared_origin: shared_origin },
      localStorage: {
        getItem: k => (touches.ls_get++, ls.get(k) ?? null),
        setItem: (k, v) => (touches.ls_set++, ls.set(k, v)),
        removeItem: k => (touches.ls_del++, ls.delete(k)),
      },
      _this,
      _item: name => (touches.item_call++, name == '#pusher' ? pusher : null),
      _modal: async opts => (modals.push(opts), prompt_result),
    }
    vm.createContext(ctx)
    vm.runInContext(pick(['github_token', '_github_error_status', '_github_call']).join('\n'), ctx)
    return { ctx, ls, modals, touches }
  }

  {
    const { ctx, modals, touches } = make_token_ctx({
      shared_origin: true,
      stored: 'browser-tok',
      updater_token: 'updater-store-tok',
      pusher_token: 'pusher-store-tok',
      prompt_result: 'prompted-tok',
    })
    const got = await ctx.github_token({ attr: { token: 'item-tok' } })
    const call = ctx._github_call('browser-tok')
    await call(async () => 'ok')
    await call(async () => { throw Object.assign(new Error('401'), { status: 401 }) }).catch(() => {})
    check(
      'github_token + _github_call: no-op on isolated shared origin with no storage, store, or modal access',
      [got, touches.ls_get, touches.ls_set, touches.ls_del, touches.updater_get, touches.updater_set, touches.item_call, modals.length, ctx._this.store._refused_tokens ?? null],
      [null, 0, 0, 0, 0, 0, 0, 0, null]
    )
    for (const [label, opts, want_tok, want_ls, want_modals] of [
      ['reads localStorage without publishing (ignores item.attr.token)', { stored: 'ghp_TEST_browser_1' }, 'ghp_TEST_browser_1', 'ghp_TEST_browser_1', 0],
      ['falls back to #updater _global_store without rewriting or touching .global_store', { updater_token: 'ghp_TEST_updater_1', raw_store: true }, 'ghp_TEST_updater_1', null, 0],
      ['falls back to #pusher _global_store without publishing or touching .global_store', { pusher_token: 'ghp_TEST_pusher_1', raw_store: true }, 'ghp_TEST_pusher_1', null, 0],
      ['prompts when stores empty, keeps token device-local until accepted', { prompt_result: 'ghp_TEST_prompt_1' }, 'ghp_TEST_prompt_1', 'ghp_TEST_prompt_1', 1],
    ]) {
      const { ctx: c, ls, modals: m, touches: t } = make_token_ctx(opts)
      const tok = await c.github_token({ attr: { token: 'item-tok' } })
      check(
        `github_token: ${label}`,
        [tok, ls.get('mindpage_github_token') ?? null, t.updater_set, t.gs_getter, t.pusher_gs_getter, m.length],
        [want_tok, want_ls, 0, 0, 0, want_modals]
      )
    }
  }

  // helper for real github_token + _github_call tests across scan, check_updates, update_item, /update
  const make_auth_page = ({
    stored = null,
    updater_token = undefined,
    pusher_token = undefined,
    real_check = true,
    real_update = true,
    include_cmd = false,
    timers = false,
    extra_items = [],
  } = {}) => {
    const page = wiring({ real_check, real_update, timers })
    const ls = new Map(stored != null ? [['mindpage_github_token', stored]] : [])
    page.ls = ls
    if (updater_token !== undefined) page.context._this.global_store.token = updater_token
    if (pusher_token !== undefined) page.pusher = { global_store: { token: pusher_token }, store: {} }
    page.context.localStorage = {
      getItem: k => ls.get(k) ?? null,
      setItem: (k, v) => ls.set(k, v),
      removeItem: k => ls.delete(k),
    }
    page.context.window._grammar = { version: 2, containsOpaqueMarker: () => false, edit: (t, fn) => fn(t) }
    page.context.decodeBase64 = b64 => Buffer.from(b64, 'base64').toString('utf8')
    page.context._parse_label = t => t.match(/^#\S+/)?.[0] ?? ''
    page.context._parse_tags = t => ({ all: [...new Set((t.match(/#[\w/.-]+/g) ?? []))] })
    page.context._resolve_tags = (_, tags) => tags
    page.context._special_tag = () => false
    page.context._exists = ref => !!Object.values(page.items).find(i => i.name.toLowerCase() == ref.toLowerCase())
    page.context._autodep_parent = async () => null
    page.context.uniq = xs => [...new Set(xs)]
    page.context.is_promise = v => !!v && typeof v.then == 'function'
    page.context.lower = s => String(s).toLowerCase()
    page.context.resolve_embed_path = (p, attr) => (p.startsWith('/') || !attr.path.includes('/', 1) ? p : attr.path.substr(0, attr.path.lastIndexOf('/')) + '/' + p)
    page.context._items = label => Object.values(page.items).filter(i => i.name == label)
    page.alerts = []
    page.context.alert = m => page.alerts.push(m)
    const to_load = ['github_token']
    if (include_cmd) to_load.push('_on_command_update')
    vm.runInContext(pick(to_load).join('\n'), page.context)
    page.tokens_seen = []
    page.clients = {}
    page.context.github_client = tok => (page.tokens_seen.push(tok), page.clients[tok] ?? page.github)
    const mk_item = (name, id) => {
      const it = page.item(name, id)
      it.attr.sha = 'sha1'
      it.text = `${name} old body`
      it.write_accepts = true
      it.read = () => it.text
      it.write = text => ((it.text = text), true)
      return it
    }
    page.it = mk_item('#a', 'i1')
    extra_items.forEach((name, idx) => mk_item(name, `i${idx + 2}`))
    return page
  }
  const fetch_wrapped_err = (status, msg = 'Bad credentials') =>
    Object.assign(new Error(`fetch failed: ${status}`), {
      status: 500,
      request: { url: 'https://api.github.com/repos/o/r/commits' },
      cause: Object.assign(new Error(`fetch failed: ${status}`), { resp: { status }, body: msg }),
    })
  const plain_err = (status, msg = 'Bad credentials') =>
    Object.assign(new Error(msg), { status, request: { url: 'https://api.github.com/repos/o/r/commits' } })
  const defer = () => {
    let resolve, reject
    const promise = new Promise((res, rej) => ((resolve = res), (reject = rej)))
    return { promise, resolve, reject }
  }
  const ok_commits = () => ({ data: [{ sha: 'sha1' }] })
  const b64_content = s => ({ data: { content: Buffer.from(s).toString('base64') } })

  {
    // update_item: no token in item.attr; publishes only after GitHub succeeds; refused write rolls back
    const page = make_auth_page({ stored: 'ghp_TEST_browser_2', real_check: false, real_update: true })
    const pending = defer()
    page.github = { repos: { getContent: () => pending.promise } }
    const attrs_at_write = []
    page.it.write = text => (attrs_at_write.push({ ...page.it.attr }), (page.it.text = text), true)
    const run = page.context.update_item(page.it, { 'a.md': 'sha2' })
    await tick()
    check('update_item: synced store stays empty while GitHub request is still in flight', [page.tokens_seen, page.context._this.global_store.token], [['ghp_TEST_browser_2'], undefined])
    pending.resolve(b64_content('#a updated body'))
    const ok = await run
    check(
      'update_item: publishes accepted token after GitHub succeeds and writes no token into item.attr',
      [ok, page.context._this.global_store.token, page.it.attr.sha, 'token' in page.it.attr, attrs_at_write.map(a => 'token' in a), page.it.text],
      [true, 'ghp_TEST_browser_2', 'sha2', false, [false], '#a updated body']
    )
    page.it.write = () => false
    page.github.repos.getContent = async () => b64_content('#a updated body')
    const refused = await page.context.update_item(page.it, { 'a.md': 'sha3' })
    check('update_item: refused write rolls back sha and introduces no token key', [refused, page.it.attr.sha, 'token' in page.it.attr], [false, 'sha2', false])
  }

  {
    // refused token across statuses (401 plain/wrapped clears local; non-401 keeps local; never published)
    for (const [label, err, clears_local] of [
      ['plain 401', plain_err(401), true],
      ['window.fetch-wrapped 401', fetch_wrapped_err(401), true],
      ['403 rate limit', fetch_wrapped_err(403, 'rate limit'), false],
      ['500 server error', plain_err(500, 'server error'), false],
      ['network failure', new TypeError('Failed to fetch'), false],
    ]) {
      const tok = `ghp_TEST_refused_${label.replace(/\W+/g, '_')}`
      const page = make_auth_page({ stored: tok, real_check: true, real_update: false })
      page.github = { repos: { listCommits: async () => { throw err } } }
      const caught = await page.context.check_updates(page.it).then(() => false, () => true)
      check(
        `check_updates: refused token (${label}) is never published to synced store`,
        [caught, 'token' in page.context._this.global_store, page.ls.get('mindpage_github_token') ?? null],
        [true, false, clears_local ? null : tok]
      )
    }
    // prompted bad token (401): never published and cleared from localStorage
    const pb = make_auth_page({ real_check: true, real_update: false })
    pb.github = { repos: { listCommits: async () => { throw fetch_wrapped_err(401) } } }
    const p = pb.context.check_updates(pb.it).catch(e => e)
    await tick()
    pb.answer('ghp_TEST_prompt_bad_1')
    check('check_updates: prompted bad token (401) is never published and clears localStorage', [(await p) instanceof Error, 'token' in pb.context._this.global_store, pb.ls.has('mindpage_github_token')], [true, false, false])

    // entry paths: on-load scan, /update, embed-only update_item, and _autodep_parent 401
    for (const [label, opts, run_fn, want] of [
      [
        'on-load scan 401',
        { stored: 'ghp_TEST_scan_bad', real_update: false },
        async pg => {
          pg.github = { repos: { listCommits: async () => { throw fetch_wrapped_err(401) } } }
          await pg.init()
          await tick()
          return ['token' in pg.context._this.global_store, pg.ls.has('mindpage_github_token')]
        },
        [false, false],
      ],
      [
        'on-load scan ok (deferred)',
        { stored: 'ghp_TEST_scan_ok', real_update: false },
        async pg => {
          const d = defer()
          pg.github = { repos: { listCommits: () => d.promise, getCommit: async () => ({ data: { files: [{ filename: 'a.md', sha: 'h:#a old body' }] } }) } }
          const init_p = pg.init()
          await tick()
          const mid = pg.context._this.global_store.token
          d.resolve(ok_commits())
          await init_p
          await tick()
          return [mid ?? null, pg.context._this.global_store.token]
        },
        [null, 'ghp_TEST_scan_ok'],
      ],
      [
        '/update 401',
        { stored: 'ghp_TEST_cmd_bad', include_cmd: true },
        async pg => {
          pg.github = { repos: { listCommits: async () => { throw fetch_wrapped_err(401) } } }
          const cp = pg.context._on_command_update('#a')
          await tick()
          pg.answer(true)
          await cp
          return ['token' in pg.context._this.global_store, pg.ls.has('mindpage_github_token')]
        },
        [false, false],
      ],
      [
        '/update #pusher fallback ok',
        { pusher_token: 'ghp_TEST_pusher_ok', include_cmd: true },
        async pg => {
          pg.github = { repos: { listCommits: async () => ok_commits() } }
          const cp = pg.context._on_command_update('#a')
          await tick()
          pg.answer(true)
          await cp
          return pg.context._this.global_store.token
        },
        'ghp_TEST_pusher_ok',
      ],
      [
        'update_item embed-only ok',
        { stored: 'ghp_TEST_embed_ok', real_check: false },
        async pg => {
          pg.it.attr.embeds = [{ path: 'e.js', sha: 'e0', body: 'orig' }]
          pg.it.text = '#a body\n```js:e.js\nold_embed\n```'
          pg.github = { repos: { getContent: async () => b64_content('new_embed') } }
          return [await pg.context.update_item(pg.it, { 'e.js': 'e1' }), pg.context._this.global_store.token]
        },
        [true, 'ghp_TEST_embed_ok'],
      ],
      [
        'update_item embed-only 401',
        { stored: 'ghp_TEST_embed_bad', real_check: false },
        async pg => {
          pg.it.attr.embeds = [{ path: 'e.js', sha: 'e0', body: 'orig' }]
          pg.it.text = '#a body\n```js:e.js\nold_embed\n```'
          pg.github = { repos: { getContent: async () => { throw fetch_wrapped_err(401) } } }
          const caught = await pg.context.update_item(pg.it, { 'e.js': 'e1' }).then(() => false, () => true)
          return [caught, 'token' in pg.context._this.global_store, pg.ls.has('mindpage_github_token')]
        },
        [true, false, false],
      ],
      [
        'update_item _autodep_parent 401 keeps synced, clears local',
        { stored: 'ghp_TEST_autodep_revoked', updater_token: 'ghp_TEST_autodep_revoked', real_check: false },
        async pg => {
          pg.github = { repos: { getContent: async () => b64_content('#a updated') } }
          pg.context._autodep_parent = async () => { throw fetch_wrapped_err(401) }
          const caught = await pg.context.update_item(pg.it, { 'a.md': 'sha2' }).then(() => false, () => true)
          return [caught, pg.context._this.global_store.token, pg.ls.has('mindpage_github_token')]
        },
        [true, 'ghp_TEST_autodep_revoked', false],
      ],
    ]) {
      const pg = make_auth_page(opts)
      check(`auth path (${label})`, await run_fn(pg), want)
    }

    // already-stored synced token: never deleted on any error; 401 clears matching localStorage only
    for (const [label, opts, err, mid_ls, want] of [
      ['non-401 403', { stored: 'ghp_TEST_keep', updater_token: 'ghp_TEST_keep' }, fetch_wrapped_err(403, 'forbidden'), null, ['ghp_TEST_keep', 'ghp_TEST_keep']],
      ['non-401 404', { stored: 'ghp_TEST_keep', updater_token: 'ghp_TEST_keep' }, fetch_wrapped_err(404, 'not found'), null, ['ghp_TEST_keep', 'ghp_TEST_keep']],
      ['non-401 429', { stored: 'ghp_TEST_keep', updater_token: 'ghp_TEST_keep' }, fetch_wrapped_err(429, 'rate limit'), null, ['ghp_TEST_keep', 'ghp_TEST_keep']],
      ['non-401 500', { stored: 'ghp_TEST_keep', updater_token: 'ghp_TEST_keep' }, plain_err(500, 'server error'), null, ['ghp_TEST_keep', 'ghp_TEST_keep']],
      ['non-401 network', { stored: 'ghp_TEST_keep', updater_token: 'ghp_TEST_keep' }, new TypeError('Failed to fetch'), null, ['ghp_TEST_keep', 'ghp_TEST_keep']],
      ['401 both slots', { stored: 'ghp_TEST_rev', updater_token: 'ghp_TEST_rev' }, fetch_wrapped_err(401), null, ['ghp_TEST_rev', null]],
      ['401 synced-only', { updater_token: 'ghp_TEST_synconly' }, plain_err(401), null, ['ghp_TEST_synconly', null]],
      ['401 synced w/ different local set mid-flight', { updater_token: 'ghp_TEST_sync_a' }, fetch_wrapped_err(401), 'ghp_TEST_local_b', ['ghp_TEST_sync_a', 'ghp_TEST_local_b']],
      ['401 local typo keeps valid synced', { stored: 'ghp_TEST_typo', updater_token: 'ghp_TEST_valid' }, fetch_wrapped_err(401), null, ['ghp_TEST_valid', null]],
    ]) {
      const pg = make_auth_page({ ...opts, real_check: true, real_update: false })
      const d = defer()
      pg.github = { repos: { listCommits: () => d.promise } }
      const p_err = pg.context.check_updates(pg.it).catch(() => {})
      await tick()
      if (mid_ls) pg.ls.set('mindpage_github_token', mid_ls)
      d.reject(err)
      await p_err
      check(`stored token (${label})`, [pg.context._this.global_store.token, pg.ls.get('mindpage_github_token') ?? null], want)
    }

    // rotation + late completions + late 401 + Lead B (remote rotation during in-flight call)
    {
      const pg = make_auth_page({ stored: 'ghp_TEST_rot_bad', updater_token: 'ghp_TEST_rot_old', real_update: false })
      pg.clients['ghp_TEST_rot_bad'] = { repos: { listCommits: async () => { throw fetch_wrapped_err(401) } } }
      await pg.context.check_updates(pg.it).catch(() => {})
      check('rotation: refused replacement keeps old synced token and clears local', [pg.context._this.global_store.token, pg.ls.has('mindpage_github_token')], ['ghp_TEST_rot_old', false])
      pg.ls.set('mindpage_github_token', 'ghp_TEST_rot_new')
      const d = defer()
      pg.clients['ghp_TEST_rot_new'] = { repos: { listCommits: () => d.promise } }
      const p_rot = pg.context.check_updates(pg.it)
      await tick()
      const mid = pg.context._this.global_store.token
      d.resolve(ok_commits())
      await p_rot
      check('rotation: keeps old token in flight and replaces synced after success', [mid, pg.context._this.global_store.token], ['ghp_TEST_rot_old', 'ghp_TEST_rot_new'])
    }
    for (const [label, opts, mid_fn, finish_err, want] of [
      [
        'older resolves after newer published',
        { stored: 'ghp_TEST_r1_old' },
        async pg => {
          pg.ls.set('mindpage_github_token', 'ghp_TEST_r1_new')
          pg.clients['ghp_TEST_r1_new'] = { repos: { listCommits: async () => ok_commits() } }
          await pg.context.check_updates(pg.it)
        },
        null,
        ['ghp_TEST_r1_new', 'ghp_TEST_r1_new'],
      ],
      [
        'older resolves after local rotated before newer call',
        { stored: 'ghp_TEST_r2_old' },
        async pg => { pg.ls.set('mindpage_github_token', 'ghp_TEST_r2_new') },
        null,
        [null, 'ghp_TEST_r2_new'],
      ],
      [
        'older resolves after remote sync (empty local)',
        { updater_token: 'ghp_TEST_r3_old' },
        async pg => { pg.context._this.global_store.token = 'ghp_TEST_r3_remote' },
        null,
        ['ghp_TEST_r3_remote', null],
      ],
      [
        'late 401 leaves newer token intact in both slots',
        { stored: 'ghp_TEST_r4_old', updater_token: 'ghp_TEST_r4_old' },
        async pg => {
          pg.ls.set('mindpage_github_token', 'ghp_TEST_r4_new')
          pg.clients['ghp_TEST_r4_new'] = { repos: { listCommits: async () => ok_commits() } }
          await pg.context.check_updates(pg.it)
        },
        fetch_wrapped_err(401),
        ['ghp_TEST_r4_new', 'ghp_TEST_r4_new'],
      ],
      [
        'Lead B (synced started equal to A): keeps remote rotation',
        { stored: 'ghp_TEST_B_A', updater_token: 'ghp_TEST_B_A' },
        async pg => { pg.context._this.global_store.token = 'ghp_TEST_B_REMOTE' },
        null,
        ['ghp_TEST_B_REMOTE', 'ghp_TEST_B_A'],
      ],
      [
        'Lead B (synced started as older token): keeps remote rotation',
        { stored: 'ghp_TEST_B_A', updater_token: 'ghp_TEST_B_OLD' },
        async pg => { pg.context._this.global_store.token = 'ghp_TEST_B_REMOTE' },
        null,
        ['ghp_TEST_B_REMOTE', 'ghp_TEST_B_A'],
      ],
      [
        'Lead B (synced started empty): keeps remote rotation',
        { stored: 'ghp_TEST_B_A' },
        async pg => { pg.context._this.global_store.token = 'ghp_TEST_B_REMOTE' },
        null,
        ['ghp_TEST_B_REMOTE', 'ghp_TEST_B_A'],
      ],
    ]) {
      const pg = make_auth_page({ ...opts, real_check: true, real_update: false })
      const d = defer()
      pg.github = { repos: { listCommits: () => d.promise } }
      const p1 = pg.context.check_updates(pg.it).catch(() => {})
      await tick()
      await mid_fn(pg)
      if (finish_err) d.reject(finish_err)
      else d.resolve(ok_commits())
      await p1
      check(`race (${label})`, [pg.context._this.global_store.token ?? null, pg.ls.get('mindpage_github_token') ?? null], want)
    }

    // Lead B (one publish per operation): listCommits publishes A, remote B arrives before getCommit
    const pg_multi = make_auth_page({ stored: 'ghp_TEST_B2_A', updater_token: 'ghp_TEST_B2_OLD', real_update: false })
    const d_commit = defer()
    pg_multi.github = { repos: { listCommits: async () => ok_commits(), getCommit: () => d_commit.promise } }
    const run_multi = pg_multi.context.check_updates(pg_multi.it, true)
    await tick()
    const pub1 = pg_multi.context._this.global_store.token
    pg_multi.context._this.global_store.token = 'ghp_TEST_B2_REMOTE'
    d_commit.resolve({ data: { files: [{ filename: 'a.md', sha: 'h:#a old body' }] } })
    await run_multi
    check('Lead B (one publish per operation): late getCommit after remote rotation keeps B', [pub1, pg_multi.context._this.global_store.token], ['ghp_TEST_B2_A', 'ghp_TEST_B2_REMOTE'])
  }

  {
    // Lead A (updater side): dependency install passes token IN MEMORY via { install_token },
    // keeps command text token-free, and NEVER writes localStorage (verified with keys.js /keys pack)
    const MARKER = 'ghp_TEST_DEP_MARKER_7c4e'
    const page = make_auth_page({ updater_token: MARKER, real_check: false, real_update: true })
    page.context._this.store.modified_ids = []
    const commands = [], history = [], auth_used = []
    const install_def = defer()
    let slot_during = null
    page.context.MindBox = {
      create: (cmd, opts) => {
        slot_during = page.ls.has('mindpage_github_token')
        commands.push(cmd)
        history.unshift(cmd.trim())
        const [dep_path, repo, branch, owner, cmd_tok] = cmd.slice('/_install '.length, cmd.indexOf('<-')).trim().split(/\s+/)
        auth_used.push({ dep_path, repo, branch, owner, cmd_tok: cmd_tok ?? null, opt_tok: opts?.install_token ?? null, resolved_tok: cmd_tok || opts?.install_token || page.context.localStorage.getItem('mindpage_github_token') })
        return install_def.promise
      },
    }
    page.github = { repos: { getContent: async () => b64_content('#a body using #dep') } }
    const run = page.context.update_item(page.it, { 'a.md': 'sha2' })
    await tick()
    page.answer(true)
    await tick()
    const other = { _this: { saved_id: 'KEYS', _global_store: {}, save_global_store() {} }, localStorage: page.context.localStorage, window: { _server_current: true, _server_confirmed: true, _user: { uid: 'mock' } } }
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'keys.js'), 'utf8'), other)
    await other._on_command_keys('pack')
    const packed_during = !!other._this._global_store._keys?.includes(MARKER)
    install_def.resolve(page.item('#dep', 'i_dep'))
    const ok = await run
    const all_text = [...commands, ...history, ...page.modals.map(m => m.content), ...page.logs.map(([, msg]) => String(msg))]
    check(
      'Lead A (updater): passes token in memory via install_token, never writes localStorage, /keys pack sees nothing',
      [ok, commands, history, auth_used, slot_during, packed_during, page.ls.has('mindpage_github_token'), all_text.filter(s => s.includes(MARKER))],
      [true, ['/_install dep r master o <- #a'], ['/_install dep r master o <- #a'], [{ dep_path: 'dep', repo: 'r', branch: 'master', owner: 'o', cmd_tok: null, opt_tok: MARKER, resolved_tok: MARKER }], false, false, false, []]
    )

    for (const [label, create_fn] of [
      ['null return', () => Promise.resolve(null)],
      ['non-promise return', () => 'bad'],
      ['mismatched name', () => Promise.resolve({ name: '#other' })],
      ['rejected promise', () => Promise.reject(new Error('install failed for dep.md: 503'))],
    ]) {
      const fp = make_auth_page({ updater_token: MARKER, real_check: false, real_update: true })
      fp.context._this.store.modified_ids = []
      const f_cmds = [], f_hist = []
      let slot_seen = null
      fp.context.MindBox = { create: (cmd, opts) => ((slot_seen = fp.ls.has('mindpage_github_token')), f_cmds.push(cmd), f_hist.unshift(cmd.trim()), create_fn(opts)) }
      fp.github = { repos: { getContent: async () => b64_content('#a body using #dep') } }
      let thrown = ''
      const f_run = fp.context.update_item(fp.it, { 'a.md': 'sha2' }).catch(e => ((thrown = String(e)), false))
      await tick()
      fp.answer(true)
      const res = await f_run
      const sweep = [...f_cmds, ...f_hist, ...fp.modals.map(m => m.content), ...fp.logs.map(([, msg]) => String(msg)), thrown]
      check(`dependency install failure (${label}): localStorage untouched and marker absent everywhere`, [res, f_cmds.length, slot_seen, fp.ls.has('mindpage_github_token'), sweep.filter(s => s.includes(MARKER))], [false, 1, false, false, []])
    }

    const bad_dep = make_auth_page({ updater_token: MARKER, real_check: false, real_update: true })
    bad_dep.context._this.store.modified_ids = []
    bad_dep.context._parse_tags = () => ({ all: ['#a', '#'] })
    const bad_cmds = []
    bad_dep.context.MindBox = { create: cmd => (bad_cmds.push(cmd), Promise.resolve(null)) }
    bad_dep.github = { repos: { getContent: async () => b64_content('#a #_') } }
    let bad_err = ''
    const bad_run = bad_dep.context.update_item(bad_dep.it, { 'a.md': 'sha2' }).catch(e => ((bad_err = String(e)), false))
    await tick()
    bad_dep.answer(true)
    check(
      'Lead A (updater): empty dep_path (#_) rejected before MindBox.create with no token in logs or error',
      [await bad_run, bad_cmds.length, bad_err.includes('invalid dependency path'), bad_err.includes(MARKER), bad_dep.logs.some(([, m]) => String(m).includes(MARKER))],
      [false, 0, true, false, false]
    )
  }

  // Real app route (Lead A) + real Modal.svelte queue (Lead C + Sittings 4 & 5) when mind.page is reachable
  const app_dir = process.env.MIND_PAGE_DIR ?? path.join(__dirname, '..', '..', 'mind.page')
  const index_file = path.join(app_dir, 'src', 'routes', 'index.svelte')
  if (!fs.existsSync(index_file)) {
    if (process.env.MIND_PAGE_DIR) throw new Error(`MIND_PAGE_DIR set but missing ${index_file}`)
    console.log('skip real route/modal checks (sibling mind.page absent; set MIND_PAGE_DIR)')
  } else {
    // text-matched slicing across files (no hardcoded line numbers; fails naming the slice if missing)
    const read_lines = file => fs.readFileSync(file, 'utf8').split('\n')
    const slice_block = (lines, label, start_pat, anchor_pat, close_pat = /^\}$/) => {
      const start = lines.findIndex(l => start_pat.test(l))
      if (start < 0) throw new Error(`slice not found (${label}: start ${start_pat})`)
      const anchor = anchor_pat ? lines.findIndex((l, i) => i >= start && anchor_pat.test(l)) : start
      if (anchor < 0) throw new Error(`slice not found (${label}: anchor ${anchor_pat})`)
      const end = lines.findIndex((l, i) => i > anchor && close_pat.test(l))
      if (end < 0) throw new Error(`slice not found (${label}: end ${close_pat})`)
      return lines.slice(start, end + 1).join('\n')
    }
    const { Octokit } = createRequire(path.join(app_dir, 'package.json'))('@octokit/rest')
    const ek_ctx = {}
    vm.runInNewContext(
      stripTypeScriptTypes(fs.readFileSync(path.join(app_dir, 'src', 'event_key.ts'), 'utf8')).replaceAll('export ', ''),
      ek_ctx
    )
    const index_lines = read_lines(index_file)
    const util_lines = read_lines(path.join(app_dir, 'src', 'util.js'))
    const lineage_lines = read_lines(path.join(app_dir, 'src', 'lineage.ts'))
    const core_lines = read_lines(path.join(__dirname, '..', 'util', 'core.js'))
    const modal_lines = read_lines(path.join(app_dir, 'src', 'components', 'Modal.svelte'))
    const route_code = stripTypeScriptTypes([
      ...['_exists', '_create', 'isSpecialTag', 'recordSessionHistory', 'resolveTag', 'resolveTags', 'onEditorDone'].map(fn =>
        slice_block(index_lines, `index.svelte:${fn}`, new RegExp(`^  function ${fn}\\(`), null, /^  \}$/)
      ),
      slice_block(util_lines, 'src/util.js:tagRegex..parseLabel', /^export const tagRegex = /, /^export function parseLabel\(/, /^\}$/).replaceAll('export ', ''),
      slice_block(lineage_lines, 'src/lineage.ts:resolveTag', /^export function resolveTag\(/, null, /^\}$/).replace('export function resolveTag', 'function resolveRelativeTag'),
      'const __orig_onEditorDone = onEditorDone;',
      'onEditorDone = function (text, ...rest) { if (String(text).startsWith("/")) __recorded_commands.push(String(text)); return __orig_onEditorDone.call(this, text, ...rest) };',
      'class MindBox {',
      slice_block(core_lines, 'util/core.js:MindBox.create', /^  static create\(/, null, /^  \}$/),
      '}; window._create = _create; window.MindBox = MindBox',
    ].join('\n'))

    const MARKER = 'ghp_TEST_ROUTE_MEM_9b3c'
    const run_route = async ({ cmd, opts, repo_body, shared = false, prefill_ls = false }) => {
      const out = { commands: [], requests: [], prompts: 0, logs: [], alerts: [] }
      const ls = new Map(prefill_ls ? [['mindpage_github_token', MARKER]] : [])
      const env = {
        __recorded_commands: out.commands,
        window: {}, hostname: 'invalid', isSharedOrigin: () => shared, specialTagFunctions: [],
        items: [], idsFromLabel: new Map(), indexFromId: new Map(), tempIdFromSavedId: new Map(),
        hideIndex: 0, // onEditorDone raises the cutoff on the first local insertion
        user: { uid: 'test' }, sessionCounter: 0, readonly: true,
        localStorage: { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, v), removeItem: k => ls.delete(k) },
        eventKey: ek_ctx.eventKey, editorText: '', sessionHistory: [], sessionHistoryIndex: 0,
        disableScrollingOnLayout: false, ignoreEditorChanges: false, lastEditorChangeTime: 0,
        armNoTargetScroll: () => {}, // the route's own (arms its no-target scroll at a local creation): nothing to do here
        parsePushCommand: () => null, // the route's /_push dispatch (runs before generic commands): updater rows never invoke it
        parseWakeTrialCommand: () => null, // the route's /_wake_trial dispatch (also before generic commands): updater rows never invoke it
        parseHapticsCommand: () => null, // the route's /_haptics dispatch (runs before generic commands): updater rows never invoke it
        showDotted: false, installing: false, fixed: false,
        document: {}, textArea: () => null, removeZWSP: s => s, setTimeout: () => 0,
        onEditorChange: t => { env.editorText = t; env.recordSessionHistory(t) },
        merge: Object.assign, literalText: s => s,
        _: { uniq: xs => [...new Set(xs)], clone: x => ({ ...x }), cloneDeep: x => JSON.parse(JSON.stringify(x)), assign: Object.assign },
        installTimeAutodepParent: async () => null,
        initItemState: (base, _, extra) => ({ ...base, ...extra, name: env.parseLabel(base.text, true), labelText: env.parseLabel(base.text, true) }),
        itemTextChanged: (i, text) => {
          const it = env.items[i]
          const lbl = env.parseLabel(text, true).toLowerCase()
          if (lbl) env.idsFromLabel.set(lbl, [it.id])
        },
        encryptItem: async x => x, wakeStoreSaves: () => {}, onSaveDone: async () => {}, scheduleReconcile: () => {},
        update_dom: async () => {}, itemDefinesFunction: () => false, watchLocalRepo: () => {},
        __item: id => env.items.find(i => i.id == id),
        _item: id => env.items.find(i => i.id == id || i.name?.toLowerCase() == String(id).toLowerCase()),
        _modal_close: async () => {},
        _modal_alert: m => out.alerts.push(typeof m == 'string' ? m : m?.content ?? String(m)),
        _modal: async p => { if (p && typeof p == 'object' && 'input' in p) out.prompts++ },
        console: { debug: () => {}, error: e => out.logs.push(String(e)) },
        decode_base64: s => Buffer.from(s, 'base64').toString(),
      }
      env.window.Octokit = class {
        constructor(cfg) {
          const auth = cfg?.auth
          const request = {
            fetch: async (url, init) => {
              out.requests.push({
                url,
                tokenInUrl: url.includes(MARKER),
                auth: init?.headers?.authorization ?? null,
                lsHasToken: ls.has('mindpage_github_token'),
              })
              if (url.includes(MARKER)) throw new Error('token leaked into URL')
              const data = url.includes('/contents/')
                ? { content: Buffer.from(repo_body(url)).toString('base64') }
                : [{ sha: 'testsha' }]
              return Response.json(data)
            },
          }
          return new Octokit({ auth, request, log: { error: e => out.logs.push(String(e)) } })
        }
      }
      vm.runInNewContext(route_code, env)
      const returned = await env.window.MindBox.create(cmd, opts)
      return {
        ...out,
        returnedName: returned?.name ?? null,
        installed: env.items.map(i => i.name).sort(),
        lsAfter: ls.has('mindpage_github_token'),
        markerInEditor: env.editorText.includes(MARKER),
        markerInHistory: env.sessionHistory.some(s => s.includes(MARKER)),
        markerInLog: out.logs.some(s => s.includes(MARKER)),
        markerInAlert: out.alerts.some(s => s.includes(MARKER)),
        markerInUrl: out.requests.some(r => r.tokenInUrl),
      }
    }

    // (1) Direct + nested dependency /_install COMPLETES with EMPTY localStorage and zero errors
    const nested = await run_route({
      cmd: '/_install dep mind.items master o <- #parent',
      opts: { install_token: MARKER },
      repo_body: url => (url.includes('/contents/dep.md') ? '#dep #leaf' : '#leaf body'),
    })
    check(
      'Lead A (route): direct + nested /_install complete in memory with empty localStorage, token-free commands, and zero errors',
      [
        nested.returnedName,
        nested.installed,
        nested.logs,
        nested.alerts,
        nested.commands.map(c => c.includes(MARKER)),
        nested.requests.length >= 4,
        nested.requests.every(r => r.auth === `token ${MARKER}` && !r.lsHasToken),
        nested.lsAfter,
        nested.prompts,
        nested.markerInEditor,
        nested.markerInHistory,
        nested.markerInLog,
        nested.markerInAlert,
        nested.markerInUrl,
      ],
      ['#dep', ['#dep', '#leaf'], [], [], [false, false], true, true, false, 0, false, false, false, false, false]
    )

    // (2) Malformed nested tags (#_ on mind.items and dotless repo, empty/prefilled ls, and #foo.bar)
    for (const [repo, tag, prefill_ls] of [
      ['mind.items', '#_', false],
      ['repo', '#_', false],
      ['repo', '#_', true],
      ['mind.items', '#foo.bar', false],
    ]) {
      const r = await run_route({
        cmd: `/_install dep ${repo} master o <- #parent`,
        opts: { install_token: prefill_ls ? null : MARKER },
        repo_body: () => `#dep ${tag}`,
        prefill_ls,
      })
      if (tag === '#_') {
        check(
          `Lead A (route malformed ${repo} ${tag}${prefill_ls ? ' prefilled' : ''}): stops at invalid dependency path with 1 command, 2 requests, and zero leakage`,
          [r.commands.length, r.requests.length, r.logs.some(l => l.includes('invalid dependency path')), r.lsAfter, r.markerInEditor, r.markerInHistory, r.markerInLog, r.markerInAlert, r.markerInUrl],
          [1, 2, true, prefill_ls, false, false, false, false, false]
        )
      } else {
        check(
          `Lead A (route malformed ${repo} ${tag}): marker absent from commands, editorText, history, logs, alerts, and URLs`,
          [r.commands.every(c => !c.includes(MARKER)), r.lsAfter, r.markerInEditor, r.markerInHistory, r.markerInLog, r.markerInAlert, r.markerInUrl],
          [true, prefill_ls, false, false, false, false, false]
        )
      }
    }

    // (3) Backward compatibility (old updater passing text token arg on new app: COMPLETES cleanly)
    const legacy = await run_route({
      cmd: `/_install dep mind.items master o ${MARKER} <- #parent`,
      opts: undefined,
      repo_body: url => (url.includes('/contents/dep.md') ? '#dep #leaf' : '#leaf body'),
    })
    check(
      'Lead A (mixed pairing: old item on new app): text token arg completes direct + nested /_install cleanly',
      [legacy.returnedName, legacy.installed, legacy.logs, legacy.alerts, legacy.requests.length >= 4, legacy.requests.every(r => r.auth === `token ${MARKER}`), legacy.lsAfter],
      ['#dep', ['#dep', '#leaf'], [], [], true, true, false]
    )

    // (4) Isolated shared origin ignores install_token (prompts once, makes 0 GitHub requests)
    const shared_r = await run_route({
      cmd: '/_install dep mind.items master o <- #parent',
      opts: { install_token: MARKER },
      repo_body: () => '#dep body',
      shared: true,
    })
    check(
      'Lead A (route): isolated shared origin ignores install_token (prompts once, 0 requests)',
      [shared_r.prompts, shared_r.requests.length, shared_r.lsAfter, shared_r.markerInLog, shared_r.markerInAlert, shared_r.markerInUrl],
      [1, 0, false, false, false, false]
    )

    // Real Modal.svelte queue checks (Lead C, Sitting 4 Findings 1 & 2, Sitting 5 Points 1 & 2)
    const modal_src = stripTypeScriptTypes(
      slice_block(modal_lines, 'Modal.svelte:state.._onExtra', /^  let content = ''/, /^  function _onExtra\(/, /^  \}$/)
    ).replaceAll('export function', 'function')
    const attach_modal = page => {
      const m = { window: { UAParser: class { getBrowser() { return {} } } }, document: { activeElement: null }, navigator: {}, onShow() {} }
      vm.runInNewContext(
        modal_src + '\nfunction state(){return {visible:_visible,progress:content.startsWith("Updating "),token:content.includes("Personal Access Token"),content,pending:pending_options.size}}',
        m
      )
      page.context._modal = m.show
      page.context._modal_update = m.update
      page.context._modal_close = m.close
      m.drain = async (confirm = false) => {
        for (let i = 0; i < 8 && m.state().visible; i++) {
          if (confirm) m._onConfirm()
          else m.close()
          await tick()
          if (confirm && m.state().visible) { m.close(); await tick() }
        }
      }
      m.submit = async val => {
        vm.runInContext(`input = ${JSON.stringify(val)}`, m)
        m._onConfirm()
        await tick()
      }
      return m
    }

    // Lead C: after 401 clears localStorage, next /update prompts BEFORE progress, cancels cleanly,
    // entering new token publishes it, cancelling mid-item exits cleanly, and retired-only skips prompt
    {
      const mc = make_auth_page({ stored: 'ghp_TEST_C_BAD', include_cmd: true })
      const modal = attach_modal(mc)
      mc.github = { repos: { listCommits: async () => { throw fetch_wrapped_err(401) } } }
      const c1 = mc.context._on_command_update('#a')
      await tick()
      modal._onConfirm()
      await c1
      let done_cancel = 'pending'
      const c2 = mc.context._on_command_update('#a').then(() => (done_cancel = 'ok'), e => (done_cancel = e.message))
      await tick()
      const st_prompt = modal.state()
      if (st_prompt.visible) modal._onCancel()
      await tick()
      const st_after_cancel = modal.state()
      await modal.drain()
      await Promise.race([c2, tick(20)])
      check(
        'Lead C (real Modal.svelte): after 401, /update shows token prompt before progress modal and cancels cleanly',
        [
          { visible: st_prompt.visible, progress: st_prompt.progress, token: st_prompt.token, pending: st_prompt.pending },
          { visible: st_after_cancel.visible, progress: st_after_cancel.progress, token: st_after_cancel.token, pending: st_after_cancel.pending },
          done_cancel,
          mc.logs.some(([lvl, m]) => lvl == 'warn' && m.includes('missing token')),
        ],
        [{ visible: true, progress: false, token: true, pending: 0 }, { visible: false, progress: false, token: true, pending: 0 }, 'ok', true]
      )

      mc.github = { repos: { listCommits: async () => ok_commits() } }
      let done_retry = 'pending'
      const c3 = mc.context._on_command_update('#a').then(() => (done_retry = 'ok'), e => (done_retry = e.message))
      await tick()
      const st_retry = modal.state()
      if (st_retry.token) await modal.submit('ghp_TEST_C_FRESH')
      const st_done = modal.state()
      await modal.drain(true)
      await Promise.race([c3, tick(20)])
      check(
        'Lead C (real Modal.svelte): entering new token proceeds to update and publishes accepted token',
        [st_retry.token, st_done.visible, st_done.token, st_done.pending, done_retry, mc.context._this.global_store.token],
        [true, true, false, 0, 'ok', 'ghp_TEST_C_FRESH']
      )

      const mc_mid = make_auth_page({ stored: 'ghp_TEST_C_MID', include_cmd: true })
      const modal_mid = attach_modal(mc_mid)
      const d_mid = defer()
      mc_mid.github = { repos: { listCommits: () => d_mid.promise } }
      let done_mid = false
      const c_mid = mc_mid.context._on_command_update('#a').then(() => (done_mid = 'ok'), e => (done_mid = e.message))
      await tick()
      modal_mid._onCancel()
      await tick()
      d_mid.resolve(ok_commits())
      await c_mid
      check(
        'Lead C (real Modal.svelte): cancelling progress modal mid-item finishes cleanly without modal close error',
        [done_mid, modal_mid.state().visible, mc_mid.alerts.some(a => a.includes('/update cancelled'))],
        ['ok', false, true]
      )

      const mc_ret = make_auth_page({ include_cmd: true })
      const modal_ret = attach_modal(mc_ret)
      mc_ret.it.attr.repo = 'mind.items'
      mc_ret.it.attr.path = 'chat/fable.md'
      mc_ret.it.delete = () => true
      const c_ret = mc_ret.context._on_command_update('#a')
      await tick()
      const st_ret = modal_ret.state()
      await modal_ret.drain()
      await Promise.race([c_ret, tick(20)])
      check('Lead C (real Modal.svelte): /update on retired-only item skips token prompt and opens progress box', [st_ret.progress, st_ret.token, mc_ret.ls.size], [true, false, 0])
    }

    // Sitting 4 Finding 1 (overlap + mid-progress drop) & Finding 2 (ineligible embed targets)
    {
      const ov = make_auth_page({ stored: 'ghp_TEST_OV_A', include_cmd: true })
      const ov_modal = attach_modal(ov)
      const d_worker = defer()
      let ov_calls = 0
      ov.github = {
        repos: {
          listCommits: () => {
            ov_calls++
            if (ov_calls == 1) return Promise.reject(Object.assign(new Error('500'), { status: 500 }))
            if (ov_calls == 2) return d_worker.promise
            return Promise.resolve(ok_commits())
          },
        },
      }
      await ov.init()
      ov.push('#a', 'sha2')
      await tick()
      ov_modal._onConfirm()
      await tick()
      let ov_done = 'pending'
      const ov_cmd = ov.context._on_command_update('#a').then(() => (ov_done = 'ok'), e => (ov_done = e.message))
      await tick()
      const st_wait = ov_modal.state()
      d_worker.reject(fetch_wrapped_err(401))
      await tick()
      const st_401 = ov_modal.state()
      if (st_401.token) await ov_modal.submit('ghp_TEST_OV_B')
      await ov_modal.drain(true)
      await Promise.race([ov_cmd, tick(20)])
      check(
        'Finding 1 (overlap): /update serializes before prompting/progress, shows token prompt in front after worker 401, and completes cleanly',
        [st_wait.visible, { visible: st_401.visible, progress: st_401.progress, token: st_401.token, pending: st_401.pending }, ov_done, ov.context._this.global_store.token, ov.alerts],
        [false, { visible: true, progress: false, token: true, pending: 0 }, 'ok', 'ghp_TEST_OV_B', []]
      )

      const mid_drop = make_auth_page({ stored: 'ghp_TEST_DROP_A', include_cmd: true, extra_items: ['#b'] })
      const drop_modal = attach_modal(mid_drop)
      const d_first = defer()
      mid_drop.github = { repos: { listCommits: ({ path: p }) => (p == 'a.md' ? d_first.promise : Promise.resolve(ok_commits())) } }
      let drop_done = 'pending'
      const drop_cmd = mid_drop.context._on_command_update().then(() => (drop_done = 'ok'), e => (drop_done = e.message))
      await tick()
      mid_drop.ls.delete('mindpage_github_token')
      d_first.resolve(ok_commits())
      await tick()
      const st_drop = drop_modal.state()
      await drop_modal.drain(true)
      await Promise.race([drop_cmd, tick(20)])
      check(
        'Finding 1 (token cleared mid-progress): never prompts behind progress; stops cleanly with one-line message',
        [st_drop.visible, st_drop.token, st_drop.pending, st_drop.content.includes('missing GitHub token'), drop_done],
        [true, false, 0, true, 'ok']
      )

      for (const [label, grammar] of [['grammar v1', { version: 1 }], ['opaque marker', { version: 2, containsOpaqueMarker: () => true }]]) {
        const inel = make_auth_page({ include_cmd: true })
        const inel_modal = attach_modal(inel)
        inel.context.window._grammar = grammar
        inel.it.attr.embeds = [{ path: 'e.js', sha: 'e0', body: 'orig' }]
        inel.it.text = '#a\n```js:e.js\nbody\n```'
        let gh_calls = 0
        inel.github = { repos: { listCommits: async () => (gh_calls++, ok_commits()) } }
        let inel_done = 'pending'
        const inel_cmd = inel.context._on_command_update('#a').then(() => (inel_done = 'ok'), e => (inel_done = e.message))
        await tick()
        const prompted = inel_modal.state().visible
        await inel_modal.drain()
        await Promise.race([inel_cmd, tick(20)])
        check(
          `Finding 2 (${label}): /update does not prompt or store a token when target fails embed preflight`,
          [prompted, inel.ls.size, gh_calls, inel_done, inel.alerts],
          [false, 0, 0, 'ok', ['Updated 0 of 1 item']]
        )
      }
    }

    // Sitting 5 Point 1: refused token remembered in window memory (_this.store) so /update prompts
    // instead of looping on synced or #pusher stores, without deleting synced data
    {
      for (const [label, opts, bad_tok, new_tok, check_pusher] of [
        ['both localStorage and #updater synced hold refused A', { stored: 'ghp_TEST_S5_A', updater_token: 'ghp_TEST_S5_A' }, 'ghp_TEST_S5_A', 'ghp_TEST_S5_T', false],
        ['synced-only #updater holds refused A', { updater_token: 'ghp_TEST_S5_SA' }, 'ghp_TEST_S5_SA', 'ghp_TEST_S5_ST', false],
        ['#pusher store holds refused A (with localStorage A)', { stored: 'ghp_TEST_S5_PA', pusher_token: 'ghp_TEST_S5_PA' }, 'ghp_TEST_S5_PA', 'ghp_TEST_S5_PT', true],
      ]) {
        const pg = make_auth_page({ ...opts, include_cmd: true })
        const m = attach_modal(pg)
        pg.clients[bad_tok] = { repos: { listCommits: async () => { throw fetch_wrapped_err(401) } } }
        pg.clients[new_tok] = { repos: { listCommits: async () => ok_commits() } }
        const r1 = pg.context._on_command_update('#a')
        await tick()
        m._onConfirm()
        await r1
        const synced_after_401 = pg.context._this.global_store.token ?? null
        const pusher_after_401 = pg.pusher?.global_store.token ?? null
        const ls_after_401 = pg.ls.get('mindpage_github_token') ?? null
        let done2 = 'pending'
        const r2 = pg.context._on_command_update('#a').then(() => (done2 = 'ok'), e => (done2 = e.message))
        await tick()
        const st2 = m.state()
        if (st2.token) await m.submit(new_tok)
        await m.drain(true)
        await Promise.race([r2, tick(20)])
        check(
          `Sitting 5.1 (${label}): 401 leaves synced intact, next /update prompts, typed T succeeds and publishes`,
          [
            synced_after_401,
            check_pusher ? pusher_after_401 : null,
            ls_after_401,
            st2.token,
            st2.progress,
            st2.pending,
            done2,
            pg.context._this.global_store.token,
            check_pusher ? pg.pusher.global_store.token : null,
            pg.tokens_seen,
          ],
          [
            opts.updater_token ?? null,
            check_pusher ? bad_tok : null,
            null,
            true,
            false,
            0,
            'ok',
            new_tok,
            check_pusher ? bad_tok : null,
            [bad_tok, new_tok],
          ]
        )
      }

      // (1c) a newer token B arriving in synced store from another device is used at once without a prompt
      const remote_pg = make_auth_page({ stored: 'ghp_TEST_S5_OLD', updater_token: 'ghp_TEST_S5_OLD', include_cmd: true })
      const remote_m = attach_modal(remote_pg)
      remote_pg.clients['ghp_TEST_S5_OLD'] = { repos: { listCommits: async () => { throw fetch_wrapped_err(401) } } }
      remote_pg.clients['ghp_TEST_S5_REMOTE_B'] = { repos: { listCommits: async () => ok_commits() } }
      const c1 = remote_pg.context._on_command_update('#a')
      await tick()
      remote_m._onConfirm()
      await c1
      remote_pg.context._this.global_store.token = 'ghp_TEST_S5_REMOTE_B' // remote rotation arrives
      const c2 = remote_pg.context._on_command_update('#a')
      await tick()
      const st_remote = remote_m.state()
      await remote_m.drain(true)
      await Promise.race([c2, tick(20)])
      check(
        'Sitting 5.1c: remote rotation B arriving after 401 on A is used immediately without a prompt',
        [st_remote.token, remote_pg.tokens_seen, remote_pg.context._this.global_store.token],
        [false, ['ghp_TEST_S5_OLD', 'ghp_TEST_S5_REMOTE_B'], 'ghp_TEST_S5_REMOTE_B']
      )

      // (1d) user explicitly re-typing a previously refused token at the prompt uses it anyway
      const retype_pg = make_auth_page({ stored: 'ghp_TEST_S5_RETRY', updater_token: 'ghp_TEST_S5_RETRY', include_cmd: true })
      const retype_m = attach_modal(retype_pg)
      let attempt = 0
      retype_pg.clients['ghp_TEST_S5_RETRY'] = { repos: { listCommits: async () => (++attempt == 1 ? Promise.reject(fetch_wrapped_err(401)) : ok_commits()) } }
      const rc1 = retype_pg.context._on_command_update('#a')
      await tick()
      retype_m._onConfirm()
      await rc1
      let rc2_done = 'pending'
      const rc2 = retype_pg.context._on_command_update('#a').then(() => (rc2_done = 'ok'), e => (rc2_done = e.message))
      await tick()
      const st_retype = retype_m.state()
      if (st_retype.token) await retype_m.submit('ghp_TEST_S5_RETRY')
      await retype_m.drain(true)
      await Promise.race([rc2, tick(20)])
      check(
        'Sitting 5.1d: user typing a remembered refused token at the prompt still uses it',
        [st_retype.token, rc2_done, retype_pg.tokens_seen, retype_pg.ls.get('mindpage_github_token')],
        [true, 'ok', ['ghp_TEST_S5_RETRY', 'ghp_TEST_S5_RETRY'], 'ghp_TEST_S5_RETRY']
      )
    }

    // Sitting 5 Point 2: unified prompt policy — no prompt from an unstarted retry or after a refusal,
    // cold scan prompts at most once (cancel ends quietly while still checking retired items),
    // suppressed lookup logs one line, and a retry picks up a synced rotation without prompting
    {
      // (2a) 401 during on-load scan -> 30s retry opens 0 prompts, logs 1 warn line, and disarms
      const storm = make_auth_page({ stored: 'ghp_TEST_S5_STORM', updater_token: 'ghp_TEST_S5_STORM', timers: true, extra_items: ['#b', '#c'] })
      const storm_m = attach_modal(storm)
      storm.github = { repos: { listCommits: async () => { throw fetch_wrapped_err(401) } } }
      await storm.init()
      await tick()
      const pending_after_1 = storm.browser.pending()
      const log_idx = storm.logs.length
      const retry_prompts = []
      await storm.browser.advance(RETRY_SPACING)
      for (let i = 0; i < 4 && storm_m.state().visible; i++) {
        retry_prompts.push(storm_m.state().token)
        storm_m._onCancel()
        await tick()
      }
      const retry_warns = storm.logs.slice(log_idx).filter(([lvl, msg]) => lvl == 'warn' && msg.includes('missing token'))
      check(
        'Sitting 5.2a: retry after on-load 401 opens 0 prompts, logs 1 suppressed-prompt warn line, and disarms',
        [pending_after_1, retry_prompts, retry_warns.length, retry_warns[0]?.[1].includes('not prompting') ?? false, storm.browser.pending(), storm.browser.armed()],
        [1, [], 1, true, 0, [0, 0]]
      )

      // (2b) cold load with no token anywhere prompts at most once; cancel ends scan quietly and still queues retired items
      const cold = make_auth_page({ extra_items: ['#b', '#c', '#chat/fable'] })
      const retired_it = Object.values(cold.items).find(i => i.name == '#chat/fable')
      retired_it.attr.repo = 'mind.items'
      const cold_m = attach_modal(cold)
      const cold_p = cold.init()
      const cold_prompts = []
      for (let i = 0; i < 5; i++) {
        await tick()
        const st = cold_m.state()
        if (!st.visible || !st.token) break
        cold_prompts.push(st.token)
        cold_m._onCancel()
      }
      await cold_p
      await tick()
      const retired_dialog = cold_m.state().visible ? cold_m.state().content : null
      if (cold_m.state().visible) cold_m._onCancel() // Skip retired dialog (close() re-asks per worker contract)
      await tick()
      const cold_warns = cold.logs.filter(([lvl, msg]) => lvl == 'warn' && msg.includes('missing token'))
      check(
        'Sitting 5.2b: cold scan with no token prompts once, cancel ends non-retired checks quietly, retired item still queued',
        [cold_prompts, cold_warns.length, cold.tokens_seen.length, retired_dialog?.includes('#chat/fable') ?? false],
        [[true], 1, 0, true]
      )

      // (2c) scan when a token was already refused in this window never prompts and logs 1 warn line
      const ref_scan = make_auth_page({ extra_items: ['#b', '#c'] })
      const ref_m = attach_modal(ref_scan)
      ref_scan.context._this.store._refused_tokens = new Set(['ghp_TEST_S5_PRIOR'])
      const ref_p = ref_scan.init()
      await tick()
      const prompted = ref_m.state().visible
      await ref_m.drain()
      await ref_p
      const ref_warns = ref_scan.logs.filter(([lvl, msg]) => lvl == 'warn' && msg.includes('missing token'))
      check(
        'Sitting 5.2c: scan after a prior 401 refusal in this window never prompts and logs 1 warn line',
        [prompted, ref_warns.length, ref_warns[0]?.[1].includes('not prompting') ?? false],
        [false, 1, true]
      )

      // (2d) 30s retry after 401 uses a remotely synced newer token B without prompting and checks all items
      const rec = make_auth_page({ stored: 'ghp_TEST_S5_REC_A', updater_token: 'ghp_TEST_S5_REC_A', timers: true, extra_items: ['#b', '#c'] })
      const rec_m = attach_modal(rec)
      rec.clients['ghp_TEST_S5_REC_A'] = { repos: { listCommits: async () => { throw fetch_wrapped_err(401) } } }
      rec.clients['ghp_TEST_S5_REC_B'] = { repos: { listCommits: async () => ok_commits(), getCommit: async ({ path: fp }) => ({ data: { files: [{ filename: fp, sha: `h:#${fp[0]} old body` }] } }) } }
      await rec.init()
      await tick()
      rec.context._this.global_store.token = 'ghp_TEST_S5_REC_B'
      await rec.browser.advance(RETRY_SPACING)
      check(
        'Sitting 5.2d: retry after 401 picks up remote rotation B with 0 prompts, checks all 3 items, and disarms',
        [rec_m.state().visible, rec.tokens_seen, rec.browser.pending(), rec.browser.armed()],
        [false, ['ghp_TEST_S5_REC_A', 'ghp_TEST_S5_REC_B', 'ghp_TEST_S5_REC_B', 'ghp_TEST_S5_REC_B'], 0, [0, 0]]
      )

      // Sitting 6: a non-token `false` return from check_updates (here a transient opaque marker
      // landing in #a's embed during getCommit) must NOT set no_token when a valid token is present
      const non_tok = make_auth_page({ stored: 'ghp_TEST_S6_OK', extra_items: ['#b'] })
      non_tok.it.attr.embeds = [{ path: 'e.js', sha: 'e0', body: 'orig' }]
      non_tok.it.text = '#a\n```js:e.js\norig\n```'
      let opaque_now = false
      non_tok.it.read = () => (opaque_now ? '#a\n```js:e.js\nOPAQUE_MARKER\n```' : non_tok.it.text)
      non_tok.context.window._grammar = {
        version: 2,
        containsOpaqueMarker: body => {
          const hit = body.includes('OPAQUE_MARKER')
          if (hit) opaque_now = false
          return hit
        },
        edit: (t, fn) => fn(t),
      }
      const queried = []
      non_tok.github = {
        repos: {
          listCommits: async ({ path: fp }) => (queried.push(fp ?? 'ref'), ok_commits()),
          getCommit: async ({ path: fp }) => {
            if (fp == 'a.md') opaque_now = true
            return { data: { files: [{ filename: fp, sha: `h:#${fp[0]} old body` }] } }
          },
        },
      }
      await non_tok.init()
      await tick()
      check(
        'Sitting 6: non-token false return from check_updates still checks subsequent items when token exists',
        [queried, non_tok.logs.some(([lvl, m]) => lvl == 'warn' && m.includes('contains a vault result'))],
        [['ref', 'a.md', 'b.md'], true]
      )

      // Sitting 7 Finding 1 (worker): 401 at load with local+synced A -> webhook for #a #b #c ->
      // Update -> Cancel token prompt -> 1 prompt total, all 3 held, none consumed
      {
        const wk = make_auth_page({ stored: 'ghp_TEST_S7_A', updater_token: 'ghp_TEST_S7_A', extra_items: ['#b', '#c'] })
        const wm = attach_modal(wk)
        wk.github = { repos: { listCommits: async () => { throw fetch_wrapped_err(401) } } }
        await wk.init()
        await tick()
        wk.push_commits([['sha2', ['a.md', 'b.md', 'c.md']]])
        await tick()
        const ready_msg = wm.state().content
        wm._onConfirm() // click Update on ready dialog
        const prompts = []
        for (let i = 0; i < 5; i++) {
          await tick()
          const st = wm.state()
          if (!st.visible || !st.token) break
          prompts.push(st.token)
          wm._onCancel()
        }
        await tick()
        check(
          'Sitting 7.1 (worker): asks once per batch and holds all 3 items on cancel without consuming any',
          [
            ready_msg.includes('3 installed items'),
            prompts.length,
            Object.keys(wk.store().held_updates).sort(),
            Object.keys(wk.store().accepted_updates),
            wk.tokens_seen,
            wk.logs.filter(([, m]) => String(m).includes('update no longer needed')).length,
            wk.logs.some(([lvl, m]) => lvl == 'error' && m.includes('update batch stopped') && m.includes('missing GitHub token')),
          ],
          [true, 1, ['i1', 'i2', 'i3'], [], ['ghp_TEST_S7_A'], 0, true]
        )
      }

      // Sitting 7 Finding 2 (scan): empty stores -> eligible #a prompts -> embed acquires opaque
      // marker while prompt is open -> Cancel -> #b must NOT prompt again
      {
        const sc = make_auth_page({ extra_items: ['#b'] })
        const sm = attach_modal(sc)
        sc.it.attr.embeds = [{ path: 'e.js', sha: 'e0', body: 'orig' }]
        sc.it.text = '#a\n```js:e.js\norig\n```'
        sc.context.window._grammar = { version: 2, containsOpaqueMarker: body => body.includes('OPAQUE_MARKER'), edit: (t, fn) => fn(t) }
        const init_p = sc.init()
        const prompts = []
        for (let i = 0; i < 4; i++) {
          await tick()
          const st = sm.state()
          if (!st.visible || !st.token) break
          prompts.push(st.token)
          if (i == 0) sc.it.text = '#a\n```js:e.js\nOPAQUE_MARKER\n```' // mutates while prompt is open
          sm._onCancel()
        }
        await init_p
        await tick()
        const missing_warns = sc.logs.filter(([lvl, m]) => lvl == 'warn' && m.includes('missing token'))
        check(
          'Sitting 7.2 (scan): prompts once even if #a embed acquires opaque marker while prompt is open',
          [prompts.length, missing_warns.length, sc.tokens_seen.length],
          [1, 1, 0]
        )
      }

      // Sitting 7 Finding 3 (prompt): held startup request A -> another tab clears local A ->
      // /update opens prompt -> startup 401 creates _refused_tokens -> user submits A -> A is used
      {
        const rt = make_auth_page({ stored: 'ghp_TEST_S7_E', include_cmd: true })
        const rm = attach_modal(rt)
        const d_start = defer()
        let calls = 0
        rt.github = {
          repos: {
            listCommits: () => (++calls == 1 ? d_start.promise : Promise.resolve(ok_commits())),
          },
        }
        const init_p = rt.init()
        await tick()
        rt.ls.delete('mindpage_github_token') // cleared from another tab while startup holds A
        let done_rt = 'pending'
        const cmd_p = rt.context._on_command_update('#a').then(() => (done_rt = 'ok'), e => (done_rt = e.message))
        await tick()
        const st_open = rm.state()
        d_start.reject(fetch_wrapped_err(401)) // creates _this.store._refused_tokens = Set(['ghp_TEST_S7_E'])
        await init_p
        await tick()
        if (st_open.token) await rm.submit('ghp_TEST_S7_E')
        const st_done = rm.state()
        await rm.drain(true)
        await Promise.race([cmd_p, tick(20)])
        check(
          'Sitting 7.3 (prompt): re-typed A is used even when 401 created _refused_tokens while prompt was open',
          [
            st_open.token,
            rt.tokens_seen,
            [...(rt.store()._refused_tokens ?? [])],
            rt.ls.get('mindpage_github_token'),
            st_done.content.includes('Updated 0 of 1 item'),
            done_rt,
          ],
          [true, ['ghp_TEST_S7_E', 'ghp_TEST_S7_E'], [], 'ghp_TEST_S7_E', true, 'ok']
        )
      }

      // Sitting 7 Finding 4a (command): token cleared during last listCommits -> stops with ONE
      // missing-token log line, no rate-limit hint, and no "Updated 0 of 1"
      {
        const c4a = make_auth_page({ stored: 'ghp_TEST_S7_L', include_cmd: true })
        const m4a = attach_modal(c4a)
        c4a.github = {
          repos: {
            listCommits: async () => (c4a.ls.delete('mindpage_github_token'), { data: [{ sha: 'sha2' }] }),
          },
        }
        let done4a = 'pending'
        const p4a = c4a.context._on_command_update('#a').then(() => (done4a = 'ok'), e => (done4a = e.message))
        await tick()
        const msg4a = m4a.state().content
        await m4a.drain(true)
        await Promise.race([p4a, tick(20)])
        const tok_logs = c4a.logs.filter(([, m]) => String(m).includes('missing') && String(m).includes('token'))
        check(
          'Sitting 7.4a (command): token cleared during listCommits stops with 1 missing-token line, no rate-limit hint, no Updated 0 of 1',
          [
            msg4a.includes('Update stopped at 1/1 (#a) after updating 0 items') && msg4a.includes('missing GitHub token'),
            msg4a.includes('rate limit'),
            msg4a.includes('Updated 0 of 1'),
            tok_logs.length,
            c4a.alerts,
            done4a,
          ],
          [true, false, false, 1, [], 'ok']
        )
      }

      // Sitting 7 Finding 4b (command): concurrent 401 during dependency install -> restart lookup
      // throws missingToken so parent is NOT counted as updated without a write
      {
        const c4b = make_auth_page({ stored: 'ghp_TEST_S7_D', include_cmd: true })
        const m4b = attach_modal(c4b)
        c4b.context._this.store.modified_ids = []
        let writes = 0
        c4b.it.write = t => (writes++, (c4b.it.text = t), true)
        c4b.github = {
          repos: {
            listCommits: async () => ({ data: [{ sha: 'sha2' }] }),
            getContent: async () => b64_content('#a #dep'),
          },
        }
        c4b.context.MindBox = {
          create: async () => {
            // concurrent 401 clears localStorage and remembers token refused while dep installs
            await c4b.context._github_call('ghp_TEST_S7_D')(async () => { throw fetch_wrapped_err(401) }).catch(() => {})
            return c4b.item('#dep', 'i_dep')
          },
        }
        let done4b = 'pending'
        const p4b = c4b.context._on_command_update('#a').then(() => (done4b = 'ok'), e => (done4b = e.message))
        await tick()
        m4b._onCancel() // unblock queued missing-dep confirm behind progress
        await tick()
        m4b._onConfirm() // confirm dependency install
        await tick()
        await m4b.drain(true)
        await Promise.race([p4b, tick(20)])
        check(
          'Sitting 7.4b (command): concurrent 401 during dep install stops with 0 updated and 0 parent writes',
          [
            writes,
            c4b.it.attr.sha,
            c4b.it.text,
            c4b.alerts.length == 1 && c4b.alerts[0].includes('after updating 0 items') && c4b.alerts[0].includes('missing GitHub token'),
            c4b.alerts.some(a => a.includes('updated 1 item')),
            done4b,
          ],
          [0, 'sha1', '#a old body', true, false, 'ok']
        )
      }

      // Sitting 7 Finding 4c (command): post-write check is optional so an accepted write still
      // counts even if the token disappears right after item.write()
      {
        const c4c = make_auth_page({ stored: 'ghp_TEST_S7_PW', include_cmd: true })
        const m4c = attach_modal(c4c)
        c4c.context._this.store.modified_ids = []
        c4c.it.write = t => {
          c4c.it.text = t
          c4c.ls.delete('mindpage_github_token')
          delete c4c.context._this.global_store.token
          return true
        }
        c4c.github = {
          repos: {
            listCommits: async () => ({ data: [{ sha: 'sha2' }] }),
            getContent: async () => b64_content('#a new body'),
          },
        }
        let done4c = 'pending'
        const p4c = c4c.context._on_command_update('#a').then(() => (done4c = 'ok'), e => (done4c = e.message))
        await tick()
        const st4c = m4c.state()
        await m4c.drain(true)
        await Promise.race([p4c, tick(20)])
        check(
          'Sitting 7.4c (command): post-write check is optional so accepted write counts when token vanishes after write',
          [c4c.it.text, c4c.it.attr.sha, st4c.token, st4c.content, done4c],
          ['#a new body', 'sha2', false, 'Updated 1 of 1 item', 'ok']
        )
      }
    }
  }
}

const main = async () => {
  await retry_rows()
  await wiring_rows()
  await token_rows()
  if (failures) {
    console.log(`${failures} failed`)
    process.exit(1)
  }
  console.log('all ok')
  process.exit(0)
}
process.exitCode = 1
main().catch(err => {
  console.error(err)
  process.exit(1)
})
