// Moves device-local keys between devices through this item's encrypted hidden store
// (`_this.global_store`, backed by Firestore hidden document `global_store_<saved_id>`).
// Commands: `/keys pack`, `/keys unpack`, `/keys`, `/keys clear`.
// No key value is ever shown in a modal, logged, written to item text, or placed in an error.
// Refuses to read or write on the isolated shared origin, in a fixed shared view, or read-only.

// Add a key in one line: { name, storageKey }.
const _KEYS_TABLE = [
  { name: 'GitHub token', storageKey: 'mindpage_github_token' }, // /_update and updater.js (github_token)
  { name: 'Soniox', storageKey: 'mindpage_soniox_api_key' }, // talker.js (_TALKER_KEY_SPECS)
  { name: 'xAI', storageKey: 'mindpage_xai_api_key' }, // talker.js (_TALKER_KEY_SPECS)
  { name: 'Gemini', storageKey: 'mindpage_gemini_api_key' }, // talker.js (_TALKER_KEY_SPECS)
]

function _keys_blocked_reason() {
  if (typeof window != 'undefined' && window._shared_origin) return 'shared'
  try {
    const loc = typeof location != 'undefined' ? location : typeof window != 'undefined' ? window.location : null
    const search = loc?.search ?? ''
    if (search && new URLSearchParams(search).get('shared')) return 'shared'
  } catch {}
  if (typeof window != 'undefined' && window._readonly) return 'read-only'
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
    return store && typeof store == 'object' ? store : null
  } catch {
    return null
  }
}

function _keys_read_pack() {
  const store = _keys_read_store()
  if (!store) return null
  const rawKeys = store.keys
  if (!rawKeys || typeof rawKeys != 'object' || Array.isArray(rawKeys)) return null
  const entries = []
  for (const spec of _KEYS_TABLE) {
    if (!Object.prototype.hasOwnProperty.call(rawKeys, spec.storageKey)) continue
    const val = rawKeys[spec.storageKey]
    if (typeof val == 'string' && val.trim() !== '') entries.push({ spec, value: val })
  }
  if (!entries.length) return null
  const at = typeof store.at == 'number' && Number.isFinite(store.at) ? store.at : null
  return { entries, at }
}

function _keys_write_store(next) {
  const store = _keys_read_store()
  if (!store) return false
  const prev = Object.entries(store)
  try {
    for (const k of Object.keys(store)) delete store[k]
    if (next) {
      store.keys = next.keys
      store.at = next.at
    }
    _this.save_global_store({ invalidate_elem_cache: false })
    return true
  } catch {
    for (const k of Object.keys(store)) delete store[k]
    for (const [k, v] of prev) store[k] = v
    return false
  }
}

function _keys_format_time(at) {
  if (typeof at != 'number' || !Number.isFinite(at)) return 'unknown time'
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return 'unknown time'
  return d.toLocaleString()
}

// => /keys [pack|unpack|clear]
// moves device-local keys between devices through this item's encrypted hidden store
function _on_command_keys(args) {
  const blocked = _keys_blocked_reason()
  if (blocked) {
    _keys_modal(`/keys does not run on a ${blocked} page.`)
    return
  }

  const raw = typeof args == 'string' ? args.trim() : ''
  const parts = raw ? raw.split(/\s+/) : []
  if (parts.length > 1) {
    _keys_modal('Usage: /keys, /keys pack, /keys unpack, /keys clear')
    return
  }
  const sub = parts.length ? parts[0].toLowerCase() : ''

  if (!sub) {
    const pack = _keys_read_pack()
    if (!pack) {
      _keys_modal('Nothing is packed.')
      return
    }
    const names = pack.entries.map(e => e.spec.name)
    _keys_modal(`Packed (${names.length}): ${names.join(', ')}\nPacked at: ${_keys_format_time(pack.at)}`)
    return
  }

  if (sub == 'pack') {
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
    if (!_keys_write_store({ keys: packed, at: Date.now() })) {
      _keys_modal('Could not save the hidden store.')
      return
    }
    const missingText = missingNames.length ? missingNames.join(', ') : 'none'
    _keys_modal(`Packed (${packedNames.length}): ${packedNames.join(', ')}\nNot on this device: ${missingText}`)
    return
  }

  if (sub == 'unpack') {
    const pack = _keys_read_pack()
    if (!pack) {
      _keys_modal('Nothing is packed.')
      return
    }
    const storage = _keys_storage()
    if (!storage) {
      _keys_modal('Browser storage is not available; the packed store was kept.')
      return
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
    if (!_keys_write_store(null)) {
      _keys_modal(
        `Unpacked (${writtenNames.length}): ${writtenNames.join(', ')}\nCould not clear the hidden store; run /keys clear.`,
      )
      return
    }
    _keys_modal(`Unpacked (${writtenNames.length}): ${writtenNames.join(', ')}\nThe hidden store is now empty.`)
    return
  }

  if (sub == 'clear') {
    const store = _keys_read_store()
    if (!store || !Object.keys(store).length) {
      _keys_modal('Nothing is packed.')
      return
    }
    const pack = _keys_read_pack()
    if (!_keys_write_store(null)) {
      _keys_modal('Could not clear the hidden store.')
      return
    }
    if (pack) {
      const names = pack.entries.map(e => e.spec.name)
      _keys_modal(`Cleared (${names.length}): ${names.join(', ')}`)
    } else {
      _keys_modal('Cleared the hidden store.')
    }
    return
  }

  _keys_modal('Usage: /keys, /keys pack, /keys unpack, /keys clear')
}
