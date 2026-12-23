#!/usr/bin/env node
// mocked state-transition harness for the bridge-reply auto-push (review 188 §1.4):
// loads the REAL pusher.js into a vm with fake timers, a deferred fake GitHub client,
// and a live fake item, then drives _on_item_change through the production schedules
// the pure table cannot see. No Firestore, real GitHub, or browser.
const fs = require('fs')
const vm = require('vm')
const src = fs.readFileSync(__dirname + '/../pusher.js', 'utf8')

const P = '#chat topic\n<<user>> hi'
const FOOTER = "<<agent('vault/default · run ab12cd34 · $0.03 · 22s')>>"
const reply = body => FOOTER + '\n<!--inert-->\n' + body + '\n<!--/inert-->'
const append = (pre, r) => (pre.endsWith('\n') ? pre : pre + '\n') + r

let failures = 0
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ': ' + JSON.stringify(actual) + ' != ' + JSON.stringify(expected)}`)
}
const flush = () => new Promise(resolve => setImmediate(resolve))

// the fake repo models git's fast-forward rule: createTree applies entries to its base_tree,
// createCommit records the parent, updateRef refuses a commit whose parent is not the head,
// getBranch reports the real head and getContent a path's blob at a commit (404 when absent);
// externalCommit(path, content) is a commit this tab did not make (the vault's item tool)
function makeWorld({ holdTree = false, items = ['session1'], holdReload = true, branchCacheMs = 0 } = {}) {
  const taskMap = {}
  let branchCache = null // { at, resp } when branchCacheMs > 0 (models browser max-age cache)
  const runningTasks = {}
  const scheduled = [] // [{ at, seq, fn }]
  let seq = 0
  const world = {
    holds: [], // recorded _hold_reload takes: { id, name, active, releases }
    activeHolds: () => world.holds.filter(h => h.active).map(({ id, name }) => ({ id, name })),
    now: 0, // virtual clock (ms) for index.svelte task scheduling
    holding: holdTree, // createTree stalls while true (in-flight git write)
    timers: [], // captured setTimeout callbacks (fake timers)
    tasks: taskMap, // active named tasks: name -> task fn
    scheduled, // pending scheduled task firings
    deleted: new Set(), // session ids treated as deleted by _exists
    commits: [], // item file contents of the commit objects created, in order
    pushed: [], // the contents whose ref update succeeded (master actually moved)
    submitted: [], // [parent, tree] per commit object created
    treeWaiters: [], // held createTree resolvers when holdTree
    logs: [],
    item: null,
    items: {},
    heads: 0, // getBranch calls
    branchFetches: [], // per-call request.fetch passed to getBranch (null when default)
    reads: 0, // getContent calls
    contentRefs: [], // the refs getContent was asked for, in order
    contentFetches: [], // per-call request.fetch passed to getContent (null when default)
    repo: { head: 'c0', commits: { c0: { parent: null, tree: 't0' } }, trees: { t0: {} }, n: 0 },
    getContentError: null, // thrown by getContent when set (a non-404 failure)
    holdingContent: false, // getContent stalls while true (a slow read)
    contentWaiters: [], // held getContent resolvers when holdingContent
    getBranchError: null, // thrown by getBranch when set
    branches: {}, // other refs updated (update_branch after a prune)
    fetchCalls: [], // calls reaching sandbox.fetch
    declineWrite: false, // item.write returns false without changing text when true
    writes: 0, // item.write calls
    writeTypes: [], // second argument (type) passed to each item.write call
    modals: [], // _modal calls
    modalCloses: 0, // _modal_close calls
  }
  const scheduleAt = (fn, delayMs) => {
    scheduled.push({ at: world.now + Math.max(0, delayMs || 0), seq: ++seq, fn })
  }
  const finishTask = (name, task, method, ...args) => {
    if (taskMap[name] !== task) return
    task[method]?.(...args)
    delete taskMap[name]
  }
  const dispatch_task = (name, func, delay_ms = 0, repeat_ms = -1) => {
    const task = () => {
      if (taskMap[name] !== task) return
      const p = (runningTasks[name] = Promise.allSettled([runningTasks[name]]).then(() => {
        try {
          if (taskMap[name] !== task) return
          return Promise.resolve(func())
            .then(out => {
              if (taskMap[name] !== task) return
              if (out === null) finishTask(name, task, '_on_cancel')
              else if (out >= 0) scheduleAt(task, out)
              else if (repeat_ms >= 0) scheduleAt(task, repeat_ms)
              else finishTask(name, task, '_on_done', out)
            })
            .catch(e => {
              if (taskMap[name] !== task) return
              finishTask(name, task, '_on_error', e)
            })
        } catch (e) {
          if (taskMap[name] !== task) return
          finishTask(name, task, '_on_error', e)
        }
      })).finally(() => {
        if (runningTasks[name] === p) delete runningTasks[name]
      })
    }
    taskMap[name]?.['_on_cancel']?.()
    taskMap[name] = task
    scheduleAt(task, delay_ms)
    return task
  }
  const cancel_task = name => {
    if (!taskMap[name]) return
    taskMap[name]['_on_cancel']?.()
    delete taskMap[name]
  }
  const pending_task = name => !!taskMap[name]
  world.advance = async ms => {
    const target = world.now + ms
    while (true) {
      scheduled.sort((a, b) => a.at - b.at || a.seq - b.seq)
      if (!scheduled.length || scheduled[0].at > target) break
      const next = scheduled.shift()
      world.now = next.at
      next.fn()
      await flush()
    }
    world.now = target
    await flush()
  }
  const blob = content => ({ sha: world.sandbox.github_sha(content), content })
  const applied = (base, entries) => {
    const tree = { ...world.repo.trees[base] }
    for (const e of entries) {
      if (e.sha === null) delete tree[e.path]
      else tree[e.path] = blob(e.content)
    }
    return tree
  }
  world.externalCommit = (path, content) => {
    const head = world.repo.head
    const tree = 'xtree' + ++world.repo.n
    world.repo.trees[tree] = applied(world.repo.commits[head].tree, [{ path, content }])
    const sha = 'xcommit' + world.repo.n
    world.repo.commits[sha] = { parent: head, tree }
    world.repo.head = sha
    return sha
  }
  world.fileAtHead = path => world.repo.trees[world.repo.commits[world.repo.head].tree][path]?.content
  const github = {
    git: {
      getTree: async ({ tree_sha }) => ({
        data: {
          tree: Object.entries(world.repo.trees[tree_sha]).map(([path, b]) => ({
            path,
            sha: b.sha,
            type: 'blob',
            mode: '100644',
          })),
        },
      }),
      createTree: async ({ base_tree, tree }) => {
        world.lastTree = tree
        if (world.holding) await new Promise(resolve => world.treeWaiters.push(resolve))
        const sha = 'tree' + ++world.repo.n
        world.repo.trees[sha] = applied(base_tree, tree)
        return { data: { sha } }
      },
      createCommit: async ({ parents, tree }) => {
        const content = world.lastTree.find(e => e.path.startsWith('items/'))?.content
        world.commits.push(content)
        const sha = 'commit' + world.commits.length
        world.repo.commits[sha] = { parent: parents[0], tree }
        world.submitted.push([parents[0], tree])
        return { data: { sha } }
      },
      updateRef: async ({ ref, sha }) => {
        if (ref !== 'heads/master') return (world.branches[ref] = sha), {} // e.g. last_prune
        if (world.repo.commits[sha].parent !== world.repo.head) throw new Error('Update is not a fast forward')
        world.repo.head = sha
        world.pushed.push(world.commits[Number(sha.replace('commit', '')) - 1])
        return {}
      },
    },
    repos: {
      getBranch: async opts => {
        world.heads++
        const customFetch = opts?.request?.fetch ?? null
        world.branchFetches.push(customFetch)
        if (world.getBranchError) throw world.getBranchError
        if (branchCacheMs > 0) {
          let cacheMode = null
          if (typeof customFetch === 'function') {
            const before = world.fetchCalls.length
            await customFetch('https://api.github.com/repos/o/r/branches/master', { method: 'GET' })
            if (world.fetchCalls.length > before)
              cacheMode = world.fetchCalls[world.fetchCalls.length - 1]?.init?.cache ?? null
          }
          const bypass = cacheMode === 'no-cache' || cacheMode === 'no-store' || cacheMode === 'reload'
          if (!bypass && branchCache && world.now - branchCache.at < branchCacheMs)
            return branchCache.resp
          const head = world.repo.head
          const resp = { data: { commit: { sha: head, commit: { tree: { sha: world.repo.commits[head].tree } } } } }
          if (cacheMode !== 'no-store') branchCache = { at: world.now, resp }
          return resp
        }
        const head = world.repo.head
        return { data: { commit: { sha: head, commit: { tree: { sha: world.repo.commits[head].tree } } } } }
      },
      listCommits: async () => ({ data: [{ sha: world.repo.head }] }),
      getCommit: async ({ ref }) => ({
        data: {
          files: Object.entries(world.repo.trees[world.repo.commits[ref].tree]).map(([filename, b]) => ({
            filename,
            sha: b.sha,
          })),
        },
      }),
      getContent: async ({ path, ref, request }) => {
        world.lastContentRef = ref
        world.reads++
        world.contentRefs.push(ref)
        world.contentFetches.push(request?.fetch ?? null)
        if (world.getContentError) throw world.getContentError
        const commit = !ref || ref === 'heads/master' ? world.repo.head : ref // default/live head, or a commit
        const entry = world.repo.trees[world.repo.commits[commit].tree][path]
        // the server answers at the head of the request; a held read delays the answer's delivery
        if (world.holdingContent) await new Promise(resolve => world.contentWaiters.push(resolve))
        if (!entry) throw Object.assign(new Error('Not Found'), { status: 404 })
        return { data: { sha: entry.sha, content: Buffer.from(entry.content).toString('base64') } }
      },
    },
  }
  const sandbox = {
    TextEncoder,
    Date,
    Promise,
    JSON,
    Object,
    Array,
    Math,
    RegExp,
    String,
    atob,
    btoa,
    decodeURIComponent,
    encodeURIComponent,
    console,
    window: {
      _primary: true,
      ...(holdReload
        ? {
            _hold_reload: (id, name) => {
              const rec = { id, name, active: true, releases: 0 }
              world.holds.push(rec)
              return () => {
                rec.active = false
                rec.releases++
              }
            },
          }
        : {}),
    },
    setTimeout: fn => world.timers.push(fn),
    _hash_160_sha1: bytes => 'h' + Buffer.from(bytes).toString('hex'),
    _exists: id => !world.deleted.has(id),
    _modal: async opts => (world.modals.push(opts), 'msg'), // truthy: a /prune is confirmed
    _modal_close: async () => {
      world.modalCloses++
    },
    _modal_update: () => {},
    alert: msg => world.logs.push(['alert', msg]),
    _items: label =>
      Object.values(world.items).filter(
        it => !world.deleted.has(it.id) && (!label || it.name === label || it.id === label || it.saved_id === label)
      ),
    Octokit: function () {
      return github
    },
    _: {
      pull: (arr, v) => {
        const i = arr.indexOf(v)
        if (i >= 0) arr.splice(i, 1)
      },
    },
    merge: (a, b) => ({ ...a, ...b }),
    encodeBase64: () => '',
    fetch: async (url, init) => {
      world.fetchCalls.push({ url, init })
      return { ok: true, status: 200 }
    },
    _this: {
      store: { items: {}, github, _push: undefined, external_base: false, verified: {} }, // as init leaves it
      global_store: { dest: 'o/r', commit_sha: 'c0', tree_sha: 't0' },
      log: (...a) => world.logs.push(['log', ...a]),
      warn: (...a) => world.logs.push(['warn', ...a]),
      error: (...a) => world.logs.push(['error', ...a]),
      debug: () => {},
      dispatch_task,
      cancel_task,
      pending_task,
    },
    _item: id => {
      if (id === '#updater') return undefined
      const direct = world.items[id]
      if (direct) return world.deleted.has(direct.id) ? undefined : direct
      return Object.values(world.items).find(it => it.saved_id === id && !world.deleted.has(it.id))
    },
  }
  vm.createContext(sandbox)
  vm.runInContext(src, sandbox)
  sandbox._side_push_item = async () => {} // side-push exercised elsewhere
  world.sandbox = sandbox
  world.github = github
  for (const id of items) {
    world.items[id] = {
      id,
      saved_id: null,
      name: items.length > 1 ? id : 'chat',
      text: P,
      editing: false,
      saving: false,
      store: { _pusher: { auto_push_disabled: false } },
      read: () => '',
      write: (text, type) => {
        world.writes++
        world.writeTypes.push(type)
        if (world.items[id].read_only || world.declineWrite) return false
        if (id === items[0]) world.text = text
        else world.items[id].text = text
        setImmediate(() => world.change(false, false, id))
        return true
      },
      eval: () => {},
      pushable: false,
    }
  }
  world.item = world.items[items[0]] // the one item of the single-item rows (its text: world.text)
  Object.defineProperty(world.item, 'text', { get: () => world.text })
  world.text = P
  world.change = (remote, deleted = false, id = items[0]) =>
    sandbox._on_item_change(id, world.items[id].name, world.items[id].name, deleted, remote, false)
  // the same hook call as the app makes it: the source evaluated ANEW, in a scope of its own that
  // shares the window with every other evaluation (the app prepends an item's code to each call)
  world.changeFresh = (remote, deleted = false, id = items[0]) =>
    vm.runInContext(`(function () { 'use strict';\n${src}\n; return _on_item_change })()`, sandbox)(
      id, world.items[id].name, world.items[id].name, deleted, remote, false)
  return world
}

// two pushed items, doc1 (A, its text w.text) and doc2 (B); then an external commit elsewhere
// and an edit of A whose rejected push adopts the external base and retries: A verified there,
// B not yet (as S13 and S15 build by hand)
async function adoptedWorld() {
  const w = makeWorld({ items: ['session1', 'session2'] })
  const A = w.items.session1, B = w.items.session2
  A.saved_id = 'doc1'
  B.saved_id = 'doc2'
  B.text = 'B0'
  w.change(false, false, 'session1')
  await flush()
  await w.sandbox._this.store._push
  w.change(false, false, 'session2')
  await flush()
  await w.sandbox._this.store._push
  w.externalCommit('items/other.md', 'x')
  w.text = P + '\nA1'
  w.change(false, false, 'session1')
  await flush()
  await w.sandbox._this.store._push
  w.timers.splice(0).forEach(t => t())
  await flush()
  await w.sandbox._this.store._push
  return w
}

async function run() {
  // S1 (188 §1.2 schedule 1): local change BEFORE saved_id; reply before the retry
  {
    const w = makeWorld()
    w.change(false) // unsaved: auto_push_item schedules the 1s retry, no state recorded
    check('S1 retry scheduled, nothing pushed', [w.timers.length, w.commits.length], [1, 0])
    w.item.saved_id = 'doc1' // firestore save settles; bridge reads and answers
    w.text = append(P, reply('R1'))
    w.change(true) // reply arrives BEFORE the retry fires
    await flush()
    await w.sandbox._this.store._push
    const state = w.sandbox._this.store.items['doc1']
    check('S1 reply pushed once, mirror = final text', w.commits, [w.text])
    check('S1 map truthful', state.sha === state.remote_sha && state.sha === w.sandbox.github_sha(w.text), true)
    const timers = w.timers.splice(0)
    for (const t of timers) t() // the retry fires later
    await flush()
    await w.sandbox._this.store._push
    check('S1 retry is a no-op (still one commit)', w.commits.length, 1)
  }
  // S2 (schedule 2): reply arrives while the request Git write is IN-FLIGHT
  {
    const w = makeWorld({ holdTree: true })
    w.item.saved_id = 'doc1'
    w.change(false) // request push queued; createTree held
    await flush()
    check('S2 request push in-flight', w.treeWaiters.length, 1)
    w.text = append(P, reply('R2'))
    w.change(true) // reply while awaiting git; origin pending provenance -> push queued
    await flush()
    const stateBefore = w.sandbox._this.store.items['doc1']
    check('S2 no fictional reply state while in-flight', stateBefore?.remote_sha === w.sandbox.github_sha(w.text), false)
    w.holding = false // git recovers
    w.treeWaiters.splice(0).forEach(resolve => resolve())
    await flush()
    await w.sandbox._this.store._push
    await flush()
    const state = w.sandbox._this.store.items['doc1']
    // the in-flight request push captured the PRE-reply text; the queued reply push
    // then lands the final text -- the reply is pushed exactly once, mirror ends final
    // (S6 below exercises the assume/mark mutation-identity claim this row does not)
    check('S2 request commit then reply commit, mirror ends final', w.commits, [P, w.text])
    check('S2 map truthful', state.sha === state.remote_sha && state.sha === w.sandbox.github_sha(w.text), true)
  }
  // S3 (189 §1.1 corrected): the origin loses _primary while its request push is
  // GENUINELY IN FLIGHT -- only then does origin provenance act without primary
  {
    const w = makeWorld({ holdTree: true })
    w.item.saved_id = 'doc1'
    w.change(false) // request push queued; createTree held (state NOT completed)
    await flush()
    w.sandbox.window._primary = false // focus moves to another tab
    w.text = append(P, reply('R3'))
    w.change(true) // reply while in flight: pending provenance -> push
    await flush()
    w.holding = false
    w.treeWaiters.splice(0).forEach(resolve => resolve())
    await flush()
    await w.sandbox._this.store._push
    await flush()
    check('S3 in-flight origin pushes despite losing primary', w.commits, [P, w.text])
  }
  // S3b (189 §1.1): the ordinary completed/non-primary lifecycle -- after the request
  // push completed (which also DELETED its exact pending token, so this world does not
  // exercise stale-token precedence; the pure overlap rows carry that evidence), the
  // non-primary former origin assumes and the primary tab makes it true
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // request push completed: state P/P
    w.sandbox.window._primary = false
    w.text = append(P, reply('R3b'))
    w.change(true)
    await flush()
    await w.sandbox._this.store._push
    const state = w.sandbox._this.store.items['doc1']
    check('S3b no second commit from the former origin', w.commits.length, 1)
    check('S3b assumption recorded for the primary to make true', state.sha === state.remote_sha && state.sha === w.sandbox.github_sha(w.text), true)
  }
  // S6 (189 §1.4): an ordinary (non-bridge) remote edit while the request push is
  // RUNNING takes the assume branch and must MUTATE the very object the running
  // closure holds -- never replace it
  {
    const w = makeWorld({ holdTree: true })
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush() // closure started: it has read store.items['doc1']
    const held = w.sandbox._this.store.items['doc1']
    held.sentinel = 'held'
    w.text = P + '\nremote ordinary edit'
    w.change(true) // non-bridge remote change -> assume branch
    const after = w.sandbox._this.store.items['doc1']
    check('S6 assume branch mutated the SAME object', after === held && after.sentinel === 'held', true)
    w.holding = false
    w.treeWaiters.splice(0).forEach(resolve => resolve())
    await flush()
    await w.sandbox._this.store._push
    await flush()
    // the completing push records what IT pushed (P) on that same live object; the
    // newer remote text's mirroring belongs to its originator tab (init reconciles)
    check('S6 completing push wrote the same live object, no orphan', held === w.sandbox._this.store.items['doc1'] && held.sha === held.remote_sha && held.sha === w.sandbox.github_sha(P), true)
  }
  // S4: the request push FAILS (external non-fast-forward, the external commits having
  // changed this item's own file: no automatic retry); the reply must MARK, never become
  // reply/reply fiction
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'external text') // the mirror holds a text this tab lacks
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    const afterFail = { ...w.sandbox._this.store.items['doc1'] }
    check('S4 failed push disabled auto-push (lost track)', afterFail.remote_sha, undefined)
    w.text = append(P, reply('R4'))
    w.change(true)
    await flush()
    await w.sandbox._this.store._push
    const state = w.sandbox._this.store.items['doc1']
    check('S4 no fiction: remote_sha stays unset', state.remote_sha, undefined)
    check('S4 unmarked at refusal, decision armed', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, true])
    await w.advance(30_000)
    check('S4 badge surfaced at 30s decision', w.item.pushable, true)
  }
  // S5: auto-push disabled -> arm decision (badge at 30s + honest state), no push, no assumption
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.item.store._pusher.auto_push_disabled = true
    w.text = append(P, reply('R5'))
    w.change(true)
    await flush()
    const state = w.sandbox._this.store.items['doc1']
    check('S5 no second commit', w.commits.length, 1)
    check('S5 sha recorded, remote_sha honest (request push)', [state.sha === w.sandbox.github_sha(w.text), state.remote_sha === w.sandbox.github_sha(P)], [true, true])
    check('S5 unmarked at refusal, decision armed', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, true])
    await w.advance(30_000)
    check('S5 badge surfaced at 30s decision', w.item.pushable, true)
  }
  // S7: an external commit elsewhere in the repo (the vault's item tool committed another
  // item) moved master; the automatic push of a local edit fails once, finds this item's
  // file at the new head as this tab pushed it, and retries ONCE on that head
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // pushed: state P/P, master at commit1
    const head = w.externalCommit('items/other.md', 'another item') // this item's file untouched
    w.text = P + '\nlocal edit'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    const state = w.sandbox._this.store.items['doc1']
    check('S7 rejected once, retry scheduled, nothing pushed yet', [w.timers.length, w.pushed.length, w.lastContentRef], [1, 1, head])
    check('S7 base moved to the fetched head, session marked external', [w.sandbox._this.global_store.commit_sha, w.sandbox._this.store.external_base], [head, true])
    check('S7 not marked, auto-push kept', [w.item.pushable, state.remote_sha === w.sandbox.github_sha(P)], [false, true])
    w.timers.splice(0).forEach(t => t()) // the retry fires
    await flush()
    await w.sandbox._this.store._push
    check('S7 the retry was built on the fetched head and pushed the edit once', [w.submitted[w.submitted.length - 1][0], w.pushed], [head, [P, w.text]])
    check('S7 map truthful, the other item untouched', [state.sha === state.remote_sha && state.sha === w.sandbox.github_sha(w.text), w.fileAtHead('items/other.md')], [true, 'another item'])
    check('S7 warned once, retrying', w.logs.filter(l => l[0] == 'warn').map(l => /retrying once/.test(l[1])), [true])
  }
  // S8: the external commit changed THIS item's file: no retry, stop and mark as before
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.externalCommit('items/doc1.md', 'changed elsewhere')
    w.text = P + '\nlocal edit'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    const state = w.sandbox._this.store.items['doc1']
    check('S8 no retry, nothing more pushed, the external text kept', [w.timers.length, w.pushed.length, w.fileAtHead('items/doc1.md')], [0, 1, 'changed elsewhere'])
    check('S8 lost track, unmarked at refusal, decision armed', [state.remote_sha, w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [undefined, false, true])
    await w.advance(30_000)
    check('S8 marked at 30s decision', w.item.pushable, true)
    check('S8 warned about the changed file', w.logs.some(l => l[0] == 'warn' && l[1].includes('changed items/doc1.md')), true)
  }
  // S9: the one retry is rejected too (master moved again while the retry's tree was being
  // written): no third attempt, the item marked; the durable disabling of a never-pushed
  // item is the inherited limitation (both shas undefined), not this row's claim
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/other.md', 'x') // master moved before the first push
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    check('S9 first rejection retries (the absent file matches a never-pushed item)', w.timers.length, 1)
    w.holding = true // the retry: its head verified, its tree held...
    w.timers.splice(0).forEach(t => t())
    await flush()
    check('S9 the retry is writing its tree', w.treeWaiters.length, 1)
    w.externalCommit('items/other.md', 'y') // ...and master moves again meanwhile
    w.holding = false
    w.treeWaiters.splice(0).forEach(resolve => resolve())
    await flush()
    await w.sandbox._this.store._push
    const state = w.sandbox._this.store.items['doc1']
    check('S9 second rejection: no third attempt, no extra read at refusal, decision armed', [w.timers.length, state.remote_sha, w.item.pushable, w.heads, w.reads, w.sandbox._this.pending_task('pushable:doc1')], [0, undefined, false, 1, 1, true])
    await w.advance(30_000)
    check('S9 marked at 30s decision with one blob read and no branch read', [w.item.pushable, w.heads, w.reads], [true, 1, 2])
    check('S9 warned (again)', w.logs.some(l => l[0] == 'warn' && l[1].includes('(again)')), true)
  }
  // S10 (review 0 B1): two items; an external commit changed B's file while the tab holds
  // B's old text; local edits of A and B are queued together. A's push is rejected, adopts
  // the head and retries once; B's queued push, on that base, must find its file changed and
  // stop and mark, never overwrite; A's retry then lands
  {
    const w = makeWorld({ items: ['session1', 'session2'] })
    const A = w.items.session1, B = w.items.session2
    A.saved_id = 'doc1'
    B.saved_id = 'doc2'
    B.text = 'B0'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push // both pushed: A P, B B0
    w.externalCommit('items/doc2.md', 'B-external') // B changed in the mirror, the tab not told
    w.text = P + '\nA-local'
    B.text = 'B-local'
    w.change(false, false, 'session1') // queued together, neither awaited
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    const sA = w.sandbox._this.store.items['doc1'], sB = w.sandbox._this.store.items['doc2']
    check('S10 A retries, B refused on the adopted base (unmarked until 30s decision)', [w.timers.length, sB.remote_sha, B.pushable, A.pushable, w.sandbox._this.pending_task('pushable:doc2')], [1, undefined, false, false, true])
    check('S10 B-external preserved', w.fileAtHead('items/doc2.md'), 'B-external')
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    await w.advance(30_000)
    check('S10 A landed on the external head, B still preserved and marked at 30s', [w.fileAtHead('items/doc1.md'), w.fileAtHead('items/doc2.md'), B.pushable, A.pushable], [w.text, 'B-external', true, false])
    check('S10 A truthful', sA.sha === sA.remote_sha && sA.sha === w.sandbox.github_sha(w.text), true)
    check('S10 B warned as changed by external commits', w.logs.some(l => l[0] == 'warn' && l[1].includes('items/doc2.md changed by unknown (external)')), true)
  }
  // S14 (the live failure of 2026-09-23): an item CREATED by an external commit and delivered
  // to the tab (assumed pushed) while the session's base, adopted earlier, lags master; a
  // local edit of that item must push, not be marked as changed (a check at the stale base
  // read the file as absent). The read is at the LIVE head; the base being stale, the ref
  // update rejects once and the retry lands on the fetched head.
  {
    const w = makeWorld({ items: ['session1', 'session2'] })
    const A = w.items.session1, B = w.items.session2
    A.saved_id = 'doc1'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push // A pushed on c0
    w.externalCommit('items/other.md', 'x')
    w.text = P + '\nA edit'
    w.change(false, false, 'session1') // rejected, the head adopted, the retry lands: external base
    await flush()
    await w.sandbox._this.store._push
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    check('S14 the session adopted an external base', w.sandbox._this.store.external_base, true)
    const created = w.externalCommit('items/doc2.md', 'B created') // the vault's item tool
    B.saved_id = 'doc2'
    B.text = 'B created'
    w.change(true, false, 'session2') // delivered: assumed pushed by its originator
    const sB = w.sandbox._this.store.items['doc2']
    check('S14 the delivered creation assumed pushed', sB.sha === sB.remote_sha && sB.sha === w.sandbox.github_sha('B created'), true)
    B.text = 'B created\ndone'
    w.change(false, false, 'session2') // the owner marks it done
    await flush()
    await w.sandbox._this.store._push
    check('S14 read at the live head, not marked; the stale base rejected once and re-verified at the fetched head, the retry scheduled', [w.contentRefs.slice(-2), B.pushable, w.timers.length], [['heads/master', created], false, 1])
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    check('S14 the retry landed on the fetched head', [w.fileAtHead('items/doc2.md'), B.pushable, sB.sha === sB.remote_sha, w.submitted[w.submitted.length - 1][0]], ['B created\ndone', false, true, created])
    check('S14 no conflict warned', w.logs.some(l => l[0] == 'warn' && l[1].includes('changed by unknown')), false)
  }
  // S11: a non-404 getContent failure during the check: the push fails and is logged, the
  // item neither marked nor written (a transient error, retried by the next change)
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.externalCommit('items/other.md', 'x')
    w.getContentError = Object.assign(new Error('Service Unavailable'), { status: 503 })
    w.text = P + '\nlocal edit'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push.catch(() => {})
    const state = w.sandbox._this.store.items['doc1']
    check('S11 failed without marking or writing', [w.timers.length, w.pushed.length, state.remote_sha === w.sandbox.github_sha(P), w.item.pushable], [0, 1, true, false])
    check('S11 the error logged', w.logs.some(l => l[0] == 'error' && l[1].includes('Service Unavailable')), true)
  }
  // S12: getBranch fails after the rejection: the same, nothing marked or written
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.externalCommit('items/other.md', 'x')
    w.getBranchError = new Error('Bad Gateway')
    w.text = P + '\nlocal edit'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push.catch(() => {})
    const state = w.sandbox._this.store.items['doc1']
    check('S12 failed without marking or writing', [w.timers.length, w.pushed.length, state.remote_sha === w.sandbox.github_sha(P), w.item.pushable], [0, 1, true, false])
    check('S12 the error logged', w.logs.some(l => l[0] == 'error' && l[1].includes('Bad Gateway')), true)
  }
  // S13 (review 1 B2): a save lands while the verification read of an automatic push is in
  // flight; the push must write the text it pushes with that text's hash (no false conflict
  // for the queued push, no false badge), and a later edit still pushes. Two items: doc1
  // adopts the external base (verified there), doc2 is the one read at its next push.
  {
    const w = makeWorld({ items: ['session1', 'session2'] })
    const A = w.items.session1, B = w.items.session2
    A.saved_id = 'doc1'
    B.saved_id = 'doc2'
    B.text = 'B0'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push // both pushed
    w.externalCommit('items/other.md', 'x') // adopt an external base through doc1's retry
    w.text = P + '\nafter external'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    check('S13 external base adopted, doc1 verified there, doc2 not', [w.sandbox._this.store.external_base, !!w.sandbox._this.store.verified['items/doc1.md'], !!w.sandbox._this.store.verified['items/doc2.md']], [true, true, false])
    w.holdingContent = true // the verification read of doc2's next push stalls
    B.text = 'B-edit-1'
    w.change(false, false, 'session2')
    await flush()
    check('S13 read in flight', w.contentWaiters.length, 1)
    B.text = 'B-edit-2' // a second save while the read waits: its push queues
    w.change(false, false, 'session2')
    await flush()
    w.holdingContent = false
    w.contentWaiters.splice(0).forEach(resolve => resolve())
    await flush()
    await w.sandbox._this.store._push
    await flush()
    const state = w.sandbox._this.store.items['doc2']
    check('S13 one push, the pushed text and its recorded hash agree', [w.pushed.length, w.fileAtHead('items/doc2.md'), state.sha === state.remote_sha && state.sha === w.sandbox.github_sha(B.text)], [4, B.text, true])
    check('S13 no false conflict', [B.pushable, w.logs.some(l => l[0] == 'warn' && l[1].includes('changed by unknown'))], [false, false])
    const reads = w.reads
    B.text = 'B-edit-3'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    check('S13 a later edit still pushes, without a read (verified)', [w.fileAtHead('items/doc2.md'), state.sha === state.remote_sha, w.reads], [B.text, true, reads])
  }
  // S15: the read cost. After an adoption, the first push of each item reads once at the live
  // head; a repeat push of a verified item reads nothing; a new adoption forgets the memo
  {
    const w = makeWorld({ items: ['session1', 'session2'] })
    const A = w.items.session1, B = w.items.session2
    A.saved_id = 'doc1'
    B.saved_id = 'doc2'
    B.text = 'B0'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    check('S15 no reads without an external commit', [w.reads, w.heads], [0, 0])
    w.externalCommit('items/other.md', 'x')
    w.text = P + '\nA1'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    check('S15 the adoption fetched the head and read once there, the retry neither', [w.reads, w.heads], [1, 1])
    B.text = 'B1'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    check('S15 the first push of another item reads once at the live head, no branch read', [w.reads, w.heads, w.lastContentRef, w.fileAtHead('items/doc2.md')], [2, 1, 'heads/master', 'B1'])
    B.text = 'B2'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    w.text = P + '\nA2'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push
    check('S15 repeat pushes of verified items read nothing', [w.reads, w.heads, w.fileAtHead('items/doc2.md'), w.fileAtHead('items/doc1.md')], [2, 1, 'B2', w.text])
    w.externalCommit('items/other.md', 'y') // a new adoption forgets the memo
    w.text = P + '\nA3'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    B.text = 'B3'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    check('S15 after a new adoption (one branch read) the other item reads once again', [w.reads, w.heads, w.fileAtHead('items/doc2.md')], [4, 2, 'B3'])
  }
  // S16 (review 4 B3): a deletion's adoption starts a new epoch too. B verified since A's
  // adoption; an external commit changes B; a local deletion of A is rejected, fetches and
  // adopts the head (B-external in it) and lands; B's next save must read and be refused, not
  // skip its verification on the memo and write B over B-external on the adopted base
  {
    const w = await adoptedWorld()
    const B = w.items.session2
    B.text = 'B1'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    check('S16 B verified at the live head', [!!w.sandbox._this.store.verified['items/doc2.md'], w.fileAtHead('items/doc2.md')], [true, 'B1'])
    w.externalCommit('items/doc2.md', 'B-external')
    w.change(false, true, 'session1') // A deleted locally: its file deleted in the repo
    await flush()
    await w.sandbox._this.store._push
    check('S16 the deletion adopted the head and landed, the memo started over', [w.fileAtHead('items/doc1.md'), w.fileAtHead('items/doc2.md'), w.sandbox._this.store.external_base, Object.keys(w.sandbox._this.store.verified).length], [undefined, 'B-external', true, 0])
    B.text = 'B2'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    check('S16 B read at the live head, refused (unmarked at t=0), B-external preserved', [w.lastContentRef, B.pushable, w.sandbox._this.store.items['doc2'].remote_sha, w.fileAtHead('items/doc2.md')], ['heads/master', false, undefined, 'B-external'])
    await w.advance(30_000)
    check('S16 B marked at 30s decision', B.pushable, true)
    check('S16 B warned as changed by external commits', w.logs.some(l => l[0] == 'warn' && l[1].includes('items/doc2.md changed by unknown (external)')), true)
  }
  // S16b: the same in a session without a prior adoption: the deletion's adoption is the
  // session's first, and B's next save must verify there (the landed pusher wrote B over
  // B-external here too: a deletion adopted the head without starting the verification)
  {
    const w = makeWorld({ items: ['session1', 'session2'] })
    const A = w.items.session1, B = w.items.session2
    A.saved_id = 'doc1'
    B.saved_id = 'doc2'
    B.text = 'B0'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    w.externalCommit('items/doc2.md', 'B-external')
    w.change(false, true, 'session1')
    await flush()
    await w.sandbox._this.store._push
    check('S16b the first adoption of the session by a deletion', [w.fileAtHead('items/doc1.md'), w.sandbox._this.store.external_base, w.heads], [undefined, true, 1])
    B.text = 'B1'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    check('S16b B refused (unmarked at t=0, decision armed), B-external preserved', [B.pushable, w.sandbox._this.store.items['doc2'].remote_sha, w.fileAtHead('items/doc2.md'), w.sandbox._this.pending_task('pushable:doc2')], [false, undefined, 'B-external', true])
    await w.advance(30_000)
    check('S16b B marked at 30s decision', B.pushable, true)
  }
  // S17 (review 4 B3): /prune under a push's verification read. B's first push after A's
  // adoption reads at the live head; the server answers at that head but the answer is held;
  // an external commit changes B; /prune scans master (B-external there, items/other.md
  // stale) and is confirmed while the read waits. Its adoption must queue behind the push:
  // B writes on the base its read vouched for and is rejected, then refused at the fetched
  // head; the prune lands on that head. (Adopting the scanned head at once let B's push write
  // its local text on it, over B-external, unmarked.)
  {
    const w = await adoptedWorld()
    const B = w.items.session2
    const base = w.sandbox._this.global_store.commit_sha
    w.holdingContent = true
    B.text = 'B-local'
    w.change(false, false, 'session2')
    await flush()
    check('S17 read in flight, answered at the head before the external commit', [w.contentWaiters.length, w.lastContentRef], [1, 'heads/master'])
    w.externalCommit('items/doc2.md', 'B-external')
    const pruning = w.sandbox._on_command_prune()
    await flush()
    check('S17 the confirmed prune waits for the push before adopting the scanned head', [w.sandbox._this.global_store.commit_sha, w.fileAtHead('items/other.md')], [base, 'x'])
    w.holdingContent = false
    w.contentWaiters.splice(0).forEach(resolve => resolve())
    await pruning
    await flush()
    await w.sandbox._this.store._push
    check('S17 B rejected on its base, refused at the fetched head (unmarked at t=0), B-external preserved, the prune landed', [w.submitted.some(([parent]) => parent === base), B.pushable, w.sandbox._this.store.items['doc2'].remote_sha, w.fileAtHead('items/doc2.md'), w.fileAtHead('items/other.md'), w.fileAtHead('items/doc1.md')], [true, false, undefined, 'B-external', undefined, w.text])
    await w.advance(30_000)
    check('S17 B marked at 30s decision', B.pushable, true)
    check('S17 B warned as changed at the fetched head, last_prune moved', [w.logs.some(l => l[0] == 'warn' && l[1].includes('that changed items/doc2.md')), w.branches['heads/last_prune']], [true, w.repo.head])
  }
  // S18: /prune keeps the verified items verified when master is at the base already (no
  // adoption, no read after it), and starts a new epoch when its scanned head holds external
  // commits (one read at the live head for each item's next push)
  {
    const w = await adoptedWorld()
    const B = w.items.session2
    B.text = 'B1'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push // both verified now
    const reads = w.reads
    await w.sandbox._on_command_prune() // items/other.md is stale, master at the base
    check('S18 pruned at the base: no adoption, the memo kept', [w.fileAtHead('items/other.md'), Object.keys(w.sandbox._this.store.verified).sort(), w.sandbox._this.global_store.commit_sha === w.repo.head], [undefined, ['items/doc1.md', 'items/doc2.md'], true])
    B.text = 'B2'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    check('S18 no read after a prune at the base', [w.reads, w.fileAtHead('items/doc2.md')], [reads, 'B2'])
    w.externalCommit('items/stale.md', 'y')
    await w.sandbox._on_command_prune() // the scanned head holds the external commit: adopted
    check('S18 pruned after an external commit: adopted, the memo started over', [w.fileAtHead('items/stale.md'), Object.keys(w.sandbox._this.store.verified).length, w.sandbox._this.global_store.commit_sha === w.repo.head], [undefined, 0, true])
    B.text = 'B3'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    check('S18 the next push of an item reads once at the live head and lands', [w.reads, w.lastContentRef, w.fileAtHead('items/doc2.md'), B.pushable], [reads + 1, 'heads/master', 'B3', false])
  }
  // --- R1-R4 & O1-O5: delayed per-item mark decision (review 0 blockers + ordinary rules) ---
  // R1a (review 0 #1): initially UNMARKED installed item edited S -> T while outside writer
  // puts T in the account mirror first -> P3 refuses before _side_push_item and must mark
  // immediately (at t=0), with zero extra reads and no delayed task
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.item.attr = { source: 'https://github.com/o/src/blob/master/a.md' }
    w.text = 'S'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // pushed S; pushable is false
    w.externalCommit('items/doc1.md', 'T') // outside writer mirrors T first
    const readsBefore = w.reads
    w.text = 'T'
    w.change(false) // P3 refuses before _side_push_item
    await flush()
    await w.sandbox._this.store._push
    check('R1a installed item initially clear marks at once on P3, no task, no extra read', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1'), w.reads - readsBefore], [true, false, 1])
  }
  // R1b (review 0 #1): custom side-push item initially clear marks at once on P8 without reading
  // mirror or triggering global_store auto-save; later local save while marked arms no task
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    let globalStoreReads = 0
    w.item._global_store = { _pusher: { sidepush: { owner: 'o', repo: 's', path: 'b.md' } } }
    Object.defineProperty(w.item, 'global_store', {
      get() {
        globalStoreReads++
        return w.item._global_store
      },
    })
    w.externalCommit('items/doc1.md', 'B-mirrored')
    w.text = 'B-mirrored'
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.change(false) // P8 while initially pushable === false
    await flush()
    await w.sandbox._this.store._push
    check('R1b custom sidepush item initially clear marks at once, 0 reads, no task, _global_store read-only', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1'), w.reads, globalStoreReads], [true, false, 0, 0])
    w.change(false) // local save while already marked -> still no task, still marked
    await flush()
    await w.advance(30_000)
    check('R1b local save of marked sidepush item never clears or schedules', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1'), w.reads], [true, false, 0])
  }
  // R2a (review 0 #2 forward): startup marks P while mirror holds R (remote_sha = sha(R));
  // bridge appends reply PR and mirrors PR (delivered -> P7 -> stays clear at 30s);
  // owner then restores R -> 30s decision reads PR != R and MUST mark (no stale remote_sha shortcut)
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    const R = '#chat topic\n<<user>> earlier'
    const PR = append(P, reply('bridge answer'))
    w.externalCommit('items/doc1.md', R)
    w.text = P
    w.sandbox._this.store.items['doc1'] = { sha: w.sandbox.github_sha(P), remote_sha: w.sandbox.github_sha(R) }
    w.item.pushable = true // startup mark
    w.externalCommit('items/doc1.md', PR) // bridge mirrors reply PR
    w.item.pushable = false // remote text update clears prior tab mark in index.svelte
    w.text = PR
    w.change(true) // P7 ('mark' because sha(P) != remote_sha(R)): keeps remote_sha = sha(R)
    await flush()
    await w.advance(30_000)
    check('R2a after mirrored reply: stays clear at 30s, remote_sha still old sha(R)', [w.item.pushable, w.sandbox._this.store.items['doc1'].remote_sha === w.sandbox.github_sha(R)], [false, true])
    w.text = R // owner restores R while GitHub holds PR
    w.change(false) // P8 -> arms 30s decision
    await flush()
    await w.advance(30_000)
    check('R2a owner restores R while mirror holds PR: marked at 30s (no remote_sha shortcut)', w.item.pushable, true)
  }
  // R2b (review 0 #2 inverse): startup marks A while mirror holds B (remote_sha = sha(B));
  // owner saves B -> clears mark at 30s both with auto-push on and with auto-push disabled
  for (const disabled of [false, true]) {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.item.store._pusher.auto_push_disabled = disabled
    w.externalCommit('items/doc1.md', 'B')
    w.text = 'A'
    w.sandbox._this.store.items['doc1'] = { sha: w.sandbox.github_sha('A'), remote_sha: w.sandbox.github_sha('B') }
    w.item.pushable = true // startup mark
    w.text = 'B'
    w.change(false) // local save back to mirror text
    await flush()
    check(`R2b startup mark cleared on edit back to mirror (disabled=${disabled}): armed`, [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [true, true])
    await w.advance(30_000)
    check(`R2b startup mark cleared at 30s (disabled=${disabled})`, [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, false])
  }
  // R3a (review 0 #3, saved while pending): auto_push_disabled, bridge reply arms 30s decision;
  // bridge mirrors reply at 10s, owner saves local follow-up at 15s -> 30s decision compares
  // live follow-up text against mirror and marks
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // pushed P
    w.item.store._pusher.auto_push_disabled = true
    const PR = append(P, reply('R3a'))
    w.text = PR
    w.change(true) // P7 -> arms 30s decision
    await flush()
    await w.advance(10_000)
    w.externalCommit('items/doc1.md', PR) // mirror catches up with reply
    await w.advance(5_000)
    w.text = PR + '\nowner follow-up'
    w.change(false) // local follow-up while auto_push_disabled and task pending
    await flush()
    check('R3a unmarked before 30s, task still pending', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, true])
    await w.advance(15_000) // reaches t=30s
    check('R3a 30s decision evaluates live follow-up and marks', w.item.pushable, true)
  }
  // R3b (review 0 #3, saved while GET is in flight): auto_push_disabled, bridge reply mirrored;
  // at 30s GET starts and is held (sees reply); owner saves local follow-up during the GET;
  // releasing GET must compare with live follow-up text AFTER the await and mark
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.item.store._pusher.auto_push_disabled = true
    const PR = append(P, reply('R3b'))
    w.text = PR
    w.change(true) // P7 -> arms 30s decision
    await flush()
    w.externalCommit('items/doc1.md', PR) // mirror holds PR when GET runs
    w.holdingContent = true
    await w.advance(30_000) // decision fires, GET held with snapshot of PR
    check('R3b decision GET in flight', w.contentWaiters.length, 1)
    w.text = PR + '\nfollow-up during GET'
    w.change(false) // local save while GET is held
    await flush()
    w.holdingContent = false
    w.contentWaiters.splice(0).forEach(r => r())
    await flush()
    await w.sandbox._this.store._push
    await flush()
    check('R3b live text after await wins: marked despite GET seeing reply', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [true, true])
  }
  // R3d (review 0 #3 exact Sitting-1 repro): GET held at t=0 when bridge reply arrives with
  // auto_push_disabled; local follow-up saved immediately, then GET released -> Sitting 1
  // discarded the obsolete GET and ended pushable=false; delayed decision marks at 30s
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.item.store._pusher.auto_push_disabled = true
    w.holdingContent = true
    const PR = append(P, reply('R3d'))
    w.text = PR
    w.change(true) // P7
    await flush()
    w.text = PR + '\nfollow-up before GET returns'
    w.change(false) // local save while auto_push_disabled
    await flush()
    w.holdingContent = false
    w.contentWaiters.splice(0).forEach(r => r())
    await flush()
    await w.sandbox._this.store._push
    await w.advance(30_000)
    check('R3d follow-up saved immediately after P7 still gets decided and marked', w.item.pushable, true)
  }
  // R3c: local save of already-marked ordinary item AFTER its previous task ended re-arms decision
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.item.store._pusher.auto_push_disabled = true
    w.externalCommit('items/doc1.md', 'M1')
    w.text = 'T1'
    w.item.pushable = true
    w.text = 'M1'
    w.change(false) // auto_push_disabled, marked -> arms fresh 30s decision
    await flush()
    check('R3c already-marked save with auto_push_disabled arms task', w.sandbox._this.pending_task('pushable:doc1'), true)
    await w.advance(30_000)
    check('R3c cleared at 30s', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, false])
  }
  // R3e (review 1 #2, R3 extended by one clock step): auto_push_disabled chat, bridge reply
  // mirrored before 30s -> first look finds equality and ends; owner saves follow-up at 31s ->
  // inconsistent remembered pair arms fresh decision, marked at 61s while repo holds older reply
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // pushed P
    w.item.store._pusher.auto_push_disabled = true
    const PR = append(P, reply('R3e'))
    w.text = PR
    w.change(true) // t=0s: P7 arms 30s decision, pair is now sha(PR) != remote_sha(P)
    await flush()
    await w.advance(10_000)
    w.externalCommit('items/doc1.md', PR) // bridge mirrors reply before 30s
    await w.advance(20_000) // t=30s: equal, clear, task ends
    const st = w.sandbox._this.store.items['doc1']
    check('R3e t=30s equal and ended, pair still inconsistent', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1'), st.sha !== st.remote_sha], [false, false, true])
    await w.advance(1_000) // t=31s: owner saves follow-up
    w.text = PR + '\nowner follow-up at 31s'
    w.change(false)
    await flush()
    check('R3e t=31s follow-up with auto_push_disabled and inconsistent pair arms', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, true])
    await w.advance(30_000) // t=61s: repo still holds PR -> marked
    check('R3e t=61s marked while repository holds older reply', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [true, true])
  }
  // R3f (review 1 #2 counterpart): auto_push_disabled with a consistent pair -> local save
  // kept back on purpose arms nothing and stays clear
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // pushed P: sha == remote_sha
    w.item.store._pusher.auto_push_disabled = true
    const readsBefore = w.reads
    w.text = P + '\nkept back on purpose'
    w.change(false)
    await flush()
    await w.advance(200_000)
    check('R3f auto_push_disabled with consistent pair: save arms nothing, 0 reads, stays clear', [w.sandbox._this.pending_task('pushable:doc1'), w.item.pushable, w.reads - readsBefore], [false, false, 0])
  }
  // R3g (review 3 blocker, startup-marked suspended chat + local follow-up during held 30s GET):
  // tab starts with P while repo already holds PR -> init_pusher marks chat; auto-push is off;
  // PR arrives (snapshot clears mark, P7 arms check and leaves sha == remote_sha == sha(PR));
  // during held 30s GET owner saves follow-up -> in BOTH hook-first and read-first orders
  // the follow-up is marked while repo holds PR, then clears at the 100s second look once the
  // repo holds the follow-up or stays marked while it does not
  for (const order of ['hook-first', 'read-first']) {
    for (const catchesUp of [false, true]) {
      const w = makeWorld()
      w.item.saved_id = 'doc1'
      w.sandbox._this.global_store.token = 'tok_test'
      const PR = append(P, reply('R3g'))
      const FU = PR + '\nowner follow-up'
      w.externalCommit('items/doc1.md', PR) // repo already holds PR before tab starts
      w.text = P // tab starts with request P
      await w.sandbox.init_pusher() // startup marks chat (sha(P) != remote_sha(PR))
      const startupMarked = w.item.pushable
      w.item.store._pusher.auto_push_disabled = true
      // remote reply PR arrives: snapshot clears mark, then hook runs P7 -> sha == remote_sha == sha(PR)
      w.item.pushable = false
      w.text = PR
      w.change(true)
      await flush()
      const pairEqual =
        w.sandbox._this.store.items['doc1'].sha === w.sandbox._this.store.items['doc1'].remote_sha
      w.holdingContent = true
      await w.advance(30_000) // 30s GET starts and is held (reads PR)
      // local save updates item.text synchronously; hook and GET settle in the given order
      w.text = FU
      if (order === 'hook-first') {
        w.change(false) // save hook runs BEFORE held GET returns
        await flush()
        w.holdingContent = false
        w.contentWaiters.splice(0).forEach(r => r())
        await flush()
        await w.sandbox._this.store._push
        await flush()
      } else {
        w.holdingContent = false
        w.contentWaiters.splice(0).forEach(r => r()) // held GET returns BEFORE save hook runs
        await flush()
        await w.sandbox._this.store._push
        await flush()
        w.change(false) // deferred save hook runs and re-arms through kept entry
        await flush()
        await w.advance(30_000) // fresh 30s decision evaluates FU against PR
      }
      check(
        `R3g (${order}, catchesUp=${catchesUp}) follow-up marked while repo holds reply`,
        [startupMarked, pairEqual, w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')],
        [true, true, true, true]
      )
      if (catchesUp) w.externalCommit('items/doc1.md', FU)
      await w.advance(100_000) // later look: clears if repo holds FU, stays marked if not, ends either way
      check(
        `R3g (${order}, catchesUp=${catchesUp}) later look ${catchesUp ? 'clears' : 'keeps mark'} and ends`,
        [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')],
        [!catchesUp, false]
      )
    }
  }
  // R3h (R3g post-settlement save): after the 30s check settles on equality and drops the armed
  // entry, a local follow-up saved 1s later makes 0 reads in 200s, arms no task, stays unmarked
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.sandbox._this.global_store.token = 'tok_test'
    const PR = append(P, reply('R3h'))
    const FU = PR + '\nowner follow-up'
    w.externalCommit('items/doc1.md', PR)
    w.text = P
    await w.sandbox.init_pusher()
    const startupMarked = w.item.pushable
    w.item.store._pusher.auto_push_disabled = true
    w.item.pushable = false
    w.text = PR
    w.change(true)
    await flush()
    const pairEqual =
      w.sandbox._this.store.items['doc1'].sha === w.sandbox._this.store.items['doc1'].remote_sha
    await w.advance(30_000) // 30s check confirms repo holds PR, settles and drops entry
    const readsAtSettle = w.reads
    const pendingAtSettle = w.sandbox._this.pending_task('pushable:doc1')
    await w.advance(1_000) // 1s after settlement: local follow-up save
    w.text = FU
    w.change(false)
    await flush()
    const pendingAfterSave = w.sandbox._this.pending_task('pushable:doc1')
    await w.advance(200_000)
    check(
      'R3h post-settlement save 1s after equal 30s check: 0 reads in 200s, no task, unmarked',
      [startupMarked, pairEqual, readsAtSettle, pendingAtSettle, pendingAfterSave, w.reads - readsAtSettle, w.sandbox._this.pending_task('pushable:doc1'), w.item.pushable],
      [true, true, 1, false, false, 0, false, false]
    )
  }
  // R4a (review 0 #4, two-item independence): A armed at 0s (marked at 30s, second look at 130s);
  // B armed at 35s must NOT touch A's 130s look; mirror catches up with A at 90s -> A clears at 130s
  // while B decides independently at 65s and ends at 165s
  {
    const w = makeWorld({ items: ['s1', 's2'] })
    const A = w.items.s1, B = w.items.s2
    A.saved_id = 'doc1'
    B.saved_id = 'doc2'
    w.externalCommit('items/doc1.md', 'A-old')
    w.externalCommit('items/doc2.md', 'B-old')
    w.text = 'A-new'
    B.text = 'B-new'
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.sandbox._this.store.items['doc2'] = { sha: 'old', remote_sha: undefined }
    w.change(false, false, 's1') // t=0s: P8 arms pushable:doc1 for t=30s
    await flush()
    check('R4a t=0s A unmarked, armed', [A.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, true])
    await w.advance(30_000) // t=30s: A run 1 marks A and schedules run 2 at t=130s
    check('R4a t=30s A marked, run 2 armed', [A.pushable, w.sandbox._this.pending_task('pushable:doc1')], [true, true])
    await w.advance(5_000) // t=35s: P8 arms pushable:doc2 for t=65s
    w.change(false, false, 's2')
    await flush()
    const readsAt35 = w.reads
    await w.advance(30_000) // t=65s: B run 1 runs (1 read); A must NOT have run early
    check('R4a t=65s B marked on its own timer, A untouched (still 1 read since 35s)', [B.pushable, A.pushable, w.reads - readsAt35, w.sandbox._this.pending_task('pushable:doc1')], [true, true, 1, true])
    await w.advance(25_000) // t=90s: bridge commits A-new
    w.externalCommit('items/doc1.md', 'A-new')
    await w.advance(40_000) // t=130s: A run 2 clears A and finishes
    check('R4a t=130s A cleared on its independent 130s look and task ended', [A.pushable, w.sandbox._this.pending_task('pushable:doc1'), B.pushable, w.sandbox._this.pending_task('pushable:doc2')], [false, false, true, true])
    await w.advance(35_000) // t=165s: B run 2 keeps B marked and ends
    check('R4a t=165s B stays marked and ends', [B.pushable, w.sandbox._this.pending_task('pushable:doc2')], [true, false])
  }
  // R4b (review 0 #4, non-postponement): a second refusal/save for the SAME item while its
  // task is pending must NOT postpone the armed 30s decision
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'old')
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'T1'
    w.change(false) // t=0s: arms pushable:doc1 for t=30s
    await flush()
    await w.advance(20_000) // t=20s: another save/refusal
    w.text = 'T2'
    w.change(false)
    await flush()
    await w.advance(10_000) // t=30s (NOT 50s): original decision must fire now
    check('R4b re-arming while pending does not postpone 30s decision', w.item.pushable, true)
  }
  // R5a (review 1 #1, two-tab assume path): marked at 30s; another tab's text arrives at 129s
  // and takes the assume path -> old task cancelled: no read and no mark at 130s, clear at 230s
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'A0')
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'A1'
    w.change(false) // t=0s: P8 arms 30s
    await flush()
    await w.advance(30_000) // t=30s: marked, second look scheduled for 130s
    check('R5a t=30s marked, second look armed', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [true, true])
    await w.advance(99_000) // t=129s: another tab's text arrives
    w.item.pushable = false // remote text update clears prior mark in snapshot.ts
    w.text = 'A2-other-tab'
    w.change(true) // takes assume path -> must cancel pushable:doc1
    await flush()
    const readsAt129 = w.reads
    await w.advance(1_000) // t=130s: old task must not read or mark
    check('R5a t=130s no read and no mark after remote assume', [w.reads - readsAt129, w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [0, false, false])
    await w.advance(1_000) // t=131s: originating tab commits A2
    w.externalCommit('items/doc1.md', 'A2-other-tab')
    await w.advance(99_000) // t=230s: still clear
    check('R5a t=230s stays clear', [w.reads - readsAt129, w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [0, false, false])
  }
  // R5b (review 1 #1, in-flight read): marked at 30s; at 130s last-look GET is already in flight
  // when another tab's text arrives on the assume path -> cancelled via _on_cancel, no mark when
  // the in-flight GET completes, clear at 230s
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'A0')
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'A1'
    w.change(false) // t=0s: P8 arms 30s
    await flush()
    await w.advance(30_000) // t=30s: marked, second look scheduled for 130s
    w.holdingContent = true
    await w.advance(100_000) // t=130s: second-look GET starts and is held (sees A0)
    check('R5b t=130s marked and last-look GET in flight', [w.item.pushable, w.contentWaiters.length], [true, 1])
    w.item.pushable = false // remote text update clears prior mark in snapshot.ts
    w.text = 'A2-other-tab'
    w.change(true) // takes assume path while GET is in flight -> cancels task + sets cancelled
    await flush()
    w.holdingContent = false
    w.contentWaiters.splice(0).forEach(r => r())
    await flush()
    await w.sandbox._this.store._push
    await flush()
    check('R5b in-flight GET ends without mark after remote assume', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, false])
    await w.advance(1_000) // t=131s: originating tab commits A2
    w.externalCommit('items/doc1.md', 'A2-other-tab')
    await w.advance(99_000) // t=230s: still clear
    check('R5b t=230s stays clear', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, false])
  }
  // R5c (review 2 blocker, 30s check settles between snapshot and deferred hook):
  // index.svelte applies remote snapshot + clears pushable synchronously, then dispatches
  // _on_item_change via setTimeout; if the 30s GET settles before that hook runs, it must
  // see live text != armed sha, apply nothing and end -> clear after hook, at 130s and 230s
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'A0')
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'A1'
    w.change(false) // t=0s: P8 arms 30s
    await flush()
    w.holdingContent = true
    await w.advance(30_000) // t=30s: first-look GET starts and is held (sees A0)
    check('R5c t=30s first-look GET in flight', w.contentWaiters.length, 1)
    // 1. snapshot applies remote text and clears mark (hook still queued)
    w.item.pushable = false
    w.text = 'A2-other-tab'
    // 2. 30s GET settles BEFORE the deferred hook runs
    w.holdingContent = false
    w.contentWaiters.splice(0).forEach(r => r())
    await flush()
    await w.sandbox._this.store._push
    await flush()
    // 3. deferred hook is delivered and takes assume
    w.change(true)
    await flush()
    check('R5c snapshot -> 30s GET -> hook: no mark and no pending task', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, false])
    const readsAfterHook = w.reads
    await w.advance(1_000) // t=31s: originating tab commits A2
    w.externalCommit('items/doc1.md', 'A2-other-tab')
    await w.advance(99_000) // t=130s
    check('R5c t=130s stays clear with no extra reads', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1'), w.reads - readsAfterHook], [false, false, 0])
    await w.advance(100_000) // t=230s
    check('R5c t=230s stays clear with no extra reads', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1'), w.reads - readsAfterHook], [false, false, 0])
  }
  // R5d (review 2 blocker, 130s last-look GET settles between snapshot and deferred hook):
  // same three-event order when the read that finishes is the final 130s look
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'A0')
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'A1'
    w.change(false) // t=0s: P8 arms 30s
    await flush()
    await w.advance(30_000) // t=30s: marked, second look armed for 130s
    w.holdingContent = true
    await w.advance(100_000) // t=130s: last-look GET starts and is held (sees A0)
    check('R5d t=130s marked and last-look GET in flight', [w.item.pushable, w.contentWaiters.length], [true, 1])
    // 1. snapshot applies remote text and clears mark (hook still queued)
    w.item.pushable = false
    w.text = 'A2-other-tab'
    // 2. 130s GET settles BEFORE the deferred hook runs
    w.holdingContent = false
    w.contentWaiters.splice(0).forEach(r => r())
    await flush()
    await w.sandbox._this.store._push
    await flush()
    // 3. deferred hook is delivered and takes assume
    w.change(true)
    await flush()
    check('R5d snapshot -> 130s GET -> hook: no mark and no pending task', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, false])
    const readsAfterHook = w.reads
    await w.advance(1_000) // t=131s: originating tab commits A2
    w.externalCommit('items/doc1.md', 'A2-other-tab')
    await w.advance(99_000) // t=230s
    check('R5d t=230s stays clear with no extra reads', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1'), w.reads - readsAfterHook], [false, false, 0])
  }
  // O1: ordinary items across all 5 refusal places (P1, P2, P3, P7, P8) NEVER show a mark when
  // the mirror already holds item.text or catches up before the 30s decision
  {
    // O1a (P3): repo already holds item.text at refusal
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    const next = P + '\nmirrored by bridge'
    w.externalCommit('items/doc1.md', next)
    w.text = next
    w.change(false) // P3
    await flush()
    await w.sandbox._this.store._push
    const at0 = w.item.pushable
    await w.advance(30_000)
    check('O1a P3 already mirrored: never marked, auto-push still stopped, task ended', [at0, w.item.pushable, w.sandbox._this.store.items['doc1'].remote_sha, w.sandbox._this.pending_task('pushable:doc1')], [false, false, undefined, false])
  }
  {
    // O1b (P1): adopted external base, pre-write check refuses, mirror catches up at 20s
    const w = await adoptedWorld()
    const B = w.items.session2
    w.externalCommit('items/doc2.md', 'B-ext')
    B.text = 'B-next'
    w.change(false, false, 'session2') // P1
    await flush()
    await w.sandbox._this.store._push
    const at0 = B.pushable
    await w.advance(20_000)
    const at20 = B.pushable
    w.externalCommit('items/doc2.md', 'B-next')
    await w.advance(10_000)
    check('O1b P1 catches up at 20s: never marked at 0s, 20s, or 30s', [at0, at20, B.pushable, w.sandbox._this.pending_task('pushable:doc2')], [false, false, false, false])
  }
  {
    // O1c (P2): second non-ff rejection ((again)), mirror already holds text
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/other.md', 'x')
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.holding = true
    w.timers.splice(0).forEach(t => t())
    await flush()
    w.externalCommit('items/doc1.md', P)
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await flush()
    await w.sandbox._this.store._push
    const at0 = w.item.pushable
    await w.advance(30_000)
    check('O1c P2 (again) already mirrored: never marked, no third attempt', [at0, w.item.pushable, w.timers.length, w.sandbox._this.pending_task('pushable:doc1')], [false, false, 0, false])
  }
  {
    // O1d (P7): bridge reply with auto_push_disabled, mirror catches up at 20s
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.item.store._pusher.auto_push_disabled = true
    const rText = append(P, reply('caught up at 20s'))
    w.text = rText
    w.change(true) // P7
    await flush()
    const at0 = w.item.pushable
    await w.advance(20_000)
    w.externalCommit('items/doc1.md', rText)
    await w.advance(10_000)
    check('O1d P7 catches up at 20s: never marked', [at0, w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, false, false])
  }
  {
    // O1e (P8): inconsistent state, mirror catches up at 20s
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'synced-at-20s'
    w.change(false) // P8
    await flush()
    const at0 = w.item.pushable
    await w.advance(20_000)
    w.externalCommit('items/doc1.md', 'synced-at-20s')
    await w.advance(10_000)
    check('O1e P8 catches up at 20s: never marked', [at0, w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, false, false])
  }
  // O2: persistent diff + absent file (404): unmarked at 0s, marked at 30s, stays marked and
  // stops after the 130s second look (no polling afterwards); late catch-up at 80s clears at 130s
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'absent-in-repo' // items/doc1.md is 404 in repo
    w.change(false)
    await flush()
    await w.advance(29_000)
    const at29 = w.item.pushable
    await w.advance(1_000) // t=30s
    const at30 = w.item.pushable
    await w.advance(100_000) // t=130s
    const readsAt130 = w.reads
    await w.advance(200_000) // t=330s: must not poll again
    check('O2a absent file (404) marks at 30s, stays marked after 130s and stops polling', [at29, at30, w.item.pushable, w.sandbox._this.pending_task('pushable:doc1'), readsAt130, w.reads], [false, true, true, false, 2, 2])
  }
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'old')
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'late-flush'
    w.change(false)
    await flush()
    await w.advance(30_000)
    const at30 = w.item.pushable
    await w.advance(50_000) // t=80s: bridge flushes
    w.externalCommit('items/doc1.md', 'late-flush')
    await w.advance(50_000) // t=130s
    check('O2b late catch-up at 80s: marked at 30s, cleared at 130s and task ended', [at30, w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [true, false, false])
  }
  // O3: failed read at 30s decision marks pushable and retries once at 130s then ends
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'T1')
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'T1'
    w.getContentError = Object.assign(new Error('Service Unavailable'), { status: 503 })
    w.change(false)
    await flush()
    await w.advance(30_000)
    check('O3 failed read at 30s marks and arms 100s retry', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [true, true])
    w.getContentError = null // network recovers before 130s
    await w.advance(100_000)
    check('O3 recovery at 130s clears mark and ends', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [false, false])
  }
  // O4: the decision makes a single fresh getContent at heads/master with cache: 'no-cache' (0 getBranch
  // calls); the pre-write check of an unverified item reads the same name fresh too (2026-12-07)
  {
    const w = await adoptedWorld()
    const B = w.items.session2
    w.externalCommit('items/doc2.md', 'B-ext')
    B.text = 'B-local'
    const headsBefore = w.heads
    const fetchesBefore = w.contentFetches.length
    w.change(false, false, 'session2') // P1: the pre-write getContent (fresh), then arms 30s
    await flush()
    await w.sandbox._this.store._push
    await w.advance(30_000) // decision: 1 getContent at heads/master with fresh_octokit_fetch, 0 getBranch
    const [preWriteFetch, decisionFetch] = w.contentFetches.slice(fetchesBefore)
    if (typeof decisionFetch == 'function')
      await decisionFetch('https://api.github.com/repos/o/r/contents/items/doc2.md?ref=heads/master', { method: 'GET' })
    check('O4 0 getBranch in decision; the pre-write check and the decision read heads/master fresh (cache: no-cache)', [w.heads - headsBefore, w.lastContentRef, typeof preWriteFetch, typeof decisionFetch, w.fetchCalls[w.fetchCalls.length - 1]?.init?.cache ?? null], [0, 'heads/master', 'function', 'function', 'no-cache'])
  }
  // O5: deletion and real push/pull settlements retire pending decision cleanly
  {
    // O5a: deleted item before 30s -> ends with 0 reads
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.change(false) // arms 30s
    await flush()
    w.deleted.add('session1')
    await w.advance(30_000)
    check('O5a deleted before 30s: task ends with 0 reads', [w.reads, w.sandbox._this.pending_task('pushable:doc1')], [0, false])
  }
  // O5a2: retained armed entry (read met another text, no hook followed) with distinct session
  // and saved ids is removed when the deletion hook fires after the item is gone
  for (const [kind, delId] of [['session id', 'session1'], ['saved id', 'doc1']]) {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'A0')
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'A1'
    w.change(false) // arms 30s with _armed_marks.doc1 = { sha: sha('A1'), id: 'session1' }
    await flush()
    w.text = 'A2' // text changes with no hook; 30s read ends task while leaving entry open
    await w.advance(30_000)
    const openBefore = [
      w.item.id !== w.item.saved_id,
      w.reads,
      w.sandbox._this.pending_task('pushable:doc1'),
      'doc1' in (w.sandbox._this.store._armed_marks ?? {}),
    ]
    w.deleted.add('session1') // item is gone before deferred deletion hook fires
    w.sandbox._on_item_change(delId, w.item.name, w.item.name, true, false, false)
    await flush()
    check(
      `O5a2 deletion by ${kind} after item is gone removes retained armed entry`,
      [openBefore, !w.sandbox._item('session1') && !w.sandbox._item('doc1'), 'doc1' in (w.sandbox._this.store._armed_marks ?? {})],
      [[true, 1, false, true], true, false]
    )
  }
  {
    // O5b: manual push before 30s cancels pending decision
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'old')
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.text = 'new-local'
    w.change(false) // P8 arms 30s
    await flush()
    check('O5b armed before manual push', w.sandbox._this.pending_task('pushable:doc1'), true)
    // adopt head and manual push settles item
    w.sandbox.adopt_head(await w.sandbox.branch_head(w.github, 'o', 'r', 'o/r'))
    await w.sandbox.push_item(w.item, true)
    const readsAfterPush = w.reads
    await w.advance(30_000)
    check('O5b manual push retired pending task (0 reads at 30s)', [w.sandbox._this.pending_task('pushable:doc1'), w.reads - readsAfterPush, w.item.pushable], [false, 0, false])
  }
  {
    // O5b2 (review 1 settlement): manual push of older text P held after capturing outgoing text;
    // bridge reply PR arrives and arms decision; older push P lands -> must NOT cancel PR's task,
    // which then evaluates PR against pushed P at 30s and marks
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    const R = '#chat topic\n<<user>> earlier'
    w.externalCommit('items/doc1.md', R)
    w.sandbox.adopt_head(await w.sandbox.branch_head(w.github, 'o', 'r', 'o/r'))
    w.text = P
    w.sandbox._this.store.items['doc1'] = { sha: w.sandbox.github_sha(P), remote_sha: w.sandbox.github_sha(R) }
    w.item.pushable = true // startup mark
    w.holding = true
    w.item.pushable = false // as _on_command_push does before manual push
    const pushDone = w.sandbox.push_item(w.item, true)
    await flush()
    const PR = append(P, reply('O5b2'))
    w.text = PR
    w.change(true) // P7 ('mark' on inconsistent state at predecessor P) arms pushable:doc1
    await flush()
    check('O5b2 reply armed decision while older push in flight', [w.treeWaiters.length, w.sandbox._this.pending_task('pushable:doc1')], [1, true])
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await pushDone
    await flush()
    check('O5b2 landed push of older text P kept decision for newer text PR', [w.fileAtHead('items/doc1.md'), w.sandbox._this.pending_task('pushable:doc1'), w.item.pushable], [P, true, false])
    await w.advance(30_000)
    check('O5b2 30s decision evaluates newer text PR against P and marks', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [true, true])
  }
  {
    // O5b3 (review 3 O5b2 variant): older manual push lands (making state.sha == state.remote_sha
    // while reply PR's decision stays pending), then the chat with auto-push off is saved again ->
    // local save refreshes through the armed entry and gets marked at 30s while repo holds P
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    const R = '#chat topic\n<<user>> earlier'
    w.externalCommit('items/doc1.md', R)
    w.sandbox.adopt_head(await w.sandbox.branch_head(w.github, 'o', 'r', 'o/r'))
    w.text = P
    w.sandbox._this.store.items['doc1'] = { sha: w.sandbox.github_sha(P), remote_sha: w.sandbox.github_sha(R) }
    w.item.pushable = true
    w.item.store._pusher.auto_push_disabled = true
    w.holding = true
    w.item.pushable = false // as _on_command_push does before manual push
    const pushDone = w.sandbox.push_item(w.item, true)
    await flush()
    const PR = append(P, reply('O5b3'))
    w.text = PR
    w.change(true) // P7 arms pushable:doc1 for PR
    await flush()
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await pushDone // lands P: state.sha == state.remote_sha == sha(P), task for PR stays pending
    await flush()
    const st = w.sandbox._this.store.items['doc1']
    w.text = PR + '\nfollow-up after push'
    w.change(false) // local save while auto-push off and remembered pair equal
    await flush()
    await w.advance(30_000)
    check('O5b3 suspended chat saved after older manual push lands: pair equal, marked at 30s', [st.sha === st.remote_sha, w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [true, true, true])
  }
  {
    // O5c: pull_item before 30s cancels pending decision (including task armed by item.write)
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'from-repo')
    w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
    w.item.pushable = true
    w.text = 'local-diff'
    w.change(false) // arms 30s
    await flush()
    await w.sandbox.pull_item(w.item)
    w.item.pushable = false // as _on_command_pull does after pull_item
    const readsAfterPull = w.reads
    await w.advance(30_000)
    check('O5c pull_item retired pending task (0 reads at 30s)', [w.sandbox._this.pending_task('pushable:doc1'), w.reads - readsAfterPull, w.text, w.item.pushable], [false, 0, 'from-repo', false])
  }
  {
    // O5d (review 1 settlement + update_decline follow-up): declined pull write keeps the
    // armed 30s decision and preserves the mismatch, skips success bookkeeping and last_pull,
    // passes empty whole-item type '' to item.write, repeats getContent and write on retry,
    // keeps subsequent edits from pushing over remote (with or without retry), and lets an
    // accepted retry or small pull succeed as before
    const catchRejection = async fn => {
      try {
        await fn()
        return null
      } catch (e) {
        return e
      }
    }
    const makePullWorld = (localText, remoteText, name = '#doc') => {
      const w = makeWorld()
      w.item.saved_id = 'doc1'
      w.item.name = name
      const head = w.externalCommit('items/doc1.md', remoteText)
      w.sandbox._this.global_store.commit_sha = head
      w.sandbox._this.global_store.tree_sha = w.repo.commits[head].tree
      w.sandbox._this.store.external_base = false
      const shaLocal = w.sandbox.github_sha(localText)
      const shaRemote = w.sandbox.github_sha(remoteText)
      w.text = localText
      w.sandbox._this.store.items['doc1'] = { id: 'session1', sha: shaLocal, remote_sha: shaRemote, name }
      w.item.pushable = true
      return { w, head, shaLocal, shaRemote }
    }
    const checkEditMakesNoPush = async (label, w, nextText, expectedRemote) => {
      w.text = nextText
      w.change(false)
      await flush()
      await w.sandbox._this.store._push
      await flush()
      check(
        label,
        [w.commits.length, w.pushed.length, w.fileAtHead('items/doc1.md') === expectedRemote],
        [0, 0, true]
      )
    }

    // armed 30s mark decision survives declined pull_item and still marks at 30s
    {
      const w = makeWorld()
      w.item.saved_id = 'doc1'
      w.externalCommit('items/doc1.md', 'from-repo')
      w.sandbox._this.store.items['doc1'] = { sha: 'old', remote_sha: undefined }
      w.text = 'local-diff'
      w.change(false) // P8 arms 30s
      await flush()
      w.declineWrite = true
      const pullErr = await catchRejection(() => w.sandbox.pull_item(w.item))
      const st = w.sandbox._this.store.items['doc1']
      check('O5d declined pull write keeps pending task and local text', [w.sandbox._this.pending_task('pushable:doc1'), w.text, w.item.pushable], [true, 'local-diff', false])
      check(
        'O5d declined pull_item preserves mismatch, skips success log, passes empty write type, and rejects with refusal',
        [
          st.sha,
          st.remote_sha,
          st.sha !== st.remote_sha,
          w.writeTypes,
          w.logs.some(([k, m]) => k === 'log' && m.includes('pulled ')),
          pullErr?.message ?? null,
        ],
        ['old', undefined, true, [''], false, 'the large write to chat was declined. The item was not replaced.']
      )
      await w.advance(30_000)
      check('O5d 30s decision still marks after declined pull', [w.item.pushable, w.sandbox._this.pending_task('pushable:doc1')], [true, true])
    }

    const LARGE = 524_288
    const A = '#doc\nlocal version A'
    const B = '#doc\n' + 'b'.repeat(LARGE - 5)
    const smallB = '#doc\nremote version B'
    check('O5d fixture remote B has 524,288 UTF-16 code units', B.length, LARGE)

    // baseline without declined pull: editing A makes zero pushes and leaves remote intact
    {
      const { w } = makePullWorld(A, smallB)
      await checkEditMakesNoPush(
        'O5d baseline without declined pull: editing A makes zero pushes and keeps remote',
        w,
        A + '\nedit-without-pull',
        smallB
      )
    }

    // declined /pull -> immediate edit (without retry) makes zero pushes over remote
    {
      const { w } = makePullWorld(A, smallB)
      w.declineWrite = true
      await catchRejection(() => w.sandbox._on_command_pull('#doc'))
      await flush()
      await checkEditMakesNoPush(
        'O5d next edit without retry after declined /pull makes zero pushes and keeps remote',
        w,
        A + '\nedit-without-retry',
        smallB
      )
    }

    // one boundary-sized (524,288-unit) fixture: marked refusal -> same-tab retry (calls
    // getContent and write again) -> next edit -> accepted retry
    {
      const { w, head, shaLocal: shaA, shaRemote: shaB } = makePullWorld(A, B)
      const expectedMsg = 'the large write to #doc was declined. The item was not replaced.'
      w.declineWrite = true
      const cmdErr = await catchRejection(() => w.sandbox._on_command_pull('#doc'))
      await flush()
      const st = w.sandbox._this.store.items['doc1']
      check('O5d /pull declined large write leaves local text A unchanged', w.text === A, true)
      check("O5d /pull passes whole-item empty type '' to item.write", w.writeTypes, [''])
      check(
        'O5d /pull declined large write preserves hash mismatch (no equal hashes booked)',
        [st.sha === shaA, st.remote_sha === shaB, st.sha !== st.remote_sha, st.sha === shaB],
        [true, true, true, false]
      )
      check('O5d /pull declined large write keeps pushable mark', w.item.pushable, true)
      check('O5d /pull declined large write does not note last_pull', 'heads/last_pull' in w.branches, false)
      check(
        'O5d /pull declined large write skips success log, closes modal, adds no alert, and reports refusal',
        [
          w.logs.some(([k, m]) => k === 'log' && m.includes('pulled ')),
          w.logs.some(([k, m]) => k === 'error' && m.includes('pull failed for #doc') && m.includes(expectedMsg)),
          w.logs.some(([k]) => k === 'alert'),
          cmdErr?.message ?? null,
          w.modals.length,
          w.modalCloses,
        ],
        [false, true, false, expectedMsg, 1, 1]
      )

      // same-tab retry while still declined: counts another getContent read and another write call
      const readsBeforeRetry = w.reads
      const writesBeforeRetry = w.writes
      const retryErr = await catchRejection(() => w.sandbox._on_command_pull('#doc'))
      await flush()
      check(
        'O5d same-tab retry after declined /pull calls getContent and item.write again',
        [
          w.reads - readsBeforeRetry,
          w.writes - writesBeforeRetry,
          w.writeTypes.at(-1) === '',
          retryErr?.message ?? null,
          w.text === A,
          st.sha === shaA && st.remote_sha === shaB,
          w.item.pushable,
          'heads/last_pull' in w.branches,
        ],
        [1, 1, true, expectedMsg, true, true, true, false]
      )

      // next edit of A after declined /pull and retry: makes zero pushes over remote B
      await checkEditMakesNoPush(
        'O5d next edit after declined /pull and retry makes zero pushes and keeps remote B',
        w,
        A + '\nedit-after-retry',
        B
      )

      // same-tab retry when write accepts: calls getContent and write again, replaces text with B,
      // reconciles hashes, clears mark, notes last_pull, logs success, retires pending mark check
      const readsBeforeAccept = w.reads
      const writesBeforeAccept = w.writes
      w.logs.length = 0
      w.declineWrite = false
      await w.sandbox._on_command_pull('#doc')
      await flush()
      const readsAfterAccept = w.reads
      await w.advance(30_000)
      check(
        'O5d accepted retry after declined /pull succeeds like a first pull',
        [
          readsAfterAccept - readsBeforeAccept,
          w.writes - writesBeforeAccept,
          w.writeTypes.at(-1) === '',
          w.text === B,
          st.sha === shaB && st.remote_sha === shaB,
          w.item.pushable,
          w.branches['heads/last_pull'] ?? null,
          w.logs.some(([k, m]) => k === 'log' && m.includes('pulled #doc')),
          w.logs.some(([k]) => k === 'warn' || k === 'error'),
          w.sandbox._this.pending_task('pushable:doc1'),
          w.reads - readsAfterAccept,
        ],
        [1, 1, true, true, true, false, head, true, false, false, 0]
      )
    }

    // read-only refusal preserves mismatch and does not misreport a large write
    {
      const { w, shaLocal: shaA, shaRemote: shaSmallB } = makePullWorld(A, smallB)
      w.item.read_only = true
      const roErr = await catchRejection(() => w.sandbox.pull_item(w.item))
      const st = w.sandbox._this.store.items['doc1']
      check(
        'O5d read-only refusal keeps mismatch and reports read-only',
        [
          w.text === A,
          st.sha === shaA && st.remote_sha === shaSmallB,
          w.writeTypes,
          w.logs.some(([k, m]) => k === 'log' && m.includes('pulled ')),
          roErr?.message ?? null,
        ],
        [true, true, [''], false, 'write to #doc was refused (read-only). The item was not replaced.']
      )
    }

    // accepted /pull of a smaller item stays unchanged (no warnings, hashes equal, mark cleared, last_pull noted)
    {
      const smallRemote = '#small\nremote small'
      const { w, head, shaRemote: shaSmall } = makePullWorld('#small\nlocal small', smallRemote, '#small')
      await w.sandbox._on_command_pull('#small')
      await flush()
      const st = w.sandbox._this.store.items['doc1']
      check(
        'O5d accepted /pull of smaller item writes text with empty type, reconciles hashes, clears mark, notes last_pull, no warnings',
        [
          w.text,
          w.writeTypes,
          st.sha === shaSmall && st.remote_sha === shaSmall,
          w.item.pushable,
          w.branches['heads/last_pull'] ?? null,
          w.logs.some(([k, m]) => k === 'log' && m.includes('pulled #small')),
          w.logs.some(([k]) => k === 'warn' || k === 'error'),
        ],
        [smallRemote, [''], true, false, head, true, false]
      )
    }
  }

  // H1..H14: reload holds (window._hold_reload) for every owed push and deletion
  {
    // H1: a push that succeeds (held immediately before flush, through in-flight push, then released)
    const w = makeWorld({ holdTree: true })
    w.item.saved_id = 'doc1'
    check('H1 nothing held before change', w.activeHolds(), [])
    w.change(false)
    check('H1 held right after change before flush', [w.treeWaiters.length, w.holds.length, w.activeHolds()], [0, 1, [{ id: 'session1', name: 'chat' }]])
    await flush()
    check('H1 held while push is in flight', [w.treeWaiters.length, w.holds.length, w.activeHolds()], [1, 1, [{ id: 'session1', name: 'chat' }]])
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await w.sandbox._this.store._push
    check('H1 released after push settles', [w.pushed, w.activeHolds(), w.holds.map(h => h.releases)], [[P], [], [1]])
    // skipped push (mirror already has the text): held while queued, then released
    w.holds.length = 0
    await w.sandbox.push_item(w.item)
    check('H1 skipped push takes and releases hold', [w.holds.length, w.activeHolds(), w.holds[0]?.releases], [1, [], 1])
    // side push keeps the hold until _side_push_item settles
    let releaseSide
    w.sandbox._side_push_item = () => new Promise(r => (releaseSide = r))
    w.holds.length = 0
    const manualDone = w.sandbox.push_item(w.item, true)
    await flush()
    check('H1 held during _side_push_item', [typeof releaseSide, w.holds.length, w.activeHolds()], ['function', 1, [{ id: 'session1', name: 'chat' }]])
    releaseSide()
    await manualDone
    check('H1 released after _side_push_item settles', [w.holds.length, w.holds[0]?.releases, w.activeHolds()], [1, 1, []])
  }
  {
    // H2: a change while the item is still saving (one hold held through 1s steps until settled)
    const w = makeWorld({ holdTree: true })
    w.item.saved_id = 'doc1'
    w.item.saving = true
    w.change(false)
    check('H2 held immediately on first saving step', [w.timers.length, w.holds.length, w.activeHolds()], [1, 1, [{ id: 'session1', name: 'chat' }]])
    w.timers.splice(0).forEach(t => t()) // still saving: second 1s wait
    check('H2 still one hold across 1s waits', [w.timers.length, w.holds.length, w.holds[0]?.releases, w.activeHolds()], [1, 1, 0, [{ id: 'session1', name: 'chat' }]])
    w.item.saving = false
    w.timers.splice(0).forEach(t => t()) // enters push_item, stalls on createTree
    await flush()
    check('H2 still same hold through queued/in-flight push', [w.treeWaiters.length, w.holds.length, w.holds[0]?.releases, w.activeHolds()], [1, 1, 0, [{ id: 'session1', name: 'chat' }]])
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await w.sandbox._this.store._push
    check('H2 released once push settles', [w.pushed, w.holds.length, w.holds[0]?.releases, w.activeHolds()], [[P], 1, 1, []])
    // item deleted during 1s wait: hold released when timer sees item gone
    const w2 = makeWorld()
    w2.item.saved_id = 'doc1'
    w2.item.saving = true
    w2.change(false)
    check('H2b held while saving before delete', w2.activeHolds(), [{ id: 'session1', name: 'chat' }])
    w2.deleted.add('session1')
    w2.timers.splice(0).forEach(t => t())
    check('H2b released when deleted during 1s wait', w2.activeHolds(), [])
    // item already mismatched before change while saving: no hold taken at all
    const w3 = makeWorld()
    w3.item.saved_id = 'doc1'
    w3.sandbox._this.store.items['doc1'] = { id: 'session1', sha: 'old', remote_sha: undefined }
    w3.item.saving = true
    w3.change(false)
    check('H2c already mismatched before change: no hold while saving', [w3.timers.length, w3.holds.length, w3.activeHolds()], [1, 0, []])
    w3.item.saving = false
    w3.timers.splice(0).forEach(t => t())
    check('H2c still no hold when auto_push_item marks and gives up', [w3.holds.length, w3.activeHolds()], [0, []])
    // item deleted while queued behind another push: both push and deletion holds release
    const w4 = makeWorld({ holdTree: true, items: ['session1', 'session2'] })
    w4.items.session1.saved_id = 'doc1'
    w4.items.session2.saved_id = 'doc2'
    w4.items.session2.name = '#second'
    w4.items.session2.text = 'second-0'
    w4.holding = false
    w4.change(false, false, 'session2')
    await flush()
    await w4.sandbox._this.store._push
    w4.holds.length = 0
    w4.holding = true
    w4.change(false, false, 'session1') // stalls in createTree
    await flush()
    w4.items.session2.text = 'second-1'
    w4.change(false, false, 'session2') // queued behind session1
    w4.deleted.add('session2')
    w4.change(false, true, 'session2') // deletes store.items.doc2 and queues delete_paths
    await flush()
    w4.holding = false
    w4.treeWaiters.splice(0).forEach(r => r())
    await w4.sandbox._this.store._push.catch(() => {})
    await flush()
    check('H2d queued push of deleted item and its deletion both release holds', [w4.fileAtHead('items/doc2.md'), w4.activeHolds()], [undefined, []])
  }
  {
    // H3: a push that fails (auto and manual): held while running, released on error
    const w = makeWorld({ holdTree: true })
    w.item.saved_id = 'doc1'
    w.github.git.createCommit = async () => {
      throw new Error('server error 500')
    }
    w.change(false)
    await flush()
    check('H3 held before failure', w.activeHolds(), [{ id: 'session1', name: 'chat' }])
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await w.sandbox._this.store._push.catch(() => {})
    check('H3 released after auto push failure', w.activeHolds(), [])
    // manual push that fails
    w.holds.length = 0
    let failed = false
    await w.sandbox.push_item(w.item, true).catch(() => (failed = true))
    check('H3 manual push failure takes and releases hold', [failed, w.holds.length, w.activeHolds()], [true, 1, []])
    // push_item that hits an external edit to the SAME item marks and releases its hold
    const w2 = makeWorld()
    w2.item.saved_id = 'doc1'
    w2.change(false)
    await flush()
    await w2.sandbox._this.store._push
    w2.holds.length = 0
    w2.externalCommit('items/doc1.md', 'outside-conflict')
    w2.text = P + '\nlocal-conflict'
    w2.change(false)
    await w2.sandbox._this.store._push
    check('H3b push stopped and marked on external item conflict releases hold', [w2.holds.length, w2.activeHolds(), w2.timers.length], [1, [], 0])
  }
  {
    // H4: a push retried after an outside commit (auto and manual): the SAME hold stands across
    // the refused attempt and its retry (one take, no release until the retry settles)
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.holds.length = 0
    w.externalCommit('items/other.md', 'outside')
    w.text = P + '\nretry-auto'
    w.change(false)
    await w.sandbox._this.store._push // moment first attempt returns
    check(
      'H4 auto retry: same hold stands at return of first attempt (one take, zero releases)',
      [w.timers.length, w.holds.length, w.holds[0]?.releases, w.activeHolds()],
      [1, 1, 0, [{ id: 'session1', name: 'chat' }]]
    )
    w.holding = true
    w.timers.splice(0).forEach(t => t())
    await flush()
    check(
      'H4 auto retry: same hold stands while retry push runs',
      [w.treeWaiters.length, w.holds.length, w.holds[0]?.releases, w.activeHolds()],
      [1, 1, 0, [{ id: 'session1', name: 'chat' }]]
    )
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await w.sandbox._this.store._push
    check(
      'H4 auto retry: same hold released once retry settles',
      [w.fileAtHead('items/doc1.md'), w.holds.length, w.holds[0]?.releases, w.activeHolds()],
      [w.text, 1, 1, []]
    )

    // H4b: manual push retry after an outside commit also keeps the same hold continuously
    w.holds.length = 0
    w.externalCommit('items/other.md', 'outside-2')
    w.text = P + '\nretry-manual'
    await w.sandbox.push_item(w.item, true) // moment first manual attempt returns
    check(
      'H4b manual retry: same hold stands at return of first attempt (one take, zero releases)',
      [w.timers.length, w.holds.length, w.holds[0]?.releases, w.activeHolds()],
      [1, 1, 0, [{ id: 'session1', name: 'chat' }]]
    )
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    check(
      'H4b manual retry: same hold released once retry settles',
      [w.fileAtHead('items/doc1.md'), w.holds.length, w.holds[0]?.releases, w.activeHolds()],
      [w.text, 1, 1, []]
    )
  }
  {
    // H5: no hold for auto-push disabled, marked/inconsistent items, arm_mark_check, remote change, or /prune
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.item.store._pusher.auto_push_disabled = true
    w.change(false)
    await flush()
    check('H5 auto-push disabled: no hold taken', [w.holds.length, w.activeHolds()], [0, []])

    const w2 = makeWorld()
    w2.item.saved_id = 'doc1'
    w2.sandbox._this.store.items['doc1'] = { id: 'session1', sha: 'old', remote_sha: undefined }
    w2.item.pushable = true
    w2.change(false) // marked/inconsistent: arms delayed mark check, does not push
    await flush()
    check('H5 marked item: nothing held after change', [w2.holds.length, w2.activeHolds()], [0, []])
    await w2.advance(30_000) // arm_mark_check runs
    check('H5 arm_mark_check takes no hold', [w2.holds.length, w2.activeHolds()], [0, []])

    // remote change from another window
    const w3 = makeWorld()
    w3.item.saved_id = 'doc1'
    w3.text = 'edited elsewhere'
    w3.change(true)
    await flush()
    check('H5 remote change takes no hold', [w3.holds.length, w3.activeHolds()], [0, []])

    // /prune takes no hold
    const w4 = makeWorld()
    w4.item.saved_id = 'doc1'
    w4.externalCommit('items/doc1.md', P)
    w4.externalCommit('items/stale.md', 'old')
    w4.sandbox.adopt_head(await w4.sandbox.branch_head(w4.github, 'o', 'r', 'o/r'))
    await w4.sandbox._on_command_prune()
    check('H5 /prune takes no hold', [w4.fileAtHead('items/stale.md'), w4.holds.length, w4.activeHolds()], [undefined, 0, []])

    // init_pusher takes no hold (even when marking an inconsistent item pushable)
    const w5 = makeWorld()
    w5.item.saved_id = 'doc1'
    w5.externalCommit('items/doc1.md', 'remote-different')
    w5.sandbox._this.global_store.token = 'fake-token-1234'
    await w5.sandbox.init_pusher()
    check('H5 init_pusher takes no hold', [w5.item.pushable, w5.holds.length, w5.activeHolds()], [true, 0, []])
  }
  {
    // H6: deletion (delete_item_files) held with the item's name until the removal settles
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.item.name = '#note'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.holds.length = 0
    w.holding = true
    w.deleted.add('session1')
    w.change(false, true)
    await flush()
    check('H6 named deletion held with pushed name while running', [w.treeWaiters.length, w.activeHolds()], [1, [{ id: 'session1', name: '#note' }]])
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await w.sandbox._this.store._push
    await flush()
    check('H6 named deletion released once removal settles', [w.fileAtHead('items/doc1.md'), w.activeHolds()], [undefined, []])

    // unnamed deletion falls back to saved_id (the name pusher knew)
    const w2 = makeWorld()
    w2.item.saved_id = 'doc2'
    w2.change(false)
    await flush()
    await w2.sandbox._this.store._push
    w2.holds.length = 0
    w2.holding = true
    w2.deleted.add('session1')
    w2.change(false, true)
    await flush()
    check('H6 unnamed deletion held with saved_id while running', [w2.treeWaiters.length, w2.activeHolds()], [1, [{ id: 'session1', name: 'doc2' }]])
    w2.holding = false
    w2.treeWaiters.splice(0).forEach(r => r())
    await w2.sandbox._this.store._push
    await flush()
    check('H6 unnamed deletion released once removal settles', [w2.fileAtHead('items/doc2.md'), w2.activeHolds()], [undefined, []])

    // failed deletion releases its hold
    const w3 = makeWorld()
    w3.item.saved_id = 'doc3'
    w3.item.name = '#faildel'
    w3.change(false)
    await flush()
    await w3.sandbox._this.store._push
    w3.holds.length = 0
    w3.github.git.createCommit = async () => {
      throw new Error('delete 500')
    }
    w3.deleted.add('session1')
    w3.change(false, true)
    await flush()
    await w3.sandbox._this.store._push.catch(() => {})
    await flush()
    check('H6 failed deletion takes and releases hold', [w3.holds.length, w3.activeHolds()], [1, []])

    // never-pushed item deletion takes no hold
    const w4 = makeWorld()
    w4.deleted.add('session1')
    w4.change(false, true)
    await flush()
    check('H6 unpushed deletion takes no hold', [w4.holds.length, w4.activeHolds()], [0, []])
  }
  {
    // H7: world without _hold_reload runs the same schedules as today
    const w = makeWorld({ holdReload: false })
    check('H7 no _hold_reload on window', typeof w.sandbox.window._hold_reload, 'undefined')
    w.item.saved_id = 'doc1'
    w.item.name = '#compat'
    w.item.saving = true
    w.change(false)
    w.item.saving = false
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    w.externalCommit('items/other.md', 'outside')
    w.text = P + '\ncompat-retry'
    w.change(false)
    await w.sandbox._this.store._push
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    const afterRetry = w.fileAtHead('items/doc1.md')
    w.deleted.add('session1')
    w.change(false, true)
    await flush()
    await w.sandbox._this.store._push
    check('H7 schedules without _hold_reload: push, retry, delete all work', [afterRetry, w.fileAtHead('items/doc1.md')], [w.text, undefined])
  }
  {
    // H9: a marked item saved with its editor left open: mismatch already there before change,
    // never held over 600 timer steps (and text not re-hashed per step); closing editor pushes
    // nothing and marks as today
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.externalCommit('items/doc1.md', 'outside')
    w.sandbox._this.store.items['doc1'] = { id: 'session1', sha: w.sandbox.github_sha(P), remote_sha: undefined }
    w.item.pushable = true
    w.item.editing = true
    w.text = P + '\nedited-marked'
    w.change(false)
    let hashCalls = 0
    const origHash = w.sandbox._hash_160_sha1
    w.sandbox._hash_160_sha1 = bytes => (hashCalls++, origHash(bytes))
    let everHeld = false
    for (let i = 0; i < 600; i++) {
      w.timers.splice(0).forEach(t => t())
      if (w.holds.length || w.activeHolds().length) everHeld = true
    }
    w.sandbox._hash_160_sha1 = origHash
    check('H9 marked item saved with editor open: never held over 600 steps, 0 rehashes', [everHeld, w.holds.length, hashCalls, w.timers.length], [false, 0, 0, 1])
    w.item.editing = false
    w.timers.splice(0).forEach(t => t())
    await flush()
    check('H9 closing editor pushes nothing, takes no hold, and keeps mark check armed', [w.commits.length, w.holds.length, w.activeHolds(), w.sandbox._this.pending_task('pushable:doc1')], [0, 0, [], true])
  }
  {
    // H10: mismatch found during a wait that began as owed: earlier push loses to outside commit
    // of the same file while editor is open -> hold released at that refusal; closing editor
    // pushes nothing
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // mirror at P, pair equal
    w.holds.length = 0
    w.holding = true
    w.text = P + '\nfirst-edit'
    w.change(false) // earlier push stalled in createTree
    await flush()
    w.externalCommit('items/doc1.md', 'outside-edit')
    w.item.editing = true
    w.text = P + '\nsecond-edit-open'
    w.change(false) // wait starts while pair is still equal -> owed
    check('H10 held while earlier push and open-editor wait overlap', [w.treeWaiters.length, w.timers.length, w.holds.length, w.activeHolds()], [1, 1, 1, [{ id: 'session1', name: 'chat' }]])
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await w.sandbox._this.store._push // earlier push refused on conflict, sets remote_sha = undefined
    check('H10 hold released at refusal with editor still open', [w.item.editing, w.timers.length, w.holds[0]?.releases, w.activeHolds()], [true, 1, 1, []])
    const commitsAfterRefusal = w.commits.length
    w.item.editing = false
    w.timers.splice(0).forEach(t => t())
    await flush()
    check('H10 closing editor pushes nothing and leaves no hold', [w.commits.length, w.pushed, w.activeHolds()], [commitsAfterRefusal, [P], []])
  }
  {
    // H11: saved, undone and saved again while mirror is idle: mirror has A; with editor open,
    // B is saved (held), then A again -> hold released at once before any timer step; over 120
    // steps none is held; closing editor makes no commit
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    const A = P
    const B = P + '\nchange-B'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // mirror at A
    w.holds.length = 0
    w.item.editing = true
    w.text = B
    w.change(false)
    check('H11 saving B with editor open takes one hold', [w.timers.length, w.holds.length, w.activeHolds()], [1, 1, [{ id: 'session1', name: 'chat' }]])
    w.text = A
    w.change(false)
    check('H11 undoing to A releases hold at once before any timer step', [w.timers.length, w.holds.length, w.holds[0]?.releases, w.activeHolds()], [2, 1, 1, []])
    let hashCalls = 0
    const origHash = w.sandbox._hash_160_sha1
    w.sandbox._hash_160_sha1 = bytes => (hashCalls++, origHash(bytes))
    let heldDuringSteps = false
    for (let i = 0; i < 120; i++) {
      w.timers.splice(0).forEach(t => t())
      if (w.activeHolds().length || w.holds.length > 1) heldDuringSteps = true
    }
    w.sandbox._hash_160_sha1 = origHash
    check('H11 over 120 steps no hold and 0 rehashes', [heldDuringSteps, w.holds.length, hashCalls, w.activeHolds()], [false, 1, 0, []])
    w.item.editing = false
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    check('H11 closing editor makes no new commit and leaves no hold', [w.commits, w.fileAtHead('items/doc1.md'), w.activeHolds()], [[A], A, []])
  }
  {
    // H12: saved, undone and saved again while push of first save is under way: B's push stalled
    // in createTree when A is saved with editor open -> same hold stands; B lands -> same hold
    // still stands (one take, no release); editor closes -> A is pushed, mirror ends at A, hold
    // released once
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    const A = P
    const B = P + '\nchange-B'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // mirror at A
    w.holds.length = 0
    w.holding = true
    w.text = B
    w.change(false) // B's push stalled in createTree
    await flush()
    w.item.editing = true
    w.text = A
    w.change(false) // A saved with editor open while B in flight
    check('H12 hold stands while B is stalled and A waits', [w.treeWaiters.length, w.timers.length, w.holds.length, w.holds[0]?.releases, w.activeHolds()], [1, 1, 1, 0, [{ id: 'session1', name: 'chat' }]])
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await w.sandbox._this.store._push // B lands
    check('H12 after B lands same hold still stands (one take, zero releases)', [w.fileAtHead('items/doc1.md'), w.holds.length, w.holds[0]?.releases, w.activeHolds()], [B, 1, 0, [{ id: 'session1', name: 'chat' }]])
    w.item.editing = false
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push // A lands
    check('H12 after editor closes A lands and hold is released once', [w.fileAtHead('items/doc1.md'), w.holds.length, w.holds[0]?.releases, w.activeHolds()], [A, 1, 1, []])
  }
  {
    // H13: client arrives during a wait: no client at change -> no hold; client set -> next step
    // takes one hold; push runs under it and releases it once settled
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    delete w.sandbox._this.store.github
    w.item.saving = true
    w.change(false)
    check('H13 no client at change: no hold', [w.timers.length, w.holds.length, w.activeHolds()], [1, 0, []])
    w.sandbox._this.store.github = w.github
    w.timers.splice(0).forEach(t => t()) // still saving: next step acquires hold
    check('H13 client arrives: next step takes hold', [w.timers.length, w.holds.length, w.activeHolds()], [1, 1, [{ id: 'session1', name: 'chat' }]])
    w.item.saving = false
    w.holding = true
    w.timers.splice(0).forEach(t => t()) // enters push_item under same hold
    await flush()
    check('H13 push runs under same hold', [w.treeWaiters.length, w.holds.length, w.holds[0]?.releases, w.activeHolds()], [1, 1, 0, [{ id: 'session1', name: 'chat' }]])
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await w.sandbox._this.store._push
    check('H13 hold released once push settles', [w.pushed, w.holds.length, w.holds[0]?.releases, w.activeHolds()], [[P], 1, 1, []])
  }
  {
    // H14: the pusher's own item is removed while another item waits: _this.store throws from
    // the next step on; that step throws as today, and no hold is left
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.item.saving = true
    w.change(false)
    check('H14 held before pusher item removed', [w.timers.length, w.holds.length, w.activeHolds()], [1, 1, [{ id: 'session1', name: 'chat' }]])
    Object.defineProperty(w.sandbox._this, 'store', {
      get() {
        throw new Error('item pusher deleted')
      },
      configurable: true,
    })
    w.item.saving = false
    let err = null
    try {
      w.timers.splice(0).forEach(t => t())
    } catch (e) {
      err = e
    }
    check('H14 next step throws as today and leaves no hold', [err?.message, w.timers.length, w.holds[0]?.releases, w.activeHolds()], ['item pusher deleted', 0, 1, []])

    // also while still waiting (saving still true): sync_hold catches _this.store throwing and releases
    const w2 = makeWorld()
    w2.item.saved_id = 'doc1'
    w2.item.saving = true
    w2.change(false)
    Object.defineProperty(w2.sandbox._this, 'store', {
      get() {
        throw new Error('item pusher deleted')
      },
      configurable: true,
    })
    w2.timers.splice(0).forEach(t => t())
    check('H14b waiting step when pusher store throws releases hold', [w2.holds[0]?.releases, w2.activeHolds()], [1, []])
  }
  {
    // H11b (review 1): H11's two saves, each through an evaluation of its own, as in the app. the
    // records must be the window's: with a variable of the code the second save would not see
    // the first one's wait, and the hold of B would stand for as long as the editor stays open
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    const A = P
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // mirror at A
    w.holds.length = 0
    w.item.editing = true
    w.text = P + '\nchange-B'
    w.changeFresh(false)
    check('H11b a save through an evaluation of its own holds', [w.holds.length, w.activeHolds()], [1, [{ id: 'session1', name: 'chat' }]])
    w.text = A
    w.changeFresh(false)
    check('H11b the undo through another evaluation releases that hold at once', [w.holds.length, w.holds[0]?.releases, w.activeHolds()], [1, 1, []])
  }
  {
    // H15 (review 1): a text from another window arrives while an automatic push of the item
    // waits with its editor open. the wait would now send that text (push_item sends the live
    // one), and the other window is assumed to push it: nothing is owed, from its delivery on
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    const A = P
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // mirror at A
    w.holds.length = 0
    w.item.editing = true
    w.text = P + '\nchange-B'
    w.change(false)
    check('H15 saving B with the editor open holds', [w.holds.length, w.activeHolds()], [1, [{ id: 'session1', name: 'chat' }]])
    w.text = P + '\nfrom-elsewhere'
    w.change(true) // the other window saved C
    check('H15 the text from elsewhere releases the hold at its delivery', [w.holds.length, w.holds[0]?.releases, w.activeHolds()], [1, 1, []])
    let heldDuringSteps = false
    for (let i = 0; i < 600; i++) {
      w.timers.splice(0).forEach(t => t())
      if (w.activeHolds().length) heldDuringSteps = true
    }
    w.item.editing = false
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    check('H15 none over 600 steps, and no commit when the editor closes', [heldDuringSteps, w.commits, w.activeHolds()], [false, [A], []])
  }
  {
    // H16 (review 1): the push of B is under way, B captured, when the item is saved again,
    // undone to B with the editor open, and a text C arrives from another window. once B has
    // landed the live text is C, and THIS tab pushes it when its editor closes: the one hold
    // stands from B's start to C's end
    const w = makeWorld({ holdTree: true })
    w.item.saved_id = 'doc1'
    const B = P + '\nchange-B'
    const C = P + '\nfrom-elsewhere'
    w.holding = false
    w.change(false)
    await flush()
    await w.sandbox._this.store._push // mirror at A
    w.holds.length = 0
    w.holding = true
    w.text = B
    w.change(false) // stalls in its tree request, with B captured
    await flush()
    w.item.editing = true
    w.text = P + '\nchange-X'
    w.change(false)
    w.text = B
    w.change(false) // undone, the editor open
    w.text = C
    w.change(true) // from the other window, before B has landed
    check('H16 held while B is under way', [w.treeWaiters.length, w.holds.length, w.activeHolds()], [1, 1, [{ id: 'session1', name: 'chat' }]])
    w.holding = false
    w.treeWaiters.splice(0).forEach(r => r())
    await w.sandbox._this.store._push
    check(
      'H16 B landed: the same hold stands for the live text',
      [w.fileAtHead('items/doc1.md'), w.holds.length, w.holds[0]?.releases, w.activeHolds()],
      [B, 1, 0, [{ id: 'session1', name: 'chat' }]]
    )
    w.item.editing = false
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    check(
      'H16 the editor closed: this tab pushed C, and the hold is released once',
      [w.fileAtHead('items/doc1.md'), w.holds.length, w.holds[0]?.releases, w.activeHolds()],
      [C, 1, 1, []]
    )
  }
  // F1: schedule of 2026-12-07 with a 60s browser HTTP cache on default getBranch reads:
  // refused push recovers at t0 (branch read), fast-forward push at +31s, external commit of
  // another file at +36s, three local changes at +40s (item pushed at t0 plus two others).
  {
    const w = makeWorld({ items: ['session1', 'session2', 'session3'], branchCacheMs: 60_000 })
    const A = w.items.session1, B = w.items.session2, C = w.items.session3
    A.saved_id = 'doc1'
    B.saved_id = 'doc2'
    C.saved_id = 'doc3'
    w.text = 'A0'
    B.text = 'B0'
    C.text = 'C0'
    for (const id of ['session1', 'session2', 'session3']) {
      w.change(false, false, id)
      await flush()
      await w.sandbox._this.store._push
    }
    const warmedHead = w.externalCommit('items/other1.md', 'ext1')
    // t0: refused push recovers (branch read populates cache when default fetch is used)
    w.text = 'A1'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    // +31s: fast-forward push on the tab's own commit
    await w.advance(31_000)
    w.text = 'A2'
    w.change(false, false, 'session1')
    await flush()
    await w.sandbox._this.store._push
    // +36s: external commit of another file
    await w.advance(5_000)
    const newerHead = w.externalCommit('items/other2.md', 'ext2')
    // +40s: control read confirms default-mode getBranch still returns the warmed head
    await w.advance(4_000)
    const control = await w.github.repos.getBranch({ owner: 'o', repo: 'r', branch: 'master' })
    check(
      'F1 control: default-mode getBranch at +40s returns warmed head while repo is newer',
      [control.data.commit.sha, w.repo.head, control.data.commit.sha === w.repo.head],
      [warmedHead, newerHead, false]
    )
    // +40s: three local changes at once (one pushed at t0, two others)
    const pushedBefore = w.pushed.length
    const logsBefore = w.logs.length
    w.text = 'A3'
    w.change(false, false, 'session1')
    B.text = 'B1'
    w.change(false, false, 'session2')
    C.text = 'C1'
    w.change(false, false, 'session3')
    await flush()
    await w.sandbox._this.store._push
    for (let i = 0; i < 5 && w.timers.length; i++) {
      w.timers.splice(0).forEach(t => t())
      await flush()
      await w.sandbox._this.store._push
    }
    const stopWarns = w.logs
      .slice(logsBefore)
      .filter(([k, m]) => k === 'warn' && m.includes('manual /push or /pull'))
      .map(([, m]) => m)
    check(
      'F1 schedule of 2026-12-07: three commits pushed, none stopped',
      [
        w.pushed.length - pushedBefore,
        [w.fileAtHead('items/doc1.md'), w.fileAtHead('items/doc2.md'), w.fileAtHead('items/doc3.md')],
        ['doc1', 'doc2', 'doc3'].map(id => Boolean(w.sandbox._this.store.items[id].remote_sha)),
        stopWarns,
      ],
      [3, ['A3', 'B1', 'C1'], [true, true, true], []]
    )
    await w.advance(30_000) // +70s
    check(
      'F1 schedule of 2026-12-07: nothing marked at +70s',
      [
        A.pushable,
        B.pushable,
        C.pushable,
        w.sandbox._this.pending_task('pushable:doc1'),
        w.sandbox._this.pending_task('pushable:doc2'),
        w.sandbox._this.pending_task('pushable:doc3'),
      ],
      [false, false, false, false, false, false]
    )
    await w.advance(100_000) // +170s
    check(
      'F1 schedule of 2026-12-07: nothing marked at +170s',
      [
        A.pushable,
        B.pushable,
        C.pushable,
        w.sandbox._this.pending_task('pushable:doc1'),
        w.sandbox._this.pending_task('pushable:doc2'),
        w.sandbox._this.pending_task('pushable:doc3'),
      ],
      [false, false, false, false, false, false]
    )
  }
  // F2: branch_head passes fresh_octokit_fetch (cache: 'no-cache') after refused push and deletion
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.text = 'A0'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    w.externalCommit('items/other1.md', 'ext1')
    w.text = 'A1'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    const pushFetch = w.branchFetches[w.branchFetches.length - 1]
    let pushCache = null
    if (typeof pushFetch === 'function') {
      await pushFetch('https://api.github.com/repos/o/r/branches/master', { method: 'GET' })
      pushCache = w.fetchCalls[w.fetchCalls.length - 1]?.init?.cache ?? null
    }
    check(
      'F2 refused push recovery getBranch uses fresh fetch (cache: no-cache)',
      [w.branchFetches.length, typeof pushFetch, pushFetch === w.sandbox.fresh_octokit_fetch, pushCache],
      [1, 'function', true, 'no-cache']
    )
    w.timers.splice(0).forEach(t => t())
    await flush()
    await w.sandbox._this.store._push
    w.externalCommit('items/other2.md', 'ext2')
    w.deleted.add('session1')
    w.change(false, true)
    await flush()
    await w.sandbox._this.store._push
    const delFetch = w.branchFetches[w.branchFetches.length - 1]
    let delCache = null
    if (typeof delFetch === 'function') {
      await delFetch('https://api.github.com/repos/o/r/branches/master', { method: 'GET' })
      delCache = w.fetchCalls[w.fetchCalls.length - 1]?.init?.cache ?? null
    }
    check(
      'F2 refused deletion recovery getBranch uses fresh fetch (cache: no-cache)',
      [w.branchFetches.length, typeof delFetch, delFetch === w.sandbox.fresh_octokit_fetch, delCache],
      [2, 'function', true, 'no-cache']
    )
  }
  // F2b: refused deletion whose recovery branch_head rejects logs one error with its cause,
  // rethrows, leaves the remote file and branch head unchanged, and releases the reload hold
  {
    const w = makeWorld()
    w.item.saved_id = 'doc1'
    w.item.name = '#note'
    w.text = 'A0'
    w.change(false)
    await flush()
    await w.sandbox._this.store._push
    const extHead = w.externalCommit('items/other.md', 'ext')
    w.holds.length = 0
    w.logs.length = 0
    w.getBranchError = new Error('Bad Gateway')
    w.deleted.add('session1')
    w.change(false, true)
    await flush()
    let pushErr = null
    await w.sandbox._this.store._push.catch(e => {
      pushErr = e
    })
    await flush()
    const errs = w.logs.filter(([k]) => k === 'error').map(([, m]) => m)
    const deletedLogs = w.logs.filter(([k, m]) => k === 'log' && m.includes('deleted'))
    check(
      'F2b refused deletion when branch_head rejects: error logged once with cause, rethrown, file/head kept, hold released',
      [
        errs.length,
        Boolean(errs[0]?.includes('delete failed') && errs[0]?.includes('Bad Gateway')),
        pushErr?.message ?? null,
        deletedLogs.length,
        w.heads,
        w.fileAtHead('items/doc1.md'),
        w.repo.head,
        w.holds.length,
        w.holds[0]?.releases,
        w.activeHolds(),
      ],
      [1, true, 'Bad Gateway', 0, 1, 'A0', extHead, 1, 1, []]
    )
  }
  // F3: per-push verification getContent at heads/master after adoption uses fresh fetch
  {
    const w = await adoptedWorld()
    const B = w.items.session2
    const refsBefore = w.contentRefs.length
    const fetchesBefore = w.contentFetches.length
    B.text = 'B1'
    w.change(false, false, 'session2')
    await flush()
    await w.sandbox._this.store._push
    const [ref] = w.contentRefs.slice(refsBefore)
    const [preWriteFetch] = w.contentFetches.slice(fetchesBefore)
    let cacheMode = null
    if (typeof preWriteFetch === 'function') {
      await preWriteFetch('https://api.github.com/repos/o/r/contents/items/doc2.md?ref=heads/master', { method: 'GET' })
      cacheMode = w.fetchCalls[w.fetchCalls.length - 1]?.init?.cache ?? null
    }
    check(
      'F3 per-push check getContent at heads/master uses fresh fetch (cache: no-cache)',
      [ref, typeof preWriteFetch, preWriteFetch === w.sandbox.fresh_octokit_fetch, cacheMode],
      ['heads/master', 'function', true, 'no-cache']
    )
  }
  if (failures) {
    console.error(`\n${failures} FAILURES`)
    process.exit(1)
  }
  console.log('\nall schedules pass')
}
run()
