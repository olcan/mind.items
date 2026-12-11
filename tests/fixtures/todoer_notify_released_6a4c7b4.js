// FIXTURE, never edited to follow the list: the released list's receiver of relayed notification
// clicks, verbatim from todoer.js at 6a4c7b4 (the release before the notification talk action).
// It holds the six contract constants (as `var`, so that a vm context exposes them) and the twelve
// functions that `_on_notify_message` needs there. tests/todoer_test.js evaluates it for the
// mixed-version checks (71t, 71u), so that the table needs no git state.

var NOTIFY_CLICK_TYPE = 'mindpage:notificationclick' // app service-worker contract: click relay

var NOTIFY_CLICK_QUERY = 'mindpage:notificationclick:query' // app service-worker contract: side-effect-free window discovery

var NOTIFY_CLICK_STATUS = 'mindpage:notificationclick:status' // app service-worker contract: discovery answer (showing, canHandle)

var NOTIFY_CLICK_RELAY = 'mindpage:notificationclick:relay' // app service-worker contract: confirmed worker event

var NOTIFY_CLICK_READY = 'mindpage:notificationclick:ready' // app service-worker contract: drain pending clicks

var NOTIFY_CLICK_RECEIVED = 'mindpage:notificationclick:received' // app service-worker contract: acknowledge click receipt

function _notify_account_left() {
  return typeof window != 'undefined' && !!window._notification_account_left
}

function _notify_post(msg, source = null) {
  if (typeof source?.postMessage == 'function') {
    try {
      source.postMessage(msg)
      return true
    } catch (e) {}
  }
  const sw = typeof navigator != 'undefined' ? navigator.serviceWorker : null
  if (typeof sw?.controller?.postMessage == 'function') {
    try {
      sw.controller.postMessage(msg)
      return true
    } catch (e) {}
  }
  if (typeof sw?.getRegistration == 'function') {
    Promise.resolve(sw.getRegistration()).then(
      reg => {
        try {
          reg?.active?.postMessage?.(msg)
        } catch (e) {}
      },
      () => {}
    )
    return true
  }
  if (sw?.ready && typeof sw.ready.then == 'function') {
    Promise.resolve(sw.ready).then(
      reg => {
        try {
          reg?.active?.postMessage?.(msg)
        } catch (e) {}
      },
      () => {}
    )
    return true
  }
  return false
}

function _notify_ack(id, source = null) {
  if (typeof id != 'string' || !id) return false
  return _notify_post({ type: NOTIFY_CLICK_RECEIVED, id }, source)
}

function _notify_fixed_view() {
  try {
    const search = typeof location != 'undefined' ? location.search : ''
    return !!search && !!new URLSearchParams(search).get('shared')
  } catch (e) {
    return false
  }
}

function _notify_is_target(item) {
  const el = item?.elem
  return !!el?.classList?.contains('target') && !el.classList.contains('hidden')
}

function _notify_show_here(item, line) {
  if (typeof _update_dom != 'function' || typeof document?.querySelector != 'function') {
    if (line) {
      try {
        MindBox.select_in_target(line)
      } catch (e) {}
    }
    try {
      MindBox.scroll_to_target?.()
    } catch (e) {}
    return
  }
  _update_dom().then(() => {
    const live = _item(item.id, { silent: true })
    const sup = live?.elem
    if (!sup?.classList?.contains('target') || sup.classList.contains('hidden')) return
    const target = sup.querySelector?.('.container.target')
    if (line && target) {
      try {
        const pos = typeof live.text == 'string' ? live.text.indexOf(line) : -1
        if (pos >= 0) {
          const textarea = target.querySelector('textarea')
          if (textarea) {
            textarea.focus()
            textarea.setSelectionRange(_zwsp_offset(textarea.value, pos), _zwsp_offset(textarea.value, pos + line.length))
          } else target.setAttribute('data-selection', `${pos},${pos + line.length}`)
        }
      } catch (e) {}
    }
    const header = document.querySelector('.header')
    const vh = typeof visualViewport != 'undefined' && visualViewport ? visualViewport.height : typeof innerHeight == 'number' ? innerHeight : 0
    if (vh > 0 && (sup.offsetTop < document.body.scrollTop || sup.offsetTop > document.body.scrollTop + vh - 200)) {
      const y = Math.max(header ? header.offsetTop : 0, sup.offsetTop - vh / 4)
      typeof _scroll_to == 'function' ? _scroll_to(y) : document.body.scrollTo(0, y)
    }
  })
}

function _snippet_uses_suffix(text, todo_offset) {
  return (
    !!text.substring(todo_offset + 5).match(/^\s*(\[[a-z]+\]|[\p{L}\d])/u) ||
    !text.substring(0, todo_offset).match(/[\p{P}\p{L}\d]\s*$/u)
  )
}

function _todo_offset(text) {
  let todo_offset = -1
  _replace_tags(text, '(?:^|\\s|\\()#todo', (m, offset) => {
    if (todo_offset < 0) todo_offset = offset
  })
  if (todo_offset < 0) return -1
  while (text[todo_offset] != '#') todo_offset++ // skip leading delimiter
  return todo_offset
}

function _without_log(text) {
  return text.replace(/(?:^|\n)[ \t]*```(?:\S+:)?_log(?:_hidden|_removed)?(?::\S*\.\S*)?(?:[ \t][^\n]*)?(?:\n[\s\S]*?)?\n[ \t]*```[ \t]*(?=\n|$)/gi, '')
}

function _extract_todo_snippet(item, cut = {}) {
  // read text and determine todo tag positions (the mode is decided on the text as read, as
  // the marker writer decides it; the bridge's _log block is dropped from the chosen slice)
  let text = item.read()
  let todo_offsets = []

  // note trailing delimiter is added automatically by _replace_tags
  _replace_tags(text, '(?:^|\\s|\\()#todo', (m, offset) =>
    todo_offsets.push(offset)
  )
  if (todo_offsets.length == 0) {
    error(`could not locate #todo tag in todo item '${item.name}'`)
    return // falsy return can be detected by caller
  }
  if (todo_offsets.length > 1) {
    warn(
      `found multiple (${todo_offsets.length}) #todo tags in ` +
        `item '${item.name}'; using only first occurrence for snippet`
    )
  }
  let todo_offset = todo_offsets[0]
  while (text[todo_offset] != '#') todo_offset++ // skip leading delimiter

  // determine if we should use suffix or prefix (the rule shared with the marker writer)
  const use_suffix = _snippet_uses_suffix(text, todo_offset)

  if (use_suffix) {
    // use suffix (without the log), truncate on right
    text = _without_log(text.substring(todo_offset))
    if (text.length > 200) {
      // truncate on first whitespace in tail (index > 200)
      // note we only truncate on whitespace to avoid breaking tags or urls
      const cutoff = text.substr(200).search(/\s/)
      if (cutoff >= 0) {
        cut.tail = text.substr(200 + cutoff)
        text = text.substr(0, 200 + cutoff) + ' …'
      }
    }
  } else {
    // use prefix (without the log), truncate (and align) on left
    text = _without_log(text.substring(0, todo_offset + 5))
    if (text.length > 200) {
      // truncate on _last_ whitespace in head (index < end - 200)
      // note we only truncate on whitespace to avoid breaking tags or urls
      const cutoff = text.substr(0, text.length - 200).search(/\s[^\s]*$/)
      if (cutoff >= 0) {
        cut.head = text.substr(0, cutoff + 1)
        text = '… ' + text.substr(cutoff + 1)
      }
    }
  }

  return text
}

function _todo_line(snippet) {
  const lines = snippet.split('\n')
  const line = _todo_offset(snippet) === 0 ? lines[0] : lines[lines.length - 1]
  return line.replace(/^[\s…]+|[\s…]+$/g, '')
}

function _on_notify_message(event) {
  if (_notify_account_left()) return false
  const msg = event?.data
  if (!msg || typeof msg != 'object') return false
  const is_query = msg.type == NOTIFY_CLICK_QUERY
  if (!is_query && msg.type != NOTIFY_CLICK_TYPE) return false
  const data = msg.data
  if (!data || typeof data != 'object' || data.source != 'todoer') return false
  const source = event?.source ?? null
  const id = typeof msg.id == 'string' && msg.id ? msg.id : null
  const handled = (_todoer.store.notify_handled ??= new Set())
  if (is_query) {
    if (!id) return false
    if (handled.has(id) || !data.item) {
      _notify_post({ type: NOTIFY_CLICK_STATUS, id, showing: false, canHandle: true }, source)
      return true
    }
    const item = typeof data.item == 'string' ? _item(data.item, { silent: true }) : null
    const canHandle = !!item && !_notify_fixed_view()
    const showing = canHandle && _notify_is_target(item)
    _notify_post({ type: NOTIFY_CLICK_STATUS, id, showing, canHandle }, source)
    return true
  }
  if (id && handled.has(id)) {
    _notify_ack(id, source)
    return true
  }
  const remember = () => {
    if (!id) return
    handled.add(id)
    if (handled.size > 50) handled.delete(handled.values().next().value)
  }
  if (!data.item) {
    remember()
    _notify_ack(id, source)
    window.focus()
    return true
  }
  if (typeof data.item != 'string') return false
  const item = _item(data.item, { silent: true })
  if (!item) return false
  const text = item.tags_visible?.includes('#todo') ? _extract_todo_snippet(item) : null
  const line = text ? _todo_line(text) : null
  if (_notify_is_target(item)) {
    if (_notify_fixed_view()) return false
    remember()
    _notify_show_here(item, line)
  } else if (typeof item.select == 'function') {
    if (!item.select()) return false
    remember()
    if (line) {
      try {
        MindBox.select_in_target(line)
      } catch (e) {}
    }
  } else {
    if (_notify_fixed_view()) return false
    MindBox.set(item.name, line ? { scroll: true, select: line } : { scroll: true })
    remember()
  }
  _notify_ack(id, source)
  window.focus()
  return true
}
