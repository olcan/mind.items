#wiki_links opens a `[[path]]` or `[[path|text]]` reference in an item as a file in the editor, through the handler this account configures.
- `/wiki_links <url> [root]` sets the handler, `/wiki_links off` clears it, `/wiki_links` alone shows it.
- for the vault's VS Code extension the url is `vscode-insiders://olcan.auto-open-obsidian/link/{link}` (`vscode://…` for the stable build); `root` is the folder the paths resolve under on the editor's host.
- `[[path#diff]]` opens what is not committed yet under that path, and `[[worktrees/<name>#diff]]` a proposal's review.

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
