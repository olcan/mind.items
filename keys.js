// Moves device-local keys between devices through this item's encrypted hidden store
// (`_this._global_store._keys`, a single JSON string scalar backed by Firestore hidden document
// `global_store_<saved_id>`). Run one transfer at a time while both devices are online.
// Commands: `/keys pack`, `/keys unpack`, `/keys`, `/keys clear`.
// No key value is ever shown in a modal, logged, written to item text, or placed in an error.
// Requires a live signed-in personal account; returns silently on the isolated shared origin.

// Add a key in one line: { name, storageKey }.
const _KEYS_TABLE = [
  { name: 'GitHub token', storageKey: 'mindpage_github_token' }, // /_update and updater.js (github_token)
  { name: 'Soniox', storageKey: 'mindpage_soniox_api_key' }, // talker.js (_TALKER_KEY_SPECS)
  { name: 'xAI', storageKey: 'mindpage_xai_api_key' }, // talker.js (_TALKER_KEY_SPECS)
  { name: 'Gemini', storageKey: 'mindpage_gemini_api_key' }, // talker.js (_TALKER_KEY_SPECS)
]

const _KEYS_STORE_FIELD = '_keys'

function _keys_is_shared_origin() {
  return typeof window != 'undefined' && !!window._shared_origin
}

function _keys_account_error() {
  try {
    const loc = typeof location != 'undefined' ? location : typeof window != 'undefined' ? window.location : null
    const search = loc?.search ?? ''
    if (search && new URLSearchParams(search).has('shared')) return '/keys does not run on a shared page.'
  } catch {
    return '/keys cannot check this page address.'
  }
  if (typeof window == 'undefined') return '/keys requires a signed-in personal account.'
  if (window._notification_account_left) return '/keys does not run after leaving the account; reload first.'
  if (window._readonly) return '/keys does not run on a read-only page.'
  const uid = window._user?.uid
  if (typeof uid != 'string' || !uid || uid == 'anonymous') {
    return '/keys requires a signed-in personal account.'
  }
  return null
}

function _keys_mutation_error() {
  const err = _keys_account_error()
  if (err) return err
  let savedId
  try {
    savedId = _this?.saved_id
  } catch {
    savedId = null
  }
  if (!savedId) return '/keys requires this item to be saved first; wait a moment and try again.'
  if (window._server_confirmed !== true || window._server_current !== true) {
    return '/keys requires a current server connection; wait until sync catches up and try again.'
  }
  return null
}

function _keys_storage() {
  try {
    return typeof localStorage != 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

function _keys_modal(msg) {
  if (typeof _modal == 'function') return _modal({ content: msg, confirm: 'OK', background: 'confirm' })
  if (typeof _modal_alert == 'function') return _modal_alert(msg)
}

function _keys_read_store() {
  try {
    const store = _this._global_store
    if (!store || typeof store != 'object' || Array.isArray(store)) return null
    return store
  } catch {
    return null
  }
}

function _keys_read_pack(store) {
  if (!store) return { kind: 'unreadable' }
  if (!Object.prototype.hasOwnProperty.call(store, _KEYS_STORE_FIELD) || store[_KEYS_STORE_FIELD] === undefined) {
    return { kind: 'absent' }
  }
  const raw = store[_KEYS_STORE_FIELD]
  if (typeof raw != 'string') return { kind: 'invalid' }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { kind: 'invalid' }
  }
  if (!parsed || typeof parsed != 'object' || Array.isArray(parsed)) return { kind: 'invalid' }
  for (const k of Object.keys(parsed)) {
    if (k != 'at' && k != 'keys') return { kind: 'invalid' }
  }
  if (typeof parsed.at != 'number' || !Number.isFinite(parsed.at) || Number.isNaN(new Date(parsed.at).getTime())) {
    return { kind: 'invalid' }
  }
  const rawKeys = parsed.keys
  if (!rawKeys || typeof rawKeys != 'object' || Array.isArray(rawKeys)) return { kind: 'invalid' }
  const ownKeys = Object.keys(rawKeys)
  if (!ownKeys.length) return { kind: 'invalid' }
  const known = new Set(_KEYS_TABLE.map(s => s.storageKey))
  let hasUnknown = false
  for (const k of ownKeys) {
    const v = rawKeys[k]
    if (typeof v != 'string' || v.trim() === '') return { kind: 'invalid' }
    if (!known.has(k)) hasUnknown = true
  }
  if (hasUnknown) return { kind: 'mixed' }
  const entries = []
  for (const spec of _KEYS_TABLE) {
    if (Object.prototype.hasOwnProperty.call(rawKeys, spec.storageKey)) {
      entries.push({ spec, value: rawKeys[spec.storageKey] })
    }
  }
  return { kind: 'ok', raw, at: parsed.at, entries }
}

function _keys_format_time(at) {
  if (typeof at != 'number' || !Number.isFinite(at)) return 'unknown time'
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return 'unknown time'
  return d.toLocaleString()
}

function _keys_read_local_slots(storage, entries) {
  const existing = new Map()
  const conflicts = []
  for (const entry of entries) {
    let cur
    try {
      cur = storage.getItem(entry.spec.storageKey)
    } catch {
      return { ok: false, failedName: entry.spec.name }
    }
    const text = typeof cur == 'string' ? cur : ''
    existing.set(entry.spec.storageKey, text)
    if (text.trim() !== '' && text !== entry.value) conflicts.push(entry.spec)
  }
  return { ok: true, existing, conflicts }
}

// => /keys [pack|unpack|clear]
// moves device-local keys between devices through this item's encrypted hidden store
async function _on_command_keys(args) {
  if (_keys_is_shared_origin()) return

  const sub = typeof args == 'string' ? args.trim().toLowerCase() : ''
  const isMutation = sub == 'pack' || sub == 'unpack' || sub == 'clear'
  const guardErr = isMutation ? _keys_mutation_error() : _keys_account_error()
  if (guardErr) {
    _keys_modal(guardErr)
    return
  }

  if (!sub) {
    const store = _keys_read_store()
    const pack = _keys_read_pack(store)
    if (pack.kind == 'unreadable') {
      _keys_modal("Could not read this item's hidden store.")
      return
    }
    if (pack.kind == 'absent') {
      _keys_modal("This device's view: nothing is packed.")
      return
    }
    if (pack.kind == 'invalid') {
      _keys_modal("This device's view: the packed entry is invalid. Run /keys clear to discard it.")
      return
    }
    if (pack.kind == 'mixed') {
      _keys_modal(
        "This device's view: the packed entry includes keys this item does not recognize. Update this item before unpacking, or run /keys clear to discard it.",
      )
      return
    }
    const names = pack.entries.map(e => e.spec.name)
    _keys_modal(
      `This device's view — packed (${names.length}): ${names.join(', ')}\nPacked at: ${_keys_format_time(pack.at)}`,
    )
    return
  }

  if (sub == 'pack') {
    const store = _keys_read_store()
    if (!store) {
      _keys_modal("Could not read this item's hidden store; nothing was packed.")
      return
    }
    const storage = _keys_storage()
    if (!storage) {
      _keys_modal('Browser storage is not available; nothing was packed.')
      return
    }
    const packed = {}
    const packedNames = []
    const missingNames = []
    for (const spec of _KEYS_TABLE) {
      let val
      try {
        val = storage.getItem(spec.storageKey)
      } catch {
        _keys_modal(`Could not read ${spec.name} from browser storage; the packed store was not changed.`)
        return
      }
      if (typeof val == 'string' && val.trim() !== '') {
        packed[spec.storageKey] = val
        packedNames.push(spec.name)
      } else {
        missingNames.push(spec.name)
      }
    }
    if (!packedNames.length) {
      _keys_modal(`No keys found on this device.\nNot on this device: ${missingNames.join(', ')}`)
      return
    }
    const had = Object.prototype.hasOwnProperty.call(store, _KEYS_STORE_FIELD)
    const prev = had ? store[_KEYS_STORE_FIELD] : undefined
    store[_KEYS_STORE_FIELD] = JSON.stringify({ at: Date.now(), keys: packed })
    try {
      _this.save_global_store({ invalidate_elem_cache: false })
    } catch {
      if (had) store[_KEYS_STORE_FIELD] = prev
      else delete store[_KEYS_STORE_FIELD]
      _keys_modal('Could not request saving the hidden store.')
      return
    }
    const missingText = missingNames.length ? missingNames.join(', ') : 'none'
    _keys_modal(
      `Copied locally (${packedNames.length}): ${packedNames.join(', ')}\n` +
        `Not on this device: ${missingText}\n` +
        'Sync to the hidden store was requested. Check /keys on the other device; an unused pack stays until cleared.',
    )
    return
  }

  if (sub == 'unpack') {
    let store = _keys_read_store()
    let pack = _keys_read_pack(store)
    if (pack.kind == 'unreadable') {
      _keys_modal("Could not read this item's hidden store; nothing was changed.")
      return
    }
    if (pack.kind == 'absent') {
      _keys_modal("This device's view: nothing is packed.")
      return
    }
    if (pack.kind == 'invalid') {
      _keys_modal('Cannot unpack: the packed entry is invalid. Run /keys clear to discard it.')
      return
    }
    if (pack.kind == 'mixed') {
      _keys_modal(
        'Cannot unpack: the packed entry includes keys this item does not recognize. Update this item first, or run /keys clear to discard it.',
      )
      return
    }
    let storage = _keys_storage()
    if (!storage) {
      _keys_modal('Browser storage is not available; the packed store was kept.')
      return
    }
    const scan = _keys_read_local_slots(storage, pack.entries)
    if (!scan.ok) {
      _keys_modal(`Could not read ${scan.failedName} from browser storage; the packed store was kept.`)
      return
    }
    if (scan.conflicts.length) {
      if (typeof _modal != 'function') {
        _keys_modal('Cannot confirm replacing differing keys on this device; the packed store was kept.')
        return
      }
      const uidBefore = window._user?.uid
      const rawBefore = pack.raw
      const conflictNames = scan.conflicts.map(s => s.name)
      let confirmed
      try {
        confirmed = await _modal({
          content:
            `Replace differing key${conflictNames.length == 1 ? '' : 's'} on this device (${conflictNames.length}): ${conflictNames.join(', ')}?\n` +
            `Packed at: ${_keys_format_time(pack.at)}`,
          confirm: 'Replace',
          cancel: 'Cancel',
          background: 'cancel',
        })
      } catch {
        return
      }
      if (confirmed !== true) return
      if (_keys_is_shared_origin()) return
      const postErr = _keys_mutation_error()
      if (postErr) {
        _keys_modal(postErr)
        return
      }
      if (window._user?.uid !== uidBefore) {
        _keys_modal('Account changed while confirming; nothing was written.')
        return
      }
      store = _keys_read_store()
      pack = _keys_read_pack(store)
      if (pack.kind != 'ok' || pack.raw !== rawBefore) {
        _keys_modal('The packed keys changed while confirming; nothing was written.')
        return
      }
      storage = _keys_storage()
      if (!storage) {
        _keys_modal('Browser storage is not available; the packed store was kept.')
        return
      }
      const postScan = _keys_read_local_slots(storage, pack.entries)
      if (!postScan.ok) {
        _keys_modal(`Could not read ${postScan.failedName} from browser storage; the packed store was kept.`)
        return
      }
      for (const entry of pack.entries) {
        if (postScan.existing.get(entry.spec.storageKey) !== scan.existing.get(entry.spec.storageKey)) {
          _keys_modal('Browser storage changed while confirming; nothing was written.')
          return
        }
      }
    }
    const writtenNames = []
    for (const entry of pack.entries) {
      try {
        storage.setItem(entry.spec.storageKey, entry.value)
      } catch {
        const extra = writtenNames.length
          ? `\nWritten before failure (${writtenNames.length}): ${writtenNames.join(', ')}`
          : ''
        _keys_modal(`Could not write ${entry.spec.name} to browser storage; the packed store was kept.${extra}`)
        return
      }
      writtenNames.push(entry.spec.name)
    }
    const had = Object.prototype.hasOwnProperty.call(store, _KEYS_STORE_FIELD)
    const prev = had ? store[_KEYS_STORE_FIELD] : undefined
    delete store[_KEYS_STORE_FIELD]
    try {
      _this.save_global_store({ invalidate_elem_cache: false })
    } catch {
      if (had) store[_KEYS_STORE_FIELD] = prev
      _keys_modal(
        `Wrote locally (${writtenNames.length}): ${writtenNames.join(', ')}\nCould not request cleanup of the hidden store; run /keys clear.`,
      )
      return
    }
    _keys_modal(
      `Wrote locally (${writtenNames.length}): ${writtenNames.join(', ')}\n` +
        'Cleanup of the hidden store was requested. Check /keys on the source device to confirm it cleared.',
    )
    return
  }

  if (sub == 'clear') {
    const store = _keys_read_store()
    const pack = _keys_read_pack(store)
    if (pack.kind == 'unreadable') {
      _keys_modal("Could not read this item's hidden store.")
      return
    }
    const had = Object.prototype.hasOwnProperty.call(store, _KEYS_STORE_FIELD)
    const prev = had ? store[_KEYS_STORE_FIELD] : undefined
    if (had) delete store[_KEYS_STORE_FIELD]
    try {
      _this.save_global_store({ invalidate_elem_cache: false })
    } catch {
      if (had) store[_KEYS_STORE_FIELD] = prev
      _keys_modal('Could not request clearing the hidden store.')
      return
    }
    if (pack.kind == 'ok') {
      const names = pack.entries.map(e => e.spec.name)
      _keys_modal(`Cleanup requested (${names.length}): ${names.join(', ')}`)
    } else if (pack.kind == 'invalid') {
      _keys_modal('Cleanup requested for the invalid pack.')
    } else if (pack.kind == 'mixed') {
      _keys_modal('Cleanup requested for the unrecognized pack.')
    } else {
      _keys_modal("Nothing is packed in this device's view; cleanup sync retry was requested.")
    }
    return
  }

  _keys_modal('Usage: /keys, /keys pack, /keys unpack, /keys clear')
}
