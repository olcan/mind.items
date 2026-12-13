#mind_sync is the vault's mind sync: a loop on the vault host mirrors the vault's agent files as editable `#vault/…` items rendered by [template/vault](#template/vault), and hands what it cannot decide to you as a [todo](#todoer) whose first line begins `#todo mind sync:` and says what to do before `#_mind_sync <key>`.
- when the cause is gone, the loop marks that todo done, unless you edited, snoozed or deleted it.
- keep this item: every such todo depends on it.
