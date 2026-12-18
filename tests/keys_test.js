#!/usr/bin/env node
// plain-node table for the #keys item (keys.md, keys.js): live personal-account and server
// guards, silent isolated-origin return, `.has('shared')`, namespaced `_keys` JSON scalar
// preserving other writers' fields and replacing as a unit, unreadable/invalid/mixed/absent
// states, retryable clear after failed cleanup, conflict confirmation with post-dialog
// rechecks, full raw modal-argument secret sweep, exact storage operations, real-code parity
// with talker.js and updater.js, and item hygiene.
// run: node external/mind.items/tests/keys_test.js
const fs = require('fs')
const { stripTypeScriptTypes } = require('module')
const path = require('path')
const util = require('util')
const vm = require('vm')

const rootDir = path.join(__dirname, '..')
const keysJs = fs.readFileSync(path.join(rootDir, 'keys.js'), 'utf8')
const keysMd = fs.readFileSync(path.join(rootDir, 'keys.md'), 'utf8')
const talkerJs = fs.readFileSync(path.join(rootDir, 'talker.js'), 'utf8')
const updaterJs = fs.readFileSync(path.join(rootDir, 'updater.js'), 'utf8')
const hiddenPersistenceTs = fs.readFileSync(
  path.join(rootDir, '../mind.page/src/hidden_persistence.ts'),
  'utf8',
)

// Structural equality across vm realms that strictly distinguishes `undefined` from `null`.
const deepEq = (a, b) => {
  if (Object.is(a, b)) return true
  if (a == null || b == null || typeof a != 'object' || typeof b != 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => deepEq(v, b[i]))
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEq(a[k], b[k]))
}

let failures = 0
const check = (name, actual, expected) => {
  const ok = deepEq(actual, expected)
  if (!ok) failures++
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ': ' + util.inspect(actual, { depth: 6, breakLength: Infinity }) + ' != ' + util.inspect(expected, { depth: 6, breakLength: Infinity })}`,
  )
}

// Made-up secret values only (never real keys or tokens).
const SECRETS = {
  github: 'FAKE_GH_TOKEN_alpha_918273',
  githubOld: 'FAKE_GH_TOKEN_old_445566',
  githubNew: 'FAKE_GH_TOKEN_second_778899',
  githubOther: 'FAKE_GH_TOKEN_other_331199',
  soniox: 'FAKE_SONIOX_KEY_beta_192837',
  sonioxNew: 'FAKE_SONIOX_KEY_second_665544',
  xai: 'FAKE_XAI_KEY_gamma_564738',
  xaiOld: 'FAKE_XAI_KEY_existing_224488',
  gemini: 'FAKE_GEMINI_KEY_delta_901234',
  future: 'FAKE_FUTURE_KEY_epsilon_808080',
  corrupt: 'FAKE_CORRUPT_PACK_SECRET_707070',
  argSecret: 'FAKE_ACCIDENTAL_ARG_SECRET_551122',
}
const ALL_SECRET_VALUES = Object.values(SECRETS)

// Capture every raw modal call (entire arguments list, every key/value), return value, thrown
// error, and independent forbidden-call counters across every scenario in this table.
const allModalCalls = []
const allReturnValues = []
const allThrownErrors = []
const forbiddenCounts = { console: 0, itemLog: 0, itemWrite: 0, thrown: 0 }

function collectStrings(value, out, seen = new Set()) {
  if (typeof value == 'string') {
    out.push(value)
    return
  }
  if (!value || typeof value != 'object') return
  if (seen.has(value)) return
  seen.add(value)
  if (Array.isArray(value)) {
    for (const v of value) collectStrings(v, out, seen)
    return
  }
  for (const [k, v] of Object.entries(value)) {
    out.push(k)
    collectStrings(v, out, seen)
  }
}

function cloneJson(v) {
  return JSON.parse(JSON.stringify(v))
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
  uid = 'personal-user-1',
  userObj = undefined,
  sharedOrigin = false,
  search = '',
  readonly = false,
  accountLeft = false,
  savedId = 'keys-saved-id',
  serverConfirmed = true,
  serverCurrent = true,
  now = 1766000000000,
  failSave = false,
  trapStore = false,
  trapStorage = false,
  onModal = null,
  omitModal = false,
} = {}) {
  const calls = {
    modals: [],
    modalArgs: [],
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
      forbiddenCounts.console++
      calls.console.push([level, args])
    }
  }

  let currentStore = store
  const itemHandle = {
    id: 'keys-item-id',
    name: '#keys',
    get saved_id() {
      return savedId
    },
    save_global_store(opts) {
      calls.saves.push(opts)
      if (failSave) throw new Error(`save failed: ${JSON.stringify(currentStore)}`)
    },
    log(...args) {
      forbiddenCounts.itemLog++
      calls.itemLog.push(['log', args])
    },
    warn(...args) {
      forbiddenCounts.itemLog++
      calls.itemLog.push(['warn', args])
    },
    error(...args) {
      forbiddenCounts.itemLog++
      calls.itemLog.push(['error', args])
    },
    debug(...args) {
      forbiddenCounts.itemLog++
      calls.itemLog.push(['debug', args])
    },
    write(...args) {
      forbiddenCounts.itemWrite++
      calls.itemWrites.push(args)
    },
  }
  Object.defineProperty(itemHandle, '_global_store', {
    get() {
      calls.storeReads++
      if (trapStore) throw new Error('store must not be read here')
      return currentStore
    },
  })
  Object.defineProperty(itemHandle, 'global_store', {
    get() {
      calls.storeReads++
      if (trapStore) throw new Error('global_store must not be read here')
      return currentStore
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
    _notification_account_left: accountLeft,
    _server_confirmed: serverConfirmed,
    _server_current: serverCurrent,
    _user: userObj !== undefined ? userObj : uid ? { uid } : null,
    location: { search, hostname: 'example.test' },
  }

  const ctx = {
    window: win,
    location: win.location,
    URLSearchParams,
    Date: FakeDate,
    console: fakeConsole,
    _this: itemHandle,
    _modal_alert(...args) {
      calls.modalArgs.push(args)
      calls.modals.push(typeof args[0] == 'string' ? args[0] : args[0]?.content)
      allModalCalls.push(args)
      return Promise.resolve(undefined)
    },
  }
  if (!omitModal) {
    ctx._modal = (...args) => {
      calls.modalArgs.push(args)
      calls.modals.push(typeof args[0] == 'string' ? args[0] : args[0]?.content)
      allModalCalls.push(args)
      if (onModal) return Promise.resolve(onModal(args[0], args))
      return Promise.resolve(true)
    }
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

  const cmd = async args => {
    const raw = typeof args == 'string' ? args : ''
    const words = raw.trim() ? raw.trim().split(/\s+/) : ['']
    try {
      const ret = await vm.runInContext('_on_command_keys', ctx)(raw, ...words)
      allReturnValues.push(ret)
      return ret
    } catch (e) {
      forbiddenCounts.thrown++
      allThrownErrors.push(e)
      throw e
    }
  }

  return {
    ctx,
    win,
    cmd,
    calls,
    storage,
    get store() {
      return currentStore
    },
    setStore(next) {
      currentStore = next
    },
    setNow(t) {
      now = t
    },
  }
}

;(async () => {
  // 1. Pack all four keys on device A, sync to independent device B store, check status, unpack
  // onto empty/identical slots (no confirmation dialog!), verify cleanup requested and metadata preserved.
  {
    const t1 = 1766012345000
    const storeA = { _updater: { checked: 1 }, _pusher: { sidepush: ['o/r'] } }
    const devA = makeEnv({
      store: storeA,
      now: t1,
      storage: makeStorage({
        mindpage_github_token: SECRETS.github,
        mindpage_soniox_api_key: SECRETS.soniox,
        mindpage_xai_api_key: SECRETS.xai,
        mindpage_gemini_api_key: SECRETS.gemini,
        unrelated_pref: 'keep-me',
      }),
    })
    const retPack = await devA.cmd('pack')
    check('pack all 4: returns exact undefined and saves once', [retPack === undefined, devA.calls.saves], [
      true,
      [{ invalidate_elem_cache: false }],
    ])
    check('pack all 4: exact storage ops read the 4 table keys only', devA.storage.ops, [
      ['get', 'mindpage_github_token'],
      ['get', 'mindpage_soniox_api_key'],
      ['get', 'mindpage_xai_api_key'],
      ['get', 'mindpage_gemini_api_key'],
    ])
    check(
      'pack all 4: store._keys is a JSON string scalar with {at, keys}, preserving _updater and _pusher',
      [
        Object.keys(storeA).sort(),
        typeof storeA._keys,
        storeA._updater,
        storeA._pusher,
        JSON.parse(storeA._keys),
      ],
      [
        ['_keys', '_pusher', '_updater'],
        'string',
        { checked: 1 },
        { sidepush: ['o/r'] },
        {
          at: t1,
          keys: {
            mindpage_github_token: SECRETS.github,
            mindpage_soniox_api_key: SECRETS.soniox,
            mindpage_xai_api_key: SECRETS.xai,
            mindpage_gemini_api_key: SECRETS.gemini,
          },
        },
      ],
    )
    check('pack all 4: modal reports local copy and requested sync (names only)', devA.calls.modals, [
      'Copied locally (4): GitHub token, Soniox, xAI, Gemini\n' +
        'Not on this device: none\n' +
        'Sync to the hidden store was requested. Check /keys on the other device; an unused pack stays until cleared.',
    ])

    // Independent receiving store (cloned copy simulating remote delivery) with one identical
    // slot and three empty slots -> goes straight through with NO confirmation modal!
    const storeB = cloneJson(storeA)
    const devB = makeEnv({
      store: storeB,
      now: t1 + 60_000,
      storage: makeStorage({
        mindpage_github_token: SECRETS.github, // identical -> no conflict
        other_device_pref: 'stay-intact',
      }),
    })
    const retStatus = await devB.cmd('')
    check("bare /keys: returns exact undefined, read-only (0 saves), labels this device's view", [
      retStatus === undefined,
      devB.calls.saves.length,
      devB.calls.storeReads,
      devB.calls.modals[0],
    ], [
      true,
      0,
      1,
      `This device's view — packed (4): GitHub token, Soniox, xAI, Gemini\nPacked at: ${new Date(t1).toLocaleString()}`,
    ])

    const retUnpack = await devB.cmd('unpack')
    check('unpack empty+identical: returns undefined, no confirmation dialog, deletes ONLY _keys', [
      retUnpack === undefined,
      devB.calls.modals.length,
      devB.calls.saves,
      Object.keys(storeB).sort(),
      storeB._updater,
      storeB._pusher,
    ], [
      true,
      2, // 1 status modal + 1 result modal (no confirmation!)
      [{ invalidate_elem_cache: false }],
      ['_pusher', '_updater'],
      { checked: 1 },
      { sidepush: ['o/r'] },
    ])
    check('unpack empty+identical: exact storage ops (4 conflict reads then 4 writes)', devB.storage.ops, [
      ['get', 'mindpage_github_token'],
      ['get', 'mindpage_soniox_api_key'],
      ['get', 'mindpage_xai_api_key'],
      ['get', 'mindpage_gemini_api_key'],
      ['set', 'mindpage_github_token'],
      ['set', 'mindpage_soniox_api_key'],
      ['set', 'mindpage_xai_api_key'],
      ['set', 'mindpage_gemini_api_key'],
    ])
    check('unpack empty+identical: localStorage holds all 4 keys + unrelated pref', Object.fromEntries(devB.storage.map), {
      mindpage_github_token: SECRETS.github,
      mindpage_soniox_api_key: SECRETS.soniox,
      mindpage_xai_api_key: SECRETS.xai,
      mindpage_gemini_api_key: SECRETS.gemini,
      other_device_pref: 'stay-intact',
    })
    check('unpack empty+identical: modal reports local write and requested cleanup', devB.calls.modals[1],
      'Wrote locally (4): GitHub token, Soniox, xAI, Gemini\n' +
        'Cleanup of the hidden store was requested. Check /keys on the source device to confirm it cleared.',
    )

    // Bare `/keys` on device B after unpack reports locally empty without saving
    await devB.cmd('')
    check('bare /keys after unpack: reports empty local view and does not save', [
      devB.calls.modals[2],
      devB.calls.saves.length,
    ], [
      "This device's view: nothing is packed.",
      1,
    ])
  }

  // 2. Device lacking one key (whitespace-only treated as missing) and zero keys on device.
  {
    const store = {}
    const dev = makeEnv({
      store,
      now: 1766020000000,
      storage: makeStorage({
        mindpage_github_token: SECRETS.github,
        mindpage_soniox_api_key: SECRETS.soniox,
        mindpage_xai_api_key: '   ',
        mindpage_gemini_api_key: SECRETS.gemini,
      }),
    })
    await dev.cmd('pack')
    check('lacking one key: packs only the 3 present keys and names xAI as missing', [
      Object.keys(JSON.parse(store._keys).keys),
      dev.calls.modals[0],
    ], [
      ['mindpage_github_token', 'mindpage_soniox_api_key', 'mindpage_gemini_api_key'],
      'Copied locally (3): GitHub token, Soniox, Gemini\n' +
        'Not on this device: xAI\n' +
        'Sync to the hidden store was requested. Check /keys on the other device; an unused pack stays until cleared.',
    ])

    // Unpacking onto a device that already has xAI leaves xAI untouched (not in pack, no conflict!)
    const targetStore = cloneJson(store)
    const target = makeEnv({
      store: targetStore,
      storage: makeStorage({ mindpage_xai_api_key: SECRETS.xaiOld }),
    })
    await target.cmd('unpack')
    check('lacking one key unpack: writes 3 packed keys, preserves receiver xAI without prompting, deletes _keys', [
      target.calls.modals.length,
      Object.fromEntries(target.storage.map),
      Object.keys(targetStore),
    ], [
      1,
      {
        mindpage_xai_api_key: SECRETS.xaiOld,
        mindpage_github_token: SECRETS.github,
        mindpage_soniox_api_key: SECRETS.soniox,
        mindpage_gemini_api_key: SECRETS.gemini,
      },
      [],
    ])

    // Packing on a device with zero keys leaves existing pack intact
    const keepStore = cloneJson(store)
    const emptyDev = makeEnv({ store: keepStore, now: 1766021000000, storage: makeStorage({}) })
    await emptyDev.cmd('pack')
    check('pack with zero keys: reports none found, saves nothing, keeps existing pack', [
      emptyDev.calls.modals[0],
      emptyDev.calls.saves.length,
      keepStore._keys,
    ], [
      'No keys found on this device.\nNot on this device: GitHub token, Soniox, xAI, Gemini',
      0,
      store._keys,
    ])
  }

  // 3. Second pack replaces first as a scalar unit (no recursive object merge under hidden_persistence).
  {
    const store1 = { _updater: { keep: true } }
    const dev1 = makeEnv({
      store: store1,
      now: 1766030000000,
      storage: makeStorage({
        mindpage_github_token: SECRETS.github,
        mindpage_soniox_api_key: SECRETS.soniox,
      }),
    })
    await dev1.cmd('pack')
    const dev2 = makeEnv({
      store: store1,
      now: 1766040000000,
      storage: makeStorage({ mindpage_xai_api_key: SECRETS.xai }),
    })
    await dev2.cmd('pack')
    check('second pack replaces first scalar completely and keeps _updater', [
      Object.keys(store1).sort(),
      store1._updater,
      JSON.parse(store1._keys),
    ], [
      ['_keys', '_updater'],
      { keep: true },
      { at: 1766040000000, keys: { mindpage_xai_api_key: SECRETS.xai } },
    ])

    // Verify with the REAL `mergeUnseen` from external/mind.page/src/hidden_persistence.ts:
    // an unseen earlier server pack with Soniox + _updater does NOT merge Soniox into a new tab's
    // GitHub-only scalar `_keys` pack, while still adopting `_updater`!
    const sliceStart = hiddenPersistenceTs.indexOf('export function normalizeStoreState')
    const sliceEnd = hiddenPersistenceTs.indexOf('export function unionMergeBase')
    if (sliceStart < 0 || sliceEnd < 0) throw new Error('could not locate mergeUnseen in hidden_persistence.ts')
    const mergeSrc = stripTypeScriptTypes(
      hiddenPersistenceTs.slice(sliceStart, sliceEnd).replace(/\bexport\s+/g, ''),
    )
    const mergeCtx = vm.createContext({})
    vm.runInContext(mergeSrc + '\n;globalThis.__mergeUnseen = mergeUnseen', mergeCtx)
    const serverFound = vm.runInContext(
      'JSON.parse(' +
        JSON.stringify(
          JSON.stringify({
            _updater: { fromServer: 1 },
            _keys: JSON.stringify({ at: 1766030000000, keys: { mindpage_soniox_api_key: SECRETS.soniox } }),
          }),
        ) +
        ')',
      mergeCtx,
    )
    const localTab = vm.runInContext(
      'JSON.parse(' +
        JSON.stringify(
          JSON.stringify({
            _keys: JSON.stringify({ at: 1766045000000, keys: { mindpage_github_token: SECRETS.github } }),
          }),
        ) +
        ')',
      mergeCtx,
    )
    mergeCtx.__mergeUnseen(localTab, serverFound, undefined, () => {})
    check('real hidden_persistence mergeUnseen: scalar _keys replaces as a unit while adopting _updater', [
      localTab._updater,
      JSON.parse(localTab._keys),
    ], [
      { fromServer: 1 },
      { at: 1766045000000, keys: { mindpage_github_token: SECRETS.github } },
    ])
  }

  // 4. Unpack when absent does nothing; clear preserves unrelated fields and STILL retries save when locally empty.
  {
    const store = { _updater: { sha: 'abc' }, _pusher: { sidepush: ['x/y'] } }
    const storage = makeStorage({ mindpage_github_token: SECRETS.githubOld })
    const env = makeEnv({ store, storage })
    const retUnpack = await env.cmd('unpack')
    check('unpack when absent: says nothing packed, 0 storage ops, 0 saves, preserves metadata', [
      retUnpack === undefined,
      env.calls.modals,
      env.calls.saves.length,
      storage.ops,
      store,
    ], [
      true,
      ["This device's view: nothing is packed."],
      0,
      [],
      { _updater: { sha: 'abc' }, _pusher: { sidepush: ['x/y'] } },
    ])

    // Explicit clear on a readable, locally empty store (e.g. after a delayed/failed cleanup write)
    // STILL calls save_global_store to trigger the app's retry for unchanged failed state,
    // without touching _updater or _pusher!
    const retRetry = await env.cmd('clear')
    check('explicit clear on locally empty readable store: still requests save retry and preserves metadata', [
      retRetry === undefined,
      env.calls.saves,
      store,
      env.calls.modals[1],
    ], [
      true,
      [{ invalidate_elem_cache: false }],
      { _updater: { sha: 'abc' }, _pusher: { sidepush: ['x/y'] } },
      "Nothing is packed in this device's view; cleanup sync retry was requested.",
    ])

    const emptyStore = {}
    const envEmpty = makeEnv({ store: emptyStore })
    const retEmptyClear = await envEmpty.cmd('clear')
    check('explicit clear on zero-field empty store {}: still requests save retry', [
      retEmptyClear === undefined,
      envEmpty.calls.saves,
      emptyStore,
      envEmpty.calls.modals,
    ], [
      true,
      [{ invalidate_elem_cache: false }],
      {},
      ["Nothing is packed in this device's view; cleanup sync retry was requested."],
    ])

    // Clear with an active pack deletes ONLY _keys and preserves _updater and _pusher
    const store2 = {
      _updater: { sha: 'def' },
      _pusher: { sidepush: ['a/b'] },
      _keys: JSON.stringify({
        at: 1766050000000,
        keys: { mindpage_github_token: SECRETS.githubNew, mindpage_soniox_api_key: SECRETS.sonioxNew },
      }),
    }
    const env2 = makeEnv({ store: store2 })
    await env2.cmd('clear')
    check('clear with pack: deletes ONLY _keys, preserves _updater/_pusher, reports cleanup requested', [
      Object.keys(store2).sort(),
      store2._updater,
      store2._pusher,
      env2.calls.saves,
      env2.calls.modals[0],
    ], [
      ['_pusher', '_updater'],
      { sha: 'def' },
      { sidepush: ['a/b'] },
      [{ invalidate_elem_cache: false }],
      'Cleanup requested (2): GitHub token, Soniox',
    ])
  }

  // 5. Unreadable (array / throwing), invalid (corrupt JSON / bad shape / blank value), and
  // mixed/newer packs: refused before any credential change, discardable by explicit clear.
  {
    // Array outer store
    const arrStore = []
    const arrStorage = makeStorage({ mindpage_github_token: SECRETS.github })
    const arrEnv = makeEnv({ store: arrStore, storage: arrStorage })
    await arrEnv.cmd('')
    await arrEnv.cmd('pack')
    await arrEnv.cmd('unpack')
    await arrEnv.cmd('clear')
    check('array outer store: treated as unreadable across all 4 commands, 0 saves, 0 storage ops', [
      arrEnv.calls.saves.length,
      arrStorage.ops,
      arrEnv.calls.modals,
    ], [
      0,
      [],
      [
        "Could not read this item's hidden store.",
        "Could not read this item's hidden store; nothing was packed.",
        "Could not read this item's hidden store; nothing was changed.",
        "Could not read this item's hidden store.",
      ],
    ])

    // Malformed JSON carrying a secret string (parse error details must never surface)
    const badCases = [
      `{"at":1766000000000,"keys":{"mindpage_github_token":"${SECRETS.corrupt}"`, // syntax error with secret
      { at: 1766000000000, keys: { mindpage_github_token: SECRETS.github } }, // object instead of JSON string
      null,
      JSON.stringify({ at: 'not-a-number', keys: { mindpage_github_token: SECRETS.github } }),
      JSON.stringify({ at: 1766000000000, keys: {} }),
      JSON.stringify({ at: 1766000000000, keys: { mindpage_github_token: SECRETS.github, mindpage_xai_api_key: '  ' } }),
      JSON.stringify({ at: 1766000000000, keys: { mindpage_github_token: SECRETS.github }, v: 2 }),
    ]
    for (let i = 0; i < badCases.length; i++) {
      const store = { _updater: { keep: i }, _keys: badCases[i] }
      const storage = makeStorage({ mindpage_github_token: SECRETS.githubOld })
      const env = makeEnv({ store, storage })
      await env.cmd('')
      await env.cmd('unpack')
      check(`invalid pack case ${i}: status & unpack refuse with 0 storage ops and 0 saves`, [
        storage.ops,
        env.calls.saves.length,
        store._keys,
        env.calls.modals,
      ], [
        [],
        0,
        badCases[i],
        [
          "This device's view: the packed entry is invalid. Run /keys clear to discard it.",
          'Cannot unpack: the packed entry is invalid. Run /keys clear to discard it.',
        ],
      ])
      await env.cmd('clear')
      check(`invalid pack case ${i}: explicit clear discards _keys only and keeps _updater`, [
        Object.keys(store),
        store._updater,
        env.calls.saves.length,
        env.calls.modals[2],
      ], [
        ['_updater'],
        { keep: i },
        1,
        'Cleanup requested for the invalid pack.',
      ])
    }

    // Newer / mixed pack (valid known key + unrecognized key from newer version): refused BEFORE any write!
    const mixedStore = {
      _updater: { keep: 'mixed' },
      _keys: JSON.stringify({
        at: 1766055000000,
        keys: {
          mindpage_github_token: SECRETS.github,
          mindpage_future_service_key: SECRETS.future,
        },
      }),
    }
    const mixedStorage = makeStorage({})
    const mixedEnv = makeEnv({ store: mixedStore, storage: mixedStorage })
    await mixedEnv.cmd('')
    await mixedEnv.cmd('unpack')
    check('mixed/newer pack: status & unpack refuse before writing even the valid key', [
      mixedStorage.ops,
      mixedEnv.calls.saves.length,
      Object.prototype.hasOwnProperty.call(mixedStore, '_keys'),
      mixedEnv.calls.modals,
    ], [
      [],
      0,
      true,
      [
        "This device's view: the packed entry includes keys this item does not recognize. Update this item before unpacking, or run /keys clear to discard it.",
        'Cannot unpack: the packed entry includes keys this item does not recognize. Update this item first, or run /keys clear to discard it.',
      ],
    ])
    await mixedEnv.cmd('clear')
    check('mixed/newer pack: explicit clear discards _keys and keeps _updater', [
      Object.keys(mixedStore),
      mixedStore._updater,
      mixedEnv.calls.saves.length,
      mixedEnv.calls.modals[2],
    ], [
      ['_updater'],
      { keep: 'mixed' },
      1,
      'Cleanup requested for the unrecognized pack.',
    ])
  }

  // 6. Differing credentials on destination: confirmation dialog, cancel/dismiss, confirm,
  // and post-dialog rechecks (account change, account left, server uncurrent, shared origin,
  // pack changed, localStorage changed).
  {
    const tPack = 1766060000000
    const makePackedStore = (extra = {}) => ({
      _updater: { keep: true },
      _keys: JSON.stringify({
        at: tPack,
        keys: {
          mindpage_github_token: SECRETS.github,
          mindpage_soniox_api_key: SECRETS.soniox,
          mindpage_xai_api_key: SECRETS.xai,
        },
      }),
      ...extra,
    })

    // (a) Cancel (false) and dismiss (undefined): zero writes, pack kept, shows ONLY differing names + time
    for (const answer of [false, undefined]) {
      const store = makePackedStore()
      const origKeys = store._keys
      const storage = makeStorage({
        mindpage_github_token: SECRETS.githubOld, // differs -> conflict
        mindpage_soniox_api_key: SECRETS.soniox, // identical -> NOT conflict
        mindpage_xai_api_key: '', // empty -> NOT conflict
      })
      const env = makeEnv({ store, storage, onModal: () => answer })
      const ret = await env.cmd('unpack')
      check(`conflict answer=${String(answer)}: asks only about GitHub token + time, writes nothing, keeps pack`, [
        ret === undefined,
        env.calls.modalArgs[0][0],
        storage.ops,
        storage.map.get('mindpage_github_token'),
        env.calls.saves.length,
        store._keys,
      ], [
        true,
        {
          content: `Replace differing key on this device (1): GitHub token?\nPacked at: ${new Date(tPack).toLocaleString()}`,
          confirm: 'Replace',
          cancel: 'Cancel',
          background: 'cancel',
        },
        [
          ['get', 'mindpage_github_token'],
          ['get', 'mindpage_soniox_api_key'],
          ['get', 'mindpage_xai_api_key'],
        ],
        SECRETS.githubOld,
        0,
        origKeys,
      ])
    }

    // (b) Confirm (true) with 2 differing keys: replaces both, writes empty slot, requests cleanup
    {
      const store = makePackedStore()
      const storage = makeStorage({
        mindpage_github_token: SECRETS.githubOld,
        mindpage_soniox_api_key: SECRETS.soniox, // identical
        mindpage_xai_api_key: SECRETS.xaiOld,
      })
      const env = makeEnv({ store, storage, onModal: () => true })
      await env.cmd('unpack')
      check('conflict confirmed: prompts for 2 differing keys only, writes all 3, deletes _keys, keeps _updater', [
        env.calls.modals[0],
        env.calls.modals[1],
        Object.fromEntries(storage.map),
        Object.keys(store),
        env.calls.saves,
      ], [
        `Replace differing keys on this device (2): GitHub token, xAI?\nPacked at: ${new Date(tPack).toLocaleString()}`,
        'Wrote locally (3): GitHub token, Soniox, xAI\nCleanup of the hidden store was requested. Check /keys on the source device to confirm it cleared.',
        {
          mindpage_github_token: SECRETS.github,
          mindpage_soniox_api_key: SECRETS.soniox,
          mindpage_xai_api_key: SECRETS.xai,
        },
        ['_updater'],
        [{ invalidate_elem_cache: false }],
      ])
    }

    // (c) Post-dialog rechecks: every state change while the confirmation dialog is open aborts before any setItem!
    const postDialogCases = [
      {
        name: 'account switched during confirm',
        mutate: env => {
          env.win._user = { uid: 'other-user-2' }
        },
        expectedModal: 'Account changed while confirming; nothing was written.',
      },
      {
        name: 'account left during confirm',
        mutate: env => {
          env.win._notification_account_left = true
        },
        expectedModal: '/keys does not run after leaving the account; reload first.',
      },
      {
        name: 'server no longer current during confirm',
        mutate: env => {
          env.win._server_current = false
        },
        expectedModal: '/keys requires a current server connection; wait until sync catches up and try again.',
      },
      {
        name: 'isolated shared origin during confirm (silent)',
        mutate: env => {
          env.win._shared_origin = true
        },
        expectedModal: null,
      },
      {
        name: 'pack updated remotely during confirm',
        mutate: env => {
          const newRaw = JSON.stringify({
            at: tPack + 1000,
            keys: { mindpage_github_token: SECRETS.githubNew },
          })
          env.setStore({ ...env.store, _keys: newRaw })
        },
        expectedModal: 'The packed keys changed while confirming; nothing was written.',
      },
      {
        name: 'localStorage changed during confirm (new conflict / updated token)',
        mutate: env => {
          env.storage.map.set('mindpage_xai_api_key', SECRETS.xaiOld)
        },
        expectedModal: 'Browser storage changed while confirming; nothing was written.',
      },
    ]
    for (const tc of postDialogCases) {
      const store = makePackedStore()
      const storage = makeStorage({ mindpage_github_token: SECRETS.githubOld })
      let envRef
      let modalCount = 0
      const env = makeEnv({
        store,
        storage,
        onModal: () => {
          modalCount++
          if (modalCount === 1) {
            tc.mutate(envRef)
            return true
          }
          return true
        },
      })
      envRef = env
      await env.cmd('unpack')
      const setOps = storage.ops.filter(([op]) => op === 'set')
      check(`post-dialog recheck (${tc.name}): 0 setItem ops, 0 saves, expected modal`, [
        setOps,
        env.calls.saves.length,
        storage.map.get('mindpage_github_token'),
        env.calls.modals[1] ?? null,
      ], [
        [],
        0,
        SECRETS.githubOld,
        tc.expectedModal,
      ])
    }
  }

  // 7. Storage write/read failure & synchronous save_global_store failure preserve store safely.
  {
    const rawPack = JSON.stringify({
      at: 1766070000000,
      keys: {
        mindpage_github_token: SECRETS.github,
        mindpage_soniox_api_key: SECRETS.soniox,
        mindpage_xai_api_key: SECRETS.xai,
      },
    })
    const store = { _updater: { keep: 1 }, _keys: rawPack }
    const storage = makeStorage({}, { failSetOn: 'mindpage_soniox_api_key', failMessageWithValue: true })
    const env = makeEnv({ store, storage })
    await env.cmd('unpack')
    check('failing unpack setItem: keeps pack and _updater, 0 saves, reports written-before-failure by name only', [
      store,
      env.calls.saves.length,
      storage.ops,
      env.calls.modals[0],
    ], [
      { _updater: { keep: 1 }, _keys: rawPack },
      0,
      [
        ['get', 'mindpage_github_token'],
        ['get', 'mindpage_soniox_api_key'],
        ['get', 'mindpage_xai_api_key'],
        ['set', 'mindpage_github_token'],
        ['set', 'mindpage_soniox_api_key'],
      ],
      'Could not write Soniox to browser storage; the packed store was kept.\nWritten before failure (1): GitHub token',
    ])

    // Failing pack read preserves prior _keys + _updater
    const packFailStore = { _updater: { keep: 2 }, _keys: rawPack }
    const readFailStorage = makeStorage(
      { mindpage_github_token: SECRETS.github },
      { failGetOn: 'mindpage_github_token', failMessageWithValue: true },
    )
    const envRead = makeEnv({ store: packFailStore, storage: readFailStorage })
    await envRead.cmd('pack')
    check('failing pack getItem: keeps prior store, 0 saves, leaks no error message', [
      packFailStore,
      envRead.calls.saves.length,
      envRead.calls.modals[0],
    ], [
      { _updater: { keep: 2 }, _keys: rawPack },
      0,
      'Could not read GitHub token from browser storage; the packed store was not changed.',
    ])

    // Synchronous save_global_store throw on pack restores only _keys and keeps _updater
    const saveFailStore = { _updater: { keep: 3 }, _keys: rawPack }
    const envSaveFail = makeEnv({
      store: saveFailStore,
      storage: makeStorage({ mindpage_github_token: SECRETS.githubNew }),
      failSave: true,
    })
    await envSaveFail.cmd('pack')
    check('failing save_global_store on pack: restores prior _keys, keeps _updater, reports safely', [
      saveFailStore,
      envSaveFail.calls.modals[0],
    ], [
      { _updater: { keep: 3 }, _keys: rawPack },
      'Could not request saving the hidden store.',
    ])

    // Synchronous save_global_store throw on unpack cleanup restores _keys and advises /keys clear
    const unpackSaveFailStore = { _updater: { keep: 4 }, _keys: rawPack }
    const envUnpackSaveFail = makeEnv({
      store: unpackSaveFailStore,
      storage: makeStorage({}),
      failSave: true,
    })
    await envUnpackSaveFail.cmd('unpack')
    check('failing save_global_store on unpack cleanup: restores _keys and advises /keys clear', [
      unpackSaveFailStore,
      envUnpackSaveFail.calls.modals[0],
    ], [
      { _updater: { keep: 4 }, _keys: rawPack },
      'Wrote locally (3): GitHub token, Soniox, xAI\nCould not request cleanup of the hidden store; run /keys clear.',
    ])
  }

  // 8. Live personal-account, origin, fixed-shared, read-only, saved-item, and server-current guards.
  {
    // Isolated shared origin: SILENT return (0 modals, 0 storage, 0 store, 0 saves) for all commands!
    for (const sub of ['', 'pack', 'unpack', 'clear', 'unknown']) {
      const env = makeEnv({ sharedOrigin: true, trapStore: true, trapStorage: true })
      const ret = await env.cmd(sub)
      check(`isolated shared origin returns silently on '/keys${sub ? ' ' + sub : ''}'`, [
        ret === undefined,
        env.calls.modals.length,
        env.calls.storeReads,
        env.calls.storageAccesses,
        env.calls.saves.length,
      ], [true, 0, 0, 0, 0])
    }

    // Fixed shared views including `?shared=&shared=mine` and bare `?shared`
    for (const search of ['?shared=item-abc', '?shared', '?shared=&shared=mine']) {
      for (const sub of ['', 'pack', 'unpack', 'clear']) {
        const env = makeEnv({ search, trapStore: true, trapStorage: true })
        await env.cmd(sub)
        check(`fixed shared '${search}' refuses '/keys${sub ? ' ' + sub : ''}' without touching stores`, [
          env.calls.storeReads,
          env.calls.storageAccesses,
          env.calls.saves.length,
          env.calls.modals,
        ], [0, 0, 0, ['/keys does not run on a shared page.']])
      }
    }

    // Absent uid, anonymous (even with readonly=false!), account left, readonly -> refused on all 4 commands
    const accountRefusals = [
      { label: 'absent user', opts: { userObj: null }, msg: '/keys requires a signed-in personal account.' },
      { label: 'absent uid', opts: { userObj: {} }, msg: '/keys requires a signed-in personal account.' },
      { label: 'writable anonymous', opts: { uid: 'anonymous', readonly: false }, msg: '/keys requires a signed-in personal account.' },
      { label: 'account left', opts: { accountLeft: true }, msg: '/keys does not run after leaving the account; reload first.' },
      { label: 'read-only', opts: { readonly: true }, msg: '/keys does not run on a read-only page.' },
    ]
    for (const tc of accountRefusals) {
      for (const sub of ['', 'pack', 'unpack', 'clear']) {
        const env = makeEnv({ ...tc.opts, trapStore: true, trapStorage: true })
        await env.cmd(sub)
        check(`${tc.label} refuses '/keys${sub ? ' ' + sub : ''}' without touching stores`, [
          env.calls.storeReads,
          env.calls.storageAccesses,
          env.calls.saves.length,
          env.calls.modals,
        ], [0, 0, 0, [tc.msg]])
      }
    }

    // Mutations (pack, unpack, clear) also require saved_id, _server_confirmed, _server_current;
    // bare `/keys` still works read-only on this device's view.
    const mutationRefusals = [
      { label: 'unsaved item', opts: { savedId: null }, msg: '/keys requires this item to be saved first; wait a moment and try again.' },
      { label: 'unconfirmed server', opts: { serverConfirmed: false }, msg: '/keys requires a current server connection; wait until sync catches up and try again.' },
      { label: 'non-current server', opts: { serverCurrent: false }, msg: '/keys requires a current server connection; wait until sync catches up and try again.' },
    ]
    for (const tc of mutationRefusals) {
      for (const sub of ['pack', 'unpack', 'clear']) {
        const env = makeEnv({ ...tc.opts, trapStore: true, trapStorage: true })
        await env.cmd(sub)
        check(`${tc.label} refuses mutation '/keys ${sub}' without touching stores`, [
          env.calls.storeReads,
          env.calls.storageAccesses,
          env.calls.saves.length,
          env.calls.modals,
        ], [0, 0, 0, [tc.msg]])
      }
      const statusEnv = makeEnv({ ...tc.opts, store: {}, trapStorage: true })
      await statusEnv.cmd('')
      check(`${tc.label} still allows read-only bare '/keys' status`, [
        statusEnv.calls.saves.length,
        statusEnv.calls.storageAccesses,
        statusEnv.calls.modals,
      ], [0, 0, ["This device's view: nothing is packed."]])
    }
  }

  // 9. Unknown/extra args hit one static usage fallback (no echo!); case-insensitive subcommands work.
  {
    const store = {}
    const env = makeEnv({ store, storage: makeStorage({ mindpage_github_token: SECRETS.github }) })
    await env.cmd(SECRETS.argSecret)
    await env.cmd(`pack ${SECRETS.argSecret}`)
    check('unknown/extra args show static usage without echoing argument or saving', [
      env.calls.modals,
      env.calls.saves.length,
      Object.keys(store),
    ], [
      ['Usage: /keys, /keys pack, /keys unpack, /keys clear', 'Usage: /keys, /keys pack, /keys unpack, /keys clear'],
      0,
      [],
    ])

    const envCase = makeEnv({
      store: {},
      now: 1766080000000,
      storage: makeStorage({ mindpage_github_token: SECRETS.github }),
    })
    await envCase.cmd('  Pack  ')
    check('case-insensitive trimmed Pack creates scalar _keys and saves once', [
      typeof envCase.store._keys,
      envCase.calls.saves.length,
      envCase.calls.modals[0].startsWith('Copied locally (1): GitHub token'),
    ], ['string', 1, true])
    await envCase.cmd('  Clear ')
    check('case-insensitive trimmed Clear removes _keys and saves again', [
      envCase.calls.modals.length,
      envCase.calls.saves.length,
      Object.keys(envCase.store),
      envCase.calls.modals[1],
    ], [2, 2, [], 'Cleanup requested (1): GitHub token'])
  }

  // 10. ONE sweep check over ENTIRE raw modal arguments (all keys & values, including confirm/cancel),
  // return values, thrown errors, and independent forbidden-call counters.
  {
    const extractedStrings = []
    for (const args of allModalCalls) collectStrings(args, extractedStrings)
    for (const ret of allReturnValues) collectStrings(ret, extractedStrings)
    for (const err of allThrownErrors) collectStrings(err?.message ?? String(err), extractedStrings)

    const leaks = []
    for (const text of extractedStrings) {
      for (const secret of ALL_SECRET_VALUES) {
        if (text.includes(secret)) leaks.push({ secret, sample: text.slice(0, 80) })
      }
    }
    check(
      'no made-up secret value appears in any raw modal argument, return value, or error',
      [leaks, extractedStrings.length > 0],
      [[], true],
    )
    check(
      'zero forbidden calls (console, item log, item write, uncaught throw) across all scenarios',
      forbiddenCounts,
      { console: 0, itemLog: 0, itemWrite: 0, thrown: 0 },
    )
  }

  // 11. Real-code parity: voice keys from `_TALKER_KEY_SPECS` in talker.js AND GitHub token key
  // by executing `github_token()` extracted from updater.js against a spy localStorage!
  {
    const keysCtx = vm.createContext({})
    vm.runInContext(keysJs + '\n;globalThis.__KEYS_TABLE = _KEYS_TABLE', keysCtx)
    const keysTable = keysCtx.__KEYS_TABLE

    const talkerMatch = talkerJs.match(/const _TALKER_KEY_SPECS = \[[\s\S]*?\n\]/)
    if (!talkerMatch) throw new Error('could not locate _TALKER_KEY_SPECS in talker.js')
    const talkerCtx = vm.createContext({})
    vm.runInContext(talkerMatch[0] + '\n;globalThis.__TALKER_KEY_SPECS = _TALKER_KEY_SPECS', talkerCtx)
    const talkerStorageKeys = talkerCtx.__TALKER_KEY_SPECS.map(s => s.storageKey)

    const updaterMatch = updaterJs.match(/async function github_token\([^)]*\)\s*\{[\s\S]*?\n\}/)
    if (!updaterMatch) throw new Error('could not locate github_token() in updater.js')
    const updaterReadKeys = []
    const updaterCtx = vm.createContext({
      window: { _shared_origin: false },
      localStorage: {
        getItem(k) {
          updaterReadKeys.push(k)
          return 'FAKE_UPDATER_PARITY_TOKEN'
        },
        setItem() {},
      },
      _this: { global_store: {} },
      _item: () => null,
      _modal: () => Promise.resolve(null),
    })
    vm.runInContext(updaterMatch[0] + '\n;globalThis.__github_token = github_token', updaterCtx)
    await updaterCtx.__github_token()

    check(
      'GitHub token storage name in _KEYS_TABLE equals key read by updater.js github_token()',
      [updaterReadKeys.length, keysTable.some(e => e.storageKey === updaterReadKeys[0])],
      [1, true],
    )
    const voiceStorageKeysInKeys = keysTable
      .map(entry => entry.storageKey)
      .filter(k => k !== updaterReadKeys[0])
    check(
      'voice key storage names in _KEYS_TABLE equal _TALKER_KEY_SPECS in talker.js',
      voiceStorageKeysInKeys,
      talkerStorageKeys,
    )
  }

  // 12. Item-text and code hygiene (minimal visible length is checked by tests/item_texts_test.js).
  {
    const opener = '<'.repeat(2)
    const noMacroOpener = text => (text.match(new RegExp(`(?<!\\\\)${opener}`, 'g')) ?? []).length === 0
    const noEvalMacro = text => !text.includes('@{')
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
    check('keys.js checks window._shared_origin, uses .has("shared"), and never compares hostnames', [
      keysJs.includes('window._shared_origin'),
      keysJs.includes(".has('shared')"),
      /hostname/.test(keysJs),
    ], [true, true, false])
  }

  if (failures) {
    console.log(`${failures} FAILED`)
    process.exit(1)
  }
  console.log('all ok')
})().catch(e => {
  console.error(e)
  process.exit(1)
})
