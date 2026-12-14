#todoer helps manage todo items.  
- Try <<link_eval(_this, 'create_pinned_item()', 'creating a pinned item')>> with drag-and-drop lists.
- `/todo [text]` creates a todo. Drop a todo on a bin to delegate it to the vault agent, mark it done, snooze it or delete it.
- Select a row (a click, or **`j`** and **`k`** to cycle every list on the page) for its buttons and their keys: **`a`** agent, **`d`** done, **`s`** snooze, **`x`** delete, **`b`** clear the bell, **`h`** item history (on any saved item, when the pusher has a destination), **`u`** take back.
- A bell says why a row came up; a chat with a new reply from the agent is listed with a `reply` bell (wiki links in the reply's first line open as links where it is shown as written, while the rest stays text). An item that an agent wrote is listed with an `item` bell, for the latest hundred such items. A click on a bell clears it.
- `/notify on` turns on desktop notifications for what waits on you.
- With a second window open, **`w`** (or the two-pane button) links them: a targetless window stays the list, marking the row the other shows and acting on it with its buttons and keys; where both have targets, selecting a row gives its target up and opens it in the other. **`w`** in either ends the link. Shift+click a tag, row or number, or press **`Shift+j`** and **`Shift+k`**, to open in the other (links if needed).
#### Commands
<< command_table() >>
#### Functions
<< js_table(/^[a-z]/) >>

```js_removed:todoer.js
// todoer.js
```

```html_widget_removed:todoer-widget.html
// todoer-widget.html
```

```html_snooze_modal_removed:todoer-snooze-modal.html
// todoer-snooze-modal.html
```

```js:js_init_removed
// the child-customization hook (the vault's notes/design/mind_task_chat.md, section 3): the app
// calls window._customize_child(parent, text) after it allocates a child's label (Ctrl/Shift+Enter
// on a unique label) and APPENDS what it returns after the label. A child of a todo item (unless
// it is a first chat item under chat/vault passing tagged_first_chat below) becomes a
// TASK CHAT (the route tag and #_autodep on the label's line, the first user turn on the next:
// the app's #_autodep applies to the carrier's DESCENDANTS, 2026-09-27, so the chat's own tag
// never makes it depend on the todo; only the todo or one of its unique label ancestors
// carrying the tag would, while
// every item beneath the chat depends on its parent by label prefix); a child of a VAULT CHAT
// becomes its continuation (the first user turn on the next line; the parent's label as a
// hidden tag beside the label only when no label-prefix ancestor carries #_autodep: a chat
// made before that tag, or a label-ancestor scan that exhausts the lookup bound after a valid
// lineage), a vault chat being
// a chat item whose direct-chat lineage (the app's own rule, as agent/chat.js walks it and the
// bridge's resolve_chain resolves it: the ONE chat dependency named by a hidden tag or by the
// item's label prefix) is VALID TO ITS ROOT (an ambiguous step or a cycle anywhere on it, a
// routed item included, gives nothing: the bridge could not resolve such a chat either) and
// carries an item the app's grammar view routes to the vault (window._grammar.routed); any
// other parent is left as the app makes it — unless the caller passes a third argument
// `{ chat: true }` asking for a chat child (the app's own Ctrl/Shift+Enter call passes two
// arguments, so it stays unchanged), in which case a non-chat, non-todo parent with a resolved
// `#chat` root, a unique label (neither `#log`, duplicate, `#vault`, nor under `#vault/`,
// whose visible children break Mind Sync discovery) and no `#_autodep` on itself or its
// ancestors (judged by resolved `tags_raw` where exposed, so `#//_autodep` is caught too;
// adoption would make the child depend on the non-chat parent first, failing `is_chat_item`)
// gets the standalone vault-chat header (` #_chat/vault #_autodep` and the first user turn;
// `#_chat/vault` supplies the `#chat` closure and `#_agent/vault` route, and `#_autodep` lets
// continuations under the new chat resolve by label prefix). The walk takes one parent per step, never revisits
// an item, and looks an item up at most once (a memo, a label aliased to its id), at most
// LOOKUPS uncached lookups for the lineage walk and the label-ancestor scan together: a lineage
// past the bound stops at once with nothing and one console warning, whatever it had found; a
// scan past it after a valid lineage names the parent explicitly, with one warning. The app
// runs _init before its first render, so the hook is defined before any child can be created;
// its tag views drop the hiding underscore (a #_chat/vault line reads as #chat/vault) and its
// labels keep their #.
function _init() {
  const LOOKUPS = 64
  const label_of = item => (item?.label ?? '').replace(/^#/, '').toLowerCase()
  const lookup = (ref, budget) => {
    if (budget.seen.has(ref)) return budget.seen.get(ref)
    if (budget.left <= 0) {
      budget.exhausted = true
      return null
    }
    budget.left--
    let found = null
    try {
      found = _item(ref, { silent: true }) ?? null
    } catch (e) {
      found = null
    }
    budget.seen.set(ref, found)
    if (found?.id != null) budget.seen.set(found.id, found) // a label aliased to its id
    return found
  }
  const chat_root = budget => {
    try {
      return _exists('#chat', false) ? lookup('#chat', budget) : null
    } catch (e) {
      return null
    }
  }
  // the app's chat-item rule (chat.js): the dependencies begin with #chat's own, then #chat
  const is_chat_item = (item, root) => {
    const deps = item?.dependencies ?? []
    const prefix = [...(root.dependencies ?? []), root.id]
    return deps.length >= prefix.length && prefix.every((id, i) => deps[i] == id)
  }
  const AMBIGUOUS = Symbol('ambiguous')
  const EXHAUSTED = Symbol('exhausted')
  // the ONE chat parent (chat.js's chat_parent, the bridge's resolve_chain): among the chat
  // items of the dependencies, those named by the item's hidden tags are the tag-named
  // candidates and the label's parent by one segment the prefix candidate; one tag-named
  // candidate is the parent whatever the prefix candidate (a renamed node, `#p/plan-b
  // #_p/0/0`), none leaves the prefix candidate, two are the ambiguity; a scan the lookup
  // bound cuts short decides nothing (a provisional parent is discarded)
  const direct_parent = (item, root, budget) => {
    const label = label_of(item)
    const prefix_label = label.includes('/') ? label.slice(0, label.lastIndexOf('/')) : ''
    const hidden = (item.tags_hidden ?? []).map(tag => tag.toLowerCase())
    let tagged = null
    let prefix = null
    for (const id of item.dependencies ?? []) {
      const dep = lookup(id, budget)
      if (budget.exhausted) return EXHAUSTED
      if (!dep || !is_chat_item(dep, root)) continue
      const dep_label = label_of(dep)
      if (hidden.includes('#' + dep_label)) {
        if (tagged) return AMBIGUOUS
        tagged = dep
      } else if (prefix_label && dep_label == prefix_label) prefix = dep
    }
    return tagged ?? prefix
  }
  const vault_chat = (parent, budget) => {
    const root = chat_root(budget)
    if (!root || !is_chat_item(parent, root)) return false
    const visited = new Set()
    let item = parent
    let routed = false
    while (item) {
      if (visited.has(item.id)) return false // a cycle: no lineage the bridge could resolve
      visited.add(item.id)
      routed = routed || !!window._grammar?.routed?.(item.text ?? '')
      const next = direct_parent(item, root, budget)
      if (next === AMBIGUOUS) return false // two direct parents anywhere: nothing
      if (next === EXHAUSTED) {
        console.warn(`_customize_child: the chat lineage of ${parent.label} needs more than ${LOOKUPS} lookups; left as the app makes it`)
        return false
      }
      item = next // null: the chain's root
    }
    return routed // the whole chain valid: a vault chat when a link of it is routed
  }
  // whether a child of `parent` adopts it as its first dependency by the app's autodep rule: an
  // ancestor of the child in the app's tree (the parent, or one of the parent's own: the item
  // view's `ancestors`, the label prefixes with the tag parents of renamed nodes spliced in;
  // the label prefixes alone on an app without the view) carries #_autodep (the hidden-tag view
  // drops the underscore); each ancestor one lookup from the SAME bound as the lineage walk
  // (64 uncached lookups for both together); past the bound the walk stops with a warning and
  // the child keeps the explicit parent tag (its binding intact)
  const autodep_ancestor = (parent, budget, warn = true, raw = false) => {
    const carries = item =>
      raw && Array.isArray(item?.tags_raw)
        ? item.tags_raw.some(tag => tag.toLowerCase() == '#_autodep')
        : (item?.tags_hidden ?? []).some(tag => tag.toLowerCase() == '#autodep')
    if (carries(parent)) return true
    let levels = parent.ancestors
    if (!Array.isArray(levels)) {
      levels = []
      let label = label_of(parent)
      while (label.includes('/')) levels.push('#' + (label = label.slice(0, label.lastIndexOf('/'))))
    }
    for (const level of levels) {
      const ancestor = lookup(level.toLowerCase(), budget)
      if (budget.exhausted) {
        if (warn)
          console.warn(`_customize_child: the label ancestors of ${parent.label} need more than ${LOOKUPS} lookups with its lineage; the parent is named explicitly`)
        return false
      }
      if (carries(ancestor)) return true
    }
    return false
  }
  const unique_label = (parent, budget) => {
    const raw = typeof parent.label == 'string' ? parent.label : ''
    if (!raw.startsWith('#') || raw.length < 2 || label_of(parent) == 'log') return false
    if (typeof parent.name == 'string' && !parent.name.startsWith('#')) return false
    try {
      if (!_exists(raw, false)) return false
    } catch (e) {
      return false
    }
    const found = lookup(raw, budget)
    return !budget.exhausted && !!found && (parent.id == null || found.id === parent.id)
  }
  // line-start delimiter (opener escaped for macros); narrow exception for a todo item (2026-12-07):
  // first item under chat/vault with no other chat parent, own turn, no hidden tag to another
  // todo or done item, one route of the default persona for the child to inherit (a worker's or a
  // retired persona's route could not answer), and no retained other-task binding
  const TURN = /^ *\<< *(system|user|_?agent|tool)(?: *\([^\n]*\))? *>>/im
  const has_turn = item => TURN.test(String((typeof item.read == 'function' ? item.read() : item.text) ?? ''))
  const task_tagged = item => (item?.tags_raw ?? item?.tags ?? []).some(t => /^#(?:todo|done)$/i.test(t))
  const inherits_route = (parent, route) => {
    for (const item of [parent, route]) {
      if (!Array.isArray(item?.tags_raw)) return false
      const hits = [...new Set(item.tags_raw.map(t => t.toLowerCase()))].filter(t => /^#_?agent\/vault(?:\/|$)/.test(t))
      if (hits.length > 1) return false
      if (hits.length == 1) return /^#_?agent\/vault(?:\/default)?$/.test(hits[0])
    }
    return false
  }
  const tagged_first_chat = (parent, budget) => {
    if (!/^chat\/vault\/[^/]+$/.test(label_of(parent)) || !has_turn(parent)) return false
    const bound = parent._global_store?._task_chat?.task
    if (bound != null && bound !== '' && String(bound) != String(parent.saved_id ?? '')) return false
    const root = chat_root(budget)
    const route = root ? lookup('#chat/vault', budget) : null
    if (!route || !vault_chat(parent, budget)) return false
    if (direct_parent(parent, root, budget)?.id != route.id || direct_parent(route, root, budget) !== null) return false
    if (task_tagged(route) || !inherits_route(parent, route)) return false
    for (const ref of parent.tags_hidden ?? []) {
      const cand = lookup(ref.toLowerCase(), budget)
      if (budget.exhausted || (cand && cand.id != parent.id && task_tagged(cand))) return false
    }
    return true
  }
  window._customize_child = (parent, text, options = null) => {
    if (!parent || typeof text != 'string') return null
    // the macro opener is escaped for the app (an item's text is a macro source, code blocks
    // included: an unescaped opener here evaluated `user` in the todoer's own context on every
    // render, 2026-09-26); JavaScript reads `\<` as `<`, so the appended text is the plain turn
    const budget = { left: LOOKUPS, seen: new Map(), exhausted: false } // all walks share it
    if ((parent.tags ?? []).includes('#todo') && !tagged_first_chat(parent, budget))
      return ' #_chat/vault #_autodep\n\<<user>> '
    if (vault_chat(parent, budget)) {
      // under an autodep ancestor the app makes the parent the child's first dependency by
      // itself; a chat made before the tag keeps the explicit reference to its parent
      if (autodep_ancestor(parent, budget)) return '\n\<<user>> '
      return ` #_${(parent.label ?? '').replace(/^#/, '')}\n\<<user>> `
    }
    if (options?.chat === true) {
      const root = chat_root(budget)
      if (!root || is_chat_item(parent, root)) return null
      if (/^vault(?:\/|$)/.test(label_of(parent))) return null
      if (!unique_label(parent, budget)) return null
      if (autodep_ancestor(parent, budget, false, true) || budget.exhausted) return null
      return ' #_chat/vault #_autodep\n\<<user>> '
    }
    return null
  }
}
```

#_load #_listen #_welcome #_init #_util/core