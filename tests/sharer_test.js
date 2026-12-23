#!/usr/bin/env node
// Plain-node table for sharer.js (extracted by source): single consolidated share regex,
// local last-image deletion when _share_lost is set after both maps are null, read-only guard,
// retained visibility, and zero unrelated deletions or _global_store reads on unshared items.
// Run: node tests/sharer_test.js
const assert = require('assert')
const fs = require('fs')
const path = require('path')

const src = fs.readFileSync(path.join(__dirname, '..', 'sharer.js'), 'utf8')

// Helper to instantiate sharer.js functions with minimal fakes
function makeEnv({ items = [], readonly = false, uid = 'u_test' } = {}) {
  const deletedPaths = []
  const uploadedPaths = []
  const logs = []
  const errors = []
  const byId = new Map(items.map(it => [it.id, it]))
  const byName = new Map(items.map(it => [it.name, it]))

  const _ = {
    keys: obj => (obj ? Object.keys(obj) : []),
  }
  const each = (arr, fn) => {
    for (let i = 0; i < arr.length; i++) fn(arr[i], i)
  }
  const apply = (arr, fn) => {
    for (let i = 0; i < arr.length; i++) arr[i] = fn(arr[i], i)
  }
  const empty = x => !x || (Array.isArray(x) ? x.length === 0 : Object.keys(x).length === 0)
  const defined = x => x !== undefined
  const diff = (a, b) => a.filter(x => !b.includes(x))
  const uniq = a => Array.from(new Set(a))
  const merge = (target, patch) => {
    for (const [k, v] of Object.entries(patch)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        target[k] = target[k] && typeof target[k] === 'object' ? target[k] : {}
        merge(target[k], v)
      } else {
        target[k] = v
      }
    }
  }
  const _items = () => items
  const _item = id => byId.get(id) ?? byName.get(id) ?? null
  const _this = { dependents: [] }
  const _user = { uid }
  const _special_tag = t => /^#share\//.test(t)
  const _resolve_tags = (_label, tags) => tags
  const when_server_confirmed = (_it, _name, fn) => fn()
  const delete_upload = async p => {
    deletedPaths.push(p)
  }
  const upload = async (_blob, opts) => {
    uploadedPaths.push(opts.path)
  }
  const print = msg => logs.push(msg)
  const error = msg => errors.push(msg)

  const api = new Function(
    '_',
    'each',
    'apply',
    'empty',
    'defined',
    'diff',
    'uniq',
    'merge',
    '_items',
    '_item',
    '_this',
    '_user',
    '_readonly',
    '_special_tag',
    '_resolve_tags',
    'when_server_confirmed',
    'delete_upload',
    'upload',
    'print',
    'error',
    `${src}\nreturn { _share_tag_regex, _special_tag_aliases, _on_welcome, _update_shared, _update_shared_deps, _on_item_change }`
  )(
    _,
    each,
    apply,
    empty,
    defined,
    diff,
    uniq,
    merge,
    _items,
    _item,
    _this,
    _user,
    readonly,
    _special_tag,
    _resolve_tags,
    when_server_confirmed,
    delete_upload,
    upload,
    print,
    error
  )
  return { api, deletedPaths, uploadedPaths, logs, errors }
}

;(async () => {
  // 1. Single consolidated share regex in sharer.js and alias agreement
  const regexLiterals = src.match(/\/\^#share\\\/[^\n]+\//g) ?? []
  assert.equal(regexLiterals.length, 1, 'sharer.js declares only one #share regex literal')
  const { api: rxApi } = makeEnv()
  assert.deepEqual(rxApi._special_tag_aliases('#share/k1/0'), ['#features/_share'])
  assert.deepEqual(rxApi._special_tag_aliases('#share/k1'), ['#features/_share'])
  assert.equal(rxApi._special_tag_aliases('#share/k1/bad'), null)
  assert.deepEqual(Array.from('#share/a-b_1/7'.match(rxApi._share_tag_regex)).slice(1), ['a-b_1', '7'])

  // 2. Last-image deletion on direct local _on_item_change even after both live & attr maps are null
  {
    const store = { _sharer: { images: { 'public/images/img1.png': 1000 } } }
    const target = {
      id: 'id1',
      name: '#img_item',
      tags: ['#img_item'],
      shared: null,
      _share_lost: true,
      _global_store: store,
      global_store: store,
      dependencies: [],
      images: () => {
        throw new Error('images() should not run when !item.shared?.indices')
      },
      share: () => {
        throw new Error('share() should not run on unshared cleanup')
      },
      unshare: () => {
        throw new Error('unshare() should not run when shared is already null')
      },
    }
    const env = makeEnv({ items: [target] })
    env.api._on_item_change('id1', '#img_item', '#img_item', false, false, false)
    await new Promise(r => setImmediate(r))
    assert.deepEqual(env.deletedPaths, ['public/images/img1.png'], 'tracked last image deleted via delete_upload')
    assert.deepEqual(Object.keys(store._sharer.images), [], 'deleted image removed from global_store._sharer.images')
    assert.deepEqual(env.errors, [])
  }

  // 3. Read-only guard stays respected even when _share_lost is true
  {
    const store = { _sharer: { images: { 'public/images/img_ro.png': 1000 } } }
    const target = {
      id: 'id_ro',
      name: '#ro_item',
      tags: ['#ro_item'],
      shared: null,
      _share_lost: true,
      _global_store: store,
      global_store: store,
      dependencies: [],
    }
    const env = makeEnv({ items: [target], readonly: true })
    env.api._on_item_change('id_ro', '#ro_item', '#ro_item', false, false, false)
    await new Promise(r => setImmediate(r))
    assert.deepEqual(env.deletedPaths, [], 'read-only skips image deletion')
    assert.ok('public/images/img_ro.png' in store._sharer.images, 'read-only preserves tracked receipt')
  }

  // 4. Retained visibility keeps tracked image (zero deletions)
  {
    const store = { _sharer: { images: { 'public/images/keep.png': 1000 } } }
    const target = {
      id: 'id_keep',
      name: '#keep_item',
      label: '#keep_item',
      tags: ['#keep_item', '#share/k_keep/0'],
      shared: { keys: ['k_keep'], indices: { k_keep: 0 } },
      _share_lost: false,
      _global_store: store,
      global_store: store,
      dependencies: [],
      images: () => ['u_test/images/keep.png'],
      share: () => {},
      unshare: () => {},
    }
    const env = makeEnv({ items: [target] })
    env.api._on_item_change('id_keep', '#keep_item', '#keep_item', false, false, false)
    await new Promise(r => setImmediate(r))
    assert.deepEqual(env.deletedPaths, [], 'retained visible item deletes no images')
    assert.ok('public/images/keep.png' in store._sharer.images, 'retained image stays tracked')
  }

  // 5. Zero unrelated deletions and zero _global_store reads on unshared items
  //    (unrelated local edit, _update_shared_deps pass, and _on_welcome pass)
  {
    let storeReads = 0
    const unsharedWithOldReceipt = {
      id: 'id_unrel',
      name: '#unrel_item',
      tags: ['#unrel_item'],
      shared: null,
      _share_lost: false,
      dependencies: [],
      get _global_store() {
        storeReads++
        return { _sharer: { images: { 'public/images/historical.png': 1000 } } }
      },
      get global_store() {
        storeReads++
        return { _sharer: { images: { 'public/images/historical.png': 1000 } } }
      },
    }
    const env = makeEnv({ items: [unsharedWithOldReceipt] })
    env.api._on_item_change('id_unrel', '#unrel_item', '#unrel_item', false, false, false)
    env.api._update_shared_deps()
    env.api._on_welcome()
    await new Promise(r => setImmediate(r))
    assert.equal(storeReads, 0, 'unshared items never read _global_store on unrelated edit, dep pass or welcome')
    assert.deepEqual(env.deletedPaths, [], 'zero unrelated deletions')
  }

  console.log('ok sharer_test.js (5 assertions groups passed)')
})().catch(e => {
  console.error(e)
  process.exit(1)
})
