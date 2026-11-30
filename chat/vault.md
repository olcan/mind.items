#chat/vault #_agent/vault
<<command_table()>>
```js:js_removed
// => /vault [msg]
// send `msg` to the [vault agent](#agent/vault) on the vault host: the Fable supervisor that
// gets the work done through a worker in the chat's own worktree (the one vault command since
// 2026-09-10); as _chat_command, but created items also tag #_agent/vault explicitly (a
// chained `…/N` item created under it later inherits the route through the chat lineage, on
// the vault side and in #vault alike, so it needs no tag); the bridge parses item text (no web-side dependency
// resolution); see #agent/vault for the protocol
const _on_command_vault = (msg = '') => {
  let suffix = 0
  while (_exists(_name + '/' + suffix)) suffix++
  const name = _name + '/' + suffix
  return {
    text: [name + ' #_agent/vault', `\<<user>> ` + (msg ?? '')].join('\n'),
    // with a message, edit only while Shift is held (otherwise create and send at once);
    // without one (empty or whitespace), leave edit unset so the app's new-item rule decides
    // (open the editor unless two or more of Cmd, Ctrl and Alt are held)
    edit: msg?.trim() ? window['_mindbox_event']?.shiftKey : undefined,
    mindbox_text: name, // apply the new chat's query in the same step as creation (avoids MindBox.set debounce)
    init: _chat_command_init,
  }
}
```
#_listen