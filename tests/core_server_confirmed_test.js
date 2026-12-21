#!/usr/bin/env node
// plain-node table for when_server_confirmed (util/core.js, extracted by name): the welcome gate
// shared by the pusher, the updater and the sharer. an app without the flag (undefined) runs at
// once; a confirmed corpus (true) runs at once; an unconfirmed one (false) polls as an item task,
// retrying every 250ms and running exactly once when the flag flips, finishing the task (null)
// with the run's completion so a rejection propagates. run: node tests/core_server_confirmed_test.js
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const core = fs.readFileSync(path.join(__dirname, '..', 'util', 'core.js'), 'utf8')
const src = core.match(/\nfunction when_server_confirmed\(item, name, f\) \{[\s\S]*?\n\}\n/)
if (!src) throw new Error('when_server_confirmed not found in util/core.js')

const fake = server_confirmed => {
  const window = { _server_confirmed: server_confirmed }
  const item = { logs: [], tasks: {}, log: msg => item.logs.push(msg) }
  item.dispatch_task = (name, fn, delay) => (item.tasks[name] = { fn, delay })
  const when_server_confirmed = new Function('window', `${src[0]}\nreturn when_server_confirmed`)(window)
  return { window, item, when_server_confirmed }
}

;(async () => {
  // an app without the flag, and a confirmed corpus: run at once, returning f's completion
  for (const flag of [undefined, true]) {
    const { item, when_server_confirmed } = fake(flag)
    let runs = 0
    assert.equal(await when_server_confirmed(item, 't', async () => ++runs), 1, `flag ${flag}: f's result returned`)
    assert.equal(runs, 1)
    assert.deepEqual(item.tasks, {}, `flag ${flag}: no task dispatched`)
  }

  // an unconfirmed corpus: a task polls; f runs exactly once when the flag flips
  const { window, item, when_server_confirmed } = fake(false)
  let runs = 0
  assert.equal(when_server_confirmed(item, 't', async () => void runs++), undefined)
  assert.equal(item.logs.length, 1, 'the wait is logged once')
  const task = item.tasks['t']
  assert.equal(task.delay, 250)
  assert.equal(task.fn(), 250, 'retries while unconfirmed')
  assert.equal(task.fn(), 250)
  assert.equal(runs, 0, 'no run while unconfirmed')
  window._server_confirmed = true
  assert.equal(await task.fn(), null, 'runs and finishes the task when confirmed')
  assert.equal(runs, 1, 'ran exactly once')

  // a rejected run propagates through the returned completion (task error handling)
  window._server_confirmed = false
  when_server_confirmed(item, 'u', async () => {
    throw new Error('boom')
  })
  window._server_confirmed = true
  await assert.rejects(item.tasks['u'].fn(), /boom/)

  // the three CALL SITES (extracted by name): each welcome hook routes through the gate — the
  // pusher's and updater's async initializers, the sharer's synchronous pass — running at once
  // for an absent or true flag and exactly once after a false flag flips (nine schedules)
  const hook = file => {
    const m = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').match(/\nfunction _on_welcome\(\) \{[\s\S]*?\n\}\n/)
    if (!m) throw new Error(`_on_welcome not found in ${file}`)
    return m[0]
  }
  for (const [file, callee] of [
    ['pusher.js', 'init_pusher'],
    ['updater.js', 'init_updater'],
    ['sharer.js', null],
  ]) {
    for (const flag of [undefined, true, false]) {
      const { window, item, when_server_confirmed } = fake(flag)
      let runs = 0
      const run = () => void runs++
      const deps = {
        when_server_confirmed,
        _this: item,
        init_pusher: async () => run(),
        init_updater: async () => run(),
        each: (xs, f) => xs.forEach(f),
        _items: () => [{}],
        _update_shared: () => run(),
        _update_shared_deps: () => {},
      }
      const _on_welcome = new Function(...Object.keys(deps), `${hook(file)}\nreturn _on_welcome`)(...Object.values(deps))
      const out = _on_welcome()
      if (flag === false) {
        assert.equal(runs, 0, `${file} flag false: held`)
        assert.equal(item.tasks[Object.keys(item.tasks)[0]].fn(), 250, `${file}: retries while unconfirmed`)
        window._server_confirmed = true
        assert.equal(await item.tasks[Object.keys(item.tasks)[0]].fn(), null, `${file}: finishes when confirmed`)
      } else {
        await out
        assert.deepEqual(item.tasks, {}, `${file} flag ${flag}: no task`)
      }
      assert.equal(runs, 1, `${file} flag ${flag}: ran exactly once${callee ? ` (${callee})` : ''}`)
    }
  }
  // MindBox scroll helpers (util/core.js, extracted by name): function-local window._scroller?.()
  // lookup with document.body fallback. Verify absent, returning body, and returning a distinct
  // element with different coordinates (both trigger and no-op directions, zero stray writes).
  const mbSrc = core.match(/\nclass MindBox \{[\s\S]*\n\}\n?$/)
  if (!mbSrc) throw new Error('class MindBox not found in util/core.js')
  const makeMindBoxEnv = (mode, opts = {}) => {
    const bodyWrites = []
    const altWrites = []
    let bodyTop = 0
    let altTop = 0
    const mkScroller = (get, set, writes) => ({
      get scrollTop() { return get() },
      set scrollTop(v) { writes.push(['scrollTop', v]); set(v) },
      scrollTo(x, y) { writes.push(['scrollTo', x, y]); set(y) },
      scrollBy(x, y) { writes.push(['scrollBy', x, y]) },
    })
    const body = mkScroller(() => bodyTop, v => { bodyTop = v }, bodyWrites)
    const alt = mkScroller(() => altTop, v => { altTop = v }, altWrites)
    const scrollCalls = []
    const timers = []
    const header = { offsetTop: 600 }
    const superTarget = { offsetTop: opts.targetOffsetTop ?? 1000 }
    const textarea = { focus() {}, setSelectionRange() {}, value: '' }
    const containerTarget = {
      getAttribute: () => 'it1',
      querySelector: s => (s == 'textarea' ? textarea : null),
      closest: s => (s == '.super-container' ? superTarget : null),
    }
    const document = {
      body,
      querySelector: s =>
        s == '.header' ? header : s == '.super-container.target' ? superTarget : s == '.container.target' ? containerTarget : null,
    }
    const window = {}
    if (mode == 'body') window._scroller = () => body
    if (mode == 'alt') window._scroller = () => alt
    if ('pageTop' in opts) window._page_top = () => opts.pageTop
    const deps = {
      window,
      document,
      navigator: { maxTouchPoints: 0 },
      visualViewport: { height: 800 },
      console: { warn() {}, error() {} },
      setTimeout: fn => { timers.push(fn); return timers.length },
      _scroll_to: y => scrollCalls.push(y),
      _update_dom: () => Promise.resolve(),
      _item: () => ({ text: '' }),
      _zwsp_offset: (v, i) => i,
    }
    const MindBox = new Function(...Object.keys(deps), `${mbSrc[0]}\nreturn MindBox`)(...Object.values(deps))
    return {
      MindBox,
      setTops: (active, inactive) => {
        if (mode == 'alt') { altTop = active; bodyTop = inactive }
        else { bodyTop = active; altTop = inactive }
      },
      flushTimers: () => { while (timers.length) timers.shift()() },
      scrollCalls,
      bodyWrites,
      altWrites,
    }
  }
  for (const mode of ['absent', 'body', 'alt']) {
    // MindBox.scroll_to_header
    const e1 = makeMindBoxEnv(mode)
    e1.setTops(900, 100) // active > header (600), inactive <= header
    e1.MindBox.scroll_to_header()
    e1.setTops(100, 900) // active <= header, inactive > header -> must not scroll
    e1.MindBox.scroll_to_header()
    assert.deepEqual(e1.scrollCalls, [600], `scroll_to_header (${mode})`)
    assert.deepEqual([e1.bodyWrites, e1.altWrites], [[], []], `scroll_to_header stray writes (${mode})`)

    // MindBox.scroll_to_target (target=1000, header=600, vh=800 -> band [top, top+600])
    const e2 = makeMindBoxEnv(mode)
    e2.setTops(200, 800) // outside active band, inside inactive band -> scrolls to 800
    e2.MindBox.scroll_to_target()
    await Promise.resolve()
    e2.setTops(800, 200) // inside active band, outside inactive band -> no scroll
    e2.MindBox.scroll_to_target()
    await Promise.resolve()
    assert.deepEqual(e2.scrollCalls, [800], `scroll_to_target (${mode})`)
    assert.deepEqual([e2.bodyWrites, e2.altWrites], [[], []], `scroll_to_target stray writes (${mode})`)

    // MindBox.edit_target (already editing textarea -> deferred scroll check)
    const e3 = makeMindBoxEnv(mode)
    e3.setTops(200, 800)
    e3.MindBox.edit_target()
    await Promise.resolve()
    e3.flushTimers()
    e3.setTops(800, 200)
    e3.MindBox.edit_target()
    await Promise.resolve()
    e3.flushTimers()
    assert.deepEqual(e3.scrollCalls, [800], `edit_target (${mode})`)
    assert.deepEqual([e3.bodyWrites, e3.altWrites], [[], []], `edit_target stray writes (${mode})`)
  }

  // MindBox scroll helpers with window._page_top (present vs absent fallback to header.offsetTop):
  // when resting at _page_top (620 > header.offsetTop 600), scroll_to_header must not pull back to 600;
  // when scrolled past 620 it lands on 620; high targets (700 - 800/4 = 500) clamp to 620 in both
  // scroll_to_target and edit_target; when _page_top is absent all three fall back to header.offsetTop (600);
  // and a numeric 0 from _page_top is honored rather than falling back.
  for (const [label, opts, expectedTop] of [
    ['present (620)', { pageTop: 620, targetOffsetTop: 700 }, 620],
    ['absent (fallback 600)', { targetOffsetTop: 700 }, 600],
  ]) {
    const h = makeMindBoxEnv('alt', opts)
    h.setTops(620, 0) // at band top: no-op when _page_top=620, scrolls to 600 when absent
    h.MindBox.scroll_to_header()
    h.setTops(900, 0) // scrolled past top: lands on expectedTop
    h.MindBox.scroll_to_header()
    assert.deepEqual(
      h.scrollCalls,
      'pageTop' in opts ? [expectedTop] : [expectedTop, expectedTop],
      `scroll_to_header _page_top ${label}`,
    )

    const t = makeMindBoxEnv('alt', opts)
    t.setTops(900, 0) // target 700 < scrollTop 900 -> target - vh/4 = 500, clamps to expectedTop
    t.MindBox.scroll_to_target()
    await Promise.resolve()
    assert.deepEqual(t.scrollCalls, [expectedTop], `scroll_to_target _page_top ${label}`)

    const ed = makeMindBoxEnv('alt', opts)
    ed.setTops(900, 0)
    ed.MindBox.edit_target()
    await Promise.resolve()
    ed.flushTimers()
    assert.deepEqual(ed.scrollCalls, [expectedTop], `edit_target _page_top ${label}`)
  }

  // _page_top returning 0 (falsy) is used directly, not replaced by header.offsetTop (600)
  const z = makeMindBoxEnv('alt', { pageTop: 0, targetOffsetTop: 100 })
  z.setTops(10, 0)
  z.MindBox.scroll_to_header()
  assert.deepEqual(z.scrollCalls, [0], 'scroll_to_header honors _page_top() === 0')

  console.log('core_server_confirmed_test: ok')
})()
