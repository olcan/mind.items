// the account's wiki links (the vault's notes/design/wiki_links.md 2.6): the setting lives in
// this item's global store (`wiki_links`: `{ url, root?, web? }`), so every device applies it;
// the app owns the validation and the rendering (window._set_wiki_links returns the accepted
// config, null for a clearing, undefined for a refused value, which is never saved)

// => /wiki_links [url|off|web] [root|template|off]
// shows, sets or clears the account's wiki link handler: `url` the handler's address, e.g. `vscode-insiders://olcan.auto-open-obsidian/link/{link}` (the vault's VS Code extension; `vscode://…` for the stable build; `{link}` is where the app packs a link's path, root and view into one text, without it the url gets `?path=…&root=…` and no view), `root` the absolute path the files resolve under on the editor's host (optional: the editor's open folder otherwise); `web <template>` sets an optional HTTPS fallback template with `{path}` (e.g. `https://example.test/org/repo/blob/main/{path}`) for phones and tablets, `web off` removes only `web`; `off` clears the whole setting
function _on_command_wiki_links(args) {
  // the first word is the subcommand or handler url; the rest of the line is its argument (a root may hold spaces)
  const line = String(args ?? '').trim()
  const space = line.search(/\s/)
  const first = space < 0 ? line : line.slice(0, space)
  const rest = space < 0 ? '' : line.slice(space).trim()
  const store = _this._global_store
  const existing = store.wiki_links
  if (!first) {
    alert(
      existing
        ? `wiki links: ${_wiki_links_text(existing)}`
        : 'wiki links: off (usage: /wiki_links <url> [root], /wiki_links web <template>|off)'
    )
    return
  }
  let config = null
  if (first == 'off') {
    if (rest) {
      alert('/wiki_links: usage: /wiki_links off')
      return `/wiki_links ${args}`
    }
    _set_wiki_links(null)
  } else if (first == 'web') {
    if (!rest) {
      alert('/wiki_links: usage: /wiki_links web <template> | /wiki_links web off')
      return `/wiki_links ${args}`
    }
    if (!existing || typeof existing != 'object' || !existing.url) {
      alert('/wiki_links: set an editor url first (/wiki_links <url> [root])')
      return `/wiki_links ${args}`
    }
    const candidate = existing.root ? { url: existing.url, root: existing.root } : { url: existing.url }
    if (rest != 'off') candidate.web = rest
    config = _set_wiki_links(candidate)
    if (!config) {
      alert(
        rest == 'off'
          ? '/wiki_links: existing editor config is invalid; set /wiki_links <url> [root] first'
          : `/wiki_links: refused web ${rest} (must be https://<host>/.../{path} without credentials, query or fragment)`
      )
      return `/wiki_links ${args}`
    }
  } else {
    const candidate = { url: first, root: rest }
    if (existing && typeof existing == 'object' && existing.web) candidate.web = existing.web
    config = _set_wiki_links(candidate)
    if (!config) {
      alert(`/wiki_links: refused ${first}${rest ? ' ' + rest : ''} (a url is <scheme>://<host>/<path> without a query)`)
      return `/wiki_links ${args}`
    }
  }
  if (config) store.wiki_links = config
  else delete store.wiki_links
  _this.save_global_store({ invalidate_elem_cache: false }) // the app re-rendered on the change already
  alert(`wiki links: ${config ? _wiki_links_text(config) : 'off'}`)
}

const _wiki_links_text = config =>
  config.url + (config.root ? ` under ${config.root}` : '') + (config.web ? ` (web: ${config.web})` : '')

// the setting applied from the store: at welcome (after the app's _init applied it before the
// first render, an equal value changes nothing) and at every change of this item's store, local
// or from another device
function _apply_wiki_links() {
  _set_wiki_links(_this._global_store.wiki_links ?? null)
}

function _on_welcome() {
  _apply_wiki_links()
}

function _on_global_store_change(id) {
  if (id != _this.id) return // another item's store
  _apply_wiki_links()
  return true // handled: no re-render of this item
}
