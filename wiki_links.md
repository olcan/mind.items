#wiki_links opens a `[[path]]` or `[[path|text]]` reference in an item as a file in the editor, through the handler this account configures.
- `/wiki_links <url> [root]` sets the handler, `/wiki_links off` clears it, `/wiki_links` alone shows it.
- For the vault's VS Code extension use `vscode-insiders://olcan.auto-open-obsidian/link/{link}` (`vscode://…` for stable). Set `root` to an absolute folder path on the editor's host or omit it to use the open folders.
- Keep `{link}` in that URL for diffs. `[[worktrees/<name>#diff]]` opens a proposal and `[[worktrees/<name>/<file>#diff]]` opens one file's proposal diff. Outside proposals `[[path#diff]]` shows uncommitted changes.
- `/wiki_links web <template>` sets a phone/tablet HTTPS fallback (e.g. `https://example.test/org/repo/blob/main/{path}`); `/wiki_links web off` clears it.

```js_removed:wiki_links.js
// wiki_links.js
```

```js:js_init_removed
// the setting reaches the app before its first render (the app runs _init before rendering)
function _init() {
  _set_wiki_links(_this._global_store.wiki_links ?? null)
}
```

#_init #_welcome #_listen
