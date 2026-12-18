#!/usr/bin/env node
// plain-node table for the #keys item (keys.md, keys.js): packing and unpacking device-local
// keys through `_this._global_store` / `save_global_store`, bare `/keys` status, `/keys clear`,
// missing keys, empty unpack, replacing an earlier pack, write-failure rollback/preservation,
// shared-origin and fixed-shared-view refusals, store shape, zero secret leakage across every
// produced text, `_TALKER_KEY_SPECS` parity with talker.js, and item-text hygiene.
// run: node external/mind.items/tests/keys_test.js
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const rootDir = path.join(__dirname, '..')
const keysJs = fs.readFileSync(path.join(rootDir, 'keys.js'), 'utf8')
const keysMd = fs.readFileSync(path.join(rootDir, 'keys.md'), 'utf8')
const talkerJs = fs.readFileSync(path.join(rootDir, 'talker.js'), 'utf8')
const updaterJs = fs.readFileSync(path.join(rootDir, 'updater.js'), 'utf8')

let failures = 0
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ': ' + JSON.stringify(actual) + ' != ' + JSON.stringify(expected)}`)
}

// Made-up secret values only (never real keys or tokens).
const SECRETS = {
  github: 'FAKE_GH_TOKEN_alpha_918273',
  githubOld: 'FAKE_GH_TOKEN_old_445566',
  githubNew: 'FAKE_GH_TOKEN_second_778899',
  soniox: 'FAKE_SONIOX_KEY_beta_192837',
  sonioxNew: 'FAKE_SONIOX_KEY_second_665544',
  xai: 'FAKE_XAI_KEY_gamma_564738',
  gemini: 'FAKE_GEMINI_KEY_delta_901234',
  argSecret: 'FAKE_ACCIDENTAL_ARG_SECRET_551122',
}
const ALL_SECRET_VALUES = Object.values(SECRETS)

// Every text produced by the item across every scenario below (modals, console, item log,
// item writes, command return values, thrown error messages).
const allProducedTexts = []
const recordText = (channel, value) => {
  if (value === undefined) return
  allProducedTexts.push({ channel, text: typeof value == 'string' ? value : JSON.stringify(value) })
}

function makeStorage(initial = {}, { failGetOn = null, failSetOn = null, failMessageWithValue = false } = {}) {
  const map = new Map(Object.entries(initial))
  const ops = []
  return {
    map,
    ops,
    getItem(k) {
      ops.push(['get', k])
      if (failGetOn && failGetOn === k) {
        const msg = failMessageWithValue ? `storage read denied for ${map.get(k) ?? ''}` : `read failed for ${k}`
        throw new Error(msg)
      }
      return map.has(k) ? map.get(k) : null
    },
    setItem(k, v) {
      ops.push(['set', k])
      if (failSetOn && failSetOn === k) {
        const msg = failMessageWithValue ? `QuotaExceeded storing ${v}` : `write failed for ${k}`
        throw new Error(msg)
      }
      map.set(k, String(v))
    },
    removeItem(k) {
      ops.push(['remove', k])
      map.delete(k)
    },
  }
}

function makeEnv({
  storage = makeStorage(),
  store = {},
  sharedOrigin = false,
  search = '',
  readonly = false,
  now = 1766000000000,
  failSave = false,
  trapStore = false,
  trapStorage = false,
} = {}) {
  const calls = {
    modals: [],
    saves: [],
    console: [],
    itemLog: [],
    itemWrites: [],
    storeReads: 0,
    storageAccesses: 0,
  }
  const fakeConsole = {}
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    fakeConsole[level] = (...args) => {
      const line = args.map(a => (typeof a == 'string' ? a : String(a))).join(' ')
      calls.console.push([level, line])
      recordText(`console.${level}`, line)
    }
  }
  const itemHandle = {
    id: 'keys-item-id',
    name: '#keys',
    save_global_store(opts) {
      calls.saves.push(opts)
      if (failSave) throw new Error(`save failed: ${JSON.stringify(store)}`)
    },
    log(m) {
      calls.itemLog.push(['log', m])
      recordText('_this.log', m)
    },
    warn(m) {
      calls.itemLog.push(['warn', m])
      recordText('_this.warn', m)
    },
    error(m) {
      calls.itemLog.push(['error', m])
      recordText('_this.error', m)
    },
    debug(m) {
      calls.itemLog.push(['debug', m])
      recordText('_this.debug', m)
    },
    write(t) {
      calls.itemWrites.push(t)
      recordText('_this.write', t)
    },
  }
  Object.defineProperty(itemHandle, '_global_store', {
    get() {
      calls.storeReads++
      if (trapStore) throw new Error('store must not be read here')
      return store
    },
  })
  Object.defineProperty(itemHandle, 'global_store', {
    get() {
      calls.storeReads++
      if (trapStore) throw new Error('global_store must not be read here')
      return store
    },
    set() {
      calls.storeReads++
      if (trapStore) throw new Error('global_store must not be written here')
    },
  })

  const RealDate = Date
  class FakeDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [now]))
    }
    static now() {
      return now
    }
  }

  const win = {
    _shared_origin: sharedOrigin,
    _readonly: readonly,
    location: { search, hostname: 'example.test' },
  }

  const ctx = {
    window: win,
    location: win.location,
    URLSearchParams,
    Date: FakeDate,
    console: fakeConsole,
    _this: itemHandle,
    _modal(arg) {
      const content = typeof arg == 'string' ? arg : arg?.content
      calls.modals.push(content)
      recordText('modal', content)
      return Promise.resolve(true)
    },
    _modal_alert(msg) {
      calls.modals.push(msg)
      recordText('modal_alert', msg)
      return Promise.resolve(undefined)
    },
  }
  Object.defineProperty(ctx, 'localStorage', {
    get() {
      calls.storageAccesses++
      if (trapStorage) throw new Error('localStorage must not be accessed here')
      return storage
    },
    configurable: true,
    enumerable: true,
  })

  vm.createContext(ctx)
  vm.runInContext(keysJs, ctx)

  const cmd = args => {
    const raw = typeof args == 'string' ? args : ''
    const words = raw.trim() ? raw.trim().split(/\s+/) : ['']
    try {
      const ret = vm.runInContext('_on_command_keys', ctx)(raw, ...words)
      recordText('return', ret)
      return ret
    } catch (e) {
      recordText('throw', e?.message ?? String(e))
      throw e
    }
  }

  return { ctx, cmd, calls, store, storage, setNow: t => (now = t) }
}

// 1. Pack all four keys, inspect bare `/keys`, unpack onto a second device, inspect empty `/keys`.
{
  const sharedStore = {}
  const t1 = 1766012345000
  const oldDev = makeEnv({
    store: sharedStore,
    now: t1,
    storage: makeStorage({
      mindpage_github_token: SECRETS.github,
      mindpage_soniox_api_key: SECRETS.soniox,
      mindpage_xai_api_key: SECRETS.xai,
      mindpage_gemini_api_key: SECRETS.gemini,
      unrelated_pref: 'keep-me',
    }),
  })
  const retPack = oldDev.cmd('pack')
  check('pack all 4: returns undefined (clears MindBox) and saves once', [retPack, oldDev.calls.saves], [
    undefined,
    [{ invalidate_elem_cache: false }],
  ])
  check('pack all 4: store holds ONLY keys and at (exact 4 keys and timestamp)', [
    Object.keys(sharedStore).sort(),
    sharedStore.at,
    sharedStore.keys,
  ], [
    ['at', 'keys'],
    t1,
    {
      mindpage_github_token: SECRETS.github,
      mindpage_soniox_api_key: SECRETS.soniox,
      mindpage_xai_api_key: SECRETS.xai,
      mindpage_gemini_api_key: SECRETS.gemini,
    },
  ])
  check('pack all 4: modal names all 4 keys and reports none missing', oldDev.calls.modals, [
    'Packed (4): GitHub token, Soniox, xAI, Gemini\nNot on this device: none',
  ])

  // Bare `/keys` on the second device before unpacking
  const newDev = makeEnv({
    store: sharedStore,
    now: t1 + 60_000,
    storage: makeStorage({
      mindpage_github_token: SECRETS.githubOld,
      other_device_pref: 'stay-intact',
    }),
  })
  const retStatus = newDev.cmd('')
  const expectedTime = new Date(t1).toLocaleString()
  check('bare /keys: returns undefined, does not save, shows packed names and time', [
    retStatus,
    newDev.calls.saves.length,
    newDev.calls.modals[0],
  ], [
    undefined,
    0,
    `Packed (4): GitHub token, Soniox, xAI, Gemini\nPacked at: ${expectedTime}`,
  ])

  // `/keys unpack` on the new device replaces existing key, keeps unrelated key, empties store
  const retUnpack = newDev.cmd('unpack')
  check('unpack all 4: returns undefined, saves empty store once', [
    retUnpack,
    newDev.calls.saves,
    Object.keys(sharedStore),
  ], [
    undefined,
    [{ invalidate_elem_cache: false }],
    [],
  ])
  check('unpack all 4: writes all 4 keys into localStorage (replacing existing, keeping unrelated)', {
    github: newDev.storage.map.get('mindpage_github_token'),
    soniox: newDev.storage.map.get('mindpage_soniox_api_key'),
    xai: newDev.storage.map.get('mindpage_xai_api_key'),
    gemini: newDev.storage.map.get('mindpage_gemini_api_key'),
    unrelated: newDev.storage.map.get('other_device_pref'),
  }, {
    github: SECRETS.github,
    soniox: SECRETS.soniox,
    xai: SECRETS.xai,
    gemini: SECRETS.gemini,
    unrelated: 'stay-intact',
  })
  check('unpack all 4: modal lists written key names and notes empty store', newDev.calls.modals[1],
    'Unpacked (4): GitHub token, Soniox, xAI, Gemini\nThe hidden store is now empty.',
  )

  // Bare `/keys` after unpack reports empty
  newDev.cmd('')
  check('bare /keys after unpack: says nothing is packed and does not save', [
    newDev.calls.modals[2],
    newDev.calls.saves.length,
  ], [
    'Nothing is packed.',
    1,
  ])
}

// 2. Device lacking one key (and whitespace-only treated as missing).
{
  const sharedStore = {}
  const dev = makeEnv({
    store: sharedStore,
    now: 1766020000000,
    storage: makeStorage({
      mindpage_github_token: SECRETS.github,
      mindpage_soniox_api_key: SECRETS.soniox,
      mindpage_xai_api_key: '   ',
      mindpage_gemini_api_key: SECRETS.gemini,
    }),
  })
  dev.cmd('pack')
  check('lacking one key: store holds only the 3 present keys and time', [
    Object.keys(sharedStore).sort(),
    Object.keys(sharedStore.keys),
  ], [
    ['at', 'keys'],
    ['mindpage_github_token', 'mindpage_soniox_api_key', 'mindpage_gemini_api_key'],
  ])
  check('lacking one key: modal names the 3 packed keys and the 1 missing key', dev.calls.modals[0],
    'Packed (3): GitHub token, Soniox, Gemini\nNot on this device: xAI',
  )

  // Unpacking writes only those 3 keys and leaves an existing xAI key on the receiving device untouched
  const target = makeEnv({
    store: sharedStore,
    storage: makeStorage({ mindpage_xai_api_key: SECRETS.xai }),
  })
  target.cmd('unpack')
  check('lacking one key unpack: writes the 3 packed keys, preserves receiver xAI, empties store', [
    target.storage.map.get('mindpage_github_token'),
    target.storage.map.get('mindpage_soniox_api_key'),
    target.storage.map.get('mindpage_xai_api_key'),
    target.storage.map.get('mindpage_gemini_api_key'),
    Object.keys(sharedStore),
  ], [
    SECRETS.github,
    SECRETS.soniox,
    SECRETS.xai,
    SECRETS.gemini,
    [],
  ])
}

// 3. Unpack with nothing packed says so and changes nothing.
{
  const store = {}
  const storage = makeStorage({ mindpage_github_token: SECRETS.githubOld })
  const env = makeEnv({ store, storage })
  const ret = env.cmd('unpack')
  check('unpack when empty: says nothing is packed, touches no storage writes, saves nothing', [
    ret,
    env.calls.modals,
    env.calls.saves.length,
    storage.ops,
    Object.keys(store),
    storage.map.get('mindpage_github_token'),
  ], [
    undefined,
    ['Nothing is packed.'],
    0,
    [],
    [],
    SECRETS.githubOld,
  ])
}

// 4. Second pack replaces the first (and clears any stray keys in the store); packing with 0 keys keeps existing pack.
{
  const store = { stray_field: 'should-vanish' }
  const env = makeEnv({
    store,
    now: 1766030000000,
    storage: makeStorage({
      mindpage_github_token: SECRETS.github,
      mindpage_soniox_api_key: SECRETS.soniox,
    }),
  })
  env.cmd('pack')
  check('first pack: replaces stray keys with only keys and at', [
    Object.keys(store).sort(),
    Object.keys(store.keys),
    store.at,
  ], [
    ['at', 'keys'],
    ['mindpage_github_token', 'mindpage_soniox_api_key'],
    1766030000000,
  ])

  const env2 = makeEnv({
    store,
    now: 1766040000000,
    storage: makeStorage({
      mindpage_xai_api_key: SECRETS.xai,
      mindpage_gemini_api_key: SECRETS.gemini,
    }),
  })
  env2.cmd('pack')
  check('second pack replaces first: old keys gone, new keys and new timestamp stored', [
    Object.keys(store).sort(),
    store.keys,
    store.at,
  ], [
    ['at', 'keys'],
    { mindpage_xai_api_key: SECRETS.xai, mindpage_gemini_api_key: SECRETS.gemini },
    1766040000000,
  ])

  // Packing on a device with zero keys leaves the existing pack intact
  const emptyDev = makeEnv({ store, now: 1766050000000, storage: makeStorage({}) })
  emptyDev.cmd('pack')
  check('pack with zero keys on device: reports none found and leaves existing store intact', [
    emptyDev.calls.modals[0],
    emptyDev.calls.saves.length,
    store.at,
    Object.keys(store.keys),
  ], [
    'No keys found on this device.\nNot on this device: GitHub token, Soniox, xAI, Gemini',
    0,
    1766040000000,
    ['mindpage_xai_api_key', 'mindpage_gemini_api_key'],
  ])
}

// 5. `/keys clear` empties the store; clearing an already-empty store does nothing.
{
  const store = {
    keys: { mindpage_github_token: SECRETS.githubNew, mindpage_soniox_api_key: SECRETS.sonioxNew },
    at: 1766060000000,
  }
  const env = makeEnv({ store })
  const ret = env.cmd('clear')
  check('clear: empties store, saves once, lists cleared key names', [
    ret,
    Object.keys(store),
    env.calls.saves,
    env.calls.modals[0],
  ], [
    undefined,
    [],
    [{ invalidate_elem_cache: false }],
    'Cleared (2): GitHub token, Soniox',
  ])

  const ret2 = env.cmd('clear')
  check('clear when already empty: says nothing is packed and saves nothing', [
    ret2,
    env.calls.saves.length,
    env.calls.modals[1],
  ], [
    undefined,
    1,
    'Nothing is packed.',
  ])

  // Clearing a store with stray/corrupt data still empties it
  const strayStore = { junk: 123 }
  const envStray = makeEnv({ store: strayStore })
  envStray.cmd('clear')
  check('clear with stray keys: empties store and saves', [
    Object.keys(strayStore),
    envStray.calls.saves.length,
    envStray.calls.modals[0],
  ], [
    [],
    1,
    'Cleared the hidden store.',
  ])
}

// 6. Failing write during unpack leaves the store as it was (even if error message contains the value).
{
  const original = {
    keys: {
      mindpage_github_token: SECRETS.github,
      mindpage_soniox_api_key: SECRETS.soniox,
      mindpage_xai_api_key: SECRETS.xai,
    },
    at: 1766070000000,
  }
  const store = JSON.parse(JSON.stringify(original))
  const storage = makeStorage({}, { failSetOn: 'mindpage_soniox_api_key', failMessageWithValue: true })
  const env = makeEnv({ store, storage })
  const ret = env.cmd('unpack')
  check('failing unpack write: store is unchanged, save not called, modal names key only', [
    ret,
    store,
    env.calls.saves.length,
    env.calls.modals[0],
  ], [
    undefined,
    original,
    0,
    'Could not write Soniox to browser storage; the packed store was kept.\nWritten before failure (1): GitHub token',
  ])
}

// 6b. Failing read during pack and failing store save both preserve prior store without leaking values.
{
  const prior = { keys: { mindpage_xai_api_key: SECRETS.xai }, at: 1766071000000 }
  const store = JSON.parse(JSON.stringify(prior))
  const readFailStorage = makeStorage(
    { mindpage_github_token: SECRETS.github },
    { failGetOn: 'mindpage_github_token', failMessageWithValue: true },
  )
  const envRead = makeEnv({ store, storage: readFailStorage })
  envRead.cmd('pack')
  check('failing pack read: leaves store unchanged and does not save', [
    store,
    envRead.calls.saves.length,
    envRead.calls.modals[0],
  ], [
    prior,
    0,
    'Could not read GitHub token from browser storage; the packed store was not changed.',
  ])

  const envSaveFail = makeEnv({
    store,
    storage: makeStorage({ mindpage_github_token: SECRETS.github }),
    failSave: true,
  })
  envSaveFail.cmd('pack')
  check('failing save_global_store on pack: rolls back store to prior value and reports safely', [
    store,
    envSaveFail.calls.modals[0],
  ], [
    prior,
    'Could not save the hidden store.',
  ])
}

// 7. Shared-origin, fixed-shared-view, and read-only refusals read/write NOTHING (trapped getters).
{
  for (const sub of ['', 'pack', 'unpack', 'clear']) {
    const sharedEnv = makeEnv({ sharedOrigin: true, trapStore: true, trapStorage: true })
    const ret1 = sharedEnv.cmd(sub)
    check(`shared origin refuses '/keys${sub ? ' ' + sub : ''}' without touching storage or store`, [
      ret1,
      sharedEnv.calls.storeReads,
      sharedEnv.calls.storageAccesses,
      sharedEnv.calls.saves.length,
      sharedEnv.calls.modals,
    ], [
      undefined,
      0,
      0,
      0,
      ['/keys does not run on a shared page.'],
    ])

    const fixedEnv = makeEnv({ sharedOrigin: false, search: '?shared=item-abc', trapStore: true, trapStorage: true })
    const ret2 = fixedEnv.cmd(sub)
    check(`fixed shared view refuses '/keys${sub ? ' ' + sub : ''}' without touching storage or store`, [
      ret2,
      fixedEnv.calls.storeReads,
      fixedEnv.calls.storageAccesses,
      fixedEnv.calls.saves.length,
      fixedEnv.calls.modals,
    ], [
      undefined,
      0,
      0,
      0,
      ['/keys does not run on a shared page.'],
    ])

    const roEnv = makeEnv({ readonly: true, trapStore: true, trapStorage: true })
    const ret3 = roEnv.cmd(sub)
    check(`read-only page refuses '/keys${sub ? ' ' + sub : ''}' without touching storage or store`, [
      ret3,
      roEnv.calls.storeReads,
      roEnv.calls.storageAccesses,
      roEnv.calls.saves.length,
      roEnv.calls.modals,
    ], [
      undefined,
      0,
      0,
      0,
      ['/keys does not run on a read-only page.'],
    ])
  }
}

// 8. Unknown / extra arguments show usage without echoing the argument (protects accidental pasted secret).
{
  const store = {}
  const env = makeEnv({ store, storage: makeStorage({ mindpage_github_token: SECRETS.github }) })
  env.cmd(SECRETS.argSecret)
  env.cmd(`pack ${SECRETS.argSecret}`)
  check('unknown/extra args show static usage without echoing argument or saving', [
    env.calls.modals,
    env.calls.saves.length,
    Object.keys(store),
  ], [
    ['Usage: /keys, /keys pack, /keys unpack, /keys clear', 'Usage: /keys, /keys pack, /keys unpack, /keys clear'],
    0,
    [],
  ])
}

// 9. Case-insensitive subcommands (e.g. phone autocap) work cleanly.
{
  const store = {}
  const env = makeEnv({ store, now: 1766080000000, storage: makeStorage({ mindpage_github_token: SECRETS.github }) })
  env.cmd('Pack')
  env.cmd('Clear')
  check('case-insensitive subcommands Pack and Clear work', [
    env.calls.modals,
    Object.keys(store),
  ], [
    ['Packed (1): GitHub token\nNot on this device: Soniox, xAI, Gemini', 'Cleared (1): GitHub token'],
    [],
  ])
}

// 10. ONE sweep check over EVERY text produced in all scenarios above (modals, console, item log,
// item writes, return values, thrown errors) confirming zero made-up secret values leaked anywhere.
{
  const leaks = []
  for (const entry of allProducedTexts) {
    for (const secret of ALL_SECRET_VALUES) {
      if (entry.text.includes(secret)) leaks.push({ channel: entry.channel, secret })
    }
  }
  const nonModalOutputs = allProducedTexts.filter(e => e.channel !== 'modal' && e.channel !== 'modal_alert')
  check(
    'no made-up secret value appears in any modal, console, log, item write, return, or thrown error',
    [leaks, nonModalOutputs.length, allProducedTexts.length > 0],
    [[], 0, true],
  )
}

// 11. Table parity with talker.js `_TALKER_KEY_SPECS` and updater.js `mindpage_github_token`.
{
  const keysCtx = vm.createContext({})
  vm.runInContext(keysJs + '\n;globalThis.__KEYS_TABLE = _KEYS_TABLE', keysCtx)
  const keysTable = keysCtx.__KEYS_TABLE

  const talkerMatch = talkerJs.match(/const _TALKER_KEY_SPECS = \[[\s\S]*?\n\]/)
  if (!talkerMatch) throw new Error('could not locate _TALKER_KEY_SPECS in talker.js')
  const talkerCtx = vm.createContext({})
  vm.runInContext(talkerMatch[0] + '\n;globalThis.__TALKER_KEY_SPECS = _TALKER_KEY_SPECS', talkerCtx)
  const talkerStorageKeys = talkerCtx.__TALKER_KEY_SPECS.map(s => s.storageKey)

  const voiceStorageKeysInKeys = keysTable
    .map(entry => entry.storageKey)
    .filter(k => k !== 'mindpage_github_token')

  check(
    'voice key storage names in _KEYS_TABLE equal _TALKER_KEY_SPECS in talker.js',
    voiceStorageKeysInKeys,
    talkerStorageKeys,
  )
  check(
    '_KEYS_TABLE includes mindpage_github_token matching updater.js',
    [
      keysTable.some(entry => entry.storageKey === 'mindpage_github_token'),
      updaterJs.includes("'mindpage_github_token'"),
    ],
    [true, true],
  )
}

// 12. Item-text and code hygiene (docs/mind_page_item_code.md).
{
  const opener = '<'.repeat(2)
  const noMacroOpener = text => (text.match(new RegExp(`(?<!\\\\)${opener}`, 'g')) ?? []).length === 0
  const noEvalMacro = text => !text.includes('@{')
  const visible = keysMd.slice(0, keysMd.indexOf('```'))
  const visibleLines = visible.replace(/\r?\n+$/, '').split(/\r?\n/)
  const mdOutsideCode = keysMd.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '')
  const mdTags = mdOutsideCode.match(/(?:^|\s)#[a-zA-Z0-9_/-]+/g)?.map(s => s.trim()) ?? []

  check('keys.md and keys.js contain no unescaped macro openers or eval macros', [
    noMacroOpener(keysMd),
    noMacroOpener(keysJs),
    noEvalMacro(keysMd),
    noEvalMacro(keysJs),
  ], [true, true, true, true])
  check('keys.md attaches keys.js via js_removed:keys.js and declares only #keys and #_listen', [
    /```js_removed:keys\.js\n\/\/ keys\.js\n```/.test(keysMd),
    mdTags,
  ], [true, ['#keys', '#_listen']])
  check('keys.md visible text is minimal (<= 7 lines, <= 900 chars, starts with #keys)', [
    visibleLines.length <= 7,
    visible.length <= 900,
    visible.startsWith('#keys '),
  ], [true, true, true])
  check('keys.js checks window._shared_origin and never compares hostnames itself', [
    keysJs.includes('window._shared_origin'),
    /hostname/.test(keysJs),
  ], [true, false])
}

if (failures) {
  console.log(`${failures} FAILED`)
  process.exit(1)
}
console.log('all ok')
