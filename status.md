#status <div class="instances"></div>
<div class="tasks"></div>
#### Runs
<div class="runs"></div>
<div class="hosts"></div>
<div class="sync"></div>
<div class="footer"></div>
```_html_hidden
<script _uncached>
update_status() // do first update synchronously (on script eval)
dispatch_task('update', update_status, 1000, 1000) // update every second
// cancel_task('update')
</script>
<style>
#item p:first-child { display: inline }
#item .instances { display: inline }
#item table { width: 100%; border-spacing: 0 5px /* extra spacing */ }
#item table code { font-size: 90% }
#item .footer p, #item .sync p { margin: 0; font-style: italic; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
#item .sync .log { font-family: monospace; font-size: 85%; margin: 2px 0 6px }
#item .sync .log div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis } /* one line each, clipped to the item's width; the full line in the tooltip */
#item table th { background: transparent; padding: 2px 10px } /* the cells' padding, so the headers line up; a header follows its column's alignment */
#item .instances th { text-align: left }
#item table :not(thead) > tr { background: #171717 }
#item table :not(thead) > tr:nth-child(odd) { background: #1c1c1c } /* alternating rows, subtle (the original lightened the first row alone, which read as alternating with two instances) */
#item .instances table :not(thead) > tr:first-of-type td:first-child { border-left: 3px solid #4a7fc1 } /* the most recently focused instance per device (the app sorts by focus time): this tab on this device */
#item table td { padding: 2px 10px }
#item table td:first-child { border-radius: 4px 0 0 4px }
#item table td:last-child {  border-radius: 0 4px 4px 0 }
#item .warn { color: #e66 }
#item details > summary { cursor: pointer }
</style>
```
```js_removed
function update_status() {
  if (!elem('.instances')) return
  elem('.instances').innerHTML = marked.parse(list_instances(),{breaks:true})
  update_vault_status()
}
const device_name = x => [
  new UAParser(x.user_agent).getOS().name,
  x.screen_size.width + 'x' + x.screen_size.height
].join(' &nbsp; ')

function list_instances() {
  const devices = group(_instances, device_name)
  return [
    `${_instances.length} instances live on ~${size(devices)} devices (names from \`/device <name>\`):`,
    entries(devices).map(([device, instances])=>
      table(instances.map((x,j)=>{
        const ua = new UAParser(x.user_agent).getResult()
        const res = x.screen_size.width + 'x' + x.screen_size.height
        const fage = round((Date.now() - x.focus_time) / 1000)
        const uage = round((Date.now() - x.update_time) / 1000)
        // if client is connected locally, take server host name instead
        const ip = x.client_ip == '::1' ? x.server_name : x.client_ip
        // the device's name when the profile set one (/device <name>), the ip in its tooltip
        const where = x.device_name ? `<span title="${_.escape(ip)}">${status_cell(x.device_name)}</span>` : ip // a literal cell: markdown punctuation stays text
        // shorten gpu name on ANGLE (...) gpu reported by Chrome on Apple devices
        const bits = x.screen_colors.color_depth + '-bit'
        const cpu = x.hardware_concurrency + '-core'
        const gpu = x.gpu?.match(/ANGLE \(.+, (.+), .+/)?.pop() ?? x.gpu
        // note fage>uage (focus_time) is _delayed_ by up to uage
        // so fage uncertainty range is actually (fage-uage)-fage
        // but we still sort by last _confirmed_ focus so we display that
        // info listed after browser tends to be browser-dependent and thus unreliable
        return [
          [fage+'s', uage+'s', sync_age(x)].join('<br>'),
          [res, ua.os.name].join('<br>'),
          [ua.browser.name, cpu, /*bits,*/ gpu].join('<br>'),
          [where, '&nbsp;&nbsp;↳ '+x.server_domain, sync_note(x), wake_note(x)].filter(Boolean).join('<br>'),
        ]
      }), {headers:[device], alignments:'rrll'})
    ).join('\n\n')
  ].join('\n')
}

// the SYNC FACTS of an instance (the app, 2026-09-30: onVisibilityChange in index.svelte): the age
// of its last items snapshot that satisfied the app's current-view predicate (not from the cache,
// no pending write overlaid; a local deletion alone satisfies it too, so this is no clock of
// server replies) as a third line under the focus and update ages (`?` for a page without one
// yet, or a record from before the facts), and a note under the domain line for the last resume probe (a page turning visible after a long hide asks the server
// with a deadline: ok, timeout, error) and the recovery reload that produced the page, if any
// (a page-cache restore, or a probe that got no answer); a dead client publishes nothing, so its
// record ages and leaves this live listing after two minutes (the app's instance query): a device
// in use that is missing here is a symptom, and the recovery reload's note is the evidence
const sync_age = x => typeof x.sync_time == 'number' && x.sync_time > 0 ? round((Date.now() - x.sync_time) / 1000) + 's' : '?'
function sync_note(x) {
  const parts = []
  const r = x.reloaded
  if (r && typeof r.time == 'number') {
    const why = r.reason == 'probe'
      ? `probe timeout after ${r.ms ?? '?'}ms, hidden ${round((r.hidden_ms ?? 0) / 1000)}s`
      : 'page-cache restore'
    parts.push(`reloaded ${round((Date.now() - r.time) / 1000)}s ago (${why})`)
  }
  const p = x.probe
  if (p && typeof p.time == 'number')
    parts.push(`probe ${p.outcome} ${p.ms ?? '?'}ms (hidden ${round((p.hidden_ms ?? 0) / 1000)}s, ${round((Date.now() - p.time) / 1000)}s ago)`)
  return parts.length ? '&nbsp;&nbsp;' + _.escape(parts.join(' · ')) : ''
}

// the WAKE HISTORY of an instance (app: `wakes`, oldest first, bounded to 8): latest wake in plain
// words plus earlier answer times newest first. Server data is treated as hostile: allow-listed
// fixed words only (unknown -> `?`), escaped before insertion, at most 8 tail entries inspected.
const WAKE_MAX = 8
const WAKE_OUTCOMES = new Set(['ok', 'restart', 'held', 'error'])
const WAKE_REASONS = new Set([
  "not the phone's app", 'the restart is off', 'another window', 'other windows unknown',
  'a save or read under way', 'a check under way', 'just restarted', 'hidden or offline',
])
const WAKE_DRY_REASONS = new Set([...WAKE_REASONS, 'could not confirm pending writes cleared'])
const WAKE_LATE_OUTCOMES = new Set(['ok', 'error', 'timeout'])
const WAKE_TRIGGERS = new Set(['timer', 'unavailable'])
const wake_unavailable = (e, dry) => wake_word(e.trigger ?? dry?.trigger, WAKE_TRIGGERS) == 'unavailable'
const WAKE_DRY_OUTCOMES = new Set(['restart', 'held', 'answered_first', 'read_failed'])
const WAKE_CODES = new Set([
  'cancelled', 'unknown', 'invalid-argument', 'deadline-exceeded', 'not-found', 'already-exists',
  'permission-denied', 'resource-exhausted', 'failed-precondition', 'aborted', 'out-of-range',
  'unimplemented', 'internal', 'unavailable', 'data-loss', 'unauthenticated',
])
const wake_word = (v, ok) => (typeof v == 'string' && ok.has(v) ? v : '?')
const wake_num = v => (typeof v == 'number' && Number.isFinite(v) && v >= 0 ? v : null)
const wake_obj = v => (v && typeof v == 'object' && !is_array(v) ? v : null)
const wake_sec = ms => (ms == null ? '?' : (ms / 1000).toFixed(1).replace(/\.0$/, '') + ' s')
function wake_away(ms) {
  if (ms == null) return '?'
  const total = round(ms / 1000)
  const d = Math.floor(total / 86400), h = Math.floor((total % 86400) / 3600), m = Math.floor((total % 3600) / 60), s = total % 60
  return d ? (h ? `${d}d ${h}h` : `${d}d`) : h ? (m ? `${h}h ${m}m` : `${h}h`) : m ? (s ? `${m}m ${s}s` : `${m}m`) : `${s}s`
}
function wake_unconfirmed(label, u) {
  const o = wake_obj(u)
  if (!o) return ''
  const ops = wake_num(o.ops)
  const n = ops ? Math.floor(ops) : 0
  const bits = []
  if (n > 0) bits.push(`${n} unconfirmed`)
  if (o.owes === true) bits.push('a hidden save owed')
  return bits.length ? `${label}: ${bits.join(', ')}` : ''
}
function wake_dry_text(d) {
  const o = wake_word(d.outcome, WAKE_DRY_OUTCOMES)
  const p = 'with the proposed write check, '
  if (o == 'restart') return p + 'would restart'
  if (o == 'held') return p + `would hold: ${wake_word(d.reason, WAKE_DRY_REASONS)}`
  if (o == 'answered_first') return p + 'not needed, the server answered first'
  if (o == 'read_failed') return p + (d.code === undefined ? 'not needed, the read failed' : `not needed, the read failed (${wake_word(d.code, WAKE_CODES)})`)
  return '?'
}
function wake_latest(e) {
  const t = wake_num(e.time)
  const ago = t != null && Number.isFinite(Date.now() - t) ? status_age(Date.now() - t) : '?'
  const away = wake_away(wake_num(e.hidden_ms))
  const o = wake_word(e.outcome, WAKE_OUTCOMES)
  const ms = wake_sec(wake_num(e.ms))
  const late = wake_obj(e.late)
  const dry = wake_obj(e.dry)
  const unavail = wake_unavailable(e, dry)
  let main = '?'
  if (o == 'ok') main = `the server answered in ${ms}`
  else if (o == 'error') main = e.code === undefined ? 'the read failed' : `the read failed (${wake_word(e.code, WAKE_CODES)})`
  else if (o == 'restart') main = unavail ? 'the read failed (unavailable), restart requested' : `no answer in ${ms}, restart requested`
  else if (o == 'held') {
    if (unavail) main = 'the read failed (unavailable)'
    else {
      main = `no answer in ${ms}`
      if (late) {
        const lo = wake_word(late.outcome, WAKE_LATE_OUTCOMES)
        if (lo == 'ok') main += `, answered after ${wake_sec(wake_num(late.ms))}`
        else if (lo == 'timeout') main += `, none in ${wake_sec(wake_num(late.ms))}`
        else if (lo == 'error') main += `, failed after ${wake_sec(wake_num(late.ms))}` + (late.code === undefined ? '' : ` (${wake_word(late.code, WAKE_CODES)})`)
        else main += ', ?'
      }
    }
  }
  const tail = [`wake ${ago} ago: away ${away}, ${main}`]
  if (dry) tail.push(wake_dry_text(dry))
  else if (o == 'held' && e.reason !== undefined) tail.push(`held: ${wake_word(e.reason, WAKE_REASONS)}`)
  const hide = wake_unconfirmed('at the hide', e.hide)
  const woke = wake_unconfirmed('at the wake', e.woke)
  if (hide) tail.push(hide)
  if (woke) tail.push(woke)
  return tail.join('; ')
}
function wake_brief(e) {
  const o = wake_word(e.outcome, WAKE_OUTCOMES)
  const ms = wake_sec(wake_num(e.ms))
  const late = wake_obj(e.late)
  const dry = wake_obj(e.dry)
  const unavail = wake_unavailable(e, dry)
  if (o == 'ok') return ms
  if (o == 'error') return e.code === undefined ? 'failed' : `failed (${wake_word(e.code, WAKE_CODES)})`
  if (o == 'restart') return unavail ? 'restart (unavailable)' : `restart (${ms})`
  if (o == 'held') {
    if (unavail) return 'failed (unavailable)'
    if (late) {
      const lo = wake_word(late.outcome, WAKE_LATE_OUTCOMES)
      if (lo == 'ok') return wake_sec(wake_num(late.ms))
      if (lo == 'timeout') return `none in ${wake_sec(wake_num(late.ms))}`
      if (lo == 'error') return late.code === undefined ? 'failed' : `failed (${wake_word(late.code, WAKE_CODES)})`
      return '?'
    }
    return `none in ${ms}`
  }
  return '?'
}
function wake_note(x) {
  const raw = x?.wakes
  if (!is_array(raw) || !raw.length) return ''
  const list = []
  for (let i = raw.length - 1; i >= 0 && raw.length - i <= WAKE_MAX; i--) {
    const e = wake_obj(raw[i])
    if (e) list.push(e)
  }
  if (!list.length) return ''
  const lines = [wake_latest(list[0])]
  if (list.length > 1) lines.push(`earlier: ${list.slice(1).map(wake_brief).join(', ')}`)
  return lines.map(l => '&nbsp;&nbsp;' + _.escape(l)).join('<br>')
}

// the vault side (design notes/design/mind_status_item.md): this item's hidden store carries
// `_status`, written by the vault bridge on each host as a read-modify-write of its own entry
// ({v, hosts: {host: {v, updated, boot, publisher, runs, finished, tasks, hosts, suspended_all,
// sync_loop, unreadable, omitted}}}; the field contract is lib/mindpage_status.py), and `_owner`,
// provisioned here at welcome (the bridge only updates the store, never creates it). Every time
// is absolute (ms) and the ages tick with the per-second task above. Read-only: the actions
// live on #vault, whose store is read here for the run links only. v1 presents ONE observation,
// the entry with the newest `updated`; the other publishing hosts appear in the hosts table.
const STATUS_STALE_MS = 3 * 60000 // three of the bridge's 60 s heartbeats
const COORDINATOR_STALE_MS = 180000 // lib/task_coordinator.py STALE_THRESHOLD
const status_hosts = () => _this._global_store._status?.hosts ?? {}
const vault_listing = () => _item('#vault', { silent: true })?._global_store?._bridge ?? null

// the snapshot: the publishing host whose entry is the newest, or null without any
function status_snapshot(hosts) {
  let best = null
  for (const [host, entry] of entries(hosts)) {
    if (typeof entry?.updated != 'number') continue
    if (!best || entry.updated > best.entry.updated) best = { host, entry }
  }
  return best
}

// an age as list_agents.sh prints it (`2h05m`, `3m02s`, `7s`); never negative
function status_age(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  const pad = n => String(n).padStart(2, '0')
  return d ? `${d}d${pad(h)}h${pad(m)}m` : h ? `${h}h${pad(m)}m` : m ? `${m}m${pad(r)}s` : `${r}s`
}

// literal text as a markdown table cell (the #vault item's rule: line breaks flattened, every
// ASCII punctuation character backslash-escaped, so a pipe cannot split the row and markup
// stays text); an empty value is `·` (the table helper needs a value in every column)
const status_cell = text =>
  text == null || text === '' ? '·' : String(text).replace(/\r\n|\r|\n/g, ' ').replace(/[!-\/:-@\[-`{-~]/g, c => '\\' + c)
const status_warn = text => `<span class="warn">${_.escape(text)}</span>`

// the display forms (owner feedback 2026-09-24): a host without its `.local` suffix, an agent
// without its `_agent` suffix, an age with its `ago` and a cost with its `(sub)` kept on one
// line, a state id in code style
const status_host_name = host => (host == null ? host : String(host).replace(/\.local$/, ''))
const status_agent_name = agent => (agent == null ? agent : String(agent).replace(/_agent$/, ''))
const status_ago = ms => status_age(ms) + '&nbsp;ago'
const status_id = id => (id == null || id === '' ? '·' : '`' + String(id).replace(/[`\\]/g, '') + '`')

// the app's clickable tag markup for an item (as the #vault item renders its item cells)
function status_item_link(id) {
  const item = _item(id, { silent: true })
  const name = item?.name || id
  return `<mark class="link" title="${_.escape(name)}" onmousedown="_handleTagClick('${_this.id}','${_.escape(name)}','${_.escape(name)}',event)" onclick="event.preventDefault();event.stopPropagation();">${_.escape(name)}</mark>`
}

// the coordinator's roles over the complete observed set (lib/task_coordinator.py read_status):
// live within its threshold; the live host started last is primary; a suspension wins
function status_roles(coordinator, suspended_all, now) {
  const live = entries(coordinator).filter(([, h]) => typeof h.heartbeat == 'number' && now - h.heartbeat <= COORDINATOR_STALE_MS)
  const primary = live.length ? live.reduce((a, b) => ((b[1].started ?? 0) > (a[1].started ?? 0) ? b : a))[0] : null
  const roles = {}
  for (const [name, h] of entries(coordinator))
    roles[name] = suspended_all || h.suspended ? 'suspended' : live.some(([n]) => n == name) ? (name == primary ? 'primary' : 'standby') : 'stale'
  return roles
}

// the hosts table: every publishing host (its listing age, stale after three heartbeats) and
// every coordinator host of the snapshot (its role, status, heartbeat age, running tasks)
function status_host_rows(hosts, snapshot, now) {
  const coordinator = snapshot?.entry.hosts ?? {}
  const roles = status_roles(coordinator, snapshot?.entry.suspended_all ?? false, now)
  const names = [...new Set([...keys(hosts), ...keys(coordinator)])].sort()
  return names.map(name => {
    const entry = hosts[name]
    const listed = typeof entry?.updated == 'number' ? status_ago(now - entry.updated) + (now - entry.updated > STATUS_STALE_MS ? ' ' + status_warn('stale') : '') : '·'
    const boot = typeof entry?.boot == 'number' ? status_age(now - entry.boot) : '·'
    const h = coordinator[name]
    const role = h ? (roles[name] == 'stale' ? status_warn('stale') : roles[name]) : '·'
    const heartbeat = typeof h?.heartbeat == 'number' ? status_ago(now - h.heartbeat) : '·'
    const tasks = h?.running_tasks?.length ? h.running_tasks.map(status_cell).join(', ') : '·'
    return [status_cell(status_host_name(name)), listed, boot, role, status_cell(h?.status), heartbeat, tasks]
  })
}

// the footer under every section, one line per part (owner feedback: no wrapping): the
// snapshot's origin, the bridge's own listing (from the #vault store, read at every tick), the
// sync loop's shared observation, the unreadable count, and the vault item's actions link
function status_stamp(snapshot, bridge, now) {
  if (!snapshot) return ['no status yet: the bridge publishes one when it starts']
  const parts = [`snapshot from ${status_cell(status_host_name(snapshot.host))} at ${new Date(snapshot.entry.updated).toLocaleTimeString()} (${status_ago(now - snapshot.entry.updated)})`]
  if (typeof bridge?.updated == 'number') parts.push(`bridge on ${status_cell(status_host_name(bridge.host))} listed ${status_ago(now - bridge.updated)}` + (typeof bridge.boot == 'number' ? `, up ${status_age(now - bridge.boot)}` : ''))
  const loop = snapshot.entry.sync_loop
  if (loop) {
    const last = loop.last_run ? `last run ${status_cell(loop.last_run.status)}` : 'no last result'
    const when = typeof loop.time == 'number' ? ` at ${new Date(loop.time).toLocaleTimeString()} (${status_ago(now - loop.time)})` : ''
    parts.push(`sync loop ${loop.paused ? 'paused, ' : ''}${last}${when}, ${loop.holds} holds, ${loop.pending} pending`)
  }
  if (snapshot.entry.unreadable) parts.push(`${snapshot.entry.unreadable} unreadable state files`)
  const vault = _item('#vault', { silent: true })
  if (vault) parts.push(`actions on ${status_item_link(vault.id)}`)
  return parts
}

// the running rows of the snapshot: the state id, the agent or run name, the host, the elapsed
// since the start (a dead row's too), the cost, the status (`dead` for a state file whose pid is
// gone: an orphan clean.sh moves; `@host` for another host's file, unjudged), and the chat or
// task item the #vault listing names for the bridge's run id
function status_run_rows(snapshot, bridge, now) {
  return (snapshot?.entry.runs ?? []).map(r => {
    const status = r.alive === false ? status_warn('dead') : r.alive == null ? '@' + status_cell(status_host_name(r.host)) : 'running'
    const item = r.run && bridge?.runs?.[r.run]?.item
    return [status_id(r.state), status_name(r), status_cell(status_host_name(r.host)), typeof r.started == 'number' ? status_age(now - r.started) : '·', status_cost(r), status, item ? status_item_link(item) : '·']
  })
}
// the agent and run names as list_agents.sh joins them (the agent without its `_agent` suffix)
const status_name = r => status_cell([status_agent_name(r.agent), r.name].filter(Boolean).join(' / '))
const status_cost = r => (typeof r.cost == 'number' ? '$' + r.cost.toFixed(2) : '·') + (r.subscription ? '&nbsp;(sub)' : '')

// the finished rows of the day (the newest first as published): the finish age, or the last
// write's age for a file clean.sh moved (no finish fields, nothing invented), the elapsed, the
// status with the error's first line, the cost
function status_finished_rows(snapshot, now) {
  return (snapshot?.entry.finished ?? []).map(r => {
    const when = typeof r.finished == 'number' ? status_ago(now - r.finished) : typeof r.modified == 'number' ? 'written ' + status_ago(now - r.modified) : '·'
    const status = r.status == null ? '·' : r.status == 'ok' ? 'ok' : status_warn(r.status) + (r.error ? ' ' + status_cell(r.error) : '')
    return [status_id(r.state), status_name(r), status_cell(status_host_name(r.host)), when, typeof r.elapsed == 'number' ? status_age(r.elapsed * 1000) : '·', status, status_cost(r)]
  })
}

// the tasks of the snapshot: the location, the next run (`running` while a coordinator file
// lists the task as running, else `due` or the countdown), the last run's age, and the host:
// the one running the task now, else the last run's (with the host's suspension when any);
// ordered by state as list_tasks.sh orders them: running, due, then by the next run's time,
// the unscheduled last, alphabetical by name within a state
function status_task_rows(snapshot, now) {
  const coordinator = snapshot?.entry.hosts ?? {}
  const suspended_all = snapshot?.entry.suspended_all ?? false
  const running = {} // task name -> the host whose coordinator file lists it as running
  for (const [host, h] of entries(coordinator)) for (const name of h.running_tasks ?? []) running[name] = host
  const state = t => (running[t.name] ? 0 : typeof t.next_run != 'number' ? 3 : t.next_run <= now ? 1 : 2)
  const tasks = [...(snapshot?.entry.tasks ?? [])].sort((a, b) => state(a) - state(b) || (state(a) == 2 ? a.next_run - b.next_run : 0) || String(a.name).localeCompare(String(b.name)))
  return tasks.map(t => {
    const on = running[t.name]
    const next = on ? 'running' : typeof t.next_run != 'number' ? '·' : t.next_run <= now ? 'due' : status_age(t.next_run - now)
    const last = typeof t.last_run == 'number' ? status_ago(now - t.last_run) : '·'
    const host = on ?? t.host
    const suspended = suspended_all || coordinator[host]?.suspended ? ' ' + status_warn('suspended') : ''
    return [status_cell(t.task), next, last, status_cell(status_host_name(host)) + suspended]
  })
}

// the Obsidian Sync client of each publishing host (the entry's `obsidian`, from the plugin's
// status file): one line, in the warning style unless synced and fresh (a file no longer
// rewritten means the plugin's writer stopped: a dead window, a stalled renderer), with the
// retry and skip backlogs and the client's error flag (its messages are in the log); the
// client's log tail in a fold-out remembered like the finished runs
function status_sync_html(hosts) {
  const parts = []
  for (const name of keys(hosts).sort()) {
    const o = hosts[name]?.obsidian
    if (!o) continue
    const bits = [o.status]
    if (o.paused) bits.push('paused')
    if (!o.fresh) bits.push('stale')
    if (o.retries) bits.push(`${o.retries} retries`)
    if (o.skipped) bits.push(`${o.skipped} skipped`)
    if (o.error) bits.push('error')
    const text = _.escape(bits.join(' · '))
    const ok = o.status == 'synced' && o.fresh && !o.paused && !o.error
    parts.push(`<p><em>sync on ${_.escape(status_host_name(name))}: ${ok ? text : `<span class="warn">${text}</span>`}</em></p>`)
    if (o.log?.length) parts.push(`<details data-fold="sync-${_.escape(name)}"><summary onclick="event.stopPropagation()">sync log</summary><div class="log">${o.log.map(l => `<div title="${_.escape(l)}">${_.escape(l)}</div>`).join('')}</div></details>`)
  }
  return parts.join('')
}

function status_hosts_md(now) {
  const hosts = status_hosts()
  const rows = status_host_rows(hosts, status_snapshot(hosts), now)
  return rows.length ? table(rows, { headers: ['host', 'listed', 'boot', 'role', 'status', 'heartbeat', 'tasks'], alignments: 'lrrllrl' }) : '_no hosts yet_'
}

// the footer: every part its own paragraph, so nothing wraps (the css clips a long one)
function status_footer_md(now) {
  return status_stamp(status_snapshot(status_hosts()), vault_listing(), now).map(part => '_' + part + '_').join('\n\n')
}

function status_runs_html(now) {
  const snapshot = status_snapshot(status_hosts())
  const rows = status_run_rows(snapshot, vault_listing(), now)
  const running = rows.length ? marked.parse(table(rows, { headers: ['state', 'agent', 'host', 'elapsed', 'cost', 'status', 'item'], alignments: 'lllrrll' })) : marked.parse('_none_')
  const finished = status_finished_rows(snapshot, now)
  const omitted = snapshot?.entry.omitted
  const more = omitted ? ` (${keys(omitted).map(k => `${omitted[k]} ${k} omitted`).join(', ')})` : ''
  const body = finished.length ? marked.parse(table(finished, { headers: ['state', 'agent', 'host', 'finished', 'elapsed', 'status', 'cost'], alignments: 'lllrrlr' })) : marked.parse('_none_')
  return running + `<details data-fold="finished"><summary onclick="event.stopPropagation()">finished (24 h): ${finished.length}${_.escape(more)}</summary>${body}</details>`
}

function status_tasks_md(now) {
  const rows = status_task_rows(status_snapshot(status_hosts()), now)
  return rows.length ? table(rows, { headers: ['task', 'next', 'last', 'host'], alignments: 'lrrl' }) : '_none_'
}

// render into one of this item's own elements, skipping an unchanged rendering (the #vault
// item's idiom); a fold-out's open state is remembered by name in this tab's item state and
// re-applied after any replacement (an in-place rewrite, or the app's re-render of the item)
function status_render(selector, render) {
  const div = elem(selector)
  if (!div) return
  const html = render()
  if (div._status_html === html) return
  div._status_html = html
  div.innerHTML = html
  const open = (_this.store._status_open ??= {})
  for (const d of Array.from(div.querySelectorAll?.('details[data-fold]') ?? [])) {
    if (open[d.dataset.fold]) d.open = true
    d.addEventListener?.('toggle', () => (open[d.dataset.fold] = d.open))
  }
}

function update_vault_status() {
  const now = Date.now()
  status_render('.tasks', () => marked.parse(status_tasks_md(now)))
  status_render('.runs', () => status_runs_html(now))
  status_render('.hosts', () => marked.parse(status_hosts_md(now)))
  status_render('.sync', () => status_sync_html(status_hosts()))
  status_render('.footer', () => marked.parse(status_footer_md(now)))
}

// this store's changes (the bridge's entries; this tab's provisioning): the sections rewritten
// in place; true tells the app the change is rendered, so it skips the re-render it forces on
// a remote delivery (the #vault item's contract, design mind_vault_item 14)
function _on_global_store_change(id) {
  if (id != _this.id) return
  update_vault_status()
  return true
}

// provision the store at app startup (the bridge never creates it), once, without the
// re-render the app forces on a save
function _on_welcome() {
  if (_this._global_store._owner) return
  _this._global_store._owner = {}
  _this.save_global_store({ invalidate_elem_cache: false })
}
```
#_welcome #_util/core #_util/math
