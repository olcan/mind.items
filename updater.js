// init updater on welcome, i.e. after page is fully rendered
// ensures page is ready to display modals, e.g. for token prompts
// also allows existing items to initialize before being updated
function _on_welcome() {
  // never on a cache-served corpus: the check reads the cached install sha and text and
  // writes the whole item (see when_server_confirmed in util/core.js)
  return when_server_confirmed(_this, 'init_updater', init_updater)
}

async function init_updater() {
  _this.log(`initializing ...`)
  const store = _this.store
  // the queue's three states, each a map of item id -> the KEY of the update the entry answers:
  // a push's { commits, paths } (its commits touching the item, in the push's order, and by
  // item path the commits touching it), or for the on-load scan's find the check's path ->
  // latest commit snapshot (an object, every changed path of the item and its embeds), so a
  // remote completion (another tab finishing the same update, _on_global_store_change; its
  // marker is the per-path snapshot it wrote) cancels the entry of that version in whichever
  // state it is (each state matched on its own key; a push's when the marker holds one of its
  // commits, or path by path for a marker without provenance; a snapshot only when the marker
  // covers all its paths at the same commits):
  const modified_ids = (store.modified_ids = []) // queued: awaiting a dialog (in order)
  const pending_updates = (store.pending_updates = {}) // queued id -> key
  const accepted = (store.accepted_updates = {}) // accepted at a dialog, not started yet
  const held = (store.held_updates = {}) // a batch stopped by a fatal error: re-queued by the next queued update
  store.update_modal = null // visible update modal (if any)

  // a queued id's name for the dialog and the Skip warning: an id another tab deleted meanwhile
  // (it took the same removal, or the owner deleted the item) is unknown to _item (null, silent:
  // no console error) and named by its id; the batch loop below skips it likewise
  const name_of = id => _item(id, { silent: true })?.name ?? id
  const ready_text = () => {
    // the removals (an entry answering a removed source, see REMOVED_SOURCES) named apart
    const removals = modified_ids.filter(id => pending_updates[id]?.removed)
    const updates = modified_ids.filter(id => !removals.includes(id))
    const names = ids => ids.map(name_of).join(', ')
    const parts = []
    if (updates.length) parts.push(`update ${updates.length} installed item${updates.length > 1 ? 's' : ''}: ${names(updates)}`)
    if (removals.length) parts.push(`delete ${removals.length} retired item${removals.length > 1 ? 's' : ''}: ${names(removals)}`)
    return `${_this.name} is ready to ${parts.join(', and to ')}`
  }
  store.ready_text = ready_text // the dialog's ONE text: a remote completion's refresh (_on_global_store_change) reads it too
  const enqueue = (id, key) => {
    // a push's key (its commits) replaces any queued key; a scan's snapshot replaces an earlier
    // scan's (fresher evidence) but never a push's (the scan's listing may predate a push it
    // overlaps, unknowably): the key's type carries its origin through every state
    const pushed = key => Array.isArray(key?.commits)
    if (pushed(key) || !pushed(pending_updates[id])) pending_updates[id] = key
    if (modified_ids.includes(id)) return false
    modified_ids.push(id)
    return true
  }
  // queue an item for the confirm-and-write worker below (once; a visible dialog's text
  // follows); any queued update (a push, a retried scan's find) also re-queues the work a
  // stopped batch held (asked again with it; the incoming key is applied after, so a fresh
  // scan refreshes a held scan's evidence)
  const queue_update = (item, key) => {
    let joined = false
    for (const [id, held_key] of Object.entries(held)) {
      delete held[id]
      if (!modified_ids.includes(id)) joined = enqueue(id, held_key) || joined // a newer queued entry supersedes
    }
    joined = enqueue(item.id, key) || joined
    if (joined && store.update_modal) _modal_update(store.update_modal, ready_text())
  }
  // the ONE confirm-and-write worker (the owner's rule, 2026-09-15: always ask): serialized
  // through store._update, coordinated with #pusher's _push (fewer conflicts and rate-limit
  // violations; the pusher waits on _update likewise). It asks about the ids queued so far,
  // takes the batch accepted at the decision (ids arriving while the dialog is open join it;
  // an id arriving after the answer is a new queue entry with its own key, asked by the
  // worker its push scheduled), re-checks each item at the write, skips an accepted item
  // another tab completed meanwhile, and on an error fatal to all items HOLDS the rest (no
  // worker drains held work by itself: the next push re-queues it). Skip drains the ids shown
  // without memory (the same commit delivered again asks again). Both the on-load catch-up and
  // the webhook listener queue through it: nothing installs without an answer
  const run_update_worker = () => {
    // the workers run one at a time (store._worker: the previous worker, its writes
    // included) and after the on-load scan (store._scan: its finds join the dialog); NEITHER
    // wait is published as store._update, which #pusher waits on before every push: a push
    // must never wait for the scan or for this worker's dialog, only for update writes in
    // flight (the manual /update chain, with its acknowledgement dialog, is unchanged)
    const worker = Promise.allSettled([store._worker, store._scan]).then(async () => {
      if (modified_ids.length == 0) return // nothing to do (a previous worker took them)
      store.update_modal = _modal({ content: ready_text(), confirm: 'Update', cancel: 'Skip' })
      const update = await store.update_modal
      store.update_modal = null // modal dismissed
      if (update === undefined && modified_ids.length) {
        // closed by a competing operation, not decided: #pusher closes EVERY dialog
        // (_modal_close() with no argument, resolving them undefined; an explicit Skip is
        // false) before its commit prompt, and a remote completion of the whole queue closes
        // it with the queue empty (below). The queue is kept and asked again once the push in
        // flight settles (never a dialog over the pusher's prompt)
        _this.log(`update dialog closed by another operation; asking again after it`)
        await Promise.allSettled([_item('#pusher', { silent: true })?.store._push])
        run_update_worker() // behind this worker
        return
      }
      // the decision covers the ids queued now: they leave the queue, their keys move to
      // `accepted` (a later push of the same item is a fresh queue entry)
      const batch = modified_ids.splice(0).map(id => [id, pending_updates[id]])
      if (batch.length == 0) return // closed by remote completions (see _on_global_store_change)
      for (const [id, key] of batch) {
        delete pending_updates[id]
        delete held[id] // superseded by this decision
        accepted[id] = key
      }
      if (!update) {
        const s = batch.length > 1 ? 's' : ''
        _this.warn(`updates skipped for ${batch.length} installed item${s}: ${batch.map(([id]) => name_of(id)).join(', ')}`)
        for (const [id] of batch) delete accepted[id]
        return
      }
      // the writes: behind update writes and pushes in flight, published as store._update (the
      // pusher's barrier) from the decision on
      const writes = Promise.allSettled([
        store._update,
        _item('#pusher', { silent: true })?.store._push,
      ]).then(async () => {
        while (batch.length) {
          const [id, key] = batch.shift()
          const item = _item(id, { silent: true })
          if (!item) {
            // deleted meanwhile (another tab took its removal, or the owner deleted it)
            _this.log(`update of ${id} skipped: the item no longer exists (deleted meanwhile)`)
            delete accepted[id]
            continue
          }
          if (!(id in accepted)) {
            _this.log(`update of ${item.name} done remotely; skipped`)
            continue
          }
          let started = false
          try {
            const updates = await check_updates(item)
            if (!(id in accepted)) {
              _this.log(`update of ${item.name} done remotely; skipped`) // during the check
              continue
            }
            delete accepted[id] // started (a remote completion can no longer cancel it)
            started = true
            if (updates) await update_item(item, updates)
            else _this.log(`update no longer needed for ${item.name}`)
          } catch (e) {
            // an error fatal to all items: this item (unless cancelled during its check) and the
            // rest of the batch still accepted are HELD (their keys kept, remote completions
            // still cancel them) until the next queued update re-queues them, or /update or a
            // page load checks them afresh; nothing prompts on its own (an id queued anew by a
            // later push is not held: that entry supersedes this one)
            for (const [held_id, held_key] of [[id, key], ...batch.splice(0)]) {
              const live = held_id == id ? started || id in accepted : held_id in accepted
              delete accepted[held_id]
              if (live && !modified_ids.includes(held_id)) held[held_id] = held_key
            }
            _this.error(`update batch stopped (${e}); the remaining items update on the next push, /update, or page load`)
          }
        }
      })
      store._update = writes
      await writes
    })
    store._worker = worker
    return worker
  }

  // check for updates on page init: the installed items checked (behind the update writes in
  // flight at its start; it runs beside pushes and manual updates, each check guarded by its
  // freshness check: see check_updates; published as store._scan, NOT store._update: the scan
  // writes no item (its one side effect, the pushable mark, is guarded), and #pusher waits on
  // _update before every push, so a scan there held every push for the scan's minutes over a
  // large corpus), those with updates queued for the worker's dialog, which waits for the scan. An error fatal to all items (rate limit / auth / network) PAUSES the
  // checks instead of failing (and logging an error for) every remaining item, and they resume
  // when the connection returns (see _retry_on_connectivity): a load while offline or asleep
  // used to skip the catch-up until the next page load
  const scan_installed = (first = true) => {
    const scan = Promise.allSettled([
      store._update,
      _item('#pusher', { silent: true })?.store._push,
    ]).then(async () => {
      let may_prompt = first && !store._refused_tokens?.size
      let no_token = false
      for (let item of installed_named_items()) {
        const retired = Boolean(removed_source(item.attr))
        if (no_token && !retired) continue
        const updates = await check_updates(item, true /* mark_pushables */, { prompt: may_prompt })
        // queued under the check's path -> commit snapshot: a completion elsewhere publishes
        // the snapshot it wrote, so one covering every path here dismisses the dialog
        if (updates) queue_update(item, updates)
        if (!retired && !_embed_preflight_reason(item)) {
          may_prompt = false
          if (updates === false && !(await github_token(item, { prompt: false }))) no_token = true
        }
      }
    })
    store._scan = scan
    // the checks are the scan's result (what the retry awaits); the dialog and the writes
    // run on their own (the worker), never holding up the listener below
    return scan.then(() => {
      if (modified_ids.length) run_update_worker()
    })
  }
  // the moment catch-up begins, captured BEFORE the scan: the listener below replays receipts
  // from here, not from its own registration. Registering with Date.now() at that later point
  // missed a push that landed DURING the scan (after its item's own check but before the
  // listener registered): the scan's query for that item had passed and the receipt predated
  // the listener's baseline, so neither saw it until the next page load. The scan stays the
  // primary catch-up (a state comparison against the live head); this only covers the sliver
  // between an item's check and the registration. A replayed receipt whose work is already done
  // is reconciled before any prompt: one still queued is deduped by enqueue, and one whose item
  // was completed during the scan is skipped (update_completed, in the listener below)
  const listen_since = Date.now()
  await _retry_on_connectivity(scan_installed, { log: msg => _this.log(msg), warn: msg => _this.warn(msg) })

  // listen for updates through firebase (the receipts after listen_since, captured before the scan)
  _this.log(`listening for updates ...`)
  const { getFirestore, query, collection, where, onSnapshot } =
    firebase.firestore
  onSnapshot(
    query(
      collection(getFirestore(firebase), 'github_webhooks'),
      where('time', '>', listen_since)
    ),
    snapshot => {
      snapshot.docChanges().forEach(change => {
        if (change.type != 'added') return // new documents only
        const body = change.doc.data().body
        if (!body?.ref?.startsWith('refs/heads/')) return // branch update only
        const branch = body.ref.replace('refs/heads/', '')
        const repo = body.repository.name
        const owner = body.repository.owner.login
        const source = `${owner}/${repo}/${branch}`
        _this.debug(
          `github_webhook for commit sha ${body.after} ` +
            `in ${source} (was ${body.before})`
        )
        let commits = body.commits ?? []
        // drop commits w/o modified items
        commits = commits.filter(c => c.modified?.length)
        // drop commits pushed via #pusher
        commits = commits.filter(c => !c.message.endsWith('(via #pusher)'))
        // drop merge commits since they are skipped by listCommits
        // otherwise they cause unnecessary check_update and modal prompts
        // merges can be disabled via git config --global pull.rebase true
        //   .git/config files can override: [pull] rebase=false
        commits = commits.filter(c => !c.message.startsWith('Merge branch'))

        if (commits.length == 0) return // no commits w/ modifications

        // scan items for installed items w/ modified paths
        for (let item of installed_named_items()) {
          const attr = item.attr
          if (attr.owner != owner || attr.repo != repo || attr.branch != branch)
            continue // item not from modified repo/branch (a `return` here aborted the whole webhook)
          // calculate item paths, including any embeds, removing slash prefixes
          let paths = [attr.path, ...(attr.embeds?.map(e => e.path) ?? [])].map(
            path => path.replace(/^\//, '')
          )
          // update item if any paths were modified in any commits: ALL such commits of the
          // push (their ids, in order) and, by item path, the commits touching it key the entry
          // (pending_updates); a completion another tab publishes dismisses it when its
          // certified entries hold ANY of those commits, or path by path (_on_global_store_change).
          // Keyed by the FIRST such commit alone (until 2026-09-23) a push carrying two commits
          // to one file never matched the marker and the dialog outlived the update in every
          // other tab; keyed by the last alone, a later commit to that path which this listener
          // drops (a side-push's, via #pusher) would strand it. We do not use body.after since
          // that could be a dropped commit
          const update_commits = commits.filter(commit =>
            paths.some(path => commit.modified.includes(path))
          )
          if (update_commits.length) {
            const touched = {} // by item path, the push's commits touching it
            for (const path of paths) {
              const ids = update_commits.filter(c => c.modified.includes(path)).map(c => c.id)
              if (ids.length) touched[path] = ids
            }
            const key = { commits: update_commits.map(c => c.id), paths: touched }
            // skip a receipt already satisfied by the item's completion marker: the initial
            // snapshot replays every receipt after listen_since (before the scan), so one whose
            // item another tab completed during the scan would otherwise re-queue and prompt for
            // nothing (see update_completed); a still-queued item is deduped by enqueue
            if (update_completed(item, key)) continue
            _this.debug(
              `github_webhook commits ${key.commits.join(', ')} modified ` +
                `${item.name} (${keys(touched).join(', ')}) in ${owner}/${repo}/${branch}`
            )
            queue_update(item, key)
          }
        }
      })
      run_update_worker()
    }
  )
}

// detect remote updates and cancel unnecessary local updates
// whether `key` (a push's { commits, paths }, or a scan's path -> commit snapshot) is already
// satisfied by item's current completion marker (global_store._updater). Two callers: a remote
// completion cancels a pending, accepted or held entry it satisfies (_on_global_store_change),
// and the webhook listener skips a receipt it satisfies before queueing it -- since the baseline
// moved BEFORE the scan (see listen_since), the initial snapshot can redeliver a receipt whose
// item another tab completed DURING the scan, which would re-queue it and prompt although
// nothing is left to install (its write-time re-check then writes nothing); a still-queued item
// is deduped by enqueue instead, and a genuinely missed update (no marker, or an older one) is
// not satisfied and queues
function update_completed(item, key) {
  if (!key) return false
  const marker = item.global_store._updater ?? {} // no marker before a first update
  // its entries as delivered (the app's persistence merges the publications: the fields one
  // supplies take precedence, the fields it omits inherit the stored ones, see completion_marker),
  // and the CERTIFIED entries: those of the complete one-ref check that published the
  // certification (one string, kept or replaced whole; an older updater's marker inherits the
  // stored one, which still names only those entries)
  const last_update = marker.last_update ?? {}
  let certified = {}
  try {
    if (marker.certified) certified = JSON.parse(marker.certified).last_update ?? {}
  } catch (e) {} // not this updater's certification: none
  if (Array.isArray(key.commits)) {
    // a push: satisfied when the CERTIFIED entries hold one of its commits (a complete check
    // read every path at one ref, so a path at one of the push's commits means that ref was at
    // the push or later, hence every touched path at the push's version or newer, written if it
    // differed from that tab's copy and current already if not; or master was rewound to that
    // commit, the version then), or when every touched path is, in the entries as delivered, at
    // one of the push's commits for it (the entries of an older updater's marker, whose check
    // read each path at the branch name as it moved, or of a finding cut short by an error, say
    // nothing about the paths they omit, and can hold a stale version of a path beside a newer
    // one; a path a publication omits keeps its stored entry)
    const shas = values(certified)
    const at = path => last_update[path] ?? last_update['/' + path] // an embed's path may keep its slash
    return key.commits.some(sha => shas.includes(sha)) || entries(key.paths).every(([path, ids]) => ids.includes(at(path)))
  }
  // a scan's snapshot: complete only if the marker covers every path at the same commit (a
  // path's later commit elsewhere, or one missing, leaves the entry pending: asked, and its
  // write-time re-check writes nothing if the item caught up meanwhile)
  return entries(key).every(([path, sha]) => last_update[path] == sha)
}

function _on_global_store_change(id, remote) {
  if (!remote) return // not a remote change
  const item = _item(id)
  if (!item.attr?.source) return // not an installed item
  if (!item.name.startsWith('#')) return // not a named item
  // if item is pending update (queued, accepted but not started, or held), check for a remote
  // update of THAT version: each state is matched on its own commit and cancelled alone (a
  // completion of an older accepted version leaves a newer queued entry and its dialog alone)
  let { modified_ids, pending_updates, accepted_updates, held_updates } = _this.store
  // pending_updates/accepted_updates/held_updates do not exist until init_updater runs; a remote
  // store event can arrive before that (the welcome gate defers init after an offline or timed-out
  // welcome, see util/core.js), so read each optionally, as the original done(state) did
  const queued_done = update_completed(item, pending_updates?.[id])
  const accepted_done = update_completed(item, accepted_updates?.[id])
  const held_done = update_completed(item, held_updates?.[id])
  if (!queued_done && !accepted_done && !held_done) return // not pending any updates, or another version
  _this.log(`detected remote update for ${item.name}`)
  if (accepted_done) delete accepted_updates[id]
  if (held_done) delete held_updates[id]
  if (queued_done) {
    // remove item/update from the local queue
    const index = modified_ids.indexOf(item.id)
    if (index >= 0) modified_ids.splice(index, 1)
    delete pending_updates[id]
    // update modal if visible, close if no other updates pending
    if (_this.store.update_modal) {
      _modal_update(_this.store.update_modal, _this.store.ready_text()) // the queue's text, from its one source
      // if no updates pending, close modal
      // closing resolves modal promise as undefined (see await above)
      // closing modal should trigger setting of store.update_modal to null
      if (modified_ids.length == 0) {
        _this.log(`closing update modal since all updates were done remotely`)
        _modal_close(_this.store.update_modal)
      }
    }
  }
}

// returns items that are installed and named (i.e. uniquely labeled)
const installed_named_items = () =>
  _labels((_, ids) => ids.length == 1)
    .map(label => _item(label))
    .filter(item => item.attr?.source)

// decodes base64 w/ unicode character support (unlike plain atob)
// from https://stackoverflow.com/a/30106551
function decodeBase64(str) {
  // bytestream -> percent-encoding -> original string
  return decodeURIComponent(
    atob(str)
      .split('')
      .map(function (c) {
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)
      })
      .join('')
  )
}

// single github client, reused while the token is unchanged
let _github_client, _github_client_token
function github_client(token) {
  if (token != _github_client_token) {
    _github_client_token = token
    _github_client = token ? new Octokit({ auth: token }) : new Octokit()
  }
  return _github_client
}

// spacing between github api calls to stay under secondary (burst) rate limits;
// exceeding them fails calls with opaque network/CORS errors in browsers, since
// the error responses can lack CORS headers, hiding status and Retry-After
let _last_github_call_time = 0
async function pace_github_call() {
  const wait = _last_github_call_time + 400 + 200 * Math.random() - Date.now()
  if (wait > 0) await _delay(wait)
  _last_github_call_time = Date.now()
}

// run the update checks, and when they fail with an error fatal to all items (network, rate
// limit, auth: see is_infra_error) keep them paused-but-pending until they succeed: one pending
// retry at a time, triggered by the connection's return (`online`), the tab shown again, or a
// bounded backoff timer (a GitHub outage clears with no browser event at all); a trigger
// during the spacing after an attempt waits out the spacing (never dropped), a trigger during
// an attempt is honored after it (never lost), a hidden tab waits to be shown, attempts never
// overlap, and a success cancels the timer and the listeners. The first attempt is awaited,
// the retries are not: the caller goes on. `env` is the browser (the tests pass stubs)
const RETRY_SPACING = 30_000 // between attempts (a burst of events runs one)
const RETRY_BACKOFF_MAX = 10 * 60_000 // the timer's cap
const RETRY_TIMER_ATTEMPTS = 8 // attempts before the timer stops (about 45 minutes after an
// immediate failure: 0.5, 1.5, 3.5, 7.5, 15.5, 25.5, 35.5, 45.5 min; an event's attempt counts
// toward it too); events keep retrying after
async function _retry_on_connectivity(
  run,
  { log, warn },
  env = { window, document, now: Date.now, setTimeout: setTimeout.bind(globalThis), clearTimeout: clearTimeout.bind(globalThis) }
) {
  let last_attempt = -Infinity
  let attempts = 0
  let running = false
  let wanted = false // a trigger arrived during an attempt
  let timer = null
  let armed = false
  const clear = () => {
    if (timer != null) env.clearTimeout(timer)
    timer = null
  }
  const disarm = () => {
    clear()
    if (!armed) return
    armed = false
    env.window.removeEventListener('online', trigger)
    env.document.removeEventListener('visibilitychange', trigger)
  }
  const arm = () => {
    if (armed) return
    armed = true
    env.window.addEventListener('online', trigger)
    env.document.addEventListener('visibilitychange', trigger)
  }
  const backoff = () => Math.min(RETRY_SPACING * 2 ** Math.max(0, attempts - 1), RETRY_BACKOFF_MAX)
  const attempt = async first => {
    running = true
    wanted = false
    attempts++
    last_attempt = env.now()
    try {
      if (!first) log('retrying update checks')
      await run(first)
      disarm()
      return true
    } catch (e) {
      warn(`update checks paused (${e}); retrying when the connection returns`)
      return false
    } finally {
      running = false
    }
  }
  const after_failure = () => {
    arm()
    if (wanted) trigger() // a trigger during the attempt: honored now (the spacing applies)
    else if (attempts <= RETRY_TIMER_ATTEMPTS) schedule(backoff())
  }
  const schedule = delay => {
    clear()
    timer = env.setTimeout(() => {
      timer = null
      trigger()
    }, delay)
  }
  function trigger() {
    if (env.document.visibilityState == 'hidden') return // the tab shown again triggers
    if (running) {
      wanted = true
      return
    }
    const wait = last_attempt + RETRY_SPACING - env.now()
    if (wait > 0) {
      schedule(wait) // one pending retry, at the end of the spacing
      return
    }
    clear()
    attempt(false).then(ok => {
      if (!ok) after_failure()
    })
  }
  if (!(await attempt(true))) after_failure()
}

// is error fatal to all subsequent github calls (vs specific to an item)?
// network/CORS failures (usually secondary rate limits) can be status-less
// (plain fetch TypeError), wrapped by Octokit as status 500, or best detected
// by message across browsers ('Failed to fetch' chrome, 'Load failed' safari,
// 'NetworkError ...' firefox); 5xx also covers transient github server errors
const is_infra_error = e =>
  !e?.status ||
  e.status >= 500 ||
  [401, 403, 429].includes(e.status) ||
  /failed to fetch|load failed|networkerror/i.test(e?.message ?? '')

// return auth token for updating items from github
// returns null if no token is available; pass { prompt: false } to suppress the modal prompt
async function github_token(_target, options) {
  // never read, store, or prompt for a token on the isolated shared-page origin
  if (typeof window != 'undefined' && window._shared_origin) return null
  // try in this order (tokens are never stored in or read from item.attr), skipping any token
  // refused with HTTP 401 in this window's memory:
  // local storage (mindpage_github_token, also used by /_update)
  // #updater (_this) global store
  // #pusher global store
  const refused = _this.store?._refused_tokens
  const usable = t => (t && !refused?.has(t) ? t : null)
  let token = usable(localStorage.getItem('mindpage_github_token'))
  if (!token) token = usable((_this._global_store ?? _this.global_store).token)
  if (!token) {
    const pusher = _item('#pusher', { silent: true })
    token = usable((pusher?._global_store ?? pusher?.global_store)?.token)
  }
  // if still missing, prompt user for token and store in local storage (unless suppressed)
  if (!token && options?.prompt !== false) {
    token = await _modal({
      content: `${_this.name} needs your [Personal Access Token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/creating-a-personal-access-token) for updating items from GitHub. Token is required even for public repos to avoid strict rate limits imposed on token-free access by GitHub.`,
      confirm: 'Use Token',
      cancel: 'Cancel',
      input: '',
    })
    if (token) {
      refused?.delete(token)
      localStorage.setItem('mindpage_github_token', token)
    }
  }
  // candidate is published to the synced store only after a GitHub call succeeds (see _github_call)
  return token || null
}

// real HTTP status from an Octokit or fetch error: mind.page's window.fetch throws on non-OK
// responses ({ resp }), which Octokit rewraps as status-500 RequestError with cause = that error
function _github_error_status(e) {
  return e?.cause?.resp?.status ?? e?.resp?.status ?? e?.status ?? null
}

// per-operation wrapper for authenticated GitHub calls: publishes at most once on the first
// accepted call while still the current candidate and the synced store still holds its pre-call
// value (so a late response never overwrites a rotation); on an explicit 401 refusal, remembers
// the token in window memory (so lookups skip it) and clears matching localStorage only (synced
// stores are never deleted; non-401 errors leave everything intact)
function _github_call(token) {
  const shared = typeof window != 'undefined' && window._shared_origin
  const synced = () => (_this._global_store ?? _this.global_store).token
  const current = () => {
    const refused = _this.store?._refused_tokens
    const usable = t => (t && !refused?.has(t) ? t : null)
    const ls = typeof localStorage != 'undefined' ? usable(localStorage.getItem('mindpage_github_token')) : null
    if (ls) return ls
    const own = usable(synced())
    if (own) return own
    const pusher = _item('#pusher', { silent: true })
    return usable((pusher?._global_store ?? pusher?.global_store)?.token)
  }
  const before = shared ? undefined : synced()
  let accepted = false
  return async fn => {
    let result
    try {
      result = await fn()
    } catch (e) {
      if (_github_error_status(e) == 401 && token && !shared) {
        if (_this.store) (_this.store._refused_tokens ??= new Set()).add(token)
        if (typeof localStorage != 'undefined' && localStorage.getItem('mindpage_github_token') === token)
          localStorage.removeItem?.('mindpage_github_token')
      }
      throw e
    }
    if (!accepted) {
      accepted = true
      if (!shared && token && before !== token && synced() === before && current() === token)
        _this.global_store.token = token
    }
    return result
  }
}

// computes github sha, see https://stackoverflow.com/a/39874235
function github_sha(text) {
  const utf8_text = new TextEncoder().encode(text)
  const utf8_prefix = new TextEncoder().encode(`blob ${utf8_text.length}\0`)
  const utf8 = new Uint8Array(utf8_prefix.length + utf8_text.length)
  utf8.set(utf8_prefix)
  utf8.set(utf8_text, utf8_prefix.length)
  return _hash_160_sha1(utf8)
  // const sha_buffer = await crypto.subtle.digest('SHA-1', utf8)
  // return Array.from(new Uint8Array(sha_buffer), b =>
  //   b.toString(16).padStart(2, '0')
  // ).join('')
}

// sources REMOVED from the mind.items repository, by path: an installed copy of a listed path is
// a REMOVAL, never an update (the deletion commit is the path's latest, so listing its commits
// found an "update" whose content fetch failed on every page load), decided in check_updates
// before any token or GitHub call: the on-load scan and /update offer the deletion (the dialog
// names the retired item, the per-item confirm its replacement) and an accepted one deletes the
// item (see update_item). Each entry is the retired item's one-line reason (its tombstone's text).
// A path ADDED BACK to the repository must be dropped from the table: it is consulted before the
// listing, so a listed path's installed copy keeps being offered the deletion instead of updates
const REMOVED_SOURCES = {
  'chat/gemma.md': 'its server (tiny0.duckdns.org) and model (gemma2:27b) are gone; see chat/tiny for the local Ollama chat, chat/next or chat/dsv4 for the llama-server models',
  'chat/native.md': 'renamed to chat/vault (the /vault command)',
  'agent/native.md': 'renamed to agent/vault (the bridge still reads the legacy route)',
  'chat/fable.md': 'folded into the /vault supervisor on 2026-09-10 (see chat/vault)',
  'chat/fable_wt.md': 'folded into the /vault supervisor on 2026-09-10 (see chat/vault)',
  'chat/fable_dev.md': 'folded into the /vault supervisor on 2026-09-10 (see chat/vault)',
  'chat/supervisor.md': 'folded into the /vault supervisor on 2026-09-10 (see chat/vault)',
  'agent/vault/fable.md': 'folded into the /vault supervisor on 2026-09-10 (see agent/vault)',
  'agent/vault/fable_wt.md': 'folded into the /vault supervisor on 2026-09-10 (see agent/vault)',
  'agent/vault/fable_dev.md': 'folded into the /vault supervisor on 2026-09-10 (see agent/vault)',
  'agent/vault/supervisor.md': 'folded into the /vault supervisor on 2026-09-10 (see agent/vault)',
}

// the reason an installed item's source was removed (see REMOVED_SOURCES), or null: the
// repository is matched by name (the removal is part of its history, whatever the owner or
// branch of the install), the path without a slash prefix (as the webhook listener reads it)
const removed_source = attr =>
  (attr?.repo == 'mind.items' && REMOVED_SOURCES[attr.path?.replace(/^\//, '')]) || null

// a COMPLETE finding of check_updates -> the ref every path was read at (its provenance, published
// with the completion marker, see completion_marker and _on_global_store_change)
const checked_at = new WeakMap()

// the completion marker of a finding just written (item.global_store._updater): its entries
// (path -> commit) for every reader, and for a COMPLETE finding of this updater's one-ref check
// its certification, the ref and those entries as ONE string. The app's persistence merges a
// published global store into the stored one field by field (`_.defaultsDeep`: what the
// publication leaves undefined is filled from what was stored, nested objects included), so a
// reader is delivered the entries a publication supplies over the stored ones it omits, and a
// certification published as a separate field beside them would be inherited by a marker that
// omits it (an older updater's, a cut-short finding's) and certify entries it never saw; a
// string is kept or replaced whole, so an inherited certification still names exactly the
// entries of the complete check that published it, and an explicit null is kept too, so a
// cut-short finding revokes the stored certification instead of inheriting it
function completion_marker(updates) {
  const at = checked_at.get(updates)
  return { last_update: updates, certified: at ? JSON.stringify({ at, last_update: updates }) : null }
}

// early refusal before token/network work for an embed-bearing item (stale app runtime or a
// real embed holding an opaque vault-result marker); returns warning string or null if eligible
function _embed_preflight_reason(item) {
  if (!item.attr?.embeds) return null
  const app_grammar = window._grammar
  if (!(app_grammar?.version >= 2))
    return `skipping update check for ${item.name}: app update required (reload)`
  for (const [m, pfx, sfx, body] of item.read().matchAll(/```(\S+):(\S+?)\n(.*?)\n```/gs)) {
    if (!sfx.includes('.')) continue // not path
    if (app_grammar.containsOpaqueMarker(body))
      return `embed ${sfx} in ${item.name} contains a vault result; skipping update check`
  }
  return null
}

// checks for updates to item, returns path->hash object of updates or null
// (or, for a removed source, the one key `removed`: the reason, see REMOVED_SOURCES)
// similar to /_updates command defined in index.svelte in mind.page repo
async function check_updates(item, mark_pushables = false, options = {}) {
  const attr = item.attr
  // guard against non-installed items: without a github source there is
  // nothing to check, and attempting one would throw (null attr) or fire a
  // junk api request (undefined owner/repo -> 404) that burns rate limits
  if (!attr?.source) return null
  const { owner, repo, branch, path } = attr
  const source = `${owner}/${repo}/${branch}`
  // a REMOVED source: a removal (the one key `removed`, the reason, in place of path -> sha
  // entries), decided before any token or GitHub call; the dialog and update_item take it on
  const removed = removed_source(attr)
  if (removed) {
    _this.log(`${item.name} is retired: its source ${source}/${path} was removed (${removed})`)
    return { removed }
  }
  // FRESHNESS: the installed commits captured with the attributes, before any awaited call
  // (the token prompt included); an update or a push landing meanwhile (a manual /update, a
  // push, another tab: the on-load scan runs beside them, only update writes are serialized
  // with it) changes them, and every comparison below would be against the old install: the
  // check then yields nothing (no updates, no pushable mark) and a later check sees the new
  // state. Checked after each awaited call and at the end (a rejected response's path too)
  const installed = () => [item.attr?.sha, ...(item.attr?.embeds?.map(e => e.sha) ?? [])].join(',')
  const installed_at_start = installed()
  const outdated = () => {
    if (installed() == installed_at_start) return false
    _this.debug(`${item.name} changed during its update check; nothing marked`)
    return true
  }
  // _this.log(`checking for updates to ${item.name} from ${source}/${path} ...`)
  // EARLY refusals before token/network work (reviews 152 §2.2, 153 §2, 180 §3.2): shared with
  // /update so neither prompts or touches storage when an embed-bearing item cannot be checked
  const app_grammar = window._grammar
  const preflight = _embed_preflight_reason(item)
  if (preflight) {
    _this.warn(preflight)
    return false
  }
  const token = await github_token(item, options)
  if (!token) {
    _this.warn(
      `unable to check for updates to ${item.name} from ` +
        `${source}/${path} due to missing token` +
        (options?.prompt === false ? ' (not prompting; run /update to enter one)' : '')
    )
    return false
  }
  if (outdated()) return null // (the token prompt is awaited too)
  const github = github_client(token)
  const call = _github_call(token)
  const updates = {} // path->hash object of available updates
  let at = attr.branch // the ref every history query below reads at
  let complete = false // every query answered (a finding cut short by an error is not provenanced)
  try {
    // ONE ref for every history query below: with embeds, the source ref (`attr.branch`: a
    // branch name, or a commit sha for a pinned install, see docs/mind_sync) is resolved to its
    // commit first, through listCommits (which takes either; getBranch takes a name only), and
    // each path's latest commit is then read AT that commit, never at the moving branch name,
    // so a push landing between the main file's query and an embed's is not seen by the later
    // ones: the check finds nothing OF that push (the next check finds it whole) instead of a
    // mixed finding (the main file at the old commit, the embed at the new: installed alone,
    // its completion marker dismissed the other tabs' whole update; review 1 of updater_key,
    // 2026-09-23). A single-path item's one query is consistent by itself: no extra call
    if (attr.embeds?.length) {
      await pace_github_call()
      at = (
        await call(() =>
          github.repos.listCommits({ owner, repo, sha: attr.branch, per_page: 1 })
        )
      )?.data?.[0]?.sha
      if (!at) throw new Error(`no commit at ${source}`)
      if (outdated()) return null
    }
    // check for change to item
    await pace_github_call()
    const {
      data: [{ sha }],
    } = await call(() =>
      github.repos.listCommits({
        ...attr,
        sha: at,
        per_page: 1,
      })
    )
    if (outdated()) return null
    // _this.debug(`listCommits returned sha ${sha} for ${path}`)
    if (sha != attr.sha) updates[path] = sha
    if (mark_pushables) {
      // compare item text sha to last update/install
      await pace_github_call()
      const {
        data: { files },
      } = await call(() => github.repos.getCommit({ ...attr, ref: attr.sha }))
      if (outdated()) return null
      const file_sha = files.find(f => f.filename == path)?.sha
      let text = item.text
      // PRE-UNDO concurrent-marker scan (review 153 §2): a real-embed candidate that
      // ARRIVED during the awaited getCommit would be dropped by the undo below, so
      // _vault_edit would throw its postcondition error before the explicit fill scan --
      // and the generic catch could then return the already-recorded update. three
      // deliberate scans mark three distinct race boundaries: entry state (top),
      // this awaited-arrival boundary, and the update_item capture-time fill.
      if (attr.embeds)
        for (const [m2, pfx2, sfx2, body2] of item.read().matchAll(/```(\S+):(\S+?)\n(.*?)\n```/gs)) {
          if (!sfx2.includes('.')) continue // not path
          if (app_grammar.containsOpaqueMarker(body2)) {
            _this.warn(`embed ${sfx2} in ${item.name} contains a vault result; skipping update check`)
            return false
          }
        }
      // undo embeds based on original bodies in attr.embeds[].body -- over the GRAMMAR
      // VIEW, restoring raw vault_result envelopes (review 149 §2)
      if (attr.embeds) {
        const undo = grammar =>
          grammar.replace(/```(\S+):(\S+?)\n(.*?)\n```/gs, (m, pfx, sfx, body) => {
            if (!sfx.includes('.')) return m // not path
            const path = resolve_embed_path(sfx, attr)
            body = item.attr.embeds.find(e => e.path == path)?.body
            if (!defined(body))
              _this.fatal(`missing body for embed ${item.name}:${path}`, str(item.attr))
            return '```' + pfx + ':' + sfx + '\n' + body + '\n```'
          })
        // FAIL CLOSED on a stale runtime (review 150 §2.4): raw undo would parse and
        // mutate candidate bytes; skip the pushable comparison until this tab reloads
        if (!(app_grammar?.version >= 2)) {
          _this.warn(`skipping pushable check for ${item.name}: app update required (reload)`)
          return false // no update information; nothing marked
        }
        text = app_grammar.edit(text, undo)
      }
      if (file_sha != github_sha(text)) {
        _this.warn(`${item.name} is inconsistent with source ${source}/${path}`)
        item.pushable = true // mark pushable until pushed to source
      }
    }

    // check for changes to embeds
    if (attr.embeds) {
      // if we are marking pushables, we need to extract embed text from item
      let embed_text = {}
      if (mark_pushables) {
        // over the GRAMMAR VIEW (review 150 §2.2): a candidate-body `type:path.ext`
        // block must not feed sha comparison or mark the item pushable. a REAL embed
        // whose body holds a vault result is refused outright (review 151 §2.2): its
        // marker-domain sha is meaningless and the item cannot be pushed or updated
        for (let [m, pfx, sfx, body] of item.read().matchAll(/```(\S+):(\S+?)\n(.*?)\n```/gs)) {
          if (!sfx.includes('.')) continue // not path
          if (app_grammar.containsOpaqueMarker(body)) {
            _this.warn(`embed ${sfx} in ${item.name} contains a vault result; skipping update check`)
            return false
          }
          const path = resolve_embed_path(sfx, attr)
          embed_text[path] = body
        }
      }

      for (const embed of attr.embeds) {
        // NOTE: there may be no commit/sha for new embeds
        await pace_github_call()
        const sha = (
          await call(() =>
            github.repos.listCommits({
              ...attr,
              path: embed.path,
              sha: at,
              per_page: 1,
            })
          )
        )?.data[0]?.sha
        if (outdated()) return null
        // _this.debug(`listCommits returned sha ${sha} for ${embed.path}`)
        if (sha && sha != embed.sha) updates[embed.path] = sha

        if (mark_pushables) {
          if (!embed.sha) {
            // new embed
            item.pushable = true // mark pushable until pushed to source
          } else {
            // compare embed text sha to last update/install
            await pace_github_call()
            const {
              data: { files },
            } = await call(() =>
              github.repos.getCommit({ ...attr, ref: embed.sha })
            )
            if (outdated()) return null
            const file_sha = files.find(f => f.filename == embed.path)?.sha
            if (file_sha != github_sha(embed_text[embed.path])) {
              _this.warn(
                `embed ${item.name}:${embed.path} is inconsistent with ` +
                  `source ${source}/${embed.path} and requires manual ` +
                  `/push or /_update`
              )
              item.pushable = true // mark pushable until pushed to source
            }
          }
        }
      }
    }
    complete = true
  } catch (e) {
    // rethrow errors fatal to all items so callers can stop instead of
    // failing (and logging an error for) every remaining item
    if (is_infra_error(e)) throw e
    _this.error(`failed to check for updates to ${item.name}: ` + e)
  }
  if (outdated()) return null // a stale finding accumulated before a rejected response too
  if (empty(updates)) {
    // _this.log(`no updates to ${item.name} from ${source}/${path}`)
    return null
  } else {
    _this.log(
      `found ${size(updates)} updates to ${item.name} from ` +
        `${source} at paths: ${keys(updates).join(', ')}`
    )
  }
  if (complete) checked_at.set(updates, at) // the marker's provenance (a cut-short finding has none)
  return updates
}

// resolves embed path relative to container item (attr) path
function resolve_embed_path(path, attr) {
  if (path.startsWith('/') || !attr.path.includes('/', 1)) return path
  return attr.path.substr(0, attr.path.lastIndexOf('/')) + '/' + path
}

// updates item from github source
// applies specific updates (path->sha map) returned by check_updates
// similar to /_update command defined in index.svelte in mind.page repo
// allows item to be renamed with a warning to console
// returns true iff the update fully completed; a false return can follow an ACCEPTED
// write when post-write housekeeping fails -- the text/metadata and the once-per-accepted-
// write global_store._updater marker are then retained (published only at acceptance,
// never up front, so pre-write failures need no marker restoration)
async function update_item(item, updates, options = {}) {
  // the _updater.last_update marker is published once per ACCEPTED write (review 144
  // SS3, wording per 146 SS5: acceptance is the synchronous writer result -- the queued
  // save settles later): publishing it up front made it durable and visible to other
  // tabs while the overwrite modal was still open -- _on_global_store_change consumes
  // it as an applied remote update and deletes its own pending entry, which no local
  // restore can recreate. later post-write housekeeping errors must not revoke it.
  const fail_update = why => {
    _this.warn(why)
    return false
  }

  const start = Date.now()
  const attr = item.attr
  const { owner, repo, branch, path } = attr
  const source = `${owner}/${repo}/${branch}`
  // a REMOVED source (see REMOVED_SOURCES): the deletion offered in place of an update, no token
  // or GitHub call, confirmed per item (the on-load dialog named it among the batch; /update
  // asks here alone); Keep, or the app refusing the deletion (a shared view), is no failure; the
  // app's /_undelete restores a deleted copy in-session only and under a NEW id, so a restored
  // copy is offered the removal again at the next load
  if (updates.removed) {
    const confirmed = await _modal({
      content: `Delete ${item.name}? Its source ${source}/${path} was removed: ${updates.removed}`,
      confirm: 'Delete',
      cancel: 'Keep',
      background: 'cancel',
    })
    if (!confirmed)
      return fail_update(`${item.name} kept (its source ${source}/${path} was removed: ${updates.removed})`)
    // a failing deletion stays per item: this branch runs outside the try below, whose catch
    // rethrows the errors fatal to all items, and an exception here would stop the batch
    let deleted
    try {
      deleted = item.delete(false /* confirmed above */)
    } catch (e) {
      return fail_update(`deletion of retired ${item.name} failed: ${e}`)
    }
    if (deleted !== true) return fail_update(`deletion of retired ${item.name} refused by the app`)
    _this.log(`deleted retired ${item.name} (its source ${source}/${path} was removed: ${updates.removed})`)
    return true
  }
  // pre-call CAPABILITY FENCE (review 146 SS3): only the new app runtime's writer
  // reports boolean acceptance. a stale runtime performs side effects (zwsp
  // normalization, time bump, queued item/history saves) BEFORE any result could be
  // inspected, so it must not be called at all -- fail closed until this tab reloads
  // into the new app. mind.items can therefore publish independently of app activation.
  const app_grammar = window._grammar
  if (item.write_accepts !== true || !(app_grammar?.version >= 2))
    return fail_update(
      `update requires app reload for ${item.name} (writer acceptance or vault edit capability missing)`
    )
  // EARLY real-embed marker preflight (review 152 §2.2): a REAL embed whose grammar-view
  // body holds a vault result refuses the update BEFORE token acquisition, repository
  // fetches, or dependency installation can side-effect; the late fill check remains to
  // catch a concurrent edit landing during the awaited work
  if (attr.embeds)
    for (const [m, pfx, sfx, body] of item.read().matchAll(/```(\S+):(\S+?)\n(.*?)\n```/gs)) {
      if (!sfx.includes('.')) continue // not path
      if (app_grammar.containsOpaqueMarker(body))
        return fail_update(`embed ${sfx} in ${item.name} contains a vault result; cannot update`)
    }
  const token = await github_token(item, options)
  if (!token)
    return fail_update(
      `update cancelled for ${item.name} from ${source}/${path} due to missing token` +
        (options?.prompt === false ? ' (not prompting; run /update to enter one)' : '')
    )
  const github = github_client(token)
  const call = _github_call(token)
  _this.log(`updating ${item.name} from ${source}/${path} ...`)
  try {
    // compute updated text, reusing existing text if no updates
    // note retrieved text is pre-embed, existing text is post-embed
    let sha, text
    let text_is_current = false // else-branch: text is the current item, not the trusted repo file
    let grammar_text // the current item's (undone) grammar view, for masked path discovery
    if (updates[path]) {
      sha = updates[path]
      await pace_github_call()
      text = decodeBase64(
        (
          await call(() =>
            github.repos.getContent({
              owner,
              repo,
              ref: sha, // content in latest commit
              path,
            })
          )
        )?.data?.content ?? ''
      )

      // disallow renames during auto-updates
      const parsed_label = _parse_label(text)
      if (parsed_label != item.name) {
        throw new Error(
          `parsed label '${parsed_label}' does not match current name ` +
            `${item.name} for auto-update from ${source}/${path}; ` +
            `renaming updates can break dependencies and ` +
            `require manual /_update`
        )
      }
    } else {
      sha = attr.sha
      text = item.text
      // CURRENT-ITEM branch (review 150 §2.2): all further parsing of `text` must be
      // over the grammar view -- a candidate can carry fake `type:path.ext` blocks.
      // (the fetched-repository branch above is the trusted-owner raw carveout)
      text_is_current = true
      // undo embeds based on original bodies in attr.embeds[].body (necessary since we
      // update attr.embeds[] w/ orig bodies below) -- over the GRAMMAR VIEW; the undone
      // grammar is captured for the path discovery below (candidates masked)
      if (attr.embeds) {
        const undo = grammar =>
          grammar.replace(/```(\S+):(\S+?)\n(.*?)\n```/gs, (m, pfx, sfx, body) => {
            if (!sfx.includes('.')) return m // not path
            const path = resolve_embed_path(sfx, attr)
            body = item.attr.embeds.find(e => e.path == path).body
            return '```' + pfx + ':' + sfx + '\n' + body + '\n```'
          })
        text = app_grammar.edit(item.text, grammar => (grammar_text = undo(grammar)))
      } else {
        app_grammar.edit(item.text, grammar => (grammar_text = grammar)) // capture only
      }
    }

    // install missing dependencies based on updated text
    // all tags (not just hidden tags) are considered dependencies
    // dependency paths MUST match the (resolved) hidden tags
    // confirmation is required to prevent installs at multiple tabs/devices
    // dependencies are rechecked and update is checked and restarted as needed
    // this must be done before any changes to attr (e.g. attr.sha) below
    if (updates[path]) {
      const label = _parse_label(text)
      if (label) {
        const deps = _resolve_tags(
          label,
          _parse_tags(text).all.filter(t => t != label && !_special_tag(t))
        )
        let missing_deps = deps.filter(dep => !_exists(dep))
        // close the runtime autodep edge (see install_deps in the mind.page repo): once no
        // TEXT dependencies are missing — so the decision sees post-dependency local state,
        // matching the app's two-phase install order (the restart below re-enters here after
        // text deps install) — ask the app for the label-prefix parent that belongs in this
        // item's closure; a missing parent rides the same confirm/install/restart flow below.
        // guarded so stale app clients without the seam keep the old text-tags-only behavior
        if (empty(missing_deps) && typeof _autodep_parent == 'function') {
          // main getContent already accepted the token above, so call() handles 401 without re-publishing
          const parent = await call(() =>
            _autodep_parent({ label, text, owner, repo, branch, path, token })
          )
          if (parent && !_exists(parent)) {
            deps.push(parent) // installed by the deps loop below
            missing_deps = [parent]
          }
        }
        if (missing_deps.length) {
          _this.log(
            `confirming installation of ${missing_deps.length}` +
              ` missing dependencies (${missing_deps.join(', ')})` +
              ` to continue updating ${item.name} from ${source}/${path} ...`
          )
          const confirmed = await _modal({
            content:
              `${_this.name} needs to install ${missing_deps.length}` +
              ` missing dependencies (${missing_deps.join(', ')})` +
              ` to continue updating ${item.name} from ${source}/${path} ...`,
            confirm: 'Continue',
            cancel: 'Cancel',
          })
          if (!confirmed) {
            _this.warn(
              `update cancelled for ${item.name} from ` +
                `${source}/${path} due to missing dependencies`
            )
            return false
          }
          for (let dep of deps) {
            if (_exists(dep)) {
              if (!_exists(dep, false /*allow_multiple*/))
                _this.warn(`invalid (ambiguous) dependency ${dep} for ${label}`)
              continue
            }
            _this.log(`installing dependency ${dep} for ${label} ...`)
            const dep_path = dep.slice(1) // path assumed same as tag
            if (!dep_path || dep_path.startsWith('/'))
              throw new Error(`invalid dependency path: ${dep_path}`)
            const command = `/_install ${dep_path} ${repo} ${branch} ${owner} <- ${label}`
            // pass the token in memory so it never enters command text, history, or localStorage
            const install = MindBox.create(command, { install_token: token }) // trigger install
            if (!is_promise(install))
              throw new Error(`invalid return from /_install command`)
            const item = await install
            if (!item)
              throw new Error(
                `failed to install dependency ${dep} for ${label}`
              )
            // name/path consistency should be enforced by _install for dependency
            if (lower(item.name) != lower(dep))
              throw new Error(
                `invalid name ${item.name} for installed ` +
                  `dependency ${dep} of ${label}`
              )
            _this.log(`installed dependency ${dep} for ${label}`)
          }
          // trigger another update (recursively) if still needed
          // skip if already in queue for another update
          const updates = await check_updates(item, false, options)
          if (updates && !_this.store.modified_ids.includes(item.id)) {
            _this.log(
              `update restarted for ${item.name} from ` +
                `${source}/${path} after dependencies installed`
            )
            return await update_item(item, updates, options)
          } else {
            _this.log(
              `update no longer needed for ${item.name} from ` +
                `${source}/${path} after dependencies installed`
            )
            return true // updated
          }
        }
      }
    }

    // NOTE: attr.sha is assigned AFTER the pushable-overwrite confirm below
    // (2026-08-30): assigning here mutated the live attr before a possible Cancel, and any
    // later attr save (e.g. the pusher marking the item pushable) then persisted the NEW sha
    // with the OLD text -- a stuck item the updater considers current and the pusher considers
    // locally modified, unable to self-heal

    // extract existing embed text from current item text
    // to avoid retrieving text for embeds w/o updates
    let embed_text = {}
    if (attr.embeds) {
      // over the GRAMMAR VIEW (review 149 §2): a candidate-nested `type:path.ext` block
      // must not be extracted as an embed of the current item. REFUSE a marker-bearing
      // REAL embed body (review 151 §2.2, same policy as pusher): embed_text is a side
      // channel later spliced verbatim into the fetched main text and persisted --
      // restoration never applies to captured values, so a candidate inside a real
      // embed would ship as a literal marker
      for (let [m, pfx, sfx, body] of item.read().matchAll(/```(\S+):(\S+?)\n(.*?)\n```/gs)) {
        if (!sfx.includes('.')) continue // not path
        if (app_grammar.containsOpaqueMarker(body))
          return fail_update(`embed ${sfx} in ${item.name} contains a vault result; cannot update`)
        const path = resolve_embed_path(sfx, attr)
        embed_text[path] = body
      }
    }

    // extract embed paths from updated text -- for the current-item branch over its
    // UNDONE GRAMMAR (candidates masked, review 150 §2.2); the fetched repository file
    // is trusted-owner raw. number of embeds can change here if item text is updated.
    let embeds = []
    const discovery_text = text_is_current ? grammar_text : text
    for (let [m, sfx, body] of discovery_text.matchAll(/```\S+:(\S+?)\n(.*?)\n```/gs))
      if (sfx.includes('.')) embeds.push(resolve_embed_path(sfx, attr))

    // build the NEXT embeds array in LOCAL objects (2026-08-30): mutating live attr
    // across the awaited github calls left partial embed metadata behind on a later
    // Cancel/error -- the same stuck class as the main-file sha bug (new embed sha over
    // old inlined text). the live attr commits atomically after the confirm below.
    const prev_embeds = attr.embeds
    let next_embeds = null // start w/ null = no embeds
    for (let path of uniq(embeds)) {
      try {
        // start w/ sha of existing embed, or undefined if missing
        let sha = prev_embeds?.find(e => e.path == path)?.sha
        if (!sha /* new embed*/ || updates[path] /* updated */) {
          sha = updates[path]
          await pace_github_call()
          embed_text[path] = decodeBase64(
            (
              await call(() =>
                github.repos.getContent({
                  owner,
                  repo,
                  ref: sha, // content in latest commit
                  path,
                })
              )
            )?.data?.content ?? ''
          )
        }
        next_embeds = (next_embeds ?? []).concat({ path, sha })
      } catch (e) {
        const error = new Error(`failed to embed '${path}': ${e}`)
        error.status = e?.status // preserve for is_infra_error classification
        throw error
      }
    }

    // replace embed block body with (updated) embed text -- through the edit seam for
    // the current-item branch so a candidate's exact source is never mutated
    const replace_embeds = target =>
      target.replace(/```(\S+):(\S+?)\n(.*?)\n```/gs, (m, pfx, sfx, body) => {
        if (!sfx.includes('.')) return m // not path
        const path = resolve_embed_path(sfx, attr)
        // store original body in next_embeds (committed to attr after the confirm)
        // only last body is retained for multiple embeds of same path
        next_embeds.find(e => e.path == path).body = body
        return '```' + pfx + ':' + sfx + '\n' + embed_text[path] + '\n```'
      })
    text = text_is_current ? app_grammar.edit(text, replace_embeds) : replace_embeds(text)

    // confirm if updating "pushable" item w/ unpushed changes
    if (item.pushable && item.text != text) {
      _this.log(
        `confirming overwrite of unpushed changes ` +
          `to continue updating ${item.name} from ${source}/${path} ...`
      )
      const overwrite = await _modal({
        content: `Overwrite unpushed changes in ${item.name}?`,
        confirm: 'Overwrite',
        cancel: 'Cancel',
        background: 'cancel',
      })
      if (!overwrite)
        return fail_update(
          `update cancelled for ${item.name} from ${source}/${path} due to unpushed changes`
        )
    }

    // COMMIT the staged metadata, to be saved on item.write below (and consulted by
    // the post-write check_updates); mutated only after the last cancel surface above
    // NOTE: attr is generally considered read-only and permanent; this is a rare exception and it works because it does not affect rendering/ranking so it does not require special handling during firestore sync
    const prev_sha = attr.sha
    attr.sha = sha // new commit sha
    attr.embeds = next_embeds

    // write new text to item (also triggers save of modified attributes)
    // note item text/deephash may be unchanged
    //   (e.g. if the update was triggered by a push from the same item)
    // log warning if auto-update changed item name (should not happen)
    const prev_name = item.name
    // the writer itself can still REFUSE (read-only mode; the large-write prompt being
    // cancelled) -- and text EQUALITY is no success signal for legitimate same-text
    // updates -- so use write()'s explicit acceptance result (review 144 SS4). a refusal
    // rolls the staged metadata back; once accepted, the write is COMMITTED, the marker
    // publishes exactly once, and no later housekeeping error rolls anything back.
    let write_committed = false
    try {
      // the capability fence above guarantees the boolean acceptance contract, so
      // === true is the only success rule (review 146 SS3: no legacy inference -- an
      // old writer's own synchronous transforms, e.g. zwsp normalization, made every
      // post-call predicate unsound)
      write_committed = item.write(text, '') === true
    } finally {
      if (!write_committed) {
        attr.sha = prev_sha
        attr.embeds = prev_embeds
      }
    }
    if (!write_committed)
      return fail_update(
        `update write refused for ${item.name} from ${source}/${path} (read-only or cancelled)`
      )
    // published ONCE, at success (see completion_marker: a complete finding certified, the
    // other tabs dismiss a pushed update on it by one commit, else path by path)
    item.global_store._updater = completion_marker(updates)
    if (item.name != prev_name)
      _this.warn(
        `renaming update for ${item.name} (was ${prev_name})` +
          ` from ${source}/${path}`
      )

    // invoke _on_update() on item if defined as function
    if (item.read().includes('_on_update')) {
      try {
        _item(item.id).eval(
          `if (typeof _on_update == 'function') ` +
            `_on_update(_item('${item.id}'))`,
          {
            trigger: 'updater',
          }
        )
      } catch (e) {} // already logged, just continue
    }

    // clear pushable flag to resume auto-side-push to source
    // also perform another update check with mark_pushables=true
    // this can detect a partial push/update where item remains pushable
    item.pushable = false
    updates = await check_updates(item, true /* mark_pushables */, options)
    if (item.pushable) {
      _this.warn(
        `update for ${item.name} from ${source}/${path} ` +
          `left unpushed changes; likely partial push/update`
      )
    }
    if (updates && !_this.store.modified_ids.includes(item.id)) {
      _this.warn(
        `additional updates found for ${item.name} from ` +
          `${source}/${path}; performing another update recursively ...`
      )
      return await update_item(item, updates, options)
    }

    _this.log(
      `updated ${item.name} from ${source}/${path} ` +
        `in ${Date.now() - start}ms`
    )
    return true
  } catch (e) {
    // no marker handling here: the marker publishes only at success (above), so a
    // pre-success failure never wrote it and a post-success failure must not revoke it
    // rethrow errors fatal to all items so callers can stop instead of
    // failing (and logging an error for) every remaining item
    if (is_infra_error(e)) throw e
    _this.error(`update failed for ${item.name} from ${source}/${path}: ${e}`)
    return false
  }
}

// => /edit item [editor=github]
// opens `item` for editing in `editor`
// | `item`   | item `#name` or id
// | `editor` | `github` (default), `vscode`, or `mindpage`
async function _on_command_edit(args, name, editor = 'github') {
  if (!name) {
    alert(`usage: /edit item [editor=github]`)
    return '/edit '
  }
  const item = _item(name)
  if (!item) {
    alert(`/edit: ${name} missing or ambiguous`)
    return `/edit ${args}`
  }
  if (!item.attr?.source) {
    alert(`/edit: ${name} not an installed item`)
    return `/edit ${args}`
  }
  const { owner, repo, branch, path } = item.attr
  if (editor == 'github') {
    window.open(`https://github.com/${owner}/${repo}/edit/${branch}/${path}`)
  } else if (editor == 'vscode') {
    window.open(`https://github.dev/${owner}/${repo}/blob/${branch}/${path}`)
  } else if (editor == 'mindpage') {
    item.editable = true // make it editable (if not already)
    // edit item ...
    _update_dom().then(() => {
      const container = item.elem?.querySelector('.container')
      container?.dispatchEvent(new Event('mousedown'))
      container?.dispatchEvent(new Event('click'))
      // focus on editor textarea ...
      _update_dom().then(() => container?.querySelector('textarea')?.focus())
    })
    return item.name // focus on item
  } else {
    alert(`/edit: unknown editor '${editor}'`)
    return `/edit ${args}`
  }
}

// => /update [items]
// update installed items
// `items` can be specific `#label` or id
// paced against github (secondary) rate limits
// stops (w/ report) on errors fatal to all items, e.g. rate limits
// can be cancelled via progress modal
async function _on_command_update(label) {
  let modal // modal promise if open
  let cancelled = false // set on cancel via progress modal button
  try {
    // update installed items only: non-installed items have no github source
    // (attr.source), so checking them just fails (and logs an error) per item
    let items = label ? _items(label) : installed_named_items()
    const skipped = items.filter(item => !item.attr?.source)
    items = items.filter(item => item.attr?.source)
    if (label && skipped.length)
      _this.warn(
        `/update skipping non-installed item${skipped.length > 1 ? 's' : ''}: ` +
          skipped.map(item => item.name).join(', ')
      )
    const s = items.length > 1 ? 's' : ''
    if (items.length == 0) {
      alert(`/update: no installed items${label ? ` matching ${label}` : ''}`)
      return label ? '/update ' + label : '/update'
    }
    await (_this.store._update = Promise.allSettled([
      _this.store._update,
      _item('#pusher', { silent: true })?.store._push,
    ]).then(async () => {
      // serialize FIRST so any in-flight check/update/push settles (including a 401 clearing
      // localStorage), then check eligibility via the same preflight as check_updates before
      // prompting, and open the progress modal lazily only after credentials are ready
      const needs_token = items.some(
        item => !removed_source(item.attr) && !_embed_preflight_reason(item)
      )
      if (needs_token && !(await github_token())) {
        _this.warn(`/update cancelled due to missing token`)
        return
      }
      const open_progress = text => {
        if (modal) {
          _modal_update(modal, { content: text })
          return
        }
        modal = _modal({
          content: text,
          cancel: 'Cancel',
          background: 'block',
        })
        // modal resolves early only via its cancel button (see final confirm below); clear `modal`
        // immediately so neither _modal_update nor finally's _modal_close touches a closed promise
        modal.then(() => {
          cancelled = true
          modal = null
        })
      }
      let updated = 0
      const stop_missing_token = async (i, item) => {
        const msg =
          `Update stopped at ${i + 1}/${items.length} (${item.name}) ` +
          `after updating ${updated} item${updated == 1 ? '' : 's'}: ` +
          `missing GitHub token — run /update again to enter one`
        _this.warn(msg)
        if (modal) {
          await _modal_update(modal, {
            content: msg,
            confirm: 'OK',
            background: 'confirm',
          })
          modal = null // closed by await
        } else {
          alert(msg)
        }
      }
      for (const [i, item] of items.entries()) {
        if (cancelled) {
          _this.warn(`/update cancelled at ${item.name}`)
          alert(
            `/update cancelled at ${i}/${items.length}; ` +
              `updated ${updated} item${updated == 1 ? '' : 's'}`
          )
          return
        }
        const retired = Boolean(removed_source(item.attr))
        if (!retired && _embed_preflight_reason(item)) {
          await check_updates(item, false, { prompt: false })
          continue
        }
        if (!retired && !(await github_token(item, { prompt: false }))) {
          await stop_missing_token(i, item)
          return
        }
        open_progress(`Updating ${i + 1}/${items.length} (${item.name}) ...`)
        try {
          // never prompt behind an open progress modal: pass { prompt: false } through
          const updates = await check_updates(item, false, { prompt: false })
          if (cancelled) continue
          if (updates === false && !retired && !_embed_preflight_reason(item) && !(await github_token(item, { prompt: false }))) {
            await stop_missing_token(i, item)
            return
          }
          if (updates) {
            const ok = await update_item(item, updates, { prompt: false })
            if (ok) updated++
            else if (!cancelled && !retired && !(await github_token(item, { prompt: false }))) {
              await stop_missing_token(i, item)
              return
            }
          }
        } catch (e) {
          // stop and report: error is fatal to all items (see is_infra_error),
          // so continuing would just fail (and log an error) for every item;
          // network/CORS failures are usually github secondary rate limits,
          // whose error responses lack CORS headers (hiding status/Retry-After)
          const network = !e?.status || /failed to fetch|load failed|networkerror/i.test(e?.message ?? '')
          const hint = network || e?.status == 403 || e?.status == 429
            ? ' — likely github rate limit, wait a minute and retry'
            : ''
          _this.error(`/update stopped at ${item.name}: ${e}`)
          const msg =
            `Update stopped at ${i + 1}/${items.length} (${item.name}) ` +
            `after updating ${updated} item${updated == 1 ? '' : 's'}: ${e}${hint}`
          if (modal) {
            await _modal_update(modal, {
              content: msg,
              confirm: 'OK',
              background: 'confirm',
            })
            modal = null // closed by await
          } else {
            alert(msg)
          }
          return
        }
      }
      if (cancelled) {
        _this.warn(`/update cancelled after ${items.length} item${s}`)
        alert(
          `/update cancelled at ${items.length}/${items.length}; ` +
            `updated ${updated} item${updated == 1 ? '' : 's'}`
        )
        return
      }
      if (modal) {
        await _modal_update(modal, {
          content: `Updated ${updated} of ${items.length} item${s}`,
          confirm: 'OK',
          background: 'confirm',
        })
        modal = null // closed by await
      } else {
        alert(`Updated ${updated} of ${items.length} item${s}`)
      }
    }))
  } finally {
    if (modal) _modal_close(modal) // close if left open
  }
}
