// WELCOME GATING (2026-09-07 stale-cache reversion): the verification compares each item's text
// with the mirror, so it must see the server's texts, never a returning device's cache-served
// (stale) ones — verifying those marked every item edited elsewhere pushable (jarring) and,
// while a mark still saved the item, wrote the stale text over the newer revision. see
// when_server_confirmed in util/core.js
function _on_welcome() {
  return when_server_confirmed(_this, 'init_pusher', init_pusher)
}

async function init_pusher() {
  _this.store.items = {} // init first, in case there are errors below
  _this.store.external_base = false // the base is verified item by item below (see push_item)
  _this.store.verified = {} // item files verified at master since the last external adoption

  // look up push destination from global store, or from user prompt
  // if destination is missing, cancel init (i.e. disable) with warning
  const dest =
    _this.global_store.dest ||
    (_this.global_store.dest = await _modal({
      content: `${_this.name} needs the name of your _private_ GitHub repo to push your items to. Please enter in \`<owner>/<repo>\` format, e.g. \`olcan/mind.page\`.`,
      confirm: 'Use Repo',
      cancel: 'Disable',
      input: '',
    }))
  if (!dest) {
    _this.warn(`disabled due to missing destination`)
    return
  }
  // if destination is invalid, clear global store and try again or disable
  const [owner, repo] = dest.split('/')
  if (!owner || !repo) {
    _this.error(`invalid destination '${dest}'`)
    delete _this.global_store.dest
    const try_again = await _modal({
      content: `${_this.name}: invalid repo name \`${dest}\`. Should be in \`<owner>/<repo>\` format, e.g. \`olcan/mind.page\`.`,
      confirm: 'Try Again',
      cancel: 'Disable',
    })
    if (try_again) {
      _this.log(`trying again ...`)
      setTimeout(init_pusher)
    } else {
      _this.warn(`disabled due to missing destination`)
    }
    return
  }
  // fetch github token from global store, or from user prompt
  // if token is missing, cancel init (i.e. disable) with warning
  const token =
    _this.global_store.token ||
    (_this.global_store.token = await _modal({
      content: `${_this.name} needs your [Personal Access Token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/creating-a-personal-access-token) to push items to your private repo ${dest}.`,
      confirm: 'Use Token',
      cancel: 'Disable',
      input: '',
    }))
  if (!token) {
    _this.warn(`disabled due to missing token`)
    return
  }

  // initialize pusher
  // mask token in logs (which may end up in screenshots); show only its prefix and last 4 chars
  _this.log(`initializing for repo ${dest}, token ${token.slice(0, 4)}…${token.slice(-4)} ...`)
  const github = (_this.store.github = new Octokit({
    auth: token,
    request: { fetch: octokit_fetch },
  }))

  // retrieve repo tree (not limited to 1000 files unlike getContent)
  // we store commit_sha and tree_sha in global_store for efficiency
  let start = Date.now()
  const resp = await github.repos.getBranch({
    owner,
    repo,
    branch: 'master',
  })
  const commit_sha = resp.data.commit?.sha
  const tree_sha = resp.data.commit?.commit?.tree?.sha
  if (!commit_sha || !tree_sha) {
    _this.error(
      `disabled due to empty repo ${dest}; ` +
        `${_this.name} does not do "root" commits for safety; ` +
        `try reloading after committing a file (e.g. README.md)`
    )
    delete _this.store.github // clean up since disabled
    return
  }
  _this.global_store.commit_sha = commit_sha
  _this.global_store.tree_sha = tree_sha
  const {
    data: { tree },
  } = await github.git.getTree({
    owner,
    repo,
    tree_sha,
    recursive: true,
  })
  const path_sha = new Map(tree.map(n => [n.path, n.sha]))
  _this.log(
    `retrieved tree (${path_sha.size} nodes) in ${Date.now() - start}ms`
  )

  // init (fill) store.items
  start = Date.now()
  let pushed_items_found = false
  for (let item of _items()) {
    if (!item.saved_id) {
      _this.warn('skipped unsaved item')
      continue
    }
    const path = `items/${item.saved_id}.md`
    const remote_sha = path_sha.get(path)
    const sha = github_sha(item.text)
    // also record session id (for deletions, see _on_item_change) and pushed name (for renames)
    const name = path_sha.has(symlink_path(item.name)) ? item.name : undefined
    _this.store.items[item.saved_id] = { id: item.id, sha, remote_sha, name }
    if (remote_sha) pushed_items_found = true
  }

  // report inconsistent/missing items
  // mark inconsistent items pushable
  // also mark missing items pushable, unless ALL are missing
  // NOTE: side-push inconsistencies for installed items are checked by #updater
  let count = 0
  let names = []
  let pushables = new Set()
  for (let [id, { sha, remote_sha }] of Object.entries(_this.store.items)) {
    const item = _item(id)
    if (sha == remote_sha) continue // item good for auto-push
    // mark "pushable" if inconsistent or missing (and not all missing)
    if (remote_sha || pushed_items_found) pushables.add(id)
    if (names.length < 10) names.push(item.name)
    count++
  }
  // mark pushable items
  // fetch latest remote_sha using list/getCommit before marking
  // (getTree is more scalable but can take time to reflect recent commits)
  for (let id of pushables) {
    const item = _item(id)
    const state = _this.store.items[id]
    // recompute remote_sha using latest commit for path
    const start = Date.now()
    let remote_sha
    const dest = { owner, repo, path: `items/${id}.md`, branch: 'master' }
    const {
      data: [commit],
    } = await github.repos.listCommits({ ...dest, per_page: 1 })
    if (commit) {
      _this.log(`latest commit for ${item.name} is ${commit.sha}`)
      const {
        data: { files },
      } = await github.repos.getCommit({ ...dest, ref: commit.sha })
      remote_sha = files.find(f => f.filename == dest.path)?.sha
    }
    const sha = github_sha(item.text)
    _this.log(`fetched remote_sha for ${item.name} in ${Date.now() - start} ms`)
    // fix stored remote_sha if inconsistent
    if (state.remote_sha != remote_sha) {
      state.remote_sha = remote_sha
      _this.warn(`fixed inconsistent remote_sha for ${item.name}`)
    }
    if (state.sha != remote_sha) {
      item.pushable = true
      _this.warn(
        `marked ${item.name} pushable as sha ` +
          `${state.sha} != remote_sha ${remote_sha}`
      )
    } else {
      item.pushable = false
      _.pull(names, item.name)
      count--
    }
  }
  // clear any unnecessary pushable flags
  for (let item of _items()) {
    if (item.pushable && !pushables.has(item.saved_id)) item.pushable = false
  }
  if (count)
    _this.warn(
      `${count} items inconsistent or missing in ${dest} and require manual` +
        ` /push or /pull; most recent ${names.length} are: ` +
        `${names.join(' ')}${count > names.length ? ' ...' : ''}`
    )

  _this.log(
    `verified sha for ${_items().length} items in ${Date.now() - start} ms`
  )

  // create branch last_init for comparisons
  update_branch('last_init').catch(e => _this.warn(`could not update branch last_init: ${e.message}`))

  _this.log(`initialized`)
}

// fetch for octokit that restores non-OK responses, which are thrown as errors (w/ resp and
// body) by window.fetch in mind.page (since 2022-09), so that octokit can handle status codes
// and api messages as usual (e.g. for errors checked below); otherwise all api errors appear as
// generic "fetch failed ..." errors with status 500
async function octokit_fetch(...args) {
  try {
    return await fetch(...args)
  } catch (e) {
    if (!e.resp) throw e // not a non-OK response, e.g. network error
    const { status, statusText, headers } = e.resp
    const null_body = [101, 204, 205, 304].includes(status) // body not allowed
    return new Response(null_body ? null : e.body, { status, statusText, headers })
  }
}

// updates/creates non-master branch to coincide with master branch
// returns 'updated' or 'created' depending on action taken
async function update_branch(name) {
  if (name == 'master') throw new Error('can not create master branch')
  if (!_this.global_store.dest) throw new Error('missing destination')
  if (!_this.store.github) throw new Error('missing github client')
  const [owner, repo] = _this.global_store.dest.split('/')
  const github = _this.store.github
  // get master branch sha
  const sha = (
    await github.repos.getBranch({
      owner,
      repo,
      branch: 'master',
    })
  )?.data?.commit?.sha
  if (!sha) throw new Error(`can not branch empty repo ${owner}/${repo}`)
  // update branch if it exists, create new otherwise
  try {
    await github.git.updateRef({ owner, repo, ref: 'heads/' + name, sha })
    return 'updated'
  } catch (e) {
    // rethrow anything other than a 'does not exist' error
    if (!String(e.message).includes('Reference does not exist')) throw e
    await github.git.createRef({ owner, repo, ref: 'refs/heads/' + name, sha })
    return 'created'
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

// encodes base64 w/ unicode character support (unlike plain btoa)
// from https://stackoverflow.com/a/30106551
function encodeBase64(str) {
  // original string -> percent-encoding -> bytestream
  return btoa(
    encodeURIComponent(str).replace(
      /%([0-9A-F]{2})/g,
      function toSolidBytes(match, p1) {
        return String.fromCharCode('0x' + p1)
      }
    )
  )
}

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

// the records behind an item's reload hold (see sync_hold), each by session id: `pushing` and
// `waiting` count, `wanted` is a hash, `held` a release. they sit on the window, because every
// call of a hook evaluates this code anew (a variable here is one per evaluation, while the
// waits of several changes of an item must see one state) and because they must stay readable
// when this item is deleted (its store then throws); and under ONE name of this file, since an
// item that depends on several items shares one scope with all of them
const _push_holds = typeof window != 'undefined' ? (window._pusher_holds ??= {}) : {}
for (const k of ['pushing', 'waiting', 'wanted', 'held']) _push_holds[k] ??= Object.create(null)

// takes a reload hold on the app for a push or a removal that this tab still owes, and returns
// its release: while one stands the app asks before a reload, and names the item (the app's
// window._hold_reload). returns nothing where the app has no such function (an older build) or
// where this pusher cannot push at all (no client)
function hold_reload(id, name) {
  const fn = typeof window != 'undefined' && window._hold_reload
  if (typeof fn != 'function' || !_this.store.github) return
  const release = fn(id, name)
  if (typeof release == 'function') return release
}

// brings an item's reload hold in line with whether this tab still owes the mirror a push of it:
// owed while a push_item is queued or under way, or while an auto_push_item is waiting with
// auto-push enabled, an equal remembered pair (a missing state counts as equal), and a wanted
// hash (the text that the waiting push would send: taken at its start, and again where a text
// arrives from elsewhere meanwhile) different from state.remote_sha. a missing item or an
// exception while deciding (e.g. this item deleted so its store throws) counts as not owed
function sync_hold(item) {
  const id = item.id
  let owed = false
  try {
    if (_exists(id)) {
      if (_push_holds.pushing[id] > 0) owed = true
      else if (_push_holds.waiting[id] > 0 && !item.store._pusher?.auto_push_disabled) {
        const items = _this.store.items
        const state = item.saved_id ? items?.[item.saved_id] : undefined
        const equal = !state || state.sha == state.remote_sha
        if (equal && _push_holds.wanted[id] != state?.remote_sha) owed = true
      }
    }
  } catch (e) {
    owed = false
  }
  if (owed) {
    if (!_push_holds.held[id]) {
      let release
      try {
        release = hold_reload(id, item.name)
      } catch (e) {}
      if (release) _push_holds.held[id] = release
    }
  } else if (_push_holds.held[id]) {
    const release = _push_holds.held[id]
    delete _push_holds.held[id]
    release()
  }
}

// schedules a non-fast-forward retry, counting it as a push before the refused attempt returns
// so the item's hold never drops in between
function retry_push(item, manual, retried) {
  const id = item.id
  _push_holds.pushing[id] = (_push_holds.pushing[id] || 0) + 1
  sync_hold(item)
  setTimeout(() => {
    let p
    try {
      p = push_item(item, manual, retried)
    } finally {
      if (!--_push_holds.pushing[id]) delete _push_holds.pushing[id]
      sync_hold(item)
    }
    p.catch(e => {}) // errors already logged
  })
}

// a text of the item arrived from elsewhere: it is what a waiting automatic push would now send
// (push_item sends the LIVE text), so the wait's wanted hash follows it, and the hold with it
function rewant(item, sha) {
  if (_push_holds.waiting[item.id] > 0) _push_holds.wanted[item.id] = sha
  sync_hold(item)
}

// pushes item to github
// an automatic push that fails as non-fast-forward retries ONCE (retried) when the external
// commits left this item's own file as this tab last pushed or saw it (see below)
function push_item(item, manual = false, retried = false) {
  if (!item.saved_id) throw new Error(`can not push unsaved item ${item.name}`)
  if (!_this.store.github) throw new Error('missing github client')
  if (!_this.global_store.dest) throw new Error('missing destination')
  if (!_this.global_store.commit_sha) throw new Error('missing commit')
  if (!_this.global_store.tree_sha) throw new Error('missing tree')
  const dest = _this.global_store.dest
  const [owner, repo] = dest.split('/')
  const github = _this.store.github
  // serialized with the other pushes, deletions and base adoptions (see serialized); the reload
  // hold stands until this push has settled, whatever its end
  const id = item.id
  const queued = serialized(async () => {
    let start = Date.now()
    const state = _this.store.items[item.saved_id]
    let text_sha = github_sha(item.text)
    if (state.remote_sha == text_sha) {
      state.sha = text_sha // resume auto-push
      // for manual push, side-push even if push is skipped
      if (manual) await _side_push_item(item, manual)
      return
    }
    // _this.log(
    //   `pushing item ${item.name} (sha ${github_sha(item.text)}) ...`
    //   // item.text
    // )
    try {
      const path = `items/${item.saved_id}.md`

      // once this session adopted an external head as its base (below), master holds commits
      // this tab has not verified item by item: an AUTOMATIC push of an item not yet verified
      // since that adoption reads its own file at master's LIVE head (one read; the base may
      // lag the head: a file created or changed externally since is absent or different at the
      // base, although this tab already holds its delivered text as pushed), which must be what
      // this tab last pushed or saw (absent for a never-pushed item), else it stops and marks,
      // never overwriting a text the tab does not know. A verified item pays nothing on its
      // later pushes: any external commit after that moves master, so the push is rejected
      // below and verified again at the fetched head; a new adoption starts a new memo.
      // The base and the memo are taken BEFORE the read, and the push keeps them whatever the
      // read sees (a live-head read may see a head newer than the base; a stale parent is
      // rejected by the ref update): adoptions run serialized with pushes (see adopt_head),
      // but should one ever move the base during the read, this push writes on the base it
      // took (rejected if master moved) and records the read in the memo it took (dropped by
      // the adoption), never on or in a base and memo it did not take
      const commit_sha = _this.global_store.commit_sha
      const tree_sha = _this.global_store.tree_sha
      let verified = _this.store.verified
      if (!manual && _this.store.external_base && !verified[path]) {
        const blob = await remote_blob_sha(github, owner, repo, path, 'heads/master', {
          request: { fetch: fresh_octokit_fetch },
        })
        if (blob != state.remote_sha) {
          _this.warn(
            `push failed for ${item.name}: ${path} changed by unknown (external) ` +
              `commits in ${dest}; manual /push or /pull is required`
          )
          state.remote_sha = undefined // lost track, disable auto-push
          mark_pushable(item)
          return
        }
        verified[path] = true
      }

      // the outgoing text and its hash, captured TOGETHER after the await above: a save during
      // that read must not push one text and record another's hash (the tree below and the
      // bookkeeping at the end use this pair; a text pushed meanwhile is skipped as before)
      const text = item.text
      text_sha = github_sha(text)
      if (state.remote_sha == text_sha) {
        state.sha = text_sha // resume auto-push
        return
      }

      // create tree based off the tree of the latest commit
      // tree contains item file and symlink iff item is named
      // NOTE: drop base_tree for root commit on empty repo
      const entries = [{ path, mode: '100644', type: 'blob', content: text }]
      if (item.name.startsWith('#')) {
        const name = item.name.slice(1)
        const symlink = name.replace(/[^/]+/g, '..') + '/' + path
        entries.push({
          path: `names/${name}.md`,
          mode: '120000' /*symlink*/,
          type: 'blob',
          content: symlink,
        })
      }
      // also delete symlink left behind by previous name (if any), see state.name
      const prev_symlink = state.name != item.name ? symlink_path(state.name) : undefined
      if (prev_symlink)
        entries.push({ path: prev_symlink, mode: '120000', type: 'blob', sha: null })
      let tree
      try {
        ;({ data: tree } = await github.git.createTree({
          owner,
          repo,
          base_tree: tree_sha,
          tree: entries,
        }))
      } catch (e) {
        if (!prev_symlink) throw e
        // retry w/o deleting previous symlink, which may no longer exist (e.g. pruned)
        _this.warn(`could not delete previous symlink ${prev_symlink}: ${e.message}`)
        delete state.name
        ;({ data: tree } = await github.git.createTree({
          owner,
          repo,
          base_tree: tree_sha,
          tree: entries.filter(e => e.sha !== null),
        }))
      }
      // create commit for this tree based off the last commit
      // NOTE: drop parents for root commit on empty repo
      const { data: { ...commit } = {} } = await github.git.createCommit({
        owner,
        repo,
        message: item.name,
        parents: [commit_sha],
        tree: tree.sha,
      })
      // update master to point to this commit
      try {
        await github.git.updateRef({
          owner,
          repo,
          ref: 'heads/master',
          sha: commit.sha,
        })
      } catch (e) {
        if (!String(e.message).includes('Update is not a fast forward')) throw e
        if (!manual && retried) {
          // the one retry lost too: master keeps moving under us; stop and mark
          _this.warn(
            `push failed for ${item.name} due to unknown (external) ` +
              `commits in ${dest} (again); manual /push or /pull is required`
          )
          state.remote_sha = undefined // lost track, disable auto-push
          mark_pushable(item)
          return
        }
        // master moved under us (external commits, e.g. the vault's item tool): fetch its head
        // and adopt it as the base; from here on an automatic push of an item not verified
        // since this adoption reads its own file at master first (see above), so no queued
        // push can overwrite an external change
        const head = await branch_head(github, owner, repo, dest)
        adopt_head(head)
        verified = _this.store.verified // this adoption's memo (taken before the read, as above)
        if (!manual) {
          // retry ONCE, and only when the external commits left this item's own file as this
          // tab last pushed or saw it (its blob at the head equals state.remote_sha; both absent
          // for a never-pushed item); otherwise stop and mark, never overwrite
          const blob = await remote_blob_sha(github, owner, repo, path, head.commit_sha)
          if (blob != state.remote_sha) {
            _this.warn(
              `push failed for ${item.name} due to unknown (external) ` +
                `commits in ${dest} that changed ${path}; manual /push or /pull is required`
            )
            state.remote_sha = undefined // lost track, disable auto-push
            mark_pushable(item)
            return
          }
          verified[path] = true // compared at the adopted head just above
          _this.warn(
            `push failed for ${item.name} due to unknown (external) ` +
              `commits in ${dest} that left ${path} as pushed; retrying once after fetching latest commit ...`
          )
          retry_push(item, false, true /*retried*/)
          return
        }
        _this.warn(
          `push failed for ${item.name} due to unknown (external) ` +
            `commits in ${dest}; retrying after fetching latest commit ...`
        )
        retry_push(item, true /*manual*/, false)
        return
      }
      _this.global_store.commit_sha = commit.sha
      _this.global_store.tree_sha = tree.sha
      state.sha = state.remote_sha = text_sha // resume auto-push
      state.name = item.name.startsWith('#') ? item.name : undefined // pushed name
      state.id = item.id // session id, see _on_item_change
      if (item.text === text) clear_mark_check(item.saved_id)
      // lifecycle hygiene (189 §1.1): a pending request token whose exact text just
      // pushed is settled; completed-state precedence already makes correctness
      // independent of this cleanup
      if (_pending_requests[item.id] == text_sha) delete _pending_requests[item.id]

      // invoke _on_push() on item if defined as function
      // _on_push is invoked on both internal and external updates
      if (item.read().includes('_on_push')) {
        try {
          _item(item.id).eval(
            `if (typeof _on_push == 'function') _on_push(_item('${item.id}'))`,
            {
              trigger: 'pusher',
            }
          )
        } catch (e) {} // already logged, just continue
      }

      _this.debug(
        `pushed ${item.name} to ${dest} in ${Date.now() - start}ms (commit ${
          commit.sha
        })`
      )
      await _side_push_item(item, manual)
    } catch (e) {
      _this.error(`push failed for ${item.name}: ${e}`)
      throw e
    }
  })
  _push_holds.pushing[id] = (_push_holds.pushing[id] || 0) + 1
  sync_hold(item)
  return queued.finally(() => {
    if (!--_push_holds.pushing[id]) delete _push_holds.pushing[id]
    sync_hold(item)
  })
}

// runs fn after the pushes, deletions and base adoptions queued so far, serialized with them
// through _this.store._push (the tab's one queue for anything that reads or moves its base),
// also coordinated w/ #updater via #updater.store._update
// helps reduce conflict errors and rate-limit violations
function serialized(fn) {
  return (_this.store._push = Promise.allSettled([
    _this.store._push,
    _item('#updater', { silent: true })?.store._update,
  ]).then(fn))
}

// adopts a fetched head of master as the base of this tab's commits (see push_item): master
// then holds commits this tab has not verified item by item, so the memo of verified items
// starts over; the ONE way to adopt an external head, and only ever run serialized with pushes
// (see serialized), so no push's verification read is in flight while the base moves
function adopt_head(head) {
  _this.global_store.commit_sha = head.commit_sha
  _this.global_store.tree_sha = head.tree_sha
  _this.store.external_base = true
  _this.store.verified = {} // a new epoch: nothing verified at this head yet
}

// returns { commit_sha, tree_sha } of master's head in repo (throws on an empty repo)
async function branch_head(github, owner, repo, dest) {
  const resp = await github.repos.getBranch({
    owner,
    repo,
    branch: 'master',
    request: { fetch: fresh_octokit_fetch },
  })
  const commit_sha = resp.data.commit?.sha
  const tree_sha = resp.data.commit?.commit?.tree?.sha
  if (!commit_sha || !tree_sha) throw new Error(`can not push to empty repo ${dest}`)
  return { commit_sha, tree_sha }
}

// fetch wrapper that revalidates through the browser HTTP cache for live-branch reads
function fresh_octokit_fetch(url, init) {
  return octokit_fetch(url, { ...init, cache: 'no-cache' })
}

// returns blob sha of file at path in repo at ref, or undefined if absent (404)
async function remote_blob_sha(github, owner, repo, path, ref, opts) {
  try {
    const { data } = await github.repos.getContent({ owner, repo, path, ref, ...opts })
    return data?.sha
  } catch (e) {
    if (e.status == 404) return undefined
    throw e
  }
}

// true when item has a side-push destination (installed source or custom sidepush), whose
// pushable mark is independent of the account mirror
function has_sidepush_dest(item) {
  if (item.attr?.source) return true
  const sp = (item._global_store ?? item.global_store)?._pusher?.sidepush
  return Array.isArray(sp) ? sp.flat(Infinity).some(Boolean) : Boolean(sp)
}

// retires an item's pending mark decision and drops its armed entry
function clear_mark_check(saved_id) {
  if (!saved_id) return
  delete _this.store._armed_marks?.[saved_id]
  _this.cancel_task?.(`pushable:${saved_id}`)
}

// arms one delayed per-item mark decision (30s, then best-effort once more 100s later if
// marked; the bridge's flush can still arrive later than that). records the armed text sha
// in _this.store._armed_marks (refreshed even while a task is pending) so an in-flight
// read never marks or clears a later un-armed text; if a read meets another text it ends
// its task while keeping the entry until that text's hook classifies or settles it.
function arm_mark_check(item) {
  const saved_id = item.saved_id
  if (!saved_id || typeof _this.dispatch_task != 'function') return
  const armed = (_this.store._armed_marks ??= {})
  armed[saved_id] = { sha: github_sha(item.text), id: item.id }
  const name = `pushable:${saved_id}`
  if (_this.pending_task?.(name)) return
  const id = item.id
  const done = () => (delete armed[saved_id], null)
  let runs = 0
  let cancelled = false
  const task = _this.dispatch_task(
    name,
    () =>
      serialized(async () => {
        if (cancelled) return null
        const live = _item(id, { silent: true }) ?? _item(saved_id, { silent: true })
        if (!live || !_exists(live.id)) return done()
        const github = _this.store.github
        const dest = _this.global_store.dest
        let remote_sha
        let failed = !github || !dest
        if (!failed) {
          const [owner, repo] = dest.split('/')
          try {
            remote_sha = await remote_blob_sha(
              github,
              owner,
              repo,
              `items/${saved_id}.md`,
              'heads/master',
              { request: { fetch: fresh_octokit_fetch } }
            )
          } catch (e) {
            failed = true
          }
        }
        if (cancelled) return null
        if (!_exists(live.id)) return done()
        const live_sha = github_sha(live.text)
        if (live_sha != armed[saved_id]?.sha) return null
        if (!failed && remote_sha == live_sha) {
          if (live.pushable && !has_sidepush_dest(live)) live.pushable = false
          return done()
        }
        live.pushable = true
        return ++runs < 2 ? 100_000 : done()
      }),
    30_000
  )
  if (task) {
    task._on_cancel = () => (cancelled = true)
    task._on_error = () => ((cancelled = true), delete armed[saved_id])
  }
}

// marks side-push items at once (unchanged); for ordinary mirror-only items defers the
// decision to arm_mark_check so transient mirror races do not bubble items up
function mark_pushable(item) {
  if (!_exists(item.id)) return
  if (has_sidepush_dest(item) || !item.saved_id || typeof _this.dispatch_task != 'function') {
    item.pushable = true
    return
  }
  arm_mark_check(item)
}

// returns symlink path (under names/) for item name, or undefined if unnamed
function symlink_path(name) {
  if (!name?.startsWith('#')) return undefined
  return `names/${name.slice(1)}.md`
}

// deletes paths from repo in a single commit, serialized w/ pushes (see serialized)
// retries once after fetching and adopting latest commit if master has moved (e.g. external
// commits; see adopt_head); deleted files remain in repo history (see /history)
function delete_paths(paths, message) {
  if (!paths.length) return Promise.resolve()
  if (!_this.store.github) throw new Error('missing github client')
  if (!_this.global_store.dest) throw new Error('missing destination')
  const dest = _this.global_store.dest
  const [owner, repo] = dest.split('/')
  const github = _this.store.github
  return serialized(async () => {
    const start = Date.now()
    const entries = paths.map(path => ({
      path,
      mode: path.startsWith('names/') ? '120000' /*symlink*/ : '100644',
      type: 'blob',
      sha: null, // delete
    }))
    for (let retry = 0; ; retry++) {
      try {
        const { data: tree } = await github.git.createTree({
          owner,
          repo,
          base_tree: _this.global_store.tree_sha,
          tree: entries,
        })
        const { data: commit } = await github.git.createCommit({
          owner,
          repo,
          message,
          parents: [_this.global_store.commit_sha],
          tree: tree.sha,
        })
        await github.git.updateRef({ owner, repo, ref: 'heads/master', sha: commit.sha })
        _this.global_store.commit_sha = commit.sha
        _this.global_store.tree_sha = tree.sha
        _this.debug(
          `deleted ${paths.length} paths in ${dest} in ${Date.now() - start}ms (commit ${commit.sha})`
        )
        return commit.sha
      } catch (e) {
        if (retry > 0 || !String(e.message).includes('Update is not a fast forward')) {
          _this.error(`delete failed for ${paths.length} paths in ${dest}: ${e}`)
          throw e
        }
        _this.warn(
          `delete failed due to unknown (external) commits in ${dest}; ` +
            `retrying after fetching latest commit ...`
        )
        try {
          adopt_head(await branch_head(github, owner, repo, dest))
        } catch (err) {
          _this.error(`delete failed for ${paths.length} paths in ${dest}: ${err}`)
          throw err
        }
      }
    }
  })
}

// resolves embed path relative to container item (attr) path
function resolve_embed_path(path, attr) {
  if (path.startsWith('/') || !attr.path.includes('/', 1)) return path
  return attr.path.substr(0, attr.path.lastIndexOf('/')) + '/' + path
}

const _push_button =
  `<img src=/arrow.up.svg ` +
  `style="filter:invert(100%); height:14px; ` +
  `vertical-align:baseline; margin:0 3px">`

// side-pushes item to other (private or public) repos on github
// owner, repo, path are required, branch is optional (default master)
// destinations can be specified in item.global_store._pusher.sidepush
// installed items are auto-side-pushed to source
// can push whole item or specified block as own file, e.g. for embedding
// block is read as item.read(block), so split blocks are merged
// side-push is always "forced", i.e. replaces anything at destination
// side-pushes are coordinated w/ #updater to skip as local changes
// side-push may need modals for commit messages, will force-close others
async function _side_push_item(item, manual = false) {
  // side-push is invoked internally, so we can skip the checks in push_item
  const github = _this.store.github

  // NOTE: if listCommits/getCommit requests (2 calls per item+embeds) are too much on every change to item (on top of committing those changes via push), then we can simply return here whenever item is marked pushable; auto-side-push will then resume on manual /push or if item is updated to overwrite unpushed changes
  // if (item.pushable) return

  let found_changes = false
  let attr_modified = false
  const attr = item.attr?.source ? item.attr : null // null if not installed
  try {
    let dests = compact(flat(item.global_store._pusher?.sidepush))
    const source_dest = pick(attr, ['owner', 'repo', 'path', 'branch'])
    if (attr) dests.push(source_dest)
    // embed block text & type by path (last block for each path)
    const embed_text = {}
    const embed_type = {}
    for (let dest of dests) {
      if (!dest.owner || !dest.repo || !dest.path) {
        _this.error('invalid side-push destination: ' + JSON.stringify(dest))
        continue
      }
      if (!dest.branch) dest.branch = 'master'
      const dest_str = `${dest.owner}/${dest.repo}/${dest.branch}/${dest.path}`
      // determine side-push content (whole item or block) in ONE source-side edit over
      // RAW item text (review 150 §2.1, authority-bearing): selecting a block from
      // read() would strand source-local markers (the partial text carries no envelope
      // to restore), and a literal marker must never reach the GitHub write. block
      // selection and embed substitution run over the grammar view inside the transform
      // (a candidate-nested `type:path.ext` is never extracted into embed_text);
      // restoration carries candidates INSIDE the selected block as exact raw envelopes,
      // and candidates outside the selection are dropped (allowDrop). FAIL CLOSED on a
      // stale runtime -- never fall back to raw parsing (review 150 §2.4).
      const app_grammar = window._grammar
      if (!(app_grammar?.version >= 2))
        throw new Error(`can not push ${item.name}: app update required (reload)`)
      const substitute = grammar => {
        let text = dest.block ? _extract_block(grammar, dest.block) : grammar
        if (attr.embeds)
          text = text.replace(/```(\S+):(\S+?)\n(.*?)\n```/gs, (m, pfx, sfx, body) => {
            if (sfx.includes('.')) {
              // REFUSE a marker-bearing real embed body (review 151 §2.1): embed_text is
              // a SIDE CHANNEL later pushed to GitHub verbatim -- restoration applies
              // only to the returned text, so a candidate inside a real embed would ship
              // as a literal marker. bridge results are not exportable through embeds.
              if (app_grammar.containsOpaqueMarker(body))
                throw new Error(`embed ${sfx} in ${item.name} contains a vault result; cannot push`)
              const path = resolve_embed_path(sfx, attr)
              embed_text[path] = body // for push below
              embed_type[path] = pfx + ':' + sfx // for commit prompt below
              body = attr.embeds.find(e => e.path == path).body
              return '```' + pfx + ':' + sfx + '\n' + body + '\n```'
            }
            return m
          })
        return text
      }
      let sidepush_text = app_grammar.edit(item.text, substitute, { allowDrop: true })
      // get file sha (if exists) from latest commit for path
      let sha
      const {
        data: [commit],
      } = await github.repos.listCommits({ ...dest, per_page: 1 })
      if (commit) {
        const {
          data: { files },
        } = await github.repos.getCommit({ ...dest, ref: commit.sha })
        sha = files.find(f => f.filename == dest.path)?.sha
      }
      if (sha == github_sha(sidepush_text))
        _this.log(
          `side-push redundant (no change) for ${item.name} to ${dest_str}`
        )
      else {
        found_changes = true
        // prompt user for commit message on manual push
        let message
        if (manual) {
          message = item.name
          await _modal_close() // force-close all modals to avoid deadlock
          message = await _modal({
            content:
              `Enter commit message to push \`${item.name}\` to its source file ` +
              `[${dest.path}](${attr.source}). Skip to push later via ` +
              `\`/push\` command or ${_push_button} button.`,
            confirm: 'Push',
            cancel: 'Skip',
            input: message,
          })
        }
        if (!message) {
          _this.warn(`side-push skipped for ${item.name} to ${dest_str}`)
          item.pushable = true // mark pushable again (if not already)
        } else {
          const start = Date.now()
          const { data } = await github.repos.createOrUpdateFileContents({
            ...dest,
            sha,
            message: message.trim() + ' (via #pusher)',
            content: encodeBase64(sidepush_text),
          })

          // update attr with new commit sha
          attr.sha = data.commit.sha
          attr_modified = true // trigger save via touch below

          _this.log(
            `side-pushed ${item.name} (commit ${data.commit.sha}) ` +
              `to ${dest_str} in ${Date.now() - start}ms`
          )
        }
      }
    }

    // if installable w/ embeds, also side-push embeds
    if (attr?.embeds) {
      for (let embed of attr.embeds) {
        const dest = assign(source_dest, { path: embed.path })
        const dest_str = `${dest.owner}/${dest.repo}/${dest.branch}/${dest.path}`
        // get sidepush text from embed_text, which should be populated above
        const sidepush_text = embed_text[embed.path]
        if (typeof sidepush_text != 'string')
          throw new Error('missing body for embed path ' + embed.path)
        // get file sha (if exists) from latest commit for path
        let sha
        const {
          data: [commit],
        } = await github.repos.listCommits({ ...dest, per_page: 1 })
        if (commit) {
          const {
            data: { files },
          } = await github.repos.getCommit({ ...dest, ref: commit.sha })
          sha = files.find(f => f.filename == dest.path)?.sha
        }
        if (sha == github_sha(sidepush_text))
          _this.log(
            `side-push of embed redundant (no change) for ` +
              `${item.name}:${embed.path} to ${dest_str}`
          )
        else {
          found_changes = true
          // prompt user for commit message on manual push
          let message
          if (manual) {
            message = item.name + ':' + embed.path
            const embed_source =
              `https://github.com/${attr.owner}/${attr.repo}/` +
              `blob/${attr.branch}/${embed.path}`
            await _modal_close() // force-close all modals to avoid deadlock
            message = await _modal({
              content:
                `Enter commit message to push embed block ` +
                `\`${embed_type[embed.path]}\` in \`${item.name}\` ` +
                `back to its source file [${dest.path}](${embed_source}). ` +
                `Skip to push later via \`/push\` command or ` +
                `${_push_button} button.`,
              confirm: 'Push',
              cancel: 'Skip',
              input: message,
            })
          }
          if (!message) {
            _this.warn(
              `side-push of embed skipped for ` +
                `${item.name}:${embed.path} to ${dest_str}`
            )
            item.pushable = true // mark pushable again (if not already)
          } else {
            const start = Date.now()
            const { data } = await github.repos.createOrUpdateFileContents({
              ...dest,
              sha,
              message: message.trim() + ' (via #pusher)',
              content: encodeBase64(sidepush_text),
            })

            // update embed with new commit sha
            embed.sha = data.commit.sha
            attr_modified = true // trigger save via touch below

            _this.log(
              `side-pushed embed ${item.name}:${embed.path} ` +
                `(commit ${data.commit.sha}) to ${dest_str} ` +
                `in ${Date.now() - start}ms`
            )
          }
        }
      }
    }

    // if found no changes to pushable item, clear pushable flag
    // this resumes auto-side-push w/ commit message prompts
    if (!found_changes) item.pushable = false

    // touch item to trigger saving of changes to attr(.embeds[]).sha above
    // important for #updater to skip a redundant update even after reload
    if (attr_modified) item.touch(true /*save*/)
  } catch (e) {
    _this.error(`side-push failed for ${item.name}: ${e}`)
    throw e
  }
}

// ---- bridge-reply auto-push (reviews 187 §1.4 + 188 §1) --------------------------
// a bridge reply is appended SERVER-side (vault append_reply/format_reply), so no tab
// "originated" it and the remote-change assumption below would record a fiction. the
// decision needs: (1) the text ends in an EXACT latest canonical writer tail; (2)
// predecessor provenance -- the reconstructed pre-append text is EXACTLY a text this
// tab authored: either the pending locally-authored text (recorded by session id
// BEFORE the save/retry/queue boundary -- only the origin tab can know an unsaved or
// in-flight predecessor, so it acts regardless of _primary) or THIS TAB's completed
// pushed/assumed state pair (state is TAB-LOCAL; tabs merely reconstruct similar
// pairs, so _primary owns state-derived action AND degradation); (3) the PRIMARY
// alone publishes state-derived disabled/inconsistent badges (review 190 §1; since
// 2026-09-07 a mark is TAB-LOCAL -- item.pushable is transient, never saved -- so
// the rule now keeps tabs from diverging on the same evidence rather than guarding a
// global write). an ordinary remote edit that
// merely preserves an old reply at EOF fails predecessor binding and stays on the
// originator protocol. ACCEPTED RESIDUALS: the pending-origin/optimistic-primary
// overlap can produce push+mark for one reply (a false but visible manual-push
// badge; review 191 §2.2), and a losing concurrent git write can badge after the
// winner mirrored (review 189 §1.1) -- both bounded, neither worth shared pending
// state or post-success badge reconciliation.

// the ACTIVE writer footer grammar, mirroring vault FOOTER_NAME_PATTERN exactly:
// vault/<persona [a-z0-9_]+> · run <8-hex> [· $<canonical>.<2dp> [(sub)]] · <canonical>s
// (cost sits BEFORE duration, review 188 §1.1; the optional ` (sub)` marker is the
// 2026-08-31 claude_agent switch: nominal cost under subscription billing)
const _bridge_tail =
  /(?:^|\n)<{2}agent\('vault\/[a-z0-9_]+ · run [0-9a-f]{8}(?: · \$(?:0|[1-9][0-9]*)\.[0-9][0-9](?: \(sub\))?)? · (?:0|[1-9][0-9]*)s'\)>{2}\n<!--inert-->\n((?:(?!<!--\/inert-->)[^])*)\n<!--\/inert-->$/

// split text into { predecessors } iff it ends in an exact latest canonical writer
// tail, via ONE anchored suffix match (review 188 §1.3): exact footer line, exact
// opener line, structural LF, body TEMPERED against any bare close substring (the
// writer's escape makes a genuine encoded body close-free), structural LF, close at
// exact EOF (the writer emits no trailing LF). leftmost match selects the real OUTER
// footer even when the body contains footer/opener-shaped lines, and an earlier
// historical close spoils temperedness so a stale reply plus a later ordinary inert
// region never matches. pure; exported for the plain-node decision table.
function _split_bridge_reply(text) {
  const m = _bridge_tail.exec(text)
  if (!m) return null
  // a footer at byte zero is NOT in append_reply's image (189 §1.3): the writer
  // always leaves one LF before the reply, even for an empty predecessor
  if (!m[0].startsWith('\n')) return null
  const start = m.index + 1
  // append_reply added one LF iff the predecessor did not end with one; both
  // reconstructions are returned for sha comparison against recorded provenance
  const with_lf = text.slice(0, start)
  return { predecessors: [with_lf.slice(0, -1), with_lf] }
}

// the pure decision (reviews 187 §1.4, 188 §1.2): 'push' | 'mark' | 'assume'.
// pending_sha = the sha of the latest text this tab locally authored for the item
// (session-id provenance, recorded before any save/retry/queue); state = THIS TAB's
// pushed/assumed pair (tab-local). exported for the plain-node decision table.
function _bridge_reply_action(text, state, { pending_sha, primary, disabled, sha_of }) {
  const split = _split_bridge_reply(text)
  if (!split) return 'assume' // not a fresh writer tail: the originator protocol owns it
  const shas = split.predecessors.map(sha_of)
  // COMPLETED provenance takes precedence (review 189 §1.1): a consistent pair at a
  // matching predecessor means THIS TAB represents the predecessor as completed
  // (another tab may have assumed it optimistically before git settled), so a stale
  // pending token must not let a non-primary former origin race the primary.
  // STATE IS TAB-LOCAL (review 190 §1.1): the pusher's state map and the item's
  // _pusher settings live in session-lifetime stores, and since 2026-09-07 a 'mark'
  // is tab-local too (item.pushable is transient, never saved; each tab establishes
  // its own marks at welcome). The PRIMARY still owns state-derived action AND
  // degradation: a non-primary tab must not badge from its own local
  // disabled/inconsistent view while the primary may be mirroring correctly.
  const completed = !!state && state.sha == state.remote_sha && shas.includes(state.sha)
  if (completed) {
    if (!primary) return 'assume'
    return disabled ? 'mark' : 'push'
  }
  // ORIGIN provenance for a predecessor NOT yet represented by a completed pair:
  // genuinely exclusive session knowledge (unsaved/in-flight request), so the origin
  // acts even when not _primary; push_item's per-tab queue orders the reply push
  // after any pending request push. review 189 accepted the brief overlap while
  // another tab optimistically assumes -- git's ref CAS contains it.
  if (pending_sha != null && shas.includes(pending_sha)) return disabled ? 'mark' : 'push'
  // an INCONSISTENT local pair at the matching predecessor: only the PRIMARY may
  // surface the badge (its own record is broken and it is the actor); a non-primary
  // tab assumes rather than publishing a possibly-false global badge (190 §1.2)
  if (state && shas.includes(state.sha)) return primary ? 'mark' : 'assume'
  return 'assume'
}

// latest locally-authored text sha per SESSION item id (review 188 §1.2): recorded on
// every local change BEFORE the save/retry/queue boundary, so an unsaved new chat or
// an in-flight request push still carries provenance when its reply arrives. session
// lifetime only; overwritten per edit, dropped on deletion.
const _pending_requests = {}

// auto-push consistent items on change
function _on_item_change(id, label, prev_label, deleted, remote, dependency) {
  // ignore changes until init_pusher() creates store.items: on a fresh tab
  // changes can stream in before _on_welcome, and init's rebuild from live
  // items + remote tree subsumes anything dropped here
  if (!_this.store.items) return
  if (dependency) return // ignore dependency change (item text unchanged)
  if (deleted) {
    delete _pending_requests[id]
    for (const [sid, e] of Object.entries(_this.store._armed_marks ?? {}))
      if (sid == id || e.id == id) clear_mark_check(sid)
    // delete files for local deletions; remote deletions are handled at their source
    if (!remote) delete_item_files(id).catch(e => {}) // errors already logged
    return
  }
  const item = _item(id)
  if (remote) {
    const action = _bridge_reply_action(item.text, _this.store.items[item.saved_id], {
      pending_sha: _pending_requests[id] ?? null,
      primary: window._primary,
      disabled: !!item.store._pusher?.auto_push_disabled,
      sha_of: github_sha,
    })
    if (action == 'push') {
      // per-tab push queue orders this after any in-flight/queued request push, whose
      // own success pushes the LIVE text (already reply-bearing) and lets this call
      // skip on the remote_sha match -- pushed exactly once either way
      auto_push_item(item)
      return
    }
    if (action == 'mark') {
      // a provenance-verified bridge append this tab cannot push: record the new text
      // sha but NOT remote_sha (this tab cannot vouch for the reply; the mirror may
      // already match) and mark via mark_pushable (an ordinary item's mark follows at
      // its decision) instead of leaving the fiction for the next pusher init. MUTATE
      // the existing state object (review 188 §1.2): queued push work may hold it.
      const state = (_this.store.items[item.saved_id] ??= {})
      state.sha = github_sha(item.text)
      _this.warn(
        `bridge reply in ${item.name} not auto-pushed (auto-push disabled or ` +
          `mirror inconsistent); manual /push required`
      )
      mark_pushable(item)
      rewant(item, state.sha)
      return
    }
    // update local state assuming remote auto-push (the originator -- or for a bridge
    // append, the provenance-verified actor -- makes this true; with neither present
    // the item surfaces as pushable on the next pusher init, as before). MUTATE, never
    // replace: an in-flight push_item reads this object when its turn comes, and
    // replacing it would hand the queued request push a fictional reply state
    // (review 188 §1.2 schedule 2).
    const state = (_this.store.items[item.saved_id] ??= {})
    state.sha = github_sha(item.text)
    state.remote_sha = state.sha
    clear_mark_check(item.saved_id)
    rewant(item, state.sha)
    return
  }
  // ORIGIN provenance (review 188 §1.2): record the locally authored text sha by
  // SESSION id before the save/retry/queue boundary in auto_push_item
  _pending_requests[id] = github_sha(item.text)
  // an ordinary item that is already marked, has an armed mark-check entry, or has
  // auto-push disabled with an inconsistent remembered pair, always gets a decision
  // for its latest local text
  const state = _this.store.items[item.saved_id]
  const need_check =
    item.pushable ||
    _this.store._armed_marks?.[item.saved_id] ||
    (item.store._pusher?.auto_push_disabled && state?.sha != state?.remote_sha)
  if (need_check && !has_sidepush_dest(item)) arm_mark_check(item)
  auto_push_item(item, false, _pending_requests[id])
}

// deletes item file and symlink (if any) in repo for locally deleted item
// id can be session id or saved id (see _on_item_change), looked up in store
async function delete_item_files(id) {
  const [saved_id, state] =
    Object.entries(_this.store.items ?? {}).find(([sid, s]) => sid == id || s.id == id) ?? []
  if (!state) return // unknown item, e.g. never pushed or pusher not initialized
  delete _this.store.items[saved_id]
  if (!state.remote_sha) return // never pushed (or lost track), nothing to delete
  const paths = [`items/${saved_id}.md`]
  const symlink = symlink_path(state.name)
  if (symlink) paths.push(symlink)
  const name = state.name || saved_id
  const release = hold_reload(state.id || id, name)
  try {
    await delete_paths(paths, `delete ${name}`)
    _this.log(`deleted ${name} from ${_this.global_store.dest}`)
  } finally {
    release?.()
  }
}

// auto-pushes item, retrying if item is not saved yet or is being edited
// (waited: called again by its own one-second timer, whose wait is thereby over; sha: the hash
// of the item's text where the caller has just taken it; the item's reload hold is brought in
// line on every way out, see sync_hold)
function auto_push_item(item, waited = false, sha) {
  const holds = _push_holds
  if (waited && !--holds.waiting[item.id]) delete holds.waiting[item.id]
  try {
    return auto_push_item_step(item, waited, sha)
  } finally {
    if (!holds.waiting[item.id]) delete holds.wanted[item.id] // (read by a wait alone)
    sync_hold(item)
  }
}

function auto_push_item_step(item, waited, sha) {
  // skip if item is deleted
  if (!_exists(item.id)) return
  // skip if auto-push is disabled for item
  if (item.store._pusher?.auto_push_disabled) {
    // _this.debug(`skipping auto-push (disabled) for item ${item.name}`)
    return
  }

  // the text this push was started for, hashed once per change and never per step (see sync_hold)
  if (!waited) _push_holds.wanted[item.id] = sha ?? github_sha(item.text)

  // retry in 1s if item is not saved yet or is editing or saving
  if (!item.saved_id || item.editing || item.saving) {
    _push_holds.waiting[item.id] = (_push_holds.waiting[item.id] || 0) + 1
    return setTimeout(() => auto_push_item(item, true), 1000)
  }

  // if state is missing, create it w/ sha==remote_sha==undefined
  const state = (_this.store.items[item.saved_id] ??= {})

  // cancel auto-push w/ warning if item is inconsistent/missing in dest
  if (state.sha != state.remote_sha) {
    const dest = _this.global_store.dest
    _this.warn(
      `unable to auto-push item ${item.name} that is inconsistent or missing in ${dest}; manual /push or /pull is required`
    )
    mark_pushable(item)
    return
  }

  // _this.log(
  //   `auto-pushing item ${item.name} (sha ${github_sha(item.text)}) ...`,
  //   item.text
  // )
  push_item(item).catch(e => {}) // errors already logged
}

function suspend_auto_push(item) {
  item.store._pusher = merge(item.store._pusher, { auto_push_disabled: true })
}

function resume_auto_push(item) {
  item.store._pusher.auto_push_disabled = false
  auto_push_item(item)
}

async function pull_item(item) {
  if (!_this.store.items) throw new Error('can not pull yet')
  if (!item.saved_id) throw new Error(`can not pull unsaved item ${item.name}`)
  if (!_this.store.github) throw new Error('missing github client')
  if (!_this.global_store.dest) throw new Error('missing destination')
  const dest = _this.global_store.dest
  const [owner, repo] = dest.split('/')
  const github = _this.store.github
  // if state is missing, create it w/ sha==remote_sha==undefined
  const state =
    _this.store.items[item.saved_id] || (_this.store.items[item.saved_id] = {})
  if (state.sha == state.remote_sha) return // nothing to pull

  const start = Date.now()
  try {
    const path = `items/${item.saved_id}.md`
    let { data } = await github.repos.getContent({ owner, repo, path })
    const text = decodeBase64(data.content)
    const sha = github_sha(text)
    if (item.write(text, '') !== true) {
      throw new Error(
        item.read_only
          ? `write to ${item.name} was refused (read-only). The item was not replaced.`
          : `the large write to ${item.name} was declined. The item was not replaced.`
      )
    }
    state.sha = state.remote_sha = sha
    clear_mark_check(item.saved_id)
    _this.log(`pulled ${item.name} from ${dest} in ${Date.now() - start}ms`)
  } catch (e) {
    _this.error(`pull failed for ${item.name}: ${e}`)
    throw e
  }
}

// => /push [items]
// pushes items to your repo
// `items` can be `pushables`, `all`, or specific `#label` or id
// default is `pushables`; with nothing marked pushable the command says so and pushes
// nothing: `/push all` sweeps every item (an initialized repo without item files, where the
// verification marks nothing; a change an unmarked failed or disabled auto-push left behind)
async function _on_command_push(label) {
  try {
    let items
    if (label == 'all') {
      items = _items()
      label = ''
    } else if (label == 'pushables' || !label) {
      const pushables = _items().filter(item => item.pushable)
      if (!pushables.length) {
        alert(`/push: nothing is marked pushable; \`/push all\` pushes every item`)
        return '/push ' + label
      }
      items = pushables
      label = ''
    } else {
      items = _items(label)
      if (items.length == 0) {
        alert(`/push: ${label} not found`)
        return '/push ' + label
      }
    }
    const s = items.length > 1 ? 's' : ''
    for (const [i, item] of items.entries()) {
      // show new modal in case side-push force-closes modal for commit prompt
      await _modal_close() // force-close all modals
      _modal({
        content: `Pushing ${i + 1}/${items.length} (${item.name}) ...`,
        background: 'block',
      })
      item.pushable = false // clear warning, resume side-push
      // perform "manual" push allowing full push and side-push
      await push_item(item, true /*manual*/)
    }
    update_branch('last_push').catch(e => _this.warn(`could not update branch last_push: ${e.message}`))
    await _modal_close() // force-close all modals
    // await _modal({
    //   content: `Pushed ${items.length} item${s}`,
    //   confirm: 'OK',
    //   background: 'confirm',
    // })
  } finally {
    _modal_close() // force-close all modals
  }
}

// => /pull [items]
// pulls items from your repo
// `items` can be specific `#label` or id
async function _on_command_pull(label) {
  let modal // modal promise if open
  try {
    const items = _items(label)
    const s = items.length > 1 ? 's' : ''
    if (items.length == 0) {
      alert(`/pull: ${label} not found`)
      return '/pull ' + label
    }
    modal = _modal({
      content: `Pulling ${items.length} item${s} ...`,
      background: 'block',
    })
    for (const [i, item] of items.entries()) {
      _modal_update(modal, {
        content: `Pulling ${i + 1}/${items.length} (${item.name}) ...`,
      })
      await pull_item(item)
      item.pushable = false // clear warning, resume side-push
    }
    update_branch('last_pull').catch(e => _this.warn(`could not update branch last_pull: ${e.message}`))
    // await _modal_update(modal, {
    //   content: `Pulled ${items.length} item${s}`,
    //   confirm: 'OK',
    //   background: 'confirm',
    // })
    modal = null // closed by await
  } finally {
    if (modal) _modal_close(modal) // close if left open
  }
}

// => /history [item]
// opens change history for master branch
// `item` can be specific `#name` or id
async function _on_command_history(name) {
  if (!_this.global_store.dest) {
    alert(`history for ${name} not available due to disabled ${_this.name}`)
    return '/history ' + name
  }
  const [owner, repo] = _this.global_store.dest.split('/')
  if (!name) {
    // open history for all items
    window.open(`https://github.com/${owner}/${repo}/commits/master`)
    return
  }
  const item = _item(name)
  if (!item) {
    alert(`item '${name}' missing or ambiguous`)
    return '/history ' + name
  }
  if (!item.saved_id) {
    alert(`history not available for unsaved ${name}`)
    return '/history ' + name
  }
  window.open(
    `https://github.com/${owner}/` +
      `${repo}/commits/master/items/${item.saved_id}.md`
  )
}

// => /branch name
// creates/updates branch `name` from master branch
async function _on_command_branch(name) {
  if (!name) {
    alert(`usage: /branch name`)
    return '/branch '
  }
  if (!_this.global_store.dest) {
    alert(`branching not available due to disabled ${_this.name}`)
    return '/branch ' + name
  }
  const [owner, repo] = _this.global_store.dest.split('/')
  const action = await update_branch(name)
  alert(`${action} branch ${name}`)
}

// => /compare [base=last_init]
// opens diff for all changes (in master) since `base`
// `base` can be any branch in repo, including:
// | `last_init` | changes since page init/reload
// | `last_push` | changes since last manual `/push`
// | `last_pull` | changes since last manual `/pull`
// &nbsp; ↑ special branches auto-updated by #pusher
async function _on_command_compare(base) {
  if (!base) base = 'last_init'
  if (!_this.global_store.dest) {
    alert(`comparison not available due to disabled ${_this.name}`)
    return '/compare ' + base
  }
  const [owner, repo] = _this.global_store.dest.split('/')
  window.open(`https://github.com/${owner}/${repo}/compare/${base}...master`)
}

// => /prune
// deletes files in your repo for items that no longer exist
// also deletes `names/` symlinks left behind by deleted or renamed items
// deleted files remain in repo history, see /history
async function _on_command_prune() {
  if (!_this.store.github || !_this.global_store.dest) {
    alert(`/prune not available due to disabled ${_this.name}`)
    return '/prune'
  }
  const dest = _this.global_store.dest
  const [owner, repo] = dest.split('/')
  const github = _this.store.github
  const live = _items().filter(item => item.saved_id)
  if (!live.length) {
    alert(`/prune: no saved items found`)
    return '/prune'
  }
  let modal // modal promise if open
  try {
    modal = _modal({ content: `Scanning ${dest} ...`, background: 'block' })
    const resp = await github.repos.getBranch({ owner, repo, branch: 'master' })
    const commit_sha = resp.data.commit?.sha
    const tree_sha = resp.data.commit?.commit?.tree?.sha
    if (!commit_sha || !tree_sha) throw new Error(`can not prune empty repo ${dest}`)
    const {
      data: { tree },
    } = await github.git.getTree({ owner, repo, tree_sha, recursive: true })
    const live_ids = new Set(live.map(item => item.saved_id))
    const live_symlinks = new Set(live.map(item => symlink_path(item.name)))
    const item_files = tree.filter(n => n.type == 'blob' && /^items\/[^/]+\.md$/.test(n.path))
    const stale_files = item_files.filter(n => !live_ids.has(n.path.slice(6, -3)))
    const stale_symlinks = tree.filter(
      n => n.mode == '120000' && n.path.startsWith('names/') && !live_symlinks.has(n.path)
    )
    const paths = [...stale_files, ...stale_symlinks].map(n => n.path)
    await _modal_close(modal)
    modal = null
    if (!paths.length) {
      alert(`/prune: nothing to prune in ${dest}`)
      return
    }
    // refuse if almost all item files look stale, which suggests items are not fully loaded
    if (stale_files.length > 0.95 * item_files.length) {
      alert(
        `/prune: refusing to delete ${stale_files.length} of ${item_files.length} ` +
          `item files; are items fully loaded?`
      )
      return '/prune'
    }
    const sample = stale_symlinks.slice(0, 10).map(n => '#' + n.path.slice(6, -3))
    const confirmed = await _modal({
      content:
        `Delete ${stale_files.length} item files and ${stale_symlinks.length} symlinks ` +
        `from ${dest}? ${item_files.length - stale_files.length} live items are kept, ` +
        `and deleted files remain in repo history.` +
        (sample.length
          ? `\n\nSymlinks include ${sample.join(' ')}` +
            (stale_symlinks.length > sample.length ? ' ...' : '')
          : ''),
      confirm: 'Prune',
      cancel: 'Cancel',
    })
    if (!confirmed) return '/prune'
    // base deletions on the scanned head (delete_paths also retries if master moves), adopted
    // in the queue behind any push in flight (see adopt_head), and not at all when it is the
    // base already (then nothing external is pending and the verified items stay verified)
    await serialized(() => {
      if (commit_sha != _this.global_store.commit_sha) adopt_head({ commit_sha, tree_sha })
    })
    modal = _modal({ content: `Pruning ${paths.length} paths ...`, background: 'block' })
    const chunk_size = 500 // paths per commit
    for (let i = 0; i < paths.length; i += chunk_size) {
      const chunk = paths.slice(i, i + chunk_size)
      _modal_update(modal, { content: `Pruning ${i + chunk.length}/${paths.length} paths ...` })
      await delete_paths(chunk, `prune ${chunk.length} paths`)
    }
    update_branch('last_prune').catch(e => _this.warn(`could not update branch last_prune: ${e.message}`))
    _this.log(
      `pruned ${stale_files.length} item files and ${stale_symlinks.length} symlinks from ${dest}`
    )
  } finally {
    if (modal) _modal_close(modal) // close if left open
  }
}
